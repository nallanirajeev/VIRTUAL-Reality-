import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { createPrivateRoom, RoomServiceError } from '@/features/rooms/room-service';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { CreateRoomRequestSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = CreateRoomRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid room creation settings' },
        { status: 400 }
      );
    }

    const result = await createPrivateRoom({
      hostId: user.id,
      gameMode: parsed.data.gameMode,
      password: parsed.data.password,
      requiresPasswordOnQr: parsed.data.requiresPasswordOnQr,
      arenaCenterLat: parsed.data.arenaCenterLat,
      arenaCenterLng: parsed.data.arenaCenterLng,
      arenaRadiusMeters: parsed.data.arenaRadiusMeters,
      zoneShrinkIntervalSeconds: parsed.data.zoneShrinkIntervalSeconds,
      customSettings: parsed.data.customSettings,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error('POST /api/rooms error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create room' },
      { status: 500 }
    );
  }
}
