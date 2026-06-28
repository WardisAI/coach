import type { ExercisePickerProps } from "./ui-types";
import { IconMinus, IconPlus } from "./icons";

const MIN_TARGET = 1;
const MAX_TARGET = 50;

export function ExercisePicker({
  exercises,
  selectedId,
  target,
  disabled = false,
  onSelect,
  onTargetChange,
}: ExercisePickerProps) {
  const clamp = (n: number) => Math.max(MIN_TARGET, Math.min(MAX_TARGET, n));

  return (
    <section
      className={"picker" + (disabled ? " picker--disabled" : "")}
      aria-disabled={disabled}
    >
      <div className="picker__head">
        <span className="mono-label">Exercise</span>
      </div>

      <div className="picker__grid" role="radiogroup" aria-label="Exercise">
        {exercises.map((ex) => {
          const active = ex.id === selectedId;
          return (
            <button
              key={ex.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={"ex-chip" + (active ? " ex-chip--active" : "")}
              disabled={disabled}
              onClick={() => onSelect(ex.id)}
            >
              <span className="ex-chip__glyph" aria-hidden="true">
                {ex.glyph}
              </span>
              <span className="ex-chip__body">
                <span className="ex-chip__name">{ex.name}</span>
                <span className="ex-chip__blurb">{ex.blurb}</span>
              </span>
              <span className="ex-chip__mark" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="picker__head">
        <span className="mono-label">Target reps</span>
        <div className="stepper">
          <button
            type="button"
            className="stepper__btn"
            aria-label="Decrease target reps"
            disabled={disabled || target <= MIN_TARGET}
            onClick={() => onTargetChange(clamp(target - 1))}
          >
            <IconMinus size={17} />
          </button>
          <span className="stepper__value" aria-live="polite">
            {target}
          </span>
          <button
            type="button"
            className="stepper__btn"
            aria-label="Increase target reps"
            disabled={disabled || target >= MAX_TARGET}
            onClick={() => onTargetChange(clamp(target + 1))}
          >
            <IconPlus size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
