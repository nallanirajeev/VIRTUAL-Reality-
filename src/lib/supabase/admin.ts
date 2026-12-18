import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/config/env';

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Server-only Supabase client authenticated with the Service Role key.
 * Must NEVER be imported into client components or exposed to the browser.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('Security violation: getSupabaseAdminClient cannot run in the browser.');
  }
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const { supabaseUrl, serviceRoleKey } = getServerEnv();
  cachedAdminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return cachedAdminClient;
}
