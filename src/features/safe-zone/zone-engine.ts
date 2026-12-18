import { localMetersToGeo } from '@/features/ar-engine/geo';
import type { ComputedZoneState, ZoneStageConfig } from '@/types/game';

/**
 * Ensures any safe zone circle stays strictly inside the stationary play area
 * so players are never pulled out into roads or unsafe spaces.
 */
export function clampZoneCenter(
  center: { x: number; z: number },
  radiusMeters: number,
  playAreaHalfExtentMeters: number
): { x: number; z: number } {
  const maxOffset = Math.max(0, playAreaHalfExtentMeters - radiusMeters);
  return {
    x: Math.max(-maxOffset, Math.min(maxOffset, center.x)),
    z: Math.max(-maxOffset, Math.min(maxOffset, center.z)),
  };
}

/**
 * Computes the deterministic safe-zone state at an authoritative server timestamp.
 * Works identically on the server (for zone damage ticks) and on clients (for AR ring rendering).
 */
export function computeZoneStateAt(
  serverNowMs: number,
  startedAtMs: number,
  zoneCenter: { x: number; z: number },
  stages: ReadonlyArray<ZoneStageConfig>,
  playAreaSizeMeters: number,
  originGeo?: { lat: number; lng: number } | null
): ComputedZoneState {
  const attachGeo = (
    currentCenter: { x: number; z: number },
    nextCenter: { x: number; z: number }
  ) =>
    originGeo
      ? {
          currentCenterGeo: localMetersToGeo(
            currentCenter.x,
            currentCenter.z,
            originGeo.lat,
            originGeo.lng
          ),
          nextCenterGeo: localMetersToGeo(
            nextCenter.x,
            nextCenter.z,
            originGeo.lat,
            originGeo.lng
          ),
        }
      : {};

  const halfExtent = playAreaSizeMeters / 2;
  if (stages.length === 0) {
    return {
      currentStage: 1,
      totalStages: 1,
      phase: 'final',
      currentCenter: { x: 0, z: 0 },
      currentRadiusMeters: halfExtent,
      nextCenter: { x: 0, z: 0 },
      nextRadiusMeters: halfExtent,
      ...attachGeo({ x: 0, z: 0 }, { x: 0, z: 0 }),
      secondsUntilNextTransition: 0,
      warningActive: false,
      warningMessage: null,
      damagePerSecond: 6,
      playAreaHalfExtentMeters: halfExtent,
    };
  }

  const elapsedSeconds = Math.max(0, (serverNowMs - startedAtMs) / 1000);
  const firstStage = stages[0]!;
  let cursor = 0;

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i]!;
    const prevRadius = i === 0 ? stage.targetRadiusMeters : stages[i - 1]!.targetRadiusMeters;

    if (i > 0 && stage.shrinkDurationSeconds > 0) {
      const shrinkEnd = cursor + stage.shrinkDurationSeconds;
      if (elapsedSeconds < shrinkEnd) {
        const progress = Math.max(
          0,
          Math.min(1, (elapsedSeconds - cursor) / stage.shrinkDurationSeconds)
        );
        const radius = Number(
          (prevRadius + (stage.targetRadiusMeters - prevRadius) * progress).toFixed(2)
        );
        const currentCenter = clampZoneCenter(zoneCenter, radius, halfExtent);
        const nextCenter = clampZoneCenter(zoneCenter, stage.targetRadiusMeters, halfExtent);
        const remainingShrink = Math.ceil(shrinkEnd - elapsedSeconds);

        return {
          currentStage: stage.stage,
          totalStages: stages.length,
          phase: 'shrinking',
          currentCenter,
          currentRadiusMeters: radius,
          nextCenter,
          nextRadiusMeters: stage.targetRadiusMeters,
          ...attachGeo(currentCenter, nextCenter),
          secondsUntilNextTransition: remainingShrink,
          warningActive: true,
          warningMessage: `Safe Zone Stage ${stage.stage} shrinking (${remainingShrink}s remaining)`,
          damagePerSecond: stage.damagePerSecond,
          playAreaHalfExtentMeters: halfExtent,
        };
      }
      cursor = shrinkEnd;
    }

    const isLastStage = i === stages.length - 1;
    if (isLastStage) {
      const clampedCenter = clampZoneCenter(zoneCenter, stage.targetRadiusMeters, halfExtent);
      return {
        currentStage: stage.stage,
        totalStages: stages.length,
        phase: 'final',
        currentCenter: clampedCenter,
        currentRadiusMeters: stage.targetRadiusMeters,
        nextCenter: clampedCenter,
        nextRadiusMeters: stage.targetRadiusMeters,
        ...attachGeo(clampedCenter, clampedCenter),
        secondsUntilNextTransition: 0,
        warningActive: false,
        warningMessage: null,
        damagePerSecond: stage.damagePerSecond,
        playAreaHalfExtentMeters: halfExtent,
      };
    }

    const nextStage = stages[i + 1]!;
    const holdEnd = cursor + stage.waitSeconds;
    if (elapsedSeconds < holdEnd) {
      const remainingWait = Math.ceil(holdEnd - elapsedSeconds);
      const warningActive = remainingWait <= 30;
      const currentCenter = clampZoneCenter(zoneCenter, stage.targetRadiusMeters, halfExtent);
      const nextCenter = clampZoneCenter(zoneCenter, nextStage.targetRadiusMeters, halfExtent);

      return {
        currentStage: stage.stage,
        totalStages: stages.length,
        phase: 'holding',
        currentCenter,
        currentRadiusMeters: stage.targetRadiusMeters,
        nextCenter,
        nextRadiusMeters: nextStage.targetRadiusMeters,
        ...attachGeo(currentCenter, nextCenter),
        secondsUntilNextTransition: remainingWait,
        warningActive,
        warningMessage: warningActive
          ? `Stage ${nextStage.stage} zone shrink in ${remainingWait}s — stay inside boundary`
          : null,
        damagePerSecond: stage.damagePerSecond,
        playAreaHalfExtentMeters: halfExtent,
      };
    }

    cursor = holdEnd;
  }

  const last = stages[stages.length - 1] ?? firstStage;
  const clampedLastCenter = clampZoneCenter(zoneCenter, last.targetRadiusMeters, halfExtent);
  return {
    currentStage: last.stage,
    totalStages: stages.length,
    phase: 'final',
    currentCenter: clampedLastCenter,
    currentRadiusMeters: last.targetRadiusMeters,
    nextCenter: clampedLastCenter,
    nextRadiusMeters: last.targetRadiusMeters,
    ...attachGeo(clampedLastCenter, clampedLastCenter),
    secondsUntilNextTransition: 0,
    warningActive: false,
    warningMessage: null,
    damagePerSecond: last.damagePerSecond,
    playAreaHalfExtentMeters: halfExtent,
  };
}

export function isPositionInsideSafeZone(
  x: number,
  z: number,
  zone: ComputedZoneState
): boolean {
  const dx = x - zone.currentCenter.x;
  const dz = z - zone.currentCenter.z;
  const distSq = dx * dx + dz * dz;
  const insideCircle = distSq <= zone.currentRadiusMeters * zone.currentRadiusMeters;
  const insidePlayArea =
    Math.abs(x) <= zone.playAreaHalfExtentMeters &&
    Math.abs(z) <= zone.playAreaHalfExtentMeters;
  return insideCircle && insidePlayArea;
}
