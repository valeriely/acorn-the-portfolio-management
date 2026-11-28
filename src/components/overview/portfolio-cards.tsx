"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { HoldingsOverviewTable } from "@/components/holdings/holdings-table";
import { DividendPanelView, useDividendForecast } from "@/components/overview/dividend-panel";
import { EquityCard } from "@/components/overview/equity-card";
import { ArrowUpRight, ChevronDown, Close } from "@/components/ui/icons";
import { EmptyState, Skeleton } from "@/components/ui/primitives";
import { money, shortDate } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Three summary cards — holdings, dividends, company equity. Each shows one
   headline number; clicking it opens the full detail in a panel underneath.
   One panel at a time; it keeps the last content while it closes so the
   collapse animates instead of snapping shut.

   Plain dark cards in the app's own theme; the colour lives in the stat
   cards above.
--------------------------------------------------------------------------- */

type CardKey = "holdings" | "dividends" | "equity";

const iconClass = "h-[18px] w-[18px]";

const ICONS: Record<CardKey, ReactNode> = {
  holdings: (
    <svg viewBox="0 0 20 20" fill="none" className={iconClass} aria-hidden="true">
      <path d="M4 16V9M8.5 16V5M13 16v-5M17 16V7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  dividends: (
    <svg viewBox="0 0 20 20" fill="none" className={iconClass} aria-hidden="true">
      <ellipse cx="10" cy="6" rx="5.5" ry="2.2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4.5 6v4c0 1.2 2.5 2.2 5.5 2.2s5.5-1 5.5-2.2V6M4.5 10v4c0 1.2 2.5 2.2 5.5 2.2s5.5-1 5.5-2.2v-4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  equity: (
    <svg viewBox="0 0 20 20" fill="none" className={iconClass} aria-hidden="true">
      <rect x="3" y="6.5" width="14" height="10" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 12.5 5v1.5M3 11h14" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
};

function SummaryCard({
  id,
  eyebrow,
  title,
  label,
  value,
  footer,
  open,
  onToggle,
}: {
  id: CardKey;
  eyebrow: string;
  title: string;
  label: string;
  value: ReactNode;
  footer: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls="portfolio-card-detail"
      className={`group flex min-h-[200px] w-full flex-col rounded-2xl border bg-panel p-5 text-left text-ink transition-[border-color,transform,background-color] duration-200 ease-out hover:-translate-y-1 hover:border-line-strong active:translate-y-0 active:scale-[0.99] motion-reduce:transform-none ${
        open ? "border-white/30 bg-raised" : "border-line"
      }`}
    >
      <span className="relative flex items-start justify-between gap-3">
        <span>
          <span className="eyebrow block">{eyebrow}</span>
          <span className="mt-1 block text-[16px] font-semibold tracking-[-0.015em]">{title}</span>
        </span>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-white/[0.03] text-ink-2 transition-colors group-hover:text-ink">
          {ICONS[id]}
        </span>
      </span>

      <span className="relative mt-auto block pt-6">
        <span className="block text-[12px] text-ink-3">{label}</span>
        <span className="figure mt-0.5 block text-[26px] font-semibold leading-tight">{value}</span>
      </span>

      <span className="relative mt-4 flex items-center justify-between gap-3 text-[12px] text-ink-3">
        <span className="min-w-0 truncate">{footer}</span>
        <span className="flex shrink-0 items-center gap-1 font-medium text-ink-2">
          {open ? "Hide" : "Details"}
          <ChevronDown className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
        </span>
      </span>
    </button>
  );
}

const DETAIL: Record<CardKey, { title: string; href: string; linkLabel: string }> = {
  holdings: { title: "Holdings", href: "/holdings", linkLabel: "Open holdings" },
  dividends: { title: "Dividend income", href: "/dividends", linkLabel: "Open dividends" },
  equity: { title: "Company equity", href: "/equity", linkLabel: "Open employer equity" },
};

export function PortfolioCards() {
  const { snapshot, loading } = usePortfolio();
  const dividends = useDividendForecast();
  const [open, setOpen] = useState<CardKey | null>(null);
  // What the panel shows; kept after closing so the collapse has content to animate.
  const [shown, setShown] = useState<CardKey>("holdings");

  const toggle = (key: CardKey) => {
    if (open === key) {
      setOpen(null);
    } else {
      setShown(key);
      setOpen(key);
    }
  };

  if (loading || !snapshot) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[200px] w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  const { holdings, totals, equity } = snapshot;
  const topTickers = holdings.slice(0, 3).map((h) => h.instrument.ticker);
  const moreCount = Math.max(0, holdings.length - topTickers.length);

  const detail = DETAIL[shown];

  return (
    <section aria-label="Your portfolio">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Your portfolio</h2>
        <p className="text-[12px] text-ink-3">Tap a card for details</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SummaryCard
          id="holdings"
          eyebrow="Holdings"
          title={`${holdings.length} stock${holdings.length === 1 ? "" : "s"} & ETFs`}
          label="Market value"
          value={`S$ ${money(totals.marketValueSGD, "SGD")}`}
          footer={
            topTickers.length > 0
              ? `${topTickers.join(" · ")}${moreCount > 0 ? `  +${moreCount} more` : ""}`
              : "No holdings yet"
          }
          open={open === "holdings"}
          onToggle={() => toggle("holdings")}
        />

        <SummaryCard
          id="dividends"
          eyebrow="Dividends"
          title="Passive income"
          label="Estimated per year"
          value={
            dividends.loading ? (
              <span className="text-ink-3">…</span>
            ) : (
              `S$ ${money(dividends.data?.estAnnualIncomeSGD ?? 0, "SGD")}`
            )
          }
          footer={
            dividends.data
              ? `About S$ ${money(dividends.data.estMonthlyIncomeSGD, "SGD", { decimals: 0 })} a month · SG stocks`
              : dividends.error
                ? "Dividend data unavailable"
                : "Loading payout history…"
          }
          open={open === "dividends"}
          onToggle={() => toggle("dividends")}
        />

        <SummaryCard
          id="equity"
          eyebrow="Company equity"
          title={equity.grants.length > 0 ? `RSUs · ${equity.grants.length} grant${equity.grants.length === 1 ? "" : "s"}` : "RSUs"}
          label="Vested shares you hold"
          value={`S$ ${money(equity.vestedValueSGD, "SGD")}`}
          footer={
            equity.nextVest
              ? `Next vest ${shortDate(equity.nextVest.date)} · ${equity.nextVest.ticker}`
              : equity.grants.length > 0
                ? "All grants fully vested"
                : "No grants recorded"
          }
          open={open === "equity"}
          onToggle={() => toggle("equity")}
        />
      </div>

      {/* Expands from zero height using a grid-row transition, so it can grow to
          whatever the content needs without measuring it. */}
      <div
        id="portfolio-card-detail"
        className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none ${
          open ? "mt-4 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"
        }`}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">
          <div key={shown} className={open ? "rise-in" : ""}>
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <h3 className="text-[13px] font-medium text-ink-2">{detail.title}</h3>
              <div className="flex items-center gap-1">
                <Link href={detail.href} className="btn btn-ghost">
                  {detail.linkLabel}
                  <ArrowUpRight />
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost h-[30px] w-[30px] px-0"
                  onClick={() => setOpen(null)}
                  aria-label="Close details"
                >
                  <Close />
                </button>
              </div>
            </div>

            {shown === "holdings" &&
              (holdings.length === 0 ? (
                <section className="panel">
                  <EmptyState
                    title="No holdings yet"
                    description="Record your first purchase and it will appear here with its cost basis, market value and profit or loss."
                  />
                </section>
              ) : (
                <section className="panel">
                  <HoldingsOverviewTable holdings={holdings} />
                </section>
              ))}
            {shown === "dividends" && <DividendPanelView {...dividends} />}
            {shown === "equity" && <EquityCard />}
          </div>
        </div>
      </div>
    </section>
  );
}
