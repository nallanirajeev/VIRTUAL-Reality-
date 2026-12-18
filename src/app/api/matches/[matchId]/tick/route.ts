import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  MatchServiceError,
  processAuthoritativeZoneTick,
} from '@/features/multiplayer/match-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';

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
    const result = await processAuthoritativeZoneTick(matchId, user.id);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof MatchServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Zone tick failed' },
      { status: 500 }
    );
  }
}
