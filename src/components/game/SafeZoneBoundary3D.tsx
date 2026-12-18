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
  playAreaSizeMeters,
}: SafeZoneBoundary3DProps) {
  const wallMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useFrame((state) => {
    if (wallMatRef.current) {
      const pulse = 0.15 + Math.sin(state.clock.elapsedTime * 3.0) * 0.05;
      wallMatRef.current.opacity =
        zoneState.phase === 'shrinking' ? pulse + 0.09 : pulse;
    }
  });

  const isShrinking = zoneState.phase === 'shrinking';
  const wallColor = isShrinking ? '#f59e0b' : '#22d3ee';

  return (
    <group>
      {/* Stationary Safe Play Area Grid (anchored to calibrated ArenaRoot) */}
      <gridHelper
        args={[playAreaSizeMeters, Math.round(playAreaSizeMeters), '#334155', '#1e293b']}
        position={[0, 0.005, 0]}
      />

      {/* Stationary Arena Perimeter Outline */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry
          args={[
            playAreaSizeMeters * 0.495,
            playAreaSizeMeters * 0.505,
            4,
          ]}
        />
        <meshBasicMaterial color="#64748b" transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>

      {/* Active Safe Zone Translucent Energy Cylinder */}
      <mesh
        position={[zoneState.currentCenter.x, 1.8, zoneState.currentCenter.z]}
      >
        <cylinderGeometry
          args={[
            zoneState.currentRadiusMeters,
            zoneState.currentRadiusMeters,
            3.6,
            64,
            1,
            true,
          ]}
        />
        <meshBasicMaterial
          ref={wallMatRef}
          color={wallColor}
          transparent
          opacity={0.16}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Active Safe Zone Floor Ring */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[zoneState.currentCenter.x, 0.025, zoneState.currentCenter.z]}
      >
        <ringGeometry
          args={[
            Math.max(0.1, zoneState.currentRadiusMeters - 0.08),
            zoneState.currentRadiusMeters,
            64,
          ]}
        />
        <meshBasicMaterial color={wallColor} side={THREE.DoubleSide} />
      </mesh>

      {/* Next Shrink Target Ring (visible before final stage) */}
      {zoneState.phase !== 'final' ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[zoneState.nextCenter.x, 0.02, zoneState.nextCenter.z]}
        >
          <ringGeometry
            args={[
              Math.max(0.1, zoneState.nextRadiusMeters - 0.06),
              zoneState.nextRadiusMeters,
              48,
            ]}
          />
          <meshBasicMaterial
            color="#f8fafc"
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
    </group>
  );
}
