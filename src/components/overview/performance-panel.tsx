"use client";

import { useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { ChartLegend, LineChart, type ChartSeries } from "@/components/charts/line-chart";
import { Delta, Segmented, Skeleton } from "@/components/ui/primitives";
import { compact, money, shortDate } from "@/lib/format";
import { RANGES, type RangeKey } from "@/lib/ranges";
import type { SeriesPoint } from "@/lib/types";

export function PerformancePanel() {
  const { refreshing } = usePortfolio();
  const [range, setRange] = useState<RangeKey>("1Y");
  const [scope, setScope] = useState<"all" | "ex-equity">("all");
  const [points, setPoints] = useState<SeriesPoint[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [asTable, setAsTable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const equity = scope === "ex-equity" ? "&equity=exclude" : "";
        const res = await fetch(`/api/series?range=${range}${equity}`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error ?? "Could not load performance history");
        setPoints(data.points as SeriesPoint[]);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load performance history");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range, scope, refreshing]);

  const series = useMemo<ChartSeries[]>(() => {
    if (!points || points.length === 0) return [];
    return [
      {
        key: "value",
        label: "Portfolio value",
        color: "var(--color-accent)",
        fill: true,
        points: points.map((p) => ({ date: p.date, value: p.value })),
      },
      {
        key: "cost",
        label: "Invested capital",
        color: "#6b6b73",
        dim: true,
        points: points.map((p) => ({ date: p.date, value: p.cost })),
      },
    ];
  }, [points]);

  const change = useMemo(() => {
    if (!points || points.length < 2) return null;
    const first = points[0];
    const last = points[points.length - 1];
    const absolute = last.value - first.value;
    // Contributions made during the window are not performance, so the return
    // is measured against the capital that was actually at work.
    const contributed = last.cost - first.cost;
    const gain = absolute - contributed;
    return {
      absolute,
      gain,
      pct: first.value > 0 ? (gain / first.value) * 100 : 0,
      contributed,
      from: first.date,
    };
  }, [points]);

  // Month-end values — the table view, so no number on this chart is only
  // reachable by hovering it.
  const monthly = useMemo(() => {
    if (!points) return [];
    const byMonth = new Map<string, SeriesPoint>();
    for (const point of points) byMonth.set(point.date.slice(0, 7), point);
    return [...byMonth.values()].reverse();
  }, [points]);

  return (
    <section className="panel">
      <header className="flex flex-wrap items-start justify-between gap-5 px-5 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-medium tracking-[-0.012em] text-ink">Portfolio performance</h2>
          {change ? (
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] text-ink-3">
              <Delta value={change.gain} size="md" />
              <Delta value={change.pct} kind="percent" />
              <span className="min-w-0 text-ink-4">
                market movement since {shortDate(change.from)}
                {Math.abs(change.contributed) > 1 &&
                  ` · S$ ${money(change.contributed, "SGD")} contributed`}
                {scope === "ex-equity" && " · excludes employer equity"}
              </span>
            </p>
          ) : (
            <p className="mt-1.5 text-[12px] text-ink-4">
              {scope === "ex-equity"
                ? "Value of your brokerage holdings only, converted to SGD each day — employer equity excluded."
                : "Value of everything you hold, converted to SGD each day."}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <Segmented
            label="Equity scope"
            value={scope}
            onChange={setScope}
            options={[
              { key: "all", label: "All" },
              { key: "ex-equity", label: "Ex. equity" },
            ]}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setAsTable((prev) => !prev)}
            aria-pressed={asTable}
          >
            {asTable ? "View chart" : "View as table"}
          </button>
          <Segmented
            label="Time range"
            value={range}
            onChange={setRange}
            options={RANGES.map((r) => ({ key: r.key, label: r.label }))}
          />
        </div>
      </header>

      <div className="mt-2 px-2 pb-3">
        {loading && !points ? (
          <div className="px-3 py-6">
            <Skeleton className="h-[244px] w-full" />
          </div>
        ) : error ? (
          <p className="px-4 py-16 text-center text-[12.5px] text-ink-4">{error}</p>
        ) : asTable ? (
          <div className="max-h-[268px] overflow-y-auto px-3">
            <table className="grid-table table-fixed">
              <thead>
                <tr>
                  <th className="w-[110px]">Month end</th>
                  <th className="num">Value&nbsp;· SGD</th>
                  <th className="num">Invested&nbsp;· SGD</th>
                  <th className="num">P/L&nbsp;· SGD</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((point) => (
                  <tr key={point.date} className="row-hover">
                    <td className="text-ink-2">{shortDate(point.date)}</td>
                    <td className="num text-ink">{money(point.value, "SGD")}</td>
                    <td className="num text-ink-2">{money(point.cost, "SGD")}</td>
                    <td className="num">
                      <Delta value={point.value - point.cost} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-3">
            <LineChart
              series={series}
              loading={loading}
              ariaLabel="Portfolio value in Singapore dollars over time, with invested capital for comparison"
              format={(value) => compact(value)}
              formatFull={(value) => `S$ ${money(value, "SGD")}`}
            />
          </div>
        )}
      </div>

      {!asTable && (
        <footer className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
          <ChartLegend series={series} />
          <p className="text-[11px] text-ink-4">Positions valued at each day&rsquo;s close and that day&rsquo;s FX rate.</p>
        </footer>
      )}
    </section>
  );
}
