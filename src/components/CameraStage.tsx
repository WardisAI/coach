import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { CameraStageProps } from "./ui-types";
import { CueChip } from "./CueChip";
import { RepDial } from "./RepDial";
import { Spinner } from "./icons";

const pad = (n: number) => String(Math.max(0, Math.trunc(n))).padStart(2, "0");

type Overlay = {
  tone: "load" | "hint" | "idle" | "error";
  eyebrow: string;
  title: React.ReactNode;
  body: string;
  spinner: boolean;
};

function resolveOverlay(p: CameraStageProps): Overlay | null {
  const { status, statusMessage, framingHint, running, bodyVisible } = p;

  if (status === "error") {
    return {
      tone: "error",
      eyebrow: "Camera trouble",
      title: "Something went sideways",
      body: statusMessage || "Check your camera permissions and try again.",
      spinner: false,
    };
  }
  if (status === "loading-model") {
    return {
      tone: "load",
      eyebrow: "Warming up",
      title: (
        <>
          Loading the <em>pose</em> model
        </>
      ),
      body: "Reading joints on-device — your video never leaves this tab.",
      spinner: true,
    };
  }
  if (status === "requesting-camera") {
    return {
      tone: "load",
      eyebrow: "Permission",
      title: "Allow camera to begin",
      body: "Pose runs locally in the browser. Nothing is uploaded.",
      spinner: false,
    };
  }
  if (running && (!bodyVisible || status === "no-pose")) {
    return {
      tone: "hint",
      eyebrow: "Lost you",
      title: "Step into frame",
      body: framingHint,
      spinner: false,
    };
  }
  if (!running) {
    return {
      tone: "idle",
      eyebrow: "Ready when you are",
      title: "Set the frame, then start",
      body: framingHint,
      spinner: false,
    };
  }
  return null;
}

export function CameraStage(props: CameraStageProps) {
  const {
    videoRef,
    canvasRef,
    exerciseName,
    repCount,
    target,
    phase,
    progress,
    liveCues,
    running,
    status,
  } = props;

  const reduce = useReducedMotion();
  const overlay = resolveOverlay(props);
  const live = running && status === "ready";
  const phaseText = phase && phase.trim() ? phase : "—";

  return (
    <section className="stage" aria-label="Camera stage">
      <div className="stage__frame">
        <video
          ref={videoRef}
          className="stage__video"
          muted
          playsInline
          autoPlay
        />
        <canvas ref={canvasRef} className="stage__canvas" />

        {/* broadcast exercise tag */}
        <div className={"stage__tag" + (live ? " stage__tag--live" : "")}>
          <span className="stage__tag-dot" aria-hidden="true" />
          {live ? "Live" : exerciseName}
        </div>

        {/* live cue chips */}
        {liveCues.length > 0 ? (
          <div className="stage__cues">
            <AnimatePresence initial={false}>
              {liveCues.map((cue) => (
                <motion.div
                  key={cue.code}
                  layout={!reduce}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24, filter: "blur(6px)" }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, x: 0, filter: "blur(0px)" }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24, filter: "blur(6px)" }}
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                >
                  <CueChip flag={cue} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        ) : null}

        {/* lower-third scoreboard */}
        <div className="stage__lower">
          <div className="stage__count">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={repCount}
                className="stage__count-now"
                initial={
                  reduce
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.5, y: 12 }
                }
                animate={
                  reduce
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1, y: 0 }
                }
                exit={
                  reduce
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 1.4, y: -10 }
                }
                transition={
                  reduce
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 520, damping: 26 }
                }
              >
                {pad(repCount)}
              </motion.span>
            </AnimatePresence>
            <span className="stage__count-sep">/</span>
            <span className="stage__count-target">
              {pad(target)}
              <span className="stage__count-cap">reps</span>
            </span>
          </div>

          <div className="stage__phase">
            <div className="stage__phase-label">Phase</div>
            <div className="stage__phase-value">{phaseText}</div>
          </div>

          <div className="stage__tempo">
            <RepDial progress={progress} />
            <span className="stage__tempo-cap">Tempo</span>
          </div>
        </div>

        {/* centered status overlay */}
        <AnimatePresence>
          {overlay ? (
            <motion.div
              key={overlay.tone + overlay.eyebrow}
              className={
                "stage__overlay" +
                (overlay.tone === "error" ? " stage__overlay--error" : "")
              }
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.35 }}
            >
              {overlay.spinner ? (
                <Spinner size={34} className="stage__overlay-spinner" />
              ) : null}
              <div className="stage__overlay-eyebrow">{overlay.eyebrow}</div>
              <div className="stage__overlay-title">{overlay.title}</div>
              <p className="stage__overlay-body">{overlay.body}</p>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  );
}
