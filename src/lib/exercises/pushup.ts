/**
 * Push-up rep counter + form analysis.
 *
 * Signal: elbowAngle = angle3D(shoulder, elbow, wrist) on the more-visible arm.
 * Two-threshold hysteresis between lockout (elbowAngle > TOP_ANGLE) and a bottom
 * (elbowAngle < BOTTOM_GATE); a rep counts on bottom->top once a valid bottom
 * has been reached since the last count.
 *
 * Thresholds mirror the squat: BOTTOM_GATE (110) arms the rep, DEPTH_TARGET
 * (100) is the depth you actually want — reps that stop at 100..110 still count
 * but earn a 'shallow-depth' cue.
 *
 * Body line uses angle3D(shoulder, hip, ankle) (180 = perfectly straight). The
 * sag-vs-pike direction is decided from the IMAGE landmarks: we interpolate the
 * shoulder->ankle line at the hip's x and compare screen-y (y grows downward, so
 * hips lower than the line = sag, higher = pike).
 */
import type { ExerciseEngine, FormFlag, LiveState, RepEvent } from "./types";
import { EXERCISE_META } from "./meta";
import type { PoseFrame } from "../pose/types";
import { PL } from "../pose/types";
import { angle3D, clamp, mapRange, meanVisibility } from "../pose/angles";
import { OneEuroFilter } from "../pose/smoothing";

const TOP_ANGLE = 155; // elbow extended => lockout / top of the rep
const BOTTOM_GATE = 110; // elbow below this => valid bottom reached (arms a rep)
const DEPTH_TARGET = 100; // ideal depth; min above this => shallow
const PROGRESS_DEEP = 70; // elbow angle that maps to full (1.0) descent progress
const VIS_GATE = 0.5;
const BODY_LINE_LIMIT = 160; // body angle below this => sag/pike fault
const HIP_DEADZONE = 0.02; // normalized screen offset below which sag/pike is ambiguous

const SHALLOW_FLAG: FormFlag = { code: "shallow-depth", label: "Lower your chest", severity: "warn" };
const SAG_FLAG: FormFlag = { code: "hip-sag", label: "Brace your core", severity: "warn" };
const PIKE_FLAG: FormFlag = { code: "hip-pike", label: "Drop your hips", severity: "warn" };

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export class PushupEngine implements ExerciseEngine {
  readonly meta = EXERCISE_META.pushup;

  private elbowFilter = new OneEuroFilter();

  private phase: "up" | "down" | "idle" = "idle";
  private seenTop = false;
  private reachedBottom = false;
  private repCount = 0;
  private lastTopMs = 0;

  private descentStartMs = 0;
  private repMinElbow = Infinity;
  private repBodyLineAtBottom = 180;
  private repHipDeltaAtBottom = 0; // >0 sag, <0 pike (screen units)

  private live: LiveState = { phase: "idle", progress: 0, cues: [], bodyVisible: false };

  reset(): void {
    this.elbowFilter.reset();
    this.phase = "idle";
    this.seenTop = false;
    this.reachedBottom = false;
    this.repCount = 0;
    this.lastTopMs = 0;
    this.descentStartMs = 0;
    this.repMinElbow = Infinity;
    this.repBodyLineAtBottom = 180;
    this.repHipDeltaAtBottom = 0;
    this.live = { phase: "idle", progress: 0, cues: [], bodyVisible: false };
  }

  update(frame: PoseFrame): RepEvent | null {
    const img = frame.landmarks;

    // Side selection: the arm the camera sees most clearly.
    const leftVis = meanVisibility(img, [PL.LEFT_SHOULDER, PL.LEFT_ELBOW, PL.LEFT_WRIST]);
    const rightVis = meanVisibility(img, [PL.RIGHT_SHOULDER, PL.RIGHT_ELBOW, PL.RIGHT_WRIST]);
    const left = leftVis >= rightVis;
    const shoulderI = left ? PL.LEFT_SHOULDER : PL.RIGHT_SHOULDER;
    const elbowI = left ? PL.LEFT_ELBOW : PL.RIGHT_ELBOW;
    const wristI = left ? PL.LEFT_WRIST : PL.RIGHT_WRIST;
    const hipI = left ? PL.LEFT_HIP : PL.RIGHT_HIP;
    const ankleI = left ? PL.LEFT_ANKLE : PL.RIGHT_ANKLE;

    const vis = meanVisibility(img, [shoulderI, elbowI, wristI, hipI, ankleI]);
    if (img.length < 33 || vis < VIS_GATE) {
      this.live = { phase: this.phase, progress: this.live.progress, cues: [], bodyVisible: false };
      return null;
    }

    const src = frame.worldLandmarks.length === 33 ? frame.worldLandmarks : img;

    const elbow = this.elbowFilter.filter(angle3D(src[shoulderI], src[elbowI], src[wristI]), frame.timestampMs);
    const bodyLine = angle3D(src[shoulderI], src[hipI], src[ankleI]);

    // Sag vs pike direction from image-space y. Interpolate the shoulder->ankle
    // line at the hip's x; positive delta = hip below the line (toward floor).
    const sx = img[shoulderI].x;
    const sy = img[shoulderI].y;
    const ax = img[ankleI].x;
    const ay = img[ankleI].y;
    const denom = ax - sx;
    let hipDelta = 0;
    if (Math.abs(denom) > 1e-4) {
      const tt = (img[hipI].x - sx) / denom;
      const expectedY = sy + tt * (ay - sy);
      hipDelta = img[hipI].y - expectedY;
    }

    let rep: RepEvent | null = null;

    if (elbow > TOP_ANGLE) {
      this.phase = "up";
      this.seenTop = true;
      this.lastTopMs = frame.timestampMs;
      if (this.reachedBottom) {
        rep = this.finalizeRep(frame.timestampMs);
        this.reachedBottom = false;
      }
    } else if (elbow < BOTTOM_GATE) {
      this.phase = "down";
      if (this.seenTop && !this.reachedBottom) {
        this.reachedBottom = true;
        this.descentStartMs = this.lastTopMs || frame.timestampMs;
        this.repMinElbow = elbow;
        this.repBodyLineAtBottom = bodyLine;
        this.repHipDeltaAtBottom = hipDelta;
      }
      if (this.reachedBottom && elbow < this.repMinElbow) {
        this.repMinElbow = elbow;
        this.repBodyLineAtBottom = bodyLine;
        this.repHipDeltaAtBottom = hipDelta;
      }
    } else if (this.phase === "down" && this.reachedBottom && elbow < this.repMinElbow) {
      this.repMinElbow = elbow;
      this.repBodyLineAtBottom = bodyLine;
      this.repHipDeltaAtBottom = hipDelta;
    }

    const cues: FormFlag[] = [];
    if (bodyLine < BODY_LINE_LIMIT && hipDelta > HIP_DEADZONE) cues.push(SAG_FLAG);
    else if (bodyLine < BODY_LINE_LIMIT && hipDelta < -HIP_DEADZONE) cues.push(PIKE_FLAG);

    this.live = {
      phase: this.phase,
      progress: mapRange(elbow, TOP_ANGLE, PROGRESS_DEEP, 0, 1),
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
    const minElbow = this.repMinElbow;
    const bodyLine = this.repBodyLineAtBottom;
    const hipDelta = this.repHipDeltaAtBottom;

    const flags: FormFlag[] = [];
    if (minElbow > DEPTH_TARGET) flags.push(SHALLOW_FLAG);
    if (bodyLine < BODY_LINE_LIMIT && hipDelta > HIP_DEADZONE) flags.push(SAG_FLAG);
    else if (bodyLine < BODY_LINE_LIMIT && hipDelta < -HIP_DEADZONE) flags.push(PIKE_FLAG);

    const depthQuality = mapRange(minElbow, PROGRESS_DEEP, BOTTOM_GATE, 1, 0.4);
    const bodyPenalty = bodyLine < BODY_LINE_LIMIT ? mapRange(bodyLine, BODY_LINE_LIMIT, 130, 0.1, 0.3) : 0;
    const quality = clamp(depthQuality - bodyPenalty, 0, 1);

    return {
      index: this.repCount,
      timestampMs: t,
      durationMs: Math.max(0, t - this.descentStartMs),
      quality,
      flags,
      metrics: {
        minElbowAngle: round1(minElbow),
        bodyLineDeg: round1(bodyLine),
      },
    };
  }
}
