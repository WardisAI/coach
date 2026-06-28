import type { ControlBarProps } from "./ui-types";
import { IconFlag, IconPause, IconPlay, IconReset } from "./icons";

export function ControlBar({
  running,
  canStart,
  repCount,
  onStart,
  onPause,
  onReset,
  onEndSet,
}: ControlBarProps) {
  return (
    <div className="controls">
      {running ? (
        <div className="controls__row">
          <button type="button" className="btn btn-ghost" onClick={onPause}>
            <IconPause size={16} />
            Pause
          </button>
          <button
            type="button"
            className="btn btn-coral"
            onClick={onEndSet}
            disabled={repCount === 0}
          >
            <IconFlag size={16} />
            End set &amp; coach
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-coral btn-block"
          onClick={onStart}
          disabled={!canStart}
        >
          <IconPlay size={16} />
          Start set
        </button>
      )}

      <button type="button" className="btn btn-ghost btn-block" onClick={onReset}>
        <IconReset size={15} />
        Reset
      </button>
    </div>
  );
}
