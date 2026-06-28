/**
 * Coach core — the real You.com-powered research + synthesis pipeline.
 *
 * runCoach() is wrapped so it NEVER throws: on any failure (missing key, bad
 * network, malformed upstream JSON, parse error) it returns the curated
 * offline coaching so the client always gets a usable, cited response.
 *
 * Pipeline:
 *   1. Build a focused query from the exercise + its top fault.
 *   2. You.com Search API -> Citation[] (the sponsor integration).
 *   3a. If ANTHROPIC_API_KEY: Claude synthesises the snippets into strict-JSON
 *       tips with citation indexes  (provider "you.com+claude").
 *   3b. Else: derive cues from the top faults and attach You.com citations
 *       (provider "you.com").
 *   4. Shared next-set heuristic from fallbackTips.
 *
 * This file lives under /api and is bundled by Vercel (not part of the app
 * tsconfig). The leading underscore keeps Vercel from routing it directly.
 */
import type {
  Citation,
  CoachRequest,
  CoachResponse,
  CoachTip,
  NextSetPrescription,
} from "../src/lib/coach/types";
import type { ExerciseId } from "../src/lib/exercises/types";
import {
  buildHeadline,
  buildOfflineCoaching,
  computeNextSet,
  cueForFault,
  dedupeCitations,
  generalCue,
} from "../src/lib/coach/fallbackTips";

type Env = Record<string, string | undefined>;

// --- Query building -------------------------------------------------------
const FAULT_QUERY: Record<string, string> = {
  "shallow-depth":
    "proper squat depth how to squat to parallel below parallel technique cue",
  "excessive-lean":
    "squat forward torso lean fix keep chest up core bracing technique",
  "knee-valgus":
    "knee valgus knees caving in squat fix glute strength cue technique",
  "hip-sag":
    "push up hips sagging core brace plank straight body alignment fix",
  "hip-pike":
    "push up hips piking too high straight plank body alignment fix",
  "low-arms":
    "jumping jacks full range of motion arms overhead correct form",
  "narrow-stance":
    "squat stance width foot placement shoulder width correct technique",
};

const EXERCISE_QUERY: Record<ExerciseId, string> = {
  squat: "proper bodyweight squat technique form cues strength training",
  pushup: "proper push up technique form cues strength training",
  "jumping-jack":
    "proper jumping jack technique full range of motion correct form",
};

function buildQuery(req: CoachRequest): string {
  const code = req?.summary?.topFaults?.[0]?.code;
  if (code && FAULT_QUERY[code]) return FAULT_QUERY[code];
  const ex = req?.exerciseId;
  return (
    (ex && EXERCISE_QUERY[ex]) ||
    "strength training exercise correct technique form cues"
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// --- You.com Search API ---------------------------------------------------
interface YouHit {
  title?: string;
  url?: string;
  snippets?: string[];
  description?: string;
}
interface YouSearchResponse {
  hits?: YouHit[];
}

async function youSearch(query: string, apiKey: string): Promise<Citation[]> {
  const url = `https://api.ydc-index.io/search?query=${encodeURIComponent(
    query,
  )}&num_web_results=6`;
  const res = await fetch(url, { headers: { "X-API-Key": apiKey } });
  if (!res.ok) return [];

  const data = (await res.json()) as YouSearchResponse;
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const citations: Citation[] = [];

  for (const hit of hits.slice(0, 6)) {
    if (!hit || typeof hit.url !== "string" || !hit.url) continue;
    const title =
      typeof hit.title === "string" && hit.title ? hit.title : hit.url;
    const fromSnippets =
      Array.isArray(hit.snippets) &&
      hit.snippets.find((s) => typeof s === "string" && s.trim().length > 0);
    const snippet =
      (typeof fromSnippets === "string" && fromSnippets) ||
      (typeof hit.description === "string" && hit.description
        ? hit.description
        : undefined);
    citations.push({
      title,
      url: hit.url,
      source: hostname(hit.url),
      snippet: snippet || undefined,
    });
  }
  return dedupeCitations(citations);
}

// --- Claude synthesis -----------------------------------------------------
interface SynthTip {
  text?: string;
  rationale?: string;
  citationIndexes?: number[];
}
interface SynthOut {
  headline?: string;
  tips?: SynthTip[];
  nextSet?: {
    targetReps?: number;
    tempo?: string;
    focus?: string;
    rationale?: string;
  };
}
interface AnthropicResponse {
  content?: Array<{ type?: string; text?: string }>;
}

function describeSet(req: CoachRequest): string {
  const s = req?.summary;
  const lines: string[] = [];
  lines.push(`Exercise: ${req?.exerciseId ?? "unknown"}`);
  lines.push(`Reps completed: ${Number(s?.reps) || 0}`);
  lines.push(
    `Average rep quality: ${(Number(s?.avgQuality) || 0).toFixed(
      2,
    )} (0 = poor, 1 = textbook)`,
  );
  if (s?.avgTempoMs) {
    lines.push(`Average rep tempo: ${(s.avgTempoMs / 1000).toFixed(1)}s`);
  }
  const faults = Array.isArray(s?.topFaults) ? s!.topFaults : [];
  if (faults.length) {
    lines.push(
      `Top faults (most frequent first): ${faults
        .map((f) => `${f.label} [${f.code}] x${f.count}`)
        .join(", ")}`,
    );
  } else {
    lines.push("No major form faults were flagged this set.");
  }
  if (req?.goal) lines.push(`Athlete goal: ${req.goal}`);
  return lines.join("\n");
}

function parseJsonLoose(text: string): SynthOut | null {
  if (!text) return null;
  let s = text.trim();
  // strip a leading ```json / ``` fence and a trailing fence
  s = s
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  const candidates = [
    start !== -1 && end !== -1 && end > start ? s.slice(start, end + 1) : null,
    s,
  ];
  for (const c of candidates) {
    if (!c) continue;
    try {
      return JSON.parse(c) as SynthOut;
    } catch {
      /* try next candidate */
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
    .map(
      (c, i) =>
        `[${i}] ${c.title} (${c.url})\n${c.snippet ?? "(no snippet)"}`,
    )
    .join("\n\n");

  const system =
    "You are a precise, encouraging strength and conditioning coach. " +
    "You are given a summary of one set an athlete just performed and a list " +
    "of numbered web sources retrieved for their main form fault. Write " +
    "specific, actionable coaching grounded ONLY in those sources. " +
    "Respond with STRICT JSON ONLY — no prose, no markdown, no code fences. " +
    'Schema: {"headline": string (one encouraging, specific line), ' +
    '"tips": [{"text": string (one actionable sentence the lifter can do ' +
    'next set), "rationale": string (brief why), "citationIndexes": ' +
    "number[] (indexes into the numbered sources that back this tip)}] " +
    "(2 to 3 items), " +
    '"nextSet": {"targetReps": number, "tempo": string, "focus": string, ' +
    '"rationale": string}}.';

  const user =
    `SET SUMMARY:\n${describeSet(req)}\n\n` +
    `NUMBERED SOURCES:\n${sourcesBlock}\n\n` +
    "Return the JSON object now.";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as AnthropicResponse;
  const text = (Array.isArray(data?.content) ? data.content : [])
    .map((b) => (typeof b?.text === "string" ? b.text : ""))
    .join("");
  const parsed = parseJsonLoose(text);
  if (!parsed) return null;

  const tips: CoachTip[] = [];
  for (const t of Array.isArray(parsed.tips) ? parsed.tips : []) {
    if (!t || typeof t.text !== "string" || !t.text.trim()) continue;
    const indexes = Array.isArray(t.citationIndexes) ? t.citationIndexes : [];
    const cites = indexes
      .map((i) => citations[i])
      .filter((c): c is Citation => !!c);
    tips.push({
      text: t.text.trim(),
      rationale:
        typeof t.rationale === "string" && t.rationale.trim()
          ? t.rationale.trim()
          : undefined,
      citations: cites.length ? dedupeCitations(cites) : citations.slice(0, 1),
    });
    if (tips.length >= 3) break;
  }
  if (tips.length === 0) return null;

  const fallbackNext = computeNextSet(req);
  const ns = parsed.nextSet;
  const nextSet: NextSetPrescription = {
    targetReps:
      ns && typeof ns.targetReps === "number" && ns.targetReps >= 1
        ? Math.round(ns.targetReps)
        : fallbackNext.targetReps,
    tempo:
      ns && typeof ns.tempo === "string" && ns.tempo.trim()
        ? ns.tempo.trim()
        : fallbackNext.tempo,
    focus:
      ns && typeof ns.focus === "string" && ns.focus.trim()
        ? ns.focus.trim()
        : fallbackNext.focus,
    rationale:
      ns && typeof ns.rationale === "string" && ns.rationale.trim()
        ? ns.rationale.trim()
        : fallbackNext.rationale,
  };

  const headline =
    typeof parsed.headline === "string" && parsed.headline.trim()
      ? parsed.headline.trim()
      : buildHeadline(req);

  return {
    headline,
    tips,
    nextSet,
    sources: dedupeCitations(tips.flatMap((t) => t.citations)),
    provider: "you.com+claude",
  };
}

// --- You.com-only synthesis ----------------------------------------------
function pickCitation(
  citations: Citation[],
  used: Set<string>,
): Citation | undefined {
  for (const c of citations) {
    if (!used.has(c.url)) {
      used.add(c.url);
      return c;
    }
  }
  return citations[0];
}

function synthesizeFromYou(
  req: CoachRequest,
  citations: Citation[],
): CoachResponse {
  const faults = Array.isArray(req?.summary?.topFaults)
    ? req.summary.topFaults
    : [];
  const tips: CoachTip[] = [];
  const used = new Set<string>();

  const addCue = (cue: { text: string; rationale: string }): void => {
    if (tips.some((t) => t.text === cue.text)) return;
    const cite = pickCitation(citations, used);
    tips.push({
      text: cue.text,
      rationale: cue.rationale,
      citations: cite ? [cite] : [],
    });
  };

  for (const fault of faults) {
    const cue = fault && cueForFault(fault.code);
    if (cue) addCue(cue);
    if (tips.length >= 3) break;
  }
  if (tips.length === 0) {
    addCue(generalCue(req?.exerciseId ?? "squat"));
  }
  if (tips.length < 2) {
    addCue(generalCue(req?.exerciseId ?? "squat"));
  }

  return {
    headline: buildHeadline(req),
    tips,
    // surface the full retrieved research set so the UI can show breadth
    sources: dedupeCitations(citations).slice(0, 6),
    nextSet: computeNextSet(req),
    provider: "you.com",
  };
}

// --- Entry point ----------------------------------------------------------
export async function runCoach(
  req: CoachRequest,
  env: Env,
): Promise<CoachResponse> {
  try {
    if (!req || !req.summary || !req.exerciseId) {
      return buildOfflineCoaching(req);
    }
    const apiKey = env?.YDC_API_KEY;
    if (!apiKey) return buildOfflineCoaching(req);

    const citations = await youSearch(buildQuery(req), apiKey);
    // No real sources -> keep promise of >=1 citation per online tip; go offline.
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
