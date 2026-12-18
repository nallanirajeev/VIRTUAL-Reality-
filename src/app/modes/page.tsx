import Link from 'next/link';
import { ArrowRight, Clock, Heart, Shield, Users } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { GlassCard } from '@/components/ui/primitives';
import { listGameModes } from '@/features/game-modes/registry';

export default function ModesPage() {
  const modes = listGameModes();

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Combat Presets
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Select Game Mode</h1>
          <p className="mt-1 text-sm text-slate-400">
            Each mode isolates its team sizing and victory logic while sharing the same server-authoritative WebAR engine.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {modes.map((mode) => (
            <GlassCard key={mode.id} className="flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-2xl font-extrabold text-white">{mode.name}</h2>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold"
                    style={{
                      backgroundColor: `${mode.accentColor}20`,
                      color: mode.accentColor,
                    }}
                  >
                    {mode.badgeText}
                  </span>
                </div>
                <p className="text-sm font-medium text-cyan-200">{mode.tagline}</p>
                <p className="text-xs leading-relaxed text-slate-300">
                  {mode.description}
                </p>

                <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <Users className="h-4 w-4 text-cyan-400" />
                    <span>Up to {mode.defaultMaxPlayers} players</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <Heart className="h-4 w-4 text-rose-400" />
                    <span>{mode.defaultStartingHp} Base HP</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <Clock className="h-4 w-4 text-amber-400" />
                    <span>
                      {Math.round(mode.defaultZoneShrinkIntervalSeconds / 60)}m Zone Stages
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <Shield className="h-4 w-4 text-emerald-400" />
                    <span>
                      {mode.allowsFriendlyFire ? 'FF Configurable' : 'Friendly-Fire Safe'}
                    </span>
                  </div>
                </div>
              </div>

              <Link
                href={`/create-room?mode=${mode.id}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:from-cyan-300 hover:to-blue-400"
              >
                Create {mode.name} Room
                <ArrowRight className="h-4 w-4" />
              </Link>
            </GlassCard>
          ))}
        </div>
      </main>
    </div>
  );
}
