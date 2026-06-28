/** Shared UI status unions — owned by integration, consumed by components. */
import type { ExerciseId, ExerciseMeta, FormFlag, SetSummary } from "../lib/exercises/types";
import type { CoachProvider, CoachResponse } from "../lib/coach/types";
import type { RefObject } from "react";

export type StageStatus =
  | "idle"
  | "loading-model"
  | "requesting-camera"
  | "ready"
  | "no-pose"
  | "error";

export type CoachPanelState = "empty" | "loading" | "ready" | "error";

export interface AppHeaderProps {
  provider?: CoachProvider | null;
}

export interface ExercisePickerProps {
  exercises: ExerciseMeta[];
  selectedId: ExerciseId;
  target: number;
  /** disabled while a set is running */
  disabled?: boolean;
  onSelect: (id: ExerciseId) => void;
  onTargetChange: (target: number) => void;
}

export interface CameraStageProps {
  videoRef: RefObject<HTMLVideoElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
  status: StageStatus;
  statusMessage?: string;
  exerciseName: string;
  framingHint: string;
  repCount: number;
  target: number;
  /** movement phase label, e.g. "down" | "up" */
  phase: string;
  /** 0..1 — drives the tempo ring */
  progress: number;
  liveCues: FormFlag[];
  bodyVisible: boolean;
  running: boolean;
}

export interface ControlBarProps {
  running: boolean;
  /** model + camera ready */
  canStart: boolean;
  repCount: number;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  /** finish the set and ask the coach */
  onEndSet: () => void;
}

export interface CoachPanelProps {
  state: CoachPanelState;
  lastSummary?: SetSummary | null;
  response?: CoachResponse | null;
  errorMessage?: string;
  /** apply the prescribed next-set target */
  onUseNextSet?: (targetReps: number) => void;
}

export interface SetSummaryCardProps {
  summary: SetSummary;
}

export interface RevealProps {
  children: React.ReactNode;
  variant?: "fade-up" | "fade-left" | "fade-right" | "fade-scale";
  delay?: number;
  className?: string;
}
