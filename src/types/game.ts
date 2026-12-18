export type GameModeId = 'SOLO' | 'DUO' | 'SQUAD' | 'CUSTOM';

export type RoomStatus =
  | 'waiting'
  | 'starting'
  | 'in_game'
  | 'completed'
  | 'expired'
  | 'closed';

export type MatchStatus = 'calibrating' | 'active' | 'completed' | 'aborted';

export interface ZoneStageConfig {
  stage: number;
  /** Seconds after previous stage starts (or match start for stage 1) before shrink begins */
  waitSeconds: number;
  /** Seconds it takes to smoothly interpolate radius from previous radius to targetRadius */
  shrinkDurationSeconds: number;
  /** Target safe-zone radius in meters, strictly constrained inside stationary play area */
  targetRadiusMeters: number;
  /** Damage per second applied virtually to players outside this stage's active radius */
  damagePerSecond: number;
}

export interface CustomModeSettings {
  maxPlayers: number;
  teamSize: number;
  startingHp: number;
  matchDurationSeconds: number;
  zoneStagesCount: number;
  zoneShrinkIntervalSeconds: number;
  weaponDamage: number;
  friendlyFire: boolean;
  playAreaSizeMeters: number;
  requireCalibration: boolean;
  zoneDamagePerSecond: number;
  arenaCenterLat?: number;
  arenaCenterLng?: number;
  arenaRadiusMeters?: number;
}

export interface GameModeDefinition {
  id: GameModeId;
  name: string;
  tagline: string;
  description: string;
  defaultMaxPlayers: number;
  minPlayersToStart: number;
  defaultTeamSize: number;
  allowsFriendlyFire: boolean;
  defaultStartingHp: number;
  defaultMatchDurationSeconds: number;
  defaultZoneShrinkIntervalSeconds: number;
  defaultPlayAreaSizeMeters: number;
  defaultWeaponDamage: number;
  accentColor: string;
  badgeText: string;
}

export interface WeaponDefinition {
  id: string;
  name: string;
  damage: number;
  magazineSize: number;
  fireIntervalMs: number;
  reloadDurationMs: number;
  maxRangeMeters: number;
  projectileSpeedMps: number;
  hitRadiusMeters: number;
  colorHex: string;
}

export interface Vector3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface ComputedZoneState {
  currentStage: number;
  totalStages: number;
  phase: 'holding' | 'shrinking' | 'final';
  currentCenter: { x: number; z: number };
  currentRadiusMeters: number;
  nextCenter: { x: number; z: number };
  nextRadiusMeters: number;
  currentCenterGeo?: { lat: number; lng: number };
  nextCenterGeo?: { lat: number; lng: number };
  secondsUntilNextTransition: number;
  warningActive: boolean;
  warningMessage: string | null;
  damagePerSecond: number;
  playAreaHalfExtentMeters: number;
}

export interface RoomSummary {
  id: string;
  roomCode: string;
  hostId: string;
  gameMode: GameModeId;
  status: RoomStatus;
  maxPlayers: number;
  settings: CustomModeSettings;
  playAreaWidth: number;
  playAreaDepth: number;
  arenaCenterLat: number | null;
  arenaCenterLng: number | null;
  arenaRadiusMeters: number;
  expiresAt: string;
  createdAt: string;
}

export interface RoomMemberInfo {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarId: string;
  avatarColor: string;
  teamNumber: number;
  isReady: boolean;
  isConnected: boolean;
  isHost: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface MatchPlayerState {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarId: string;
  avatarColor: string;
  teamNumber: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadEndsAt: string | null;
  isAlive: boolean;
  eliminations: number;
  damageDealt: number;
  placement: number | null;
  posX: number;
  posY: number;
  posZ: number;
  yaw: number;
  lat: number | null;
  lng: number | null;
  headingDeg: number;
  gpsAccuracyM: number | null;
  calibrated: boolean;
  disconnectedAt: string | null;
  eliminatedAt: string | null;
}

export interface MatchStateSnapshot {
  id: string;
  roomId: string;
  roomCode: string;
  hostId: string;
  gameMode: GameModeId;
  status: MatchStatus;
  settings: CustomModeSettings;
  zoneConfig: ZoneStageConfig[];
  zoneCenter: { x: number; z: number };
  arenaCenterLat: number | null;
  arenaCenterLng: number | null;
  arenaRadiusMeters: number;
  startedAt: string;
  endedAt: string | null;
  winnerUserId: string | null;
  winnerTeam: number | null;
  players: MatchPlayerState[];
  serverTimeMs: number;
}

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  avatarColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerStatistics {
  userId: string;
  matchesPlayed: number;
  wins: number;
  eliminations: number;
  deaths: number;
  damageDealt: number;
  totalSurvivalSeconds: number;
  soloWins: number;
  duoWins: number;
  squadWins: number;
  customWins: number;
  updatedAt: string;
}

export type ARSupportTier =
  | 'webxr-immersive-ar'
  | 'camera-sensor-ar'
  | 'tactical-fallback';

export type CalibrationMethod =
  | 'qr-marker'
  | 'webxr-hit-test'
  | 'manual-plane-anchor';

export interface DeviceCapabilities {
  hasGetUserMedia: boolean;
  hasWebGL: boolean;
  hasWebGL2: boolean;
  hasWebXR: boolean;
  supportsImmersiveAR: boolean;
  hasDeviceOrientation: boolean;
  requiresOrientationPermission: boolean;
  hasBarcodeDetector: boolean;
  isMobile: boolean;
  isSecureContext: boolean;
  recommendedTier: ARSupportTier;
  warnings: string[];
}

export interface ArenaCalibrationState {
  isCalibrated: boolean;
  method: CalibrationMethod | null;
  originOffset: Vector3Tuple;
  yawOffsetRad: number;
  playAreaSizeMeters: number;
  calibratedAtMs: number | null;
  markerDetectedId: string | null;
}

export interface RealtimePoseBroadcast {
  userId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  lat: number | null;
  lng: number | null;
  headingDeg: number;
  gpsAccuracyM: number | null;
  ts: number;
}

export interface RealtimeCombatVisualEvent {
  eventId: string;
  actorId: string;
  targetId: string | null;
  targetHp?: number;
  origin: Vector3Tuple;
  hitPoint: Vector3Tuple;
  damage: number;
  eliminated: boolean;
  weaponColor: string;
  ts: number;
}
