'use client';

import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, RefreshCw, X } from 'lucide-react';
import { ActionButton } from '@/components/ui/primitives';

interface QrScannerPanelProps {
  onDecoded: (rawText: string) => void;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
}

export function QrScannerPanel({
  onDecoded,
  onClose,
  title = 'Scan Invitation QR Code',
  subtitle = 'Point your rear camera at a friend’s lobby QR screen.',
}: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onDecodedRef = useRef(onDecoded);

  const [status, setStatus] = useState<'explaining' | 'scanning' | 'error'>(
    'explaining'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    onDecodedRef.current = onDecoded;
  });

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  async function startCameraScanner() {
    setErrorMessage(null);
    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      setStatus('error');
      setErrorMessage(
        'Camera requires HTTPS. Open your deployed Vercel https:// URL or enter the Room ID manually below.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMessage(
        'Camera access is not supported in this browser. Use manual Room ID entry instead.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') throw err;
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setStatus('scanning');
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error
          ? `Camera permission denied or unavailable: ${err.message}. You can always join manually with Room ID & password.`
          : 'Unable to open camera.'
      );
    }
  }

  // Attach stream after <video> mounts and scan frames cleanly
  useEffect(() => {
    if (status !== 'scanning') return;

    const videoEl = videoRef.current;
    if (videoEl && streamRef.current) {
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.srcObject = streamRef.current;
      void videoEl.play().catch(() => {});
    }

    let cancelled = false;
    let timerId: number | null = null;

    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const w = Math.min(640, video.videoWidth);
        const h = Math.round((video.videoHeight / video.videoWidth) * w);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imageData.data, w, h, {
            inversionAttempts: 'dontInvert',
          });
          if (code?.data) {
            if (streamRef.current) {
              streamRef.current.getTracks().forEach((t) => t.stop());
              streamRef.current = null;
            }
            onDecodedRef.current(code.data);
            return;
          }
        }
      }

      timerId = window.setTimeout(scanFrame, 180);
    };

    timerId = window.setTimeout(scanFrame, 250);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [status]);

  return (
    <div className="glass-panel rounded-2xl p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-white">{title}</h3>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {status === 'explaining' ? (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300">
          <p>
            <strong className="text-cyan-300">Camera Permission Notice:</strong>{' '}
            Camera frames are processed strictly locally on your device to read the QR
            invitation code. No video is recorded or uploaded.
          </p>
          <ActionButton type="button" onClick={startCameraScanner} className="w-full">
            <Camera className="h-4 w-4" />
            Enable Camera & Scan QR
          </ActionButton>
        </div>
      ) : null}

      {status === 'scanning' ? (
        <div className="relative overflow-hidden rounded-xl border border-cyan-400/40 bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            onLoadedMetadata={() => {
              videoRef.current?.play().catch(() => {});
            }}
            className="aspect-video w-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 rounded-2xl border-2 border-cyan-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
          </div>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <p>{errorMessage}</p>
          <ActionButton
            type="button"
            variant="secondary"
            onClick={startCameraScanner}
          >
            <RefreshCw className="h-4 w-4" />
            Retry Camera Permission
          </ActionButton>
        </div>
      ) : null}
    </div>
  );
}
