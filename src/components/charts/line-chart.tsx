"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { labelIndices, niceTicks, paddedDomain } from "./scale";
import { compact, monthYear, shortDate } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Line chart
   ---------------------------------------------------------------------------
   Built by hand rather than with a chart library so the marks can follow one
   spec exactly: 2px lines, a 10% area wash clipped to the plot, hairline solid
   gridlines one step off the surface, an 8px end marker with a 2px surface
   ring, and one direct label at the line end instead of a value on every point.

   The crosshair snaps to the nearest date, so the reader aims at a day rather
   than at a 2px line, and arrow keys move the same cursor for keyboard use.
--------------------------------------------------------------------------- */

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  points: Array<{ date: string; value: number }>;
  /** Only the lead series carries a fill; context lines stay unfilled. */
  fill?: boolean;
  width?: number;
  /** Render as a recessive context line. */
  dim?: boolean;
}

export interface ChartMarker {
  date: string;
  label: string;
  tone: "pos" | "neg" | "neutral";
}

const PAD = { top: 18, right: 18, bottom: 26, left: 58 };

export function LineChart({
  series,
  height = 268,
  markers = [],
  format = (value: number) => compact(value),
  formatFull = (value: number) => value.toLocaleString("en-SG", { maximumFractionDigits: 2 }),
  loading = false,
  ariaLabel,
}: {
  series: ChartSeries[];
  height?: number;
  markers?: ChartMarker[];
  format?: (value: number) => string;
  formatFull?: (value: number) => string;
  loading?: boolean;
  ariaLabel: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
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

  const lead = series[0];
  const axis = useMemo(() => lead?.points.map((p) => p.date) ?? [], [lead]);

  const lookups = useMemo(
    () => series.map((s) => new Map(s.points.map((p) => [p.date, p.value]))),
    [series],
  );

  const domain = useMemo(
    () => paddedDomain(series.flatMap((s) => s.points.map((p) => p.value))),
    [series],
  );

  const plotWidth = Math.max(width - PAD.left - PAD.right, 10);
  const plotHeight = Math.max(height - PAD.top - PAD.bottom, 10);

  const x = useCallback(
    (index: number) => PAD.left + (axis.length <= 1 ? plotWidth / 2 : (index / (axis.length - 1)) * plotWidth),
    [axis.length, plotWidth],
  );
  const y = useCallback(
    (value: number) => PAD.top + plotHeight - ((value - domain[0]) / (domain[1] - domain[0] || 1)) * plotHeight,
    [domain, plotHeight],
  );

  const ticks = useMemo(() => niceTicks(domain[0], domain[1], 4), [domain]);
  const xLabels = useMemo(() => labelIndices(axis.length, Math.max(2, Math.min(7, Math.floor(plotWidth / 92)))), [axis.length, plotWidth]);

  const paths = useMemo(
    () =>
      series.map((s, seriesIndex) => {
        const lookup = lookups[seriesIndex];
        let line = "";
        let open = false;
        for (let i = 0; i < axis.length; i += 1) {
          const value = lookup.get(axis[i]);
          if (value === undefined) {
            open = false;
            continue;
          }
          line += `${open ? "L" : "M"}${x(i).toFixed(2)} ${y(value).toFixed(2)}`;
          open = true;
        }
        const firstIndex = axis.findIndex((date) => lookup.has(date));
        const lastIndex = (() => {
          for (let i = axis.length - 1; i >= 0; i -= 1) if (lookup.has(axis[i])) return i;
          return -1;
        })();
        const area =
          s.fill && line && firstIndex >= 0
            ? `${line}L${x(lastIndex).toFixed(2)} ${(PAD.top + plotHeight).toFixed(2)}L${x(firstIndex).toFixed(2)} ${(PAD.top + plotHeight).toFixed(2)}Z`
            : "";
        const endValue = lastIndex >= 0 ? lookup.get(axis[lastIndex]) : undefined;
        return { line, area, lastIndex, endValue };
      }),
    [series, lookups, axis, x, y, plotHeight],
  );

  const onPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (axis.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = (position - PAD.left) / plotWidth;
    setCursor(Math.max(0, Math.min(axis.length - 1, Math.round(ratio * (axis.length - 1)))));
  };

  const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (axis.length === 0) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setCursor((prev) => {
        const next = (prev ?? axis.length - 1) + step;
        return Math.max(0, Math.min(axis.length - 1, next));
      });
    }
    if (event.key === "Home") setCursor(0);
    if (event.key === "End") setCursor(axis.length - 1);
    if (event.key === "Escape") setCursor(null);
  };

  if (axis.length === 0) {
    return (
      <div ref={wrap} style={{ height }} className="flex items-center justify-center text-[12.5px] text-ink-4">
        Not enough history to plot yet.
      </div>
    );
  }

  const cursorDate = cursor === null ? null : axis[cursor];
  const tooltipLeft = cursor === null ? 0 : (x(cursor) / width) * 100;
  const markerIndex = new Map<string, ChartMarker[]>();
  for (const marker of markers) {
    const list = markerIndex.get(marker.date) ?? [];
    list.push(marker);
    markerIndex.set(marker.date, list);
  }

  return (
    <div ref={wrap} className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        className={`block touch-none outline-none transition-opacity ${loading ? "opacity-55" : "opacity-100"}`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setCursor(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setCursor(null)}
      >
        <defs>
          <clipPath id="plot-clip">
            <rect x={PAD.left} y={PAD.top} width={plotWidth} height={plotHeight} />
          </clipPath>
        </defs>

        {/* Gridlines: hairline, solid, one step off the surface. */}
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
              x={PAD.left - 10}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-ink-4 text-[10.5px]"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {format(tick)}
            </text>
          </g>
        ))}

        {xLabels.map((index) => (
          <text
            key={index}
            x={x(index)}
            y={height - 8}
            textAnchor={index === 0 ? "start" : index === axis.length - 1 ? "end" : "middle"}
            className="fill-ink-4 text-[10.5px]"
          >
            {monthYear(axis[index])}
          </text>
        ))}

        <g clipPath="url(#plot-clip)">
          {series.map((s, index) => (
            <g key={s.key}>
              {paths[index].area && <path d={paths[index].area} fill={s.color} fillOpacity={0.1} />}
              <path
                d={paths[index].line}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width ?? (s.dim ? 1.5 : 2)}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={s.dim ? 0.75 : 1}
                strokeDasharray={undefined}
              />
            </g>
          ))}

          {/* Transaction markers sit on the lead series at the date they happened. */}
          {markers.map((marker, index) => {
            const position = axis.indexOf(marker.date);
            if (position < 0) return null;
            const value = lookups[0].get(marker.date);
            if (value === undefined) return null;
            const tone =
              marker.tone === "pos" ? "var(--color-pos)" : marker.tone === "neg" ? "var(--color-neg)" : "var(--color-ink-2)";
            return (
              <circle
                key={`${marker.date}-${index}`}
                cx={x(position)}
                cy={y(value)}
                r={4}
                fill={tone}
                stroke="var(--color-panel)"
                strokeWidth="2"
              />
            );
          })}
        </g>

        {/* One direct label, at the end of the lead line. */}
        {paths[0]?.endValue !== undefined && (
          <circle
            cx={x(paths[0].lastIndex)}
            cy={y(paths[0].endValue)}
            r={4}
            fill={lead.color}
            stroke="var(--color-panel)"
            strokeWidth="2"
          />
        )}

        <line
          x1={PAD.left}
          x2={PAD.left + plotWidth}
          y1={PAD.top + plotHeight}
          y2={PAD.top + plotHeight}
          stroke="var(--color-axis)"
          strokeWidth="1"
          shapeRendering="crispEdges"
        />

        {cursor !== null && (
          <g>
            <line
              x1={x(cursor)}
              x2={x(cursor)}
              y1={PAD.top}
              y2={PAD.top + plotHeight}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
              shapeRendering="crispEdges"
            />
            {series.map((s, index) => {
              const value = lookups[index].get(axis[cursor]);
              if (value === undefined) return null;
              return (
                <circle
                  key={s.key}
                  cx={x(cursor)}
                  cy={y(value)}
                  r={4}
                  fill={s.color}
                  stroke="var(--color-panel)"
                  strokeWidth="2"
                />
              );
            })}
          </g>
        )}
      </svg>

      {cursorDate && (
        <div
          className="pointer-events-none absolute top-1 z-10 w-max min-w-[148px] -translate-x-1/2 rounded-lg border border-line-strong bg-overlay px-2.5 py-2 shadow-[0_14px_32px_-10px_rgba(0,0,0,0.85)]"
          style={{ left: `clamp(84px, ${tooltipLeft}%, calc(100% - 84px))` }}
        >
          <p className="text-[10.5px] text-ink-3">{shortDate(cursorDate)}</p>
          <div className="mt-1.5 flex flex-col gap-1">
            {series.map((s, index) => {
              const value = lookups[index].get(cursorDate);
              if (value === undefined) return null;
              return (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5">
                    <svg width="10" height="2" aria-hidden="true">
                      <rect width="10" height="2" rx="1" fill={s.color} />
                    </svg>
                    <span className="text-[11px] text-ink-3">{s.label}</span>
                  </span>
                  <span className="tnum text-[12px] font-medium text-ink">{formatFull(value)}</span>
                </div>
              );
            })}
            {markerIndex.get(cursorDate)?.map((marker, index) => (
              <p key={index} className="mt-0.5 border-t border-line pt-1 text-[11px] text-ink-2">
                {marker.label}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Line keys, mirroring the marks — always present once there are two series. */
export function ChartLegend({ series }: { series: ChartSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex items-center gap-4">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <svg width="11" height="2" aria-hidden="true">
            <rect width="11" height="2" rx="1" fill={s.color} opacity={s.dim ? 0.75 : 1} />
          </svg>
          <span className="text-[11.5px] text-ink-3">{s.label}</span>
        </li>
      ))}
    </ul>
  );
}
