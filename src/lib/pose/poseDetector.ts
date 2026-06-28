/**
 * In-browser MediaPipe Pose pipeline for Coach.
 *
 * Wraps @mediapipe/tasks-vision PoseLandmarker behind a small, never-throwing
 * surface: one detector instance, one `detect()` call per video frame, and the
 * camera helpers the UI needs. All output conforms to the shared pose contract
 * in ./types.
 */

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type {
  Landmark,
  PoseDetectorOptions,
  PoseFrame,
} from "./types";

/** NormalizedLandmark / world Landmark shape we actually read from MediaPipe. */
interface MpLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

const DEFAULT_WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";

const MODEL_URLS: Record<NonNullable<PoseDetectorOptions["modelComplexity"]>, string> = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
  heavy:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task",
};

function mapLandmarks(raw: MpLandmark[] | undefined): Landmark[] {
  if (!raw || raw.length === 0) return [];
  return raw.map((lm) => ({
    x: lm.x,
    y: lm.y,
    z: lm.z,
    visibility: lm.visibility ?? 1,
  }));
}

export class PoseDetector {
  private landmarker: PoseLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private lastTs = 0;

  private readonly wasmBasePath: string;
  private readonly modelAssetPath: string;
  private readonly minConfidence: number;

  constructor(options?: PoseDetectorOptions) {
    const complexity = options?.modelComplexity ?? "lite";
    this.wasmBasePath = options?.wasmBasePath ?? DEFAULT_WASM_BASE;
    this.modelAssetPath = options?.modelAssetPath ?? MODEL_URLS[complexity];
    this.minConfidence = options?.minPoseConfidence ?? 0.5;
  }

  /** True once the underlying landmarker is created and ready to detect. */
  get ready(): boolean {
    return this.landmarker !== null;
  }

  /**
   * Create the FilesetResolver + PoseLandmarker. Idempotent: concurrent or
   * repeat calls share a single in-flight promise and a single instance.
   * Tries the GPU delegate first, falling back to CPU once if GPU init throws.
   */
  async init(): Promise<void> {
    if (this.landmarker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(this.wasmBasePath);

      const build = (delegate: "GPU" | "CPU") =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: this.modelAssetPath,
            delegate,
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: this.minConfidence,
          minPosePresenceConfidence: this.minConfidence,
          minTrackingConfidence: this.minConfidence,
        });

      try {
        this.landmarker = await build("GPU");
      } catch {
        // GPU delegate unavailable (no WebGL2, blocklisted driver, etc.) — fall back.
        this.landmarker = await build("CPU");
      }
    })();

    try {
      await this.initPromise;
    } catch (err) {
      // Allow a later retry after a failed init.
      this.initPromise = null;
      throw err;
    }
  }

  /**
   * Run pose detection on one video frame. Never throws — returns an empty
   * frame (no landmarks) on any failure or before init. Enforces a strictly
   * increasing timestamp because MediaPipe rejects non-monotonic input.
   */
  detect(video: HTMLVideoElement, timestampMs: number): PoseFrame {
    let ts = timestampMs;
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;

    const empty: PoseFrame = {
      landmarks: [],
      worldLandmarks: [],
      timestampMs: ts,
    };

    if (!this.landmarker) return empty;

    try {
      const result = this.landmarker.detectForVideo(video, ts);
      return {
        landmarks: mapLandmarks(result.landmarks?.[0] as MpLandmark[] | undefined),
        worldLandmarks: mapLandmarks(
          result.worldLandmarks?.[0] as MpLandmark[] | undefined,
        ),
        timestampMs: ts,
      };
    } catch {
      return empty;
    }
  }

  /** Release native resources and reset so the instance can be re-init'd. */
  close(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.initPromise = null;
    this.lastTs = 0;
  }
}

/**
 * Open the front-facing camera, attach it to `video`, and start playback.
 * Resolves with the live MediaStream (caller owns it; pass to stopCamera).
 * Throws a clear Error when the API is missing or the user denies access.
 */
export async function startCamera(
  video: HTMLVideoElement,
  opts?: { width?: number; height?: number },
): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    throw new Error(
      "Camera not supported: navigator.mediaDevices.getUserMedia is unavailable (needs a secure context / HTTPS).",
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: opts?.width ?? 1280 },
        height: { ideal: opts?.height ?? 720 },
      },
      audio: false,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not access camera: ${reason}`);
  }

  video.srcObject = stream;

  if (video.readyState < 1 /* HAVE_METADATA */) {
    await new Promise<void>((resolve) => {
      const onLoaded = () => {
        video.removeEventListener("loadedmetadata", onLoaded);
        resolve();
      };
      video.addEventListener("loadedmetadata", onLoaded);
    });
  }

  await video.play();
  return stream;
}

/** Stop every track on the stream (releases the camera). Safe on null. */
export function stopCamera(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
