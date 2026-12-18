'use client';

import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Heart,
  LocateFixed,
  LogOut,
  Map as MapIcon,
  Pause,
  RotateCw,
  ScanFace,
  Shield,
  Smartphone,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { DEFAULT_WEAPON } from '@/constants/game';
import {
  normalizeAngleDelta,
  type MatchedCameraPerson,
  type ResolvedTargetLock,
} from '@/features/ar-engine/geo';
import type {
  ComputedZoneState,
  MatchPlayerState,
  Vector3Tuple,
} from '@/types/game';

const TacticalRealMap = dynamic(
  () => import('@/components/ar/TacticalRealMap').then((m) => m.TacticalRealMap),
  { ssr: false }
);

interface MatchHudOverlayProps {
  me: MatchPlayerState;
  players: MatchPlayerState[];
  isTeamMode: boolean;
  zoneState: ComputedZoneState;
  arenaCenterLat: number;
  arenaCenterLng: number;
  arenaRadiusMeters: number;
  myLat: number | null;
  myLng: number | null;
  gpsAccuracyM: number | null;
  headingDeg: number;
  localArenaPos: Vector3Tuple;
  remainingMatchSeconds: number;
  matchedPersons: MatchedCameraPerson[];
  targetLock: ResolvedTargetLock | null;
  activeShotTargetName: string | null;
  visionStatus: 'loading' | 'ready' | 'unavailable';
  requirePhoneInHand: boolean;
  reloadingLocal: boolean;
  insideSafeZone: boolean;
  damageFlash: boolean;
  hitMarkerActive: boolean;
  muzzleFlashActive: boolean;
  soundMuted: boolean;
  combatNotice: string | null;
  onLookDrag: (deltaDeg: number, deltaPitch: number) => void;
  onCalibrateAim: () => void;
  onTogglePhoneLock: () => void;
  onFire: () => void;
  onReload: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onExit: () => void;
}

function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function headingLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8] ?? 'N';
}

export function MatchHudOverlay({
  me,
  players,
  isTeamMode,
  zoneState,
  arenaCenterLat,
  arenaCenterLng,
  arenaRadiusMeters,
  myLat,
  myLng,
  gpsAccuracyM,
  headingDeg,
  localArenaPos,
  remainingMatchSeconds,
  matchedPersons,
  targetLock,
  activeShotTargetName,
  visionStatus,
  requirePhoneInHand,
  reloadingLocal,
  insideSafeZone,
  damageFlash,
  hitMarkerActive,
  muzzleFlashActive,
  soundMuted,
  combatNotice,
  onLookDrag,
  onCalibrateAim,
  onTogglePhoneLock,
  onFire,
  onReload,
  onToggleMute,
  onPause,
  onExit,
}: MatchHudOverlayProps) {
  const dragPrevRef = useRef<{ x: number; y: number } | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);

  const alivePlayers = players.filter((p) => p.isAlive);
  const teammates = players.filter(
    (p) => isTeamMode && p.teamNumber === me.teamNumber && p.userId !== me.userId
  );

  const hpPct = Math.max(0, Math.min(100, (me.hp / Math.max(1, me.maxHp)) * 100));
  const isReloading = reloadingLocal || me.isReloading;

  // Bearing from player's current local coords toward Safe Zone Center
  const dxZone = zoneState.currentCenter.x - localArenaPos.x;
  const dzZone = zoneState.currentCenter.z - localArenaPos.z;
  const zoneBearingDeg =
    ((Math.atan2(dxZone, -dzZone) * 180) / Math.PI + 360) % 360;
  const zoneDeltaDeg = normalizeAngleDelta(zoneBearingDeg, headingDeg);
  const zoneMarkerLeftPct = Math.max(6, Math.min(94, 50 + zoneDeltaDeg * 0.6));

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Peripheral Damage Flash Vignette */}
      {damageFlash ? (
        <div className="pointer-events-none fixed inset-0 z-30 border-[12px] border-rose-500/80 bg-rose-600/20" />
      ) : null}

      {/* Brief Muzzle Flash Pulse when Firing */}
      {muzzleFlashActive ? (
        <div className="pointer-events-none fixed bottom-20 right-16 z-30 h-28 w-28 rounded-full bg-cyan-300/35 blur-xl" />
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
          onLookDrag(dx * 0.28, -dy * 0.004);
        }}
        onPointerUp={() => {
          dragPrevRef.current = null;
        }}
        onPointerCancel={() => {
          dragPrevRef.current = null;
        }}
      />

      {/* THIN RED PERSON OUTLINES + SIDE-BY-SIDE OPPONENT NAMES ON CAMERA */}
      {matchedPersons.map((entry) => {
        const { box, opponent, distanceMeters, hasPhoneInHand, isCrosshairLocked } =
          entry;
        const labelTopPct = Math.max(4, Math.min(82, box.yNorm * 100 - 1.5));

        if (!opponent) {
          return (
            <div
              key={box.id}
              style={{
                left: `${box.xNorm * 100}%`,
                top: `${box.yNorm * 100}%`,
                width: `${box.widthNorm * 100}%`,
                height: `${box.heightNorm * 100}%`,
              }}
              className="pointer-events-none fixed rounded-md border border-dashed border-slate-400/45 transition-all duration-75"
            >
              <div className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
                {hasPhoneInHand ? 'NO TARGET' : 'NO PHONE • SKIP'}
              </div>
            </div>
          );
        }

        const opponentHpPct = Math.max(
          0,
          Math.min(100, (opponent.hp / Math.max(1, opponent.maxHp)) * 100)
        );

        return (
          <div key={box.id} className="pointer-events-none fixed inset-0">
            {/* Very thin 1px red outline around opponent so aiming stays sharp and unobstructed */}
            <div
              style={{
                left: `${box.xNorm * 100}%`,
                top: `${box.yNorm * 100}%`,
                width: `${box.widthNorm * 100}%`,
                height: `${box.heightNorm * 100}%`,
              }}
              className={`fixed rounded-sm border transition-all duration-75 ${
                isCrosshairLocked
                  ? 'border-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.55)]'
                  : 'border-rose-500/80'
              }`}
            />

            {/* Floating Opponent Name + HP + Phone Indicator directly over person */}
            <div
              style={{
                left: `${box.centerXNorm * 100}%`,
                top: `${labelTopPct}%`,
              }}
              className={`fixed -translate-x-1/2 -translate-y-full rounded-lg border px-2 py-0.5 text-center shadow-lg transition-all duration-75 ${
                isCrosshairLocked
                  ? 'border-rose-500 bg-slate-950/95'
                  : 'border-rose-500/60 bg-slate-950/85'
              }`}
            >
              <div className="flex items-center justify-center gap-1 whitespace-nowrap text-[10px] font-extrabold text-white">
                {isCrosshairLocked ? (
                  <span className="text-rose-400">LOCKED</span>
                ) : null}
                <span>{opponent.displayName}</span>
                {distanceMeters !== null ? (
                  <span className="text-cyan-300">{distanceMeters}m</span>
                ) : null}
                {hasPhoneInHand ? (
                  <Smartphone className="h-2.5 w-2.5 text-emerald-400" />
                ) : null}
              </div>
              <div className="mt-0.5 h-1 w-24 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-rose-500 transition-all"
                  style={{ width: `${opponentHpPct}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}

      {/* COMPASS FALLBACK LOCK (ONLY WHEN VISION AI IS UNAVAILABLE) */}
      {targetLock && !targetLock.visionBox ? (
        <div
          style={{
            left: `${targetLock.screenXNorm * 100}%`,
            top: `${targetLock.screenYNorm * 100}%`,
          }}
          className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2"
        >
          <div className="mb-2 -translate-y-10 rounded-xl border border-rose-500/70 bg-slate-950/90 px-2.5 py-1 text-center shadow-lg">
            <div className="flex items-center justify-center gap-1.5 whitespace-nowrap text-[11px] font-extrabold text-white">
              <span className="text-rose-400">COMPASS</span>
              <span>{targetLock.player.displayName}</span>
              <span className="text-cyan-300">{targetLock.distanceMeters}m</span>
            </div>
          </div>
          <div className="mx-auto h-9 w-9 rotate-45 rounded-sm border border-rose-500" />
        </div>
      ) : null}

      {/* TOP COMPASS + REAL MAP + TELEMETRY */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Real Interactive Map Minimap (Tap to Expand) */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setMapExpanded(true)}
            className="group relative overflow-hidden rounded-2xl border border-cyan-400/50 bg-slate-950/80 p-1 shadow-xl"
            aria-label="Expand tactical map"
          >
            <TacticalRealMap
              centerLat={arenaCenterLat}
              centerLng={arenaCenterLng}
              arenaRadiusMeters={arenaRadiusMeters}
              zoneState={zoneState}
              myUserId={me.userId}
              myTeamNumber={me.teamNumber}
              isTeamMode={isTeamMode}
              myLat={myLat}
              myLng={myLng}
              players={players}
              expanded={false}
            />
            <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/90 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
              <MapIcon className="h-2.5 w-2.5" />
              MAP
            </span>
          </button>

          {teammates.length > 0 ? (
            <div className="glass-panel space-y-1 rounded-xl p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                Squad
              </div>
              {teammates.map((ally) => (
                <div
                  key={ally.userId}
                  className="flex items-center justify-between gap-2 text-[10px]"
                >
                  <span className="truncate text-slate-200">
                    {ally.displayName}
                    {ally.disconnectedAt ? (
                      <span className="ml-1 text-amber-400">[DC]</span>
                    ) : null}
                  </span>
                  <span
                    className={
                      ally.isAlive ? 'font-bold text-emerald-300' : 'text-rose-400'
                    }
                  >
                    {ally.isAlive ? `${ally.hp}HP` : 'ELIM'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Top-Center: Tactical Compass Ribbon + Match/Zone Timers */}
        <div className="flex flex-col items-center gap-1.5">
          {/* Compass Heading Strip */}
          <div className="glass-panel relative w-52 overflow-hidden rounded-full px-3 py-1 sm:w-72">
            <div className="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-300">
              <span>{Math.round((headingDeg + 315) % 360)}°</span>
              <span className="text-sm font-black text-cyan-300">
                {headingLabel(headingDeg)} • {Math.round(headingDeg)}°
              </span>
              <span>{Math.round((headingDeg + 45) % 360)}°</span>
            </div>
            {/* Safe zone direction marker */}
            <div
              style={{ left: `${zoneMarkerLeftPct}%` }}
              className="absolute bottom-0 h-1.5 w-2.5 -translate-x-1/2 rounded-t bg-cyan-400"
              title="Safe Zone Center Direction"
            />
          </div>

          <div className="glass-panel flex items-center gap-3 rounded-2xl px-3.5 py-1.5 text-xs">
            <div className="text-center">
              <div className="text-[9px] uppercase text-slate-400">Alive</div>
              <div className="flex items-center gap-1 font-extrabold text-white">
                <Users className="h-3 w-3 text-cyan-400" />
                {alivePlayers.length}
              </div>
            </div>
            <div className="h-5 w-px bg-slate-700" />
            <div className="text-center">
              <div className="text-[9px] uppercase text-slate-400">Match</div>
              <div className="font-mono font-bold text-white">
                {formatTime(remainingMatchSeconds)}
              </div>
            </div>
            <div className="h-5 w-px bg-slate-700" />
            <div className="text-center">
              <div className="text-[9px] uppercase text-slate-400">
                Zone {zoneState.currentStage}/{zoneState.totalStages}
              </div>
              <div
                className={`font-mono font-bold ${
                  zoneState.phase === 'shrinking'
                    ? 'animate-pulse text-rose-400'
                    : 'text-amber-300'
                }`}
              >
                {zoneState.phase === 'final'
                  ? 'FINAL'
                  : zoneState.phase === 'shrinking'
                  ? `SHRINK ${formatTime(zoneState.secondsUntilNextTransition)}`
                  : formatTime(zoneState.secondsUntilNextTransition)}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-full px-3 py-0.5 text-[10px] font-bold text-slate-200">
            Safe Radius:{' '}
            <span className="text-cyan-300">
              {zoneState.currentRadiusMeters.toFixed(1)}m
            </span>
            {zoneState.phase !== 'final' ? (
              <span className="text-slate-400">
                {' '}
                → {zoneState.nextRadiusMeters}m
              </span>
            ) : null}
          </div>

          {combatNotice ? (
            <div className="rounded-full border border-cyan-400/60 bg-slate-950/90 px-3.5 py-1 text-xs font-bold text-cyan-200 shadow-lg">
              {combatNotice}
            </div>
          ) : null}

          {!insideSafeZone && me.isAlive ? (
            <div className="flex items-center gap-1.5 rounded-full border border-rose-500 bg-rose-600/85 px-3 py-1 text-xs font-bold text-white shadow-lg">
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

        {/* Top-Right: Controls + Sensor Telemetry */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              className="glass-panel rounded-xl p-2 text-slate-200 hover:border-cyan-400/50"
              aria-label="Toggle audio"
            >
              {soundMuted ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-cyan-300" />
              )}
            </button>
            <button
              type="button"
              onClick={onPause}
              className="glass-panel rounded-xl p-2 text-slate-200 hover:border-cyan-400/50"
              aria-label="Pause match"
            >
              <Pause className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="glass-panel rounded-xl border-rose-500/40 p-2 text-rose-300 hover:bg-rose-500/20"
              aria-label="Exit match"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <div className="glass-panel flex flex-col items-end gap-1 rounded-xl px-2.5 py-1.5 text-[10px]">
            <span className="flex items-center gap-1 text-slate-300">
              <LocateFixed className="h-3 w-3 text-cyan-400" />
              {gpsAccuracyM !== null ? `GPS ±${Math.round(gpsAccuracyM)}m` : 'GPS Pending'}
            </span>
            <span className="flex items-center gap-1 text-slate-300">
              <ScanFace className="h-3 w-3 text-emerald-400" />
              {visionStatus === 'ready'
                ? 'Vision AI Ready'
                : visionStatus === 'loading'
                ? 'Loading AI...'
                : 'Compass Lock'}
            </span>
            <button
              type="button"
              onClick={onTogglePhoneLock}
              className={`mt-0.5 flex items-center gap-1 rounded px-2 py-0.5 text-[9px] font-bold transition ${
                requirePhoneInHand
                  ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                  : 'bg-slate-800 text-cyan-300 hover:bg-slate-700'
              }`}
              title="Toggle strict phone-in-hand filter for bystanders"
            >
              <Smartphone className="h-2.5 w-2.5" />
              {requirePhoneInHand ? 'Phone Lock: STRICT' : 'Phone Lock: SMART'}
            </button>
            <button
              type="button"
              onClick={onCalibrateAim}
              className="mt-0.5 rounded bg-slate-800 px-2 py-0.5 text-[9px] font-bold text-cyan-300 hover:bg-slate-700"
            >
              Reset Compass
            </button>
          </div>
        </div>
      </div>

      {/* CENTER TARGETING RETICLE + ACTIVE TARGET NAME + HIT MARKER X */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className={`relative flex h-14 w-14 items-center justify-center rounded-full border-2 transition-all ${
            targetLock
              ? 'scale-110 border-rose-500 bg-rose-500/15 shadow-[0_0_24px_rgba(244,63,94,0.65)]'
              : 'border-cyan-300/65'
          }`}
        >
          <Crosshair
            className={`h-5 w-5 ${
              targetLock ? 'text-rose-400' : 'text-cyan-300/85'
            }`}
          />
          {hitMarkerActive ? (
            <X className="absolute h-10 w-10 text-rose-400 drop-shadow-[0_0_10px_rgba(244,63,94,0.95)]" />
          ) : null}
        </div>
        {activeShotTargetName ? (
          <div className="mt-2 whitespace-nowrap rounded-full border border-rose-400 bg-rose-600/90 px-2.5 py-0.5 text-center text-[10px] font-black tracking-wide text-white shadow-lg">
            FIRING: {activeShotTargetName}
          </div>
        ) : targetLock ? (
          <div className="mt-2 whitespace-nowrap rounded-full border border-rose-500/70 bg-slate-950/90 px-2.5 py-0.5 text-center text-[10px] font-bold text-rose-300 shadow">
            TARGET: {targetLock.player.displayName} ({targetLock.distanceMeters}m)
          </div>
        ) : null}
      </div>

      {/* BOTTOM TACTICAL BAR (HP + WEAPON + FIRE) */}
      {me.isAlive ? (
        <div className="flex items-end justify-between gap-3">
          {/* Player Health & Eliminations */}
          <div className="pointer-events-auto glass-panel min-w-[180px] rounded-2xl p-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-white">
                <Heart className="h-4 w-4 text-rose-400" />
                {me.hp} / {me.maxHp}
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
            <div className="mt-1 text-[10px] text-slate-400">
              Aim camera at opponent & tap FIRE
            </div>
          </div>

          {/* Ammo + Reload + Fire Trigger */}
          <div className="pointer-events-auto flex items-end gap-3">
            <div className="glass-panel rounded-2xl px-3.5 py-2.5 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                {DEFAULT_WEAPON.name}
              </div>
              <div className="mt-0.5 font-mono text-lg font-black text-white">
                {isReloading ? (
                  <span className="text-amber-300">RELOAD...</span>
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
              onPointerDown={(e) => {
                e.stopPropagation();
                onFire();
              }}
              disabled={isReloading || me.ammo <= 0}
              className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 font-black shadow-2xl transition active:scale-90 disabled:opacity-45 ${
                targetLock
                  ? 'border-rose-200 bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-rose-500/40'
                  : 'border-cyan-200 bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-cyan-500/30'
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
            ELIMINATED — Spectating Live Match
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Match standings will display automatically when the match ends.
          </p>
        </div>
      )}

      {/* EXPANDED FULL-SCREEN REAL TACTICAL MAP MODAL */}
      {mapExpanded ? (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md">
          <div className="w-full max-w-3xl space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-white">
                  Real-World Tactical Map
                </h2>
                <p className="text-xs text-slate-400">
                  Cyan: Current Safe Zone ({zoneState.currentRadiusMeters}m) • White dashed: Next Shrink ({zoneState.nextRadiusMeters}m)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapExpanded(false)}
                className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-white hover:border-cyan-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <TacticalRealMap
              centerLat={arenaCenterLat}
              centerLng={arenaCenterLng}
              arenaRadiusMeters={arenaRadiusMeters}
              zoneState={zoneState}
              myUserId={me.userId}
              myTeamNumber={me.teamNumber}
              isTeamMode={isTeamMode}
              myLat={myLat}
              myLng={myLng}
              players={players}
              expanded={true}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
