'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Lock, Sliders, Sparkles } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { listGameModes } from '@/features/game-modes/registry';
import type { CustomModeSettings, GameModeId } from '@/types/game';
import {
  DEFAULT_MATCH_DURATION_SECONDS,
  DEFAULT_PLAY_AREA_METERS,
  DEFAULT_SHRINK_INTERVAL_SECONDS,
  DEFAULT_STARTING_HP,
  DEFAULT_WEAPON,
} from '@/constants/game';

function CreateRoomInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = (searchParams.get('mode')?.toUpperCase() || 'SOLO') as GameModeId;
  const validModes: GameModeId[] = ['SOLO', 'DUO', 'SQUAD', 'CUSTOM'];

  const [gameMode, setGameMode] = useState<GameModeId>(
    validModes.includes(initialMode) ? initialMode : 'SOLO'
  );
  const [password, setPassword] = useState('');
  const [requiresPasswordOnQr, setRequiresPasswordOnQr] = useState(true);
  const [customSettings, setCustomSettings] = useState<CustomModeSettings>({
    maxPlayers: 12,
    teamSize: 2,
    startingHp: DEFAULT_STARTING_HP,
    matchDurationSeconds: DEFAULT_MATCH_DURATION_SECONDS,
    zoneStagesCount: 3,
    zoneShrinkIntervalSeconds: DEFAULT_SHRINK_INTERVAL_SECONDS,
    weaponDamage: DEFAULT_WEAPON.damage,
    friendlyFire: false,
    playAreaSizeMeters: DEFAULT_PLAY_AREA_METERS,
    requireCalibration: true,
    zoneDamagePerSecond: 6,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modes = listGameModes();

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.trim().length < 4) {
      setError('Room password must be at least 4 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameMode,
          password: password.trim(),
          requiresPasswordOnQr,
          customSettings: gameMode === 'CUSTOM' ? customSettings : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to create room');
        return;
      }

      if (typeof window !== 'undefined' && data.invitation) {
        sessionStorage.setItem(
          `aether_invite_${data.room.roomCode}`,
          JSON.stringify(data.invitation)
        );
      }

      router.push(`/lobby/${data.room.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error creating room');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />

      <main className="mx-auto max-w-4xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Private Match Hosting
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Create Private Room</h1>
          <p className="mt-1 text-sm text-slate-400">
            Rooms use scrypt-hashed passwords and HMAC-signed expiring QR invitations.
          </p>
        </div>

        <GlassCard>
          {error ? (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleCreateRoom} className="space-y-6">
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-300">
                Select Game Mode
              </label>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {modes.map((m) => {
                  const active = gameMode === m.id;
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => setGameMode(m.id)}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? 'border-cyan-400 bg-cyan-400/15 text-white'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-bold">{m.name}</div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {m.badgeText}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {gameMode === 'CUSTOM' ? (
              <div className="space-y-4 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sliders className="h-4 w-4" />
                  Custom Rulebook Configuration
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Max Players (2–32)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={32}
                      value={customSettings.maxPlayers}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          maxPlayers: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Team Size (1–8)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={customSettings.teamSize}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          teamSize: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Starting HP (25–500)
                    </label>
                    <input
                      type="number"
                      min={25}
                      max={500}
                      value={customSettings.startingHp}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          startingHp: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Match Duration (Seconds)
                    </label>
                    <input
                      type="number"
                      min={120}
                      max={3600}
                      step={30}
                      value={customSettings.matchDurationSeconds}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          matchDurationSeconds: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Zone Stages (2–6)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={6}
                      value={customSettings.zoneStagesCount}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          zoneStagesCount: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Shrink Interval (Seconds)
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={900}
                      step={15}
                      value={customSettings.zoneShrinkIntervalSeconds}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          zoneShrinkIntervalSeconds: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Weapon Damage (5–100)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={customSettings.weaponDamage}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          weaponDamage: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Stationary Arena Size (8–32m)
                    </label>
                    <input
                      type="number"
                      min={8}
                      max={32}
                      value={customSettings.playAreaSizeMeters}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          playAreaSizeMeters: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Zone Damage / Sec
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={customSettings.zoneDamagePerSecond}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          zoneDamagePerSecond: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-200">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={customSettings.friendlyFire}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          friendlyFire: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    Enable Friendly Fire
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={customSettings.requireCalibration}
                      onChange={(e) =>
                        setCustomSettings((s) => ({
                          ...s,
                          requireCalibration: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    Require AR Arena Calibration Before Combat
                  </label>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Room Password (Never stored in plaintext)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={4}
                    maxLength={64}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter secret room password"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-4 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-end pb-2">
                <label className="flex items-start gap-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={requiresPasswordOnQr}
                    onChange={(e) => setRequiresPasswordOnQr(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-cyan-400"
                  />
                  <span>
                    <strong className="flex items-center gap-1 text-white">
                      <Lock className="h-3.5 w-3.5 text-cyan-400" />
                      Require password after QR scan
                    </strong>
                    Friends scanning the QR code still enter the room password.
                  </span>
                </label>
              </div>
            </div>

            <ActionButton type="submit" loading={loading} className="w-full">
              <Sparkles className="h-4 w-4" />
              Create Private Room & Generate QR Invite
            </ActionButton>
          </form>
        </GlassCard>
      </main>
    </div>
  );
}

export default function CreateRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#050814] text-sm text-slate-400">
          Loading room builder...
        </div>
      }
    >
      <CreateRoomInner />
    </Suspense>
  );
}
