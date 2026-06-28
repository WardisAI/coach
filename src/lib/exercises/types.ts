/**
 * Exercise engine contract — consumed by the UI and the coach. An engine turns
 * a stream of PoseFrames into rep events + live coaching state. Implementations
 * live in ./squat.ts, ./pushup.ts, ./jumpingJack.ts and are created via
 * createEngine() in ./index.ts.
 */
import type { PoseFrame } from "../pose/types";

export type ExerciseId = "squat" | "pushup" | "jumping-jack";

export interface ExerciseMeta {
  id: ExerciseId;
  /** display name, e.g. "Squat" */
  name: string;
  /** one-line description for the picker */
  blurb: string;
  /** emoji or short glyph for the picker chip */
  glyph: string;
  /** sensible default target reps for a first set */
  defaultTarget: number;
  /** camera framing hint shown before the set, e.g. "Stand side-on, full body in frame" */
  framingHint: string;
}

export type Severity = "info" | "warn" | "error";

export interface FormFlag {
  /** stable machine code, e.g. "shallow-depth" | "knee-valgus" | "hip-sag" */
  code: string;
  /** short human label, e.g. "Go deeper" */
  label: string;
  severity: Severity;
}

export interface RepEvent {
  /** 1-based rep number within the current set */
  index: number;
  /** when the rep completed (ms) */
  timestampMs: number;
  /** tempo of this single rep (ms from start of descent to lockout) */
  durationMs: number;
  /** overall quality of this rep, 0..1 (1 = textbook) */
  quality: number;
  /** form issues observed during this rep */
  flags: FormFlag[];
  /** raw measured metrics for this rep, e.g. { minKneeAngle: 78, torsoLeanDeg: 22 } */
  metrics: Record<string, number>;
}

export interface LiveState {
  /** current movement phase, exercise-specific, e.g. "up"|"down"|"open"|"closed"|"idle" */
  phase: string;
  /** 0..1 progress within the current rep — drives the tempo ring overlay */
  progress: number;
  /** cues to surface RIGHT NOW (e.g. "Chest up") — may be empty */
  cues: FormFlag[];
  /** true when a usable full-body pose is currently visible */
  bodyVisible: boolean;
}

export interface ExerciseEngine {
  readonly meta: ExerciseMeta;
  /** clear all state to start a fresh set */
  reset(): void;
  /** feed one pose frame; returns a RepEvent IFF a rep completed on this frame */
  update(frame: PoseFrame): RepEvent | null;
  /** snapshot of live coaching state for the overlay (called every frame) */
  getLiveState(): LiveState;
}

export interface FaultTally {
  code: string;
  label: string;
  count: number;
  severity: Severity;
}

export interface SetSummary {
  exerciseId: ExerciseId;
  reps: number;
  /** total set duration (ms) */
  durationMs: number;
  /** mean rep tempo (ms) */
  avgTempoMs: number;
  /** mean rep quality, 0..1 */
  avgQuality: number;
  /** the most frequent faults, sorted by count desc (max ~3) */
  topFaults: FaultTally[];
  /** per-rep quality series, for a sparkline */
  repQualities: number[];
}
