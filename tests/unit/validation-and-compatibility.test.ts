import { describe, expect, it, vi } from 'vitest';
import { detectDeviceCapabilities } from '@/features/ar-engine/compatibility';
import {
  CreateRoomRequestSchema,
  FireShotRequestSchema,
  JoinRoomRequestSchema,
  UpdateProfileSchema,
} from '@/lib/validation/schemas';

describe('Validation Schemas & AR Compatibility Detection', () => {
  it('validates room creation, join, profile, and combat schemas', () => {
    expect(
      CreateRoomRequestSchema.safeParse({
        gameMode: 'CUSTOM',
        password: 'squad-password',
        customSettings: { maxPlayers: 8, teamSize: 2, startingHp: 150 },
      }).success
    ).toBe(true);

    expect(
      CreateRoomRequestSchema.safeParse({
        gameMode: 'SOLO',
        password: '12',
      }).success
    ).toBe(false);

    expect(JoinRoomRequestSchema.safeParse({}).success).toBe(false);
    expect(
      JoinRoomRequestSchema.safeParse({ roomCode: 'ab12cd', password: 'pass' }).success
    ).toBe(true);

    expect(
      UpdateProfileSchema.safeParse({
        username: 'invalid user!',
        displayName: 'Test',
        avatarId: 'cyber-vanguard',
        avatarColor: '#22d3ee',
      }).success
    ).toBe(false);

    expect(
      FireShotRequestSchema.safeParse({
        seq: 1,
        targetId: null,
        origin: { x: 0, y: 1.5, z: 0 },
        direction: { x: 0, y: 0, z: -1 },
        clientHitPoint: null,
        weaponId: 'pulse-carbine',
      }).success
    ).toBe(true);
  });

  it('gracefully falls back when WebXR / camera APIs are unsupported and detects WebXR when available', async () => {
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);

    const fallbackCaps = await detectDeviceCapabilities();
    expect(fallbackCaps.recommendedTier).toBe('tactical-fallback');
    expect(fallbackCaps.supportsImmersiveAR).toBe(false);
    expect(fallbackCaps.warnings.length).toBeGreaterThan(0);

    // Simulate mobile browser supporting getUserMedia + WebGL2 + WebXR immersive-ar
    getContextSpy.mockReturnValue({} as RenderingContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    });
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: { isSessionSupported: vi.fn().mockResolvedValue(true) },
    });

    const xrCaps = await detectDeviceCapabilities();
    expect(xrCaps.recommendedTier).toBe('webxr-immersive-ar');
    expect(xrCaps.supportsImmersiveAR).toBe(true);
    expect(xrCaps.hasWebGL2).toBe(true);

    getContextSpy.mockRestore();
  });
});
