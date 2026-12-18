import { describe, expect, it } from 'vitest';
import {
  buildCalibrationMarkerPayload,
  buildRoomInviteUrl,
  generateQrDataUrl,
  parseCalibrationMarkerPayload,
} from '@/lib/qr/qr-service';
import {
  createSignedInvitationToken,
  verifySignedInvitationToken,
} from '@/lib/security/invitation-token';
import {
  generateRoomCode,
  hashRoomPassword,
  verifyRoomPassword,
} from '@/lib/security/password';

describe('Room Password & QR Invitation Security', () => {
  it('hashes passwords with scrypt and verifies without plaintext storage', async () => {
    const hash = await hashRoomPassword('SecretSquad!99');
    expect(hash.startsWith('scrypt_v1$')).toBe(true);
    expect(hash).not.toContain('SecretSquad!99');

    expect(await verifyRoomPassword('SecretSquad!99', hash)).toBe(true);
    expect(await verifyRoomPassword('WrongPassword', hash)).toBe(false);
    expect(await verifyRoomPassword('SecretSquad!99', 'corrupted')).toBe(false);
  });

  it('rejects short room passwords and generates valid 6-char room codes', async () => {
    await expect(hashRoomPassword('123')).rejects.toThrow();
    const code = generateRoomCode(6);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('signs and verifies QR invitation tokens and rejects tampering', () => {
    const secret = '0123456789abcdef0123456789abcdef';
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const token = createSignedInvitationToken(roomId, secret);

    const verified = verifySignedInvitationToken(token.signedToken, secret);
    expect(verified).not.toBeNull();
    expect(verified?.roomId).toBe(roomId);
    expect(verified?.tokenHash).toBe(token.tokenHash);

    // Tamper roomId or signature
    const tampered = `999e8400-e29b-41d4-a716-446655440000.${token.rawSecret}.${token.signedToken.split('.')[2]}`;
    expect(verifySignedInvitationToken(tampered, secret)).toBeNull();
    expect(
      verifySignedInvitationToken(token.signedToken, 'different-secret-0123456789abcdef')
    ).toBeNull();
  });

  it('builds and parses invitation URLs and calibration markers + QR data URLs', async () => {
    const url = buildRoomInviteUrl('https://aether.vercel.app', 'tok.abc.sig', 'AB12CD');
    expect(url).toBe('https://aether.vercel.app/join-room?token=tok.abc.sig&code=AB12CD');

    const payload = buildCalibrationMarkerPayload('AB12CD', 16);
    expect(parseCalibrationMarkerPayload(payload)).toEqual({
      roomCode: 'AB12CD',
      playAreaSizeMeters: 16,
    });
    expect(parseCalibrationMarkerPayload('INVALID')).toBeNull();

    const qrDataUrl = await generateQrDataUrl(url);
    expect(qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});
