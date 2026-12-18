'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Compass,
  QrCode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ARCameraFeed } from '@/components/ar/ARCameraFeed';
import {
  toActiveProjectile,
  type ActiveProjectileEffect,
} from '@/components/game/ARBattleCanvas';
import { MatchHudOverlay } from '@/components/game/MatchHudOverlay';
import { MatchResultsOverlay } from '@/components/game/MatchResultsOverlay';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { DEFAULT_WEAPON, SAFETY_RULES_CHECKLIST } from '@/constants/game';
import { createManualArenaCalibration } from '@/features/ar-engine/calibration';
import { detectDeviceCapabilities } from '@/features/ar-engine/compatibility';
import {
  computeZoneStateAt,
  isPositionInsideSafeZone,
} from '@/features/safe-zone/zone-engine';
import {
  buildCalibrationMarkerPayload,
  generateQrDataUrl,
} from '@/lib/qr/qr-service';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
  ArenaCalibrationState,
  ARSupportTier,
  MatchStateSnapshot,
  RealtimeCombatVisualEvent,
  RealtimePoseBroadcast,
  Vector3Tuple,
} from '@/types/game';

const ARBattleCanvas = dynamic(
  () =>
    import('@/components/game/ARBattleCanvas').then((m) => m.ARBattleCanvas),
  { ssr: false }
);

export default function GameMatchPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = use(params);
  const router = useRouter();

  const [snapshot, setSnapshot] = useState<MatchStateSnapshot | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Lifecycle stages: safety-permission -> calibrating -> combat
  const [safetyAccepted, setSafetyAccepted] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<
    'pending' | 'active' | 'denied' | 'unsupported'
  >('pending');
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [arTier, setArTier] = useState<ARSupportTier>('camera-sensor-ar');
  const [highQuality] = useState(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('aether_gfx_high') !== 'false'
      : true
  );
  const [hapticsEnabled] = useState(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('aether_haptics') !== 'false'
      : true
  );

  const [calibration, setCalibration] = useState<ArenaCalibrationState>({
    isCalibrated: false,
    method: null,
    originOffset: { x: 0, y: -1.35, z: -4.5 },
    yawOffsetRad: 0,
    playAreaSizeMeters: 16,
    calibratedAtMs: null,
    markerDetectedId: null,
  });
  const [calibrationQrUrl, setCalibrationQrUrl] = useState<string | null>(null);
  const [showMarkerSheet, setShowMarkerSheet] = useState(false);

  // Real-time local pose & look state
  const [localArenaPos, setLocalArenaPos] = useState<Vector3Tuple>({
    x: 0,
    y: 0,
    z: 0,
  });
  const [lookYaw, setLookYaw] = useState(0);
  const [lookPitch, setLookPitch] = useState(0);
  const [ambientColor, setAmbientColor] = useState('#e2e8f0');
  const [ambientIntensity, setAmbientIntensity] = useState(0.85);
  const [lockedTargetId, setLockedTargetId] = useState<string | null>(null);
  const [reloadingLocal, setReloadingLocal] = useState(false);
  const [recoilImpulse, setRecoilImpulse] = useState(0);
  const [projectiles, setProjectiles] = useState<ActiveProjectileEffect[]>([]);
  const [hitFlashes, setHitFlashes] = useState<Record<string, number>>({});
  const [damageFlash, setDamageFlash] = useState(false);
  const [combatNotice, setCombatNotice] = useState<string | null>(null);
  const [webxrSession, setWebxrSession] = useState<XRSession | null>(null);
  const [paused, setPaused] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);

  const hudRootRef = useRef<HTMLDivElement | null>(null);
  const prevHpRef = useRef<number | null>(null);
  const aimRef = useRef<{
    originArena: Vector3Tuple;
    directionArena: Vector3Tuple;
    lockedTargetId: string | null;
  }>({
    originArena: { x: 0, y: 1.48, z: 0 },
    directionArena: { x: 0, y: 0, z: -1 },
    lockedTargetId: null,
  });
  const shotSeqRef = useRef(1);
  const seededSpawnRef = useRef(false);
  const channelRef = useRef<ReturnType<
    ReturnType<typeof getSupabaseBrowserClient>['channel']
  > | null>(null);
  const lastShotClientMsRef = useRef(0);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`/api/matches/${matchId}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to load match state.');
        return;
      }
      const snap = data as MatchStateSnapshot;
      setSnapshot(snap);
      setServerClockOffsetMs(snap.serverTimeMs - Date.now());
      if (currentUserId) {
        const mePlayer = snap.players.find((p) => p.userId === currentUserId);
        if (mePlayer) {
          if (prevHpRef.current !== null && mePlayer.hp < prevHpRef.current) {
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 320);
          }
          prevHpRef.current = mePlayer.hp;

          if (!seededSpawnRef.current) {
            seededSpawnRef.current = true;
            setLocalArenaPos({
              x: mePlayer.posX,
              y: mePlayer.posY,
              z: mePlayer.posZ,
            });
            setLookYaw(mePlayer.yaw);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to match.');
    } finally {
      setLoading(false);
    }
  }, [matchId, currentUserId]);

  useEffect(() => {
    detectDeviceCapabilities().then((caps) => {
      setArTier(caps.recommendedTier);
    });

    const supabase = getSupabaseBrowserClient();
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id ?? null);
    });

    const timer = window.setTimeout(() => {
      void fetchSnapshot();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchSnapshot]);

  // Generate QR marker image when snapshot metadata arrives
  useEffect(() => {
    if (!snapshot || calibrationQrUrl) return;
    generateQrDataUrl(
      buildCalibrationMarkerPayload(
        snapshot.roomId.slice(0, 6).toUpperCase(),
        snapshot.settings.playAreaSizeMeters
      )
    )
      .then(setCalibrationQrUrl)
      .catch(() => {});
  }, [snapshot, calibrationQrUrl]);

  // Subscribe to Supabase Realtime (Broadcast 15Hz poses/shots + DB postgres_changes)
  useEffect(() => {
    if (!snapshot?.id || !currentUserId) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`match-live-${snapshot.id}`)
      .on('broadcast', { event: 'pose' }, ({ payload }) => {
        const pose = payload as RealtimePoseBroadcast;
        if (!pose || pose.userId === currentUserId) return;
        setSnapshot((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            players: prev.players.map((p) =>
              p.userId === pose.userId
                ? { ...p, posX: pose.x, posY: pose.y, posZ: pose.z, yaw: pose.yaw }
                : p
            ),
          };
        });
      })
      .on('broadcast', { event: 'combat_fx' }, ({ payload }) => {
        const ev = payload as RealtimeCombatVisualEvent;
        if (!ev) return;
        setProjectiles((prev) => [...prev.slice(-14), toActiveProjectile(ev)]);
        if (ev.targetId && ev.damage > 0) {
          setHitFlashes((prev) => ({ ...prev, [ev.targetId!]: Date.now() }));
        }
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_players',
          filter: `match_id=eq.${snapshot.id}`,
        },
        () => {
          fetchSnapshot();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'matches',
          filter: `id=eq.${snapshot.id}`,
        },
        () => {
          fetchSnapshot();
        }
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [snapshot?.id, currentUserId, fetchSnapshot]);

  // 1-second UI clock + server authoritative zone tick
  useEffect(() => {
    if (!snapshot || snapshot.status === 'completed') return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
      if (snapshot.status === 'active' && calibration.isCalibrated && !paused) {
        fetch(`/api/matches/${matchId}/tick`, { method: 'POST' })
          .then(async (r) => {
            if (r.ok) {
              const d = await r.json();
              if (d.finalization?.finished) {
                fetchSnapshot();
              }
            }
          })
          .catch(() => {});
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    snapshot?.status,
    calibration.isCalibrated,
    paused,
    matchId,
    fetchSnapshot,
    snapshot,
  ]);

  // Broadcast live arena pose at 12Hz + persist server pose at 2Hz
  useEffect(() => {
    if (
      !calibration.isCalibrated ||
      !currentUserId ||
      !snapshot ||
      snapshot.status === 'completed'
    ) {
      return;
    }

    const broadcastTimer = window.setInterval(() => {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'pose',
        payload: {
          userId: currentUserId,
          x: localArenaPos.x,
          y: localArenaPos.y,
          z: localArenaPos.z,
          yaw: lookYaw,
          pitch: lookPitch,
          ts: Date.now(),
        } satisfies RealtimePoseBroadcast,
      });
    }, 85);

    const serverSyncTimer = window.setInterval(() => {
      fetch(`/api/matches/${matchId}/pose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x: localArenaPos.x,
          y: localArenaPos.y,
          z: localArenaPos.z,
          yaw: lookYaw,
          calibrated: true,
        }),
      }).catch(() => {});
    }, 550);

    return () => {
      window.clearInterval(broadcastTimer);
      window.clearInterval(serverSyncTimer);
    };
  }, [
    calibration.isCalibrated,
    currentUserId,
    snapshot,
    localArenaPos,
    lookYaw,
    lookPitch,
    matchId,
  ]);

  // DeviceOrientation sensor listener when active
  useEffect(() => {
    if (!safetyAccepted || !calibration.isCalibrated) return;

    let baseAlpha: number | null = null;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null) return;
      if (baseAlpha === null) baseAlpha = ev.alpha;
      const deltaAlphaRad = ((ev.alpha - baseAlpha) * Math.PI) / 180;
      const pitchRad = Math.max(
        -0.75,
        Math.min(0.75, ((ev.beta - 75) * Math.PI) / 180)
      );
      setLookYaw(deltaAlphaRad);
      setLookPitch(pitchRad);
    };

    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [safetyAccepted, calibration.isCalibrated]);

  async function handleAcceptSafetyAndStartCamera() {
    // Request iOS Motion/Orientation permission cleanly inside user gesture
    const orientationCtor = window.DeviceOrientationEvent as
      | { requestPermission?: () => Promise<'granted' | 'denied'> }
      | undefined;
    if (typeof orientationCtor?.requestPermission === 'function') {
      try {
        await orientationCtor.requestPermission();
      } catch {
        // Touch-drag aiming remains available if denied
      }
    }

    setSafetyAccepted(true);
    setCameraActive(true);
  }

  const completeCalibration = useCallback(
    async (nextCalib: ArenaCalibrationState) => {
      setCalibration(nextCalib);
      await fetch(`/api/matches/${matchId}/pose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x: localArenaPos.x,
          y: localArenaPos.y,
          z: localArenaPos.z,
          yaw: lookYaw,
          calibrated: true,
        }),
      }).catch(() => {});
      await fetchSnapshot();
    },
    [matchId, localArenaPos, lookYaw, fetchSnapshot]
  );

  function handleMoveInput(dx: number, dz: number) {
    if (!snapshot) return;
    const half = snapshot.settings.playAreaSizeMeters / 2 - 0.5;
    const speed = 0.24;
    const cosY = Math.cos(lookYaw);
    const sinY = Math.sin(lookYaw);
    const worldStepX = (dx * cosY + dz * sinY) * speed;
    const worldStepZ = (-dx * sinY + dz * cosY) * speed;

    setLocalArenaPos((prev) => ({
      x: Number(Math.max(-half, Math.min(half, prev.x + worldStepX)).toFixed(3)),
      y: prev.y,
      z: Number(Math.max(-half, Math.min(half, prev.z + worldStepZ)).toFixed(3)),
    }));
  }

  function handleLookDrag(deltaYaw: number, deltaPitch: number) {
    setLookYaw((y) => y + deltaYaw);
    setLookPitch((p) => Math.max(-0.9, Math.min(0.9, p + deltaPitch)));
  }

  async function handleFire() {
    if (!snapshot || !currentUserId) return;
    const now = Date.now();
    if (now - lastShotClientMsRef.current < DEFAULT_WEAPON.fireIntervalMs) {
      return;
    }
    lastShotClientMsRef.current = now;
    setRecoilImpulse(now);

    if (hapticsEnabled && navigator.vibrate) {
      navigator.vibrate(25);
    }

    const aim = aimRef.current;
    const seq = shotSeqRef.current++;
    const projectedEnd: Vector3Tuple = {
      x: aim.originArena.x + aim.directionArena.x * 16,
      y: aim.originArena.y + aim.directionArena.y * 16,
      z: aim.originArena.z + aim.directionArena.z * 16,
    };

    const res = await fetch(`/api/matches/${matchId}/fire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seq,
        targetId: aim.lockedTargetId,
        origin: aim.originArena,
        direction: aim.directionArena,
        clientHitPoint: projectedEnd,
        weaponId: DEFAULT_WEAPON.id,
      }),
    });

    const data = await res.json();
    if (res.ok && data.ok) {
      const fx: RealtimeCombatVisualEvent = {
        eventId: `${currentUserId}-${seq}`,
        actorId: currentUserId,
        targetId: aim.lockedTargetId,
        origin: aim.originArena,
        hitPoint: data.hitPoint ?? projectedEnd,
        damage: data.hit ? Number(data.damageApplied ?? 0) : 0,
        eliminated: Boolean(data.eliminated),
        weaponColor: data.hit ? '#f43f5e' : DEFAULT_WEAPON.colorHex,
        ts: Date.now(),
      };
      setProjectiles((prev) => [...prev.slice(-14), toActiveProjectile(fx)]);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'combat_fx',
        payload: fx,
      });
      if (data.hit && aim.lockedTargetId) {
        setHitFlashes((prev) => ({ ...prev, [aim.lockedTargetId!]: Date.now() }));
        setCombatNotice(
          data.eliminated
            ? 'ELIMINATION CONFIRMED!'
            : `HIT CONFIRMED (-${data.damageApplied ?? 25} HP)`
        );
        window.setTimeout(() => setCombatNotice(null), 1600);
      } else if (data.blockedFriendlyFire) {
        setCombatNotice('FRIENDLY FIRE BLOCKED');
        window.setTimeout(() => setCombatNotice(null), 1400);
      }
      fetchSnapshot();
    } else if (data?.code === 'OUT_OF_AMMO') {
      handleReload();
    }
  }

  async function handleReload() {
    setReloadingLocal(true);
    try {
      await fetch(`/api/matches/${matchId}/reload`, { method: 'POST' });
      window.setTimeout(() => {
        fetch(`/api/matches/${matchId}/reload`, { method: 'POST' })
          .then(() => fetchSnapshot())
          .finally(() => setReloadingLocal(false));
      }, DEFAULT_WEAPON.reloadDurationMs + 80);
    } catch {
      setReloadingLocal(false);
    }
  }

  async function handleStartWebXRSession() {
    if (!navigator.xr) return;
    try {
      const domOverlayRoot = hudRootRef.current;
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['hit-test', 'light-estimation', 'dom-overlay', 'depth-sensing'],
        ...(domOverlayRoot ? { domOverlay: { root: domOverlayRoot } } : {}),
      } as XRSessionInit);
      setWebxrSession(session);
      await completeCalibration(
        createManualArenaCalibration(
          'webxr-hit-test',
          snapshot?.settings.playAreaSizeMeters ?? 16,
          lookYaw
        )
      );
    } catch (err) {
      setCameraNotice(
        err instanceof Error
          ? `WebXR session unavailable (${err.message}); using Camera + Sensor AR.`
          : 'WebXR unavailable; using Camera + Sensor AR.'
      );
    }
  }

  async function handleReturnToLobby() {
    setCameraActive(false);
    await webxrSession?.end().catch(() => {});
    if (snapshot?.roomCode) {
      router.push(`/lobby/${snapshot.roomCode}`);
    } else {
      router.push('/lobby');
    }
  }

  async function handlePlayAgain() {
    setCameraActive(false);
    await webxrSession?.end().catch(() => {});
    if (snapshot?.roomId) {
      const res = await fetch('/api/rooms/rematch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: snapshot.roomId }),
      }).catch(() => null);
      if (res?.ok && snapshot.roomCode) {
        router.push(`/lobby/${snapshot.roomCode}`);
        return;
      }
    }
    router.push(`/create-room?mode=${snapshot?.gameMode ?? 'SOLO'}`);
  }

  async function handleExitMatch() {
    await fetch(`/api/matches/${matchId}/leave`, { method: 'POST' }).catch(() => {});
    await webxrSession?.end().catch(() => {});
    setCameraActive(false);
    router.push('/dashboard');
  }

  const authoritativeServerNowMs = nowMs + serverClockOffsetMs;
  const zoneState = useMemo(() => {
    if (!snapshot) {
      return computeZoneStateAt(Date.now(), Date.now(), { x: 0, z: 0 }, [], 16);
    }
    return computeZoneStateAt(
      authoritativeServerNowMs,
      new Date(snapshot.startedAt).getTime(),
      snapshot.zoneCenter,
      snapshot.zoneConfig,
      snapshot.settings.playAreaSizeMeters
    );
  }, [snapshot, authoritativeServerNowMs]);

  const remainingMatchSeconds = snapshot
    ? Math.max(
        0,
        snapshot.settings.matchDurationSeconds -
          Math.floor(
            (authoritativeServerNowMs - new Date(snapshot.startedAt).getTime()) /
              1000
          )
      )
    : 0;

  const me = snapshot?.players.find((p) => p.userId === currentUserId) ?? null;
  const insideSafeZone = isPositionInsideSafeZone(
    localArenaPos.x,
    localArenaPos.z,
    zoneState
  );

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050814] text-sm text-slate-300">
        Connecting to authoritative AR match...
      </main>
    );
  }

  if (error || !snapshot || !me) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050814] p-4">
        <GlassCard className="max-w-md space-y-4 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="text-xl font-bold text-white">Unable to Load Match</h1>
          <p className="text-xs text-slate-300">{error ?? 'Match unavailable.'}</p>
          <ActionButton onClick={() => router.push('/dashboard')} className="w-full">
            Return to Dashboard
          </ActionButton>
        </GlassCard>
      </main>
    );
  }

  return (
    <main ref={hudRootRef} className="relative min-h-screen overflow-hidden bg-[#050814]">
      {/* Live Rear Camera Feed */}
      <ARCameraFeed
        active={cameraActive}
        scanCalibrationQr={safetyAccepted && !calibration.isCalibrated}
        playAreaSizeMeters={snapshot.settings.playAreaSizeMeters}
        onCameraStatus={(status, reason) => {
          setCameraStatus(status);
          setCameraNotice(reason ?? null);
        }}
        onLightEstimate={(color, intensity) => {
          setAmbientColor(color);
          setAmbientIntensity(intensity);
        }}
        onQrCalibrated={completeCalibration}
      />

      {/* STEP 1: Safety & Camera Permission Pre-flight */}
      {!safetyAccepted ? (
        <div className="relative z-30 flex min-h-screen items-center justify-center p-4">
          <GlassCard glowColor="amber" className="max-w-lg space-y-4">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldCheck className="h-6 w-6" />
              <h1 className="text-xl font-black text-white">
                AR Camera & Stationary Safety Check
              </h1>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Aether Arena requires your rear camera to render 3D avatars, weapons, and
              shrinking safe zones over your live environment. Video never leaves your
              device.
            </p>
            <ul className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs text-slate-200">
              {SAFETY_RULES_CHECKLIST.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
            <ActionButton
              type="button"
              onClick={handleAcceptSafetyAndStartCamera}
              className="w-full"
            >
              <Camera className="h-4 w-4" />
              Confirm Safe Area & Launch AR Camera
            </ActionButton>
          </GlassCard>
        </div>
      ) : null}

      {/* STEP 2: Shared AR Coordinate Calibration Overlay */}
      {safetyAccepted && !calibration.isCalibrated ? (
        <div className="relative z-30 flex min-h-screen items-center justify-center p-4">
          <GlassCard glowColor="cyan" className="max-w-lg space-y-4 bg-slate-950/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="h-5 w-5 text-cyan-400" />
                <h2 className="text-lg font-extrabold text-white">
                  Shared AR Arena Calibration
                </h2>
              </div>
              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-bold text-cyan-300">
                {cameraStatus === 'active' ? 'LIVE CAMERA' : 'FALLBACK MODE'}
              </span>
            </div>

            {cameraNotice ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                {cameraNotice} — You can still calibrate using Tactical 3D Fallback.
              </div>
            ) : null}

            <p className="text-xs leading-relaxed text-slate-300">
              <strong>Co-located friends:</strong> Point your camera at the shared Room
              Anchor QR marker to snap everyone onto the exact same physical origin.{' '}
              <strong>Remote internet friends:</strong> Tap Anchor Arena Locally to
              align a shared {snapshot.settings.playAreaSizeMeters}m ×{' '}
              {snapshot.settings.playAreaSizeMeters}m coordinate grid on your floor.
            </p>

            {showMarkerSheet && calibrationQrUrl ? (
              <div className="flex flex-col items-center rounded-xl bg-white p-3 text-slate-900">
                <Image
                  src={calibrationQrUrl}
                  alt="Shared AR Anchor Marker"
                  width={176}
                  height={176}
                  unoptimized
                  className="h-44 w-44"
                />
                <span className="mt-1 text-[11px] font-bold">
                  Room Shared Anchor Marker
                </span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2.5">
              <ActionButton
                type="button"
                variant="secondary"
                onClick={() => setShowMarkerSheet((v) => !v)}
              >
                <QrCode className="h-4 w-4" />
                {showMarkerSheet ? 'Hide Anchor Marker' : 'Show Anchor QR'}
              </ActionButton>
              {arTier === 'webxr-immersive-ar' ? (
                <ActionButton
                  type="button"
                  variant="secondary"
                  onClick={handleStartWebXRSession}
                >
                  Launch Native WebXR AR
                </ActionButton>
              ) : null}
              <ActionButton
                type="button"
                onClick={() =>
                  completeCalibration(
                    createManualArenaCalibration(
                      arTier === 'webxr-immersive-ar'
                        ? 'webxr-hit-test'
                        : 'manual-plane-anchor',
                      snapshot.settings.playAreaSizeMeters,
                      lookYaw
                    )
                  )
                }
                className="flex-1"
              >
                <CheckCircle2 className="h-4 w-4" />
                {me.calibrated
                  ? 'Resume Reconnected Match'
                  : 'Anchor Arena Here & Enter Combat'}
              </ActionButton>
            </div>
          </GlassCard>
        </div>
      ) : null}

      {/* STEP 3: Live Three.js WebAR Scene + HUD */}
      {safetyAccepted && calibration.isCalibrated ? (
        <>
          <ARBattleCanvas
            currentUserId={currentUserId ?? ''}
            players={snapshot.players}
            isTeamMode={snapshot.settings.teamSize > 1}
            myTeamNumber={me.teamNumber}
            calibration={calibration}
            zoneState={zoneState}
            playAreaSizeMeters={snapshot.settings.playAreaSizeMeters}
            ambientLightColor={ambientColor}
            ambientLightIntensity={ambientIntensity}
            highQualityGraphics={highQuality}
            localArenaPosition={localArenaPos}
            lookYaw={lookYaw}
            lookPitch={lookPitch}
            recoilImpulse={recoilImpulse}
            projectiles={projectiles}
            hitFlashes={hitFlashes}
            webxrSession={webxrSession}
            onWebXRPlaneSelect={(hitOrigin) => {
              setCalibration((prev) => ({
                ...prev,
                method: 'webxr-hit-test',
                originOffset: hitOrigin,
              }));
            }}
            onWebXREnded={() => setWebxrSession(null)}
            onCameraAimChange={(aim) => {
              aimRef.current = aim;
              if (aim.lockedTargetId !== lockedTargetId) {
                setLockedTargetId(aim.lockedTargetId);
              }
            }}
          />

          <MatchHudOverlay
            me={me}
            players={snapshot.players}
            isTeamMode={snapshot.settings.teamSize > 1}
            zoneState={zoneState}
            remainingMatchSeconds={remainingMatchSeconds}
            lockedTargetId={lockedTargetId}
            reloadingLocal={reloadingLocal}
            arTier={arTier}
            insideSafeZone={insideSafeZone}
            damageFlash={damageFlash}
            combatNotice={combatNotice}
            localArenaPos={localArenaPos}
            onMoveInput={handleMoveInput}
            onLookDrag={handleLookDrag}
            onFire={handleFire}
            onReload={handleReload}
            onRecalibrate={() =>
              setCalibration((c) => ({ ...c, isCalibrated: false }))
            }
            onPause={() => setPaused(true)}
            onExit={handleExitMatch}
          />
        </>
      ) : null}

      {/* Pause Overlay */}
      {paused ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <GlassCard className="w-full max-w-sm space-y-4 text-center">
            <h2 className="text-xl font-black text-white">Match Paused</h2>
            <p className="text-xs text-slate-300">
              Take a moment to check your real-world surroundings before resuming.
            </p>
            <div className="space-y-2">
              <ActionButton
                type="button"
                onClick={() => setPaused(false)}
                className="w-full"
              >
                Resume Match
              </ActionButton>
              <ActionButton
                type="button"
                variant="secondary"
                onClick={() => {
                  setPaused(false);
                  setCalibration((c) => ({ ...c, isCalibrated: false }));
                }}
                className="w-full"
              >
                Recalibrate AR Origin
              </ActionButton>
              <ActionButton
                type="button"
                variant="danger"
                onClick={handleExitMatch}
                className="w-full"
              >
                Exit Match
              </ActionButton>
            </div>
          </GlassCard>
        </div>
      ) : null}

      {/* Authoritative Match Results */}
      {snapshot.status === 'completed' ? (
        <MatchResultsOverlay
          snapshot={snapshot}
          currentUserId={currentUserId ?? ''}
          onReturnLobby={handleReturnToLobby}
          onPlayAgain={handlePlayAgain}
        />
      ) : null}
    </main>
  );
}
