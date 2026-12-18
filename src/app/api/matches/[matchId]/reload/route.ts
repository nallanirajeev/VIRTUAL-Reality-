import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { DEFAULT_WEAPON } from '@/constants/game';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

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
    const admin = getSupabaseAdminClient();

    const { data: player } = await admin
      .from('match_players')
      .select('id, is_alive, ammo, max_ammo, is_reloading, reload_ends_at')
      .eq('match_id', matchId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!player) {
      return NextResponse.json({ error: 'Player not in match' }, { status: 404 });
    }
    if (!player.is_alive) {
      return NextResponse.json(
        { error: 'Eliminated players cannot reload' },
        { status: 409 }
      );
    }

    const nowMs = Date.now();
    if (
      player.is_reloading &&
      player.reload_ends_at &&
      nowMs >= new Date(String(player.reload_ends_at)).getTime()
    ) {
      await admin
        .from('match_players')
        .update({
          is_reloading: false,
          reload_ends_at: null,
          ammo: player.max_ammo,
        })
        .eq('id', player.id);

      return NextResponse.json({
        isReloading: false,
        ammo: player.max_ammo,
        reloadEndsAt: null,
      });
    }

    if (player.is_reloading) {
      return NextResponse.json({
        isReloading: true,
        ammo: player.ammo,
        reloadEndsAt: player.reload_ends_at,
      });
    }

    if (player.ammo >= player.max_ammo) {
      return NextResponse.json({
        isReloading: false,
        ammo: player.ammo,
        reloadEndsAt: null,
      });
    }

    const reloadEndsAt = new Date(nowMs + DEFAULT_WEAPON.reloadDurationMs).toISOString();
    await admin
      .from('match_players')
      .update({
        is_reloading: true,
        reload_ends_at: reloadEndsAt,
      })
      .eq('id', player.id);

    return NextResponse.json({
      isReloading: true,
      ammo: player.ammo,
      reloadEndsAt,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Reload failed' },
      { status: 500 }
    );
  }
}
