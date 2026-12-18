import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, PlusSquare, QrCode, Users } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { GlassCard } from '@/components/ui/primitives';
import { isSupabaseConfigured } from '@/config/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function LobbyIndexPage() {
  let activeRooms: Array<{
    room_code: string;
    game_mode: string;
    status: string;
    max_players: number;
  }> = [];

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/auth/login?next=/lobby');
    }

    const { data } = await supabase
      .from('rooms')
      .select('room_code, game_mode, status, max_players')
      .in('status', ['waiting', 'starting', 'in_game'])
      .order('created_at', { ascending: false })
      .limit(10);

    activeRooms = data ?? [];
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />
      <main className="mx-auto max-w-4xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Room Directory
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Active Lobbies</h1>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/create-room">
            <GlassCard className="flex items-center justify-between hover:border-cyan-400/50">
              <div className="flex items-center gap-3">
                <PlusSquare className="h-6 w-6 text-cyan-400" />
                <div>
                  <div className="font-bold text-white">Create Private Room</div>
                  <div className="text-xs text-slate-400">Host a new match & QR invite</div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </GlassCard>
          </Link>

          <Link href="/join-room">
            <GlassCard className="flex items-center justify-between hover:border-purple-400/50">
              <div className="flex items-center gap-3">
                <QrCode className="h-6 w-6 text-purple-400" />
                <div>
                  <div className="font-bold text-white">Join Room</div>
                  <div className="text-xs text-slate-400">Scan QR or enter Room ID</div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </GlassCard>
          </Link>
        </div>

        <GlassCard>
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-cyan-400" />
            Your Joined / Hosted Rooms
          </div>
          {activeRooms.length === 0 ? (
            <p className="text-xs text-slate-400">
              You are not currently inside any active lobby. Create or join a private room above.
            </p>
          ) : (
            <div className="space-y-2">
              {activeRooms.map((r) => (
                <Link
                  key={r.room_code}
                  href={`/lobby/${r.room_code}`}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs hover:border-cyan-400/40"
                >
                  <div>
                    <span className="font-mono text-sm font-bold text-white">
                      {r.room_code}
                    </span>{' '}
                    <span className="ml-2 text-cyan-300">{r.game_mode}</span>
                  </div>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 uppercase text-slate-300">
                    {r.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>
      </main>
    </div>
  );
}
