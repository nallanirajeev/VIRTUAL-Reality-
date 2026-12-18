'use client';

import * as THREE from 'three';
import type { ComputedZoneState } from '@/types/game';

interface SafeZoneBoundary3DProps {
  zoneState: ComputedZoneState;
  playAreaSizeMeters: number;
}

/**
 * Renders only a crisp ground-level perimeter ring so the real-world camera feed
 * remains 100% clear without any blue fog or wall tint obscuring opponents.
 */
export function SafeZoneBoundary3D({
  zoneState,
}: SafeZoneBoundary3DProps) {
  const isShrinking = zoneState.phase === 'shrinking';
  const ringColor = isShrinking ? '#f59e0b' : '#22d3ee';

  return (
    <group>
      {/* Crisp Ground-Level Safe Zone Perimeter Ring (y = 0.05m) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[zoneState.currentCenter.x, 0.05, zoneState.currentCenter.z]}
      >
        <ringGeometry
          args={[
            Math.max(0.5, zoneState.currentRadiusMeters - 0.22),
            zoneState.currentRadiusMeters,
            72,
          ]}
        />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Next Shrink Target Dashed/Subtle Ground Ring */}
      {zoneState.phase !== 'final' ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[zoneState.nextCenter.x, 0.04, zoneState.nextCenter.z]}
        >
          <ringGeometry
            args={[
              Math.max(0.5, zoneState.nextRadiusMeters - 0.14),
              zoneState.nextRadiusMeters,
              56,
            ]}
          />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.32}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
    </group>
  );
}
