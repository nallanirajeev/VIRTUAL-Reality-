'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Billboard, Text } from '@react-three/drei';
import * as THREE from 'three';
import { TEAM_COLORS } from '@/constants/game';
import type { MatchPlayerState } from '@/types/game';

interface VirtualAvatar3DProps {
  player: MatchPlayerState;
  isTeammate: boolean;
  isTeamMode: boolean;
  hitFlashAtMs: number;
}

export function VirtualAvatar3D({
  player,
  isTeammate,
  isTeamMode,
  hitFlashAtMs,
}: VirtualAvatar3DProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const bodyMeshRef = useRef<THREE.Mesh | null>(null);

  const badgeColor = isTeamMode
    ? TEAM_COLORS[player.teamNumber] ?? player.avatarColor
    : player.avatarColor;
  const hpRatio = Math.max(0, Math.min(1, player.hp / Math.max(1, player.maxHp)));

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    // Smooth network pose interpolation
    const targetPos = new THREE.Vector3(player.posX, player.posY, player.posZ);
    group.position.lerp(targetPos, Math.min(1, delta * 12));

    // Smooth yaw rotation
    const targetRotY = player.yaw;
    let diff = targetRotY - group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.rotation.y += diff * Math.min(1, delta * 12);

    // Elimination collapse animation vs active hover bob
    if (!player.isAlive) {
      group.scale.lerp(new THREE.Vector3(1.1, 0.08, 1.1), Math.min(1, delta * 6));
    } else {
      const hover = Math.sin(state.clock.elapsedTime * 3.2 + player.teamNumber) * 0.035;
      group.position.y = player.posY + hover;
      group.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, delta * 8));
    }

    // Hit feedback emissive pulse
    if (bodyMeshRef.current) {
      const mat = bodyMeshRef.current.material as THREE.MeshStandardMaterial;
      const recentlyHit = Date.now() - hitFlashAtMs < 240;
      mat.emissive.set(recentlyHit ? '#ff2d55' : badgeColor);
      mat.emissiveIntensity = recentlyHit ? 1.8 : player.isAlive ? 0.32 : 0.05;
    }
  });

  const hpBarColor =
    hpRatio > 0.5 ? '#10b981' : hpRatio > 0.25 ? '#f59e0b' : '#f43f5e';

  return (
    <group
      ref={groupRef}
      position={[player.posX, player.posY, player.posZ]}
      rotation={[0, player.yaw, 0]}
    >
      {/* Ground contact shadow disc for real-world grounding */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <circleGeometry args={[0.48, 24]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.38} depthWrite={false} />
      </mesh>

      {/* Team / Avatar floor ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.46, 0.56, 32]} />
        <meshBasicMaterial
          color={player.isAlive ? badgeColor : '#475569'}
          transparent
          opacity={player.isAlive ? 0.85 : 0.25}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Lower chassis legs */}
      <mesh position={[-0.14, 0.38, 0]} castShadow>
        <capsuleGeometry args={[0.09, 0.45, 6, 12]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0.14, 0.38, 0]} castShadow>
        <capsuleGeometry args={[0.09, 0.45, 6, 12]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
      </mesh>

      {/* Armored torso */}
      <mesh ref={bodyMeshRef} position={[0, 1.0, 0]} castShadow>
        <capsuleGeometry args={[0.24, 0.44, 8, 16]} />
        <meshStandardMaterial
          color="#0f172a"
          emissive={badgeColor}
          emissiveIntensity={0.32}
          metalness={0.65}
          roughness={0.28}
        />
      </mesh>

      {/* Helmet + Glowing Visor */}
      <mesh position={[0, 1.54, 0]} castShadow>
        <sphereGeometry args={[0.2, 18, 18]} />
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.2} />
      </mesh>
      <mesh position={[0, 1.55, 0.14]}>
        <boxGeometry args={[0.24, 0.09, 0.12]} />
        <meshStandardMaterial
          color={badgeColor}
          emissive={badgeColor}
          emissiveIntensity={1.4}
        />
      </mesh>

      {/* Virtual Pulse Carbine */}
      <group position={[0.28, 1.05, 0.28]}>
        <mesh castShadow>
          <boxGeometry args={[0.09, 0.12, 0.56]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.03, 0.26]}>
          <boxGeometry args={[0.05, 0.05, 0.14]} />
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.8}
          />
        </mesh>
      </group>

      {/* Floating Player Nameplate + HP Bar */}
      <Billboard position={[0, 2.02, 0]} follow lockX={false} lockY={false} lockZ={false}>
        <Text
          position={[0, 0.16, 0]}
          fontSize={0.14}
          color={isTeammate ? '#34d399' : '#f8fafc'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.018}
          outlineColor="#020617"
        >
          {player.isAlive
            ? `${isTeammate ? '[ALLY] ' : ''}${player.displayName}`
            : `${player.displayName} (ELIM)`}
        </Text>

        {/* HP Background */}
        <mesh position={[0, 0, 0]}>
          <planeGeometry args={[0.78, 0.085]} />
          <meshBasicMaterial color="#020617" transparent opacity={0.82} />
        </mesh>

        {/* HP Fill */}
        {hpRatio > 0 ? (
          <mesh position={[-0.39 * (1 - hpRatio), 0, 0.005]}>
            <planeGeometry args={[0.74 * hpRatio, 0.055]} />
            <meshBasicMaterial color={hpBarColor} />
          </mesh>
        ) : null}
      </Billboard>
    </group>
  );
}
