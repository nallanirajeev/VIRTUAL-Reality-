'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Vector3Tuple } from '@/types/game';

interface WebXRSessionRigProps {
  session: XRSession | null;
  xrManagerRef: React.RefObject<THREE.WebXRManager | null>;
  onPlaneSelect?: (hitOrigin: Vector3Tuple) => void;
  onSessionEnded?: () => void;
}

/**
 * Integrates a native browser WebXR 'immersive-ar' session into the Three.js
 * renderer with horizontal plane hit-testing reticle placement.
 */
export function WebXRSessionRig({
  session,
  xrManagerRef,
  onPlaneSelect,
  onSessionEnded,
}: WebXRSessionRigProps) {
  const reticleRef = useRef<THREE.Mesh | null>(null);
  const hitTestSourceRef = useRef<XRHitTestSource | null>(null);
  const refSpaceRef = useRef<XRReferenceSpace | null>(null);
  const latestHitRef = useRef<Vector3Tuple | null>(null);

  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    const xr = xrManagerRef.current;

    async function attachSession(activeSession: XRSession) {
      if (!xr) return;
      try {
        await xr.setSession(activeSession);
        const refSpace =
          xr.getReferenceSpace() ??
          (await activeSession.requestReferenceSpace('local-floor'));
        if (cancelled) return;
        refSpaceRef.current = refSpace;

        if (typeof activeSession.requestHitTestSource === 'function') {
          const viewerSpace = await activeSession.requestReferenceSpace('viewer');
          const source = await activeSession.requestHitTestSource({
            space: viewerSpace,
          });
          if (!cancelled && source) {
            hitTestSourceRef.current = source;
          }
        }
      } catch {
        // Session ended or hit-test unsupported; gracefully continue
      }
    }

    const handleSelect = () => {
      if (latestHitRef.current && onPlaneSelect) {
        onPlaneSelect(latestHitRef.current);
      }
    };

    const handleEnd = () => {
      hitTestSourceRef.current?.cancel();
      hitTestSourceRef.current = null;
      refSpaceRef.current = null;
      onSessionEnded?.();
    };

    session.addEventListener('select', handleSelect);
    session.addEventListener('end', handleEnd);
    void attachSession(session);

    return () => {
      cancelled = true;
      session.removeEventListener('select', handleSelect);
      session.removeEventListener('end', handleEnd);
      hitTestSourceRef.current?.cancel();
      hitTestSourceRef.current = null;
    };
  }, [session, xrManagerRef, onPlaneSelect, onSessionEnded]);

  useFrame((_state, _delta, xrFrame) => {
    const reticle = reticleRef.current;
    if (!reticle || !session || !xrFrame || !hitTestSourceRef.current || !refSpaceRef.current) {
      if (reticle) reticle.visible = false;
      return;
    }

    const results = xrFrame.getHitTestResults(hitTestSourceRef.current);
    const firstHit = results[0];
    if (!firstHit) {
      reticle.visible = false;
      return;
    }

    const pose = firstHit.getPose(refSpaceRef.current);
    if (!pose) {
      reticle.visible = false;
      return;
    }

    reticle.visible = true;
    reticle.matrix.fromArray(pose.transform.matrix);
    reticle.matrix.decompose(reticle.position, reticle.quaternion, reticle.scale);
    latestHitRef.current = {
      x: Number(reticle.position.x.toFixed(3)),
      y: Number(reticle.position.y.toFixed(3)),
      z: Number(reticle.position.z.toFixed(3)),
    };
  });

  if (!session) return null;

  return (
    <mesh
      ref={reticleRef}
      visible={false}
      rotation={[-Math.PI / 2, 0, 0]}
      matrixAutoUpdate={false}
    >
      <ringGeometry args={[0.16, 0.22, 32]} />
      <meshBasicMaterial color="#22d3ee" side={THREE.DoubleSide} />
    </mesh>
  );
}
