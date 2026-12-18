'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Camera,
  Crosshair,
  PlusSquare,
  QrCode,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  User,
} from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { GlassCard } from '@/components/ui/primitives';
import { isSupabaseConfigured } from '@/config/env';
import { SAFETY_RULES_CHECKLIST } from '@/constants/game';
import { detectDeviceCapabilities } from '@/features/ar-engine/compatibility';
import type {
  DeviceCapabilities,
  PlayerProfile,
  PlayerStatistics,
} from '@/types/game';

interface DashboardClientProps {
  profile: PlayerProfile | null;
  statistics: PlayerStatistics | null;
}

export function DashboardClient({ profile, statistics }: DashboardClientProps) {
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);

  useEffect(() => {
    detectDeviceCapabilities().then(setCapabilities);
  }, []);

  const menuActions = [
    {
      href: '/modes',
      title: 'Play / Game Modes',
      desc: 'Choose Solo, Duo, Squad, or Custom battle royale rules.',
      icon: Crosshair,
      glow: 'cyan' as const,
      accent: 'text-cyan-400',
    },
    {
      href: '/create-room',
      title: 'Create Private Room',
      desc: 'Generate an encrypted room password & expiring QR invite.',
      icon: PlusSquare,
      glow: 'purple' as const,
      accent: 'text-purple-400',
    },
    {
      href: '/join-room',
      title: 'Join Room (QR / Code)',
      desc: 'Scan a friend’s QR code or type a 6-character room ID.',
      icon: QrCode,
      glow: 'emerald' as const,
      accent: 'text-emerald-400',
    },
    {
      href: '/profile',
      title: 'Operative Profile',
      desc: 'Customize your username, callsign, and 3D AR avatar.',
      icon: User,
      glow: 'amber' as const,
      accent: 'text-amber-400',
    },
    {
      href: '/statistics',
      title: 'Combat Statistics',
      desc: 'Review wins, eliminations, survival time, and match history.',
      icon: Trophy,
      glow: 'cyan' as const,
      accent: 'text-sky-400',
    },
    {
      href: '/settings',
      title: 'AR & Safety Settings',
      desc: 'Review camera permissions, calibration defaults & safety.',
      icon: Settings,
      glow: 'rose' as const,
      accent: 'text-rose-400',
    },
  ];

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar username={profile?.username} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8">
        {!isSupabaseConfigured() ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            <strong>Missing Supabase Environment Variables:</strong> Add{' '}
            <code>NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{' '}
            <code>SUPABASE_SERVICE_ROLE_KEY</code>, and{' '}
            <code>INVITATION_SIGNING_SECRET</code> in Vercel Project Settings → Environment
            Variables and redeploy.
          </div>
        ) : null}

        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
              Command Console
            </p>
            <h1 className="mt-1 text-3xl font-black text-white">
              Welcome back, {profile?.displayName ?? 'Operative'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Create a private room, share your QR invite, and calibrate your stationary AR arena.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="glass-panel rounded-2xl px-4 py-2.5 text-center">
              <div className="text-lg font-extrabold text-cyan-300">
                {statistics?.wins ?? 0}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Wins
              </div>
            </div>
            <div className="glass-panel rounded-2xl px-4 py-2.5 text-center">
              <div className="text-lg font-extrabold text-purple-300">
                {statistics?.eliminations ?? 0}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Elims
              </div>
            </div>
            <div className="glass-panel rounded-2xl px-4 py-2.5 text-center">
              <div className="text-lg font-extrabold text-emerald-300">
                {statistics?.matchesPlayed ?? 0}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Matches
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {menuActions.map((card) => {
            const Icon = card.icon;
            return (
              <Link key={card.href} href={card.href} className="block">
                <GlassCard
                  glowColor={card.glow}
                  className="flex h-full flex-col justify-between gap-4 hover:bg-slate-900/80"
                >
                  <div className="flex items-start justify-between">
                    <div className="rounded-xl border border-slate-700/80 bg-slate-900 p-3">
                      <Icon className={`h-6 w-6 ${card.accent}`} />
                    </div>
                    <span className="text-xs font-semibold text-slate-500">
                      OPEN →
                    </span>
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">{card.title}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {card.desc}
                    </p>
                  </div>
                </GlassCard>
              </Link>
            );
          })}
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <GlassCard glowColor="cyan">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-cyan-400" />
                <h3 className="font-bold text-white">Device WebAR Readiness</h3>
              </div>
              {capabilities ? (
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                  {capabilities.recommendedTier}
                </span>
              ) : null}
            </div>

            {!capabilities ? (
              <p className="text-xs text-slate-400">
                Inspecting camera, WebGL, WebXR, and motion sensors...
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-slate-400">Camera API</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {capabilities.hasGetUserMedia ? 'Supported' : 'Missing'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-slate-400">WebGL</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {capabilities.hasWebGL2
                        ? 'WebGL2'
                        : capabilities.hasWebGL
                        ? 'WebGL1'
                        : 'Unavailable'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-slate-400">WebXR AR</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {capabilities.supportsImmersiveAR ? 'Native' : 'Fallback'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-slate-400">Gyro/Motion</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {capabilities.hasDeviceOrientation ? 'Available' : 'Touch/Mouse'}
                    </div>
                  </div>
                </div>

                {capabilities.warnings.length > 0 ? (
                  <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                    {capabilities.warnings.map((w) => (
                      <div key={w} className="flex items-start gap-2">
                        <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>All native WebAR hardware checks passed!</span>
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          <GlassCard glowColor="amber">
            <div className="mb-3 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-400" />
              <h3 className="font-bold text-white">Play-Area Safety Reminder</h3>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              {SAFETY_RULES_CHECKLIST.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </section>
      </main>
    </div>
  );
}
