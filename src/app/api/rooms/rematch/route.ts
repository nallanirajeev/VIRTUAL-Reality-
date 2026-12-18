import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ROOM_TTL_HOURS } from '@/constants/game';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const RematchSchema = z.object({
  roomId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = RematchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid roomId' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data: room } = await admin
      .from('rooms')
      .select('id, room_code, host_id, status')
      .eq('id', parsed.data.roomId)
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 });
    }
    if (room.host_id !== user.id) {
      return NextResponse.json(
        { error: 'Only the room host can start or trigger a rematch.' },
        { status: 403 }
      );
    }

    // Abort any still-running match when host triggers rematch mid-game
    await admin
      .from('matches')
      .update({
        status: 'aborted',
        ended_at: new Date().toISOString(),
      })
      .eq('room_id', room.id)
      .in('status', ['calibrating', 'active']);

    const nextExpires = new Date(
      Date.now() + ROOM_TTL_HOURS * 60 * 60 * 1000
    ).toISOString();

    await admin
      .from('rooms')
      .update({ status: 'waiting', expires_at: nextExpires })
      .eq('id', room.id);

    await admin
      .from('room_members')
      .update({ is_ready: false })
      .eq('room_id', room.id)
      .neq('user_id', room.host_id);

    return NextResponse.json({
      ok: true,
      roomCode: room.room_code,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to reopen room' },
      { status: 500 }
    );
  }
}
