import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import type { DetectedPersonBox } from '@/features/ar-engine/geo';

const MODEL_URL = '/mediapipe/models/efficientdet_lite0.tflite';

interface NormalizedRect {
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  cx: number;
  cy: number;
  seenAtMs: number;
}

/**
 * On-device real-time person + smartphone detector powered by MediaPipe Tasks Vision.
 * Maps raw video pixel bounding boxes into object-cover viewport normalized
 * coordinates [0..1] and tags people holding a smartphone in hand.
 */
export class PersonVisionDetector {
  private detector: ObjectDetector | null = null;
  private initializing: Promise<boolean> | null = null;
  private failed = false;
  private recentPhones: NormalizedRect[] = [];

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
            categoryAllowlist: ['person', 'cell phone'],
            scoreThreshold: 0.28,
            maxResults: 14,
          });
        } catch {
          // Fallback to CPU WASM delegate if WebGL GPU delegate is unsupported
          this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            categoryAllowlist: ['person', 'cell phone'],
            scoreThreshold: 0.28,
            maxResults: 14,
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

    const rawPeople: Array<Omit<DetectedPersonBox, 'id' | 'hasPhoneInHand'>> = [];
    const currentPhones: NormalizedRect[] = [];

    for (const det of detections) {
      const bb = det.boundingBox;
      if (!bb) continue;

      const xScreen = bb.originX * scale + offsetX;
      const yScreen = bb.originY * scale + offsetY;
      const wScreen = bb.width * scale;
      const hScreen = bb.height * scale;

      const xNorm = Math.max(0, Math.min(1, xScreen / cw));
      const yNorm = Math.max(0, Math.min(1, yScreen / ch));
      const widthNorm = Math.max(0, Math.min(1 - xNorm, wScreen / cw));
      const heightNorm = Math.max(0, Math.min(1 - yNorm, hScreen / ch));
      const category = det.categories?.[0]?.categoryName ?? 'person';
      const score = det.categories?.[0]?.score ?? 0.5;

      if (category === 'cell phone') {
        if (score >= 0.28 && widthNorm > 0.01 && heightNorm > 0.015) {
          currentPhones.push({
            xNorm,
            yNorm,
            widthNorm,
            heightNorm,
            cx: xNorm + widthNorm / 2,
            cy: yNorm + heightNorm / 2,
            seenAtMs: timestampMs,
          });
        }
        continue;
      }

      // Reject low-confidence or tiny spurious edge artifacts that cause false red locks
      if (score < 0.5 || widthNorm < 0.045 || heightNorm < 0.09) {
        continue;
      }

      rawPeople.push({
        xNorm,
        yNorm,
        widthNorm,
        heightNorm,
        centerXNorm: xNorm + widthNorm / 2,
        chestYNorm: yNorm + heightNorm * 0.36,
        headYNorm: Math.max(0.04, yNorm - 0.03),
        score,
      });
    }

    // Keep short 650ms sticky phone-in-hand hysteresis so slight motion does not flicker status
    this.recentPhones = [
      ...this.recentPhones.filter((p) => timestampMs - p.seenAtMs <= 650),
      ...currentPhones,
    ].slice(-20);

    const sortedPeople = [...rawPeople].sort(
      (a, b) => a.centerXNorm - b.centerXNorm
    );

    return sortedPeople.map((person, idx) => {
      const envLeft = person.xNorm - 0.06;
      const envRight = person.xNorm + person.widthNorm + 0.06;
      const envTop = person.yNorm - 0.03;
      const envBottom = person.yNorm + person.heightNorm * 0.92;

      const hasPhoneInHand = this.recentPhones.some(
        (ph) =>
          ph.widthNorm <= person.widthNorm * 0.9 &&
          ph.cx >= envLeft &&
          ph.cx <= envRight &&
          ph.cy >= envTop &&
          ph.cy <= envBottom
      );

      return {
        id: `person-${idx}`,
        ...person,
        hasPhoneInHand,
      };
    });
  }

  dispose() {
    this.detector?.close();
    this.detector = null;
    this.initializing = null;
    this.recentPhones = [];
  }
}
