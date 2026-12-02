"use client";

import { useEffect, useRef, useState } from "react";
import { niceTicks } from "./scale";
import { monthYear, shares as formatShares, shortDate } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Vesting timeline
   ---------------------------------------------------------------------------
   Columns capped at 24px with a 4px rounded cap and a square foot on the
   baseline. Vested tranches are filled; scheduled ones are outlined — shape,
   not just colour, carries the distinction, so the chart survives being
   printed, or read by someone who can't separate the two hues.
--------------------------------------------------------------------------- */

export interface VestBar {
  date: string;
  shares: number;
  vested: boolean;
  label: string;
}

const PAD = { top: 16, right: 8, bottom: 30, left: 44 };

export function VestingTimeline({ bars, height = 190 }: { bars: VestBar[]; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const element = wrap.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  if (bars.length === 0) {
    return <p className="py-8 text-center text-[12.5px] text-ink-4">No vesting events recorded.</p>;
  }

  const plotWidth = Math.max(width - PAD.left - PAD.right, 10);
  const plotHeight = Math.max(height - PAD.top - PAD.bottom, 10);
  // Leave headroom so the tallest column never touches the frame.
  const max = Math.max(...bars.map((b) => b.shares));
  const ticks = niceTicks(0, max * 1.12, 3).filter((tick) => tick <= max * 1.12);
  const top = Math.max(ticks[ticks.length - 1] ?? max, max * 1.06);

  const band = plotWidth / bars.length;
  const barWidth = Math.min(24, Math.max(6, band - 14));
  const y = (value: number) => PAD.top + plotHeight - (value / (top || 1)) * plotHeight;

  const showEvery = Math.ceil(bars.length / Math.max(2, Math.floor(plotWidth / 64)));

  return (
    <div ref={wrap} className="relative w-full">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="Vesting schedule by tranche">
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
              x={PAD.left - 9}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-ink-4 text-[11px]"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tick.toLocaleString("en-SG")}
            </text>
          </g>
        ))}

        {bars.map((bar, index) => {
          const centre = PAD.left + band * index + band / 2;
          const barHeight = Math.max(2, PAD.top + plotHeight - y(bar.shares));
          const radius = Math.min(4, barHeight / 2);
          const dim = active !== null && active !== index;

          return (
            <g key={`${bar.date}-${index}`} opacity={dim ? 0.45 : 1} className="transition-opacity duration-150">
              {/* Hit target is wider than the mark. */}
              <rect
                x={centre - band / 2}
                y={PAD.top}
                width={band}
                height={plotHeight}
                fill="transparent"
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
              />
              <path
                d={`M${centre - barWidth / 2} ${PAD.top + plotHeight}
                    L${centre - barWidth / 2} ${y(bar.shares) + radius}
                    Q${centre - barWidth / 2} ${y(bar.shares)} ${centre - barWidth / 2 + radius} ${y(bar.shares)}
                    L${centre + barWidth / 2 - radius} ${y(bar.shares)}
                    Q${centre + barWidth / 2} ${y(bar.shares)} ${centre + barWidth / 2} ${y(bar.shares) + radius}
                    L${centre + barWidth / 2} ${PAD.top + plotHeight} Z`}
                fill={bar.vested ? "var(--color-equity-held)" : "transparent"}
                stroke={bar.vested ? "none" : "var(--color-accent)"}
                strokeWidth={bar.vested ? 0 : 1.25}
                strokeDasharray={bar.vested ? undefined : "3 2"}
                pointerEvents="none"
              />
              {index % showEvery === 0 && (
                <text x={centre} y={height - 10} textAnchor="middle" className="fill-ink-4 text-[11px]">
                  {monthYear(bar.date)}
                </text>
              )}
            </g>
          );
        })}

        <line
          x1={PAD.left}
          x2={PAD.left + plotWidth}
          y1={PAD.top + plotHeight}
          y2={PAD.top + plotHeight}
          stroke="var(--color-axis)"
          strokeWidth="1"
          shapeRendering="crispEdges"
        />
      </svg>

      {active !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-lg border border-line-strong bg-overlay px-2.5 py-1.5 shadow-[0_14px_32px_-10px_rgba(0,0,0,0.85)]"
          style={{
            left: `clamp(70px, ${((PAD.left + (plotWidth / bars.length) * (active + 0.5)) / width) * 100}%, calc(100% - 70px))`,
          }}
        >
          <p className="tnum text-[12.5px] font-medium text-ink">{formatShares(bars[active].shares)} shares</p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            {bars[active].vested ? "Vested" : "Scheduled for"} {shortDate(bars[active].date)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-4">{bars[active].label}</p>
        </div>
      )}

      <ul className="mt-3 flex items-center gap-4 pl-[44px]">
        <li className="flex items-center gap-1.5">
          <svg width="9" height="9" aria-hidden="true">
            <rect width="9" height="9" rx="2" fill="var(--color-equity-held)" />
          </svg>
          <span className="text-[11.5px] text-ink-3">Vested</span>
        </li>
        <li className="flex items-center gap-1.5">
          <svg width="9" height="9" aria-hidden="true">
            <rect x="0.6" y="0.6" width="7.8" height="7.8" rx="1.6" fill="none" stroke="var(--color-accent)" strokeWidth="1.2" strokeDasharray="2 1.5" />
          </svg>
          <span className="text-[11.5px] text-ink-3">Scheduled</span>
        </li>
      </ul>
    </div>
  );
}
