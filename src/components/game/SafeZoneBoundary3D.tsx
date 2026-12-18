'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ComputedZoneState } from '@/types/game';

interface SafeZoneBoundary3DProps {
  zoneState: ComputedZoneState;
  playAreaSizeMeters: number;
}

export function SafeZoneBoundary3D({
  zoneState,
}: SafeZoneBoundary3DProps) {
  const wallMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useFrame((state) => {
    if (wallMatRef.current) {
      const pulse = 0.14 + Math.sin(state.clock.elapsedTime * 2.8) * 0.04;
      wallMatRef.current.opacity =
        zoneState.phase === 'shrinking' ? pulse + 0.08 : pulse;
    }
  });

  const isShrinking = zoneState.phase === 'shrinking';
  const wallColor = isShrinking ? '#f59e0b' : '#22d3ee';

  return (
    <group>
      {/* Active Safe Zone Tall Translucent Horizon Barrier */}
      <mesh
        position={[zoneState.currentCenter.x, 7, zoneState.currentCenter.z]}
      >
        <cylinderGeometry
          args={[
            zoneState.currentRadiusMeters,
            zoneState.currentRadiusMeters,
            16,
            72,
            1,
            true,
          ]}
        />
        <meshBasicMaterial
          ref={wallMatRef}
          color={wallColor}
          transparent
          opacity={0.14}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Active Safe Zone Ground Ring */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[zoneState.currentCenter.x, 0.05, zoneState.currentCenter.z]}
      >
        <ringGeometry
          args={[
            Math.max(0.5, zoneState.currentRadiusMeters - 0.35),
            zoneState.currentRadiusMeters,
            72,
          ]}
        />
        <meshBasicMaterial color={wallColor} transparent opacity={0.75} side={THREE.DoubleSide} />
      </mesh>

      {/* Next Shrink Target Ring */}
      {zoneState.phase !== 'final' ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[zoneState.nextCenter.x, 0.04, zoneState.nextCenter.z]}
        >
          <ringGeometry
            args={[
              Math.max(0.5, zoneState.nextRadiusMeters - 0.25),
              zoneState.nextRadiusMeters,
              56,
            ]}
          />
          <meshBasicMaterial
            color="#f8fafc"
            transparent
            opacity={0.45}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
    </group>
  );
}
