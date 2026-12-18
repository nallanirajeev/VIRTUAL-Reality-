import type { NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

/**
 * Authenticates incoming API requests using either Supabase session cookies
 * or an explicit `Authorization: Bearer <access_token>` header.
 */
export async function requireAuthenticatedUser(req: NextRequest): Promise<User | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const admin = getSupabaseAdminClient();
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) {
        return data.user;
      }
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }
  return data.user;
}
