/**
 * Vercel Node serverless handler for POST /api/coach.
 *
 * Loosely typed on purpose: this file is bundled by Vercel and excluded from
 * the app tsconfig, so we don't pull in @vercel/node types. It stays
 * dependency-free and relies on the Node 18+ global fetch inside runCoach().
 *
 * It always answers 200 with a usable body — even on a parse/handler error it
 * falls back to runCoach({}, {}) so the client never has to handle a 5xx.
 */
import { runCoach } from "./_coach-core";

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
    const out = await runCoach(body as never, process.env);
    res.status(200).json(out);
  } catch {
    // Last-resort: still return a usable (offline) coaching body.
    res.status(200).json(await runCoach({} as never, {}));
  }
}
