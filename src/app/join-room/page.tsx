'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Hash, KeyRound, QrCode, ShieldAlert } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { QrScannerPanel } from '@/components/qr/QrScannerPanel';
import { ActionButton, GlassCard } from '@/components/ui/primitives';

interface InvitePreview {
  valid: boolean;
  roomId: string;
  roomCode: string;
  gameMode: string;
  requiresPassword: boolean;
  currentPlayers: number;
  maxPlayers: number;
  hostUsername: string;
  expiresAt: string;
}

function JoinRoomInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';
  const codeFromUrl = searchParams.get('code') ?? '';

  const [tab, setTab] = useState<'qr' | 'manual'>(
    tokenFromUrl ? 'qr' : 'manual'
  );
  const [roomCode, setRoomCode] = useState(codeFromUrl.toUpperCase());
  const [password, setPassword] = useState('');
  const [invitationToken, setInvitationToken] = useState(tokenFromUrl);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [validating, setValidating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateToken = useCallback(async (tokenToCheck: string) => {
    setError(null);
    setValidating(true);
    setPreview(null);
    try {
      const res = await fetch('/api/invitations/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenToCheck }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setError(data.error ?? 'Invitation is invalid or expired.');
        return;
      }
      setPreview(data as InvitePreview);
      setRoomCode(data.roomCode);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify QR invitation.'
      );
    } finally {
      setValidating(false);
    }
  }, []);

  useEffect(() => {
    if (!tokenFromUrl) return;
    const timer = window.setTimeout(() => {
      void validateToken(tokenFromUrl);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tokenFromUrl, validateToken]);

  function handleQrDecoded(rawText: string) {
    setError(null);
    try {
      const url = new URL(rawText);
      const token = url.searchParams.get('token');
      const code = url.searchParams.get('code');
      if (token) {
        setInvitationToken(token);
        if (code) setRoomCode(code.toUpperCase());
        validateToken(token);
        return;
      }
    } catch {
      // Raw text may directly be the signed token
    }

    if (rawText.includes('.')) {
      setInvitationToken(rawText.trim());
      validateToken(rawText.trim());
    } else {
      setError('Unrecognized QR code. Scan an Aether Arena room invitation QR.');
    }
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setJoining(true);

    try {
      const payload =
        tab === 'qr' && invitationToken
          ? { invitationToken, password: password.trim() || undefined }
          : { roomCode: roomCode.trim().toUpperCase(), password: password.trim() };

      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Unable to join room.');
        return;
      }

      router.push(`/lobby/${data.room.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error joining room.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />

      <main className="mx-auto max-w-2xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Private Room Entry
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Join Room</h1>
          <p className="mt-1 text-sm text-slate-400">
            Scan a friend’s QR invitation or manually enter the Room ID & password.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-1.5">
          <button
            type="button"
            onClick={() => {
              setTab('qr');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
              tab === 'qr'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <QrCode className="h-4 w-4" />
            QR Code Join
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('manual');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
              tab === 'manual'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Hash className="h-4 w-4" />
            Manual Room ID
          </button>
        </div>

        {error ? (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {tab === 'qr' && !preview ? (
          <div className="space-y-4">
            <QrScannerPanel onDecoded={handleQrDecoded} />
            {validating ? (
              <GlassCard>
                <p className="text-center text-sm text-cyan-300">
                  Verifying invitation signature & expiration...
                </p>
              </GlassCard>
            ) : null}
          </div>
        ) : null}

        {tab === 'qr' && preview ? (
          <GlassCard glowColor="emerald">
            <div className="mb-4 flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-bold">Invitation Verified</span>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs">
              <div>
                <div className="text-slate-400">Room Code</div>
                <div className="mt-0.5 font-mono text-base font-bold text-white">
                  {preview.roomCode}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Game Mode</div>
                <div className="mt-0.5 font-bold text-cyan-300">
                  {preview.gameMode}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Host</div>
                <div className="mt-0.5 font-semibold text-white">
                  @{preview.hostUsername}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Capacity</div>
                <div className="mt-0.5 font-semibold text-white">
                  {preview.currentPlayers} / {preview.maxPlayers}
                </div>
              </div>
            </div>

            <form onSubmit={handleJoinSubmit} className="space-y-4">
              {preview.requiresPassword ? (
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                    Enter Room Password
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Room password from host"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-4 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div className="flex gap-3">
                <ActionButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setPreview(null);
                    setInvitationToken('');
                  }}
                >
                  Scan Another
                </ActionButton>
                <ActionButton type="submit" loading={joining} className="flex-1">
                  Join Room Lobby
                </ActionButton>
              </div>
            </form>
          </GlassCard>
        ) : null}

        {tab === 'manual' ? (
          <GlassCard>
            <form onSubmit={handleJoinSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Room ID / Code
                </label>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="e.g. A7K9M2"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-4 font-mono text-sm uppercase tracking-widest text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Room Password
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-4 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <ActionButton type="submit" loading={joining} className="w-full">
                Join Private Room
              </ActionButton>
            </form>
          </GlassCard>
        ) : null}
      </main>
    </div>
  );
}

export default function JoinRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#050814] text-sm text-slate-400">
          Loading room join console...
        </div>
      }
    >
      <JoinRoomInner />
    </Suspense>
  );
}
