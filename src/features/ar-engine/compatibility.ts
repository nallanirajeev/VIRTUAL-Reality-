import type { ARSupportTier, DeviceCapabilities } from '@/types/game';

/**
 * Inspects live browser capabilities without assuming WebXR or camera APIs exist.
 * Provides clear warning diagnostics and selects the safest AR tier.
 */
export async function detectDeviceCapabilities(): Promise<DeviceCapabilities> {
  if (typeof window === 'undefined') {
    return {
      hasGetUserMedia: false,
      hasWebGL: false,
      hasWebGL2: false,
      hasWebXR: false,
      supportsImmersiveAR: false,
      hasDeviceOrientation: false,
      requiresOrientationPermission: false,
      hasBarcodeDetector: false,
      isMobile: false,
      isSecureContext: false,
      recommendedTier: 'tactical-fallback',
      warnings: ['Browser environment unavailable.'],
    };
  }

  const warnings: string[] = [];
  const isSecureContext = window.isSecureContext;
  if (!isSecureContext) {
    warnings.push('HTTPS is required for smartphone camera and motion sensors.');
  }

  const hasGetUserMedia = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
  );
  if (!hasGetUserMedia) {
    warnings.push('Camera capture API (getUserMedia) is unavailable in this browser.');
  }

  let hasWebGL = false;
  let hasWebGL2 = false;
  try {
    const canvas = document.createElement('canvas');
    hasWebGL2 = Boolean(canvas.getContext('webgl2'));
    hasWebGL = hasWebGL2 || Boolean(canvas.getContext('webgl'));
  } catch {
    hasWebGL = false;
    hasWebGL2 = false;
  }

  if (!hasWebGL) {
    warnings.push('WebGL hardware acceleration is disabled or unsupported.');
  }

  const hasWebXR = 'xr' in navigator && Boolean(navigator.xr);
  let supportsImmersiveAR = false;
  if (hasWebXR && navigator.xr && typeof navigator.xr.isSessionSupported === 'function') {
    try {
      supportsImmersiveAR = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      supportsImmersiveAR = false;
    }
  }

  const hasDeviceOrientation = 'DeviceOrientationEvent' in window;
  const orientationEventCtor = window.DeviceOrientationEvent as
    | { requestPermission?: () => Promise<'granted' | 'denied'> }
    | undefined;
  const requiresOrientationPermission =
    typeof orientationEventCtor?.requestPermission === 'function';

  const hasBarcodeDetector = 'BarcodeDetector' in window;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  let recommendedTier: ARSupportTier = 'tactical-fallback';
  if (supportsImmersiveAR && hasWebGL && hasGetUserMedia) {
    recommendedTier = 'webxr-immersive-ar';
  } else if (hasGetUserMedia && hasWebGL) {
    recommendedTier = 'camera-sensor-ar';
    if (!supportsImmersiveAR) {
      warnings.push(
        'Native WebXR immersive-ar is not supported on this browser; using Camera + Sensor AR mode.'
      );
    }
  } else {
    warnings.push('Running in 3D Tactical Arena fallback mode.');
  }

  return {
    hasGetUserMedia,
    hasWebGL,
    hasWebGL2,
    hasWebXR,
    supportsImmersiveAR,
    hasDeviceOrientation,
    requiresOrientationPermission,
    hasBarcodeDetector,
    isMobile,
    isSecureContext,
    recommendedTier,
    warnings,
  };
}
