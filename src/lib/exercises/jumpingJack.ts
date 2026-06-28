/**
 * Jumping-jack rep counter + form analysis. Front-on exercise, so everything
 * works in IMAGE space (normalized, y grows downward).
 *
 * Two states with a gap between them so noise can't bounce-count:
 *   open   = both wrists clearly above shoulders AND ankles spread wide
 *   closed = wrists below shoulders AND ankles back together
 * One full out-and-in is a single rep: counted on open->closed, but only once a
 * valid open has been reached since the last count.
 *
 * The leg-spread ratio (ankle x-spread / hip x-spread) is the cleanest signal,
 * so that is what we smooth with the engine's One-Euro filter. Arm position is a
 * binary above/below test with a margin, which is already noise-resistant.
 */
import type { ExerciseEngine, FormFlag, LiveState, RepEvent } from "./types";
import { EXERCISE_META } from "./meta";
import type { PoseFrame } from "../pose/types";
import { PL } from "../pose/types";
import { clamp, mapRange, meanVisibility } from "../pose/angles";
import { OneEuroFilter } from "../pose/smoothing";

const ARM_MARGIN = 0.05; // wrists must clear shoulders by this (normalized) to be "up"
const LEGS_OPEN_RATIO = 1.6; // ankle/hip x-spread above this => legs open
const LEGS_TOGETHER_RATIO = 1.15; // below this => legs together
const NARROW_LIMIT = 1.8; // peak spread ratio below this => narrow-stance cue
const OVERHEAD_RATIO = 1.0; // arm-raise ratio >= 1 means wrists passed the nose
const VIS_GATE = 0.5;

const LOW_ARMS_FLAG: FormFlag = { code: "low-arms", label: "Reach fully overhead", severity: "info" };
const NARROW_FLAG: FormFlag = { code: "narrow-stance", label: "Jump wider", severity: "info" };

const KEY_LANDMARKS = [
  PL.NOSE,
  PL.LEFT_SHOULDER,
  PL.RIGHT_SHOULDER,
  PL.LEFT_WRIST,
  PL.RIGHT_WRIST,
  PL.LEFT_HIP,
  PL.RIGHT_HIP,
  PL.LEFT_ANKLE,
  PL.RIGHT_ANKLE,
];

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export class JumpingJackEngine implements ExerciseEngine {
  readonly meta = EXERCISE_META["jumping-jack"];

  private spreadFilter = new OneEuroFilter();

  private phase: "open" | "closed" | "idle" = "idle";
  private seenClosed = false; // guards against counting from a mid-rep cold start
  private reachedOpen = false;
  private repCount = 0;
  private lastClosedMs = 0;

  private expansionStartMs = 0;
  private peakLegSpread = 0;
  private peakArmRaise = 0;
  private reachedOverhead = false;

  private live: LiveState = { phase: "idle", progress: 0, cues: [], bodyVisible: false };

  reset(): void {
    this.spreadFilter.reset();
    this.phase = "idle";
    this.seenClosed = false;
    this.reachedOpen = false;
    this.repCount = 0;
    this.lastClosedMs = 0;
    this.expansionStartMs = 0;
    this.peakLegSpread = 0;
    this.peakArmRaise = 0;
    this.reachedOverhead = false;
    this.live = { phase: "idle", progress: 0, cues: [], bodyVisible: false };
  }

  update(frame: PoseFrame): RepEvent | null {
    const img = frame.landmarks;

    const vis = meanVisibility(img, KEY_LANDMARKS);
    if (img.length < 33 || vis < VIS_GATE) {
      this.live = { phase: this.phase, progress: this.live.progress, cues: [], bodyVisible: false };
      return null;
    }

    const ls = img[PL.LEFT_SHOULDER];
    const rs = img[PL.RIGHT_SHOULDER];
    const lw = img[PL.LEFT_WRIST];
    const rw = img[PL.RIGHT_WRIST];
    const lh = img[PL.LEFT_HIP];
    const rh = img[PL.RIGHT_HIP];
    const la = img[PL.LEFT_ANKLE];
    const ra = img[PL.RIGHT_ANKLE];
    const nose = img[PL.NOSE];

    const shoulderY = (ls.y + rs.y) / 2;
    const wristY = (lw.y + rw.y) / 2;

    // Arms: both wrists clearly above their own shoulder (up) / below (down).
    const armsUp = lw.y < ls.y - ARM_MARGIN && rw.y < rs.y - ARM_MARGIN;
    const armsDown = lw.y > ls.y && rw.y > rs.y;

    // How high the arms reached, normalized so 1.0 == wrists level with the nose.
    const headRoom = shoulderY - nose.y;
    const armRaise = headRoom > 1e-4 ? (shoulderY - wristY) / headRoom : 0;

    // Legs: smoothed ankle/hip x-spread ratio.
    const hipSpread = Math.abs(lh.x - rh.x);
    const ankleSpread = Math.abs(la.x - ra.x);
    const rawRatio = hipSpread > 1e-4 ? ankleSpread / hipSpread : 0;
    const spreadRatio = this.spreadFilter.filter(rawRatio, frame.timestampMs);

    const legsOpen = spreadRatio > LEGS_OPEN_RATIO;
    const legsTogether = spreadRatio < LEGS_TOGETHER_RATIO;

    const isOpen = armsUp && legsOpen;
    const isClosed = armsDown && legsTogether;

    let rep: RepEvent | null = null;

    if (isOpen) {
      this.phase = "open";
      if (this.seenClosed && !this.reachedOpen) {
        // Expansion just began: arm the rep and open the peak accumulators.
        this.reachedOpen = true;
        this.expansionStartMs = this.lastClosedMs || frame.timestampMs;
        this.peakLegSpread = spreadRatio;
        this.peakArmRaise = armRaise;
        this.reachedOverhead = armRaise >= OVERHEAD_RATIO;
      }
      if (this.reachedOpen) this.trackPeaks(spreadRatio, armRaise);
    } else if (isClosed) {
      this.phase = "closed";
      this.seenClosed = true;
      this.lastClosedMs = frame.timestampMs;
      if (this.reachedOpen) {
        rep = this.finalizeRep(frame.timestampMs);
        this.reachedOpen = false;
      }
    } else if (this.reachedOpen) {
      // In the band between open and closed: keep tracking peaks.
      this.trackPeaks(spreadRatio, armRaise);
    }

    const cues: FormFlag[] = [];
    if (isOpen && armRaise < OVERHEAD_RATIO) cues.push(LOW_ARMS_FLAG);
    if (isOpen && spreadRatio < NARROW_LIMIT) cues.push(NARROW_FLAG);

    const armProgress = mapRange(armRaise, 0, OVERHEAD_RATIO, 0, 1);
    const legProgress = mapRange(spreadRatio, LEGS_TOGETHER_RATIO, LEGS_OPEN_RATIO, 0, 1);

    this.live = {
      phase: this.phase,
      progress: clamp((armProgress + legProgress) / 2, 0, 1),
      cues: cues.slice(0, 2),
      bodyVisible: true,
    };
    return rep;
  }

  getLiveState(): LiveState {
    return this.live;
  }

  private trackPeaks(spreadRatio: number, armRaise: number): void {
    if (spreadRatio > this.peakLegSpread) this.peakLegSpread = spreadRatio;
    if (armRaise > this.peakArmRaise) this.peakArmRaise = armRaise;
    if (armRaise >= OVERHEAD_RATIO) this.reachedOverhead = true;
  }

  private finalizeRep(t: number): RepEvent {
    this.repCount += 1;

    const flags: FormFlag[] = [];
    if (!this.reachedOverhead) flags.push(LOW_ARMS_FLAG);
    if (this.peakLegSpread < NARROW_LIMIT) flags.push(NARROW_FLAG);

    const armScore = mapRange(this.peakArmRaise, 0.5, 1.2, 0.4, 1);
    const legScore = mapRange(this.peakLegSpread, 1.4, 2.0, 0.5, 1);
    const quality = clamp((armScore + legScore) / 2, 0, 1);

    return {
      index: this.repCount,
      timestampMs: t,
      durationMs: Math.max(0, t - this.expansionStartMs),
      quality,
      flags,
      metrics: {
        peakArmRaise: round1(this.peakArmRaise),
        peakLegSpreadRatio: round1(this.peakLegSpread),
      },
    };
  }
}
