"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { HoldingsOverviewTable } from "@/components/holdings/holdings-table";
import { DividendPanelView, useDividendForecast } from "@/components/overview/dividend-panel";
import { EquityCard } from "@/components/overview/equity-card";
import { ArrowUpRight, ChevronDown, Close } from "@/components/ui/icons";
import { EmptyState, Skeleton } from "@/components/ui/primitives";
import { annualIncome, faceTotal, isMatured, portfolioTotals, todayIso, ytm, type Bond } from "@/lib/bonds";
import { money, shortDate } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Four summary cards, named and ordered like the sidebar: bonds, stock
   holdings, dividends, employer equity. Each shows one
   headline number; clicking it opens the full detail in a panel underneath.
   One panel at a time; it keeps the last content while it closes so the
   collapse animates instead of snapping shut.

   Plain dark cards in the app's own theme; the colour lives in the stat
   cards above.
--------------------------------------------------------------------------- */

type CardKey = "holdings" | "dividends" | "equity" | "bonds";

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
  bonds: (
    <svg viewBox="0 0 20 20" fill="none" className={iconClass} aria-hidden="true">
      <rect x="2.75" y="4.75" width="14.5" height="10.5" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.75 8.25h14.5M6 12h4M13.5 12h.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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
  holdings: { title: "Stock holdings", href: "/holdings", linkLabel: "Open stock holdings" },
  dividends: { title: "Dividends", href: "/dividends", linkLabel: "Open dividends" },
  equity: { title: "Employer equity", href: "/equity", linkLabel: "Open employer equity" },
  bonds: { title: "Bonds", href: "/bonds", linkLabel: "Open bonds" },
};

export function PortfolioCards() {
  const { snapshot, store, market, loading } = usePortfolio();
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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[200px] w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  const { holdings, totals, equity } = snapshot;
  const topTickers = holdings.slice(0, 3).map((h) => h.instrument.ticker);
  const moreCount = Math.max(0, holdings.length - topTickers.length);

  const detail = DETAIL[shown];

  // Bonds: the same figures as the Bonds page, in SGD.
  const asOf = todayIso();
  const bonds = store?.bonds ?? [];
  const bondTotals = portfolioTotals(bonds, asOf, market?.fx);
  const next = bondTotals.next;

  return (
    <section aria-label="Your portfolio">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Your portfolio</h2>
        <p className="description">Tap a card for details</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          id="bonds"
          eyebrow="Bonds"
          title={bondTotals.count > 0 ? `${bondTotals.count} bond${bondTotals.count === 1 ? "" : "s"}` : "None yet"}
          label="Face value"
          value={`S$ ${money(bondTotals.face, "SGD", { decimals: 0 })}`}
          footer={
            next
              ? `Next back ${shortDate(next.date)} · ${next.bonds.map((b) => b.code).join(", ")}`
              : bonds.length > 0
                ? "All matured"
                : "No bonds yet"
          }
          open={open === "bonds"}
          onToggle={() => toggle("bonds")}
        />

        <SummaryCard
          id="holdings"
          eyebrow="Stock holdings"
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
              ? `About S$ ${money(dividends.data.estMonthlyIncomeSGD, "SGD", { decimals: 0 })} a month`
              : dividends.error
                ? "Dividend data unavailable"
                : "Loading payout history…"
          }
          open={open === "dividends"}
          onToggle={() => toggle("dividends")}
        />

        <SummaryCard
          id="equity"
          eyebrow="Employer equity"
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
            {shown === "bonds" && <BondsDetail bonds={bonds} asOf={asOf} fx={market?.fx} />}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The Bonds card's detail: headline figures, then each bond (soonest first). */
function BondsDetail({ bonds, asOf, fx }: { bonds: Bond[]; asOf: string; fx?: Record<string, number> }) {
  if (bonds.length === 0) {
    return (
      <section className="panel">
        <EmptyState
          title="No bonds yet"
          description="Add a bond on the Bonds page to see what it pays and when your money comes back."
        />
      </section>
    );
  }
  const totals = portfolioTotals(bonds, asOf, fx);
  const active = bonds.filter((b) => !isMatured(b, asOf)).sort((a, b) => (a.maturityDate < b.maturityDate ? -1 : 1));
  const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
  return (
    <section className="panel">
      <dl className="grid grid-cols-1 gap-4 border-b border-line p-5 sm:grid-cols-3">
        <div>
          <dt className="text-[12px] text-ink-2">Coupon income a year</dt>
          <dd className="figure mt-0.5 text-[20px] font-semibold text-ink">S$ {money(totals.annualIncome, "SGD", { decimals: 0 })}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-ink-2">Average yield to maturity</dt>
          <dd className="figure mt-0.5 text-[20px] font-semibold text-ink">{pct(totals.weightedYtm)}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-ink-2">Next money back</dt>
          <dd className="figure mt-0.5 text-[20px] font-semibold text-ink">
            {totals.next ? `S$ ${money(totals.next.principal, "SGD", { decimals: 0 })}` : "—"}
          </dd>
          {totals.next && <dd className="text-[12px] text-ink-2">{shortDate(totals.next.date)}</dd>}
        </div>
      </dl>
      <div className="overflow-x-auto">
        <table className="grid-table sticky-first min-w-[560px] table-fixed">
          <thead>
            <tr>
              <th>Bond</th>
              <th className="num w-[120px]">Face value</th>
              <th className="num w-[110px]">Coupon / yr</th>
              <th className="num w-[70px]">YTM</th>
              <th className="num w-[110px]">Matures</th>
            </tr>
          </thead>
          <tbody>
            {active.map((b) => (
              <tr key={b.id}>
                <td className="truncate">
                  <span className="font-medium text-ink">{b.code}</span> <span className="text-ink-2">{b.issuer}</span>
                </td>
                <td className="num text-ink">
                  {b.currency === "USD" ? "US$" : b.currency === "SGD" ? "S$" : `${b.currency} `}
                  {money(faceTotal(b), b.currency, { decimals: 0 })}
                </td>
                <td className="num text-ink-2">{money(annualIncome(b), b.currency, { decimals: 0 })}</td>
                <td className="num text-ink-2">{pct(ytm(b, asOf))}</td>
                <td className="num text-ink-2">{shortDate(b.maturityDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
