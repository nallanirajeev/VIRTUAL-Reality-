'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  QrCode,
  RefreshCw,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { TEAM_COLORS } from '@/constants/game';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type { RoomMemberInfo, RoomSummary } from '@/types/game';

interface InvitationView {
  id: string;
  inviteUrl: string;
  qrDataUrl: string;
  requiresPassword: boolean;
  expiresAt: string;
}

export default function LobbyPage({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const { roomCode } = use(params);
  const router = useRouter();
  const normalizedCode = roomCode.toUpperCase();

  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [members, setMembers] = useState<RoomMemberInfo[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [onlinePresenceIds, setOnlinePresenceIds] = useState<Set<string>>(
    new Set()
  );
  const [invitation, setInvitation] = useState<InvitationView | null>(() => {
    if (typeof window === 'undefined') return null;
    const cached = sessionStorage.getItem(`aether_invite_${normalizedCode}`);
    if (!cached) return null;
    try {
      return JSON.parse(cached) as InvitationView;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [eliminatedLockMsg, setEliminatedLockMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRoomState = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'ELIMINATED_LOCKED_OUT') {
          setEliminatedLockMsg(
            data.error ??
              'You were eliminated in this match. You cannot enter the room until the match completes.'
          );
          setError(null);
          return;
        }
        setError(data.error ?? 'Failed to load lobby.');
        return;
      }

      setEliminatedLockMsg(null);
      setRoom(data.room);
      setMembers(data.members ?? []);

      if (data.activeMatchId) {
        router.push(`/game/${data.activeMatchId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach lobby.');
    } finally {
      setLoading(false);
    }
  }, [normalizedCode, router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id ?? null);
    });

    const timer = window.setTimeout(() => {
      void loadRoomState();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [normalizedCode, loadRoomState]);

  useEffect(() => {
    if (!room?.id || !currentUserId) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`lobby-room-${room.id}`, {
        config: { presence: { key: currentUserId } },
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_members',
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          loadRoomState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${room.id}`,
        },
        () => {
          loadRoomState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'matches',
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          const newMatch = payload.new as { id?: string };
          if (newMatch.id) {
            router.push(`/game/${newMatch.id}`);
          }
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlinePresenceIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ userId: currentUserId, onlineAt: Date.now() });
        }
      });

    // Lightweight periodic sync fallback in case Realtime reconnects
    const poll = window.setInterval(loadRoomState, 5000);

    return () => {
      window.clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [room?.id, currentUserId, loadRoomState, router]);

  const myMember = members.find((m) => m.userId === currentUserId);
  const isHost = Boolean(room && currentUserId && room.hostId === currentUserId);
  const isTeamMode = Boolean(room && room.settings.teamSize > 1);
  const distinctTeamsCount = new Set(members.map((m) => m.teamNumber)).size;
  const hasOpposingTeams = !isTeamMode || distinctTeamsCount >= 2;
  const allReady =
    members.length >= 2 &&
    members.every((m) => m.isHost || m.isReady) &&
    hasOpposingTeams;

  async function handleSwitchTeam(teamNumber: number) {
    if (!room || !myMember || myMember.teamNumber === teamNumber) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id, teamNumber }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Unable to switch teams.');
      } else {
        await loadRoomState();
      }
    } finally {
      setActionLoading(false);
    }
  }

  async function handleToggleReady() {
    if (!room || !myMember) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms/ready', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id, isReady: !myMember.isReady }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error ?? 'Failed to toggle ready status');
      } else {
        await loadRoomState();
      }
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRotateQr() {
    if (!room) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/invitations/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Unable to rotate QR invitation');
        return;
      }
      setInvitation(data.invitation);
      sessionStorage.setItem(
        `aether_invite_${normalizedCode}`,
        JSON.stringify(data.invitation)
      );
    } finally {
      setActionLoading(false);
    }
  }

  async function handleStartMatch() {
    if (!room) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Cannot start match yet');
        return;
      }
      router.push(`/game/${data.matchId}`);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleLeaveRoom() {
    if (!room) {
      router.push('/dashboard');
      return;
    }
    setActionLoading(true);
    try {
      await fetch('/api/rooms/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id }),
      });
      router.push('/dashboard');
    } finally {
      setActionLoading(false);
    }
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError('Clipboard unavailable in this browser.');
    }
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8">
        {loading ? (
          <GlassCard>
            <p className="text-sm text-slate-300">Synchronizing waiting lobby...</p>
          </GlassCard>
        ) : null}

        {eliminatedLockMsg ? (
          <GlassCard glowColor="rose" className="max-w-lg space-y-4">
            <h2 className="text-xl font-black text-rose-300">
              Eliminated — Room Locked Until Match Ends
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              {eliminatedLockMsg}
            </p>
            <div className="flex gap-3">
              <ActionButton
                type="button"
                variant="secondary"
                onClick={() => void loadRoomState()}
              >
                Check Match Status
              </ActionButton>
              <ActionButton
                type="button"
                onClick={() => router.push('/dashboard')}
              >
                Return to Dashboard
              </ActionButton>
            </div>
          </GlassCard>
        ) : null}

        {error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            {error}
          </div>
        ) : null}

        {room ? (
          <>
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-cyan-400/30 bg-cyan-400/15 px-3 py-0.5 text-xs font-bold text-cyan-300">
                    {room.gameMode} MODE
                  </span>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-0.5 text-xs text-slate-300">
                    {room.arenaRadiusMeters}m Outdoor Map Zone
                  </span>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-0.5 text-xs text-amber-300">
                    Expires {new Date(room.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <h1 className="mt-2 text-3xl font-black tracking-tight text-white">
                  Room <span className="font-mono text-cyan-300">{room.roomCode}</span>
                </h1>
              </div>

              <div className="flex flex-wrap gap-2">
                <ActionButton
                  type="button"
                  variant="secondary"
                  onClick={() => copyText('code', room.roomCode)}
                >
                  {copiedKey === 'code' ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  Copy ID
                </ActionButton>
                <ActionButton
                  type="button"
                  variant="danger"
                  onClick={handleLeaveRoom}
                  disabled={actionLoading}
                >
                  <LogOut className="h-4 w-4" />
                  Leave Lobby
                </ActionButton>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <GlassCard>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users className="h-5 w-5 text-cyan-400" />
                      <h2 className="text-lg font-bold text-white">
                        Squad Roster ({members.length} / {room.maxPlayers})
                      </h2>
                    </div>
                    <span className="text-xs text-slate-400">
                      {room.settings.startingHp} HP • {room.settings.zoneStagesCount} Zone Stages
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {members.map((member) => {
                      const online =
                        onlinePresenceIds.size === 0
                          ? member.isConnected
                          : onlinePresenceIds.has(member.userId);
                      const teamColor =
                        TEAM_COLORS[member.teamNumber] ?? member.avatarColor;
                      return (
                        <div
                          key={member.id}
                          className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-slate-950"
                              style={{ backgroundColor: member.avatarColor }}
                            >
                              {member.displayName.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center gap-2 font-bold text-white">
                                <span>{member.displayName}</span>
                                {member.isHost ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                    <Crown className="h-3 w-3" />
                                    HOST
                                  </span>
                                ) : null}
                                {room.settings.teamSize > 1 ? (
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                    style={{
                                      backgroundColor: `${teamColor}22`,
                                      color: teamColor,
                                    }}
                                  >
                                    TEAM {member.teamNumber}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-slate-400">
                                <span>@{member.username}</span>
                                {online ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-400">
                                    <Wifi className="h-3 w-3" /> Online
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    <WifiOff className="h-3 w-3" /> Reconnecting
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${
                              member.isHost || member.isReady
                                ? 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {member.isHost
                              ? 'HOST READY'
                              : member.isReady
                              ? 'READY'
                              : 'NOT READY'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {isTeamMode && myMember ? (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-200">
                          Switch Your Team (Current: Team {myMember.teamNumber})
                        </span>
                        {!hasOpposingTeams && members.length >= 2 ? (
                          <span className="text-amber-300">
                            Need at least 2 opposing teams to start
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {Array.from(
                          {
                            length: Math.min(
                              6,
                              Math.max(2, Math.ceil(room.maxPlayers / room.settings.teamSize))
                            ),
                          },
                          (_, idx) => idx + 1
                        ).map((teamNum) => {
                          const active = myMember.teamNumber === teamNum;
                          const color = TEAM_COLORS[teamNum] ?? '#22d3ee';
                          return (
                            <button
                              key={teamNum}
                              type="button"
                              disabled={actionLoading || active}
                              onClick={() => void handleSwitchTeam(teamNum)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                active
                                  ? 'border-cyan-400 bg-cyan-400/20 text-white'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                              }`}
                              style={active ? { borderColor: color, color } : undefined}
                            >
                              Team {teamNum}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-5 flex flex-wrap gap-3">
                    {!isHost && myMember ? (
                      <ActionButton
                        type="button"
                        onClick={handleToggleReady}
                        loading={actionLoading}
                        variant={myMember.isReady ? 'secondary' : 'primary'}
                        className="flex-1"
                      >
                        {myMember.isReady ? 'Set Unready' : 'Mark Ready'}
                      </ActionButton>
                    ) : null}

                    {isHost ? (
                      <ActionButton
                        type="button"
                        onClick={handleStartMatch}
                        loading={actionLoading}
                        disabled={!allReady}
                        className="flex-1"
                      >
                        <Play className="h-4 w-4" />
                        {members.length < 2
                          ? 'Waiting for 2+ Players'
                          : !hasOpposingTeams
                          ? 'Need 2+ Opposing Teams'
                          : allReady
                          ? 'Start AR Battle Royale'
                          : 'Waiting for Players Ready'}
                      </ActionButton>
                    ) : null}
                  </div>
                </GlassCard>
              </div>

              <div className="space-y-4 lg:col-span-5">
                <GlassCard glowColor="purple">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-5 w-5 text-purple-400" />
                      <h2 className="font-bold text-white">Room QR Invitation</h2>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Shield className="h-3.5 w-3.5 text-emerald-400" />
                      Signed & Expiring
                    </span>
                  </div>

                  {invitation ? (
                    <div className="space-y-4">
                      <div className="flex justify-center rounded-2xl bg-white p-4">
                        <Image
                          src={invitation.qrDataUrl}
                          alt={`Join room ${room.roomCode} QR Code`}
                          width={208}
                          height={208}
                          unoptimized
                          className="h-52 w-52"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <ActionButton
                          type="button"
                          variant="secondary"
                          className="flex-1"
                          onClick={() => copyText('invite', invitation.inviteUrl)}
                        >
                          {copiedKey === 'invite' ? (
                            <Check className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                          Copy Invitation Link
                        </ActionButton>
                        {isHost ? (
                          <ActionButton
                            type="button"
                            variant="secondary"
                            onClick={handleRotateQr}
                            loading={actionLoading}
                          >
                            <RefreshCw className="h-4 w-4" />
                            Revoke & Rotate
                          </ActionButton>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300">
                      <p>
                        {isHost
                          ? 'Generate a fresh signed QR invitation link to display here.'
                          : `Share Room ID ${room.roomCode} and the room password with friends, or ask the host for the QR screen.`}
                      </p>
                      {isHost ? (
                        <ActionButton
                          type="button"
                          onClick={handleRotateQr}
                          loading={actionLoading}
                          className="w-full"
                        >
                          <QrCode className="h-4 w-4" />
                          Generate QR Invitation
                        </ActionButton>
                      ) : null}
                    </div>
                  )}
                </GlassCard>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
