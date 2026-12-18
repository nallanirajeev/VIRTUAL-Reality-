'use client';

import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { WebXRSessionRig } from '@/components/ar/WebXRSessionRig';
import { SafeZoneBoundary3D } from '@/components/game/SafeZoneBoundary3D';
import { VirtualAvatar3D } from '@/components/game/VirtualAvatar3D';
import { arenaToWorldCoordinates } from '@/features/ar-engine/calibration';
import type {
  ArenaCalibrationState,
  ComputedZoneState,
  MatchPlayerState,
  RealtimeCombatVisualEvent,
  Vector3Tuple,
} from '@/types/game';

export interface ActiveProjectileEffect {
  id: string;
  start: Vector3Tuple;
  end: Vector3Tuple;
  color: string;
  createdAtMs: number;
}

interface ARBattleCanvasProps {
  currentUserId: string;
  players: MatchPlayerState[];
  isTeamMode: boolean;
  myTeamNumber: number;
  calibration: ArenaCalibrationState;
  zoneState: ComputedZoneState;
  playAreaSizeMeters: number;
  ambientLightColor: string;
  ambientLightIntensity: number;
  highQualityGraphics: boolean;
  localArenaPosition: Vector3Tuple;
  lookYaw: number;
  lookPitch: number;
  recoilImpulse: number;
  projectiles: ActiveProjectileEffect[];
  hitFlashes: Record<string, number>;
  webxrSession?: XRSession | null;
  xrManagerRef?: React.RefObject<THREE.WebXRManager | null>;
  onWebXRPlaneSelect?: (hitOrigin: Vector3Tuple) => void;
  onWebXREnded?: () => void;
  onCameraAimChange?: (aim: {
    originArena: Vector3Tuple;
    directionArena: Vector3Tuple;
    lockedTargetId: string | null;
  }) => void;
}

function ProjectileTracer({ effect }: { effect: ActiveProjectileEffect }) {
  const meshRef = useRef<THREE.Mesh | null>(null);
  const impactRef = useRef<THREE.Mesh | null>(null);

  useFrame(() => {
    const elapsed = (Date.now() - effect.createdAtMs) / 260;
    const t = Math.max(0, Math.min(1, elapsed));
    if (meshRef.current) {
      meshRef.current.position.set(
        effect.start.x + (effect.end.x - effect.start.x) * t,
        effect.start.y + (effect.end.y - effect.start.y) * t,
        effect.start.z + (effect.end.z - effect.start.z) * t
      );
    }
    if (impactRef.current) {
      const scale = t > 0.65 ? (1.2 - t) * 2.2 : 0.01;
      impactRef.current.scale.setScalar(Math.max(0.01, scale));
    }
  });

  return (
    <group>
      <mesh ref={meshRef} position={[effect.start.x, effect.start.y, effect.start.z]}>
        <sphereGeometry args={[0.075, 10, 10]} />
        <meshBasicMaterial color={effect.color} />
      </mesh>
      <mesh ref={impactRef} position={[effect.end.x, effect.end.y, effect.end.z]}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial color={effect.color} transparent opacity={0.75} />
      </mesh>
    </group>
  );
}

function SceneController({
  currentUserId,
  players,
  isTeamMode,
  myTeamNumber,
  calibration,
  zoneState,
  playAreaSizeMeters,
  ambientLightColor,
  ambientLightIntensity,
  highQualityGraphics,
  localArenaPosition,
  lookYaw,
  lookPitch,
  recoilImpulse,
  projectiles,
  hitFlashes,
  webxrSession = null,
  xrManagerRef,
  onWebXRPlaneSelect,
  onWebXREnded,
  onCameraAimChange,
}: ARBattleCanvasProps) {
  const { camera, gl } = useThree();
  const weaponGroupRef = useRef<THREE.Group | null>(null);
  const lastReportRef = useRef(0);

  useFrame((state) => {
    const eyeArena: Vector3Tuple = {
      x: localArenaPosition.x,
      y: localArenaPosition.y + 1.48,
      z: localArenaPosition.z,
    };

    // Only override camera pose in non-WebXR Camera/Sensor mode
    if (!gl.xr.isPresenting) {
      const worldEye = arenaToWorldCoordinates(eyeArena, calibration);
      camera.position.set(worldEye.x, worldEye.y, worldEye.z);

      const euler = new THREE.Euler(
        lookPitch,
        lookYaw + calibration.yawOffsetRad,
        0,
        'YXZ'
      );
      camera.quaternion.setFromEuler(euler);
    }

    // Position first-person virtual carbine relative to camera
    if (weaponGroupRef.current) {
      const recoilOffset = Math.max(0, 1 - (Date.now() - recoilImpulse) / 140) * 0.08;
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

      const gunPos = camera.position
        .clone()
        .addScaledVector(forward, 0.45 - recoilOffset)
        .addScaledVector(right, 0.22)
        .addScaledVector(up, -0.18 + Math.sin(state.clock.elapsedTime * 2) * 0.004);

      weaponGroupRef.current.position.copy(gunPos);
      weaponGroupRef.current.quaternion.copy(camera.quaternion);
    }

    // Compute Arena-space aim direction & reticle lock-on at ~20Hz
    const now = performance.now();
    if (onCameraAimChange && now - lastReportRef.current > 50) {
      lastReportRef.current = now;
      const worldDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const cosInv = Math.cos(-calibration.yawOffsetRad);
      const sinInv = Math.sin(-calibration.yawOffsetRad);
      const dirArena: Vector3Tuple = {
        x: worldDir.x * cosInv - worldDir.z * sinInv,
        y: worldDir.y,
        z: worldDir.x * sinInv + worldDir.z * cosInv,
      };

      // Find closest alive opponent along center crosshair
      let bestTargetId: string | null = null;
      let bestScore = 0.85;
      for (const p of players) {
        if (p.userId === currentUserId || !p.isAlive) continue;
        const toEnemy = new THREE.Vector3(
          p.posX - eyeArena.x,
          p.posY + 1.0 - eyeArena.y,
          p.posZ - eyeArena.z
        );
        const dist = toEnemy.length();
        if (dist > 28 || dist < 0.2) continue;
        toEnemy.normalize();
        const dot =
          toEnemy.x * dirArena.x + toEnemy.y * dirArena.y + toEnemy.z * dirArena.z;
        const lateralError = Math.sqrt(Math.max(0, 1 - dot * dot)) * dist;
        if (dot > 0.7 && lateralError < bestScore) {
          bestScore = lateralError;
          bestTargetId = p.userId;
        }
      }

      onCameraAimChange({
        originArena: eyeArena,
        directionArena: dirArena,
        lockedTargetId: bestTargetId,
      });
    }
  });

  const arenaWorldPos: [number, number, number] = [
    calibration.originOffset.x,
    calibration.originOffset.y,
    calibration.originOffset.z,
  ];

  return (
    <>
      <ambientLight color={ambientLightColor} intensity={ambientLightIntensity} />
      <directionalLight
        position={[6, 12, 6]}
        intensity={1.3}
        castShadow={highQualityGraphics}
      />

      {xrManagerRef ? (
        <WebXRSessionRig
          session={webxrSession}
          xrManagerRef={xrManagerRef}
          onPlaneSelect={onWebXRPlaneSelect}
          onSessionEnded={onWebXREnded}
        />
      ) : null}

      {/* Shared Calibrated Arena Root */}
      <group position={arenaWorldPos} rotation={[0, calibration.yawOffsetRad, 0]}>
        {/* Shadow & depth-grounding plane over live camera floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow>
          <planeGeometry args={[playAreaSizeMeters, playAreaSizeMeters]} />
          <shadowMaterial transparent opacity={0.35} />
        </mesh>

        <SafeZoneBoundary3D
          zoneState={zoneState}
          playAreaSizeMeters={playAreaSizeMeters}
        />

        {players
          .filter((p) => p.userId !== currentUserId)
          .map((player) => (
            <VirtualAvatar3D
              key={player.userId}
              player={player}
              isTeammate={isTeamMode && player.teamNumber === myTeamNumber}
              isTeamMode={isTeamMode}
              hitFlashAtMs={hitFlashes[player.userId] ?? 0}
            />
          ))}

        {projectiles.map((effect) => (
          <ProjectileTracer key={effect.id} effect={effect} />
        ))}
      </group>

      {/* First-Person Virtual Energy Weapon */}
      <group ref={weaponGroupRef}>
        <mesh position={[0, 0, -0.1]}>
          <boxGeometry args={[0.06, 0.08, 0.36]} />
          <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.045, -0.18]}>
          <boxGeometry args={[0.025, 0.02, 0.22]} />
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.6}
          />
        </mesh>
      </group>
    </>
  );
}

export function ARBattleCanvas(props: ARBattleCanvasProps) {
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const xrManagerRef = useRef<THREE.WebXRManager | null>(null);

  useEffect(() => {
    // Prevent accidental scroll pull-to-refresh during touch aiming
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-10 touch-none"
      onPointerDown={(e) => {
        dragRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => {
        dragRef.current = null;
      }}
    >
      <Canvas
        shadows={props.highQualityGraphics}
        dpr={props.highQualityGraphics ? [1, 2] : 1}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 65, near: 0.08, far: 120 }}
        onCreated={({ gl }) => {
          gl.xr.enabled = true;
          gl.xr.setReferenceSpaceType('local-floor');
          xrManagerRef.current = gl.xr;
        }}
      >
        <SceneController {...props} xrManagerRef={xrManagerRef} />
      </Canvas>
    </div>
  );
}

export function toActiveProjectile(
  ev: RealtimeCombatVisualEvent
): ActiveProjectileEffect {
  return {
    id: ev.eventId,
    start: ev.origin,
    end: ev.hitPoint,
    color: ev.weaponColor,
    createdAtMs: ev.ts,
  };
}
