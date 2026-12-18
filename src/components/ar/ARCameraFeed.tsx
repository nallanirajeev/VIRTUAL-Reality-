'use client';

import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { estimateArenaCalibrationFromQr } from '@/features/ar-engine/calibration';
import { parseCalibrationMarkerPayload } from '@/lib/qr/qr-service';
import type { ArenaCalibrationState } from '@/types/game';

interface ARCameraFeedProps {
  active: boolean;
  scanCalibrationQr: boolean;
  playAreaSizeMeters: number;
  onCameraStatus: (status: 'active' | 'denied' | 'unsupported', reason?: string) => void;
  onLightEstimate?: (ambientColorHex: string, intensity: number) => void;
  onQrCalibrated?: (calibration: ArenaCalibrationState) => void;
}

export function ARCameraFeed({
  active,
  scanCalibrationQr,
  playAreaSizeMeters,
  onCameraStatus,
  onLightEstimate,
  onQrCalibrated,
}: ARCameraFeedProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [hasStream, setHasStream] = useState(false);

  useEffect(() => {
    if (!active) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;

    async function openRearCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        onCameraStatus(
          'unsupported',
          'Browser lacks navigator.mediaDevices.getUserMedia support.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        setHasStream(true);
        onCameraStatus('active');

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Camera permission denied';
        setHasStream(false);
        onCameraStatus('denied', msg);
      }
    }

    openRearCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setHasStream(false);
    };
  }, [active, onCameraStatus]);

  // Lighting estimation + optional QR calibration scan loop
  useEffect(() => {
    if (!active || !hasStream) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = sampleCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) {
        return;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      // 1) Low-cost ambient lighting estimation
      if (onLightEstimate) {
        canvas.width = 32;
        canvas.height = 18;
        ctx.drawImage(video, 0, 0, 32, 18);
        const data = ctx.getImageData(0, 0, 32, 18).data;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          rSum += data[i] ?? 128;
          gSum += data[i + 1] ?? 128;
          bSum += data[i + 2] ?? 128;
        }
        const rAvg = Math.round(rSum / count);
        const gAvg = Math.round(gSum / count);
        const bAvg = Math.round(bSum / count);
        const luminance = (0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg) / 255;
        const intensity = Number((0.45 + luminance * 1.15).toFixed(2));
        const toHex = (n: number) =>
          Math.max(90, Math.min(255, n)).toString(16).padStart(2, '0');
        onLightEstimate(`#${toHex(rAvg)}${toHex(gAvg)}${toHex(bAvg)}`, intensity);
      }

      // 2) Shared-world QR calibration scan when calibration overlay is active
      if (scanCalibrationQr && onQrCalibrated) {
        const w = Math.min(540, video.videoWidth);
        const h = Math.round((video.videoHeight / video.videoWidth) * w);
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        const qr = jsQR(frame.data, w, h, { inversionAttempts: 'dontInvert' });
        if (qr?.data) {
          const parsed = parseCalibrationMarkerPayload(qr.data);
          if (parsed) {
            const calibration = estimateArenaCalibrationFromQr(
              qr.location,
              w,
              h,
              playAreaSizeMeters,
              parsed.roomCode
            );
            onQrCalibrated(calibration);
          }
        }
      }
    }, scanCalibrationQr ? 220 : 1200);

    return () => window.clearInterval(timer);
  }, [
    active,
    hasStream,
    scanCalibrationQr,
    playAreaSizeMeters,
    onLightEstimate,
    onQrCalibrated,
  ]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-slate-950">
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          active && hasStream ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <canvas ref={sampleCanvasRef} className="hidden" />
      {!(active && hasStream) ? (
        <div className="arena-grid-bg absolute inset-0" />
      ) : null}
    </div>
  );
}
