import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  RoomServiceError,
  switchRoomMemberTeam,
} from '@/features/rooms/room-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';

export const runtime = 'nodejs';

const SwitchTeamSchema = z.object({
  roomId: z.string().uuid(),
  teamNumber: z.number().int().min(1).max(16),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = SwitchTeamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid team selection' }, { status: 400 });
    }

    const result = await switchRoomMemberTeam(
      parsed.data.roomId,
      user.id,
      parsed.data.teamNumber
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to switch team' },
      { status: 500 }
    );
  }
}
