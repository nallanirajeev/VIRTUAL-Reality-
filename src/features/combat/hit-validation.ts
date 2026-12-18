import type { Vector3Tuple } from '@/types/game';

export interface HitValidationInput {
  origin: Vector3Tuple;
  direction: Vector3Tuple;
  targetPosition: Vector3Tuple;
  maxRangeMeters: number;
  hitRadiusMeters: number;
  playAreaSizeMeters: number;
}

export interface HitValidationResult {
  isHit: boolean;
  distanceMeters: number;
  closestPointToRay: Vector3Tuple;
  reason?: string;
}

function normalize(v: Vector3Tuple): Vector3Tuple | null {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-5) {
    return null;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Server-authoritative ray vs vertical player capsule check inside arena coordinates.
 * Tests ray proximity against the target avatar's body segment [y + 0.15m .. y + 1.70m].
 */
export function validateVirtualHit(input: HitValidationInput): HitValidationResult {
  const halfPlayArea = input.playAreaSizeMeters / 2 + 2; // small boundary tolerance
  if (
    Math.abs(input.origin.x) > halfPlayArea ||
    Math.abs(input.origin.z) > halfPlayArea
  ) {
    return {
      isHit: false,
      distanceMeters: 0,
      closestPointToRay: input.origin,
      reason: 'ORIGIN_OUT_OF_ARENA',
    };
  }

  const dir = normalize(input.direction);
  if (!dir) {
    return {
      isHit: false,
      distanceMeters: 0,
      closestPointToRay: input.origin,
      reason: 'INVALID_DIRECTION',
    };
  }

  // Test multiple vertical sample centers along the standing avatar torso/head capsule
  const torsoOffsets = [0.45, 0.95, 1.42];
  let bestDistanceToRay = Number.POSITIVE_INFINITY;
  let bestProjection = 0;
  let bestClosestPoint: Vector3Tuple = input.origin;

  for (const yOffset of torsoOffsets) {
    const center: Vector3Tuple = {
      x: input.targetPosition.x,
      y: input.targetPosition.y + yOffset,
      z: input.targetPosition.z,
    };
    const toTarget = {
      x: center.x - input.origin.x,
      y: center.y - input.origin.y,
      z: center.z - input.origin.z,
    };

    const t =
      toTarget.x * dir.x + toTarget.y * dir.y + toTarget.z * dir.z;
    if (t < 0 || t > input.maxRangeMeters) {
      continue;
    }

    const closestOnRay: Vector3Tuple = {
      x: input.origin.x + dir.x * t,
      y: input.origin.y + dir.y * t,
      z: input.origin.z + dir.z * t,
    };

    const distToRay = Math.hypot(
      center.x - closestOnRay.x,
      center.y - closestOnRay.y,
      center.z - closestOnRay.z
    );

    if (distToRay < bestDistanceToRay) {
      bestDistanceToRay = distToRay;
      bestProjection = t;
      bestClosestPoint = closestOnRay;
    }
  }

  if (!Number.isFinite(bestDistanceToRay)) {
    return {
      isHit: false,
      distanceMeters: input.maxRangeMeters,
      closestPointToRay: {
        x: input.origin.x + dir.x * input.maxRangeMeters,
        y: input.origin.y + dir.y * input.maxRangeMeters,
        z: input.origin.z + dir.z * input.maxRangeMeters,
      },
      reason: 'OUT_OF_RANGE',
    };
  }

  const isHit = bestDistanceToRay <= input.hitRadiusMeters;
  return {
    isHit,
    distanceMeters: Number(bestProjection.toFixed(2)),
    closestPointToRay: bestClosestPoint,
    reason: isHit ? undefined : 'RAY_MISSED_HITBOX',
  };
}
