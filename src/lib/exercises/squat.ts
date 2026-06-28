/**
 * Squat rep counter + form analysis.
 *
 * Signal: kneeAngle = angle3D(hip, knee, ankle) on the more-visible leg.
 * State machine is a two-threshold hysteresis between a standing "top"
 * (kneeAngle > TOP_ANGLE) and a "bottom" (kneeAngle < BOTTOM_GATE). A rep is
 * counted on the bottom->top transition, and only once a valid bottom has been
 * reached since the last count — so noise near a single threshold can never
 * bounce-count, and a half-detected pose can never produce a phantom rep.
 *
 * Note on thresholds: BOTTOM_GATE (110) is the valid-bottom gate that arms a
 * rep; DEPTH_TARGET (100) is the ideal parallel depth. A rep that only reaches
 * 100..110 still counts but is flagged 'shallow-depth'. This split is what makes
 * the shallow cue meaningful instead of dead.
 */
import type { ExerciseEngine, FormFlag, LiveState, RepEvent } from "./types";
import { EXERCISE_META } from "./meta";
import type { PoseFrame } from "../pose/types";
import { PL } from "../pose/types";
import { angle3D, angleFromVertical, clamp, mapRange, meanVisibility } from "../pose/angles";
import { OneEuroFilter } from "../pose/smoothing";

const TOP_ANGLE = 160; // knee extended => standing / top of the rep
const BOTTOM_GATE = 110; // knee below this => valid bottom reached (arms a rep)
const DEPTH_TARGET = 100; // ideal depth; min above this => shallow
const PROGRESS_DEEP = 70; // knee angle that maps to full (1.0) descent progress
const VIS_GATE = 0.5; // mean landmark visibility required to trust the pose
const LEAN_LIMIT = 45; // torso lean from vertical (deg) considered excessive
const VALGUS_RATIO = 0.8; // knee x-spread below this * ankle x-spread => valgus
const FRONTAL_MIN_SPREAD = 0.05; // normalized ankle x-spread below this => side view

const SHALLOW_FLAG: FormFlag = { code: "shallow-depth", label: "Sink to parallel", severity: "warn" };
const LEAN_FLAG: FormFlag = { code: "excessive-lean", label: "Chest up", severity: "warn" };
const VALGUS_FLAG: FormFlag = { code: "knee-valgus", label: "Drive knees out", severity: "warn" };

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export class SquatEngine implements ExerciseEngine {
  readonly meta = EXERCISE_META.squat;

  private kneeFilter = new OneEuroFilter();

  // hysteresis state machine
  private phase: "up" | "down" | "idle" = "idle";
  private seenTop = false; // guards against counting from a mid-rep cold start
  private reachedBottom = false; // a valid bottom has been hit this cycle
  private repCount = 0;
  private lastTopMs = 0;

  // per-rep accumulators (captured at the deepest point)
  private descentStartMs = 0;
  private repMinKnee = Infinity;
  private repLeanAtBottom = 0;
  private repHipAngleAtBottom = 180;
  private repValgusAtBottom = false;

  private live: LiveState = { phase: "idle", progress: 0, cues: [], bodyVisible: false };

  reset(): void {
    this.kneeFilter.reset();
    this.phase = "idle";
    this.seenTop = false;
    this.reachedBottom = false;
    this.repCount = 0;
    this.lastTopMs = 0;
    this.descentStartMs = 0;
    this.repMinKnee = Infinity;
    this.repLeanAtBottom = 0;
    this.repHipAngleAtBottom = 180;
    this.repValgusAtBottom = false;
    this.live = { phase: "idle", progress: 0, cues: [], bodyVisible: false };
  }

  update(frame: PoseFrame): RepEvent | null {
    const img = frame.landmarks;

    // Side selection: whichever leg the camera sees more clearly.
    const leftVis = meanVisibility(img, [PL.LEFT_HIP, PL.LEFT_KNEE, PL.LEFT_ANKLE]);
    const rightVis = meanVisibility(img, [PL.RIGHT_HIP, PL.RIGHT_KNEE, PL.RIGHT_ANKLE]);
    const left = leftVis >= rightVis;
    const hipI = left ? PL.LEFT_HIP : PL.RIGHT_HIP;
    const kneeI = left ? PL.LEFT_KNEE : PL.RIGHT_KNEE;
    const ankleI = left ? PL.LEFT_ANKLE : PL.RIGHT_ANKLE;
    const shoulderI = left ? PL.LEFT_SHOULDER : PL.RIGHT_SHOULDER;

    // Visibility gating uses the IMAGE landmarks (they carry visibility).
    const vis = meanVisibility(img, [hipI, kneeI, ankleI, shoulderI]);
    if (img.length < 33 || vis < VIS_GATE) {
      this.live = { phase: this.phase, progress: this.live.progress, cues: [], bodyVisible: false };
      return null;
    }

    // World landmarks preferred for angle math (scale/translation invariant).
    const src = frame.worldLandmarks.length === 33 ? frame.worldLandmarks : img;

    const knee = this.kneeFilter.filter(angle3D(src[hipI], src[kneeI], src[ankleI]), frame.timestampMs);
    const lean = angleFromVertical(src[hipI], src[shoulderI]);
    const hipAngle = angle3D(src[shoulderI], src[hipI], src[kneeI]);

    // Knee valgus only when a roughly frontal view is detectable, so it never
    // false-fires on a side view (where the far knee/ankle drop out).
    const frontal =
      (img[PL.LEFT_KNEE].visibility ?? 0) > VIS_GATE &&
      (img[PL.RIGHT_KNEE].visibility ?? 0) > VIS_GATE &&
      (img[PL.LEFT_ANKLE].visibility ?? 0) > VIS_GATE &&
      (img[PL.RIGHT_ANKLE].visibility ?? 0) > VIS_GATE;
    const ankleSpread = Math.abs(img[PL.LEFT_ANKLE].x - img[PL.RIGHT_ANKLE].x);
    const kneeSpread = Math.abs(img[PL.LEFT_KNEE].x - img[PL.RIGHT_KNEE].x);
    const valgusNow = frontal && ankleSpread > FRONTAL_MIN_SPREAD && kneeSpread < VALGUS_RATIO * ankleSpread;

    let rep: RepEvent | null = null;

    if (knee > TOP_ANGLE) {
      // At the top: lock in standing, remember the time for tempo, and complete
      // any rep that has a valid bottom behind it.
      this.phase = "up";
      this.seenTop = true;
      this.lastTopMs = frame.timestampMs;
      if (this.reachedBottom) {
        rep = this.finalizeRep(frame.timestampMs);
        this.reachedBottom = false;
      }
    } else if (knee < BOTTOM_GATE) {
      this.phase = "down";
      if (this.seenTop && !this.reachedBottom) {
        // First valid bottom of this cycle: arm the rep and open accumulators.
        this.reachedBottom = true;
        this.descentStartMs = this.lastTopMs || frame.timestampMs;
        this.repMinKnee = knee;
        this.repLeanAtBottom = lean;
        this.repHipAngleAtBottom = hipAngle;
        this.repValgusAtBottom = valgusNow;
      }
      if (this.reachedBottom && knee < this.repMinKnee) {
        this.repMinKnee = knee;
        this.repLeanAtBottom = lean;
        this.repHipAngleAtBottom = hipAngle;
        this.repValgusAtBottom = valgusNow;
      }
    } else if (this.phase === "down" && this.reachedBottom && knee < this.repMinKnee) {
      // In the hysteresis band: keep tracking the deepest point on the way down.
      this.repMinKnee = knee;
      this.repLeanAtBottom = lean;
      this.repHipAngleAtBottom = hipAngle;
      this.repValgusAtBottom = valgusNow;
    }

    const cues: FormFlag[] = [];
    if (lean > LEAN_LIMIT) cues.push(LEAN_FLAG);
    if (valgusNow) cues.push(VALGUS_FLAG);

    this.live = {
      phase: this.phase,
      progress: mapRange(knee, TOP_ANGLE, PROGRESS_DEEP, 0, 1),
      cues: cues.slice(0, 2),
      bodyVisible: true,
    };
    return rep;
  }

  getLiveState(): LiveState {
    return this.live;
  }

  private finalizeRep(t: number): RepEvent {
    this.repCount += 1;
    const minKnee = this.repMinKnee;
    const lean = this.repLeanAtBottom;
    const valgus = this.repValgusAtBottom;

    const flags: FormFlag[] = [];
    if (minKnee > DEPTH_TARGET) flags.push(SHALLOW_FLAG);
    if (lean > LEAN_LIMIT) flags.push(LEAN_FLAG);
    if (valgus) flags.push(VALGUS_FLAG);

    const depthQuality = mapRange(minKnee, PROGRESS_DEEP, BOTTOM_GATE, 1, 0.4);
    const leanPenalty = lean > LEAN_LIMIT ? mapRange(lean, LEAN_LIMIT, 75, 0.1, 0.3) : 0;
    const valgusPenalty = valgus ? 0.2 : 0;
    const quality = clamp(depthQuality - leanPenalty - valgusPenalty, 0, 1);

    return {
      index: this.repCount,
      timestampMs: t,
      durationMs: Math.max(0, t - this.descentStartMs),
      quality,
      flags,
      metrics: {
        minKneeAngle: round1(minKnee),
        torsoLeanDeg: round1(lean),
        hipAngle: round1(this.repHipAngleAtBottom),
      },
    };
  }
}
