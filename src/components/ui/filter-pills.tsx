"use client";

/* Single-choice filter pills: the selected one filled light, the rest
   outlined. Real buttons with aria-pressed; 44px tall on phones. */

export interface FilterPill<T extends string> {
  key: T;
  label: string;
  count?: number;
}

export function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<FilterPill<T>>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors max-sm:h-11 ${
              on
                ? "border-ink bg-ink text-bg"
                : "border-line-strong text-ink-2 hover:border-white/30 hover:text-ink"
            }`}
          >
            {o.label}
            {o.count !== undefined && <span className={`tnum ${on ? "text-bg/70" : "text-ink-3"}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
