'use client';

import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { estimateArenaCalibrationFromQr } from '@/features/ar-engine/calibration';
import type { DetectedPersonBox } from '@/features/ar-engine/geo';
import { PersonVisionDetector } from '@/features/ar-engine/person-detector';
import { parseCalibrationMarkerPayload } from '@/lib/qr/qr-service';
import type { ArenaCalibrationState } from '@/types/game';

interface ARCameraFeedProps {
  active: boolean;
  retryKey?: number;
  detectPersons: boolean;
  scanCalibrationQr: boolean;
  playAreaSizeMeters: number;
  onCameraStatus: (status: 'active' | 'denied' | 'unsupported', reason?: string) => void;
  onLightEstimate?: (ambientColorHex: string, intensity: number) => void;
  onPersonsDetected?: (boxes: DetectedPersonBox[]) => void;
  onVisionStatus?: (status: 'loading' | 'ready' | 'unavailable') => void;
  onQrCalibrated?: (calibration: ArenaCalibrationState) => void;
}

async function acquireCameraStream(): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    {
      video: { facingMode: 'environment' },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastErr: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw err;
      }
    }
  }
  throw lastErr ?? new Error('Unable to access any camera device.');
}

export function ARCameraFeed({
  active,
  retryKey = 0,
  detectPersons,
  scanCalibrationQr,
  playAreaSizeMeters,
  onCameraStatus,
  onLightEstimate,
  onPersonsDetected,
  onVisionStatus,
  onQrCalibrated,
}: ARCameraFeedProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const visionRef = useRef<PersonVisionDetector | null>(null);
  const [hasStream, setHasStream] = useState(false);

  // Store callbacks in refs so parent re-renders NEVER tear down the live camera stream
  const onCameraStatusRef = useRef(onCameraStatus);
  const onLightEstimateRef = useRef(onLightEstimate);
  const onPersonsDetectedRef = useRef(onPersonsDetected);
  const onVisionStatusRef = useRef(onVisionStatus);
  const onQrCalibratedRef = useRef(onQrCalibrated);

  useEffect(() => {
    onCameraStatusRef.current = onCameraStatus;
    onLightEstimateRef.current = onLightEstimate;
    onPersonsDetectedRef.current = onPersonsDetected;
    onVisionStatusRef.current = onVisionStatus;
    onQrCalibratedRef.current = onQrCalibrated;
  });

  useEffect(() => {
    if (!active) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setTimeout(() => setHasStream(false), 0);
      return;
    }

    let cancelled = false;

    async function openRearCamera() {
      if (
        typeof window !== 'undefined' &&
        !window.isSecureContext &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        onCameraStatusRef.current(
          'unsupported',
          'Browser blocked camera on non-HTTPS address. Open your Vercel https:// link instead of http://IP.'
        );
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        onCameraStatusRef.current(
          'unsupported',
          'Camera API unavailable in this browser.'
        );
        return;
      }

      try {
        const stream = await acquireCameraStream();

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.muted = true;
          video.playsInline = true;
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        setHasStream(true);
        onCameraStatusRef.current('active');
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Camera blocked or busy: ${err.message}`
            : 'Camera permission denied';
        setHasStream(false);
        onCameraStatusRef.current('denied', msg);
      }
    }

    void openRearCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setTimeout(() => setHasStream(false), 0);
    };
  }, [active, retryKey]);

  // On-device real-person vision detection loop (~15 FPS)
  useEffect(() => {
    if (!active || !hasStream || !detectPersons) return;

    let cancelled = false;
    let rafId: number | null = null;
    let lastInferMs = 0;

    async function startVision() {
      onVisionStatusRef.current?.('loading');
      if (!visionRef.current) {
        visionRef.current = new PersonVisionDetector();
      }
      const ok = await visionRef.current.init();
      if (cancelled) return;
      if (!ok) {
        onVisionStatusRef.current?.('unavailable');
        return;
      }
      onVisionStatusRef.current?.('ready');

      let consecutiveNonEmpty = 0;
      let consecutiveEmpty = 0;

      const loop = (now: number) => {
        if (cancelled) return;
        const video = videoRef.current;
        if (video && now - lastInferMs >= 65) {
          lastInferMs = now;
          const boxes = visionRef.current?.detectFrame(video, performance.now()) ?? [];
          if (boxes.length > 0) {
            consecutiveNonEmpty += 1;
            consecutiveEmpty = 0;
            // Require 2 consecutive detections so 1-frame wall shadows never trigger false red lock
            if (consecutiveNonEmpty >= 2) {
              onPersonsDetectedRef.current?.(boxes);
            }
          } else {
            consecutiveEmpty += 1;
            consecutiveNonEmpty = 0;
            if (consecutiveEmpty >= 2) {
              onPersonsDetectedRef.current?.([]);
            }
          }
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }

    void startVision();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active, hasStream, detectPersons]);

  useEffect(() => {
    return () => {
      visionRef.current?.dispose();
      visionRef.current = null;
    };
  }, []);

  // Ambient light estimation + optional QR calibration loop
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

      if (onLightEstimateRef.current) {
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
        onLightEstimateRef.current(`#${toHex(rAvg)}${toHex(gAvg)}${toHex(bAvg)}`, intensity);
      }

      if (scanCalibrationQr && onQrCalibratedRef.current) {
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
            onQrCalibratedRef.current(calibration);
          }
        }
      }
    }, scanCalibrationQr ? 220 : 1200);

    return () => window.clearInterval(timer);
  }, [active, hasStream, scanCalibrationQr, playAreaSizeMeters]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-black">
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        onLoadedMetadata={() => {
          videoRef.current?.play().catch(() => {});
        }}
        className={`h-full w-full object-cover transition-opacity duration-200 ${
          active && hasStream ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <canvas ref={sampleCanvasRef} className="hidden" />
    </div>
  );
}
