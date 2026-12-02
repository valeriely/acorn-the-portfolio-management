"use client";

import { useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { GrowthChart, GrowthLegend } from "@/components/charts/growth-chart";
import { Segmented, Skeleton } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/switch";
import { money, monthYear, shortDate } from "@/lib/format";
import { RANGES, type RangeKey } from "@/lib/ranges";
import type { SeriesPoint } from "@/lib/types";

/* ---------------------------------------------------------------------------
   How your portfolio grew: the gain the market gave you over the chosen
   range, with the money you put in taken out, then the chart of worth
   against money put in. Employer equity can be left out with the switch.
--------------------------------------------------------------------------- */

const PERIOD: Record<RangeKey, { title: string; added: string }> = {
  "1M": { title: "Last month", added: "this past month" },
  "3M": { title: "Last 3 months", added: "in the last 3 months" },
  "6M": { title: "Last 6 months", added: "in the last 6 months" },
  "1Y": { title: "Last 12 months", added: "this past year" },
  ALL: { title: "Since you started", added: "along the way" },
};

const sgd = (v: number) => `S$${money(Math.abs(v), "SGD", { decimals: 0 })}`;

export function PerformancePanel() {
  const { refreshing } = usePortfolio();
  const [range, setRange] = useState<RangeKey>("1Y");
  const [withEquity, setWithEquity] = useState(true);
  const [points, setPoints] = useState<SeriesPoint[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [asTable, setAsTable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const equity = withEquity ? "" : "&equity=exclude";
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
  }, [range, withEquity, refreshing]);

  const change = useMemo(() => {
    if (!points || points.length < 2) return null;
    const first = points[0];
    const last = points[points.length - 1];
    // Money put in during the range isn't growth, so it comes out of the gain.
    const contributed = last.cost - first.cost;
    const gain = last.value - first.value - contributed;
    // The percentage is against the money actually at work (Modified Dietz):
    // what you started with, plus each deposit weighted by how much of the
    // range it was invested for. Dividing by the starting value alone
    // overstates it when most of the money went in later.
    const span = points.length - 1;
    let atWork = first.value;
    for (let i = 1; i < points.length; i += 1) {
      atWork += (points[i].cost - points[i - 1].cost) * ((span - i) / span);
    }
    if (!(atWork > 0)) atWork = first.value;
    // A range that reaches back before your first purchase starts when you did.
    const months = RANGES.find((r) => r.key === range)?.months;
    const expected = new Date();
    if (months) expected.setMonth(expected.getMonth() - months);
    const lateStart = months !== null && months !== undefined && first.date > new Date(expected.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
    return { gain, pct: atWork > 0 ? (gain / atWork) * 100 : 0, contributed, from: first.date, lateStart };
  }, [points, range]);

  // Month-end values: the table view, so nothing on the chart is hover-only.
  const monthly = useMemo(() => {
    if (!points) return [];
    const byMonth = new Map<string, SeriesPoint>();
    for (const point of points) byMonth.set(point.date.slice(0, 7), point);
    return [...byMonth.values()].reverse();
  }, [points]);

  const behind = Boolean(points?.some((p) => p.value < p.cost));
  const period = PERIOD[range];
  const up = (change?.gain ?? 0) >= 0;

  return (
    <section className="panel rounded-2xl" aria-labelledby="growth-title">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 px-5 pt-5 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <h2 id="growth-title" className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
            How your portfolio grew
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {!change
              ? period.title
              : range === "ALL" || change.lateStart
                ? `Since you started, on ${shortDate(change.from)}`
                : `${period.title}, since ${shortDate(change.from)}`}
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="flex h-8 items-center rounded-[7px] bg-white/[0.035] px-2.5 max-sm:h-auto">
            <Switch checked={withEquity} onChange={setWithEquity}>
              Include employer equity
            </Switch>
          </div>
          <Segmented
            label="Time range"
            value={range}
            onChange={setRange}
            options={RANGES.map((r) => ({ key: r.key, label: r.label }))}
          />
          <button
            type="button"
            className="btn h-8 w-8 px-0 max-sm:h-11 max-sm:w-11"
            onClick={() => setAsTable((prev) => !prev)}
            aria-pressed={asTable}
            aria-label={asTable ? "Show as chart" : "Show as table"}
            title={asTable ? "Show as chart" : "Show as table"}
          >
            {asTable ? <ChartIcon /> : <TableIcon />}
          </button>
        </div>
      </header>

      <div className="px-5 sm:px-6">
        {change ? (
          <div className="mt-4">
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className={`figure text-[32px] font-semibold leading-tight ${up ? "text-pos" : "text-neg"}`}>
                {up ? "+" : "−"}
                {sgd(change.gain)}
              </span>
              <span className={`tnum text-[14px] font-semibold ${up ? "text-pos" : "text-neg"}`}>
                {up ? "+" : "−"}
                {Math.abs(change.pct).toFixed(1)}% from the market
              </span>
            </p>
            <p className="mt-1 text-[13.5px] text-ink-2">
              {Math.abs(change.contributed) < 1
                ? `No new money went in ${period.added}, so this is all the market.`
                : change.contributed > 0
                  ? `Not counting the ${sgd(change.contributed)} you added ${period.added}`
                  : `Not counting the ${sgd(change.contributed)} you took out ${period.added}`}
              {!withEquity && ", or your employer equity"}
            </p>
          </div>
        ) : (
          loading && <Skeleton className="mt-4 h-[58px] w-[280px]" />
        )}
      </div>

      <div className="mt-3 px-3 pb-4 sm:px-4">
        {loading && !points ? (
          <div className="px-2 py-4">
            <Skeleton className="h-[260px] w-full" />
          </div>
        ) : error ? (
          <p className="px-4 py-16 text-center text-[13px] text-ink-3">{error}</p>
        ) : asTable ? (
          <div className="px-2">
            <p className="mb-1 text-[12.5px] text-ink-3">Each month&rsquo;s last valued day. All amounts in S$.</p>
            <div className="max-h-[300px] overflow-auto">
              <table className="grid-table dense min-w-[280px] text-[12.5px] sm:text-[13.5px]">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">Worth</th>
                    <th className="num">Put in</th>
                    <th className="num">Ahead</th>
                  </tr>
                </thead>
                <tbody>
                  {monthly.map((point) => {
                    const gap = point.value - point.cost;
                    return (
                      <tr key={point.date} className="row-hover">
                        <td className="text-ink-2">{monthYear(point.date)}</td>
                        <td className="num text-ink">{money(point.value, "SGD", { decimals: 0 })}</td>
                        <td className="num text-ink-2">{money(point.cost, "SGD", { decimals: 0 })}</td>
                        <td className={`num ${gap >= 0 ? "text-pos" : "text-neg"}`}>{money(gap, "SGD", { decimals: 0, sign: true })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <GrowthChart points={points ?? []} loading={loading} />
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-5 py-4 sm:px-6">
        {asTable ? <span /> : <GrowthLegend behind={behind} />}
        <p className="text-[13px] text-ink-2">Valued at each day&rsquo;s closing price and exchange rate.</p>
      </footer>
    </section>
  );
}

function TableIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
      <rect x="2.25" y="3" width="11.5" height="10" rx="1.6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M2.25 6.5h11.5M2.25 9.75h11.5M6.25 6.5V13" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
      <path d="M2.5 12.5l3.5-4 3 2.5 4.5-6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
