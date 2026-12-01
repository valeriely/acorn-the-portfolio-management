/* ---------------------------------------------------------------------------
   Stacked bar: parts of a whole, side by side, as on Employer equity ("Where
   your shares are") and Stock holdings ("What you own"). Each segment carries
   its own tooltip and accessible name, so the bar reads without the legend.
--------------------------------------------------------------------------- */

export interface StackedSegment {
  id: string;
  value: number;
  color: string;
  /** Tooltip and accessible name, e.g. "AMZN · S$87,442 · 42%". */
  label: string;
}

export function StackedBar({ segments, label }: { segments: StackedSegment[]; label: string }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
  return (
    <div className="flex h-4 gap-[3px] overflow-hidden rounded-[6px]" role="group" aria-label={label}>
      {segments
        .filter((s) => s.value > 0)
        .map((s) => (
          <span
            key={s.id}
            role="img"
            aria-label={s.label}
            title={s.label}
            className="min-w-[3px]"
            style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
          />
        ))}
    </div>
  );
}
