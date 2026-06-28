/**
 * Geometry helpers for joint-angle analysis. Pure functions, no state.
 * Works on either image-space or world-space landmarks (anything with x,y[,z]).
 */
import type { Landmark } from "./types";

export interface Pt {
  x: number;
  y: number;
  z?: number;
}

/** Angle (degrees) at vertex `b` formed by points a-b-c, using x,y only. */
export function angle2D(a: Pt, b: Pt, c: Pt): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 === 0 || m2 === 0) return NaN;
  const cos = (v1x * v2x + v1y * v2y) / (m1 * m2);
  return (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI;
}

/** Angle (degrees) at vertex `b` formed by points a-b-c, using x,y,z. */
export function angle3D(a: Pt, b: Pt, c: Pt): number {
  const az = a.z ?? 0;
  const bz = b.z ?? 0;
  const cz = c.z ?? 0;
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = az - bz;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = cz - bz;
  const m1 = Math.hypot(v1x, v1y, v1z);
  const m2 = Math.hypot(v2x, v2y, v2z);
  if (m1 === 0 || m2 === 0) return NaN;
  const cos = (v1x * v2x + v1y * v2y + v1z * v2z) / (m1 * m2);
  return (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI;
}

/**
 * Acute angle (degrees) of the segment a->b away from the vertical axis.
 * 0 = perfectly vertical, 90 = horizontal. Sign-agnostic, so it works
 * regardless of which point is on top. Good for torso-lean / shin-angle.
 */
export function angleFromVertical(a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return NaN;
  return (Math.acos(clamp(Math.abs(dy) / len, 0, 1)) * 180) / Math.PI;
}

/** Acute angle (degrees) of the segment a->b away from the horizontal axis. */
export function angleFromHorizontal(a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return NaN;
  return (Math.acos(clamp(Math.abs(dx) / len, 0, 1)) * 180) / Math.PI;
}

export function distance2D(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distance3D(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

export function midpoint(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 };
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Linear map of v from [inLo,inHi] to [outLo,outHi], clamped to the out range. */
export function mapRange(v: number, inLo: number, inHi: number, outLo: number, outHi: number): number {
  if (inHi === inLo) return outLo;
  const t = clamp((v - inLo) / (inHi - inLo), 0, 1);
  return outLo + t * (outHi - outLo);
}

/** Mean visibility of the given landmark indices; NaN-safe. */
export function meanVisibility(landmarks: Landmark[], indices: number[]): number {
  if (!landmarks.length) return 0;
  let sum = 0;
  let n = 0;
  for (const i of indices) {
    const lm = landmarks[i];
    if (lm) {
      sum += lm.visibility ?? 0;
      n++;
    }
  }
  return n ? sum / n : 0;
}
