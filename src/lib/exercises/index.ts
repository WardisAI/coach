/**
 * Public entry point for the exercise engines: a factory, the set-level
 * summarizer, and the ordered list used by the picker.
 */
import type {
  ExerciseEngine,
  ExerciseId,
  ExerciseMeta,
  FaultTally,
  RepEvent,
  SetSummary,
} from "./types";
import { EXERCISE_META } from "./meta";
import { SquatEngine } from "./squat";
import { PushupEngine } from "./pushup";
import { JumpingJackEngine } from "./jumpingJack";

/** Build a fresh, stateful engine for the given exercise. */
export function createEngine(id: ExerciseId): ExerciseEngine {
  switch (id) {
    case "squat":
      return new SquatEngine();
    case "pushup":
      return new PushupEngine();
    case "jumping-jack":
      return new JumpingJackEngine();
    default: {
      // Exhaustiveness guard: a new ExerciseId must be handled above.
      const _never: never = id;
      throw new Error(`Unknown exercise id: ${String(_never)}`);
    }
  }
}

/** Roll a set's per-rep events up into a single summary for the results screen. */
export function summarizeSet(exerciseId: ExerciseId, reps: RepEvent[], durationMs: number): SetSummary {
  const n = reps.length;
  const avgTempoMs = n ? reps.reduce((sum, r) => sum + r.durationMs, 0) / n : 0;
  const avgQuality = n ? reps.reduce((sum, r) => sum + r.quality, 0) / n : 0;

  // Tally every flag across every rep, keyed by stable code.
  const tally = new Map<string, FaultTally>();
  for (const rep of reps) {
    for (const flag of rep.flags) {
      const existing = tally.get(flag.code);
      if (existing) {
        existing.count += 1;
      } else {
        tally.set(flag.code, { code: flag.code, label: flag.label, count: 1, severity: flag.severity });
      }
    }
  }
  const topFaults = [...tally.values()].sort((a, b) => b.count - a.count).slice(0, 3);

  return {
    exerciseId,
    reps: n,
    durationMs,
    avgTempoMs,
    avgQuality,
    topFaults,
    repQualities: reps.map((r) => r.quality),
  };
}

/** Ordered list for the exercise picker. */
export const EXERCISE_LIST: ExerciseMeta[] = [
  EXERCISE_META.squat,
  EXERCISE_META.pushup,
  EXERCISE_META["jumping-jack"],
];
