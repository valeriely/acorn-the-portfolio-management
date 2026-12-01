/** A thick progress bar with labelled markers (e.g. 25 / 50 / 75%). */
export function ProgressBar({
  value,
  label,
  valueText,
  markers = [],
}: {
  /** 0–1. */
  value: number;
  label: string;
  /** Read out by screen readers, e.g. "S$166 of S$1,000 a month". */
  valueText: string;
  /** Positions (0–1) with the text shown under each. */
  markers?: Array<{ at: number; text: string }>;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={valueText}
        className="relative h-3.5 overflow-hidden rounded-full bg-equity-track"
      >
        {/* The Overview "You put in" card's gradient: Lagoon teal → Sea glass → Fern. */}
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${pct}%`,
            backgroundImage: "linear-gradient(90deg, #2B8A9A 0%, #3FA8A0 55%, #5E8A40 100%)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18)",
          }}
        />
        {markers.map((m) => (
          <span key={m.at} aria-hidden="true" className="absolute inset-y-0 w-px bg-bg/80" style={{ left: `${m.at * 100}%` }} />
        ))}
      </div>
      {markers.length > 0 && (
        <div className="relative mt-1.5 h-4 text-[12px] text-ink-2" aria-hidden="true">
          {markers.map((m) => (
            <span key={m.at} className="tnum absolute -translate-x-1/2" style={{ left: `${m.at * 100}%` }}>
              {m.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
