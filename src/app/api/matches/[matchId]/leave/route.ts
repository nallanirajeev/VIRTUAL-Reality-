import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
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

    const { data: alivePlayers } = await admin
      .from('match_players')
      .select('user_id')
      .eq('match_id', matchId)
      .eq('is_alive', true);

    const aliveCount = alivePlayers?.length ?? 1;

    await admin
      .from('match_players')
      .update({
        hp: 0,
        is_alive: false,
        eliminated_at: new Date().toISOString(),
        disconnected_at: new Date().toISOString(),
        placement: aliveCount,
      })
      .eq('match_id', matchId)
      .eq('user_id', user.id)
      .eq('is_alive', true);

    const { data: finalization } = await admin.rpc('finalize_match_if_needed', {
      p_match_id: matchId,
    });

    return NextResponse.json({ ok: true, finalization });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Leave match failed' },
      { status: 500 }
    );
  }
}
