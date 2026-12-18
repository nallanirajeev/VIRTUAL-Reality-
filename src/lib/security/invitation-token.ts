import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface GeneratedInvitationToken {
  rawSecret: string;
  tokenHash: string;
  signedToken: string;
}

export interface ParsedInvitationToken {
  roomId: string;
  rawSecret: string;
  tokenHash: string;
}

export function hashInvitationSecret(rawSecret: string): string {
  return createHash('sha256').update(rawSecret).digest('hex');
}

function signPayload(payload: string, signingSecret: string): string {
  return createHmac('sha256', signingSecret).update(payload).digest('base64url');
}

/**
 * Creates an HMAC-signed invitation token containing roomId + CSPRNG secret.
 * Only the SHA-256 hash of the raw secret is stored in PostgreSQL so DB exposure
 * cannot be used to forge invitation tokens.
 */
export function createSignedInvitationToken(
  roomId: string,
  signingSecret: string
): GeneratedInvitationToken {
  if (!signingSecret || signingSecret.length < 32) {
    throw new Error('Invitation signing secret must be at least 32 characters.');
  }
  const rawSecret = randomBytes(24).toString('base64url');
  const payload = `${roomId}.${rawSecret}`;
  const signature = signPayload(payload, signingSecret);

  return {
    rawSecret,
    tokenHash: hashInvitationSecret(rawSecret),
    signedToken: `${payload}.${signature}`,
  };
}

/**
 * Verifies HMAC integrity of a scanned QR / shared invitation token in constant time.
 */
export function verifySignedInvitationToken(
  signedToken: string,
  signingSecret: string
): ParsedInvitationToken | null {
  if (!signingSecret || signingSecret.length < 32) {
    return null;
  }

  const parts = signedToken.trim().split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [roomId, rawSecret, providedSig] = parts;
  if (!roomId || !rawSecret || !providedSig) {
    return null;
  }

  const expectedSig = signPayload(`${roomId}.${rawSecret}`, signingSecret);
  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return {
    roomId,
    rawSecret,
    tokenHash: hashInvitationSecret(rawSecret),
  };
}
