"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, usePortfolio } from "@/components/data-context";
import { Warning } from "@/components/ui/icons";
import { PageHeader, PanelHeader, Segmented, Skeleton, Ticker } from "@/components/ui/primitives";
import type { Analysis, Slice } from "@/lib/analysis";
import { money, percent } from "@/lib/format";
import { FUNDS, REGIONS, SECTORS } from "@/lib/reference";

/* ---------------------------------------------------------------------------
   Analysis: where the money sits (region, sector, currency), how concentrated
   it is, how it tilts against a benchmark, and dividend income by year.
--------------------------------------------------------------------------- */

const CONCENTRATION_WARNING = 20; // a single holding above this % is flagged

function TiltBadge({ tilt }: { tilt: number }) {
  if (Math.abs(tilt) < 0.5) return <span className="text-[11px] text-ink-4">in line</span>;
  const over = tilt > 0;
  return (
    <span
      className={`tnum rounded-[5px] px-1.5 py-px text-[11px] ${over ? "bg-s4/15 text-s4" : "bg-s1/15 text-s1"}`}
      title={over ? "You hold more of this than the benchmark" : "You hold less of this than the benchmark"}
    >
      {over ? "+" : "−"}
      {Math.abs(tilt).toFixed(1)} pts
    </span>
  );
}

/** One exposure list: a bar per slice, with the benchmark marked on it. */
function ExposurePanel({
  title,
  description,
  slices,
  benchmarkLabel,
}: {
  title: string;
  description: string;
  slices: Slice[];
  benchmarkLabel?: string;
}) {
  const visible = slices.filter((s) => s.pct >= 0.05 || (s.benchmarkPct ?? 0) >= 0.5);
  const scale = Math.max(...visible.map((s) => Math.max(s.pct, s.benchmarkPct ?? 0)), 1);
  return (
    <section className="panel flex flex-col">
      <PanelHeader className="px-5 pt-5" title={title} description={description} />
      <ul className="flex flex-col gap-3 px-5 pb-5 pt-4">
        {visible.map((s) => {
          const unclassified = s.key === "Unclassified";
          return (
            <li key={s.key} title={s.holdings.map((h) => `${h.ticker} S$ ${money(h.valueSGD, "SGD", { decimals: 0 })}`).join("\n")}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className={`min-w-0 truncate ${unclassified ? "text-ink-4" : "text-ink-2"}`}>{s.key}</span>
                <span className="flex shrink-0 items-baseline gap-2">
                  {s.tilt !== undefined && !unclassified && <TiltBadge tilt={s.tilt} />}
                  <span className="tnum w-[46px] text-right text-ink">{percent(s.pct, { decimals: 1 })}</span>
                </span>
              </div>
              <div className="relative h-2 rounded-full bg-white/[0.05]">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${unclassified ? "bg-ink-4" : "bg-accent"}`}
                  style={{ width: `${(s.pct / scale) * 100}%` }}
                />
                {s.benchmarkPct !== undefined && s.benchmarkPct > 0 && (
                  <span
                    className="absolute -top-1 h-4 w-[2px] rounded-full bg-ink"
                    style={{ left: `calc(${(s.benchmarkPct / scale) * 100}% - 1px)` }}
                    title={`${benchmarkLabel}: ${s.benchmarkPct.toFixed(1)}%`}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {benchmarkLabel && (
        <footer className="mt-auto flex items-center gap-4 border-t border-line px-5 py-3 text-[11px] text-ink-4">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-full bg-accent" /> You
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-[2px] rounded-full bg-ink" /> {benchmarkLabel}
          </span>
        </footer>
      )}
    </section>
  );
}

export default function AnalysisPage() {
  const { store, refreshing } = usePortfolio();
  const { run } = useAction();
  const [benchmark, setBenchmark] = useState<"allworld" | "sp500">("allworld");
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const classified = useRef(false);

  const load = useCallback(async () => {
    try {
      // First visit: fill in any missing sectors, regions and fund profiles.
      if (!classified.current) {
        classified.current = true;
        await fetch("/api/classify", { method: "POST" });
      }
      const res = await fetch(`/api/analysis?benchmark=${benchmark}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "Could not load the analysis");
      setData(json as Analysis);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the analysis");
    }
  }, [benchmark]);

  // Reload when the benchmark changes, and whenever portfolio data refreshes
  // (an edit, a new transaction, new prices).
  useEffect(() => {
    void load();
  }, [load, refreshing]);

  const updateInstrument = async (id: string, patch: Record<string, string>) => {
    await run((send) => send(`/api/instruments/${encodeURIComponent(id)}`, "PATCH", patch), { success: "Classification saved" });
  };

  if (error) {
    return (
      <div className="panel flex items-start gap-3 p-5">
        <span className="mt-0.5 text-neg">
          <Warning />
        </span>
        <p className="text-[13px] text-ink-2">{error}</p>
      </div>
    );
  }

  const c = data?.concentration;
  const benchmarkLabel = data?.benchmark.label;
  const years = data?.dividendsByYear ?? [];
  const shownYear = years.find((y) => y.year === year) ?? years.at(-1);
  const maxYear = Math.max(...years.map((y) => y.totalSGD), 1);
  const instruments = store?.instruments ?? [];
  const held = new Set(c?.holdings.map((h) => h.id));

  return (
    <div>
      <PageHeader
        title="Analysis"
        description="Where your money sits, how concentrated it is, and how it compares with the market. ETFs are counted by what they hold inside."
        actions={
          <Segmented
            label="Benchmark"
            value={benchmark}
            onChange={setBenchmark}
            options={[
              { key: "allworld", label: "vs All-World" },
              { key: "sp500", label: "vs S&P 500" },
            ]}
          />
        }
      />

      {!data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[260px] w-full" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {data.unclassified.length > 0 && (
            <section className="panel flex flex-wrap items-center gap-x-4 gap-y-2 border-s4/30 px-5 py-3.5">
              <span className="text-s4">
                <Warning />
              </span>
              <p className="flex-1 text-[12.5px] text-ink-2">
                {data.unclassified.map((u) => u.ticker).join(", ")}{" "}
                {data.unclassified.length === 1 ? "isn't" : "aren't"} classified yet, so{" "}
                {data.unclassified.length === 1 ? "it shows" : "they show"} as “Unclassified”. Pick{" "}
                {data.unclassified.length === 1 ? "its" : "their"} type in Classifications below.
              </p>
            </section>
          )}

          {/* Concentration */}
          <section className="panel">
            <PanelHeader
              className="px-5 pt-5"
              title="Concentration"
              description="How much of your portfolio each holding makes up. ETFs count as one holding here."
            />
            <div className="grid grid-cols-2 gap-4 px-5 pt-4 sm:grid-cols-4">
              {[
                { label: "Largest holding", value: c!.top1, warn: c!.top1 > CONCENTRATION_WARNING },
                { label: "Top 3", value: c!.top3 },
                { label: "Top 5", value: c!.top5 },
              ].map((s) => (
                <div key={s.label}>
                  <p className="eyebrow">{s.label}</p>
                  <p className={`figure mt-1.5 text-[22px] font-semibold ${s.warn ? "text-s4" : "text-ink"}`}>
                    {percent(s.value, { decimals: 1 })}
                  </p>
                </div>
              ))}
              <div>
                <p className="eyebrow">Behaves like</p>
                <p className="figure mt-1.5 text-[22px] font-semibold text-ink">
                  {c!.effectiveHoldings.toFixed(1)}
                  <span className="ml-1.5 text-[13px] font-normal text-ink-3">equal holdings</span>
                </p>
              </div>
            </div>
            <ul className="mt-4 flex flex-col gap-2 border-t border-line px-5 py-4">
              {c!.holdings.map((h) => {
                const warn = h.pct > CONCENTRATION_WARNING;
                return (
                  <li key={h.id} className="grid grid-cols-[64px_1fr_120px_56px] items-center gap-3 text-[12.5px]">
                    <Link href={`/holdings/${h.id}`}>
                      <Ticker symbol={h.ticker} />
                    </Link>
                    <div className="h-2 rounded-full bg-white/[0.05]">
                      <div
                        className={`h-full rounded-full ${warn ? "bg-s4" : "bg-accent"}`}
                        style={{ width: `${(h.pct / (c!.holdings[0]?.pct || 1)) * 100}%` }}
                      />
                    </div>
                    <span className="tnum text-right text-ink-3">S$ {money(h.valueSGD, "SGD", { decimals: 0 })}</span>
                    <span className={`tnum text-right ${warn ? "font-medium text-s4" : "text-ink"}`}>
                      {percent(h.pct, { decimals: 1 })}
                    </span>
                  </li>
                );
              })}
            </ul>
            {c!.top1 > CONCENTRATION_WARNING && (
              <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">
                <span className="text-s4">{c!.holdings[0].ticker}</span> is {percent(c!.top1, { decimals: 1 })} of
                your portfolio. A single holding above {CONCENTRATION_WARNING}% means one company&rsquo;s ups and downs
                move your whole portfolio.
              </p>
            )}
          </section>

          {/* Exposure */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ExposurePanel
              title="Region"
              description={`Where the businesses are. Marker: ${benchmarkLabel}.`}
              slices={data.regions}
              benchmarkLabel={benchmarkLabel}
            />
            <ExposurePanel
              title="Sector"
              description={`What the businesses do. Marker: ${benchmarkLabel}.`}
              slices={data.sectors}
              benchmarkLabel={benchmarkLabel}
            />
            <ExposurePanel
              title="Currency"
              description="The currency each holding trades in."
              slices={data.currencies}
            />
          </div>
          <p className="-mt-1 px-1 text-[11.5px] leading-relaxed text-ink-4">
            Tilt = your share minus the benchmark&rsquo;s, in percentage points. Benchmark and fund make-ups are approximate
            published weights as of {data.benchmark.asOf}; regions for individual stocks are based on where they&rsquo;re
            listed. Hover a row to see which holdings make it up.
          </p>

          {/* Dividends by year */}
          <section className="panel">
            <PanelHeader
              className="px-5 pt-5"
              title="Dividend income by year"
              description="Dividends you've actually received, after fees and withholding tax, in SGD."
              action={
                <Link href="/dividends" className="btn btn-ghost">
                  Dividends
                </Link>
              }
            />
            {years.length === 0 ? (
              <p className="px-5 py-10 text-center text-[12.5px] text-ink-4">
                No dividends recorded yet. Record them from the Dividends page and they&rsquo;ll appear here by year.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-6 px-5 pb-5 pt-5 md:grid-cols-[1fr_280px]">
                <div className="flex h-[180px] items-end gap-3" role="group" aria-label="Dividends by year">
                  {years.map((y) => {
                    const prev = years.find((p) => p.year === y.year - 1);
                    const change = prev && prev.totalSGD > 0 ? ((y.totalSGD - prev.totalSGD) / prev.totalSGD) * 100 : null;
                    const selected = shownYear?.year === y.year;
                    return (
                      <button
                        key={y.year}
                        type="button"
                        onClick={() => setYear(y.year)}
                        aria-pressed={selected}
                        className="group flex h-full min-w-[44px] flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <span className="tnum text-[11.5px] text-ink-2">S$ {money(y.totalSGD, "SGD", { decimals: 0 })}</span>
                        {change !== null && (
                          <span className={`tnum text-[10.5px] ${change >= 0 ? "text-pos" : "text-neg"}`}>
                            {percent(change, { sign: true, decimals: 0 })}
                          </span>
                        )}
                        <span
                          className={`w-full max-w-[64px] rounded-t-md transition-colors ${selected ? "bg-accent" : "bg-accent/35 group-hover:bg-accent/60"}`}
                          style={{ height: `${Math.max(4, (y.totalSGD / maxYear) * 120)}px` }}
                        />
                        <span className={`text-[12px] ${selected ? "font-medium text-ink" : "text-ink-3"}`}>{y.year}</span>
                      </button>
                    );
                  })}
                </div>
                {shownYear && (
                  <div>
                    <p className="eyebrow">{shownYear.year} by holding</p>
                    <ul className="mt-2.5 flex flex-col gap-2">
                      {shownYear.byHolding.map((h) => (
                        <li key={h.ticker} className="flex items-center justify-between gap-3 text-[12.5px]">
                          <Ticker symbol={h.ticker} />
                          <span className="tnum text-ink-2">S$ {money(h.valueSGD, "SGD")}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Classifications */}
          <section className="panel" id="classifications">
            <PanelHeader
              className="px-5 pt-5"
              title="Classifications"
              description="What each holding counts as. Filled in automatically where possible; change anything that looks wrong."
            />
            <div className="mt-3 overflow-x-auto border-t border-line">
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Holding</th>
                    <th className="w-[230px]">Sector / fund type</th>
                    <th className="w-[190px]">Region</th>
                  </tr>
                </thead>
                <tbody>
                  {instruments
                    .filter((i) => held.has(i.id))
                    .map((i) => (
                      <tr key={i.id} className="row-hover">
                        <td className="overflow-hidden">
                          <span className="flex items-center gap-2.5">
                            <Ticker symbol={i.ticker} />
                            <span className="truncate text-[12.5px] text-ink-2">{i.name}</span>
                          </span>
                        </td>
                        {i.kind === "etf" ? (
                          <td colSpan={2}>
                            <select
                              className="input h-8"
                              value={i.fund ?? ""}
                              onChange={(e) => void updateInstrument(i.id, { fund: e.target.value })}
                              aria-label={`Fund type for ${i.ticker}`}
                            >
                              <option value="">Unclassified fund…</option>
                              {Object.entries(FUNDS).map(([key, f]) => (
                                <option key={key} value={key}>
                                  {f.label}: {f.description}
                                </option>
                              ))}
                            </select>
                          </td>
                        ) : (
                          <>
                            <td>
                              <select
                                className="input h-8"
                                value={i.sector ?? ""}
                                onChange={(e) => void updateInstrument(i.id, { sector: e.target.value })}
                                aria-label={`Sector for ${i.ticker}`}
                              >
                                <option value="">Unclassified…</option>
                                {SECTORS.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className="input h-8"
                                value={i.region ?? ""}
                                onChange={(e) => void updateInstrument(i.id, { region: e.target.value })}
                                aria-label={`Region for ${i.ticker}`}
                              >
                                <option value="">Unclassified…</option>
                                {REGIONS.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
