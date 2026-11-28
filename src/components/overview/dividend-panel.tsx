"use client";

import { useEffect, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { EmptyState, PanelHeader, Skeleton, Ticker } from "@/components/ui/primitives";
import { money, percent, price as formatPrice, shares as formatShares, shortDate } from "@/lib/format";
import type { DividendForecast } from "@/lib/types";

export interface DividendState {
  data: DividendForecast | null;
  loading: boolean;
  error: string | null;
}

/**
 * Dividend figures live behind their own endpoint, not the shared snapshot —
 * so this follows `refreshing`, or recording a dividend transaction (which
 * refreshes the snapshot) would leave them stale until a reload.
 */
export function useDividendForecast(): DividendState {
  const { refreshing } = usePortfolio();
  const [data, setData] = useState<DividendForecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/dividends", { cache: "no-store" });
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(json?.error ?? "Could not load dividend history");
        setData(json as DividendForecast);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load dividend history");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshing]);

  return { data, loading, error };
}

export function DividendPanel() {
  return <DividendPanelView {...useDividendForecast()} />;
}

export function DividendPanelView({ data, loading, error }: DividendState) {
  return (
    <section className="panel">
      <PanelHeader
        className="px-5 pt-5"
        title="Dividend income"
        description="Projected from each holding's public payout history over the last 12 months, scaled to what you hold today."
      />

      {loading ? (
        <div className="px-5 py-5">
          <Skeleton className="h-20 w-full" />
        </div>
      ) : error || !data ? (
        <p className="px-5 py-10 text-center text-[12.5px] text-ink-4">{error ?? "Dividend data unavailable."}</p>
      ) : data.holdings.length === 0 ? (
        <EmptyState
          title="No dividend-paying holdings yet"
          description="None of your current positions have a public payout in the last 12 months — growth stocks and accumulating ETFs reinvest instead of paying cash."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-5 border-t border-line px-5 py-4 sm:grid-cols-3">
            <div>
              <p className="eyebrow">Est. monthly average</p>
              <p className="figure mt-2 text-[19px] font-medium text-ink">
                S$ {money(data.estMonthlyIncomeSGD, "SGD")}
              </p>
            </div>
            <div>
              <p className="eyebrow">Est. annual</p>
              <p className="figure mt-2 text-[19px] font-medium text-ink">
                S$ {money(data.estAnnualIncomeSGD, "SGD")}
              </p>
            </div>
            <div>
              <p className="eyebrow">Received, last 12mo</p>
              <p className="figure mt-2 text-[19px] font-medium text-ink">
                S$ {money(data.receivedTTMSGD, "SGD")}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-snug text-ink-4">From your recorded dividend transactions.</p>
            </div>
          </div>

          <div className="overflow-x-auto border-t border-line">
            <table className="grid-table table-fixed">
              <thead>
                <tr>
                  <th>Holding</th>
                  <th className="num w-[84px]">Shares</th>
                  <th className="w-[52px]">Ccy</th>
                  <th className="num w-[104px]">Div/share&nbsp;TTM</th>
                  <th className="num w-[76px]">Yield</th>
                  <th className="num w-[112px]">Est. annual</th>
                  <th className="num w-[120px]">Est. annual&nbsp;· SGD</th>
                  <th className="w-[104px]">Last paid</th>
                </tr>
              </thead>
              <tbody>
                {data.holdings.map((h) => (
                  <tr key={h.instrument.id} className="row-hover">
                    <td className="overflow-hidden">
                      <span className="flex items-center gap-2.5">
                        <Ticker symbol={h.instrument.ticker} />
                        <span className="truncate text-[12.5px] text-ink-2">{h.instrument.name}</span>
                      </span>
                    </td>
                    <td className="num text-ink-2">{formatShares(h.quantity)}</td>
                    <td className="text-[11.5px] text-ink-4">{h.instrument.currency}</td>
                    <td className="num text-ink-2">{formatPrice(h.perShareTTM, h.instrument.currency)}</td>
                    <td className="num text-ink-2">{percent(h.yieldPct, { decimals: 2 })}</td>
                    <td className="num text-ink-2">{money(h.estAnnualIncomeLocal, h.instrument.currency)}</td>
                    <td className="num text-ink">{money(h.estAnnualIncomeSGD, "SGD")}</td>
                    <td className="text-[12px] text-ink-3">{h.lastPaymentDate ? shortDate(h.lastPaymentDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <footer className="border-t border-line px-5 py-3">
            <p className="text-[11px] leading-snug text-ink-4">
              An estimate, not a promise &mdash; based on the last 12 months of publicly reported payouts per holding, scaled to
              your current share count. Future declarations, FX rates and withholding tax can all change the real number.
            </p>
          </footer>
        </>
      )}
    </section>
  );
}
