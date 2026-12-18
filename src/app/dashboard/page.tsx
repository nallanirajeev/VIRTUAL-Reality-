import { redirect } from 'next/navigation';
import { DashboardClient } from '@/components/dashboard/DashboardClient';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/config/env';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) {
    return <DashboardClient profile={null} statistics={null} />;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth/login?next=/dashboard');
  }

  const [{ data: profileRow }, { data: statsRow }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_id, avatar_color, created_at, updated_at')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('player_statistics')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  return (
    <DashboardClient
      profile={
        profileRow
          ? {
              id: profileRow.id,
              username: profileRow.username,
              displayName: profileRow.display_name,
              avatarId: profileRow.avatar_id,
              avatarColor: profileRow.avatar_color,
              createdAt: profileRow.created_at,
              updatedAt: profileRow.updated_at,
            }
          : null
      }
      statistics={
        statsRow
          ? {
              userId: statsRow.user_id,
              matchesPlayed: statsRow.matches_played,
              wins: statsRow.wins,
              eliminations: statsRow.eliminations,
              deaths: statsRow.deaths,
              damageDealt: statsRow.damage_dealt,
              totalSurvivalSeconds: statsRow.total_survival_seconds,
              soloWins: statsRow.solo_wins,
              duoWins: statsRow.duo_wins,
              squadWins: statsRow.squad_wins,
              customWins: statsRow.custom_wins,
              updatedAt: statsRow.updated_at,
            }
          : null
      }
    />
  );
}
