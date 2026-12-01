"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import type { Analysis, Slice } from "@/lib/analysis";
import { ladder, portfolioTotals, todayIso } from "@/lib/bonds";
import { money, percent, shortDate } from "@/lib/format";
import { OTHER, SECTION, SERIES } from "@/lib/section-colors";
import type { SeriesPoint } from "@/lib/types";

/* ---------------------------------------------------------------------------
   Insights: the "Squirrel Mode" view of Analysis. Six cards, each one
   number and one plain sentence, with a small picture. "See …" opens the
   matching part of the full ("Owl Mode") analysis.
--------------------------------------------------------------------------- */

const SHORT: Record<string, string> = {
  "United States": "US",
  Singapore: "SG",
  "Europe & UK": "EU/UK",
  Japan: "JP",
  "China & Hong Kong": "CN/HK",
  "Other Asia-Pacific": "APAC",
  "Emerging markets": "EM",
  "Other developed": "Other dev.",
  "Information Technology": "Tech",
  "Communication Services": "Comms",
  "Consumer Discretionary": "Consumer",
  "Consumer Staples": "Staples",
  "Health Care": "Health care",
};
const short = (k: string) => SHORT[k] ?? k;
const MUTED = OTHER;
/** Stacked-bar segments use the same palette as the Holdings chart. */
const tones = (_section: string) => [...SERIES.slice(0, 3), OTHER];
const pct0 = (v: number) => `${Math.round(v)}%`;

function Card({
  color,
  explain,
  eyebrow,
  title,
  body,
  children,
  link,
  onLink,
}: {
  color: string;
  /** Plain-English meaning, revealed on hover or keyboard focus. */
  explain: string;
  eyebrow: string;
  title: string;
  body: ReactNode;
  children: ReactNode;
  link: string;
  onLink: () => void;
}) {
  return (
    <section
      tabIndex={0}
      aria-label={`${eyebrow}: ${title}`}
      className="insight-card panel group relative flex min-h-[260px] flex-col overflow-hidden rounded-2xl p-5 outline-none"
      style={{ ["--section" as string]: color }}
      // Spotlight: a soft light that follows the cursor. Set directly on the
      // element so moving the mouse doesn't re-render the card.
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--spot-x", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--spot-y", `${e.clientY - r.top}px`);
      }}
    >
      <p className="eyebrow flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 className="mt-2.5 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink">{title}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{body}</p>
      <div className="mt-auto pt-5">{children}</div>
      <button
        type="button"
        onClick={onLink}
        className="tap relative z-10 mt-4 flex w-fit items-center gap-1.5 text-[12.5px] font-medium text-ink transition-[gap] hover:gap-2.5"
      >
        {link} <span aria-hidden="true">→</span>
      </button>

      {/* Slides up on hover/focus: what this insight means, simply. */}
      <div className="insight-card__explain" role="note">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color }}>
          What this means
        </p>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">{explain}</p>
      </div>
    </section>
  );
}

/** A stacked bar of the top three slices plus "Other", with a legend. */
function StackBar({ slices, color }: { slices: Slice[]; color: string }) {
  const COLORS = tones(color);
  const real = slices.filter((s) => s.pct > 0.05 && s.key !== "Unclassified");
  const top = real.slice(0, 3);
  const other = 100 - top.reduce((s, x) => s + x.pct, 0);
  const parts = [...top.map((s) => ({ label: short(s.key), pct: s.pct })), ...(other > 0.5 ? [{ label: "Other", pct: other }] : [])];
  return (
    <>
      <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${pct0(p.pct)}`).join(", ")}>
        {parts.map((p, i) => (
          <span key={p.label} style={{ width: `${p.pct}%`, background: COLORS[i] }} className="h-full" />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: COLORS[i] }} />
            {p.label} {pct0(p.pct)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Historical one-day value at risk, 95%, from the last year of daily values.
    Contributions are taken out, so a big purchase doesn't count as a gain. */
function useValueAtRisk(total: number) {
  const { refreshing } = usePortfolio();
  const [points, setPoints] = useState<SeriesPoint[] | null>(null);
  useEffect(() => {
    let off = false;
    fetch("/api/series?range=1Y", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => !off && setPoints(Array.isArray(d.points) ? d.points : []))
      .catch(() => !off && setPoints([]));
    return () => {
      off = true;
    };
  }, [refreshing]);
  return useMemo(() => {
    if (!points || points.length < 30) return null;
    const returns: number[] = [];
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      if (prev.value <= 0) continue;
      const contributed = cur.cost - prev.cost;
      returns.push((cur.value - prev.value - contributed) / prev.value);
    }
    if (returns.length < 20) return null;
    returns.sort((a, b) => a - b);
    const worst5 = returns[Math.floor(returns.length * 0.05)];
    const loss = Math.max(0, -worst5);
    return { pct: loss * 100, amount: loss * total, days: returns.length };
  }, [points, total]);
}

/** The bond figures the Insights card needs, from the same maths as the Bonds page. */
function useBondInsight() {
  const { store, market } = usePortfolio();
  return useMemo(() => {
    const held = store?.bonds ?? [];
    if (held.length === 0) return null;
    const asOf = todayIso();
    const totals = portfolioTotals(held, asOf, market?.fx);
    if (totals.count === 0 || totals.weightedYtm === null || !totals.next) return null;
    const years = ladder(held, asOf, market?.fx);
    return {
      ytm: totals.weightedYtm,
      income: totals.annualIncome,
      count: totals.count,
      nextAmount: totals.next.principal,
      nextDate: totals.next.date,
      years,
      maxYear: Math.max(...years.map((y) => y.principal), 1),
    };
  }, [store, market]);
}

export function Insights({ data, onOpen }: { data: Analysis; onOpen: (section: string) => void }) {
  const total = data.totalSGD;
  const var95 = useValueAtRisk(total);
  const [showVarHow, setShowVarHow] = useState(false);

  const regions = data.regions.filter((s) => s.key !== "Unclassified" && s.pct > 0.05);
  const topRegion = regions[0];
  const secondRegion = regions[1];

  const currencies = data.currencies.filter((s) => s.pct > 0.05);
  const topCcy = currencies[0];
  const foreignPct = currencies.filter((c) => c.key !== "SGD").reduce((s, c) => s + c.pct, 0);
  const fxHit = (total * foreignPct) / 100 * 0.05;

  const bonds = useBondInsight();
  const router = useRouter();

  const c = data.concentration;
  const top3 = c.holdings.slice(0, 3);
  const third = top3[2];
  const conBars = [...c.holdings.slice(0, 4).map((h) => ({ label: h.ticker, pct: h.pct }))];
  const rest = 100 - conBars.reduce((s, b) => s + b.pct, 0);
  if (rest > 0.5) conBars.push({ label: "Rest", pct: rest });
  const conMax = Math.max(...conBars.map((b) => b.pct), 1);

  const years = data.dividendsByYear;
  const thisYear = new Date().getFullYear();
  const yearNow = years.find((y) => y.year === thisYear) ?? years.at(-1);
  const yearPrev = yearNow ? years.find((y) => y.year === yearNow.year - 1) : undefined;
  const divChange = yearNow && yearPrev && yearPrev.totalSGD > 0 ? ((yearNow.totalSGD - yearPrev.totalSGD) / yearPrev.totalSGD) * 100 : null;
  const divMax = Math.max(...years.map((y) => y.totalSGD), 1);
  const topPayer = yearNow?.byHolding[0];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Card
        color={SECTION.region}
        explain="Which countries your companies are based in. If most of your money is in one country, a bad patch there hits your whole portfolio. Spreading across countries smooths the ride."
        eyebrow="Geography"
        title={topRegion ? `${pct0(topRegion.pct)} in the ${short(topRegion.key)}` : "No holdings yet"}
        body={
          topRegion ? (
            <>
              {topRegion.pct >= 60 ? "Most" : topRegion.pct >= 45 ? "About half" : "The biggest share"} of your money is in{" "}
              {topRegion.key === "United States" ? "US-listed" : topRegion.key} companies.
              {secondRegion && ` ${secondRegion.key} is ${pct0(secondRegion.pct)}.`}
            </>
          ) : (
            "Add a holding to see where your money sits."
          )
        }
        link="See geography"
        onLink={() => onOpen("money-map")}
      >
        <StackBar slices={data.regions} color={SECTION.region} />
      </Card>

      <Card
        color={SECTION.currency}
        explain="Your holdings are priced in different currencies. When those currencies move against the Singapore dollar, your portfolio’s value moves too, even if the shares themselves don’t."
        eyebrow="Currency"
        title={topCcy ? `${pct0(topCcy.pct)} in ${topCcy.key === "USD" ? "US dollars" : topCcy.key === "SGD" ? "Singapore dollars" : topCcy.key}` : "—"}
        body={
          foreignPct > 0.5 ? (
            <>
              If {topCcy?.key !== "SGD" ? topCcy?.key : "foreign currencies"} fell 5% against SGD, your portfolio would lose
              about S$ {money(fxHit, "SGD", { decimals: 0 })} from the exchange rate alone.
            </>
          ) : (
            "Almost everything is in Singapore dollars, so exchange rates barely affect you."
          )
        }
        link="See currencies"
        onLink={() => onOpen("currency")}
      >
        <StackBar slices={data.currencies} color={SECTION.currency} />
      </Card>

      <Card
        color={SECTION.bonds}
        explain="A bond is a loan you make to a government or company. It pays you a fixed amount (the coupon) along the way, then hands back the full face value on a set date. The yield is your yearly return if you keep it until then."
        eyebrow="Bonds"
        title={bonds ? `${percent(bonds.ytm * 100, { decimals: 2 })} a year` : "No bonds yet"}
        body={
          bonds ? (
            <>
              What your {bonds.count} bond holding{bonds.count === 1 ? "" : "s"} earn if kept to maturity, with S${" "}
              {money(bonds.income, "SGD", { decimals: 0 })} of coupons a year. Next S${" "}
              {money(bonds.nextAmount, "SGD", { decimals: 0 })} back on {shortDate(bonds.nextDate)}.
            </>
          ) : (
            "Add a bond to see its income, its yield and when your money comes back."
          )
        }
        link={bonds ? "See your harvest" : "Add a bond"}
        onLink={() => router.push("/bonds?view=harvest")}
      >
        {bonds && (
          <>
            <div
              className="flex h-[48px] items-end gap-1"
              role="img"
              aria-label={`Face value back by year: ${bonds.years
                .map((y) => `${y.year} S$ ${money(y.principal, "SGD", { decimals: 0 })}`)
                .join(", ")}`}
            >
              {bonds.years.map((y) => (
                <span
                  key={y.year}
                  className="flex-1 rounded-t-[3px]"
                  style={{
                    height: `${y.principal > 0 ? Math.max(6, (y.principal / bonds.maxYear) * 48) : 3}px`,
                    background: y.principal > 0 ? SECTION.bonds : MUTED,
                  }}
                />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-ink-3">
              <span>{bonds.years[0]?.year}</span>
              <span>Face value back by year</span>
              <span>{bonds.years.at(-1)?.year}</span>
            </div>
          </>
        )}
      </Card>

      <Card
        color={SECTION.concentration}
        explain="How much rides on a few holdings. The more of your money is in your top three, the more one company having a bad day can drag everything down."
        eyebrow="Concentration"
        title={`Top 3 = ${pct0(top3.reduce((s, h) => s + h.pct, 0))}`}
        body={
          top3.length > 0 ? (
            <>
              {top3.map((h) => h.ticker).join(", ").replace(/, ([^,]*)$/, " and $1")} make up{" "}
              {c.top3 >= 50 ? "more than half" : "a large part"} of your portfolio.
              {third && ` ${c.holdings[0].ticker} alone is ${pct0(c.top1)}.`}
            </>
          ) : (
            "No holdings yet."
          )
        }
        link="See all weights"
        onLink={() => onOpen("concentration")}
      >
        <div className="flex h-[60px] items-end gap-2">
          {conBars.map((b) => (
            <div key={b.label} className="flex flex-1 flex-col items-center gap-1.5">
              <span
                className="w-full max-w-[40px] rounded-t-[3px]"
                style={{ height: `${Math.max(4, (b.pct / conMax) * 40)}px`, background: b.label === "Rest" ? MUTED : SECTION.concentration }}
              />
              <span className="text-[11px] text-ink-3">{b.label}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card
        color={SECTION.risk}
        explain="A rough “bad day” amount, based on how your portfolio moved over the past year. On most days you’ll lose less than this, or gain. About 1 day in 20 could be worse."
        eyebrow="Value at risk"
        title={var95 ? `S$ ${money(var95.amount, "SGD", { decimals: 0 })} in a day` : "Not enough history yet"}
        body={
          showVarHow ? (
            <>
              Over the last {var95?.days ?? "—"} trading days, we looked at how much your portfolio moved each day (not
              counting money you added). On the worst 1 day in 20 it fell by at least this much. It&rsquo;s a guide, not a
              promise.
            </>
          ) : var95 ? (
            <>
              On 19 out of 20 trading days, you should not lose more than this. That is {percent(var95.pct, { decimals: 1 })}{" "}
              of your portfolio.
            </>
          ) : (
            "Needs about a month of price history to estimate."
          )
        }
        link={showVarHow ? "Back" : "How this is worked out"}
        onLink={() => setShowVarHow((v) => !v)}
      >
        {var95 && (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
              <div className="h-full rounded-full" style={{ width: `${Math.max(1, var95.pct)}%`, background: SECTION.risk }} />
            </div>
            <ul className="mt-2.5 flex gap-4 text-[11.5px] text-ink-3">
              <li className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px]" style={{ background: SECTION.risk }} />
                At risk in a day {percent(var95.pct, { decimals: 1 })}
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-white/20" />
                Rest {percent(100 - var95.pct, { decimals: 1 })}
              </li>
            </ul>
          </>
        )}
      </Card>

      <Card
        color={SECTION.dividends}
        explain="Cash that companies pay you just for holding their shares. It arrives regardless of the share price, a bit like rent from owning a slice of the business."
        eyebrow="Dividends"
        title={yearNow ? `S$ ${money(yearNow.totalSGD, "SGD", { decimals: 0 })} ${yearNow.year === thisYear ? "this year" : `in ${yearNow.year}`}` : "No dividends yet"}
        body={
          yearNow ? (
            <>
              {divChange !== null && `${divChange >= 0 ? "Up" : "Down"} ${pct0(Math.abs(divChange))} on ${yearPrev!.year}`}
              {topPayer && `${divChange !== null ? ", mostly" : "Mostly"} from ${topPayer.ticker}`}. About S${" "}
              {money(yearNow.totalSGD / 12, "SGD", { decimals: 0 })} a month.
            </>
          ) : (
            "Record a dividend and it will show up here."
          )
        }
        link="See by year"
        onLink={() => onOpen("dividends-by-year")}
      >
        <div className="flex h-[60px] items-end gap-2">
          {years.slice(-5).map((y) => (
            <div key={y.year} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="w-full max-w-[40px] rounded-t-[3px]" style={{ height: `${Math.max(4, (y.totalSGD / divMax) * 40)}px`, background: SECTION.dividends }} />
              <span className="text-[11px] text-ink-3">{y.year}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
