'use client';

import { Crown, RotateCcw, Trophy, Users } from 'lucide-react';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { TEAM_COLORS } from '@/constants/game';
import type { MatchStateSnapshot } from '@/types/game';

interface MatchResultsOverlayProps {
  snapshot: MatchStateSnapshot;
  currentUserId: string;
  isHost: boolean;
  onReturnDashboard: () => void;
  onHostRematch: () => void;
}

export function MatchResultsOverlay({
  snapshot,
  currentUserId,
  isHost,
  onReturnDashboard,
  onHostRematch,
}: MatchResultsOverlayProps) {
  const isTeamMode = snapshot.settings.teamSize > 1;
  const winnerPlayer = snapshot.players.find(
    (p) => p.userId === snapshot.winnerUserId
  );

  const sortedPlayers = [...snapshot.players].sort(
    (a, b) =>
      (a.placement ?? 99) - (b.placement ?? 99) ||
      b.eliminations - a.eliminations ||
      b.damageDealt - a.damageDealt
  );

  const durationSecs = snapshot.endedAt
    ? Math.max(
        1,
        Math.round(
          (new Date(snapshot.endedAt).getTime() -
            new Date(snapshot.startedAt).getTime()) /
            1000
        )
      )
    : 0;

  const myPlayer = snapshot.players.find((p) => p.userId === currentUserId);
  const iWon = isTeamMode
    ? myPlayer?.teamNumber === snapshot.winnerTeam
    : snapshot.winnerUserId === currentUserId;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/90 p-4 backdrop-blur-xl">
      <div className="w-full max-w-2xl space-y-5">
        <GlassCard glowColor={iWon ? 'emerald' : 'cyan'} className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 shadow-xl">
            <Trophy className="h-8 w-8" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
            {snapshot.gameMode} Match Complete • {Math.floor(durationSecs / 60)}m{' '}
            {durationSecs % 60}s
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">
            {iWon ? 'VICTORY SECURED' : 'MATCH COMPLETE'}
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            {isTeamMode
              ? `Winning Squad: Team ${snapshot.winnerTeam ?? '-'}`
              : `Winner: ${winnerPlayer?.displayName ?? 'Champion'}`}
          </p>
        </GlassCard>

        <GlassCard>
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-cyan-400" />
            Final Standings
          </div>
          <div className="space-y-2">
            {sortedPlayers.map((p, idx) => {
              const isWinnerRow = isTeamMode
                ? p.teamNumber === snapshot.winnerTeam
                : p.userId === snapshot.winnerUserId;
              const teamColor = TEAM_COLORS[p.teamNumber] ?? p.avatarColor;
              return (
                <div
                  key={p.userId}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                    isWinnerRow
                      ? 'border-amber-400/50 bg-amber-400/10'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-5 font-mono font-bold text-slate-400">
                      #{p.placement ?? idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-white">
                        {isWinnerRow ? (
                          <Crown className="h-3.5 w-3.5 text-amber-400" />
                        ) : null}
                        <span>{p.displayName}</span>
                        {p.userId === currentUserId ? (
                          <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-[10px] text-cyan-300">
                            YOU
                          </span>
                        ) : null}
                      </div>
                      {isTeamMode ? (
                        <span style={{ color: teamColor }} className="text-[10px] font-bold">
                          Team {p.teamNumber}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-slate-300">
                    <span>
                      <strong className="text-white">{p.eliminations}</strong> elims
                    </span>
                    <span>
                      <strong className="text-white">{p.damageDealt}</strong> dmg
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <ActionButton
              type="button"
              variant="secondary"
              onClick={onReturnDashboard}
              className="flex-1"
            >
              Return to Dashboard
            </ActionButton>
            {isHost ? (
              <ActionButton
                type="button"
                onClick={onHostRematch}
                className="flex-1"
              >
                <RotateCcw className="h-4 w-4" />
                Host Rematch (Reopen Room)
              </ActionButton>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-400">
                Only the host can start a rematch
              </div>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
