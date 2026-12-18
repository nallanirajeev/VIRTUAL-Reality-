import type { WeaponDefinition } from '@/types/game';

export const DEFAULT_PLAY_AREA_METERS = 160;
export const DEFAULT_ARENA_RADIUS_METERS = 80;
export const DEFAULT_STARTING_HP = 100;
export const DEFAULT_SHRINK_INTERVAL_SECONDS = 8 * 60; // 8 minutes per prompt spec
export const FAST_OUTDOOR_SHRINK_INTERVAL_SECONDS = 90; // Quick outdoor preset
export const BLITZ_OUTDOOR_SHRINK_INTERVAL_SECONDS = 30; // Ultra-fast 30s skirmish preset
export const DEFAULT_SHRINK_DURATION_SECONDS = 45;
export const DEFAULT_MATCH_DURATION_SECONDS = 24 * 60; // 24 minutes for 3-stage default
export const ROOM_TTL_HOURS = 6;
export const INVITATION_TTL_HOURS = 4;

export const DEFAULT_WEAPON: WeaponDefinition = {
  id: 'pulse-carbine',
  name: 'Aether Pulse Carbine',
  damage: 25,
  magazineSize: 12,
  fireIntervalMs: 280,
  reloadDurationMs: 1800,
  maxRangeMeters: 120,
  projectileSpeedMps: 65,
  hitRadiusMeters: 1.5,
  colorHex: '#22d3ee',
};

export const AVATAR_PRESETS = [
  { id: 'cyber-vanguard', label: 'Cyber Vanguard', defaultColor: '#22d3ee' },
  { id: 'solar-striker', label: 'Solar Striker', defaultColor: '#f59e0b' },
  { id: 'nebula-phantom', label: 'Nebula Phantom', defaultColor: '#a855f7' },
  { id: 'emerald-warden', label: 'Emerald Warden', defaultColor: '#10b981' },
  { id: 'crimson-apex', label: 'Crimson Apex', defaultColor: '#f43f5e' },
  { id: 'cobalt-ranger', label: 'Cobalt Ranger', defaultColor: '#3b82f6' },
] as const;

export const TEAM_COLORS: Record<number, string> = {
  1: '#22d3ee',
  2: '#f43f5e',
  3: '#10b981',
  4: '#f59e0b',
  5: '#a855f7',
  6: '#3b82f6',
  7: '#ec4899',
  8: '#84cc16',
};

export const SAFETY_RULES_CHECKLIST = [
  'Stay inside your stationary play area while scanning and playing.',
  'Stop moving before interacting with menus, room invites, or calibration.',
  'Never play while driving, cycling, walking near traffic, or crossing roads.',
  'All weapons, projectiles, hits, and safe-zone damage are 100% virtual.',
  'Do not pursue virtual targets across unsafe obstacles or private property.',
] as const;
