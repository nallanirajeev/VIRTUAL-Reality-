'use client';

import { useRef } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Heart,
  LogOut,
  Pause,
  RotateCw,
  Shield,
  Users,
  Zap,
} from 'lucide-react';
import { DEFAULT_WEAPON, TEAM_COLORS } from '@/constants/game';
import type {
  ARSupportTier,
  ComputedZoneState,
  MatchPlayerState,
  Vector3Tuple,
} from '@/types/game';

interface MatchHudOverlayProps {
  me: MatchPlayerState;
  players: MatchPlayerState[];
  isTeamMode: boolean;
  zoneState: ComputedZoneState;
  remainingMatchSeconds: number;
  lockedTargetId: string | null;
  reloadingLocal: boolean;
  arTier: ARSupportTier;
  insideSafeZone: boolean;
  damageFlash: boolean;
  combatNotice: string | null;
  localArenaPos: Vector3Tuple;
  onMoveInput: (dx: number, dz: number) => void;
  onLookDrag: (deltaYaw: number, deltaPitch: number) => void;
  onFire: () => void;
  onReload: () => void;
  onRecalibrate: () => void;
  onPause: () => void;
  onExit: () => void;
}

function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MatchHudOverlay({
  me,
  players,
  isTeamMode,
  zoneState,
  remainingMatchSeconds,
  lockedTargetId,
  reloadingLocal,
  arTier,
  insideSafeZone,
  damageFlash,
  combatNotice,
  localArenaPos,
  onMoveInput,
  onLookDrag,
  onFire,
  onReload,
  onRecalibrate,
  onPause,
  onExit,
}: MatchHudOverlayProps) {
  const dragPrevRef = useRef<{ x: number; y: number } | null>(null);
  const moveTimerRef = useRef<number | null>(null);

  const alivePlayers = players.filter((p) => p.isAlive);
  const teammates = players.filter(
    (p) => isTeamMode && p.teamNumber === me.teamNumber && p.userId !== me.userId
  );

  const hpPct = Math.max(0, Math.min(100, (me.hp / Math.max(1, me.maxHp)) * 100));
  const isReloading = reloadingLocal || me.isReloading;

  function startHoldMove(dx: number, dz: number) {
    if (moveTimerRef.current !== null) {
      window.clearInterval(moveTimerRef.current);
    }
    onMoveInput(dx, dz);
    moveTimerRef.current = window.setInterval(() => {
      onMoveInput(dx, dz);
    }, 50);
  }

  function stopHoldMove() {
    if (moveTimerRef.current !== null) {
      window.clearInterval(moveTimerRef.current);
      moveTimerRef.current = null;
    }
  }

  // Minimap coordinate mapping [-halfExtent, +halfExtent] -> [0, 96]
  const mapSize = 96;
  const half = Math.max(1, zoneState.playAreaHalfExtentMeters);
  const toMapCoord = (v: number) =>
    Math.max(4, Math.min(mapSize - 4, ((v + half) / (half * 2)) * mapSize));
  const zoneMapRadius = (zoneState.currentRadiusMeters / (half * 2)) * mapSize;
  const nextZoneMapRadius = (zoneState.nextRadiusMeters / (half * 2)) * mapSize;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Peripheral Damage Flash Vignette */}
      {damageFlash ? (
        <div className="pointer-events-none fixed inset-0 z-30 border-[10px] border-rose-500/70 bg-rose-600/15 transition-opacity duration-200" />
      ) : null}

      {/* Touch look surface behind HUD controls */}
      <div
        className="pointer-events-auto absolute inset-0 -z-10"
        onPointerDown={(e) => {
          dragPrevRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragPrevRef.current) return;
          const dx = e.clientX - dragPrevRef.current.x;
          const dy = e.clientY - dragPrevRef.current.y;
          dragPrevRef.current = { x: e.clientX, y: e.clientY };
          onLookDrag(-dx * 0.0055, -dy * 0.0045);
        }}
        onPointerUp={() => {
          dragPrevRef.current = null;
        }}
        onPointerCancel={() => {
          dragPrevRef.current = null;
        }}
      />

      {/* TOP HUD BAR */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* Left: Personal HP & Teammates */}
        <div className="pointer-events-auto space-y-2">
          <div className="glass-panel min-w-[205px] rounded-2xl p-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-white">
                <Heart className="h-4 w-4 text-rose-400" />
                HP {me.hp} / {me.maxHp}
              </span>
              <span className="text-cyan-300">{me.eliminations} ELIM</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className={`h-full transition-all duration-200 ${
                  hpPct > 50
                    ? 'bg-emerald-400'
                    : hpPct > 25
                    ? 'bg-amber-400'
                    : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
              <span>{arTier}</span>
              <button
                type="button"
                onClick={onRecalibrate}
                className="font-semibold text-cyan-400 hover:underline"
              >
                Recalibrate AR
              </button>
            </div>
          </div>

          {teammates.length > 0 ? (
            <div className="glass-panel space-y-1.5 rounded-xl p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Squad Health
              </div>
              {teammates.map((ally) => (
                <div
                  key={ally.userId}
                  className="flex items-center justify-between gap-3 text-[11px]"
                >
                  <span className="truncate text-slate-200">
                    {ally.displayName}
                    {ally.disconnectedAt ? (
                      <span className="ml-1 text-[9px] text-amber-400">[DC]</span>
                    ) : null}
                  </span>
                  <span
                    className={
                      ally.isAlive ? 'font-bold text-emerald-300' : 'text-rose-400'
                    }
                  >
                    {ally.isAlive ? `${ally.hp} HP` : 'ELIM'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Center: Match Timer, Alive Count & Safe Zone Countdown */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="glass-panel flex items-center gap-4 rounded-2xl px-4 py-2 text-xs">
            <div className="text-center">
              <div className="text-[10px] uppercase text-slate-400">Alive</div>
              <div className="flex items-center gap-1 font-extrabold text-white">
                <Users className="h-3.5 w-3.5 text-cyan-400" />
                {alivePlayers.length}
              </div>
            </div>
            <div className="h-6 w-px bg-slate-700" />
            <div className="text-center">
              <div className="text-[10px] uppercase text-slate-400">Match</div>
              <div className="font-mono font-bold text-white">
                {formatTime(remainingMatchSeconds)}
              </div>
            </div>
            <div className="h-6 w-px bg-slate-700" />
            <div className="text-center">
              <div className="text-[10px] uppercase text-slate-400">
                Zone {zoneState.currentStage}/{zoneState.totalStages}
              </div>
              <div className="font-mono font-bold text-amber-300">
                {zoneState.phase === 'final'
                  ? 'FINAL'
                  : formatTime(zoneState.secondsUntilNextTransition)}
              </div>
            </div>
          </div>

          {combatNotice ? (
            <div className="rounded-full border border-cyan-400/60 bg-slate-950/85 px-3.5 py-1 text-xs font-bold text-cyan-200 shadow-lg">
              {combatNotice}
            </div>
          ) : null}

          {!insideSafeZone && me.isAlive ? (
            <div className="flex items-center gap-1.5 rounded-full border border-rose-500 bg-rose-600/80 px-3 py-1 text-xs font-bold text-white shadow-lg">
              <AlertTriangle className="h-3.5 w-3.5" />
              OUTSIDE SAFE ZONE (-{zoneState.damagePerSecond} HP/s)
            </div>
          ) : zoneState.warningActive && zoneState.warningMessage ? (
            <div className="flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur-md">
              <AlertTriangle className="h-3.5 w-3.5" />
              {zoneState.warningMessage}
            </div>
          ) : null}
        </div>

        {/* Right: Tactical Mini-Radar + Pause/Exit */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onPause}
              className="glass-panel rounded-xl p-2.5 text-slate-200 hover:border-cyan-400/50"
              aria-label="Pause match"
            >
              <Pause className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="glass-panel rounded-xl border-rose-500/40 p-2.5 text-rose-300 hover:bg-rose-500/20"
              aria-label="Exit match"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          {/* Stationary Arena Radar */}
          <div className="glass-panel rounded-2xl p-2">
            <svg width={mapSize} height={mapSize} className="rounded-xl bg-slate-950/90">
              {/* Current Safe Zone */}
              <circle
                cx={toMapCoord(zoneState.currentCenter.x)}
                cy={toMapCoord(zoneState.currentCenter.z)}
                r={zoneMapRadius}
                fill="rgba(34,211,238,0.1)"
                stroke="#22d3ee"
                strokeWidth={1.5}
              />
              {/* Next Safe Zone */}
              {zoneState.phase !== 'final' ? (
                <circle
                  cx={toMapCoord(zoneState.nextCenter.x)}
                  cy={toMapCoord(zoneState.nextCenter.z)}
                  r={nextZoneMapRadius}
                  fill="none"
                  stroke="#f8fafc"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
              ) : null}
              {/* Teammates */}
              {players
                .filter((p) => p.isAlive && p.userId !== me.userId)
                .map((p) => {
                  const ally = isTeamMode && p.teamNumber === me.teamNumber;
                  if (!ally) return null;
                  return (
                    <circle
                      key={p.userId}
                      cx={toMapCoord(p.posX)}
                      cy={toMapCoord(p.posZ)}
                      r={3}
                      fill={TEAM_COLORS[p.teamNumber] ?? '#34d399'}
                    />
                  );
                })}
              {/* Local Player */}
              <circle
                cx={toMapCoord(localArenaPos.x)}
                cy={toMapCoord(localArenaPos.z)}
                r={3.5}
                fill="#ffffff"
                stroke="#22d3ee"
                strokeWidth={1.5}
              />
            </svg>
          </div>
        </div>
      </div>

      {/* CENTER TARGETING RETICLE */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-all ${
            lockedTargetId
              ? 'scale-110 border-rose-500 bg-rose-500/15 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
              : 'border-cyan-300/60'
          }`}
        >
          <Crosshair
            className={`h-5 w-5 ${
              lockedTargetId ? 'text-rose-400' : 'text-cyan-300/80'
            }`}
          />
        </div>
      </div>

      {/* BOTTOM TACTICAL CONTROLS */}
      {me.isAlive ? (
        <div className="flex items-end justify-between gap-4">
          {/* Stationary Arena Movement Pad (avoids unsafe street walking) */}
          <div className="pointer-events-auto glass-panel grid grid-cols-3 gap-1 rounded-2xl p-2">
            <div />
            <button
              type="button"
              onPointerDown={() => startHoldMove(0, -1)}
              onPointerUp={stopHoldMove}
              onPointerLeave={stopHoldMove}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800/90 text-xs font-bold text-white active:bg-cyan-400 active:text-slate-950"
            >
              ↑
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => startHoldMove(-1, 0)}
              onPointerUp={stopHoldMove}
              onPointerLeave={stopHoldMove}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800/90 text-xs font-bold text-white active:bg-cyan-400 active:text-slate-950"
            >
              ←
            </button>
            <button
              type="button"
              onPointerDown={() => startHoldMove(0, 1)}
              onPointerUp={stopHoldMove}
              onPointerLeave={stopHoldMove}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800/90 text-xs font-bold text-white active:bg-cyan-400 active:text-slate-950"
            >
              ↓
            </button>
            <button
              type="button"
              onPointerDown={() => startHoldMove(1, 0)}
              onPointerUp={stopHoldMove}
              onPointerLeave={stopHoldMove}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800/90 text-xs font-bold text-white active:bg-cyan-400 active:text-slate-950"
            >
              →
            </button>
          </div>

          {/* Weapon Status + Reload + Fire Trigger */}
          <div className="pointer-events-auto flex items-end gap-3">
            <div className="glass-panel rounded-2xl px-3.5 py-2.5 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                {DEFAULT_WEAPON.name}
              </div>
              <div className="mt-0.5 font-mono text-lg font-black text-white">
                {isReloading ? (
                  <span className="text-amber-300">RELOADING...</span>
                ) : (
                  <>
                    {me.ammo}{' '}
                    <span className="text-xs text-slate-400">/ {me.maxAmmo}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onReload}
                disabled={isReloading || me.ammo >= me.maxAmmo}
                className="mt-1 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40"
              >
                <RotateCw className="h-3 w-3" />
                Reload
              </button>
            </div>

            <button
              type="button"
              onClick={onFire}
              disabled={isReloading || me.ammo <= 0}
              className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 font-black shadow-2xl transition active:scale-95 disabled:opacity-45 ${
                lockedTargetId
                  ? 'border-rose-300 bg-gradient-to-br from-rose-500 to-orange-500 text-white'
                  : 'border-cyan-200 bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950'
              }`}
            >
              <Zap className="h-6 w-6" />
              <span className="text-[11px] tracking-wider">FIRE</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="pointer-events-auto mx-auto glass-panel rounded-2xl border-rose-500/40 px-6 py-3 text-center">
          <div className="flex items-center justify-center gap-2 text-sm font-bold text-rose-300">
            <Shield className="h-4 w-4" />
            ELIMINATED — Spectating Active Match
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Final match standings will appear automatically when the battle ends.
          </p>
        </div>
      )}
    </div>
  );
}
