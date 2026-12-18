import { describe, expect, it } from 'vitest';
import {
  arenaToWorldCoordinates,
  createManualArenaCalibration,
  estimateArenaCalibrationFromQr,
  worldToArenaCoordinates,
} from '@/features/ar-engine/calibration';
import { validateVirtualHit } from '@/features/combat/hit-validation';
import { buildZoneStagesForSettings } from '@/features/game-modes/base-mode';
import { getGameModeManager } from '@/features/game-modes/registry';
import {
  computeZoneStateAt,
  isPositionInsideSafeZone,
} from '@/features/safe-zone/zone-engine';

describe('Shrinking Safe Zone, Hit Validation & Shared AR Coordinates', () => {
  it('follows the 3-stage 8-minute default safe zone schedule strictly inside stationary play area', () => {
    const settings = getGameModeManager('SOLO').buildSettings();
    const stages = buildZoneStagesForSettings(settings);
    expect(stages).toHaveLength(3);
    expect(stages[0]?.waitSeconds).toBe(480); // 8 minutes
    expect(stages[1]?.waitSeconds).toBe(480); // another 8 minutes

    const t0 = 1_700_000_000_000;
    const stage1 = computeZoneStateAt(
      t0 + 60_000,
      t0,
      { x: 0, z: 0 },
      stages,
      settings.playAreaSizeMeters
    );
    expect(stage1.currentStage).toBe(1);
    expect(stage1.phase).toBe('holding');
    expect(stage1.warningActive).toBe(false);

    // 20s before first 8-minute shrink -> warning active
    const preWarning = computeZoneStateAt(
      t0 + 460_000,
      t0,
      { x: 0, z: 0 },
      stages,
      settings.playAreaSizeMeters
    );
    expect(preWarning.warningActive).toBe(true);
    expect(preWarning.secondsUntilNextTransition).toBe(20);

    // Mid-shrink into Stage 2
    const shrinking = computeZoneStateAt(
      t0 + 500_000,
      t0,
      { x: 0, z: 0 },
      stages,
      settings.playAreaSizeMeters
    );
    expect(shrinking.currentStage).toBe(2);
    expect(shrinking.phase).toBe('shrinking');
    expect(shrinking.currentRadiusMeters).toBeLessThan(stage1.currentRadiusMeters);

    // Safe containment check inside 80m outdoor play area
    expect(isPositionInsideSafeZone(0, 0, shrinking)).toBe(true);
    expect(isPositionInsideSafeZone(95, 0, shrinking)).toBe(false);
  });

  it('validates virtual weapon ray-capsule hits and rejects misses/spoofed origins', () => {
    const directHit = validateVirtualHit({
      origin: { x: 0, y: 1.48, z: 0 },
      direction: { x: 0, y: -0.05, z: -1 },
      targetPosition: { x: 0.1, y: 0, z: -6 },
      maxRangeMeters: 28,
      hitRadiusMeters: 0.72,
      playAreaSizeMeters: 16,
    });
    expect(directHit.isHit).toBe(true);
    expect(directHit.distanceMeters).toBeCloseTo(6, 0);

    const wideMiss = validateVirtualHit({
      origin: { x: 0, y: 1.48, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      targetPosition: { x: 0, y: 0, z: -6 },
      maxRangeMeters: 28,
      hitRadiusMeters: 0.72,
      playAreaSizeMeters: 16,
    });
    expect(wideMiss.isHit).toBe(false);
    expect(wideMiss.reason).toBe('RAY_MISSED_HITBOX');

    const outOfRange = validateVirtualHit({
      origin: { x: 0, y: 1.48, z: 0 },
      direction: { x: 0, y: 0, z: -1 },
      targetPosition: { x: 0, y: 0, z: -40 },
      maxRangeMeters: 28,
      hitRadiusMeters: 0.72,
      playAreaSizeMeters: 16,
    });
    expect(outOfRange.isHit).toBe(false);
    expect(outOfRange.reason).toBe('OUT_OF_RANGE');

    const spoofedOrigin = validateVirtualHit({
      origin: { x: 99, y: 1.48, z: 0 },
      direction: { x: -1, y: 0, z: 0 },
      targetPosition: { x: 0, y: 0, z: 0 },
      maxRangeMeters: 28,
      hitRadiusMeters: 0.72,
      playAreaSizeMeters: 16,
    });
    expect(spoofedOrigin.isHit).toBe(false);
    expect(spoofedOrigin.reason).toBe('ORIGIN_OUT_OF_ARENA');

    // Outdoor visionDetected confirms hit despite short-range phone GPS drift
    const visionHit = validateVirtualHit({
      origin: { x: 0, y: 1.5, z: 0 },
      direction: { x: 0.25, y: 0, z: -0.96 },
      targetPosition: { x: 4.2, y: 0, z: -8.5 },
      maxRangeMeters: 120,
      hitRadiusMeters: 1.5,
      playAreaSizeMeters: 160,
      visionDetected: true,
    });
    expect(visionHit.isHit).toBe(true);
  });

  it('calibrates shared AR coordinates via QR corners and round-trips arena <-> world space', () => {
    const qrCalibration = estimateArenaCalibrationFromQr(
      {
        topLeftCorner: { x: 260, y: 180 },
        topRightCorner: { x: 380, y: 185 },
        bottomRightCorner: { x: 380, y: 305 },
        bottomLeftCorner: { x: 260, y: 300 },
      },
      640,
      480,
      16,
      'ROOM01'
    );
    expect(qrCalibration.isCalibrated).toBe(true);
    expect(qrCalibration.method).toBe('qr-marker');

    const manual = createManualArenaCalibration('manual-plane-anchor', 16, 0.45);
    const arenaPt = { x: 2.5, y: 0, z: -3.2 };
    const worldPt = arenaToWorldCoordinates(arenaPt, manual);
    const roundTripped = worldToArenaCoordinates(worldPt, manual);

    expect(roundTripped.x).toBeCloseTo(arenaPt.x, 2);
    expect(roundTripped.z).toBeCloseTo(arenaPt.z, 2);
  });
});
