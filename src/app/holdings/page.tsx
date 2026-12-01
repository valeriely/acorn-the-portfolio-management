"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { HOLDINGS_URL_KEY, StockHoldingsTable, type TableCurrency } from "@/components/holdings/holdings-table";
import { InstrumentDialog } from "@/components/holdings/instrument-dialog";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { FilterPills } from "@/components/ui/filter-pills";
import { Close, Search } from "@/components/ui/icons";
import { EmptyState, PageHeader, PrimaryAction, SecondaryAction, Segmented, Skeleton, Ticker } from "@/components/ui/primitives";
import { StackedBar } from "@/components/ui/stacked-bar";
import { money, percent } from "@/lib/format";
import {
  barSegments,
  colourIndex,
  countryGroups,
  currencySplit,
  portfolioChange,
  standouts,
  weights,
  type HoldingFigures,
} from "@/lib/holdings-view";
import { countryOf } from "@/lib/listing-country";

const sgd = (v: number) => `S$${money(Math.abs(v), "SGD", { decimals: 0 })}`;
const signed = (v: number) => `${v < 0 ? "−" : "+"}${sgd(v)}`;
const signedPct = (fraction: number) => percent(fraction * 100, { sign: true, decimals: 1 });
const segmentColour = (index: number | null) =>
  index === null ? "var(--color-holding-other)" : `var(--color-holding-${index + 1})`;

export default function HoldingsPage() {
  // The country filter lives in the URL (?country=sg), which needs Suspense.
  return (
    <Suspense fallback={null}>
      <StockHoldings />
    </Suspense>
  );
}

function StockHoldings() {
  const { snapshot, loading } = usePortfolio();
  const { openNew } = useTransactionDialog();
  const [instrumentDialog, setInstrumentDialog] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const holdings = useMemo(() => snapshot?.holdings ?? [], [snapshot]);
  const figures: HoldingFigures[] = useMemo(
    () =>
      holdings.map((h) => ({
        id: h.instrument.id,
        ticker: h.instrument.ticker,
        exchange: h.instrument.exchange,
        currency: h.instrument.currency,
        worth: h.marketValueSGD,
        paid: h.costSGD,
      })),
    [holdings],
  );

  const summary = useMemo(
    () => ({
      totals: portfolioChange(figures),
      stand: standouts(figures),
      currencies: currencySplit(figures),
      countries: countryGroups(figures),
      segments: barSegments(figures),
      colours: colourIndex(figures),
      weights: weights(figures),
    }),
    [figures],
  );

  // Remember this view (with its filters) for a holding's back button.
  const query_ = params.toString();
  useEffect(() => {
    try {
      sessionStorage.setItem(HOLDINGS_URL_KEY, query_ ? `${pathname}?${query_}` : pathname);
    } catch {
      /* storage off */
    }
  }, [pathname, query_]);

  // Money columns in SGD (default) or each holding's own currency: ?ccy=local.
  const tableCurrency: TableCurrency = params.get("ccy") === "local" ? "local" : "sgd";
  const setTableCurrency = useCallback(
    (next: TableCurrency) => {
      const search = new URLSearchParams(params.toString());
      if (next === "sgd") search.delete("ccy");
      else search.set("ccy", next);
      const qs = search.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  // An unknown or stale ?country= falls back to everything.
  const requested = params.get("country") ?? "all";
  const country = summary.countries.some((c) => c.code === requested) ? requested : "all";
  const setCountry = useCallback(
    (next: string) => {
      const search = new URLSearchParams(params.toString());
      if (next === "all") search.delete("country");
      else search.set("country", next);
      const qs = search.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  // The filter and the search work together; the cards above always show everything.
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return holdings.filter(
      (h) =>
        (country === "all" || countryOf(h.instrument.exchange).code === country) &&
        (!term || [h.instrument.ticker, h.instrument.name, h.instrument.exchange].join(" ").toLowerCase().includes(term)),
    );
  }, [holdings, country, query]);

  const clearFilters = () => {
    setQuery("");
    setCountry("all");
  };

  const n = holdings.length;

  return (
    <div>
      <PageHeader
        title="Stock holdings"
        description={
          loading || !snapshot
            ? "Here's how your stocks and ETFs are doing."
            : `Here's how your ${n} stocks and ETFs are doing.`
        }
        actions={
          <>
            <SecondaryAction onClick={() => setInstrumentDialog(true)}>Add instrument</SecondaryAction>
            <PrimaryAction onClick={() => openNew({ type: "BUY" })}>Add transaction</PrimaryAction>
          </>
        }
      />

      {loading || !snapshot ? (
        <div className="flex flex-col gap-6">
          <section className="panel rounded-2xl p-6">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="mt-4 h-10 w-64" />
            <Skeleton className="mt-3 h-6 w-80" />
          </section>
          <section className="panel rounded-2xl p-6">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-4 h-4 w-full" />
          </section>
        </div>
      ) : n === 0 ? (
        <section className="panel rounded-2xl">
          <EmptyState
            title="You don't have any stocks or ETFs yet."
            description="Add one, then record what you bought. Everything on this page is worked out from that."
            action={
              <PrimaryAction onClick={() => setInstrumentDialog(true)}>Add instrument</PrimaryAction>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-6">
          <HowYoureDoing summary={summary} />
          <WhatYouOwn summary={summary} />

          <section aria-labelledby="all-holdings">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3">
              <h2 id="all-holdings" className="text-[17px] font-semibold text-ink">
                All holdings · {n}
              </h2>
              <FilterPills
                label="Show holdings listed in"
                value={country}
                onChange={setCountry}
                options={[
                  { key: "all", label: "All", count: n },
                  ...summary.countries.map((c) => ({ key: c.code, label: c.name, count: c.count })),
                ]}
              />
              <div className="sm:ml-auto">
                <Segmented
                  label="Show amounts in"
                  value={tableCurrency}
                  onChange={setTableCurrency}
                  options={[
                    { key: "sgd", label: "S$" },
                    { key: "local", label: "Native currency" },
                  ]}
                />
              </div>
              <div className="relative w-full sm:w-[260px]">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
                  <Search />
                </span>
                <input
                  className="input pl-8 pr-9 max-sm:h-11"
                  placeholder="Search ticker, name or exchange"
                  aria-label="Search holdings"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-ink-3 hover:text-ink"
                  >
                    <Close />
                  </button>
                )}
              </div>
            </div>

            <div className="panel overflow-hidden rounded-2xl">
              {filtered.length === 0 ? (
                <p className="px-5 py-12 text-center text-[13px] text-ink-2" role="status">
                  No holdings match.{" "}
                  <button type="button" onClick={clearFilters} className="font-medium text-accent hover:underline">
                    Clear filters
                  </button>
                </p>
              ) : (
                <StockHoldingsTable
                  // A new filter starts the list from the top again.
                  key={`${country}|${query}`}
                  holdings={filtered}
                  colours={summary.colours}
                  weights={summary.weights}
                  currency={tableCurrency}
                />
              )}
            </div>
          </section>
        </div>
      )}

      <InstrumentDialog open={instrumentDialog} onClose={() => setInstrumentDialog(false)} />
    </div>
  );
}

type Summary = {
  totals: ReturnType<typeof portfolioChange>;
  stand: ReturnType<typeof standouts>;
  currencies: ReturnType<typeof currencySplit>;
  segments: ReturnType<typeof barSegments>;
};

/* --------------------------- How you're doing --------------------------- */

function HowYoureDoing({ summary }: { summary: Summary }) {
  const { totals, stand } = summary;
  const flat = Math.abs(totals.change) < 0.5;
  const pill = flat ? "bg-white/[0.06] text-ink-2" : totals.change > 0 ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg";
  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="how-doing">
      <h2 id="how-doing" className="text-[15px] font-semibold text-ink">
        How you&rsquo;re doing
      </h2>
      {/* Two rows on one grid, so each standout sits under a headline figure. */}
      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-3">
        <BigFigure label="Worth now" value={sgd(totals.worth)} />
        <BigFigure label="You paid" value={sgd(totals.paid)} />
        <BigFigure
          label="Up or down"
          value={flat ? sgd(0) : signed(totals.change)}
          tone={flat ? "text-ink" : totals.change > 0 ? "text-pos" : "text-neg"}
          extra={
            totals.changePct !== null && (
              <span className={`tnum rounded-full px-2.5 py-0.5 text-[13px] font-medium ${pill}`}>
                {signedPct(totals.changePct)}
              </span>
            )
          }
        />
      </div>

      <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-line pt-5 sm:grid-cols-3">
        {stand.best && (
          <Standout label="Doing best" ticker={stand.best.holding.ticker}>
            <span className={stand.best.pct >= 0 ? "text-pos" : "text-neg"}>{signedPct(stand.best.pct)}</span>
          </Standout>
        )}
        {stand.worst && (
          <Standout label="Doing worst" ticker={stand.worst.holding.ticker}>
            <span className={stand.worst.pct >= 0 ? "text-pos" : "text-neg"}>{signedPct(stand.worst.pct)}</span>
          </Standout>
        )}
        {stand.biggest && (
          <Standout label="Biggest holding" ticker={stand.biggest.holding.ticker}>
            <span className="text-ink">{percent(stand.biggest.share * 100, { decimals: 0 })} of total</span>
          </Standout>
        )}
      </dl>
    </section>
  );
}

function BigFigure({
  label,
  value,
  tone = "text-ink",
  extra,
}: {
  label: string;
  value: string;
  tone?: string;
  /** Shown beside the number, e.g. the % change. */
  extra?: ReactNode;
}) {
  return (
    <div>
      <p className="text-[13px] text-ink-2">{label}</p>
      {/* The % pill sits centred beside the number, and drops below it when
          the column is too narrow (smaller laptops), instead of spilling out. */}
      <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <span className={`tnum whitespace-nowrap text-[34px] font-semibold leading-none tracking-[-0.035em] xl:text-[40px] ${tone}`}>
          {value}
        </span>
        {extra}
      </p>
    </div>
  );
}

function Standout({ label, ticker, children }: { label: string; ticker: string; children: ReactNode }) {
  // Laid out like the figures above: the label, then the answer.
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="tnum mt-1.5 flex items-center gap-2.5 text-[15px] font-medium">
        <Ticker symbol={ticker} />
        {children}
      </dd>
    </div>
  );
}

/* ------------------------------ What you own ------------------------------ */

function WhatYouOwn({ summary }: { summary: Summary }) {
  const { currencies, segments } = summary;
  const currencyLine = currencies
    .map((c) => `${percent(c.share * 100, { decimals: 0 })} in ${c.name}`)
    .join(" · ");
  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="what-you-own">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="what-you-own" className="text-[15px] font-semibold text-ink">
          What you own
        </h2>
        <p className="text-[13px] text-ink-2">{currencyLine}</p>
      </div>
      <div className="mt-4">
        <StackedBar
          label="What you own, by worth"
          segments={segments.map((s) => ({
            id: s.id,
            value: s.worth,
            color: segmentColour(s.colour),
            label: `${s.label} · ${sgd(s.worth)} · ${percent(s.share * 100, { decimals: 0 })}`,
          }))}
        />
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-ink-2">
        {segments.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: segmentColour(s.colour) }} aria-hidden="true" />
            <span className="text-ink">{s.label}</span>
            <span className="tnum">{percent(s.share * 100, { decimals: 0 })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
