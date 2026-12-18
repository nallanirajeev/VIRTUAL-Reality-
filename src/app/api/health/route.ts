import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/config/env';

export const runtime = 'nodejs';

export async function GET() {
  const publicConfigured = isSupabaseConfigured();
  const serviceRoleConfigured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const inviteSecretConfigured = Boolean(
    process.env.INVITATION_SIGNING_SECRET &&
      process.env.INVITATION_SIGNING_SECRET.length >= 32
  );

  return NextResponse.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    configured: {
      supabasePublic: publicConfigured,
      supabaseServiceRole: serviceRoleConfigured,
      invitationSigningSecret: inviteSecretConfigured,
    },
  });
}
