import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/supabase/auth-guard';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { UpdateProfileSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = getSupabaseAdminClient();

    const [{ data: profile, error: profileErr }, { data: stats }, { data: recentMatches }] =
      await Promise.all([
        admin
          .from('profiles')
          .select('id, username, display_name, avatar_id, avatar_color, created_at, updated_at')
          .eq('id', user.id)
          .single(),
        admin
          .from('player_statistics')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
        admin
          .from('match_players')
          .select(
            `
            match_id,
            team_number,
            eliminations,
            damage_dealt,
            placement,
            is_alive,
            matches!inner (
              id,
              game_mode,
              status,
              winner_user_id,
              winner_team,
              started_at,
              ended_at
            )
          `
          )
          .eq('user_id', user.id)
          .order('match_id', { ascending: false })
          .limit(15),
      ]);

    if (profileErr || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    return NextResponse.json({
      profile: {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        avatarId: profile.avatar_id,
        avatarColor: profile.avatar_color,
        createdAt: profile.created_at,
        updatedAt: profile.updated_at,
      },
      statistics: stats
        ? {
            userId: stats.user_id,
            matchesPlayed: stats.matches_played,
            wins: stats.wins,
            eliminations: stats.eliminations,
            deaths: stats.deaths,
            damageDealt: stats.damage_dealt,
            totalSurvivalSeconds: stats.total_survival_seconds,
            soloWins: stats.solo_wins,
            duoWins: stats.duo_wins,
            squadWins: stats.squad_wins,
            customWins: stats.custom_wins,
            updatedAt: stats.updated_at,
          }
        : null,
      matchHistory: recentMatches ?? [],
    });
  } catch (err) {
    console.error('GET /api/players/profile error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid profile payload' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from('profiles')
      .update({
        username: parsed.data.username,
        display_name: parsed.data.displayName,
        avatar_id: parsed.data.avatarId,
        avatar_color: parsed.data.avatarColor,
      })
      .eq('id', user.id)
      .select('id, username, display_name, avatar_id, avatar_color, created_at, updated_at')
      .single();

    if (error) {
      const isUniqueViolation = error.code === '23505';
      return NextResponse.json(
        {
          error: isUniqueViolation
            ? 'That username is already taken. Please choose another.'
            : error.message,
        },
        { status: isUniqueViolation ? 409 : 400 }
      );
    }

    return NextResponse.json({
      profile: {
        id: data.id,
        username: data.username,
        displayName: data.display_name,
        avatarId: data.avatar_id,
        avatarColor: data.avatar_color,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    });
  } catch (err) {
    console.error('PATCH /api/players/profile error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
