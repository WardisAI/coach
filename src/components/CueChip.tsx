import type { FormFlag } from "../lib/exercises/types";

/** Live coaching cue rendered as a severity-coloured broadcast pill. */
export function CueChip({ flag }: { flag: FormFlag }) {
  return (
    <span className={`cue-chip cue-chip--${flag.severity}`}>
      <span className="cue-chip__dot" aria-hidden="true" />
      {flag.label}
    </span>
  );
}
