import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Crosshair, Shield } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { GlassCard } from '@/components/ui/primitives';
import { isSupabaseConfigured } from '@/config/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function GameIndexPage() {
  let activeMatches: Array<{
    id: string;
    game_mode: string;
    status: string;
  }> = [];

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/auth/login?next=/game');
    }

    const { data } = await supabase
      .from('matches')
      .select('id, game_mode, status')
      .in('status', ['calibrating', 'active'])
      .order('created_at', { ascending: false })
      .limit(5);

    activeMatches = data ?? [];
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />
      <main className="mx-auto max-w-3xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Active Combat Sessions
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Reconnect or Launch Match</h1>
        </div>

        <GlassCard>
          {activeMatches.length === 0 ? (
            <div className="space-y-4 text-center py-4">
              <Crosshair className="mx-auto h-10 w-10 text-cyan-400" />
              <p className="text-sm text-slate-300">
                No active WebAR battle royale matches found for your operative.
              </p>
              <div className="flex justify-center gap-3">
                <Link
                  href="/modes"
                  className="rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-2.5 text-sm font-bold text-slate-950"
                >
                  Select Mode
                </Link>
                <Link
                  href="/join-room"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
                >
                  Join Room
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeMatches.map((m) => (
                <Link
                  key={m.id}
                  href={`/game/${m.id}`}
                  className="flex items-center justify-between rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-3 text-sm hover:bg-cyan-400/15"
                >
                  <div className="flex items-center gap-2.5 font-bold text-white">
                    <Shield className="h-4 w-4 text-cyan-400" />
                    <span>{m.game_mode} Match</span>
                    <span className="text-xs font-normal text-cyan-200">
                      ({m.status})
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-cyan-300">
                    Reconnect <ArrowRight className="h-4 w-4" />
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
