import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  MatchServiceError,
  processAuthoritativeFire,
} from '@/features/multiplayer/match-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { FireShotRequestSchema } from '@/lib/validation/schemas';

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
    const parsed = FireShotRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid shot payload' },
        { status: 400 }
      );
    }

    const result = await processAuthoritativeFire({
      matchId,
      actorId: user.id,
      seq: parsed.data.seq,
      targetId: parsed.data.targetId,
      origin: parsed.data.origin,
      direction: parsed.data.direction,
      clientHitPoint: parsed.data.clientHitPoint,
      visionDetected: parsed.data.visionDetected,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof MatchServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error('POST /api/matches/[matchId]/fire error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Shot validation failed' },
      { status: 500 }
    );
  }
}
