import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ReadyToggleSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = ReadyToggleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid ready payload' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from('room_members')
      .update({
        is_ready: parsed.data.isReady,
        is_connected: true,
        last_seen_at: new Date().toISOString(),
      })
      .eq('room_id', parsed.data.roomId)
      .eq('user_id', user.id)
      .select('id, is_ready')
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Room membership not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ isReady: data.is_ready });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update ready state' },
      { status: 500 }
    );
  }
}
