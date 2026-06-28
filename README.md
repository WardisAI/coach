# Coach

A live, in-browser AI rep counter that coaches your next set with cited exercise science.

Point your webcam at yourself, pick squats, push-ups, or jumping jacks, and Coach counts your reps in real time — pose detection runs entirely in the browser, no GPU and no video ever leaves your machine. When you finish a set, an agent queries the [You.com](https://you.com) Search API for real exercise-science guidance, attaches the sources, and prescribes your next set.

> Built for the Sports Arena track. The research loop runs on You.com.

## The demo

Do a set of squats on camera. The counter ticks each rep, the skeleton tracks your joints, and live form cues fire when your depth gets shallow or your chest drops. Hit your target and the coach panel pulls cited tips ("sink to parallel — partial reps build less strength") and hands you a tuned next set: fewer reps, a 3-second descent, a pause at the bottom.

## How it works

```
webcam ──▶ MediaPipe PoseLandmarker ──▶ per-exercise state machine ──▶ rep + form flags
 (browser)      33 landmarks, world coords     hysteresis + One-Euro smoothing

end of set ──▶ /api/coach ──▶ You.com Search API ──▶ cited tips + next-set prescription
                              (+ optional Claude synthesis)
```

- **Pose** — [`@mediapipe/tasks-vision`](https://developers.google.com/mediapipe) PoseLandmarker, VIDEO mode, GPU with CPU fallback. World landmarks give scale-invariant joint angles.
- **Rep counting** — each exercise is a finite-state machine over a primary joint angle (knee for squats, elbow for push-ups, an arms-up + legs-open signal for jacks), with two-threshold hysteresis and a [One-Euro filter](https://gery.casiez.net/1euro/) so jitter never double-counts. A rep only counts on a full bottom→top transition after a valid bottom was reached.
- **Form analysis** — per-rep metrics (depth, torso lean, body-line straightness) drive flags like `shallow-depth`, `excessive-lean`, `hip-sag`.
- **Coaching** — a serverless function builds a query from your faults, hits You.com for sources, and (if an Anthropic key is present) uses Claude to synthesize the evidence into crisp cues. No keys? It falls back to a curated library of cited tips, so the demo never dies.

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173
```

The dev server mirrors the `/api/coach` serverless function via Vite middleware, so the full coaching loop works with `npm run dev` alone.

Add keys in a `.env` (see `.env.example`) for live citations:

```
YDC_API_KEY=...        # You.com Search API — powers the cited tips
ANTHROPIC_API_KEY=...   # optional — Claude synthesizes the evidence into cues
```

Without `YDC_API_KEY`, coaching uses the built-in cited-tips fallback. Rep counting and form analysis never need a key — they run fully offline in the browser.

## Verify it works

```bash
npx tsx scripts/verify-engines.ts   # feeds synthetic kinematics through the real engines
npm run build                        # typecheck + production build
```

`verify-engines.ts` asserts the state machines count exactly: 5 synthetic squats → 5 reps, empty frames → 0 reps, no phantom counts.

## Deploy

```bash
vercel --yes --prod
```

Then set `YDC_API_KEY` (and optionally `ANTHROPIC_API_KEY`) in the Vercel project's environment variables. `/api/coach` is a Node serverless function; the rest is a static Vite build. `.env*` is gitignored and `.vercelignore`-d so local keys never ship.

## Tech

Vite · React · TypeScript · MediaPipe Tasks Vision · framer-motion · Vercel serverless · You.com Search API · Anthropic (optional)

## Notes & limits

- Best results: full body in frame, decent light. Squats and push-ups read cleaner side-on; jumping jacks front-on.
- Form heuristics are coaching aids, not medical/biomechanical ground truth.
- The model (~10 MB) loads from a CDN on first run, then caches. For a stage demo on flaky wifi, vendor the wasm + `.task` locally first.
