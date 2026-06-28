/**
 * Skeleton overlay rendering for Coach.
 *
 * Pure canvas drawing over the shared PoseFrame contract — no detection logic
 * lives here. Image-space (normalized) landmarks are scaled to the canvas and
 * optionally mirrored to match a selfie-view video element.
 */

import { POSE_CONNECTIONS } from "./types";
import type { PoseFrame } from "./types";

export interface DrawOptions {
  width: number;
  height: number;
  mirror?: boolean;
  boneColor?: string;
  jointColor?: string;
  lineWidth?: number;
  jointRadius?: number;
  minVisibility?: number;
}

interface Pt {
  x: number;
  y: number;
  visible: boolean;
}

const DEFAULT_BONE_COLOR = "#E8614D";
const DEFAULT_JOINT_COLOR = "#1a1a1a";
const DEFAULT_LINE_WIDTH = 4;
const DEFAULT_JOINT_RADIUS = 4;
const DEFAULT_MIN_VISIBILITY = 0.4;

/** Clear the whole canvas. */
export function clearCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
}

/**
 * Draw the pose skeleton (bones + joints) for one frame. Clears first, then
 * renders only the landmarks that clear the visibility threshold. Coordinates
 * are normalized [0,1] image space scaled to width/height, mirrored on x when
 * `mirror` is set.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  frame: PoseFrame,
  opts: DrawOptions,
): void {
  const {
    width,
    height,
    mirror = false,
    boneColor = DEFAULT_BONE_COLOR,
    jointColor = DEFAULT_JOINT_COLOR,
    lineWidth = DEFAULT_LINE_WIDTH,
    jointRadius = DEFAULT_JOINT_RADIUS,
    minVisibility = DEFAULT_MIN_VISIBILITY,
  } = opts;

  clearCanvas(ctx, width, height);

  const lm = frame.landmarks;
  if (!lm || lm.length === 0) return;

  // Pre-project every landmark to canvas pixels once.
  const pts: Pt[] = lm.map((p) => {
    const x = mirror ? width - p.x * width : p.x * width;
    return {
      x,
      y: p.y * height,
      visible: p.visibility >= minVisibility,
    };
  });

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Bones.
  ctx.strokeStyle = boneColor;
  ctx.lineWidth = lineWidth;
  for (const [a, b] of POSE_CONNECTIONS) {
    const pa = pts[a];
    const pb = pts[b];
    if (!pa || !pb || !pa.visible || !pb.visible) continue;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  // Joints.
  ctx.fillStyle = jointColor;
  for (const p of pts) {
    if (!p.visible) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, jointRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
