"use client";

import { useState } from "react";
import { money, percent } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Allocation bar
   ---------------------------------------------------------------------------
   Part-to-whole at a glance. Segments are separated by a 2px gap in the surface
   colour rather than by a stroke, the palette is the validated categorical set
   in fixed order (so a holding keeps its colour as others come and go), and the
   tail folds into a neutral "Other" instead of inventing a ninth hue.

   The legend below doubles as the table view: every segment's value and share
   is readable without hovering anything.
--------------------------------------------------------------------------- */

export interface AllocationSlice {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
}

const SERIES = [
  "var(--color-s1)",
  "var(--color-s2)",
  "var(--color-s3)",
  "var(--color-s4)",
  "var(--color-s5)",
  "var(--color-s6)",
];
const OTHER = "#5c5c62";

export function AllocationBar({
  slices,
  maxSlices = 6,
  height = 9,
}: {
  slices: AllocationSlice[];
  maxSlices?: number;
  height?: number;
}) {
  const [active, setActive] = useState<string | null>(null);

  const sorted = [...slices].filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, maxSlices);
  const tail = sorted.slice(maxSlices);

  const segments = [
    ...head.map((slice, index) => ({ ...slice, color: SERIES[index] })),
    ...(tail.length > 0
      ? [
          {
            id: "__other",
            label: "Other",
            sublabel: `${tail.length} holding${tail.length === 1 ? "" : "s"}`,
            value: tail.reduce((sum, s) => sum + s.value, 0),
            color: OTHER,
          },
        ]
      : []),
  ];

  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const lastRowStart = segments.length - (segments.length % 2 === 0 ? 2 : 1);
  if (total <= 0) {
    return <p className="text-[12.5px] text-ink-4">Nothing to allocate yet.</p>;
  }

  return (
    <div>
      <div className="flex w-full items-stretch overflow-hidden rounded-[3px]" style={{ height, gap: 2 }}>
        {segments.map((segment) => (
          <div
            key={segment.id}
            role="presentation"
            onMouseEnter={() => setActive(segment.id)}
            onMouseLeave={() => setActive(null)}
            title={`${segment.label} — ${percent((segment.value / total) * 100)}`}
            className="h-full transition-opacity duration-150"
            style={{
              width: `${(segment.value / total) * 100}%`,
              minWidth: 3,
              background: segment.color,
              opacity: active && active !== segment.id ? 0.4 : 1,
            }}
          />
        ))}
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {segments.map((segment, index) => (
          <li
            key={segment.id}
            onMouseEnter={() => setActive(segment.id)}
            onMouseLeave={() => setActive(null)}
            className={`flex items-baseline justify-between gap-3 py-[7px] ${
              // One column on phones (rule under all but the last item); two from
              // `sm` up, where the last row may hold one or two items.
              index === segments.length - 1
                ? ""
                : index >= lastRowStart
                  ? "border-b border-line-faint sm:border-b-0"
                  : "border-b border-line-faint"
            }`}
          >
            <span className="flex min-w-0 items-baseline gap-2">
              <span
                className="mt-[3px] h-[7px] w-[7px] shrink-0 rounded-[2px]"
                style={{ background: segment.color, opacity: active && active !== segment.id ? 0.4 : 1 }}
              />
              <span className="truncate text-[12px] text-ink-2">{segment.label}</span>
              {segment.sublabel && <span className="shrink-0 text-[11px] text-ink-4">{segment.sublabel}</span>}
            </span>
            <span className="flex shrink-0 items-baseline gap-2.5">
              <span className="tnum text-[12px] text-ink">{money(segment.value, "SGD")}</span>
              <span className="tnum w-[42px] text-right text-[11.5px] text-ink-3">
                {percent((segment.value / total) * 100, { decimals: 1 })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
