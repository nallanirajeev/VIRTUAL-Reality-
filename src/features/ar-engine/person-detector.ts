import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import type { DetectedPersonBox } from '@/features/ar-engine/geo';

const MODEL_URL = '/mediapipe/models/efficientdet_lite0.tflite';

/**
 * On-device real-time person detector powered by MediaPipe Tasks Vision.
 * Maps raw video pixel bounding boxes into object-cover viewport normalized
 * coordinates [0..1] so AR target locks align accurately over real people
 * on mobile portrait and landscape screens.
 */
export class PersonVisionDetector {
  private detector: ObjectDetector | null = null;
  private initializing: Promise<boolean> | null = null;
  private failed = false;

  async init(): Promise<boolean> {
    if (this.detector) return true;
    if (this.failed) return false;
    if (this.initializing) return this.initializing;

    this.initializing = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        try {
          this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            categoryAllowlist: ['person'],
            scoreThreshold: 0.54,
            maxResults: 6,
          });
        } catch {
          // Fallback to CPU WASM delegate if WebGL GPU delegate is unsupported
          this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            categoryAllowlist: ['person'],
            scoreThreshold: 0.54,
            maxResults: 6,
          });
        }
        return true;
      } catch {
        this.failed = true;
        return false;
      }
    })();

    return this.initializing;
  }

  detectFrame(video: HTMLVideoElement, timestampMs: number): DetectedPersonBox[] {
    if (
      !this.detector ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return [];
    }

    const result = this.detector.detectForVideo(video, timestampMs);
    const detections = result.detections ?? [];
    if (detections.length === 0) return [];

    // Compute CSS object-cover crop mapping from video buffer to rendered viewport
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const cw = video.clientWidth || window.innerWidth || vw;
    const ch = video.clientHeight || window.innerHeight || vh;

    const scale = Math.max(cw / vw, ch / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const offsetX = (cw - renderedW) / 2;
    const offsetY = (ch - renderedH) / 2;

    const boxes: DetectedPersonBox[] = [];
    detections.forEach((det, idx) => {
      const bb = det.boundingBox;
      if (!bb) return;

      const xScreen = bb.originX * scale + offsetX;
      const yScreen = bb.originY * scale + offsetY;
      const wScreen = bb.width * scale;
      const hScreen = bb.height * scale;

      const xNorm = Math.max(0, Math.min(1, xScreen / cw));
      const yNorm = Math.max(0, Math.min(1, yScreen / ch));
      const widthNorm = Math.max(0, Math.min(1 - xNorm, wScreen / cw));
      const heightNorm = Math.max(0, Math.min(1 - yNorm, hScreen / ch));
      const score = det.categories?.[0]?.score ?? 0.5;

      // Reject tiny spurious edge artifacts that cause false red target locks
      if (widthNorm < 0.045 || heightNorm < 0.09) {
        return;
      }

      boxes.push({
        id: `person-${idx}`,
        xNorm,
        yNorm,
        widthNorm,
        heightNorm,
        centerXNorm: xNorm + widthNorm / 2,
        chestYNorm: yNorm + heightNorm * 0.36,
        headYNorm: Math.max(0.04, yNorm - 0.03),
        score,
      });
    });

    return boxes;
  }

  dispose() {
    this.detector?.close();
    this.detector = null;
    this.initializing = null;
  }
}
