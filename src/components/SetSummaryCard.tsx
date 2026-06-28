import type { SetSummaryCardProps } from "./ui-types";

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function Sparkline({ values }: { values: number[] }) {
  if (values.length === 0) return null;

  const w = 100;
  const h = 30;
  const pad = 2;
  const span = h - pad * 2;
  const y = (q: number) => pad + (1 - clamp01(q)) * span;

  const pts =
    values.length === 1
      ? [
          `0,${y(values[0])}`,
          `${w},${y(values[0])}`,
        ]
      : values.map((q, i) => `${(i / (values.length - 1)) * w},${y(q)}`);

  const last = values[values.length - 1];

  return (
    <svg
      className="spark-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke="var(--coral)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={w} cy={y(last)} r={2.6} fill="var(--coral)" />
    </svg>
  );
}

export function SetSummaryCard({ summary }: SetSummaryCardProps) {
  const tempoSec = summary.avgTempoMs > 0 ? summary.avgTempoMs / 1000 : 0;
  const qualityPct = Math.round(clamp01(summary.avgQuality) * 100);

  return (
    <div className="summary card">
      <div className="summary__head">
        <span className="mono-label">Last set</span>
        <span className="mono-label mono-label--ink">
          {(summary.durationMs / 1000).toFixed(0)}s total
        </span>
      </div>

      <div className="summary__stats">
        <div className="stat">
          <span className="stat__label">Reps</span>
          <span className="stat__value">{summary.reps}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Avg tempo</span>
          <span className="stat__value">
            {tempoSec > 0 ? tempoSec.toFixed(1) : "—"}
            {tempoSec > 0 ? <span className="stat__value-sm">s</span> : null}
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">Quality</span>
          <span className="stat__value">
            {qualityPct}
            <span className="stat__value-sm">%</span>
          </span>
          <div className="qual-bar">
            <div
              className="qual-bar__fill"
              style={{ width: `${qualityPct}%` }}
            />
          </div>
        </div>
      </div>

      {summary.repQualities.length > 0 ? (
        <div className="summary__spark">
          <span className="mono-label mono-label--ink">Per-rep quality</span>
          <Sparkline values={summary.repQualities} />
        </div>
      ) : null}

      {summary.topFaults.length > 0 ? (
        <div className="summary__faults">
          {summary.topFaults.map((f) => (
            <span
              key={f.code}
              className={`fault-chip fault-chip--${f.severity}`}
            >
              {f.label}
              <span className="fault-chip__n">×{f.count}</span>
            </span>
          ))}
        </div>
      ) : (
        <p className="summary__clean">No repeat faults — clean work.</p>
      )}
    </div>
  );
}
