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
  /** Screen-space normalized hit destination [0..1] in camera feed */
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
 * Projects a plasma laser bolt + impact shockwave burst directly onto the
 * real person's screen position in the camera view.
 */
function CameraSpaceLaserFX({ effect }: { effect: ActiveProjectileEffect }) {
  const { camera } = useThree();
  const boltRef = useRef<THREE.Mesh | null>(null);
  const shockRef = useRef<THREE.Mesh | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);

  useFrame(() => {
    const elapsed = (Date.now() - effect.createdAtMs) / 260;
    const t = Math.max(0, Math.min(1, elapsed));

    // Origin near bottom-right first-person weapon muzzle in camera view
    const ndcTargetX = (effect.targetScreenX - 0.5) * 2;
    const ndcTargetY = (0.5 - effect.targetScreenY) * 2;

    const muzzleVec = new THREE.Vector3(0.32, -0.28, -0.55).applyQuaternion(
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
      const scale = t > 0.55 ? (1.15 - t) * (effect.hitConfirmed ? 2.4 : 1.1) : 0.01;
      shockRef.current.scale.setScalar(Math.max(0.01, scale));
      shockRef.current.visible = t >= 0.55 && t < 1;
    }

    if (ringRef.current) {
      ringRef.current.position.copy(targetWorld);
      ringRef.current.quaternion.copy(camera.quaternion);
      const ringScale = t > 0.55 ? (t - 0.5) * (effect.hitConfirmed ? 3.2 : 1.5) : 0.01;
      ringRef.current.scale.setScalar(Math.max(0.01, ringScale));
      ringRef.current.visible = t >= 0.55 && t < 1;
    }
  });

  return (
    <group>
      <mesh ref={boltRef}>
        <cylinderGeometry args={[0.025, 0.04, 0.9, 8]} />
        <meshBasicMaterial color={effect.color} />
      </mesh>
      <mesh ref={shockRef}>
        <sphereGeometry args={[0.25, 12, 12]} />
        <meshBasicMaterial color={effect.color} transparent opacity={0.85} />
      </mesh>
      <mesh ref={ringRef}>
        <ringGeometry args={[0.22, 0.34, 24]} />
        <meshBasicMaterial
          color={effect.hitConfirmed ? '#f43f5e' : '#38bdf8'}
          transparent
          opacity={0.85}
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
  recoilImpulse,
  isReloading,
  projectiles,
  webxrSession = null,
  xrManagerRef,
  onWebXREnded,
}: ARBattleCanvasProps & {
  xrManagerRef: React.RefObject<THREE.WebXRManager | null>;
}) {
  const { camera, gl } = useThree();
  const weaponGroupRef = useRef<THREE.Group | null>(null);
  const muzzleFlashRef = useRef<THREE.Mesh | null>(null);

  useFrame((state) => {
    const yawRad = -(headingDeg * Math.PI) / 180;

    if (!gl.xr.isPresenting) {
      camera.position.set(localArenaPosition.x, 1.55, localArenaPosition.z);
      const euler = new THREE.Euler(lookPitch, yawRad, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
    }

    if (weaponGroupRef.current) {
      const sinceShot = Date.now() - recoilImpulse;
      const recoilOffset = Math.max(0, 1 - sinceShot / 140) * 0.09;
      const reloadTilt = isReloading ? -0.45 : 0;

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

      const gunPos = camera.position
        .clone()
        .addScaledVector(forward, 0.48 - recoilOffset)
        .addScaledVector(right, 0.23)
        .addScaledVector(up, -0.2 + Math.sin(state.clock.elapsedTime * 2.4) * 0.004);

      weaponGroupRef.current.position.copy(gunPos);
      weaponGroupRef.current.quaternion.copy(camera.quaternion);
      weaponGroupRef.current.rotateX(reloadTilt + recoilOffset * 1.4);

      if (muzzleFlashRef.current) {
        muzzleFlashRef.current.visible = sinceShot >= 0 && sinceShot < 90;
      }
    }
  });

  return (
    <>
      <ambientLight color={ambientLightColor} intensity={ambientLightIntensity} />
      <directionalLight
        position={[12, 24, 12]}
        intensity={1.35}
        castShadow={highQualityGraphics}
      />

      <WebXRSessionRig
        session={webxrSession}
        xrManagerRef={xrManagerRef}
        onSessionEnded={onWebXREnded}
      />

      {/* Real-World GPS-Aligned AR Safe Zone Energy Boundary */}
      <SafeZoneBoundary3D
        zoneState={zoneState}
        playAreaSizeMeters={playAreaSizeMeters}
      />

      {/* First-Person Virtual Energy Carbine */}
      <group ref={weaponGroupRef}>
        <mesh position={[0, 0, -0.1]}>
          <boxGeometry args={[0.06, 0.085, 0.38]} />
          <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.048, -0.18]}>
          <boxGeometry args={[0.024, 0.02, 0.24]} />
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.8}
          />
        </mesh>
        <mesh ref={muzzleFlashRef} position={[0, 0.02, -0.34]} visible={false}>
          <sphereGeometry args={[0.07, 8, 8]} />
          <meshBasicMaterial color="#67e8f9" />
        </mesh>
      </group>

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
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 64, near: 0.08, far: 400 }}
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
