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
  /** True when a smartphone was also detected held within this person's envelope */
  hasPhoneInHand?: boolean;
}

export interface MatchedCameraPerson {
  box: DetectedPersonBox;
  opponent: MatchPlayerState | null;
  distanceMeters: number | null;
  bearingDeg: number | null;
  angleDeltaDeg: number | null;
  hasPhoneInHand: boolean;
  isCrosshairLocked: boolean;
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

interface OpponentCandidate {
  player: MatchPlayerState;
  distanceMeters: number;
  bearingDeg: number;
  angleDeltaDeg: number;
}

function buildOpponentCandidates(params: {
  myUserId: string;
  myTeamNumber: number;
  isTeamMode: boolean;
  friendlyFire: boolean;
  myLat: number | null;
  myLng: number | null;
  myLocalPos: { x: number; z: number };
  myHeadingDeg: number;
  players: ReadonlyArray<MatchPlayerState>;
  maxRangeMeters: number;
}): OpponentCandidate[] {
  const aliveOpponents = params.players.filter((p) => {
    if (p.userId === params.myUserId || !p.isAlive) return false;
    if (params.isTeamMode && !params.friendlyFire && p.teamNumber === params.myTeamNumber) {
      return false;
    }
    return true;
  });

  return aliveOpponents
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
}

function boxIntersectsCrosshair(box: DetectedPersonBox): boolean {
  const horizInside =
    box.xNorm - 0.04 <= 0.5 && box.xNorm + box.widthNorm + 0.04 >= 0.5;
  const vertInside =
    box.yNorm - 0.04 <= 0.5 && box.yNorm + box.heightNorm + 0.04 >= 0.5;
  return horizInside && vertInside;
}

/**
 * Matches all visible camera person boxes 1-to-1 against alive opponents using
 * exact angular bearing, distance, and smartphone-in-hand detection so two friends
 * standing side-by-side resolve to distinct names and bystanders without phones are skipped.
 */
export function matchDetectedPersonsToOpponents(params: {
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
  maxRangeMeters: number;
  cameraHfovDeg?: number;
  requirePhoneInHand?: boolean;
}): MatchedCameraPerson[] {
  const hfov = params.cameraHfovDeg ?? 64;
  const boxes = [...params.detectedPersons].slice(0, 6);
  if (boxes.length === 0) return [];

  const allCandidates = buildOpponentCandidates(params);
  // Keep opponents in forward hemisphere so someone strictly behind never matches front view
  const inViewPool = allCandidates
    .filter((c) => Math.abs(c.angleDeltaDeg) <= Math.max(78, hfov * 1.15))
    .sort((a, b) => Math.abs(a.angleDeltaDeg) - Math.abs(b.angleDeltaDeg))
    .slice(0, 8);

  const phoneBoxes = boxes.filter((b) => b.hasPhoneInHand === true);
  let eligibleBoxIndices: number[];
  if (params.requirePhoneInHand) {
    eligibleBoxIndices = boxes
      .map((b, idx) => (b.hasPhoneInHand ? idx : -1))
      .filter((idx) => idx >= 0);
  } else if (phoneBoxes.length > 0 && phoneBoxes.length >= inViewPool.length) {
    // When enough phone-holding people are visible for every opponent in view, exclude bystanders without phones
    eligibleBoxIndices = boxes
      .map((b, idx) => (b.hasPhoneInHand ? idx : -1))
      .filter((idx) => idx >= 0);
  } else {
    eligibleBoxIndices = boxes.map((_, idx) => idx);
  }

  // Optimal 1-to-1 assignment minimizing total bearing discrepancy + strong phone priority
  const matchCount = Math.min(eligibleBoxIndices.length, inViewPool.length);
  const assignedCandidateByBox = new Map<number, OpponentCandidate>();

  if (matchCount > 0) {
    let bestCost = Number.POSITIVE_INFINITY;
    let bestPairs: Array<[number, number]> = [];
    const usedCandidates = new Set<number>();

    const costForPair = (box: DetectedPersonBox, cand: OpponentCandidate) => {
      const boxOffsetDeg = (box.centerXNorm - 0.5) * hfov;
      const angularErr = Math.abs(cand.angleDeltaDeg - boxOffsetDeg);
      const phoneAdjustment = box.hasPhoneInHand ? -22 : 22;
      return angularErr + phoneAdjustment + cand.distanceMeters * 0.05;
    };

    const search = (
      posInEligible: number,
      chosen: Array<[number, number]>,
      runningCost: number
    ) => {
      if (chosen.length === matchCount) {
        if (runningCost < bestCost) {
          bestCost = runningCost;
          bestPairs = [...chosen];
        }
        return;
      }
      if (posInEligible >= eligibleBoxIndices.length) return;

      const remainingNeeded = matchCount - chosen.length;
      const remainingEligible = eligibleBoxIndices.length - posInEligible;

      // Branch 1: pair eligibleBoxIndices[posInEligible] with an unused candidate
      const boxIdx = eligibleBoxIndices[posInEligible]!;
      const box = boxes[boxIdx]!;
      for (let cIdx = 0; cIdx < inViewPool.length; cIdx++) {
        if (usedCandidates.has(cIdx)) continue;
        const cand = inViewPool[cIdx]!;
        const c = costForPair(box, cand);
        if (runningCost + c >= bestCost) continue;
        usedCandidates.add(cIdx);
        chosen.push([boxIdx, cIdx]);
        search(posInEligible + 1, chosen, runningCost + c);
        chosen.pop();
        usedCandidates.delete(cIdx);
      }

      // Branch 2: skip this box if more eligible boxes remain than slots needed
      if (remainingEligible > remainingNeeded) {
        search(posInEligible + 1, chosen, runningCost);
      }
    };

    search(0, [], 0);
    for (const [bIdx, cIdx] of bestPairs) {
      assignedCandidateByBox.set(bIdx, inViewPool[cIdx]!);
    }
  }

  // Pick single crosshair-locked box among matched boxes intersecting reticle
  const crosshairMatchedBoxIdx = boxes
    .map((box, idx) => ({
      idx,
      box,
      cand: assignedCandidateByBox.get(idx) ?? null,
    }))
    .filter((entry) => entry.cand !== null && boxIntersectsCrosshair(entry.box))
    .sort(
      (a, b) =>
        Math.hypot(a.box.centerXNorm - 0.5, a.box.chestYNorm - 0.5) -
        Math.hypot(b.box.centerXNorm - 0.5, b.box.chestYNorm - 0.5)
    )[0]?.idx;

  return boxes.map((box, idx) => {
    const cand = assignedCandidateByBox.get(idx) ?? null;
    return {
      box,
      opponent: cand?.player ?? null,
      distanceMeters: cand?.distanceMeters ?? null,
      bearingDeg: cand?.bearingDeg ?? null,
      angleDeltaDeg: cand?.angleDeltaDeg ?? null,
      hasPhoneInHand: Boolean(box.hasPhoneInHand),
      isCrosshairLocked: idx === crosshairMatchedBoxIdx,
    };
  });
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
  requirePhoneInHand?: boolean;
  maxRangeMeters: number;
  cameraHfovDeg?: number;
}): ResolvedTargetLock | null {
  const hfov = params.cameraHfovDeg ?? 64;
  const matched = matchDetectedPersonsToOpponents(params);

  const lockedEntry = matched.find((m) => m.isCrosshairLocked && m.opponent);
  if (lockedEntry && lockedEntry.opponent) {
    const boxOffsetDeg = (lockedEntry.box.centerXNorm - 0.5) * hfov;
    const angularErr = Math.abs(
      (lockedEntry.angleDeltaDeg ?? 0) - boxOffsetDeg
    );
    return {
      player: lockedEntry.opponent,
      distanceMeters: lockedEntry.distanceMeters ?? 0,
      bearingDeg: lockedEntry.bearingDeg ?? 0,
      angleDeltaDeg: lockedEntry.angleDeltaDeg ?? 0,
      visionBox: lockedEntry.box,
      lockSource: angularErr <= 45 ? 'vision-and-compass' : 'vision-proximity',
      screenXNorm: lockedEntry.box.centerXNorm,
      screenYNorm: lockedEntry.box.chestYNorm,
    };
  }

  // When Vision AI is active or strict phone-in-hand is required, NEVER turn FIRE red
  // over an empty wall or a bystander without a phone.
  if (params.visionReady || params.requirePhoneInHand) {
    return null;
  }

  // Fallback only if Vision AI failed/unavailable on device: tight ±14° compass bearing
  const candidates = buildOpponentCandidates(params);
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
