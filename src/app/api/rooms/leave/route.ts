import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const LeaveRoomSchema = z.object({
  roomId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = LeaveRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid roomId' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data: room } = await admin
      .from('rooms')
      .select('id, host_id, status')
      .eq('id', parsed.data.roomId)
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ ok: true });
    }

    await admin
      .from('room_members')
      .delete()
      .eq('room_id', room.id)
      .eq('user_id', user.id);

    const { data: remaining } = await admin
      .from('room_members')
      .select('user_id')
      .eq('room_id', room.id)
      .order('joined_at', { ascending: true });

    if (!remaining || remaining.length === 0) {
      await admin.from('rooms').update({ status: 'closed' }).eq('id', room.id);
      return NextResponse.json({ ok: true, roomClosed: true });
    }

    // Host migration: promote the earliest remaining member if host left
    if (room.host_id === user.id && remaining[0]) {
      await admin
        .from('rooms')
        .update({ host_id: remaining[0].user_id })
        .eq('id', room.id);
      await admin
        .from('room_members')
        .update({ is_ready: true })
        .eq('room_id', room.id)
        .eq('user_id', remaining[0].user_id);
    }

    return NextResponse.json({ ok: true, roomClosed: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to leave room' },
      { status: 500 }
    );
  }
}
