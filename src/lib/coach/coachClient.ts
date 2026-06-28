/**
 * Browser-side coach client. Calls POST /api/coach and, on any failure
 * (network error, non-2xx, ~12s timeout, or a body missing tips), falls back
 * to the curated offline coaching. It never throws.
 */
import type { CoachRequest, CoachResponse } from "./types";
import { buildOfflineCoaching } from "./fallbackTips";

const REQUEST_TIMEOUT_MS = 12_000;

export async function getCoaching(req: CoachRequest): Promise<CoachResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch("/api/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
      signal: controller.signal,
    });
    if (!res.ok) return buildOfflineCoaching(req);

    const data = (await res.json()) as Partial<CoachResponse> | null;
    if (!data || !Array.isArray(data.tips) || data.tips.length === 0) {
      return buildOfflineCoaching(req);
    }
    return data as CoachResponse;
  } catch {
    return buildOfflineCoaching(req);
  } finally {
    clearTimeout(timer);
  }
}
