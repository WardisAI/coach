import {
  AppHeader,
  ExercisePicker,
  CameraStage,
  ControlBar,
  CoachPanel,
  Reveal,
} from "./components";
import { useCoachSession } from "./hooks/useCoachSession";
import "./styles/layout.css";

export default function App() {
  const s = useCoachSession();

  return (
    <div className="app-shell">
      <div className="app-main">
        <AppHeader provider={s.provider} />

        <div className="coach-layout">
          <Reveal variant="fade-up">
            <CameraStage
              videoRef={s.videoRef}
              canvasRef={s.canvasRef}
              status={s.status}
              statusMessage={s.statusMessage}
              exerciseName={s.exerciseMeta.name}
              framingHint={s.exerciseMeta.framingHint}
              repCount={s.repCount}
              target={s.target}
              phase={s.phase}
              progress={s.progress}
              liveCues={s.liveCues}
              bodyVisible={s.bodyVisible}
              running={s.running}
            />
          </Reveal>

          <div className="coach-rail">
            <Reveal variant="fade-right" delay={0.05}>
              <ExercisePicker
                exercises={s.exercises}
                selectedId={s.exerciseId}
                target={s.target}
                disabled={s.running}
                onSelect={s.setExerciseId}
                onTargetChange={s.setTarget}
              />
            </Reveal>

            <Reveal variant="fade-right" delay={0.1}>
              <ControlBar
                running={s.running}
                canStart={s.canStart}
                repCount={s.repCount}
                onStart={s.startSet}
                onPause={s.pauseSet}
                onReset={s.resetSet}
                onEndSet={s.endSet}
              />
            </Reveal>

            <Reveal variant="fade-right" delay={0.15}>
              <CoachPanel
                state={s.coachState}
                lastSummary={s.lastSummary}
                response={s.coachResponse}
                errorMessage={s.coachError}
                onUseNextSet={s.applyNextSet}
              />
            </Reveal>
          </div>
        </div>
      </div>

      <footer className="coach-footer">
        <span>Coach — pose by MediaPipe, in your browser</span>
        <span>
          Research tips via{" "}
          <a href="https://you.com" target="_blank" rel="noopener noreferrer">
            You.com
          </a>
        </span>
      </footer>
    </div>
  );
}
