import Link from 'next/link';
import {
  Camera,
  Crosshair,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { listGameModes } from '@/features/game-modes/registry';
import { SAFETY_RULES_CHECKLIST } from '@/constants/game';

export default function HomePage() {
  const modes = listGameModes();

  return (
    <main className="arena-grid-bg min-h-screen">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:py-16">
        <header className="mb-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-slate-950 shadow-lg shadow-cyan-500/25">
              <Crosshair className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-wider text-white">
                AETHER ARENA
              </h1>
              <p className="text-xs font-medium uppercase tracking-widest text-cyan-400">
                Real-World WebAR Battle Royale
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/auth/login"
              className="rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-cyan-400/40 hover:text-white"
            >
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:from-cyan-300 hover:to-blue-400"
            >
              Create Account
            </Link>
          </div>
        </header>

        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-300">
              <Sparkles className="h-3.5 w-3.5" />
              Zero App Store Download • Live Mobile Camera AR • Server-Authoritative
            </div>

            <h2 className="text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
              Turn Any Room Into a{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-indigo-400 bg-clip-text text-transparent">
                Shared AR Battleground
              </span>
            </h2>

            <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Create password-protected private rooms, pick an outdoor play area on a
              real map, invite nearby friends via expiring QR codes, and aim directly
              through your live smartphone camera to fire 100% virtual energy bolts at
              real-world opponents.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-xl shadow-cyan-500/25 transition hover:scale-[1.01]"
              >
                <Zap className="h-4 w-4" />
                Launch Arena Console
              </Link>
              <Link
                href="/join-room"
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/90 px-6 py-3.5 text-sm font-semibold text-slate-100 transition hover:border-cyan-400/40"
              >
                <QrCode className="h-4 w-4 text-cyan-400" />
                Scan QR or Join Room
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-3">
              <div className="glass-panel rounded-2xl p-4">
                <Camera className="mb-2 h-5 w-5 text-cyan-400" />
                <div className="text-sm font-bold text-white">Camera Person Lock</div>
                <p className="mt-1 text-xs text-slate-400">
                  On-device vision AI & compass/GPS lock onto real friends in your camera view.
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <Users className="mb-2 h-5 w-5 text-purple-400" />
                <div className="text-sm font-bold text-white">Real Map Safe Zones</div>
                <p className="mt-1 text-xs text-slate-400">
                  Bounded outdoor safe zones on live street/satellite maps that end cleanly.
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <ShieldCheck className="mb-2 h-5 w-5 text-emerald-400" />
                <div className="text-sm font-bold text-white">Authoritative Combat</div>
                <p className="mt-1 text-xs text-slate-400">
                  Server-validated HP, ammo, hits, friendly-fire blocks, and zone damage.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="glass-panel rounded-3xl p-6">
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-cyan-300">
                4 Modular Battle Modes
              </h3>
              <div className="grid gap-3">
                {modes.map((mode) => (
                  <div
                    key={mode.id}
                    className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{mode.name}</span>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: `${mode.accentColor}20`,
                          color: mode.accentColor,
                        }}
                      >
                        {mode.badgeText}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">{mode.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-3xl border-amber-500/20 p-5">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <ShieldCheck className="h-4 w-4" />
                Stationary AR Safety Protocol
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300">
                {SAFETY_RULES_CHECKLIST.map((rule) => (
                  <li key={rule} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
