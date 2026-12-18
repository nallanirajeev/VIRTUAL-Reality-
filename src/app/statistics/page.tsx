'use client';

import { useEffect, useState } from 'react';
import { Award, Crosshair, Flame, Shield, Skull } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { GlassCard } from '@/components/ui/primitives';
import type { PlayerStatistics } from '@/types/game';

interface MatchHistoryItem {
  match_id: string;
  team_number: number;
  eliminations: number;
  damage_dealt: number;
  placement: number | null;
  matches: {
    id: string;
    game_mode: string;
    status: string;
    winner_team: number | null;
    started_at: string;
    ended_at: string | null;
  };
}

export default function StatisticsPage() {
  const [stats, setStats] = useState<PlayerStatistics | null>(null);
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/players/profile')
      .then((r) => r.json())
      .then((d) => {
        setStats(d.statistics ?? null);
        setHistory(d.matchHistory ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  const kd =
    stats && stats.deaths > 0
      ? (stats.eliminations / stats.deaths).toFixed(2)
      : (stats?.eliminations ?? 0).toFixed(2);

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />
      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Combat Telemetry
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Player Statistics</h1>
        </div>

        {loading ? (
          <GlassCard>
            <p className="text-sm text-slate-400">Loading career metrics...</p>
          </GlassCard>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <GlassCard>
                <Award className="mb-2 h-5 w-5 text-amber-400" />
                <div className="text-2xl font-black text-white">{stats?.wins ?? 0}</div>
                <div className="text-xs text-slate-400">Total Wins</div>
              </GlassCard>
              <GlassCard>
                <Crosshair className="mb-2 h-5 w-5 text-cyan-400" />
                <div className="text-2xl font-black text-white">
                  {stats?.eliminations ?? 0}
                </div>
                <div className="text-xs text-slate-400">Total Eliminations (K/D {kd})</div>
              </GlassCard>
              <GlassCard>
                <Flame className="mb-2 h-5 w-5 text-rose-400" />
                <div className="text-2xl font-black text-white">
                  {stats?.damageDealt ?? 0}
                </div>
                <div className="text-xs text-slate-400">Virtual Damage Dealt</div>
              </GlassCard>
              <GlassCard>
                <Shield className="mb-2 h-5 w-5 text-emerald-400" />
                <div className="text-2xl font-black text-white">
                  {stats?.matchesPlayed ?? 0}
                </div>
                <div className="text-xs text-slate-400">Matches Completed</div>
              </GlassCard>
            </div>

            <GlassCard>
              <h2 className="mb-3 text-base font-bold text-white">Wins by Game Mode</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-xs text-slate-400">Solo Wins</div>
                  <div className="text-xl font-bold text-cyan-300">{stats?.soloWins ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-xs text-slate-400">Duo Wins</div>
                  <div className="text-xl font-bold text-purple-300">{stats?.duoWins ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-xs text-slate-400">Squad Wins</div>
                  <div className="text-xl font-bold text-emerald-300">{stats?.squadWins ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-xs text-slate-400">Custom Wins</div>
                  <div className="text-xl font-bold text-amber-300">{stats?.customWins ?? 0}</div>
                </div>
              </div>
            </GlassCard>

            <GlassCard>
              <h2 className="mb-3 text-base font-bold text-white">Recent Match History</h2>
              {history.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No completed matches yet. Join a room to record your first battle!
                </p>
              ) : (
                <div className="space-y-2">
                  {history.map((item) => (
                    <div
                      key={item.match_id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs"
                    >
                      <div>
                        <span className="font-bold text-cyan-300">
                          {item.matches.game_mode}
                        </span>{' '}
                        <span className="text-slate-400">
                          • Placement #{item.placement ?? '-'}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Skull className="h-3.5 w-3.5 text-rose-400" />
                          {item.eliminations} elims
                        </span>
                        <span>{item.damage_dealt} dmg</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </>
        )}
      </main>
    </div>
  );
}
