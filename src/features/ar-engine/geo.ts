import type { MatchPlayerState } from '@/types/game';

const EARTH_RADIUS_METERS = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Great-circle Haversine distance in meters between two GPS coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Compass bearing in degrees [0, 360) from point 1 to point 2 (0 = North, 90 = East).
 */
export function calculateBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

/**
 * Signed shortest angular difference in [-180, 180].
 */
export function normalizeAngleDelta(targetDeg: number, currentDeg: number): number {
  let diff = ((targetDeg - currentDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

/**
 * Converts real-world GPS lat/lng into local Arena tangent meters:
 * +X = East, -Z = North (matching Three.js right-handed space where yaw=0 faces -Z North).
 */
export function geoToLocalMeters(
  lat: number,
  lng: number,
  originLat: number,
  originLng: number
): { x: number; z: number } {
  const x =
    toRad(lng - originLng) * EARTH_RADIUS_METERS * Math.cos(toRad(originLat));
  const z = -toRad(lat - originLat) * EARTH_RADIUS_METERS;
  return {
    x: Number(x.toFixed(3)),
    z: Number(z.toFixed(3)),
  };
}

/**
 * Inverse tangent projection from local Arena meters back to geographic lat/lng.
 */
export function localMetersToGeo(
  x: number,
  z: number,
  originLat: number,
  originLng: number
): { lat: number; lng: number } {
  const lat = originLat + toDeg(-z / EARTH_RADIUS_METERS);
  const cosLat = Math.max(0.05, Math.cos(toRad(originLat)));
  const lng = originLng + toDeg(x / (EARTH_RADIUS_METERS * cosLat));
  return {
    lat: Number(lat.toFixed(7)),
    lng: Number(lng.toFixed(7)),
  };
}

export interface DetectedPersonBox {
  id: string;
  /** Normalized left edge [0..1] in camera viewport */
  xNorm: number;
  /** Normalized top edge [0..1] in camera viewport */
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  centerXNorm: number;
  chestYNorm: number;
  headYNorm: number;
  score: number;
}

export interface ResolvedTargetLock {
  player: MatchPlayerState;
  distanceMeters: number;
  bearingDeg: number;
  angleDeltaDeg: number;
  visionBox: DetectedPersonBox | null;
  lockSource: 'vision-and-compass' | 'vision-proximity' | 'compass-gps';
  screenXNorm: number;
  screenYNorm: number;
}

/**
 * Correlates live on-device camera person detection boxes with joined real-world
 * players' GPS + compass bearings so shooting at a real friend in your camera
 * locks onto their exact in-game operative.
 */
export function resolveRealWorldTargetLock(params: {
  myUserId: string;
  myTeamNumber: number;
  isTeamMode: boolean;
  friendlyFire: boolean;
  myLat: number | null;
  myLng: number | null;
  myLocalPos: { x: number; z: number };
  myHeadingDeg: number;
  players: ReadonlyArray<MatchPlayerState>;
  detectedPersons: ReadonlyArray<DetectedPersonBox>;
  visionReady?: boolean;
  maxRangeMeters: number;
  cameraHfovDeg?: number;
}): ResolvedTargetLock | null {
  const hfov = params.cameraHfovDeg ?? 64;

  // Require crosshair center (0.5, 0.5) to actually intersect/near a real detected person
  const centerPerson = [...params.detectedPersons]
    .filter((b) => {
      const horizInside = b.xNorm - 0.04 <= 0.5 && b.xNorm + b.widthNorm + 0.04 >= 0.5;
      const vertInside = b.yNorm - 0.04 <= 0.5 && b.yNorm + b.heightNorm + 0.04 >= 0.5;
      return horizInside && vertInside;
    })
    .sort(
      (a, b) =>
        Math.hypot(a.centerXNorm - 0.5, a.chestYNorm - 0.5) -
        Math.hypot(b.centerXNorm - 0.5, b.chestYNorm - 0.5)
    )[0] ?? null;

  const aliveOpponents = params.players.filter((p) => {
    if (p.userId === params.myUserId || !p.isAlive) return false;
    if (params.isTeamMode && !params.friendlyFire && p.teamNumber === params.myTeamNumber) {
      return false;
    }
    return true;
  });

  if (aliveOpponents.length === 0) return null;

  const candidates = aliveOpponents
    .map((opponent) => {
      let distanceMeters: number;
      let bearingDeg: number;

      if (
        params.myLat !== null &&
        params.myLng !== null &&
        opponent.lat !== null &&
        opponent.lng !== null
      ) {
        distanceMeters = haversineDistanceMeters(
          params.myLat,
          params.myLng,
          opponent.lat,
          opponent.lng
        );
        bearingDeg = calculateBearingDegrees(
          params.myLat,
          params.myLng,
          opponent.lat,
          opponent.lng
        );
      } else {
        const dx = opponent.posX - params.myLocalPos.x;
        const dz = opponent.posZ - params.myLocalPos.z;
        distanceMeters = Math.hypot(dx, dz);
        bearingDeg = ((toDeg(Math.atan2(dx, -dz)) % 360) + 360) % 360;
      }

      const angleDeltaDeg = normalizeAngleDelta(bearingDeg, params.myHeadingDeg);
      return {
        player: opponent,
        distanceMeters: Number(distanceMeters.toFixed(1)),
        bearingDeg: Number(bearingDeg.toFixed(1)),
        angleDeltaDeg: Number(angleDeltaDeg.toFixed(1)),
      };
    })
    .filter((c) => c.distanceMeters <= params.maxRangeMeters);

  if (candidates.length === 0) return null;

  // 1) Vision Person Box detected directly in crosshair -> lock onto matching real opponent
  if (centerPerson) {
    const personOffsetDeg = (centerPerson.centerXNorm - 0.5) * hfov;
    const bearingMatched = [...candidates].sort(
      (a, b) =>
        Math.abs(a.angleDeltaDeg - personOffsetDeg) -
        Math.abs(b.angleDeltaDeg - personOffsetDeg)
    )[0];

    if (bearingMatched) {
      const angularErr = Math.abs(bearingMatched.angleDeltaDeg - personOffsetDeg);
      if (angularErr <= 70 || bearingMatched.distanceMeters <= 25 || candidates.length === 1) {
        return {
          ...bearingMatched,
          visionBox: centerPerson,
          lockSource:
            angularErr <= 45 ? 'vision-and-compass' : 'vision-proximity',
          screenXNorm: centerPerson.centerXNorm,
          screenYNorm: centerPerson.chestYNorm,
        };
      }
    }
  }

  // When Vision AI is active and sees NO person in the camera crosshair, NEVER turn FIRE red
  // over an empty wall due to GPS drift.
  if (params.visionReady) {
    return null;
  }

  // 2) Only if Vision AI failed/unavailable on device: tight ±14° compass bearing fallback
  const compassMatched = candidates
    .filter((c) => Math.abs(c.angleDeltaDeg) <= 14)
    .sort((a, b) => Math.abs(a.angleDeltaDeg) - Math.abs(b.angleDeltaDeg))[0];

  if (!compassMatched) return null;

  return {
    ...compassMatched,
    visionBox: null,
    lockSource: 'compass-gps',
    screenXNorm: Math.max(0.1, Math.min(0.9, 0.5 + compassMatched.angleDeltaDeg / hfov)),
    screenYNorm: 0.48,
  };
}
