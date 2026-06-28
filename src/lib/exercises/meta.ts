/**
 * Static metadata for every exercise the app supports. Single source of truth
 * for display name, picker glyph, default rep target, and framing guidance.
 * Engines reference these objects directly so the meta never drifts.
 */
import type { ExerciseId, ExerciseMeta } from "./types";

export const EXERCISE_META: Record<ExerciseId, ExerciseMeta> = {
  squat: {
    id: "squat",
    name: "Squat",
    glyph: "🏋️",
    defaultTarget: 10,
    framingHint: "Stand side-on, full body in frame",
    blurb: "Depth, tempo, and torso control.",
  },
  pushup: {
    id: "pushup",
    name: "Push-up",
    glyph: "💪",
    defaultTarget: 10,
    framingHint: "Side-on, whole body visible",
    blurb: "Lockout, depth, and a flat body line.",
  },
  "jumping-jack": {
    id: "jumping-jack",
    name: "Jumping Jack",
    glyph: "⭐",
    defaultTarget: 20,
    framingHint: "Face the camera, whole body in frame",
    blurb: "Full extension, steady rhythm.",
  },
};
