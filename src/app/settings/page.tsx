'use client';

import { useEffect, useState } from 'react';
import { Camera, ShieldCheck, Sliders } from 'lucide-react';
import { AppNavbar } from '@/components/navigation/AppNavbar';
import { ActionButton, GlassCard } from '@/components/ui/primitives';
import { SAFETY_RULES_CHECKLIST } from '@/constants/game';
import { detectDeviceCapabilities } from '@/features/ar-engine/compatibility';
import type { DeviceCapabilities } from '@/types/game';

export default function SettingsPage() {
  const [caps, setCaps] = useState<DeviceCapabilities | null>(null);
  const [highQuality, setHighQuality] = useState(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('aether_gfx_high') !== 'false'
      : true
  );
  const [haptics, setHaptics] = useState(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('aether_haptics') !== 'false'
      : true
  );
  const [cameraTestMsg, setCameraTestMsg] = useState<string | null>(null);

  useEffect(() => {
    detectDeviceCapabilities().then(setCaps);
  }, []);

  async function testCameraPermission() {
    setCameraTestMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraTestMsg('Browser does not support getUserMedia.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      stream.getTracks().forEach((t) => t.stop());
      setCameraTestMsg('Rear camera permission granted and verified.');
    } catch (err) {
      setCameraTestMsg(
        err instanceof Error
          ? `Camera denied/error: ${err.message}. Enable camera access in browser site settings.`
          : 'Camera permission denied.'
      );
    }
  }

  return (
    <div className="arena-grid-bg min-h-screen pb-16">
      <AppNavbar />
      <main className="mx-auto max-w-3xl space-y-6 px-4 pt-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            System & Safety
          </p>
          <h1 className="mt-1 text-3xl font-black text-white">Settings & Permissions</h1>
        </div>

        <GlassCard>
          <div className="mb-3 flex items-center gap-2">
            <Sliders className="h-5 w-5 text-cyan-400" />
            <h2 className="font-bold text-white">Rendering & Controls</h2>
          </div>
          <div className="space-y-3 text-sm text-slate-300">
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <span>High-Quality Shadows & Lighting Estimation</span>
              <input
                type="checkbox"
                checked={highQuality}
                onChange={(e) => {
                  setHighQuality(e.target.checked);
                  localStorage.setItem('aether_gfx_high', String(e.target.checked));
                }}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <span>Tactile Vibration Feedback (Mobile)</span>
              <input
                type="checkbox"
                checked={haptics}
                onChange={(e) => {
                  setHaptics(e.target.checked);
                  localStorage.setItem('aether_haptics', String(e.target.checked));
                }}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
          </div>
        </GlassCard>

        <GlassCard>
          <div className="mb-3 flex items-center gap-2">
            <Camera className="h-5 w-5 text-purple-400" />
            <h2 className="font-bold text-white">Permissions & Privacy</h2>
          </div>
          <p className="mb-4 text-xs leading-relaxed text-slate-300">
            Aether Arena only requests your rear camera for live WebAR rendering and QR
            calibration. Location tracking is never required for gameplay, and no camera
            video is recorded or transmitted to servers.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <ActionButton type="button" onClick={testCameraPermission}>
              Verify Rear Camera Access
            </ActionButton>
            {caps ? (
              <span className="text-xs text-slate-400">
                Detected tier: <strong className="text-cyan-300">{caps.recommendedTier}</strong>
              </span>
            ) : null}
          </div>

          {cameraTestMsg ? (
            <p className="mt-3 rounded-xl border border-slate-700 bg-slate-950/80 p-3 text-xs text-cyan-200">
              {cameraTestMsg}
            </p>
          ) : null}
        </GlassCard>

        <GlassCard glowColor="amber">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-amber-400" />
            <h2 className="font-bold text-white">Player Safety Guidelines</h2>
          </div>
          <ul className="space-y-2 text-xs text-slate-300">
            {SAFETY_RULES_CHECKLIST.map((rule) => (
              <li key={rule} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </GlassCard>
      </main>
    </div>
  );
}
