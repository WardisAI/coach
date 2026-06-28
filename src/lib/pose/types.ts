/**
 * Pose contract — the single source of truth shared by the pose detector,
 * the exercise engines, and the UI overlay. Do not change shapes without
 * updating every consumer.
 *
 * Landmarks follow MediaPipe Pose (BlazePose) — 33 points. `landmarks` are in
 * normalized image space ([0,1] with origin top-left); `worldLandmarks` are in
 * meters with the origin at the hip center (best for joint-angle math because
 * they're scale/translation invariant).
 */

export interface Landmark {
  /** normalized image x in [0,1] (image space) OR meters (world space) */
  x: number;
  /** normalized image y in [0,1] (image space) OR meters (world space) */
  y: number;
  /** relative depth; smaller = closer to camera (image) or meters (world) */
  z: number;
  /** model confidence that the landmark is present & well-localized, [0,1] */
  visibility: number;
}

/** Canonical MediaPipe Pose landmark indices (subset we actually use, plus all named). */
export enum PL {
  NOSE = 0,
  LEFT_EYE_INNER = 1,
  LEFT_EYE = 2,
  LEFT_EYE_OUTER = 3,
  RIGHT_EYE_INNER = 4,
  RIGHT_EYE = 5,
  RIGHT_EYE_OUTER = 6,
  LEFT_EAR = 7,
  RIGHT_EAR = 8,
  MOUTH_LEFT = 9,
  MOUTH_RIGHT = 10,
  LEFT_SHOULDER = 11,
  RIGHT_SHOULDER = 12,
  LEFT_ELBOW = 13,
  RIGHT_ELBOW = 14,
  LEFT_WRIST = 15,
  RIGHT_WRIST = 16,
  LEFT_PINKY = 17,
  RIGHT_PINKY = 18,
  LEFT_INDEX = 19,
  RIGHT_INDEX = 20,
  LEFT_THUMB = 21,
  RIGHT_THUMB = 22,
  LEFT_HIP = 23,
  RIGHT_HIP = 24,
  LEFT_KNEE = 25,
  RIGHT_KNEE = 26,
  LEFT_ANKLE = 27,
  RIGHT_ANKLE = 28,
  LEFT_HEEL = 29,
  RIGHT_HEEL = 30,
  LEFT_FOOT_INDEX = 31,
  RIGHT_FOOT_INDEX = 32,
}

/** Bone pairs (by landmark index) for drawing a skeleton overlay. */
export const POSE_CONNECTIONS: [number, number][] = [
  [PL.LEFT_SHOULDER, PL.RIGHT_SHOULDER],
  [PL.LEFT_SHOULDER, PL.LEFT_ELBOW],
  [PL.LEFT_ELBOW, PL.LEFT_WRIST],
  [PL.RIGHT_SHOULDER, PL.RIGHT_ELBOW],
  [PL.RIGHT_ELBOW, PL.RIGHT_WRIST],
  [PL.LEFT_SHOULDER, PL.LEFT_HIP],
  [PL.RIGHT_SHOULDER, PL.RIGHT_HIP],
  [PL.LEFT_HIP, PL.RIGHT_HIP],
  [PL.LEFT_HIP, PL.LEFT_KNEE],
  [PL.LEFT_KNEE, PL.LEFT_ANKLE],
  [PL.RIGHT_HIP, PL.RIGHT_KNEE],
  [PL.RIGHT_KNEE, PL.RIGHT_ANKLE],
  [PL.LEFT_ANKLE, PL.LEFT_FOOT_INDEX],
  [PL.RIGHT_ANKLE, PL.RIGHT_FOOT_INDEX],
];

/** One detected frame of pose. `landmarks` empty array => no person detected. */
export interface PoseFrame {
  /** normalized image-space landmarks (length 33 when a pose is present, else []) */
  landmarks: Landmark[];
  /** world-space landmarks in meters, hip-centered (length 33 or []) */
  worldLandmarks: Landmark[];
  /** monotonic timestamp in ms for this frame */
  timestampMs: number;
}

export type PoseListener = (frame: PoseFrame) => void;

/** Options for the pose detector. */
export interface PoseDetectorOptions {
  /** "lite" (fast, default) | "full" (more accurate) | "heavy" */
  modelComplexity?: "lite" | "full" | "heavy";
  /** override base path for the wasm fileset (defaults to jsDelivr CDN) */
  wasmBasePath?: string;
  /** override the .task model URL */
  modelAssetPath?: string;
  /** minimum landmark presence/tracking confidence, [0,1] */
  minPoseConfidence?: number;
}
