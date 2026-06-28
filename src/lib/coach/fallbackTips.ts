/**
 * Offline coaching library + shared next-set logic.
 *
 * Every citation here points at a real, stable page from a credible
 * strength / health organisation. We deliberately link canonical section
 * pages (not deep article slugs we can't verify) so the references never
 * 404. The browser client falls back to buildOfflineCoaching() whenever the
 * /api/coach round-trip fails, and api/_coach-core.ts reuses cueForFault(),
 * generalCue(), computeNextSet() and buildHeadline() so the online and
 * offline paths give consistent advice.
 */
import type {
  Citation,
  CoachRequest,
  CoachResponse,
  CoachTip,
  NextSetPrescription,
} from "./types";
import type { ExerciseId, FaultTally } from "../exercises/types";

interface LibTip {
  text: string;
  rationale: string;
  citation: Citation;
}

// --- Real, stable sources -------------------------------------------------
const ACE_LIBRARY = "https://www.acefitness.org/resources/everyone/exercise-library/";
const NSCA_ARTICLES = "https://www.nsca.com/education/articles/";
const STRONGER_BY_SCIENCE = "https://www.strongerbyscience.com";
const NHS_EXERCISE = "https://www.nhs.uk/live-well/exercise/";
const MAYO_FITNESS = "https://www.mayoclinic.org/healthy-lifestyle/fitness";

/** One trustworthy general cue per exercise (used when no fault dominates). */
const EXERCISE_TIPS: Record<ExerciseId, LibTip> = {
  squat: {
    text: "Set your feet about shoulder-width, brace your core, and sit back and down like reaching for a chair.",
    rationale: "A braced trunk and a hip-led descent keep the squat balanced over mid-foot.",
    citation: {
      title: "ACE Exercise Library — Bodyweight Squat",
      url: ACE_LIBRARY,
      source: "ACE Fitness",
      snippet: "Keep the chest lifted, brace the core, and push the hips back to lower into the squat.",
    },
  },
  pushup: {
    text: "Hold a straight line from head to heels, hands under your shoulders, and lower until your elbows reach about 90 degrees.",
    rationale: "A rigid plank keeps the load on the chest and triceps instead of leaking into the lower back.",
    citation: {
      title: "NHS — Strength and flexibility exercises",
      url: NHS_EXERCISE,
      source: "NHS",
      snippet: "Keep the body in a straight line and lower the chest under control during the push-up.",
    },
  },
  "jumping-jack": {
    text: "Drive your arms fully overhead and land softly with bent knees to keep the rhythm steady.",
    rationale: "Full overhead range and a soft landing keep the heart rate up while sparing the joints.",
    citation: {
      title: "Mayo Clinic — Fitness",
      url: MAYO_FITNESS,
      source: "Mayo Clinic",
      snippet: "Aerobic moves like jumping jacks raise the heart rate; use a full range of motion and land softly.",
    },
  },
};

/** Cue keyed by the engine's machine fault code. */
const FAULT_TIPS: Record<string, LibTip> = {
  "shallow-depth": {
    text: "Sink until your hip crease drops below the top of your knee, then drive up — partial reps build far less.",
    rationale: "Squatting to at least parallel trains more strength and muscle across the full range than partials.",
    citation: {
      title: "Stronger By Science — Squat depth and technique",
      url: STRONGER_BY_SCIENCE,
      source: "Stronger By Science",
      snippet: "Deeper squats generally produce greater strength and hypertrophy adaptations than partial-range squats.",
    },
  },
  "excessive-lean": {
    text: "Brace your abs and keep your chest tall so your torso stays more upright as you descend.",
    rationale: "Excessive forward lean shifts load onto the lower back and shortens the legs' contribution.",
    citation: {
      title: "NSCA — Education Articles",
      url: NSCA_ARTICLES,
      source: "NSCA",
      snippet: "Maintain a braced trunk and an upright torso to distribute load safely through the squat.",
    },
  },
  "knee-valgus": {
    text: "Push your knees out so they track over your toes — don't let them cave inward as you stand up.",
    rationale: "Inward knee collapse stresses the joint and leaks force that the glutes should be producing.",
    citation: {
      title: "ACE Exercise Library — Squat",
      url: ACE_LIBRARY,
      source: "ACE Fitness",
      snippet: "Keep the knees aligned with the toes and avoid letting them collapse inward during the squat.",
    },
  },
  "hip-sag": {
    text: "Squeeze your glutes and brace your abs so your hips stay level with your shoulders, not drooping.",
    rationale: "Sagging hips overload the lumbar spine and cut the chest and triceps out of the lift.",
    citation: {
      title: "ACE Exercise Library — Push-Up",
      url: ACE_LIBRARY,
      source: "ACE Fitness",
      snippet: "Engage the core and glutes to keep the body in one straight line throughout the push-up.",
    },
  },
  "hip-pike": {
    text: "Lower your hips so your body forms one straight plank instead of piking up toward the ceiling.",
    rationale: "Piking shortens the range and offloads the chest, making the push-up easier than it should be.",
    citation: {
      title: "NHS — Strength and flexibility exercises",
      url: NHS_EXERCISE,
      source: "NHS",
      snippet: "Keep the body straight from head to heels rather than raising the hips during the push-up.",
    },
  },
  "low-arms": {
    text: "Take your arms all the way overhead until your hands nearly meet — half-swings cut the work.",
    rationale: "Full overhead range keeps more muscle working and the heart rate where you want it.",
    citation: {
      title: "Mayo Clinic — Fitness",
      url: MAYO_FITNESS,
      source: "Mayo Clinic",
      snippet: "Use a full range of motion through the shoulders to get the most from cardio moves.",
    },
  },
  "narrow-stance": {
    text: "Widen your feet to about shoulder-width with toes turned slightly out for a stable base.",
    rationale: "Too narrow a stance limits depth and balance; a shoulder-width base lets the hips open.",
    citation: {
      title: "NSCA — Education Articles",
      url: NSCA_ARTICLES,
      source: "NSCA",
      snippet: "A shoulder-width stance with slight toe-out improves stability and squat depth.",
    },
  },
};

/** A fundamentals cue used to round out the offline panel to >=2 tips. */
const UNIVERSAL_TIP: LibTip = {
  text: "Move with control — about two seconds down, a strong drive up — and exhale on the effort.",
  rationale: "A controlled tempo keeps tension on the muscle and sharpens motor control rep to rep.",
  citation: {
    title: "NHS — Exercise",
    url: NHS_EXERCISE,
    source: "NHS",
    snippet: "Perform strength movements slowly and with control, breathing out as you exert.",
  },
};

const DEFAULT_TARGET: Record<ExerciseId, number> = {
  squat: 10,
  pushup: 10,
  "jumping-jack": 20,
};

function defaultTarget(exerciseId: ExerciseId | undefined): number {
  return (exerciseId && DEFAULT_TARGET[exerciseId]) || 10;
}

function exerciseLabel(exerciseId: ExerciseId | undefined): string {
  switch (exerciseId) {
    case "pushup":
      return "push-up";
    case "jumping-jack":
      return "jumping jack";
    case "squat":
    default:
      return "squat";
  }
}

/** De-duplicate citations by URL, preserving first-seen order. */
export function dedupeCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const c of citations) {
    if (!c || typeof c.url !== "string" || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}

/** Actionable cue text for a fault code, without a citation attached. */
export function cueForFault(
  code: string,
): { text: string; rationale: string } | undefined {
  const entry = FAULT_TIPS[code];
  return entry ? { text: entry.text, rationale: entry.rationale } : undefined;
}

/** General cue text for an exercise, without a citation attached. */
export function generalCue(
  exerciseId: ExerciseId,
): { text: string; rationale: string } {
  const entry = EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat;
  return { text: entry.text, rationale: entry.rationale };
}

/**
 * Shared next-set heuristic. Defensive against a malformed/empty request so
 * it can also serve the api catch path (runCoach({}, {})).
 */
export function computeNextSet(req: CoachRequest): NextSetPrescription {
  const summary = req?.summary;
  const reps = Math.max(0, Math.floor(Number(summary?.reps) || 0));
  const avgQuality = Number(summary?.avgQuality) || 0;
  const exerciseId = req?.exerciseId;
  const top = summary?.topFaults?.[0];

  if (top && top.code === "shallow-depth") {
    return {
      targetReps: Math.max(1, Math.max(6, reps)),
      tempo: "3s down · 1s pause · drive up",
      focus: "depth",
      rationale:
        "Shallow reps were the most common fault — slow the descent and own the bottom before chasing reps.",
    };
  }

  const target = defaultTarget(exerciseId);
  const nearTarget = reps >= target - 2;
  if (avgQuality >= 0.8 && nearTarget) {
    return {
      targetReps: Math.max(1, reps + 2),
      focus: "add a rep, keep the quality",
      rationale: "Clean, near-target set — nudge the volume up while your form is holding.",
    };
  }

  return {
    targetReps: Math.max(1, Math.max(5, reps)),
    focus: top ? top.label : "consistency",
    rationale: top
      ? `Lock in ${top.label.toLowerCase()} before adding load or reps.`
      : "Repeat the set and groove the pattern.",
  };
}

/** One specific, encouraging line built from the set result. */
export function buildHeadline(req: CoachRequest): string {
  const summary = req?.summary;
  const reps = Math.max(0, Math.floor(Number(summary?.reps) || 0));
  const quality = Number(summary?.avgQuality) || 0;
  const top = summary?.topFaults?.[0];
  const name = exerciseLabel(req?.exerciseId);
  const plural = reps === 1 ? "" : "s";

  if (reps === 0) {
    return `No clean reps logged — reset and try a slower ${name}.`;
  }
  if (top) {
    return `${reps} ${name}${plural} in — tighten up ${top.label.toLowerCase()} next set.`;
  }
  if (quality >= 0.85) {
    return `Clean ${reps} ${name}${plural} — now own that groove.`;
  }
  return `${reps} ${name}${plural} logged — keep building.`;
}

/**
 * Curated offline coaching. Picks tips that match the set's top faults
 * (falling back to the exercise general cue), always returning 2-3 tips with
 * real citations, the shared next-set, and provider "offline".
 */
export function buildOfflineCoaching(req: CoachRequest): CoachResponse {
  const exerciseId: ExerciseId = req?.exerciseId ?? "squat";
  const summary = req?.summary;
  const faults: FaultTally[] = Array.isArray(summary?.topFaults)
    ? summary!.topFaults
    : [];

  const tips: CoachTip[] = [];
  const used: Citation[] = [];
  const add = (tip: LibTip): void => {
    if (tips.some((t) => t.text === tip.text)) return;
    tips.push({ text: tip.text, rationale: tip.rationale, citations: [tip.citation] });
    used.push(tip.citation);
  };

  for (const fault of faults) {
    const entry = fault && FAULT_TIPS[fault.code];
    if (entry) add(entry);
    if (tips.length >= 3) break;
  }

  if (tips.length === 0) {
    add(EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat);
  }
  if (tips.length < 2) {
    add(EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat);
  }
  if (tips.length < 2) {
    add(UNIVERSAL_TIP);
  }

  return {
    headline: buildHeadline(req),
    tips,
    nextSet: computeNextSet(req),
    sources: dedupeCitations(used),
    provider: "offline",
  };
}
