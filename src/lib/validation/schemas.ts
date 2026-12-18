import { z } from 'zod';
import {
  DEFAULT_ARENA_RADIUS_METERS,
  DEFAULT_MATCH_DURATION_SECONDS,
  DEFAULT_PLAY_AREA_METERS,
  DEFAULT_SHRINK_INTERVAL_SECONDS,
  DEFAULT_STARTING_HP,
  DEFAULT_WEAPON,
} from '@/constants/game';

export const GameModeSchema = z.enum(['SOLO', 'DUO', 'SQUAD', 'CUSTOM']);

export const CustomSettingsSchema = z.object({
  maxPlayers: z.number().int().min(2).max(32).default(12),
  teamSize: z.number().int().min(1).max(8).default(1),
  startingHp: z.number().int().min(25).max(500).default(DEFAULT_STARTING_HP),
  matchDurationSeconds: z
    .number()
    .int()
    .min(120)
    .max(3600)
    .default(DEFAULT_MATCH_DURATION_SECONDS),
  zoneStagesCount: z.number().int().min(2).max(6).default(3),
  zoneShrinkIntervalSeconds: z
    .number()
    .int()
    .min(30)
    .max(900)
    .default(DEFAULT_SHRINK_INTERVAL_SECONDS),
  weaponDamage: z.number().int().min(5).max(100).default(DEFAULT_WEAPON.damage),
  friendlyFire: z.boolean().default(false),
  playAreaSizeMeters: z
    .number()
    .min(30)
    .max(1000)
    .default(DEFAULT_PLAY_AREA_METERS),
  requireCalibration: z.boolean().default(false),
  zoneDamagePerSecond: z.number().int().min(1).max(30).default(6),
  arenaCenterLat: z.number().finite().min(-90).max(90).optional(),
  arenaCenterLng: z.number().finite().min(-180).max(180).optional(),
  arenaRadiusMeters: z.number().finite().min(15).max(500).default(DEFAULT_ARENA_RADIUS_METERS),
});

export const CreateRoomRequestSchema = z.object({
  gameMode: GameModeSchema,
  password: z.string().trim().min(4).max(64),
  requiresPasswordOnQr: z.boolean().optional().default(true),
  arenaCenterLat: z.number().finite().min(-90).max(90).optional(),
  arenaCenterLng: z.number().finite().min(-180).max(180).optional(),
  arenaRadiusMeters: z.number().finite().min(15).max(500).optional(),
  zoneShrinkIntervalSeconds: z.number().int().min(30).max(900).optional(),
  customSettings: CustomSettingsSchema.partial().optional(),
});

export const JoinRoomRequestSchema = z
  .object({
    roomCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6,10}$/)
      .optional(),
    invitationToken: z.string().trim().min(10).max(512).optional(),
    password: z.string().trim().max(64).optional(),
  })
  .refine((val) => Boolean(val.roomCode || val.invitationToken), {
    message: 'Either a room code or an invitation token is required.',
  });

export const ValidateInvitationSchema = z.object({
  token: z.string().trim().min(10).max(512),
});

export const ReadyToggleSchema = z.object({
  roomId: z.string().uuid(),
  isReady: z.boolean(),
});

export const UpdateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores.'),
  displayName: z.string().trim().min(1).max(40),
  avatarId: z.string().trim().min(2).max(40),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const Vector3Schema = z.object({
  x: z.number().finite().min(-1200).max(1200),
  y: z.number().finite().min(-50).max(50),
  z: z.number().finite().min(-1200).max(1200),
});

export const FireShotRequestSchema = z.object({
  seq: z.number().int().positive(),
  targetId: z.string().uuid().nullable(),
  origin: Vector3Schema,
  direction: Vector3Schema,
  clientHitPoint: Vector3Schema.nullable(),
  weaponId: z.string().trim().min(1).max(40),
  visionDetected: z.boolean().optional(),
});

export const PoseSyncRequestSchema = z.object({
  x: z.number().finite().min(-1200).max(1200),
  y: z.number().finite().min(-50).max(50),
  z: z.number().finite().min(-1200).max(1200),
  yaw: z.number().finite().min(-Math.PI * 4).max(Math.PI * 4),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  headingDeg: z.number().finite().min(0).max(360).optional(),
  gpsAccuracyM: z.number().finite().min(0).max(1000).optional(),
  calibrated: z.boolean().optional(),
});
