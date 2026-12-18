'use client';

import dynamic from 'next/dynamic';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, LocateFixed, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ARCameraFeed } from '@/components/ar/ARCameraFeed';
import {
  toCameraProjectile,
  type ActiveProjectileEffect,
} from '@/components/game/ARBattleCanvas';
import { MatchHudOverlay } from '@/components/game/MatchHudOverlay';
import { MatchResultsOverlay } from '@/components/game/MatchResultsOverlay';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { DEFAULT_WEAPON, SAFETY_RULES_CHECKLIST } from '@/constants/game';
import {
  geoToLocalMeters,
  matchDetectedPersonsToOpponents,
  resolveRealWorldTargetLock,
  type DetectedPersonBox,
} from '@/features/ar-engine/geo';
import {
  computeZoneStateAt,
  isPositionInsideSafeZone,
} from '@/features/safe-zone/zone-engine';
import {
  playEliminationSfx,
  playHitMarkerSfx,
  playLaserFireSfx,
  playReloadSfx,
} from '@/lib/audio/tactical-sfx';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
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

  const [readyToPlay, setReadyToPlay] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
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
  const [soundMuted, setSoundMuted] = useState(false);

  // Real-world GPS, Compass Heading & Vision Person Boxes
  const [myLat, setMyLat] = useState<number | null>(null);
  const [myLng, setMyLng] = useState<number | null>(null);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [headingDeg, setHeadingDeg] = useState(0);
  const [lookPitch, setLookPitch] = useState(0);
  const [localArenaPos, setLocalArenaPos] = useState<Vector3Tuple>({
    x: 0,
    y: 0,
    z: 0,
  });

  const [detectedPersons, setDetectedPersons] = useState<DetectedPersonBox[]>([]);
  const [visionStatus, setVisionStatus] = useState<
    'loading' | 'ready' | 'unavailable'
  >('loading');
  const [requirePhoneInHand, setRequirePhoneInHand] = useState(false);
  const [activeShotTargetName, setActiveShotTargetName] = useState<string | null>(
    null
  );

  const [ambientColor, setAmbientColor] = useState('#e2e8f0');
  const [ambientIntensity, setAmbientIntensity] = useState(0.95);
  const [reloadingLocal, setReloadingLocal] = useState(false);
  const [recoilImpulse, setRecoilImpulse] = useState(0);
  const [muzzleFlashActive, setMuzzleFlashActive] = useState(false);
  const [projectiles, setProjectiles] = useState<ActiveProjectileEffect[]>([]);
  const [damageFlash, setDamageFlash] = useState(false);
  const [hitMarkerActive, setHitMarkerActive] = useState(false);
  const [combatNotice, setCombatNotice] = useState<string | null>(null);
  const [webxrSession, setWebxrSession] = useState<XRSession | null>(null);
  const [paused, setPaused] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);

  const prevHpRef = useRef<number | null>(null);
  const shotSeqRef = useRef(Date.now() * 100);
  const hasAbsoluteCompassRef = useRef(false);
  const seededSpawnRef = useRef(false);
  const livePoseRef = useRef({
    localArenaPos: { x: 0, y: 0, z: 0 } as Vector3Tuple,
    headingDeg: 0,
    lookPitch: 0,
    myLat: null as number | null,
    myLng: null as number | null,
    gpsAccuracyM: null as number | null,
  });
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
      if (snap.status === 'aborted') {
        setCameraActive(false);
        router.push(snap.roomCode ? `/lobby/${snap.roomCode}` : '/dashboard');
        return;
      }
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
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to match.');
    } finally {
      setLoading(false);
    }
  }, [matchId, currentUserId, router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id ?? null);
    });

    const timer = window.setTimeout(() => {
      void fetchSnapshot();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchSnapshot]);

  // Realtime Broadcast (10Hz GPS + Compass Heading + Laser VFX) & DB sync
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
                ? {
                    ...p,
                    posX: pose.x,
                    posY: pose.y,
                    posZ: pose.z,
                    yaw: pose.yaw,
                    lat: pose.lat,
                    lng: pose.lng,
                    headingDeg: pose.headingDeg,
                    gpsAccuracyM: pose.gpsAccuracyM,
                  }
                : p
            ),
          };
        });
      })
      .on('broadcast', { event: 'combat_fx' }, ({ payload }) => {
        const ev = payload as RealtimeCombatVisualEvent;
        if (!ev) return;
        setProjectiles((prev) => [
          ...prev.slice(-14),
          toCameraProjectile(ev, 0.5, 0.5, 10),
        ]);
        // Apply immediate HP delta when a hit lands on a player before DB polling catches up
        if (ev.targetId && ev.damage > 0 && typeof ev.targetHp === 'number') {
          if (ev.targetId === currentUserId) {
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 320);
          }
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              players: prev.players.map((p) =>
                p.userId === ev.targetId
                  ? { ...p, hp: ev.targetHp!, isAlive: !ev.eliminated }
                  : p
              ),
            };
          });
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

  // Real-world GPS position watcher once player enters outdoor combat
  useEffect(() => {
    if (!readyToPlay || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setMyLat(lat);
        setMyLng(lng);
        setGpsAccuracyM(pos.coords.accuracy);

        if (
          snapshot?.arenaCenterLat !== null &&
          snapshot?.arenaCenterLat !== undefined &&
          snapshot?.arenaCenterLng !== null &&
          snapshot?.arenaCenterLng !== undefined
        ) {
          const local = geoToLocalMeters(
            lat,
            lng,
            snapshot.arenaCenterLat,
            snapshot.arenaCenterLng
          );
          setLocalArenaPos({ x: local.x, y: 0, z: local.z });
        }
      },
      () => {
        // Fallback keeps spawn coordinates if GPS signal temporarily drops
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [readyToPlay, snapshot?.arenaCenterLat, snapshot?.arenaCenterLng]);

  useEffect(() => {
    livePoseRef.current = {
      localArenaPos,
      headingDeg,
      lookPitch,
      myLat,
      myLng,
      gpsAccuracyM,
    };
  }, [localArenaPos, headingDeg, lookPitch, myLat, myLng, gpsAccuracyM]);

  // Compass heading listener: prefer absolute North sensors and ignore relative overwrite
  useEffect(() => {
    if (!readyToPlay) return;

    const onAbsoluteOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null) return;
      hasAbsoluteCompassRef.current = true;
      const next = (360 - ev.alpha) % 360;
      setHeadingDeg(next);
    };

    const onOrientation = (ev: DeviceOrientationEvent) => {
      const webkitEv = ev as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
      };
      if (typeof webkitEv.webkitCompassHeading === 'number') {
        hasAbsoluteCompassRef.current = true;
        setHeadingDeg((webkitEv.webkitCompassHeading + 360) % 360);
      } else if (!hasAbsoluteCompassRef.current && ev.alpha !== null) {
        setHeadingDeg((360 - ev.alpha) % 360);
      }

      if (ev.beta !== null) {
        const clampedBeta = Math.max(25, Math.min(130, ev.beta));
        const pitch = Math.max(-0.4, Math.min(0.4, ((clampedBeta - 80) * Math.PI) / 180));
        setLookPitch(pitch);
      }
    };

    window.addEventListener('deviceorientationabsolute', onAbsoluteOrientation);
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onAbsoluteOrientation);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [readyToPlay]);

  const snapshotId = snapshot?.id ?? null;
  const snapshotStatus = snapshot?.status ?? null;

  // 1-second authoritative zone clock + server safe-zone damage tick + 4s state fallback sync
  useEffect(() => {
    if (!snapshotId || snapshotStatus === 'completed') return;

    let tickCount = 0;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
      tickCount += 1;

      if (snapshotStatus === 'active' && readyToPlay) {
        fetch(`/api/matches/${matchId}/tick`, { method: 'POST' })
          .then(async (r) => {
            if (!r.ok) return;
            const d = (await r.json()) as {
              serverTimeMs?: number;
              zoneDamaged?: boolean;
              damagedPlayers?: Array<{
                userId: string;
                hp: number;
                isAlive: boolean;
                damageApplied: number;
              }>;
              finalization?: { finished?: boolean };
            };
            if (typeof d.serverTimeMs === 'number') {
              setServerClockOffsetMs(d.serverTimeMs - Date.now());
            }
            if (d.zoneDamaged && Array.isArray(d.damagedPlayers)) {
              const myDmg = d.damagedPlayers.find(
                (p) => p.userId === currentUserId
              );
              if (myDmg && myDmg.damageApplied > 0) {
                setDamageFlash(true);
                window.setTimeout(() => setDamageFlash(false), 320);
                setCombatNotice(
                  myDmg.isAlive
                    ? `OUTSIDE SAFE ZONE (-${myDmg.damageApplied} HP)`
                    : 'ELIMINATED BY SAFE ZONE!'
                );
                window.setTimeout(() => setCombatNotice(null), 1600);
              }
              setSnapshot((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  players: prev.players.map((p) => {
                    const hit = d.damagedPlayers?.find(
                      (dp) => dp.userId === p.userId
                    );
                    return hit ? { ...p, hp: hit.hp, isAlive: hit.isAlive } : p;
                  }),
                };
              });
            }
            if (d.zoneDamaged || d.finalization?.finished) {
              fetchSnapshot();
            }
          })
          .catch(() => {});
      }

      if (tickCount % 4 === 0 && readyToPlay) {
        fetchSnapshot();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    snapshotId,
    snapshotStatus,
    readyToPlay,
    matchId,
    currentUserId,
    fetchSnapshot,
  ]);

  // Broadcast live GPS + Compass heading at 10Hz + persist to server every 700ms without interval churn
  useEffect(() => {
    if (
      !readyToPlay ||
      !currentUserId ||
      !snapshotId ||
      snapshotStatus === 'completed'
    ) {
      return;
    }

    const broadcastTimer = window.setInterval(() => {
      const p = livePoseRef.current;
      const yawRad = -(p.headingDeg * Math.PI) / 180;
      channelRef.current?.send({
        type: 'broadcast',
        event: 'pose',
        payload: {
          userId: currentUserId,
          x: p.localArenaPos.x,
          y: 0,
          z: p.localArenaPos.z,
          yaw: yawRad,
          pitch: p.lookPitch,
          lat: p.myLat,
          lng: p.myLng,
          headingDeg: p.headingDeg,
          gpsAccuracyM: p.gpsAccuracyM,
          ts: Date.now(),
        } satisfies RealtimePoseBroadcast,
      });
    }, 100);

    const serverSyncTimer = window.setInterval(() => {
      const p = livePoseRef.current;
      const yawRad = -(p.headingDeg * Math.PI) / 180;
      fetch(`/api/matches/${matchId}/pose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x: p.localArenaPos.x,
          y: 0,
          z: p.localArenaPos.z,
          yaw: yawRad,
          lat: p.myLat ?? undefined,
          lng: p.myLng ?? undefined,
          headingDeg: p.headingDeg,
          gpsAccuracyM: p.gpsAccuracyM ?? undefined,
          calibrated: true,
        }),
      })
        .then(async (r) => {
          if (!r.ok) return;
          const d = (await r.json()) as { status?: string };
          if (d.status === 'active' && snapshotStatus !== 'active') {
            setSnapshot((prev) =>
              prev && prev.status !== 'active'
                ? { ...prev, status: 'active' }
                : prev
            );
          }
        })
        .catch(() => {});
    }, 700);

    return () => {
      window.clearInterval(broadcastTimer);
      window.clearInterval(serverSyncTimer);
    };
  }, [readyToPlay, currentUserId, snapshotId, snapshotStatus, matchId]);

  const handleCameraStatus = useCallback(
    (status: 'active' | 'denied' | 'unsupported', reason?: string) => {
      setCameraNotice(status === 'active' ? null : reason ?? 'Camera unavailable');
    },
    []
  );

  const handleLightEstimate = useCallback((color: string, intensity: number) => {
    setAmbientColor(color);
    setAmbientIntensity(intensity);
  }, []);

  async function handleLaunchOutdoorAR() {
    setReadyToPlay(true);
    setCameraActive(true);

    const orientationCtor = window.DeviceOrientationEvent as
      | { requestPermission?: () => Promise<'granted' | 'denied'> }
      | undefined;
    if (typeof orientationCtor?.requestPermission === 'function') {
      try {
        await orientationCtor.requestPermission();
      } catch {
        // Fallback touch look remains active
      }
    }

    await fetch(`/api/matches/${matchId}/pose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        x: localArenaPos.x,
        y: 0,
        z: localArenaPos.z,
        yaw: -(headingDeg * Math.PI) / 180,
        calibrated: true,
      }),
    }).catch(() => {});
    await fetchSnapshot();
  }

  const me = snapshot?.players.find((p) => p.userId === currentUserId) ?? null;

  const matchedPersons = useMemo(() => {
    if (!snapshot || !me || !me.isAlive) return [];
    return matchDetectedPersonsToOpponents({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: snapshot.settings.teamSize > 1,
      friendlyFire: snapshot.settings.friendlyFire,
      myLat,
      myLng,
      myLocalPos: { x: localArenaPos.x, z: localArenaPos.z },
      myHeadingDeg: headingDeg,
      players: snapshot.players,
      detectedPersons,
      requirePhoneInHand,
      maxRangeMeters: DEFAULT_WEAPON.maxRangeMeters,
    });
  }, [
    snapshot,
    me,
    myLat,
    myLng,
    localArenaPos.x,
    localArenaPos.z,
    headingDeg,
    detectedPersons,
    requirePhoneInHand,
  ]);

  const targetLock = useMemo(() => {
    if (!snapshot || !me || !me.isAlive) return null;
    return resolveRealWorldTargetLock({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: snapshot.settings.teamSize > 1,
      friendlyFire: snapshot.settings.friendlyFire,
      myLat,
      myLng,
      myLocalPos: { x: localArenaPos.x, z: localArenaPos.z },
      myHeadingDeg: headingDeg,
      players: snapshot.players,
      detectedPersons,
      visionReady: visionStatus === 'ready',
      requirePhoneInHand,
      maxRangeMeters: DEFAULT_WEAPON.maxRangeMeters,
    });
  }, [
    snapshot,
    me,
    myLat,
    myLng,
    localArenaPos.x,
    localArenaPos.z,
    headingDeg,
    detectedPersons,
    visionStatus,
    requirePhoneInHand,
  ]);

  async function handleFire() {
    if (!snapshot || !currentUserId) return;
    const now = Date.now();
    if (now - lastShotClientMsRef.current < DEFAULT_WEAPON.fireIntervalMs) {
      return;
    }
    lastShotClientMsRef.current = now;
    setRecoilImpulse(now);
    setMuzzleFlashActive(true);
    window.setTimeout(() => setMuzzleFlashActive(false), 95);

    if (!soundMuted) playLaserFireSfx();
    if (hapticsEnabled && navigator.vibrate) {
      navigator.vibrate(25);
    }

    const seq = shotSeqRef.current++;
    const yawRad = -(headingDeg * Math.PI) / 180;
    const directionArena: Vector3Tuple = {
      x: -Math.sin(yawRad) * Math.cos(lookPitch),
      y: Math.sin(lookPitch),
      z: -Math.cos(yawRad) * Math.cos(lookPitch),
    };
    const originArena: Vector3Tuple = {
      x: localArenaPos.x,
      y: 1.5,
      z: localArenaPos.z,
    };

    const screenX = targetLock?.screenXNorm ?? 0.5;
    const screenY = targetLock?.screenYNorm ?? 0.5;
    const visualDist = targetLock?.distanceMeters ?? 14;

    // Immediate local plasma bolt tracer onto real camera target
    const optimisticFx: RealtimeCombatVisualEvent = {
      eventId: `${currentUserId}-${seq}`,
      actorId: currentUserId,
      targetId: targetLock?.player.userId ?? null,
      origin: originArena,
      hitPoint: originArena,
      damage: targetLock ? snapshot.settings.weaponDamage : 0,
      eliminated: false,
      weaponColor: targetLock ? '#f43f5e' : '#22d3ee',
      ts: now,
    };
    setProjectiles((prev) => [
      ...prev.slice(-14),
      toCameraProjectile(optimisticFx, screenX, screenY, visualDist),
    ]);

    if (targetLock) {
      setActiveShotTargetName(targetLock.player.displayName);
      window.setTimeout(() => setActiveShotTargetName(null), 650);
    } else {
      setCombatNotice('NO LOCK — Point camera at opponent holding phone');
      window.setTimeout(() => setCombatNotice(null), 1200);
    }

    const res = await fetch(`/api/matches/${matchId}/fire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seq,
        targetId: targetLock?.player.userId ?? null,
        origin: originArena,
        direction: directionArena,
        clientHitPoint: null,
        weaponId: DEFAULT_WEAPON.id,
        visionDetected: Boolean(targetLock?.visionBox),
      }),
    });

    const data = await res.json();
    if (!res.ok || data.ok === false) {
      if (data?.code === 'OUT_OF_AMMO') {
        handleReload();
      } else {
        setCombatNotice(data.error ?? data.code ?? 'Shot rejected by server');
        window.setTimeout(() => setCombatNotice(null), 1800);
      }
      return;
    }

    if (data.hit && targetLock) {
      const nextHp =
        typeof data.targetHp === 'number'
          ? data.targetHp
          : Math.max(0, targetLock.player.hp - Number(data.damageApplied ?? 25));

      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          players: prev.players.map((p) =>
            p.userId === targetLock.player.userId
              ? { ...p, hp: nextHp, isAlive: !data.eliminated }
              : p
          ),
        };
      });

      channelRef.current?.send({
        type: 'broadcast',
        event: 'combat_fx',
        payload: {
          ...optimisticFx,
          targetHp: nextHp,
          damage: Number(data.damageApplied ?? 0),
          eliminated: Boolean(data.eliminated),
        },
      });

      setHitMarkerActive(true);
      window.setTimeout(() => setHitMarkerActive(false), 220);
      if (!soundMuted) {
        if (data.eliminated) playEliminationSfx();
        else playHitMarkerSfx();
      }
      setCombatNotice(
        data.eliminated
          ? `ELIMINATED ${targetLock.player.displayName}!`
          : `HIT ${targetLock.player.displayName} (${nextHp} HP left)`
      );
      window.setTimeout(() => setCombatNotice(null), 1600);
    } else if (data.blockedFriendlyFire) {
      setCombatNotice('FRIENDLY FIRE BLOCKED');
      window.setTimeout(() => setCombatNotice(null), 1400);
    } else {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'combat_fx',
        payload: { ...optimisticFx, damage: 0, eliminated: false },
      });
    }

    fetchSnapshot();
  }

  async function handleReload() {
    if (!soundMuted) playReloadSfx();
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

  async function handleHostRematch() {
    if (!snapshot?.roomId) return;
    setCameraActive(false);
    await webxrSession?.end().catch(() => {});
    const res = await fetch('/api/rooms/rematch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: snapshot.roomId }),
    });
    const d = await res.json();
    if (!res.ok) {
      setCombatNotice(d.error ?? 'Only the host can trigger a rematch.');
      window.setTimeout(() => setCombatNotice(null), 1800);
      return;
    }
    router.push(`/lobby/${d.roomCode ?? snapshot.roomCode}`);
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
      return computeZoneStateAt(Date.now(), Date.now(), { x: 0, z: 0 }, [], 160);
    }
    const originGeo =
      snapshot.arenaCenterLat !== null &&
      snapshot.arenaCenterLat !== undefined &&
      snapshot.arenaCenterLng !== null &&
      snapshot.arenaCenterLng !== undefined
        ? { lat: snapshot.arenaCenterLat, lng: snapshot.arenaCenterLng }
        : null;
    return computeZoneStateAt(
      authoritativeServerNowMs,
      new Date(snapshot.startedAt).getTime(),
      snapshot.zoneCenter,
      snapshot.zoneConfig,
      snapshot.settings.playAreaSizeMeters,
      originGeo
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

  const insideSafeZone = isPositionInsideSafeZone(
    localArenaPos.x,
    localArenaPos.z,
    zoneState
  );

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050814] text-sm text-slate-300">
        Connecting to outdoor AR match...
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

  const isHost = Boolean(snapshot && currentUserId && snapshot.hostId === currentUserId);
  const effectiveCameraActive =
    cameraActive && readyToPlay && me.isAlive && snapshot.status !== 'completed';

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#050814]">
      {/* Live Rear Camera + Real-Time MediaPipe Person Vision */}
      <ARCameraFeed
        active={effectiveCameraActive}
        retryKey={cameraRetryKey}
        detectPersons={
          readyToPlay &&
          !paused &&
          me.isAlive &&
          snapshot.status !== 'completed'
        }
        scanCalibrationQr={false}
        playAreaSizeMeters={snapshot.settings.playAreaSizeMeters}
        onCameraStatus={handleCameraStatus}
        onLightEstimate={handleLightEstimate}
        onPersonsDetected={setDetectedPersons}
        onVisionStatus={setVisionStatus}
      />

      {/* Pre-flight Outdoor Camera + GPS + Safety Gate */}
      {!readyToPlay && me.isAlive ? (
        <div className="relative z-30 flex min-h-screen items-center justify-center p-4">
          <GlassCard glowColor="cyan" className="max-w-lg space-y-4">
            <div className="flex items-center gap-2 text-cyan-300">
              <ShieldCheck className="h-6 w-6" />
              <h1 className="text-xl font-black text-white">
                Outdoor Camera & GPS Combat Ready
              </h1>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Point your rear camera at friends in the real world to lock on with
              on-device vision AI and compass/GPS alignment. All lasers, hits, and safe
              zones are 100% virtual.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <div className="flex items-center gap-1.5 font-bold text-cyan-300">
                  <Camera className="h-4 w-4" /> Rear Camera + AI
                </div>
                <p className="mt-1 text-slate-400">
                  Detects real opponents in crosshair; zero video leaves your phone.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <LocateFixed className="h-4 w-4" /> Real Map + GPS
                </div>
                <p className="mt-1 text-slate-400">
                  Tracks bounded safe zones on the real outdoor map.
                </p>
              </div>
            </div>
            <ul className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
              {SAFETY_RULES_CHECKLIST.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
            <ActionButton
              type="button"
              onClick={handleLaunchOutdoorAR}
              className="w-full"
            >
              <Camera className="h-4 w-4" />
              Launch Camera, GPS & Enter Battle
            </ActionButton>
          </GlassCard>
        </div>
      ) : me.isAlive ? (
        <>
          {cameraNotice ? (
            <div className="fixed left-1/2 top-24 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/60 bg-slate-950/95 px-4 py-1.5 text-xs text-amber-200 shadow-lg">
              <span>{cameraNotice}</span>
              <button
                type="button"
                onClick={() => setCameraRetryKey((k) => k + 1)}
                className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950"
              >
                Retry Camera
              </button>
            </div>
          ) : null}

          <ARBattleCanvas
            zoneState={zoneState}
            playAreaSizeMeters={snapshot.settings.playAreaSizeMeters}
            ambientLightColor={ambientColor}
            ambientLightIntensity={ambientIntensity}
            highQualityGraphics={highQuality}
            localArenaPosition={localArenaPos}
            headingDeg={headingDeg}
            lookPitch={lookPitch}
            recoilImpulse={recoilImpulse}
            isReloading={reloadingLocal || me.isReloading}
            projectiles={projectiles}
            webxrSession={webxrSession}
            onWebXREnded={() => setWebxrSession(null)}
          />

          <MatchHudOverlay
            me={me}
            players={snapshot.players}
            isTeamMode={snapshot.settings.teamSize > 1}
            zoneState={zoneState}
            arenaCenterLat={snapshot.arenaCenterLat ?? 37.7749}
            arenaCenterLng={snapshot.arenaCenterLng ?? -122.4194}
            arenaRadiusMeters={snapshot.arenaRadiusMeters}
            myLat={myLat}
            myLng={myLng}
            gpsAccuracyM={gpsAccuracyM}
            headingDeg={headingDeg}
            localArenaPos={localArenaPos}
            remainingMatchSeconds={remainingMatchSeconds}
            matchedPersons={matchedPersons}
            targetLock={targetLock}
            activeShotTargetName={activeShotTargetName}
            visionStatus={visionStatus}
            requirePhoneInHand={requirePhoneInHand}
            reloadingLocal={reloadingLocal}
            insideSafeZone={insideSafeZone}
            damageFlash={damageFlash}
            hitMarkerActive={hitMarkerActive}
            muzzleFlashActive={muzzleFlashActive}
            soundMuted={soundMuted}
            combatNotice={combatNotice}
            onLookDrag={(deltaDeg, deltaPitch) => {
              setHeadingDeg((h) => (h + deltaDeg + 360) % 360);
              setLookPitch((p) => Math.max(-0.5, Math.min(0.5, p + deltaPitch)));
            }}
            onCalibrateAim={() => {
              hasAbsoluteCompassRef.current = false;
              setHeadingDeg(0);
              setLookPitch(0);
              setCombatNotice('Compass reset to 0° North');
              window.setTimeout(() => setCombatNotice(null), 1200);
            }}
            onTogglePhoneLock={() => setRequirePhoneInHand((prev) => !prev)}
            onFire={handleFire}
            onReload={handleReload}
            onToggleMute={() => setSoundMuted((m) => !m)}
            onPause={() => setPaused(true)}
            onExit={handleExitMatch}
          />
        </>
      ) : null}

      {/* Eliminated Lockout Screen (Cannot re-enter room/game until match completes) */}
      {!me.isAlive && snapshot.status !== 'completed' ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-lg">
          <GlassCard glowColor="rose" className="max-w-md space-y-4 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-rose-400" />
            <h1 className="text-2xl font-black text-white">YOU WERE ELIMINATED</h1>
            <p className="text-xs leading-relaxed text-slate-300">
              You have been knocked out of this match. You cannot re-enter the room or
              rejoin combat until the active match finishes.
            </p>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
              <div>
                <div className="text-slate-400">Your Eliminations</div>
                <div className="text-lg font-extrabold text-white">
                  {me.eliminations}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Damage Dealt</div>
                <div className="text-lg font-extrabold text-cyan-300">
                  {me.damageDealt}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              {isHost ? (
                <ActionButton
                  type="button"
                  onClick={handleHostRematch}
                  className="w-full"
                >
                  Host Rematch (End & Reopen Room)
                </ActionButton>
              ) : null}
              <ActionButton
                type="button"
                variant="secondary"
                onClick={() => router.push('/dashboard')}
                className="w-full"
              >
                Return to Dashboard
              </ActionButton>
            </div>
          </GlassCard>
        </div>
      ) : null}

      {paused && me.isAlive ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <GlassCard className="w-full max-w-sm space-y-4 text-center">
            <h2 className="text-xl font-black text-white">Match Paused</h2>
            <p className="text-xs text-slate-300">
              Watch your surroundings before resuming outdoor AR movement.
            </p>
            <div className="space-y-2">
              <ActionButton
                type="button"
                onClick={() => setPaused(false)}
                className="w-full"
              >
                Resume Match
              </ActionButton>
              {isHost ? (
                <ActionButton
                  type="button"
                  variant="secondary"
                  onClick={handleHostRematch}
                  className="w-full"
                >
                  Host Rematch (Reset to Lobby)
                </ActionButton>
              ) : null}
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

      {snapshot.status === 'completed' ? (
        <MatchResultsOverlay
          snapshot={snapshot}
          currentUserId={currentUserId ?? ''}
          isHost={isHost}
          onReturnDashboard={() => {
            setCameraActive(false);
            router.push('/dashboard');
          }}
          onHostRematch={handleHostRematch}
        />
      ) : null}
    </main>
  );
}
