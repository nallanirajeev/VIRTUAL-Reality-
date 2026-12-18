import QRCode from 'qrcode';

/**
 * Builds the canonical invitation link encoded inside a room's join QR code.
 */
export function buildRoomInviteUrl(
  baseUrl: string,
  signedToken: string,
  roomCode: string
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const url = new URL('/join-room', cleanBase);
  url.searchParams.set('token', signedToken);
  url.searchParams.set('code', roomCode);
  return url.toString();
}

/**
 * Builds the shared-world AR calibration marker payload printed/displayed for co-located alignment.
 */
export function buildCalibrationMarkerPayload(
  roomCode: string,
  playAreaSizeMeters: number
): string {
  return `AETHER_ANCHOR_V1:${roomCode}:${playAreaSizeMeters}`;
}

export function parseCalibrationMarkerPayload(
  rawText: string
): { roomCode: string; playAreaSizeMeters: number } | null {
  if (!rawText.startsWith('AETHER_ANCHOR_V1:')) {
    return null;
  }
  const parts = rawText.split(':');
  if (parts.length !== 3) {
    return null;
  }
  const roomCode = parts[1];
  const size = Number(parts[2]);
  if (!roomCode || !Number.isFinite(size) || size < 4 || size > 50) {
    return null;
  }
  return { roomCode, playAreaSizeMeters: size };
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 320,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#f8fafc',
    },
    errorCorrectionLevel: 'M',
  });
}
