import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  getRoomLobbyState,
  RoomServiceError,
} from '@/features/rooms/room-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ roomCode: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { roomCode } = await context.params;
    const state = await getRoomLobbyState(roomCode, user.id);
    return NextResponse.json(state);
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load room' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ roomCode: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { roomCode } = await context.params;
    const admin = getSupabaseAdminClient();
    const { data: room } = await admin
      .from('rooms')
      .select('id, host_id')
      .eq('room_code', roomCode.trim().toUpperCase())
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 });
    }
    if (room.host_id !== user.id) {
      return NextResponse.json(
        { error: 'Only the host can close the room' },
        { status: 403 }
      );
    }

    await admin
      .from('rooms')
      .update({ status: 'closed' })
      .eq('id', room.id);

    return NextResponse.json({ closed: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to close room' },
      { status: 500 }
    );
  }
}
