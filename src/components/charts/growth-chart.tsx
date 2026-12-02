"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { labelIndices, niceTicks, paddedDomain } from "./scale";
import { money, monthYear } from "@/lib/format";
import type { SeriesPoint } from "@/lib/types";

/* ---------------------------------------------------------------------------
   Growth chart (Overview): what the portfolio is worth against the money put
   into it. The gap between the two lines is the point, so it's shaded: green
   where you're ahead of what you put in, red where you're behind. Hollow dots
   on the lower line mark the days money went in (a deposit or a vest).

   Hand-built like the line chart: the crosshair snaps to the nearest day,
   and the arrow keys move it for keyboard use.
--------------------------------------------------------------------------- */

const PAD = { top: 14, right: 12, bottom: 30, left: 46 };
const WORTH = "var(--color-accent)";
const PUT_IN = "var(--color-ink-3)";
/** Markers closer than this (px) merge into one, so busy months stay readable. */
const MARKER_GAP = 18;

const sgd = (v: number) => `S$${money(Math.abs(v), "SGD", { decimals: 0 })}`;
const signed = (v: number) => `${v < 0 ? "−" : "+"}${sgd(v)}`;

/** "250k", "1.2m": the axis labels in the mockup's lower case. */
function axisLabel(v: number) {
  const abs = Math.abs(v);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1_000_000) return `${trim(v / 1_000_000)}m`;
  if (abs >= 1_000) return `${trim(v / 1_000)}k`;
  return `${Math.round(v)}`;
}

const dayMonthYear = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).replace("Sept", "Sep");
const dayMonth = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep");

/** Money put in on each day it went up, in SGD. */
export function moneyAdded(points: SeriesPoint[]): Map<string, number> {
  const out = new Map<string, number>();
  if (points.length < 2) return out;
  const top = Math.max(...points.map((p) => p.cost), 1);
  const threshold = Math.max(50, top * 0.004);
  for (let i = 1; i < points.length; i += 1) {
    const step = points[i].cost - points[i - 1].cost;
    if (step >= threshold) out.set(points[i].date, step);
  }
  return out;
}

export function GrowthChart({
  points,
  height = 280,
  loading = false,
}: {
  points: SeriesPoint[];
  height?: number;
  loading?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const clipId = useId();
  const [width, setWidth] = useState(880);
  const [cursor, setCursor] = useState<number | null>(null);

  useEffect(() => {
    const element = wrap.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const domain = useMemo(() => paddedDomain(points.flatMap((p) => [p.value, p.cost]), 0.06), [points]);
  const plotWidth = Math.max(width - PAD.left - PAD.right, 10);
  const plotHeight = Math.max(height - PAD.top - PAD.bottom, 10);

  const x = useCallback(
    (i: number) => PAD.left + (points.length <= 1 ? plotWidth / 2 : (i / (points.length - 1)) * plotWidth),
    [points.length, plotWidth],
  );
  const y = useCallback(
    (v: number) => PAD.top + plotHeight - ((v - domain[0]) / (domain[1] - domain[0] || 1)) * plotHeight,
    [domain, plotHeight],
  );

  const ticks = useMemo(() => niceTicks(domain[0], domain[1], 4), [domain]);
  const short = points.length > 1 && points.length < 100;
  const xLabels = useMemo(
    () => labelIndices(points.length, Math.max(2, Math.min(7, Math.floor(plotWidth / (short ? 70 : 96))))),
    [points.length, plotWidth, short],
  );

  const paths = useMemo(() => {
    let worth = "";
    let putIn = "";
    let ahead = "";
    let behind = "";
    const P = (px: number, py: number) => `${px.toFixed(2)} ${py.toFixed(2)}`;
    points.forEach((p, i) => {
      worth += `${i ? "L" : "M"}${P(x(i), y(p.value))}`;
      putIn += `${i ? "L" : "M"}${P(x(i), y(p.cost))}`;
    });
    // The gap between the lines, one slice per day; a slice where the lines
    // cross splits at the crossing so each part takes its own colour.
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const d0 = a.value - a.cost;
      const d1 = b.value - b.cost;
      const x0 = x(i);
      const x1 = x(i + 1);
      if (d0 >= 0 === d1 >= 0) {
        const quad = `M${P(x0, y(a.value))}L${P(x1, y(b.value))}L${P(x1, y(b.cost))}L${P(x0, y(a.cost))}Z`;
        if (d0 >= 0) ahead += quad;
        else behind += quad;
      } else {
        const t = d0 / (d0 - d1);
        const xc = x0 + (x1 - x0) * t;
        const yc = y(a.value + (b.value - a.value) * t);
        const first = `M${P(x0, y(a.value))}L${P(xc, yc)}L${P(x0, y(a.cost))}Z`;
        const second = `M${P(xc, yc)}L${P(x1, y(b.value))}L${P(x1, y(b.cost))}Z`;
        if (d0 >= 0) {
          ahead += first;
          behind += second;
        } else {
          behind += first;
          ahead += second;
        }
      }
    }
    return { worth, putIn, ahead, behind };
  }, [points, x, y]);

  const added = useMemo(() => moneyAdded(points), [points]);
  const markers = useMemo(() => {
    const out: number[] = [];
    points.forEach((p, i) => {
      if (!added.has(p.date)) return;
      const last = out[out.length - 1];
      if (last !== undefined && x(i) - x(last) < MARKER_GAP) out[out.length - 1] = i;
      else out.push(i);
    });
    return out;
  }, [points, added, x]);

  const onPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = (position - PAD.left) / plotWidth;
    setCursor(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
  };

  const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setCursor((prev) => Math.max(0, Math.min(points.length - 1, (prev ?? points.length - 1) + step)));
    }
    if (event.key === "Home") setCursor(0);
    if (event.key === "End") setCursor(points.length - 1);
    if (event.key === "Escape") setCursor(null);
  };

  if (points.length === 0) {
    return (
      <div ref={wrap} style={{ height }} className="flex items-center justify-center text-[13px] text-ink-3">
        Not enough history to draw yet.
      </div>
    );
  }

  const last = points.length - 1;
  const active = cursor === null ? null : points[cursor];
  const gap = active ? active.value - active.cost : 0;
  // The tooltip sits beside the crosshair, flipping left near the right edge,
  // and never leaves the chart (on a phone it may cover the crosshair).
  const tipWidth = Math.min(264, width - 16);
  const flip = cursor !== null && x(cursor) + 14 + tipWidth > width - 8;
  const tipLeft =
    cursor === null ? 0 : Math.max(8, Math.min(width - tipWidth - 8, flip ? x(cursor) - 14 - tipWidth : x(cursor) + 14));

  return (
    <div ref={wrap} className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="img"
        aria-label="What your portfolio is worth over time, against the money you put in"
        tabIndex={0}
        className={`block touch-none outline-none transition-opacity ${loading ? "opacity-55" : "opacity-100"}`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setCursor(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setCursor(null)}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={PAD.left} y={PAD.top - 6} width={plotWidth + 6} height={plotHeight + 6} />
          </clipPath>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={PAD.left + plotWidth}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--color-grid)"
              strokeWidth="1"
              shapeRendering="crispEdges"
            />
            <text
              x={PAD.left - 12}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-ink-3 text-[11.5px]"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {axisLabel(tick)}
            </text>
          </g>
        ))}

        {xLabels.map((i) => (
          <text
            key={i}
            x={x(i)}
            y={height - 8}
            textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
            className="fill-ink-3 text-[11.5px]"
          >
            {short ? dayMonth(points[i].date) : monthYear(points[i].date)}
          </text>
        ))}

        <g clipPath={`url(#${clipId})`}>
          {paths.ahead && <path d={paths.ahead} fill="var(--color-pos)" fillOpacity={0.12} />}
          {paths.behind && <path d={paths.behind} fill="var(--color-neg)" fillOpacity={0.14} />}
          <path d={paths.putIn} fill="none" stroke={PUT_IN} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          <path d={paths.worth} fill="none" stroke={WORTH} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {markers.map((i) => (
            <circle
              key={points[i].date}
              cx={x(i)}
              cy={y(points[i].cost)}
              r={4.5}
              fill="var(--color-panel)"
              stroke="var(--color-ink)"
              strokeWidth={1.5}
            />
          ))}
        </g>

        <circle cx={x(last)} cy={y(points[last].value)} r={4.5} fill={WORTH} stroke="var(--color-panel)" strokeWidth={2} />

        {cursor !== null && active && (
          <g pointerEvents="none">
            <line
              x1={x(cursor)}
              x2={x(cursor)}
              y1={PAD.top}
              y2={PAD.top + plotHeight}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
              strokeDasharray="3 3"
              shapeRendering="crispEdges"
            />
            <circle cx={x(cursor)} cy={y(active.cost)} r={3.5} fill={PUT_IN} stroke="var(--color-panel)" strokeWidth={2} />
            <circle cx={x(cursor)} cy={y(active.value)} r={4.5} fill={WORTH} stroke="var(--color-panel)" strokeWidth={2} />
          </g>
        )}
      </svg>

      {active && cursor !== null && (
        <div
          className="pointer-events-none absolute top-6 z-10 rounded-xl border border-line-strong bg-overlay px-3.5 py-3 shadow-[0_14px_32px_-10px_rgba(0,0,0,0.85)]"
          style={{ left: tipLeft, width: tipWidth }}
        >
          <p className="text-[13px] font-semibold text-ink">{dayMonthYear(active.date)}</p>
          <dl className="mt-2 flex flex-col gap-1 text-[12.5px]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">Worth</dt>
              <dd className="tnum text-ink">{sgd(active.value)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">You&rsquo;d put in</dt>
              <dd className="tnum text-ink">{sgd(active.cost)}</dd>
            </div>
            {added.has(active.date) && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Added that day</dt>
                <dd className="tnum text-ink">{signed(added.get(active.date) ?? 0)}</dd>
              </div>
            )}
            <div className={`flex justify-between gap-3 font-semibold ${gap >= 0 ? "text-pos" : "text-neg"}`}>
              <dt>{gap >= 0 ? "Ahead of what you put in" : "Behind what you put in"}</dt>
              <dd className="tnum">{signed(gap)}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}

/** The chart's key: the two lines, the shaded gap, and the money-added dot. */
export function GrowthLegend({ behind }: { behind: boolean }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-2">
      <li className="flex items-center gap-2">
        <span className="h-[2px] w-3.5 rounded-full" style={{ background: WORTH }} aria-hidden="true" />
        Worth
      </li>
      <li className="flex items-center gap-2">
        <span className="h-[2px] w-3.5 rounded-full" style={{ background: PUT_IN }} aria-hidden="true" />
        Money you put in
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-[3px] bg-pos/20" aria-hidden="true" />
        Ahead of what you put in
      </li>
      {behind && (
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-neg/20" aria-hidden="true" />
          Behind
        </li>
      )}
      <li className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-ink bg-panel" aria-hidden="true" />
        Money added (deposit or vest)
      </li>
    </ul>
  );
}
