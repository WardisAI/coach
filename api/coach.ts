/**
 * Vercel Node serverless function: POST /api/coach.
 *
 * SELF-CONTAINED ON PURPOSE. Vercel compiles each /api/*.ts to ESM and does not
 * reliably bundle relative imports (a "_core" file + cross-dir ../src imports
 * fail at runtime with ERR_MODULE_NOT_FOUND). So everything the function needs
 * — the You.com pipeline, optional Claude synthesis, and the cited offline
 * fallback — lives in this one file with zero local imports.
 *
 * The browser keeps its own copy of the offline library in
 * src/lib/coach/fallbackTips.ts (that file is the canonical source; keep the
 * curated tips here in sync if you edit them). `runCoach` is also exported so
 * the Vite dev middleware can mirror this endpoint without `vercel dev`.
 *
 * runCoach() NEVER throws: any failure (missing key, bad network, malformed
 * upstream JSON) returns the curated offline coaching so the client always
 * gets a usable, cited response.
 */

// ---------------------------------------------------------------- shared types
type ExerciseId = "squat" | "pushup" | "jumping-jack";
type Severity = "info" | "warn" | "error";
interface FaultTally {
  code: string;
  label: string;
  count: number;
  severity: Severity;
}
interface SetSummary {
  exerciseId: ExerciseId;
  reps: number;
  durationMs: number;
  avgTempoMs: number;
  avgQuality: number;
  topFaults: FaultTally[];
  repQualities: number[];
}
interface Citation {
  title: string;
  url: string;
  source?: string;
  snippet?: string;
}
interface CoachTip {
  text: string;
  rationale?: string;
  citations: Citation[];
}
interface NextSetPrescription {
  targetReps: number;
  tempo?: string;
  focus: string;
  rationale?: string;
}
interface CoachRequest {
  exerciseId: ExerciseId;
  summary: SetSummary;
  history?: SetSummary[];
  goal?: string;
}
type CoachProvider = "you.com" | "you.com+claude" | "offline";
interface CoachResponse {
  headline: string;
  tips: CoachTip[];
  nextSet: NextSetPrescription;
  sources: Citation[];
  provider: CoachProvider;
}
type Env = Record<string, string | undefined>;

// =================================================== curated offline library ==
// (kept in sync with src/lib/coach/fallbackTips.ts — the canonical copy)
interface LibTip {
  text: string;
  rationale: string;
  citation: Citation;
}

const ACE_LIBRARY = "https://www.acefitness.org/resources/everyone/exercise-library/";
const NSCA_ARTICLES = "https://www.nsca.com/education/articles/";
const STRONGER_BY_SCIENCE = "https://www.strongerbyscience.com";
const NHS_EXERCISE = "https://www.nhs.uk/live-well/exercise/";
const MAYO_FITNESS = "https://www.mayoclinic.org/healthy-lifestyle/fitness";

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

const DEFAULT_TARGET: Record<ExerciseId, number> = { squat: 10, pushup: 10, "jumping-jack": 20 };

function defaultTarget(exerciseId: ExerciseId | undefined): number {
  return (exerciseId && DEFAULT_TARGET[exerciseId]) || 10;
}
function exerciseLabel(exerciseId: ExerciseId | undefined): string {
  switch (exerciseId) {
    case "pushup":
      return "push-up";
    case "jumping-jack":
      return "jumping jack";
    default:
      return "squat";
  }
}

function dedupeCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const c of citations) {
    if (!c || typeof c.url !== "string" || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}
function cueForFault(code: string): { text: string; rationale: string } | undefined {
  const e = FAULT_TIPS[code];
  return e ? { text: e.text, rationale: e.rationale } : undefined;
}
function generalCue(exerciseId: ExerciseId): { text: string; rationale: string } {
  const e = EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat;
  return { text: e.text, rationale: e.rationale };
}

function computeNextSet(req: CoachRequest): NextSetPrescription {
  const summary = req?.summary;
  const reps = Math.max(0, Math.floor(Number(summary?.reps) || 0));
  const avgQuality = Number(summary?.avgQuality) || 0;
  const exerciseId = req?.exerciseId;
  const top = summary?.topFaults?.[0];

  if (top && top.code === "shallow-depth") {
    return {
      targetReps: Math.max(6, reps),
      tempo: "3s down · 1s pause · drive up",
      focus: "depth",
      rationale:
        "Shallow reps were the most common fault — slow the descent and own the bottom before chasing reps.",
    };
  }
  const target = defaultTarget(exerciseId);
  if (avgQuality >= 0.8 && reps >= target - 2) {
    return {
      targetReps: Math.max(1, reps + 2),
      focus: "add a rep, keep the quality",
      rationale: "Clean, near-target set — nudge the volume up while your form is holding.",
    };
  }
  return {
    targetReps: Math.max(5, reps),
    focus: top ? top.label : "consistency",
    rationale: top
      ? `Lock in ${top.label.toLowerCase()} before adding load or reps.`
      : "Repeat the set and groove the pattern.",
  };
}

function buildHeadline(req: CoachRequest): string {
  const summary = req?.summary;
  const reps = Math.max(0, Math.floor(Number(summary?.reps) || 0));
  const quality = Number(summary?.avgQuality) || 0;
  const top = summary?.topFaults?.[0];
  const name = exerciseLabel(req?.exerciseId);
  const plural = reps === 1 ? "" : "s";
  if (reps === 0) return `No clean reps logged — reset and try a slower ${name}.`;
  if (top) return `${reps} ${name}${plural} in — tighten up ${top.label.toLowerCase()} next set.`;
  if (quality >= 0.85) return `Clean ${reps} ${name}${plural} — now own that groove.`;
  return `${reps} ${name}${plural} logged — keep building.`;
}

function buildOfflineCoaching(req: CoachRequest): CoachResponse {
  const exerciseId: ExerciseId = req?.exerciseId ?? "squat";
  const faults: FaultTally[] = Array.isArray(req?.summary?.topFaults) ? req.summary.topFaults : [];
  const tips: CoachTip[] = [];
  const used: Citation[] = [];
  const add = (tip: LibTip): void => {
    if (tips.some((t) => t.text === tip.text)) return;
    tips.push({ text: tip.text, rationale: tip.rationale, citations: [tip.citation] });
    used.push(tip.citation);
  };
  for (const fault of faults) {
    const e = fault && FAULT_TIPS[fault.code];
    if (e) add(e);
    if (tips.length >= 3) break;
  }
  if (tips.length === 0) add(EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat);
  if (tips.length < 2) add(EXERCISE_TIPS[exerciseId] ?? EXERCISE_TIPS.squat);
  if (tips.length < 2) add(UNIVERSAL_TIP);
  return {
    headline: buildHeadline(req),
    tips,
    nextSet: computeNextSet(req),
    sources: dedupeCitations(used),
    provider: "offline",
  };
}

// ===================================================== You.com Search API ====
const FAULT_QUERY: Record<string, string> = {
  "shallow-depth": "proper squat depth how to squat to parallel below parallel technique cue",
  "excessive-lean": "squat forward torso lean fix keep chest up core bracing technique",
  "knee-valgus": "knee valgus knees caving in squat fix glute strength cue technique",
  "hip-sag": "push up hips sagging core brace plank straight body alignment fix",
  "hip-pike": "push up hips piking too high straight plank body alignment fix",
  "low-arms": "jumping jacks full range of motion arms overhead correct form",
  "narrow-stance": "squat stance width foot placement shoulder width correct technique",
};
const EXERCISE_QUERY: Record<ExerciseId, string> = {
  squat: "proper bodyweight squat technique form cues strength training",
  pushup: "proper push up technique form cues strength training",
  "jumping-jack": "proper jumping jack technique full range of motion correct form",
};

function buildQuery(req: CoachRequest): string {
  const code = req?.summary?.topFaults?.[0]?.code;
  if (code && FAULT_QUERY[code]) return FAULT_QUERY[code];
  const ex = req?.exerciseId;
  return (ex && EXERCISE_QUERY[ex]) || "strength training exercise correct technique form cues";
}
function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

interface YouHit {
  title?: string;
  url?: string;
  snippets?: string[];
  description?: string;
}

async function youSearch(query: string, apiKey: string): Promise<Citation[]> {
  const url = `https://api.ydc-index.io/search?query=${encodeURIComponent(query)}&num_web_results=6`;
  const res = await fetch(url, { headers: { "X-API-Key": apiKey } });
  if (!res.ok) return [];
  const data = (await res.json()) as { hits?: YouHit[] };
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const citations: Citation[] = [];
  for (const hit of hits.slice(0, 6)) {
    if (!hit || typeof hit.url !== "string" || !hit.url) continue;
    const title = typeof hit.title === "string" && hit.title ? hit.title : hit.url;
    const fromSnippets =
      Array.isArray(hit.snippets) && hit.snippets.find((s) => typeof s === "string" && s.trim().length > 0);
    const snippet =
      (typeof fromSnippets === "string" && fromSnippets) ||
      (typeof hit.description === "string" && hit.description ? hit.description : undefined);
    citations.push({ title, url: hit.url, source: hostname(hit.url), snippet: snippet || undefined });
  }
  return dedupeCitations(citations);
}

// ====================================================== Claude synthesis =====
function describeSet(req: CoachRequest): string {
  const s = req?.summary;
  const lines: string[] = [];
  lines.push(`Exercise: ${req?.exerciseId ?? "unknown"}`);
  lines.push(`Reps completed: ${Number(s?.reps) || 0}`);
  lines.push(`Average rep quality: ${(Number(s?.avgQuality) || 0).toFixed(2)} (0 = poor, 1 = textbook)`);
  if (s?.avgTempoMs) lines.push(`Average rep tempo: ${(s.avgTempoMs / 1000).toFixed(1)}s`);
  const faults = Array.isArray(s?.topFaults) ? s!.topFaults : [];
  if (faults.length) {
    lines.push(
      `Top faults (most frequent first): ${faults.map((f) => `${f.label} [${f.code}] x${f.count}`).join(", ")}`,
    );
  } else {
    lines.push("No major form faults were flagged this set.");
  }
  if (req?.goal) lines.push(`Athlete goal: ${req.goal}`);
  return lines.join("\n");
}

function parseJsonLoose(text: string): Record<string, unknown> | null {
  if (!text) return null;
  let s = text.trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  const candidates = [start !== -1 && end !== -1 && end > start ? s.slice(start, end + 1) : null, s];
  for (const c of candidates) {
    if (!c) continue;
    try {
      return JSON.parse(c) as Record<string, unknown>;
    } catch {
      /* next */
    }
  }
  return null;
}

async function synthesizeWithClaude(
  req: CoachRequest,
  citations: Citation[],
  env: Env,
): Promise<CoachResponse | null> {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const model = env.ANTHROPIC_MODEL || "claude-opus-4-8";
  const sourcesBlock = citations
    .map((c, i) => `[${i}] ${c.title} (${c.url})\n${c.snippet ?? "(no snippet)"}`)
    .join("\n\n");
  const system =
    "You are a precise, encouraging strength and conditioning coach. " +
    "You are given a summary of one set an athlete just performed and a list " +
    "of numbered web sources retrieved for their main form fault. Write " +
    "specific, actionable coaching grounded ONLY in those sources. " +
    "Respond with STRICT JSON ONLY — no prose, no markdown, no code fences. " +
    'Schema: {"headline": string, "tips": [{"text": string, "rationale": string, ' +
    '"citationIndexes": number[]}] (2 to 3 items), ' +
    '"nextSet": {"targetReps": number, "tempo": string, "focus": string, "rationale": string}}.';
  const user = `SET SUMMARY:\n${describeSet(req)}\n\nNUMBERED SOURCES:\n${sourcesBlock}\n\nReturn the JSON object now.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 1024, system, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  const text = (Array.isArray(data?.content) ? data.content : [])
    .map((b) => (typeof b?.text === "string" ? b.text : ""))
    .join("");
  const parsed = parseJsonLoose(text);
  if (!parsed) return null;

  const rawTips = Array.isArray(parsed.tips) ? (parsed.tips as Record<string, unknown>[]) : [];
  const tips: CoachTip[] = [];
  for (const t of rawTips) {
    const txt = typeof t.text === "string" ? t.text.trim() : "";
    if (!txt) continue;
    const indexes = Array.isArray(t.citationIndexes) ? (t.citationIndexes as number[]) : [];
    const cites = indexes.map((i) => citations[i]).filter((c): c is Citation => !!c);
    tips.push({
      text: txt,
      rationale: typeof t.rationale === "string" && t.rationale.trim() ? t.rationale.trim() : undefined,
      citations: cites.length ? dedupeCitations(cites) : citations.slice(0, 1),
    });
    if (tips.length >= 3) break;
  }
  if (tips.length === 0) return null;

  const fallbackNext = computeNextSet(req);
  const ns = (parsed.nextSet ?? {}) as Record<string, unknown>;
  const nextSet: NextSetPrescription = {
    targetReps:
      typeof ns.targetReps === "number" && ns.targetReps >= 1 ? Math.round(ns.targetReps) : fallbackNext.targetReps,
    tempo: typeof ns.tempo === "string" && ns.tempo.trim() ? ns.tempo.trim() : fallbackNext.tempo,
    focus: typeof ns.focus === "string" && ns.focus.trim() ? ns.focus.trim() : fallbackNext.focus,
    rationale:
      typeof ns.rationale === "string" && ns.rationale.trim() ? ns.rationale.trim() : fallbackNext.rationale,
  };
  const headline =
    typeof parsed.headline === "string" && parsed.headline.trim() ? parsed.headline.trim() : buildHeadline(req);
  return {
    headline,
    tips,
    nextSet,
    sources: dedupeCitations(tips.flatMap((t) => t.citations)),
    provider: "you.com+claude",
  };
}

// ================================================== You.com-only synthesis ===
function synthesizeFromYou(req: CoachRequest, citations: Citation[]): CoachResponse {
  const faults = Array.isArray(req?.summary?.topFaults) ? req.summary.topFaults : [];
  const tips: CoachTip[] = [];
  const used = new Set<string>();
  const pick = (): Citation | undefined => {
    for (const c of citations) {
      if (!used.has(c.url)) {
        used.add(c.url);
        return c;
      }
    }
    return citations[0];
  };
  const addCue = (cue: { text: string; rationale: string }): void => {
    if (tips.some((t) => t.text === cue.text)) return;
    const cite = pick();
    tips.push({ text: cue.text, rationale: cue.rationale, citations: cite ? [cite] : [] });
  };
  for (const fault of faults) {
    const cue = fault && cueForFault(fault.code);
    if (cue) addCue(cue);
    if (tips.length >= 3) break;
  }
  if (tips.length === 0) addCue(generalCue(req?.exerciseId ?? "squat"));
  if (tips.length < 2) addCue(generalCue(req?.exerciseId ?? "squat"));
  return {
    headline: buildHeadline(req),
    tips,
    sources: dedupeCitations(citations).slice(0, 6),
    nextSet: computeNextSet(req),
    provider: "you.com",
  };
}

// ============================================================= entry point ===
export async function runCoach(req: CoachRequest, env: Env): Promise<CoachResponse> {
  try {
    if (!req || !req.summary || !req.exerciseId) return buildOfflineCoaching(req);
    const apiKey = env?.YDC_API_KEY;
    if (!apiKey) return buildOfflineCoaching(req);
    const citations = await youSearch(buildQuery(req), apiKey);
    if (!citations.length) return buildOfflineCoaching(req);
    if (env?.ANTHROPIC_API_KEY) {
      const synthesized = await synthesizeWithClaude(req, citations, env);
      if (synthesized) return synthesized;
    }
    return synthesizeFromYou(req, citations);
  } catch {
    return buildOfflineCoaching(req);
  }
}

// ======================================================= Vercel HTTP handler =
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST only" });
    return;
  }
  try {
    const raw = req.body;
    let body: unknown;
    if (typeof raw === "string") {
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }
    } else {
      body = raw || {};
    }
    res.status(200).json(await runCoach(body as CoachRequest, process.env));
  } catch {
    res.status(200).json(await runCoach({} as CoachRequest, {}));
  }
}
