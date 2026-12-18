import type { ArenaCalibrationState, CalibrationMethod, Vector3Tuple } from '@/types/game';

export interface QrMarkerCorners {
  topLeftCorner: { x: number; y: number };
  topRightCorner: { x: number; y: number };
  bottomRightCorner: { x: number; y: number };
  bottomLeftCorner: { x: number; y: number };
}

/**
 * Estimates the 3D Arena Origin relative to the phone camera from a detected
 * physical QR calibration marker (default physical marker size: 0.18 meters).
 * Returns an origin offset & yaw so every player using the same marker shares
 * the same arena coordinate system.
 */
export function estimateArenaCalibrationFromQr(
  corners: QrMarkerCorners,
  frameWidthPx: number,
  frameHeightPx: number,
  playAreaSizeMeters: number,
  markerId: string,
  physicalMarkerMeters = 0.18
): ArenaCalibrationState {
  const topWidth = Math.hypot(
    corners.topRightCorner.x - corners.topLeftCorner.x,
    corners.topRightCorner.y - corners.topLeftCorner.y
  );
  const bottomWidth = Math.hypot(
    corners.bottomRightCorner.x - corners.bottomLeftCorner.x,
    corners.bottomRightCorner.y - corners.bottomLeftCorner.y
  );
  const avgPixelWidth = Math.max(24, (topWidth + bottomWidth) / 2);

  // Approximate mobile rear camera horizontal focal length (~0.92 * frameWidth for ~60deg HFOV)
  const focalLengthPx = frameWidthPx * 0.92;
  const estimatedDistanceZ = Math.max(
    0.5,
    Math.min(6.0, (physicalMarkerMeters * focalLengthPx) / avgPixelWidth)
  );

  const centerX =
    (corners.topLeftCorner.x +
      corners.topRightCorner.x +
      corners.bottomRightCorner.x +
      corners.bottomLeftCorner.x) /
    4;
  const centerY =
    (corners.topLeftCorner.y +
      corners.topRightCorner.y +
      corners.bottomRightCorner.y +
      corners.bottomLeftCorner.y) /
    4;

  const lateralX = ((centerX - frameWidthPx / 2) / focalLengthPx) * estimatedDistanceZ;
  const verticalY = -((centerY - frameHeightPx / 2) / focalLengthPx) * estimatedDistanceZ;

  // Yaw alignment derived from top-edge tilt in image plane
  const yawOffsetRad = Math.atan2(
    corners.topRightCorner.y - corners.topLeftCorner.y,
    corners.topRightCorner.x - corners.topLeftCorner.x
  );

  return {
    isCalibrated: true,
    method: 'qr-marker',
    originOffset: {
      x: Number(lateralX.toFixed(3)),
      y: Number((verticalY - 1.1).toFixed(3)),
      z: Number((-estimatedDistanceZ).toFixed(3)),
    },
    yawOffsetRad: Number(yawOffsetRad.toFixed(4)),
    playAreaSizeMeters,
    calibratedAtMs: Date.now(),
    markerDetectedId: markerId,
  };
}

/**
 * Fallback / Remote-play calibration anchor: places the shared stationary arena
 * directly in front of the player on their local floor plane, keeping all coordinates
 * normalized to Arena-local meters so remote friends interact on the exact same virtual grid.
 */
export function createManualArenaCalibration(
  method: Exclude<CalibrationMethod, 'qr-marker'>,
  playAreaSizeMeters: number,
  playerInitialYawRad = 0,
  hitOffset?: Vector3Tuple
): ArenaCalibrationState {
  return {
    isCalibrated: true,
    method,
    originOffset: hitOffset ?? { x: 0, y: -1.35, z: -4.5 },
    yawOffsetRad: Number(playerInitialYawRad.toFixed(4)),
    playAreaSizeMeters,
    calibratedAtMs: Date.now(),
    markerDetectedId: null,
  };
}

/**
 * Converts a player's device-space offset relative to calibrated Arena Origin
 * into canonical Arena-local coordinates clamped within the stationary play area.
 */
export function worldToArenaCoordinates(
  worldPos: Vector3Tuple,
  calibration: ArenaCalibrationState
): Vector3Tuple {
  const dx = worldPos.x - calibration.originOffset.x;
  const dy = worldPos.y - calibration.originOffset.y;
  const dz = worldPos.z - calibration.originOffset.z;

  const cosY = Math.cos(-calibration.yawOffsetRad);
  const sinY = Math.sin(-calibration.yawOffsetRad);

  const arenaX = dx * cosY - dz * sinY;
  const arenaZ = dx * sinY + dz * cosY;

  const half = calibration.playAreaSizeMeters / 2;
  return {
    x: Number(Math.max(-half, Math.min(half, arenaX)).toFixed(3)),
    y: Number(Math.max(-2, Math.min(4, dy)).toFixed(3)),
    z: Number(Math.max(-half, Math.min(half, arenaZ)).toFixed(3)),
  };
}

/**
 * Converts canonical Arena-local coordinates back into the local Three.js scene
 * relative to this phone's calibrated ArenaRoot transform.
 */
export function arenaToWorldCoordinates(
  arenaPos: Vector3Tuple,
  calibration: ArenaCalibrationState
): Vector3Tuple {
  const cosY = Math.cos(calibration.yawOffsetRad);
  const sinY = Math.sin(calibration.yawOffsetRad);

  const wx = arenaPos.x * cosY - arenaPos.z * sinY + calibration.originOffset.x;
  const wy = arenaPos.y + calibration.originOffset.y;
  const wz = arenaPos.x * sinY + arenaPos.z * cosY + calibration.originOffset.z;

  return { x: wx, y: wy, z: wz };
}
