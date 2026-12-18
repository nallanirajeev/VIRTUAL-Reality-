import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MatchServiceError,
  startMatchFromRoom,
} from '@/features/multiplayer/match-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';

export const runtime = 'nodejs';

const StartMatchSchema = z.object({
  roomId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = StartMatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid roomId' }, { status: 400 });
    }

    const result = await startMatchFromRoom(parsed.data.roomId, user.id);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof MatchServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error('POST /api/rooms/start error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to start match' },
      { status: 500 }
    );
  }
}
