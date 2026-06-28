/**
 * Deterministic verification of the rep-counting engines using SYNTHETIC pose
 * kinematics — no webcam required. We build 33-landmark PoseFrames whose joint
 * angles trace a real movement and assert the engines count the reps we fed.
 *
 * Run: npx tsx scripts/verify-engines.ts
 */
import { createEngine } from "../src/lib/exercises/index";
import { PL } from "../src/lib/pose/types";
import type { Landmark, PoseFrame } from "../src/lib/pose/types";
import type { ExerciseId, RepEvent } from "../src/lib/exercises/types";

function blankLandmarks(): Landmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
}

function set(arr: Landmark[], idx: number, x: number, y: number, z: number) {
  arr[idx] = { x, y, z, visibility: 1 };
}

/** A world+image frame from a partial joint spec (front-facing skeleton). */
function frame(
  spec: { idx: number; x: number; y: number; z: number }[],
  t: number,
): PoseFrame {
  const world = blankLandmarks();
  for (const s of spec) set(world, s.idx, s.x, s.y, s.z);
  // image space: shift into [0,1]-ish, keep relative geometry, full visibility.
  const image = world.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z, visibility: 1 }));
  return { landmarks: image, worldLandmarks: world, timestampMs: t };
}

// ---- SQUAT: bend knees in the sagittal (y-z) plane; kneeZ sweeps depth -------
function squatFrame(kneeZ: number, t: number): PoseFrame {
  const HX = 0.1; // left/right half-width
  return frame(
    [
      { idx: PL.LEFT_SHOULDER, x: -HX, y: -0.5, z: 0 },
      { idx: PL.RIGHT_SHOULDER, x: HX, y: -0.5, z: 0 },
      { idx: PL.LEFT_HIP, x: -HX, y: 0, z: 0 },
      { idx: PL.RIGHT_HIP, x: HX, y: 0, z: 0 },
      { idx: PL.LEFT_KNEE, x: -HX, y: 0.45, z: kneeZ },
      { idx: PL.RIGHT_KNEE, x: HX, y: 0.45, z: kneeZ },
      { idx: PL.LEFT_ANKLE, x: -HX, y: 0.9, z: 0 },
      { idx: PL.RIGHT_ANKLE, x: HX, y: 0.9, z: 0 },
      { idx: PL.NOSE, x: 0, y: -0.7, z: 0 },
    ],
    t,
  );
}

// ---- PUSH-UP: horizontal body, elbow bends in the x-? plane ------------------
function pushupFrame(elbowDrop: number, t: number): PoseFrame {
  // Body laid out along x (head -x, feet +x), "down" = chest toward +y.
  // Shoulder, elbow, wrist form the bending arm; elbowDrop pulls elbow to +y.
  return frame(
    [
      { idx: PL.LEFT_SHOULDER, x: -0.1, y: 0, z: 0 },
      { idx: PL.RIGHT_SHOULDER, x: -0.1, y: 0, z: 0.02 },
      { idx: PL.LEFT_ELBOW, x: -0.1, y: elbowDrop, z: 0.25 },
      { idx: PL.RIGHT_ELBOW, x: -0.1, y: elbowDrop, z: 0.27 },
      { idx: PL.LEFT_WRIST, x: -0.1, y: 0, z: 0.5 },
      { idx: PL.RIGHT_WRIST, x: -0.1, y: 0, z: 0.52 },
      { idx: PL.LEFT_HIP, x: 0.4, y: 0, z: 0 },
      { idx: PL.RIGHT_HIP, x: 0.4, y: 0, z: 0.02 },
      { idx: PL.LEFT_ANKLE, x: 0.9, y: 0, z: 0 },
      { idx: PL.RIGHT_ANKLE, x: 0.9, y: 0, z: 0.02 },
      { idx: PL.NOSE, x: -0.3, y: 0, z: 0 },
    ],
    t,
  );
}

// ---- JUMPING JACK: front view; arms up/down + ankle spread (image y-down) ----
function jackFrame(open: boolean, t: number): PoseFrame {
  const world = blankLandmarks();
  const spread = open ? 0.45 : 0.08; // ankle half-spread
  const wristY = open ? -0.85 : 0.35; // up (above shoulders) vs down
  const pts: [number, number, number, number][] = [
    [PL.LEFT_SHOULDER, -0.18, -0.4, 0],
    [PL.RIGHT_SHOULDER, 0.18, -0.4, 0],
    [PL.NOSE, 0, -0.62, 0],
    [PL.LEFT_WRIST, -0.25, wristY, 0],
    [PL.RIGHT_WRIST, 0.25, wristY, 0],
    [PL.LEFT_HIP, -0.12, 0.1, 0],
    [PL.RIGHT_HIP, 0.12, 0.1, 0],
    [PL.LEFT_ANKLE, -spread, 0.9, 0],
    [PL.RIGHT_ANKLE, spread, 0.9, 0],
  ];
  for (const [idx, x, y, z] of pts) set(world, idx, x, y, z);
  const image = world.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z, visibility: 1 }));
  return { landmarks: image, worldLandmarks: world, timestampMs: t };
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** Feed a generator of frames into an engine and tally completed reps. */
function run(id: ExerciseId, frames: PoseFrame[]): RepEvent[] {
  const engine = createEngine(id);
  engine.reset();
  const reps: RepEvent[] = [];
  for (const f of frames) {
    const rep = engine.update(f);
    if (rep) reps.push(rep);
  }
  return reps;
}

function buildSquatFrames(nReps: number): PoseFrame[] {
  const frames: PoseFrame[] = [];
  let t = 0;
  const TOP = 0.04; // ~170 deg
  const BOTTOM = 0.54; // ~80 deg
  const STEP = 33;
  // settle at top first so the "seen top" gate arms
  for (let i = 0; i < 8; i++) frames.push(squatFrame(TOP, (t += STEP)));
  for (let r = 0; r < nReps; r++) {
    for (let i = 0; i <= 10; i++) frames.push(squatFrame(lerp(TOP, BOTTOM, i / 10), (t += STEP)));
    for (let i = 0; i <= 10; i++) frames.push(squatFrame(lerp(BOTTOM, TOP, i / 10), (t += STEP)));
  }
  return frames;
}

function buildPushupFrames(nReps: number): PoseFrame[] {
  const frames: PoseFrame[] = [];
  let t = 0;
  const TOP = 0; // straight arm (~180)
  const BOTTOM = 0.25; // deep bend
  const STEP = 33;
  for (let i = 0; i < 8; i++) frames.push(pushupFrame(TOP, (t += STEP)));
  for (let r = 0; r < nReps; r++) {
    for (let i = 0; i <= 10; i++) frames.push(pushupFrame(lerp(TOP, BOTTOM, i / 10), (t += STEP)));
    for (let i = 0; i <= 10; i++) frames.push(pushupFrame(lerp(BOTTOM, TOP, i / 10), (t += STEP)));
  }
  return frames;
}

function buildJackFrames(nReps: number): PoseFrame[] {
  const frames: PoseFrame[] = [];
  let t = 0;
  const STEP = 40;
  for (let i = 0; i < 8; i++) frames.push(jackFrame(false, (t += STEP)));
  for (let r = 0; r < nReps; r++) {
    for (let i = 0; i < 6; i++) frames.push(jackFrame(true, (t += STEP)));
    for (let i = 0; i < 6; i++) frames.push(jackFrame(false, (t += STEP)));
  }
  return frames;
}

let failures = 0;
function check(name: string, got: number, want: number, tol = 0) {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) failures++;
  const pad = name.padEnd(28);
  console.log(`${ok ? "PASS" : "FAIL"}  ${pad} counted ${got} / expected ${want}${tol ? ` (±${tol})` : ""}`);
}

console.log("— Synthetic rep-count verification —\n");

const squat = run("squat", buildSquatFrames(5));
check("squat: 5 reps", squat.length, 5, 1);
console.log(
  `       squat min-knee metric on rep1: ${squat[0]?.metrics?.minKneeAngle?.toFixed(1) ?? "n/a"} deg, quality ${squat[0]?.quality?.toFixed(2) ?? "n/a"}`,
);

const push = run("pushup", buildPushupFrames(4));
check("pushup: 4 reps", push.length, 4, 1);

const jack = run("jumping-jack", buildJackFrames(6));
check("jumping-jack: 6 reps", jack.length, 6, 1);

// no-pose frames must NOT count
const noPose = run("squat", Array.from({ length: 30 }, (_, i) => ({ landmarks: [], worldLandmarks: [], timestampMs: i * 33 })));
check("squat: empty frames", noPose.length, 0, 0);

console.log(`\n${failures === 0 ? "ALL ENGINE CHECKS PASSED ✓" : `${failures} CHECK(S) FAILED ✗`}`);
process.exit(failures === 0 ? 0 : 1);
