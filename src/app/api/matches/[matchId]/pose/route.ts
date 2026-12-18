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

    let originLat =
      match.arena_center_lat !== null && match.arena_center_lat !== undefined
        ? Number(match.arena_center_lat)
        : null;
    let originLng =
      match.arena_center_lng !== null && match.arena_center_lng !== undefined
        ? Number(match.arena_center_lng)
        : null;

    // Auto-anchor match outdoor map origin onto first player's real GPS if host created room without GPS fix
    if (
      parsed.data.lat !== undefined &&
      parsed.data.lng !== undefined &&
      (originLat === null || originLng === null)
    ) {
      const { data: anchored } = await admin
        .from('matches')
        .update({
          arena_center_lat: parsed.data.lat,
          arena_center_lng: parsed.data.lng,
        })
        .eq('id', matchId)
        .is('arena_center_lat', null)
        .select('arena_center_lat, arena_center_lng')
        .maybeSingle();

      if (anchored) {
        originLat = Number(anchored.arena_center_lat);
        originLng = Number(anchored.arena_center_lng);
      } else {
        originLat = parsed.data.lat;
        originLng = parsed.data.lng;
      }
    }

    // Convert live GPS lat/lng to canonical Arena-local meters when outdoor geo origin exists
    let rawX = parsed.data.x;
    let rawZ = parsed.data.z;
    if (
      parsed.data.lat !== undefined &&
      parsed.data.lng !== undefined &&
      originLat !== null &&
      originLng !== null
    ) {
      const local = geoToLocalMeters(
        parsed.data.lat,
        parsed.data.lng,
        originLat,
        originLng
      );
      rawX = local.x;
      rawZ = local.z;
    }

    // Allow players to move beyond the safe-zone radius so walking outside triggers zone damage,
    // while bounding extreme GPS glitches safely inside schema limits.
    const maxTrackedRadius = Math.min(1150, Math.max(half * 2.5, half + 80));
    const distFromOrigin = Math.hypot(rawX, rawZ);
    let clampedX = Number(rawX.toFixed(3));
    let clampedZ = Number(rawZ.toFixed(3));
    if (distFromOrigin > maxTrackedRadius) {
      const scale = maxTrackedRadius / distFromOrigin;
      clampedX = Number((rawX * scale).toFixed(3));
      clampedZ = Number((rawZ * scale).toFixed(3));
    }
    const clampedY = Math.max(-20, Math.min(20, parsed.data.y));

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
