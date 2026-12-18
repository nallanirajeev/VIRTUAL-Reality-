import { describe, expect, it } from 'vitest';
import {
  calculateBearingDegrees,
  geoToLocalMeters,
  haversineDistanceMeters,
  localMetersToGeo,
  matchDetectedPersonsToOpponents,
  normalizeAngleDelta,
  resolveRealWorldTargetLock,
  type DetectedPersonBox,
} from '@/features/ar-engine/geo';
import { buildZoneStagesForSettings } from '@/features/game-modes/base-mode';
import { getGameModeManager } from '@/features/game-modes/registry';
import { computeZoneStateAt } from '@/features/safe-zone/zone-engine';
import type { MatchPlayerState } from '@/types/game';

function makePlayer(overrides: Partial<MatchPlayerState>): MatchPlayerState {
  return {
    id: 'mp-1',
    matchId: 'm-1',
    userId: 'u-1',
    username: 'player1',
    displayName: 'Player 1',
    avatarId: 'cyber-vanguard',
    avatarColor: '#22d3ee',
    teamNumber: 1,
    hp: 100,
    maxHp: 100,
    ammo: 12,
    maxAmmo: 12,
    isReloading: false,
    reloadEndsAt: null,
    isAlive: true,
    eliminations: 0,
    damageDealt: 0,
    placement: null,
    posX: 0,
    posY: 0,
    posZ: 0,
    yaw: 0,
    lat: 37.7749,
    lng: -122.4194,
    headingDeg: 0,
    gpsAccuracyM: 5,
    calibrated: true,
    disconnectedAt: null,
    eliminatedAt: null,
    ...overrides,
  };
}

describe('Real-World GPS Geometry, Finite Map Zones & Camera Person Target Lock', () => {
  it('round-trips GPS lat/lng <-> local tangent meters and computes accurate North/East bearings', () => {
    const originLat = 37.7749;
    const originLng = -122.4194;

    // 25m East, 15m North (-Z)
    const geo = localMetersToGeo(25, -15, originLat, originLng);
    const local = geoToLocalMeters(geo.lat, geo.lng, originLat, originLng);

    expect(local.x).toBeCloseTo(25, 1);
    expect(local.z).toBeCloseTo(-15, 1);

    const dist = haversineDistanceMeters(originLat, originLng, geo.lat, geo.lng);
    expect(dist).toBeCloseTo(Math.hypot(25, 15), 0);

    const northBearing = calculateBearingDegrees(37.7749, -122.4194, 37.7755, -122.4194);
    expect(northBearing).toBeCloseTo(0, 0);

    const eastBearing = calculateBearingDegrees(37.7749, -122.4194, 37.7749, -122.4184);
    expect(eastBearing).toBeCloseTo(90, 0);

    expect(normalizeAngleDelta(10, 350)).toBeCloseTo(20, 5);
  });

  it('keeps real-map shrinking zones strictly bounded and terminates cleanly without looping', () => {
    const settings = getGameModeManager('SOLO').buildSettings({
      arenaCenterLat: 37.7749,
      arenaCenterLng: -122.4194,
      arenaRadiusMeters: 100,
      playAreaSizeMeters: 200,
      zoneShrinkIntervalSeconds: 60,
    });
    const stages = buildZoneStagesForSettings(settings);
    expect(stages).toHaveLength(3);
    expect(stages[2]!.targetRadiusMeters).toBeGreaterThanOrEqual(8);

    const t0 = 1_700_000_000_000;
    const farFuture = computeZoneStateAt(
      t0 + 9_999_000,
      t0,
      { x: 0, z: 0 },
      stages,
      settings.playAreaSizeMeters,
      { lat: 37.7749, lng: -122.4194 }
    );
    expect(farFuture.phase).toBe('final');
    expect(farFuture.currentStage).toBe(3);
    expect(farFuture.currentCenterGeo?.lat).toBeCloseTo(37.7749, 4);
  });

  it('locks onto a real detected person in camera view and ignores teammates in DUO mode', () => {
    const myLat = 37.7749;
    const myLng = -122.4194;
    const allyGeo = localMetersToGeo(0, -10, myLat, myLng); // 10m North
    const enemyGeo = localMetersToGeo(12, -12, myLat, myLng); // ~17m Northeast (bearing ~45°)

    const me = makePlayer({ userId: 'u-me', teamNumber: 1, lat: myLat, lng: myLng });
    const ally = makePlayer({
      userId: 'u-ally',
      displayName: 'Ally',
      teamNumber: 1,
      lat: allyGeo.lat,
      lng: allyGeo.lng,
    });
    const enemy = makePlayer({
      userId: 'u-enemy',
      displayName: 'Rival',
      teamNumber: 2,
      lat: enemyGeo.lat,
      lng: enemyGeo.lng,
    });

    const personBox: DetectedPersonBox = {
      id: 'person-0',
      xNorm: 0.42,
      yNorm: 0.22,
      widthNorm: 0.16,
      heightNorm: 0.56,
      centerXNorm: 0.5,
      chestYNorm: 0.42,
      headYNorm: 0.19,
      score: 0.88,
    };

    // Aiming North (0°) straight at ally -> ally protected by friendly fire, enemy is at 45°
    // Aiming Northeast (44°) straight at detected person -> locks onto enemy via vision-and-compass!
    const lock = resolveRealWorldTargetLock({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: true,
      friendlyFire: false,
      myLat,
      myLng,
      myLocalPos: { x: 0, z: 0 },
      myHeadingDeg: 44,
      players: [me, ally, enemy],
      detectedPersons: [personBox],
      maxRangeMeters: 120,
    });

    expect(lock).not.toBeNull();
    expect(lock?.player.userId).toBe('u-enemy');
    expect(lock?.lockSource).toBe('vision-and-compass');
    expect(lock?.visionBox?.id).toBe('person-0');

    // When Vision AI is active and sees NO person in frame, lock MUST be null (no false red button!)
    const emptyFrameLock = resolveRealWorldTargetLock({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: true,
      friendlyFire: false,
      myLat,
      myLng,
      myLocalPos: { x: 0, z: 0 },
      myHeadingDeg: 44,
      players: [me, ally, enemy],
      detectedPersons: [],
      visionReady: true,
      maxRangeMeters: 120,
    });
    expect(emptyFrameLock).toBeNull();
  });

  it('maps side-by-side friends 1-to-1 by bearing and restricts shooting to smartphone holders', () => {
    const myLat = 37.7749;
    const myLng = -122.4194;
    // Left opponent ~15m Northwest (-15° when facing North 0°), Right opponent ~15m Northeast (+15°)
    const leftGeo = localMetersToGeo(-4, -15, myLat, myLng);
    const rightGeo = localMetersToGeo(4, -15, myLat, myLng);

    const me = makePlayer({ userId: 'u-me', teamNumber: 1, lat: myLat, lng: myLng });
    const leftEnemy = makePlayer({
      userId: 'u-left',
      displayName: 'Arjun',
      teamNumber: 2,
      lat: leftGeo.lat,
      lng: leftGeo.lng,
    });
    const rightEnemy = makePlayer({
      userId: 'u-right',
      displayName: 'Kabir',
      teamNumber: 3,
      lat: rightGeo.lat,
      lng: rightGeo.lng,
    });

    const leftBox: DetectedPersonBox = {
      id: 'person-0',
      xNorm: 0.16,
      yNorm: 0.25,
      widthNorm: 0.16,
      heightNorm: 0.5,
      centerXNorm: 0.24,
      chestYNorm: 0.43,
      headYNorm: 0.22,
      score: 0.9,
      hasPhoneInHand: true,
    };
    const rightBox: DetectedPersonBox = {
      id: 'person-1',
      xNorm: 0.66,
      yNorm: 0.25,
      widthNorm: 0.16,
      heightNorm: 0.5,
      centerXNorm: 0.74,
      chestYNorm: 0.43,
      headYNorm: 0.22,
      score: 0.9,
      hasPhoneInHand: true,
    };

    const paired = matchDetectedPersonsToOpponents({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: false,
      friendlyFire: false,
      myLat,
      myLng,
      myLocalPos: { x: 0, z: 0 },
      myHeadingDeg: 0,
      players: [me, leftEnemy, rightEnemy],
      detectedPersons: [leftBox, rightBox],
      maxRangeMeters: 120,
    });

    expect(paired).toHaveLength(2);
    expect(paired[0]?.opponent?.displayName).toBe('Arjun');
    expect(paired[1]?.opponent?.displayName).toBe('Kabir');

    // Now simulate side-by-side: center person is an empty-handed bystander (hasPhoneInHand=false),
    // while Arjun stands right next to them holding a phone (hasPhoneInHand=true).
    const bystanderCenter: DetectedPersonBox = {
      id: 'person-bystander',
      xNorm: 0.42,
      yNorm: 0.22,
      widthNorm: 0.16,
      heightNorm: 0.55,
      centerXNorm: 0.5,
      chestYNorm: 0.42,
      headYNorm: 0.19,
      score: 0.92,
      hasPhoneInHand: false,
    };
    const friendSidePhone: DetectedPersonBox = {
      id: 'person-friend',
      xNorm: 0.2,
      yNorm: 0.24,
      widthNorm: 0.15,
      heightNorm: 0.52,
      centerXNorm: 0.275,
      chestYNorm: 0.43,
      headYNorm: 0.21,
      score: 0.89,
      hasPhoneInHand: true,
    };

    // Aiming straight at the empty-handed bystander must NOT lock onto Arjun!
    const lockOnBystander = resolveRealWorldTargetLock({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: false,
      friendlyFire: false,
      myLat,
      myLng,
      myLocalPos: { x: 0, z: 0 },
      myHeadingDeg: 0,
      players: [me, leftEnemy],
      detectedPersons: [friendSidePhone, bystanderCenter],
      visionReady: true,
      maxRangeMeters: 120,
    });
    expect(lockOnBystander).toBeNull();

    // Strict Phone-Only mode blocks empty-handed target even when lone person is centered
    const strictBlocked = resolveRealWorldTargetLock({
      myUserId: me.userId,
      myTeamNumber: me.teamNumber,
      isTeamMode: false,
      friendlyFire: false,
      myLat,
      myLng,
      myLocalPos: { x: 0, z: 0 },
      myHeadingDeg: 0,
      players: [me, leftEnemy],
      detectedPersons: [bystanderCenter],
      visionReady: true,
      requirePhoneInHand: true,
      maxRangeMeters: 120,
    });
    expect(strictBlocked).toBeNull();
  });
});
