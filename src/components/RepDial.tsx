/** Circular tempo ring driven by 0..1 progress within the current rep. */
export function RepDial({
  progress,
  size = 70,
}: {
  progress: number;
  size?: number;
}) {
  const p = Math.max(0, Math.min(1, progress));
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const center = size / 2;

  return (
    <svg
      className="tempo-ring"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke="rgba(255,245,238,0.2)"
        strokeWidth={stroke}
      />
      <circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke="var(--coral)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - p)}
        transform={`rotate(-90 ${center} ${center})`}
        style={{ transition: "stroke-dashoffset 0.18s linear" }}
      />
    </svg>
  );
}
