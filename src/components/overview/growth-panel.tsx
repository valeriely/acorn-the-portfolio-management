"use client";

import type { ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { Delta, PanelHeader, Skeleton } from "@/components/ui/primitives";
import { money, monthYear, percent } from "@/lib/format";

/* ---------------------------------------------------------------------------
   "How much have I put in, and how much has it grown?"
   Lifetime money in versus everything it has become, in plain words. RSUs are
   shown as their own line so your own money's growth is easy to read.
--------------------------------------------------------------------------- */

function Line({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[12px]">
      <dt className="text-ink-3" title={hint}>
        {label}
      </dt>
      <dd className="tnum text-ink-2">S$ {money(value, "SGD")}</dd>
    </div>
  );
}

function Column({ eyebrow, figure, children }: { eyebrow: string; figure: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="eyebrow">{eyebrow}</p>
      <div className="mt-2 min-h-[28px]">{figure}</div>
      {children && <dl className="mt-3 flex flex-col gap-1.5">{children}</dl>}
    </div>
  );
}

export function GrowthPanel() {
  const { snapshot, loading } = usePortfolio();

  if (loading || !snapshot) {
    return (
      <section className="panel p-5">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="mt-5 h-16 w-full" />
        <Skeleton className="mt-4 h-3 w-full" />
      </section>
    );
  }

  const g = snapshot.growth;
  if (g.putInSGD <= 0) return null;

  const gained = g.growthSGD >= 0;
  const perDollar = g.grownToSGD / g.putInSGD;

  // The bar is drawn against whichever is larger, so a gain extends past what
  // you put in and a loss shows as the part of it that's no longer there.
  const scale = Math.max(g.putInSGD, g.grownToSGD);
  const baseWidth = (Math.min(g.putInSGD, g.grownToSGD) / scale) * 100;
  const diffWidth = (Math.abs(g.growthSGD) / scale) * 100;

  return (
    <section className="panel" aria-label="What you've put in and how it has grown">
      <PanelHeader
        className="px-5 pb-1 pt-5"
        title="What you’ve put in, and how it’s grown"
        description={g.since ? `Everything since your first purchase in ${monthYear(g.since)}.` : undefined}
      />

      <div className="grid grid-cols-1 divide-y divide-line-faint sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Column
          eyebrow="You put in"
          figure={<p className="figure text-[22px] font-medium text-ink">S$ {money(g.putInSGD, "SGD")}</p>}
        >
          <Line label="Your own money" value={g.cashInSGD} hint="Everything you paid for purchases, including fees" />
          {g.fromEmployerSGD > 0.5 && (
            <Line
              label="Shares from your employer"
              value={g.fromEmployerSGD}
              hint="Vested RSUs at their value on vesting day, after shares withheld for tax"
            />
          )}
        </Column>

        <Column
          eyebrow="It has become"
          figure={<p className="figure text-[22px] font-medium text-ink">S$ {money(g.grownToSGD, "SGD")}</p>}
        >
          <Line label="Worth today" value={g.valueNowSGD} hint="What everything you still own is worth now" />
          {g.takenOutSGD > 0.5 && (
            <Line label="Cash from selling" value={g.takenOutSGD} hint="What you received from sales, after fees" />
          )}
          {g.dividendsSGD > 0.5 && (
            <Line label="Dividends received" value={g.dividendsSGD} hint="After fees and withholding tax" />
          )}
        </Column>

        <Column
          eyebrow={gained ? "It has grown by" : "It is down by"}
          figure={
            <p className="flex items-baseline gap-2.5">
              <Delta value={g.growthSGD} size="lg" />
              <span className={`pill text-[11.5px] ${gained ? "bg-pos/12 text-pos" : "bg-neg/12 text-neg"}`}>
                {percent(g.growthPct, { sign: true, decimals: 1 })}
              </span>
            </p>
          }
        >
          <p className="text-[12px] leading-relaxed text-ink-3">
            Every <span className="text-ink-2">S$1</span> you put in is now worth{" "}
            <span className={`tnum font-medium ${gained ? "text-pos" : "text-neg"}`}>S${perDollar.toFixed(2)}</span>.
          </p>
        </Column>
      </div>

      <div className="border-t border-line px-5 py-4">
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.04]"
          role="img"
          aria-label={`Put in S$${money(g.putInSGD, "SGD")}, now S$${money(g.grownToSGD, "SGD")}`}
        >
          <div className="h-full bg-ink-4" style={{ width: `${baseWidth}%` }} />
          <div
            className={`h-full ${gained ? "bg-pos" : "bg-neg/60"}`}
            style={{ width: `${diffWidth}%`, marginLeft: diffWidth > 0 ? 2 : 0 }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-4">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-ink-4" />
            {gained ? "What you put in" : "What’s left"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${gained ? "bg-pos" : "bg-neg/60"}`} />
            {gained ? "Growth on top" : "Lost so far"}
          </span>
          <span className="ml-auto">Simple total since you started, in SGD at each day’s exchange rate.</span>
        </div>
      </div>
    </section>
  );
}
