"use client";

import Link from "next/link";
import { usePortfolio } from "@/components/data-context";
import { ArrowUpRight } from "@/components/ui/icons";
import { EmptyState, Ticker } from "@/components/ui/primitives";
import { money, relativeDays, shares as formatShares, shortDate } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Vested and unvested are kept visibly apart. Vested shares are real holdings
   and are already inside the portfolio total; unvested shares are a schedule,
   and labelling them as "not in portfolio value" is the whole job of this card.
--------------------------------------------------------------------------- */

export function EquityCard() {
  const { snapshot } = usePortfolio();
  if (!snapshot) return null;

  const { equity } = snapshot;
  const tickers = [...new Set(equity.grants.map((g) => g.instrument.ticker))];

  if (equity.grants.length === 0) {
    return (
      <section className="panel">
        <EmptyState
          title="No equity grants yet"
          description="Record an RSU grant to track vested and unvested shares alongside the rest of your portfolio."
          action={
            <Link href="/equity" className="btn">
              Go to employer equity
            </Link>
          }
        />
      </section>
    );
  }

  return (
    <section className="panel">
      <header className="flex items-center justify-between gap-4 px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[13px] font-medium tracking-[-0.012em] text-ink">Company equity</h2>
          {tickers.map((ticker) => (
            <Ticker key={ticker} symbol={ticker} />
          ))}
        </div>
        <Link href="/equity" className="btn btn-ghost">
          Details
          <ArrowUpRight />
        </Link>
      </header>

      <div className="mt-4 grid grid-cols-2 border-t border-line xl:grid-cols-4 [&>*]:border-l [&>*]:border-t [&>*]:border-line [&>*:nth-child(-n+2)]:border-t-0 [&>*:nth-child(odd)]:border-l-0 xl:[&>*]:border-t-0 xl:[&>*:nth-child(odd)]:border-l xl:[&>*:first-child]:border-l-0">
        <div className="p-5">
          <p className="eyebrow">Vested</p>
          <p className="figure mt-2 text-[17px] font-medium text-ink">{formatShares(equity.totalVested)}</p>
          <p className="mt-1 text-[11.5px] text-ink-4">
            {formatShares(equity.totalWithheld)} withheld for tax
          </p>
        </div>

        <div className="p-5">
          <p className="eyebrow">Unvested</p>
          <p className="figure mt-2 text-[17px] font-medium text-ink">{formatShares(equity.totalUnvested)}</p>
          <p className="mt-1 text-[11.5px] text-ink-4">of {formatShares(equity.totalGranted)} granted</p>
        </div>

        <div className="p-5">
          <p className="eyebrow">Value of vested shares</p>
          <p className="figure mt-2 text-[17px] font-medium text-ink">
            S$ {money(equity.vestedValueSGD, "SGD")}
          </p>
          <p className="mt-1 text-[11.5px] text-ink-4">In portfolio value</p>
        </div>

        <div className="p-5">
          <p className="eyebrow">Unvested, at today&rsquo;s price</p>
          <p className="figure mt-2 text-[17px] font-medium text-ink-2">
            S$ {money(equity.unvestedValueSGD, "SGD")}
          </p>
          <p className="mt-1 text-[11.5px] text-ink-4">Not in portfolio value</p>
        </div>
      </div>

      {equity.nextVest && (
        <footer className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
          <p className="text-[12px] text-ink-3">
            Next vest{" "}
            <span className="text-ink">
              {formatShares(equity.nextVest.shares)} {equity.nextVest.ticker}
            </span>{" "}
            on <span className="text-ink">{shortDate(equity.nextVest.date)}</span>
            <span className="text-ink-4"> · {relativeDays(equity.nextVest.date)}</span>
          </p>
          <p className="tnum text-[12px] text-ink-3">
            S$ {money(equity.nextVest.estValueSGD, "SGD")} at today&rsquo;s price
          </p>
        </footer>
      )}
    </section>
  );
}
