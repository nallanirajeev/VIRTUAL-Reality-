import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/config/env';

export const runtime = 'nodejs';

export async function GET() {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    missing.push('NEXT_PUBLIC_SUPABASE_URL');
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY');
  }
  if (
    !process.env.INVITATION_SIGNING_SECRET ||
    process.env.INVITATION_SIGNING_SECRET.length < 32
  ) {
    missing.push('INVITATION_SIGNING_SECRET (32+ chars)');
  }

  return NextResponse.json({
    status: missing.length === 0 ? 'ok' : 'missing_env',
    timestamp: new Date().toISOString(),
    configured: {
      supabasePublic: isSupabaseConfigured(),
      supabaseServiceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      invitationSigningSecret: Boolean(
        process.env.INVITATION_SIGNING_SECRET &&
          process.env.INVITATION_SIGNING_SECRET.length >= 32
      ),
    },
    missingVariables: missing,
  });
}
