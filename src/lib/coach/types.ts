/**
 * Coach contract — shared by the browser client (coachClient.ts) and the
 * serverless core (api/_coach-core.ts). The request goes out after a set
 * finishes; the response drives the coach panel + the next set's target.
 */
import type { ExerciseId, SetSummary } from "../exercises/types";

export interface Citation {
  title: string;
  url: string;
  /** publication / domain, e.g. "NSCA" or "pubmed.ncbi.nlm.nih.gov" */
  source?: string;
  /** short supporting snippet pulled from the source */
  snippet?: string;
}

export interface CoachTip {
  /** one actionable sentence the lifter can act on next set */
  text: string;
  /** brief why, optional */
  rationale?: string;
  /** sources from You.com backing this tip (>=1 when online) */
  citations: Citation[];
}

export interface NextSetPrescription {
  targetReps: number;
  /** optional tempo prescription, e.g. "3s down · 1s pause · drive up" */
  tempo?: string;
  /** the single thing to focus on next set */
  focus: string;
  rationale?: string;
}

export interface CoachRequest {
  exerciseId: ExerciseId;
  summary: SetSummary;
  /** prior sets this session, oldest first (optional) */
  history?: SetSummary[];
  /** optional free-text user goal, e.g. "build strength" */
  goal?: string;
}

export type CoachProvider = "you.com" | "you.com+claude" | "offline";

export interface CoachResponse {
  /** 1 line: specific + encouraging, e.g. "Clean 10 — now own the bottom." */
  headline: string;
  /** 2-3 cited, actionable tips */
  tips: CoachTip[];
  nextSet: NextSetPrescription;
  /** de-duplicated union of all sources used */
  sources: Citation[];
  /** which path produced this response (for a small badge in the UI) */
  provider: CoachProvider;
}
