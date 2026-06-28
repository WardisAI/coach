/**
 * useCoachSession — the integration brain. Owns the webcam + MediaPipe loop,
 * drives the active exercise engine, counts reps, draws the skeleton overlay,
 * and calls the You.com coach when a set ends. Everything the UI needs comes
 * out of this one hook so App.tsx stays declarative.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { PoseDetector, startCamera, stopCamera } from "../lib/pose/poseDetector";
import { drawSkeleton, clearCanvas } from "../lib/pose/draw";
import type { PoseFrame } from "../lib/pose/types";
import {
  createEngine,
  summarizeSet,
  EXERCISE_LIST,
} from "../lib/exercises";
import type {
  ExerciseEngine,
  ExerciseId,
  FormFlag,
  RepEvent,
  SetSummary,
} from "../lib/exercises/types";
import { getCoaching } from "../lib/coach/coachClient";
import type { CoachProvider, CoachResponse } from "../lib/coach/types";
import type { CoachPanelState, StageStatus } from "../components/ui-types";

const TARGET_MIN = 1;
const TARGET_MAX = 50;

function metaFor(id: ExerciseId) {
  return EXERCISE_LIST.find((e) => e.id === id) ?? EXERCISE_LIST[0];
}

export function useCoachSession() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // --- React state (drives render) ---
  const [status, setStatus] = useState<StageStatus>("idle");
  const [statusMessage, setStatusMessage] = useState<string | undefined>();
  const [exerciseId, setExerciseIdState] = useState<ExerciseId>("squat");
  const [target, setTargetState] = useState<number>(metaFor("squat").defaultTarget);
  const [running, setRunning] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [phase, setPhase] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [liveCues, setLiveCues] = useState<FormFlag[]>([]);
  const [bodyVisible, setBodyVisible] = useState(false);

  const [coachState, setCoachState] = useState<CoachPanelState>("empty");
  const [coachResponse, setCoachResponse] = useState<CoachResponse | null>(null);
  const [lastSummary, setLastSummary] = useState<SetSummary | null>(null);
  const [coachError, setCoachError] = useState<string | undefined>();
  const [provider, setProvider] = useState<CoachProvider | null>(null);

  // --- Mutable refs (read inside the rAF loop without re-subscribing) ---
  const detectorRef = useRef<PoseDetector | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<ExerciseEngine | null>(null);
  const repsRef = useRef<RepEvent[]>([]);
  const runningRef = useRef(false);
  const targetRef = useRef(target);
  const exerciseIdRef = useRef(exerciseId);
  const setStartRef = useRef(0);
  const setActiveRef = useRef(false);
  const finalizingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const canvasSizedRef = useRef(false);
  const historyRef = useRef<SetSummary[]>([]);

  targetRef.current = target;
  exerciseIdRef.current = exerciseId;

  // ------------------------------------------------------------------ set lifecycle
  const finalizeSet = useCallback(async () => {
    if (finalizingRef.current || !setActiveRef.current) return;
    finalizingRef.current = true;
    runningRef.current = false;
    setRunning(false);
    setActiveRef.current = false;

    const reps = repsRef.current.slice();
    const durationMs = setStartRef.current ? performance.now() - setStartRef.current : 0;
    const summary = summarizeSet(exerciseIdRef.current, reps, durationMs);
    setLastSummary(summary);

    if (reps.length === 0) {
      // nothing to coach on
      setCoachState("empty");
      finalizingRef.current = false;
      return;
    }

    setCoachState("loading");
    setCoachError(undefined);
    try {
      const res = await getCoaching({
        exerciseId: exerciseIdRef.current,
        summary,
        history: historyRef.current.slice(),
      });
      historyRef.current = [...historyRef.current, summary];
      setCoachResponse(res);
      setProvider(res.provider);
      setCoachState("ready");
    } catch (err) {
      setCoachError(String((err as Error)?.message ?? err));
      setCoachState("error");
    } finally {
      finalizingRef.current = false;
    }
  }, []);

  const beginSet = useCallback(() => {
    engineRef.current = createEngine(exerciseIdRef.current);
    engineRef.current.reset();
    repsRef.current = [];
    setRepCount(0);
    setPhase("idle");
    setProgress(0);
    setLiveCues([]);
    setStartRef.current = performance.now();
    setActiveRef.current = true;
    finalizingRef.current = false;
  }, []);

  const startSet = useCallback(() => {
    if (status !== "ready" && status !== "no-pose") return;
    if (!setActiveRef.current) beginSet();
    runningRef.current = true;
    setRunning(true);
  }, [status, beginSet]);

  const pauseSet = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
  }, []);

  const resetSet = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    setActiveRef.current = false;
    finalizingRef.current = false;
    engineRef.current?.reset();
    engineRef.current = null;
    repsRef.current = [];
    setRepCount(0);
    setPhase("idle");
    setProgress(0);
    setLiveCues([]);
  }, []);

  const endSet = useCallback(() => {
    void finalizeSet();
  }, [finalizeSet]);

  // ------------------------------------------------------------------ exercise / target setters
  const setExerciseId = useCallback(
    (id: ExerciseId) => {
      if (runningRef.current) return; // can't switch mid-set
      setExerciseIdState(id);
      setTargetState(metaFor(id).defaultTarget);
      // abandon any idle, un-run set so the next Start is fresh
      setActiveRef.current = false;
      engineRef.current = null;
      repsRef.current = [];
      setRepCount(0);
    },
    [],
  );

  const setTarget = useCallback((t: number) => {
    setTargetState(Math.max(TARGET_MIN, Math.min(TARGET_MAX, Math.round(t))));
  }, []);

  const applyNextSet = useCallback(
    (targetReps: number) => {
      setTarget(targetReps);
      resetSet();
    },
    [setTarget, resetSet],
  );

  // ------------------------------------------------------------------ camera + model boot
  useEffect(() => {
    let cancelled = false;
    const video = videoRef.current;
    if (!video) return;

    (async () => {
      try {
        setStatus("loading-model");
        const detector = new PoseDetector({ modelComplexity: "lite" });
        await detector.init();
        if (cancelled) return;
        detectorRef.current = detector;

        setStatus("requesting-camera");
        const stream = await startCamera(video);
        if (cancelled) {
          stopCamera(stream);
          return;
        }
        streamRef.current = stream;
        setStatus("ready");
        loop();
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setStatusMessage(
          String((err as Error)?.message ?? err) ||
            "Could not start the camera or pose model.",
        );
      }
    })();

    function loop() {
      const v = videoRef.current;
      const canvas = canvasRef.current;
      const detector = detectorRef.current;
      rafRef.current = requestAnimationFrame(loop);
      if (!v || !canvas || !detector || v.readyState < 2 || v.videoWidth === 0) return;

      if (!canvasSizedRef.current) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        canvasSizedRef.current = true;
      }

      const ts = performance.now();
      let frame: PoseFrame;
      try {
        frame = detector.detect(v, ts);
      } catch {
        return;
      }

      const ctx = canvas.getContext("2d");
      if (ctx) {
        clearCanvas(ctx, canvas.width, canvas.height);
        if (frame.landmarks.length) {
          drawSkeleton(ctx, frame, {
            width: canvas.width,
            height: canvas.height,
            mirror: true,
          });
        }
      }

      const hasPose = frame.landmarks.length > 0;

      if (runningRef.current && engineRef.current) {
        const engine = engineRef.current;
        const rep = engine.update(frame);
        if (rep) {
          repsRef.current = [...repsRef.current, rep];
          setRepCount(repsRef.current.length);
          if (repsRef.current.length >= targetRef.current) {
            void finalizeSet();
          }
        }
        const live = engine.getLiveState();
        setPhase(live.phase);
        setProgress(live.progress);
        setLiveCues(live.cues);
        setBodyVisible(live.bodyVisible);
      } else {
        setBodyVisible(hasPose);
      }

      // keep status in sync once we're live
      setStatus((prev) => {
        if (prev === "error" || prev === "loading-model" || prev === "requesting-camera") return prev;
        return hasPose ? "ready" : "no-pose";
      });
    }

    return () => {
      cancelled = true;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      stopCamera(streamRef.current);
      streamRef.current = null;
      detectorRef.current?.close();
      detectorRef.current = null;
      canvasSizedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canStart = status === "ready" || status === "no-pose";

  return {
    // refs
    videoRef,
    canvasRef,
    // status
    status,
    statusMessage,
    // selection
    exercises: EXERCISE_LIST,
    exerciseId,
    setExerciseId,
    exerciseMeta: metaFor(exerciseId),
    target,
    setTarget,
    // live
    running,
    repCount,
    phase,
    progress,
    liveCues,
    bodyVisible,
    // controls
    canStart,
    startSet,
    pauseSet,
    resetSet,
    endSet,
    // coach
    coachState,
    coachResponse,
    lastSummary,
    coachError,
    provider,
    applyNextSet,
  };
}

export type CoachSession = ReturnType<typeof useCoachSession>;
