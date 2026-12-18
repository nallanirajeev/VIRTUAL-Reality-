import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getServerEnv } from '@/config/env';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { cronSecret } = getServerEnv();
    if (cronSecret) {
      const auth = req.headers.get('authorization');
      if (auth !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin.rpc('cleanup_expired_rooms');
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ cleanedRooms: data ?? 0, ranAt: new Date().toISOString() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Cleanup error' },
      { status: 500 }
    );
  }
}
