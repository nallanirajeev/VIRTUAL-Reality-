import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  RoomServiceError,
  validateInvitationTokenPreview,
} from '@/features/rooms/room-service';
import { ValidateInvitationSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ValidateInvitationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid invitation token format' },
        { status: 400 }
      );
    }

    const preview = await validateInvitationTokenPreview(parsed.data.token);
    return NextResponse.json(preview);
  } catch (err) {
    if (err instanceof RoomServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, valid: false },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: 'Failed to validate invitation', valid: false },
      { status: 500 }
    );
  }
}
