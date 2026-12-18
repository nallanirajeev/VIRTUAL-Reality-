import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const VERSION = 'scrypt_v1';

/**
 * Hashes a room password with a unique 16-byte random salt using Node's scrypt KDF.
 * Plaintext passwords are never persisted anywhere in the database.
 */
export async function hashRoomPassword(password: string): Promise<string> {
  const normalized = password.trim();
  if (normalized.length < 4) {
    throw new Error('Room password must be at least 4 characters long.');
  }
  const salt = randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(normalized, salt, KEY_LENGTH)) as Buffer;
  return `${VERSION}$${salt}$${derivedKey.toString('hex')}`;
}

/**
 * Verifies a user-supplied room password against a stored scrypt hash in constant time.
 */
export async function verifyRoomPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== VERSION) {
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  const derivedBuffer = (await scryptAsync(password.trim(), salt, expectedBuffer.length)) as Buffer;

  if (derivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(derivedBuffer, expectedBuffer);
}

/**
 * Generates a high-entropy human-readable room code (excludes ambiguous I/O/0/1 characters).
 */
export function generateRoomCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i]! % alphabet.length];
  }
  return code;
}
