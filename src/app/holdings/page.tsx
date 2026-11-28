"use client";

import { useMemo, useState } from "react";
import { AllocationBar } from "@/components/charts/allocation-bar";
import { usePortfolio } from "@/components/data-context";
import { HoldingsDetailTable } from "@/components/holdings/holdings-table";
import { InstrumentDialog } from "@/components/holdings/instrument-dialog";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Close, Search } from "@/components/ui/icons";
import { Delta, EmptyState, PageHeader, PanelHeader, Skeleton, StatCell, StatRow } from "@/components/ui/primitives";
import { money, shares as formatShares } from "@/lib/format";

export default function HoldingsPage() {
  const { snapshot, loading } = usePortfolio();
  const { openNew } = useTransactionDialog();
  const [instrumentDialog, setInstrumentDialog] = useState(false);
  const [query, setQuery] = useState("");

  const holdings = snapshot?.holdings ?? [];
  const totals = snapshot?.totals;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return holdings;
    return holdings.filter((h) =>
      [h.instrument.ticker, h.instrument.name, h.instrument.exchange].join(" ").toLowerCase().includes(term),
    );
  }, [holdings, query]);

  const slices = useMemo(
    () =>
      holdings.map((h) => ({
        id: h.instrument.id,
        label: h.instrument.ticker,
        sublabel: h.instrument.exchange,
        value: h.marketValueSGD,
      })),
    [holdings],
  );

  const currencies = useMemo(() => {
    const byCurrency = new Map<string, number>();
    for (const holding of holdings) {
      byCurrency.set(
        holding.instrument.currency,
        (byCurrency.get(holding.instrument.currency) ?? 0) + holding.marketValueSGD,
      );
    }
    return [...byCurrency.entries()].sort((a, b) => b[1] - a[1]);
  }, [holdings]);

  return (
    <div>
      <PageHeader
        title="Holdings"
        description="Every stock and ETF you own, in detail. Open one for its full purchase history."
        actions={
          <>
            <button type="button" className="btn" onClick={() => setInstrumentDialog(true)}>
              Add instrument
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openNew({ type: "BUY" })}>
              New transaction
            </button>
          </>
        }
      />

      <div className="flex flex-col gap-4">
        {loading || !totals ? (
          <StatRow columns={4}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="p-5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-3 h-5 w-28" />
              </div>
            ))}
          </StatRow>
        ) : (
          <StatRow columns={4}>
            <StatCell
              className="p-5"
              label="Market value"
              value={`S$ ${money(totals.marketValueSGD, "SGD")}`}
              hint={`${holdings.length} holdings`}
            />
            <StatCell
              className="p-5"
              label="Cost basis"
              value={`S$ ${money(totals.costSGD, "SGD")}`}
              hint="What the positions cost, converted to SGD"
            />
            <div className="p-5">
              <p className="eyebrow">Unrealised P/L</p>
              <p className="mt-2">
                <Delta value={totals.unrealizedSGD} size="lg" />
              </p>
              <p className="mt-1.5">
                <Delta value={totals.unrealizedPct} kind="percent" />
              </p>
            </div>
            <div className="p-5">
              <p className="eyebrow">Currency exposure</p>
              <ul className="mt-2.5 flex flex-col gap-1">
                {currencies.map(([currency, value]) => (
                  <li key={currency} className="flex items-baseline justify-between gap-3">
                    <span className="text-[12px] text-ink-2">{currency}</span>
                    <span className="tnum text-[12px] text-ink-3">
                      {((value / totals.marketValueSGD) * 100).toFixed(1)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </StatRow>
        )}

        {holdings.length > 0 && (
          <section className="panel p-5">
            <PanelHeader
              title="Allocation"
              description="Share of market value by position, in SGD."
              className="mb-4"
            />
            <AllocationBar slices={slices} />
          </section>
        )}

        {holdings.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-[280px]">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
                <Search />
              </span>
              <input
                className="input pl-8"
                placeholder="Search ticker, name or exchange"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {query && (
              <button type="button" className="btn btn-ghost" onClick={() => setQuery("")}>
                <Close />
                Clear
              </button>
            )}
            <p className="ml-auto text-[11.5px] text-ink-4">
              {filtered.length} of {holdings.length} holding{holdings.length === 1 ? "" : "s"}
            </p>
          </div>
        )}

        <section className="panel" aria-label="All holdings">
          {loading ? (
            <div className="flex flex-col gap-3 p-5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-5 w-full" />
              ))}
            </div>
          ) : holdings.length === 0 ? (
            <EmptyState
              title="No holdings yet"
              description="Add an instrument, then record a purchase. Quantities, average cost and profit are worked out from your transactions."
              action={
                <button type="button" className="btn btn-primary" onClick={() => openNew({ type: "BUY" })}>
                  Record a purchase
                </button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Nothing matches that search"
              description="Try a different ticker, name or exchange."
              action={
                <button type="button" className="btn" onClick={() => setQuery("")}>
                  Clear search
                </button>
              }
            />
          ) : (
            <HoldingsDetailTable holdings={filtered} />
          )}
        </section>

        {holdings.length > 0 && (
          <p className="px-1 text-[11.5px] text-ink-4">
            Total shares tracked: {formatShares(holdings.reduce((sum, h) => sum + h.quantity, 0))} across{" "}
            {holdings.length} holding{holdings.length === 1 ? "" : "s"}.
          </p>
        )}
      </div>

      <InstrumentDialog open={instrumentDialog} onClose={() => setInstrumentDialog(false)} />
    </div>
  );
}
