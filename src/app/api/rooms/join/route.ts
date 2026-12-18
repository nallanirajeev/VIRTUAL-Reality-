import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { joinPrivateRoom, RoomServiceError } from '@/features/rooms/room-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { JoinRoomRequestSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = JoinRoomRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid join payload' },
        { status: 400 }
      );
    }

    const result = await joinPrivateRoom({
      userId: user.id,
      roomCode: parsed.data.roomCode,
      invitationToken: parsed.data.invitationToken,
      password: parsed.data.password,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error('POST /api/rooms/join error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to join room' },
      { status: 500 }
    );
  }
}
