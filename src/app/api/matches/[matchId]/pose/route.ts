import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { geoToLocalMeters } from '@/features/ar-engine/geo';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { PoseSyncRequestSchema } from '@/lib/validation/schemas';
import type { CustomModeSettings } from '@/types/game';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ matchId: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { matchId } = await context.params;
    const body = await req.json();
    const parsed = PoseSyncRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid pose coordinates' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data: match } = await admin
      .from('matches')
      .select('id, status, settings, started_at, arena_center_lat, arena_center_lng')
      .eq('id', matchId)
      .maybeSingle();

    if (!match) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }
    if (match.status === 'completed' || match.status === 'aborted') {
      return NextResponse.json({ status: match.status });
    }

    const settings = match.settings as CustomModeSettings;
    const half = settings.playAreaSizeMeters / 2;

    // Convert live GPS lat/lng to canonical Arena-local meters when outdoor geo origin exists
    let rawX = parsed.data.x;
    let rawZ = parsed.data.z;
    if (
      parsed.data.lat !== undefined &&
      parsed.data.lng !== undefined &&
      match.arena_center_lat !== null &&
      match.arena_center_lat !== undefined &&
      match.arena_center_lng !== null &&
      match.arena_center_lng !== undefined
    ) {
      const local = geoToLocalMeters(
        parsed.data.lat,
        parsed.data.lng,
        Number(match.arena_center_lat),
        Number(match.arena_center_lng)
      );
      rawX = local.x;
      rawZ = local.z;
    }

    // Server clamps player positions inside bounded real-world play area
    const clampedX = Math.max(-half, Math.min(half, rawX));
    const clampedY = Math.max(-20, Math.min(20, parsed.data.y));
    const clampedZ = Math.max(-half, Math.min(half, rawZ));

    const updatePayload: Record<string, unknown> = {
      pos_x: clampedX,
      pos_y: clampedY,
      pos_z: clampedZ,
      yaw: parsed.data.yaw,
      last_pose_at: new Date().toISOString(),
      disconnected_at: null,
    };

    if (parsed.data.lat !== undefined) updatePayload.lat = parsed.data.lat;
    if (parsed.data.lng !== undefined) updatePayload.lng = parsed.data.lng;
    if (parsed.data.headingDeg !== undefined) {
      updatePayload.heading_deg = parsed.data.headingDeg;
    }
    if (parsed.data.gpsAccuracyM !== undefined) {
      updatePayload.gps_accuracy_m = parsed.data.gpsAccuracyM;
    }

    if (parsed.data.calibrated !== undefined) {
      updatePayload.calibrated = parsed.data.calibrated;
    }

    await admin
      .from('match_players')
      .update(updatePayload)
      .eq('match_id', matchId)
      .eq('user_id', user.id);

    // Transition match from calibrating -> active once calibrated or 15s grace elapsed
    let currentStatus = match.status;
    if (match.status === 'calibrating') {
      const { data: matchPlayers } = await admin
        .from('match_players')
        .select('calibrated')
        .eq('match_id', matchId);

      const allCalibrated =
        (matchPlayers ?? []).length > 0 &&
        (matchPlayers ?? []).every((p) => p.calibrated);
      const graceElapsed =
        Date.now() - new Date(String(match.started_at)).getTime() >= 15000;

      if (allCalibrated || graceElapsed || parsed.data.calibrated) {
        await admin
          .from('matches')
          .update({ status: 'active' })
          .eq('id', matchId)
          .eq('status', 'calibrating');
        currentStatus = 'active';
      }
    }

    return NextResponse.json({
      ok: true,
      status: currentStatus,
      clampedPosition: { x: clampedX, y: clampedY, z: clampedZ },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Pose update failed' },
      { status: 500 }
    );
  }
}
