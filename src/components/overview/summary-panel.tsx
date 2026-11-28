"use client";

import { usePortfolio } from "@/components/data-context";
import { Delta, Skeleton, StatRow } from "@/components/ui/primitives";
import { money, percent, shares as formatShares, timeOfDay } from "@/lib/format";

/* ---------------------------------------------------------------------------
   The four questions this screen has to answer before anything else:
   what is it worth, what did it cost, what has it made, and how much of it is
   employer equity. One hero figure, three supporting cells, hairline dividers.
--------------------------------------------------------------------------- */

export function SummaryPanel() {
  const { snapshot, market, loading } = usePortfolio();

  if (loading || !snapshot) {
    return (
      <StatRow columns={4}>
        <div className="p-5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-4 h-10 w-56" />
          <Skeleton className="mt-3 h-4 w-40" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-4 h-5 w-28" />
          </div>
        ))}
      </StatRow>
    );
  }

  const { totals, equity } = snapshot;
  const dayFlat = Math.abs(totals.dayChangePct) < 0.005;

  return (
    <StatRow columns={4}>
      <div className="min-w-0 p-5">
        <p className="eyebrow">Total portfolio value</p>
        <p className="figure mt-2.5 text-[40px] font-semibold leading-none text-ink">
          <span className="mr-1.5 align-top text-[17px] font-medium leading-[1.9] text-ink-3">S$</span>
          {money(totals.marketValueSGD, "SGD")}
        </p>

        <div className="mt-3.5 flex items-center gap-2.5">
          <span
            className={`pill ${
              dayFlat
                ? "bg-white/[0.045] text-ink-2"
                : totals.dayChangePct > 0
                  ? "bg-pos/12 text-pos"
                  : "bg-neg/12 text-neg"
            }`}
          >
            {percent(totals.dayChangePct, { sign: true })}
          </span>
          <span className="text-[12px] text-ink-3">
            <Delta value={totals.dayChangeSGD} /> today
          </span>
        </div>

        <p className="mt-3 text-[11.5px] text-ink-4">
          {snapshot.offline
            ? "Showing the last prices retrieved."
            : `Priced at ${market ? timeOfDay(market.asOf) : "—"} · ${snapshot.holdings.length} holding${
                snapshot.holdings.length === 1 ? "" : "s"
              }`}
        </p>
      </div>

      <div className="flex min-w-0 flex-col justify-between p-5">
        <div>
          <p className="eyebrow">Invested capital</p>
          <p className="figure mt-2 text-[19px] font-medium text-ink">S$ {money(totals.costSGD, "SGD")}</p>
        </div>
        <p className="mt-3 text-[11.5px] leading-snug text-ink-4">
          Cost basis at the FX rate on each purchase date. Vested RSUs count at their vesting-day value.
        </p>
      </div>

      <div className="flex min-w-0 flex-col justify-between p-5">
        <div>
          <p className="eyebrow">Unrealised P/L</p>
          <p className="mt-2">
            <Delta value={totals.unrealizedSGD} size="lg" />
          </p>
          <p className="mt-1">
            <Delta value={totals.unrealizedPct} kind="percent" />
          </p>
        </div>
        {Math.abs(totals.realizedSGD) > 0.5 && (
          <p className="mt-3 text-[11.5px] leading-snug text-ink-4">
            Plus <Delta value={totals.realizedSGD} /> realised and S$ {money(totals.dividendsSGD)} in dividends.
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-col justify-between p-5">
        <div>
          <p className="eyebrow">Vested equity</p>
          <p className="figure mt-2 text-[19px] font-medium text-ink">
            S$ {money(equity.vestedValueSGD, "SGD")}
          </p>
          <p className="mt-1 text-[11.5px] text-ink-3">
            {formatShares(equity.heldVestedShares)} shares held
          </p>
        </div>
        <p className="mt-3 text-[11.5px] leading-snug text-ink-4">
          Already counted in total value. S$ {money(equity.unvestedValueSGD, "SGD")} unvested is not.
        </p>
      </div>
    </StatRow>
  );
}
