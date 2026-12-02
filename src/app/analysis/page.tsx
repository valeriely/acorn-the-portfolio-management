"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Insights } from "@/components/analysis/insights";
import { ModeSwitch, type ViewMode } from "@/components/analysis/mode-switch";
import { MoneyMap } from "@/components/analysis/money-map";
import { ClassSelect, CustomFundForm } from "@/components/analysis/class-select";
import { OwnCategories } from "@/components/analysis/own-categories";
import { useAction, usePortfolio } from "@/components/data-context";
import { Warning } from "@/components/ui/icons";
import { PageHeader, PanelHeader, Segmented, Skeleton, Ticker } from "@/components/ui/primitives";
import type { Analysis, Slice } from "@/lib/analysis";
import { money, percent } from "@/lib/format";
import { FUNDS, guessFund, REGIONS, SECTORS } from "@/lib/reference";
import type { Instrument } from "@/lib/types";
import { SECTION, shade } from "@/lib/section-colors";

/* ---------------------------------------------------------------------------
   Analysis: where the money sits (region, sector, currency), how concentrated
   it is, how it tilts against a benchmark, and dividend income by year.
--------------------------------------------------------------------------- */

const CONCENTRATION_WARNING = 20; // a single holding above this % is flagged
/** Concentration bars are drawn on a fixed scale, so the limit line never moves. */
const CONCENTRATION_SCALE = 45;

/** Warning triangle in the caution colour. */
function CautionIcon({ size = 13, label }: { size?: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      className="shrink-0 text-caution"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d="M8 2.8l5.4 9.4H2.6L8 2.8z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8 6.4v2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="10.8" r="0.8" fill="currentColor" />
    </svg>
  );
}

/** Percentages: one decimal, "<0.1%" for tiny non-zero shares. */
const pctLabel = (v: number) => (v > 0 && v < 0.05 ? "<0.1%" : percent(v, { decimals: 1 }));

function TiltBadge({ tilt }: { tilt: number }) {
  if (Math.abs(tilt) < 0.5) return <span className="text-[11px] text-ink-4">in line</span>;
  const over = tilt > 0;
  return (
    <span
      className={`tnum rounded-[5px] px-1.5 py-px text-[11px] ${over ? "bg-s2/15 text-s2" : "bg-s1/15 text-s1"}`}
      title={over ? "You hold more of this than the benchmark" : "You hold less of this than the benchmark"}
    >
      {over ? "+" : "−"}
      {Math.abs(tilt).toFixed(1)} pts
    </span>
  );
}

/** A panel heading, styled like the card titles on every other page. */
function SectionTitle({ title, description }: { color?: string; title: string; description: string }) {
  return (
    <header className="px-5 pt-5">
      <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
      <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>
    </header>
  );
}

/** One exposure list: a bar per slice, with the benchmark marked on it. */
function ExposurePanel({
  id,
  color,
  title,
  description,
  slices,
  benchmarkLabel,
}: {
  id: string;
  color: string;
  title: string;
  description: string;
  slices: Slice[];
  benchmarkLabel?: string;
}) {
  const visible = slices.filter((s) => s.pct >= 0.05 || (s.benchmarkPct ?? 0) >= 0.5);
  const scale = Math.max(...visible.map((s) => Math.max(s.pct, s.benchmarkPct ?? 0)), 1);
  return (
    <section id={id} className="panel rounded-2xl flex scroll-mt-6 flex-col">
      <SectionTitle color={color} title={title} description={description} />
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
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${(s.pct / scale) * 100}%`, background: unclassified ? "var(--color-ink-4)" : color }}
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
            <span className="h-2 w-3 rounded-full" style={{ background: color }} /> You
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-[2px] rounded-full bg-ink" /> {benchmarkLabel}
          </span>
        </footer>
      )}
    </section>
  );
}

/** Under each Classifications dropdown: where the value came from, a reset
    for edited ones, and a suggested fund type for unrecognised ETFs. */
function Source({
  i,
  field,
  onReset,
  onPick,
}: {
  i: Instrument;
  field: "sector" | "region" | "fund";
  onReset: (i: Instrument, field: "sector" | "region" | "fund") => void;
  onPick?: (value: string) => void;
}) {
  const value = i[field];
  const by = i.classifiedBy?.[field];
  if (!value && field === "fund") {
    const guess = guessFund(i.name, i.ticker);
    if (guess && onPick)
      return (
        <p className="mt-1 text-[11px] text-ink-3">
          Suggested: <span className="text-ink-2">{FUNDS[guess].label}</span>{" "}
          <button type="button" onClick={() => onPick(guess)} className="ml-1 font-medium text-s1 hover:underline">
            Use this
          </button>
        </p>
      );
    return <p className="mt-1 text-[11px] text-ink-4">Couldn&rsquo;t tell from its name. Please pick one.</p>;
  }
  if (!value) return <p className="mt-1 text-[11px] text-ink-4">Not found automatically. Please pick one.</p>;
  if (by === "user")
    return (
      <p className="mt-1 text-[11px] text-ink-3">
        Edited by you.{" "}
        <button type="button" onClick={() => onReset(i, field)} className="font-medium text-ink-2 hover:text-ink hover:underline">
          Reset to auto
        </button>
      </p>
    );
  return <p className="mt-1 text-[11px] text-ink-4">Auto</p>;
}

/** Mirror the view in the address bar without navigating or scrolling. */
function syncUrl(view: ViewMode) {
  const url = new URL(window.location.href);
  if (url.searchParams.get("view") === view) return;
  url.searchParams.set("view", view);
  window.history.replaceState(window.history.state, "", url);
}

const SUBTITLE: Record<ViewMode, string> = {
  squirrel: "A quick look at how your money is spread out and how it's doing.",
  owl: "All the numbers in detail, compared with the wider market.",
};

export default function AnalysisPage() {
  const { store, refreshing, refresh } = usePortfolio();
  const { run } = useAction();
  const [benchmark, setBenchmark] = useState<"allworld" | "sp500">("allworld");
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const classified = useRef(false);
  // Squirrel = plain-English Insights; Owl = the full analysis. Saved in this
  // browser (where Acorn keeps view preferences) and mirrored in the URL as
  // ?view=squirrel|owl, so a link opens in the right mode. Default: Squirrel.
  const STORE_KEY = "acorn:view";
  const [mode, setMode] = useState<ViewMode>("squirrel");
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("view");
    let initial: ViewMode = "squirrel";
    if (fromUrl === "owl" || fromUrl === "squirrel") initial = fromUrl;
    else {
      try {
        const saved = localStorage.getItem(STORE_KEY) ?? localStorage.getItem("acorn:investor");
        if (saved === "owl" || saved === "serious") initial = "owl";
      } catch {
        /* default */
      }
    }
    setMode(initial);
    syncUrl(initial);
  }, []);
  const chooseMode = (next: ViewMode) => {
    setMode(next);
    syncUrl(next);
    try {
      localStorage.setItem(STORE_KEY, next);
    } catch {
      /* not remembered */
    }
  };
  // From an Insights card: switch to the full analysis at that section.
  const openSection = (section: string) => {
    chooseMode("owl");
    setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  // Read inside load() without making it re-run on every data refresh.
  const storeRef = useRef(store);
  storeRef.current = store;

  const load = useCallback(async () => {
    try {
      // First visit: fill in any missing sectors, regions and fund profiles,
      // but only when something actually needs it. (The sample data ships
      // classified, so the demo skips this lookup and loads straight away.)
      const current = storeRef.current;
      const needsClassifying = (current?.instruments ?? []).some((i) =>
        i.kind === "etf" ? !i.fund : !i.sector || !i.region,
      );
      // Decide once the portfolio has loaded (load runs again when it does).
      if (current && !classified.current) classified.current = !needsClassifying;
      if (current && !classified.current) {
        classified.current = true;
        const res = await fetch("/api/classify", { method: "POST" });
        // New tags: reload portfolio data too, so the map and the analysis
        // agree.
        if ((await res.json().catch(() => ({})))?.updated > 0) void refresh();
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

  type Field = "sector" | "region" | "fund";
  // A choice made here is marked as the user's own, so auto-fill never
  // overwrites it.
  const setField = async (i: Instrument, field: Field, value: string) => {
    await run(
      (send) =>
        send(`/api/instruments/${encodeURIComponent(i.id)}`, "PATCH", {
          [field]: value,
          classifiedBy: { ...(i.classifiedBy ?? {}), [field]: "user" },
        }),
      { success: "Classification saved" },
    );
  };
  // Back to automatic: clear the value, then let auto-fill set it again.
  const resetField = async (i: Instrument, field: Field) => {
    const { [field]: _dropped, ...rest } = i.classifiedBy ?? {};
    await run(
      async (send) => {
        await fetch(`/api/instruments/${encodeURIComponent(i.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [field]: "", classifiedBy: rest }),
        });
        await send(`/api/classify?id=${encodeURIComponent(i.id)}`, "POST");
      },
      { success: "Reset to automatic" },
    );
  };
  // Values users typed themselves, offered back in every dropdown.
  const userSectors = [...new Set((store?.instruments ?? []).map((x) => x.sector).filter((v): v is string => !!v && !(SECTORS as readonly string[]).includes(v)))];
  const userRegions = [...new Set((store?.instruments ?? []).map((x) => x.region).filter((v): v is string => !!v && !(REGIONS as readonly string[]).includes(v)))];
  const [customFundFor, setCustomFundFor] = useState<string | null>(null);
  const saveCustomFund = async (i: Instrument, f: { label: string; region: string; sector: string }) => {
    const done = await run(async (send) => {
      const created = await send<{ key: string }>("/api/custom-funds", "PUT", f);
      await send(`/api/instruments/${encodeURIComponent(i.id)}`, "PATCH", {
        fund: created.key,
        classifiedBy: { ...(i.classifiedBy ?? {}), fund: "user" },
      });
    }, { success: "Fund type saved" });
    if (done) setCustomFundFor(null);
  };
  const scrollToClassifications = () =>
    document.getElementById("classifications")?.scrollIntoView({ behavior: "smooth", block: "start" });

  if (error) {
    return (
      <div className="panel rounded-2xl flex items-start gap-3 p-5">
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
        title="Insights"
        titleAside={<ModeSwitch value={mode} onChange={chooseMode} />}
        description={SUBTITLE[mode]}
        actions={
          // Only the full analysis compares against an index.
          mode === "owl" && (
            <Segmented
              label="Benchmark"
              value={benchmark}
              onChange={setBenchmark}
              options={[
                { key: "allworld", label: "vs All-World" },
                { key: "sp500", label: "vs S&P 500" },
              ]}
            />
          )
        }
      />

      {!data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[260px] w-full" />
          ))}
        </div>
      ) : mode === "squirrel" ? (
        <div key="squirrel" className="mode-fade">
          <Insights data={data} onOpen={openSection} />
          <button
            type="button"
            onClick={() => {
              chooseMode("owl");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong px-5 py-4 text-[13.5px] text-ink-2 transition-colors hover:border-white/30 hover:text-ink"
          >
            Want every number? Switch to Owl mode for a deep dive <span aria-hidden="true">→</span>
          </button>
        </div>
      ) : (
        <div key="owl" className="mode-fade flex flex-col gap-4">
          {data.unclassified.length > 0 && (
            <section className="panel rounded-2xl flex flex-wrap items-center gap-x-4 gap-y-2 border-s2/40 px-5 py-3.5">
              <span className="text-s2">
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

          <MoneyMap data={data} instruments={instruments} customFunds={store?.customFunds} onClassify={scrollToClassifications} />

          {/* Concentration */}
          <section id="concentration" className="panel rounded-2xl scroll-mt-6">
            <SectionTitle
              color="var(--color-chart-bar)"
              title="Concentration"
              description="How much of your portfolio each holding makes up. ETFs count as one holding here."
            />
            <div className="grid grid-cols-2 gap-4 px-5 pt-4 sm:grid-cols-4">
              <div>
                <p className="eyebrow">Largest holding</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span
                    className={`figure text-[22px] font-semibold ${c!.top1 > CONCENTRATION_WARNING ? "text-caution" : "text-ink"}`}
                  >
                    {percent(c!.top1, { decimals: 1 })}
                  </span>
                  {c!.top1 > CONCENTRATION_WARNING && (
                    <span className="flex items-center gap-1 rounded-full bg-caution-bg px-2 py-0.5 text-[12px] font-semibold text-caution">
                      <CautionIcon size={12} />
                      Over {CONCENTRATION_WARNING}%
                    </span>
                  )}
                </p>
              </div>
              {[
                { label: "Top 3", value: c!.top3 },
                { label: "Top 5", value: c!.top5 },
              ].map((s) => (
                <div key={s.label}>
                  <p className="eyebrow">{s.label}</p>
                  <p className="figure mt-1.5 text-[22px] font-semibold text-ink">{percent(s.value, { decimals: 1 })}</p>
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

            <div className="mt-4 border-t border-line px-3 pb-3 pt-2">
              {/* Header row: "20% limit" centred over the line. */}
              <div className="grid grid-cols-[76px_1fr_88px_60px] items-end gap-2 px-2 sm:grid-cols-[110px_1fr_110px_76px] sm:gap-3">
                <span />
                <span className="relative h-5">
                  <span
                    className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-3"
                    style={{ left: `${(CONCENTRATION_WARNING / CONCENTRATION_SCALE) * 100}%` }}
                  >
                    {CONCENTRATION_WARNING}% limit
                  </span>
                </span>
                <span />
                <span />
              </div>
              <ul className="flex flex-col">
                {c!.holdings.map((h) => {
                  const warn = h.pct > CONCENTRATION_WARNING;
                  const etf = h.kind === "etf";
                  const fill = warn ? "conc-fill--caution" : etf ? "conc-fill--etf" : "";
                  return (
                    <li key={h.id} className="conc-row grid grid-cols-[76px_1fr_88px_60px] items-center gap-2 sm:grid-cols-[110px_1fr_110px_76px] sm:gap-3 px-2 py-[7px] text-[12.5px]">
                      <span className="flex items-center gap-1.5">
                        <Link href={`/holdings/${h.id}`} className="tap">
                          <Ticker symbol={h.ticker} />
                        </Link>
                        {etf && <span className="text-[11px] font-bold tracking-[0.06em] text-ink-2">ETF</span>}
                      </span>
                      <div className="conc-track">
                        <div
                          className={`conc-fill ${fill}`}
                          style={{ width: `${Math.min(100, (h.pct / CONCENTRATION_SCALE) * 100)}%` }}
                        />
                        <span className="conc-limit" style={{ left: `${(CONCENTRATION_WARNING / CONCENTRATION_SCALE) * 100}%` }} />
                      </div>
                      <span className="tnum text-right text-ink-2">S$ {money(h.valueSGD, "SGD", { decimals: 0 })}</span>
                      <span className="tnum flex items-center justify-end gap-1.5">
                        {warn && <CautionIcon label={`Over ${CONCENTRATION_WARNING}%`} />}
                        <span className={warn ? "font-semibold text-ink" : h.pct < 0.05 ? "text-ink-2" : "text-ink"}>
                          {pctLabel(h.pct)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {/* Key */}
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 px-2 text-[12px] text-ink-2">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-4 rounded-full bg-chart-bar" /> Single company
                </span>
                <span className="flex items-center gap-2">
                  <span className="conc-fill--etf h-2.5 w-4 rounded-full" /> ETF (spread across many companies)
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-4 rounded-full bg-caution" /> Over {CONCENTRATION_WARNING}% of your portfolio
                </span>
              </div>
            </div>

            {c!.top1 > CONCENTRATION_WARNING && (
              <p className="flex items-start gap-2 border-t border-line px-5 py-3 text-[12.5px] text-ink-2">
                <CautionIcon size={16} />
                <span>
                  <span className="font-semibold text-ink">{c!.holdings[0].ticker}</span> is{" "}
                  {percent(c!.top1, { decimals: 1 })} of your portfolio. A single holding above {CONCENTRATION_WARNING}%
                  means one company&rsquo;s ups and downs move your whole portfolio.
                </span>
              </p>
            )}
          </section>

          {/* Exposure */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ExposurePanel
              id="region"
              color={SECTION.region}
              title="Region"
              description={`Where the businesses are. Marker: ${benchmarkLabel}.`}
              slices={data.regions}
              benchmarkLabel={benchmarkLabel}
            />
            <ExposurePanel
              id="sector"
              color={SECTION.sector}
              title="Sector"
              description={`What the businesses do. Marker: ${benchmarkLabel}.`}
              slices={data.sectors}
              benchmarkLabel={benchmarkLabel}
            />
            <ExposurePanel
              id="currency"
              color={SECTION.currency}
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
          <section id="dividends-by-year" className="panel rounded-2xl scroll-mt-6">
            <div className="flex items-start justify-between gap-4 pr-5">
              <SectionTitle
                color={SECTION.dividends}
                title="Dividend income by year"
                description="Dividends you've actually received, after fees and withholding tax, in SGD."
              />
              <Link href="/dividends" className="btn btn-ghost mt-4">
                Dividends
              </Link>
            </div>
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
                          className="w-full max-w-[64px] rounded-t-md transition-opacity group-hover:opacity-90"
                          style={{
                            height: `${Math.max(4, (y.totalSGD / maxYear) * 120)}px`,
                            background: selected ? SECTION.dividends : shade(SECTION.dividends, 0.4),
                          }}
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
          <section className="panel scroll-mt-6 rounded-2xl" id="classifications">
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
                            {customFundFor === i.id ? (
                              <CustomFundForm
                                regions={[...REGIONS, ...userRegions]}
                                sectors={[...SECTORS, ...userSectors]}
                                onCancel={() => setCustomFundFor(null)}
                                onSave={(f) => void saveCustomFund(i, f)}
                              />
                            ) : (
                              <select
                                className="input h-8"
                                value={i.fund ?? ""}
                                onChange={(e) =>
                                  e.target.value === "__other__"
                                    ? setCustomFundFor(i.id)
                                    : void setField(i, "fund", e.target.value)
                                }
                                aria-label={`Fund type for ${i.ticker}`}
                              >
                                <option value="">Unclassified fund…</option>
                                {Object.entries(FUNDS).map(([key, f]) => (
                                  <option key={key} value={key}>
                                    {f.label}: {f.description}
                                  </option>
                                ))}
                                {Object.entries(store?.customFunds ?? {}).map(([key, f]) => (
                                  <option key={key} value={key}>
                                    {f.label}: yours{[f.region, f.sector].filter(Boolean).length ? ` (${[f.region, f.sector].filter(Boolean).join(", ")})` : ""}
                                  </option>
                                ))}
                                <option value="__other__">Other (type your own)…</option>
                              </select>
                            )}
                            <Source i={i} field="fund" onReset={resetField} onPick={(v) => void setField(i, "fund", v)} />
                          </td>
                        ) : (
                          <>
                            <td>
                              <ClassSelect
                                value={i.sector ?? ""}
                                options={[...SECTORS, ...userSectors].map((v) => ({ value: v, label: v }))}
                                placeholder="Unclassified…"
                                label={`Sector for ${i.ticker}`}
                                onChange={(v) => void setField(i, "sector", v)}
                              />
                              <Source i={i} field="sector" onReset={resetField} />
                            </td>
                            <td>
                              <ClassSelect
                                value={i.region ?? ""}
                                options={[...REGIONS, ...userRegions].map((v) => ({ value: v, label: v }))}
                                placeholder="Unclassified…"
                                label={`Region for ${i.ticker}`}
                                onChange={(v) => void setField(i, "region", v)}
                              />
                              <Source i={i} field="region" onReset={resetField} />
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <OwnCategories
              instruments={instruments}
              customFunds={store?.customFunds}
              regions={REGIONS}
              sectors={SECTORS}
            />
          </section>
        </div>
      )}
    </div>
  );
}
