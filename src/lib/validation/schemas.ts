import { z } from 'zod';
import {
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
    .min(8)
    .max(32)
    .default(DEFAULT_PLAY_AREA_METERS),
  requireCalibration: z.boolean().default(true),
  zoneDamagePerSecond: z.number().int().min(1).max(30).default(6),
});

export const CreateRoomRequestSchema = z.object({
  gameMode: GameModeSchema,
  password: z.string().trim().min(4).max(64),
  requiresPasswordOnQr: z.boolean().optional().default(true),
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
  x: z.number().finite().min(-100).max(100),
  y: z.number().finite().min(-20).max(20),
  z: z.number().finite().min(-100).max(100),
});

export const FireShotRequestSchema = z.object({
  seq: z.number().int().positive(),
  targetId: z.string().uuid().nullable(),
  origin: Vector3Schema,
  direction: Vector3Schema,
  clientHitPoint: Vector3Schema.nullable(),
  weaponId: z.string().trim().min(1).max(40),
});

export const PoseSyncRequestSchema = z.object({
  x: z.number().finite().min(-60).max(60),
  y: z.number().finite().min(-10).max(10),
  z: z.number().finite().min(-60).max(60),
  yaw: z.number().finite().min(-Math.PI * 4).max(Math.PI * 4),
  calibrated: z.boolean().optional(),
});
