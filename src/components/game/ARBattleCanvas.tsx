'use client';

import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { WebXRSessionRig } from '@/components/ar/WebXRSessionRig';
import { SafeZoneBoundary3D } from '@/components/game/SafeZoneBoundary3D';
import type {
  ComputedZoneState,
  RealtimeCombatVisualEvent,
  Vector3Tuple,
} from '@/types/game';

export interface ActiveProjectileEffect {
  id: string;
  targetScreenX: number;
  targetScreenY: number;
  distanceMeters: number;
  color: string;
  hitConfirmed: boolean;
  createdAtMs: number;
}

interface ARBattleCanvasProps {
  zoneState: ComputedZoneState;
  playAreaSizeMeters: number;
  ambientLightColor: string;
  ambientLightIntensity: number;
  highQualityGraphics: boolean;
  localArenaPosition: Vector3Tuple;
  headingDeg: number;
  lookPitch: number;
  recoilImpulse: number;
  isReloading: boolean;
  projectiles: ActiveProjectileEffect[];
  webxrSession?: XRSession | null;
  onWebXREnded?: () => void;
}

/**
 * Projects a plasma laser bolt + impact shockwave directly onto the
 * real person's position in the live camera feed without cluttering the view.
 */
function CameraSpaceLaserFX({ effect }: { effect: ActiveProjectileEffect }) {
  const { camera } = useThree();
  const boltRef = useRef<THREE.Mesh | null>(null);
  const shockRef = useRef<THREE.Mesh | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);

  useFrame(() => {
    const elapsed = (Date.now() - effect.createdAtMs) / 240;
    const t = Math.max(0, Math.min(1, elapsed));

    const ndcTargetX = (effect.targetScreenX - 0.5) * 2;
    const ndcTargetY = (0.5 - effect.targetScreenY) * 2;

    const muzzleVec = new THREE.Vector3(0.2, -0.22, -0.45).applyQuaternion(
      camera.quaternion
    );
    const muzzleWorld = camera.position.clone().add(muzzleVec);

    const targetDir = new THREE.Vector3(ndcTargetX, ndcTargetY, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();

    const visualRange = Math.max(3.5, Math.min(18, effect.distanceMeters));
    const targetWorld = camera.position
      .clone()
      .addScaledVector(targetDir, visualRange);

    if (boltRef.current) {
      boltRef.current.position.lerpVectors(muzzleWorld, targetWorld, t);
      boltRef.current.lookAt(targetWorld);
      boltRef.current.visible = t < 0.85;
    }

    if (shockRef.current) {
      shockRef.current.position.copy(targetWorld);
      const scale = t > 0.5 ? (1.15 - t) * (effect.hitConfirmed ? 2.8 : 1.1) : 0.01;
      shockRef.current.scale.setScalar(Math.max(0.01, scale));
      shockRef.current.visible = t >= 0.5 && t < 1;
    }

    if (ringRef.current) {
      ringRef.current.position.copy(targetWorld);
      ringRef.current.quaternion.copy(camera.quaternion);
      const ringScale = t > 0.5 ? (t - 0.45) * (effect.hitConfirmed ? 3.5 : 1.5) : 0.01;
      ringRef.current.scale.setScalar(Math.max(0.01, ringScale));
      ringRef.current.visible = t >= 0.5 && t < 1;
    }
  });

  return (
    <group>
      <mesh ref={boltRef}>
        <cylinderGeometry args={[0.02, 0.035, 0.85, 8]} />
        <meshBasicMaterial color={effect.color} />
      </mesh>
      <mesh ref={shockRef}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial color={effect.color} transparent opacity={0.9} />
      </mesh>
      <mesh ref={ringRef}>
        <ringGeometry args={[0.24, 0.36, 24]} />
        <meshBasicMaterial
          color={effect.hitConfirmed ? '#f43f5e' : '#38bdf8'}
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function SceneController({
  zoneState,
  playAreaSizeMeters,
  ambientLightColor,
  ambientLightIntensity,
  highQualityGraphics,
  localArenaPosition,
  headingDeg,
  lookPitch,
  projectiles,
  webxrSession = null,
  xrManagerRef,
  onWebXREnded,
}: ARBattleCanvasProps & {
  xrManagerRef: React.RefObject<THREE.WebXRManager | null>;
}) {
  const { camera, gl } = useThree();

  useFrame(() => {
    const yawRad = -(headingDeg * Math.PI) / 180;
    if (!gl.xr.isPresenting) {
      camera.position.set(localArenaPosition.x, 1.55, localArenaPosition.z);
      const euler = new THREE.Euler(lookPitch, yawRad, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
    }
  });

  return (
    <>
      <ambientLight color={ambientLightColor} intensity={ambientLightIntensity} />
      <directionalLight
        position={[12, 24, 12]}
        intensity={1.25}
        castShadow={highQualityGraphics}
      />

      <WebXRSessionRig
        session={webxrSession}
        xrManagerRef={xrManagerRef}
        onSessionEnded={onWebXREnded}
      />

      <SafeZoneBoundary3D
        zoneState={zoneState}
        playAreaSizeMeters={playAreaSizeMeters}
      />

      {projectiles.map((effect) => (
        <CameraSpaceLaserFX key={effect.id} effect={effect} />
      ))}
    </>
  );
}

export function ARBattleCanvas(props: ARBattleCanvasProps) {
  const xrManagerRef = useRef<THREE.WebXRManager | null>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      <Canvas
        shadows={props.highQualityGraphics}
        dpr={props.highQualityGraphics ? [1, 2] : 1}
        style={{ background: 'transparent' }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 64, near: 0.08, far: 400 }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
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

export function toCameraProjectile(
  ev: RealtimeCombatVisualEvent,
  screenX = 0.5,
  screenY = 0.5,
  distanceMeters = 10
): ActiveProjectileEffect {
  return {
    id: ev.eventId,
    targetScreenX: screenX,
    targetScreenY: screenY,
    distanceMeters,
    color: ev.weaponColor,
    hitConfirmed: ev.damage > 0,
    createdAtMs: ev.ts,
  };
}
