import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  revokeAndRotateInvitation,
  RoomServiceError,
} from '@/features/rooms/room-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';

export const runtime = 'nodejs';

const RevokeSchema = z.object({
  roomId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = RevokeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid roomId' }, { status: 400 });
    }

    const freshInvite = await revokeAndRotateInvitation(
      parsed.data.roomId,
      user.id
    );
    return NextResponse.json({ invitation: freshInvite });
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to rotate invitation' },
      { status: 500 }
    );
  }
}
