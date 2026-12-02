"use client";

import { useState } from "react";
import { Panel, PanelHeader, Ticker } from "@/components/ui/primitives";
import { shortDate } from "@/lib/format";
import { couponPattern, type BondTotals, type CouponMonth, type LadderPlan, type LadderYear } from "@/lib/bonds";
import { amount, BASE, monthShort } from "./format";

const CHART_HEIGHT = 200;
const MONTH_CHART_HEIGHT = 110;
/** Tall enough for a code and a bond count inside the bar. */
const MIN_LABELLED_BAR = 44;

const units = (n: number) => `${n} bond${n === 1 ? "" : "s"}`;

/** "Jan, Apr, Jul or Oct" */
function listWords(words: string[], last: "and" | "or") {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words[words.length - 1]}`;
}

export function LadderView({
  years,
  months,
  totals,
  plan,
  onOpenBond,
}: {
  years: LadderYear[];
  months: CouponMonth[];
  totals: BondTotals;
  plan: LadderPlan;
  asOf: string;
  onOpenBond: (id: string) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const selectedYear = years.find((y) => y.year === selected) ?? null;
  const isGap = (year: number) => plan.gapYears.includes(year);

  // One plain sentence of planning context instead of a row of badges.
  const summary = [
    plan.averageYears !== null ? `On average your bonds mature in ${plan.averageYears.toFixed(1)} years.` : "",
    plan.gapYears.length > 0 ? `Nothing matures in ${listWords(plan.gapYears.map(String), "or")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-4">
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @min-[760px]:grid-cols-[minmax(0,1fr)_300px]">
          <Panel className="min-w-0">
            <PanelHeader
              title="Maturity ladder"
              description={`How much you get back each year, in ${BASE}. ${summary}`}
              className="mb-6"
            />
            {years.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-ink-2">Every bond has matured.</p>
            ) : (
              <>
                <YearChart years={years} isGap={isGap} selected={selected} onSelect={setSelected} />
                <YearList years={years} isGap={isGap} selected={selected} onSelect={setSelected} />
                <LadderTable years={years} />
              </>
            )}
            {selectedYear && <YearBonds year={selectedYear} onOpenBond={onOpenBond} />}
          </Panel>

          <NextMaturityHero totals={totals} onOpenBond={onOpenBond} />
        </div>
      </div>

      <CouponsPanel months={months} />
    </div>
  );
}

/* ------------------------------- year chart ------------------------------- */

function yearLabel(y: LadderYear, gap: boolean) {
  const who = y.bonds.map((b) => `${b.bond.code} (${units(b.quantity)})`).join(", ");
  const back = gap ? "nothing matures" : `${amount(y.principal, BASE)} back${who ? ` from ${who}` : ""}`;
  return `${y.year}: ${back}; coupons ${amount(y.coupons, BASE)}`;
}

interface ChartProps {
  years: LadderYear[];
  isGap: (year: number) => boolean;
  selected: number | null;
  onSelect: (year: number | null) => void;
}

function YearChart({ years, isGap, selected, onSelect }: ChartProps) {
  const max = Math.max(...years.map((y) => y.principal), 1);
  return (
    <div className="hidden overflow-x-auto sm:block">
      <ul className="flex min-w-[460px] items-stretch gap-2" aria-label="Face value returned by year">
        {years.map((y) => {
          const height = y.principal > 0 ? Math.max(MIN_LABELLED_BAR, (y.principal / max) * CHART_HEIGHT) : 4;
          const active = selected === y.year;
          const gap = isGap(y.year);
          const count = y.bonds.reduce((s, b) => s + b.quantity, 0);
          return (
            <li key={y.year} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onSelect(active ? null : y.year)}
                aria-pressed={active}
                aria-label={yearLabel(y, gap)}
                className="flex w-full flex-col items-center rounded-lg px-0.5 pb-1.5 pt-1 transition-colors hover:bg-white/[0.025]"
              >
                <span className="flex w-full flex-col items-center justify-end" style={{ height: CHART_HEIGHT + 24 }}>
                  <span
                    className={`tnum mb-1.5 text-[12px] ${
                      y.principal > 0 ? "text-ink" : gap ? "font-medium text-gap-text" : "text-ink-2"
                    }`}
                  >
                    {gap ? "Gap" : amount(y.principal, BASE)}
                  </span>
                  <span
                    className={`flex w-full max-w-[76px] flex-col items-center overflow-hidden rounded-md px-1 pt-2 text-center ${
                      y.principal > 0
                        ? "bg-bond-principal"
                        : gap
                          ? "border border-dashed border-tidal-warm/60"
                          : "bg-bond-empty"
                    } ${active ? "ring-2 ring-bond-ytm ring-offset-2 ring-offset-panel" : ""}`}
                    style={{ height }}
                  >
                    {y.principal > 0 && (
                      <>
                        {y.bonds.map((b) => (
                          <span key={b.bond.id} className="mono block max-w-full truncate text-[11px] font-medium text-white">
                            {b.bond.code}
                          </span>
                        ))}
                        <span className="mt-0.5 block text-[11px] text-white/85">{units(count)}</span>
                      </>
                    )}
                  </span>
                </span>
                <span className="mt-2 text-[12.5px] font-medium text-ink">{y.year}</span>
                <span className="tnum mt-0.5 text-[11.5px] text-bond-coupon">+{amount(y.coupons, BASE)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px] bg-bond-principal" aria-hidden="true" /> Face value back
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px] bg-bond-coupon" aria-hidden="true" /> Coupons that year
        </span>
      </p>
    </div>
  );
}

/** Phones: one row per year, the bar laid sideways. */
function YearList({ years, isGap, selected, onSelect }: ChartProps) {
  const max = Math.max(...years.map((y) => y.principal), 1);
  return (
    <ul className="flex flex-col sm:hidden" aria-label="Face value returned by year">
      {years.map((y) => {
        const active = selected === y.year;
        const gap = isGap(y.year);
        const count = y.bonds.reduce((s, b) => s + b.quantity, 0);
        return (
          <li key={y.year} className="border-b border-line-faint last:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(active ? null : y.year)}
              aria-pressed={active}
              aria-label={yearLabel(y, gap)}
              className={`grid min-h-11 w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-1 py-2.5 text-left ${
                active ? "bg-white/[0.04]" : ""
              }`}
            >
              <span className="text-[13px] font-medium text-ink">{y.year}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-bond-empty">
                <span
                  className="block h-full rounded-full bg-bond-principal"
                  style={{ width: `${(y.principal / max) * 100}%` }}
                />
              </span>
              <span
                className={`tnum text-[13px] ${
                  y.principal > 0 ? "text-ink" : gap ? "font-medium text-gap-text" : "text-ink-2"
                }`}
              >
                {gap ? "Gap" : amount(y.principal, BASE)}
              </span>
              <span className="col-start-2 col-end-4 mt-1 text-[12px] text-ink-2">
                {y.bonds.length > 0
                  ? `${units(count)} back (${y.bonds.map((b) => b.bond.code).join(", ")}), plus coupons ${amount(y.coupons, BASE)}`
                  : `Coupons ${amount(y.coupons, BASE)}`}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The chart as a table, for screen readers. */
function LadderTable({ years }: { years: LadderYear[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>Face value returned and coupons received each year, in {BASE}</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Face value back</th>
            <th scope="col">Bonds maturing</th>
            <th scope="col">Coupons</th>
          </tr>
        </thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}>
              <th scope="row">{y.year}</th>
              <td>{amount(y.principal, BASE)}</td>
              <td>{y.bonds.map((b) => `${b.bond.code} (${units(b.quantity)})`).join(", ") || "None"}</td>
              <td>{amount(y.coupons, BASE)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function YearBonds({ year, onOpenBond }: { year: LadderYear; onOpenBond: (id: string) => void }) {
  return (
    <div className="mt-5 border-t border-line pt-4" aria-live="polite">
      <p className="text-[13px] font-medium text-ink">
        {year.bonds.length === 0 ? `Nothing matures in ${year.year}` : `Maturing in ${year.year}`}
      </p>
      {year.bonds.length === 0 ? (
        <p className="mt-1 text-[12.5px] text-ink-2">Coupons still pay {amount(year.coupons, BASE)} that year.</p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {year.bonds.map(({ bond, quantity, principalLocal }) => (
            <li key={bond.id}>
              <button
                type="button"
                onClick={() => onOpenBond(bond.id)}
                className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.03]"
              >
                <Ticker symbol={bond.code} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
                  {units(quantity)} from {bond.issuer}, due {shortDate(bond.maturityDate)}
                </span>
                <span className="tnum text-[13px] text-ink">{amount(principalLocal, bond.currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------- hero ---------------------------------- */

function NextMaturityHero({ totals, onOpenBond }: { totals: BondTotals; onOpenBond: (id: string) => void }) {
  const next = totals.next;
  if (!next) {
    return (
      <section className="tidal rounded-2xl p-6">
        <p className="text-[13px] font-medium text-white">Next $1,000s back</p>
        <p className="mt-3 text-[15px] text-white">Nothing left to mature.</p>
      </section>
    );
  }
  const ccy = next.currency ?? BASE;
  const principal = next.currency ? next.principalLocal : next.principal;
  const coupon = next.currency ? next.finalCouponLocal : next.finalCoupon;

  return (
    <section
      className="tidal flex flex-col rounded-2xl p-6 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.9)]"
      aria-label="Next maturity"
    >
      <p className="text-[13px] font-medium text-white">Next $1,000s back</p>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="figure tnum text-[48px] font-semibold leading-none tracking-[-0.03em]">{next.days}</span>
        <span className="text-[15px] text-white">day{next.days === 1 ? "" : "s"}</span>
      </p>
      <p className="mt-3 text-[14px] text-white">
        {shortDate(next.date)}, from <span className="mono">{next.bonds.map((b) => b.code).join(", ")}</span>
      </p>
      <p className="figure tnum mt-5 text-[22px] font-semibold">{amount(principal, ccy)}</p>
      <p className="mt-0.5 text-[13px] text-white">plus a final coupon of {amount(coupon, ccy)}</p>

      {/* Pinned to the bottom, so the card can match the ladder's height. */}
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {next.bonds.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onOpenBond(b.id)}
            className="inline-flex min-h-11 items-center rounded-full border border-white/35 bg-white/10 px-4 text-[13px] font-medium text-white transition-colors hover:bg-white/20"
          >
            View {b.code}
          </button>
        ))}
      </div>
    </section>
  );
}

/* ----------------------------- next 12 months ----------------------------- */

function CouponsPanel({ months }: { months: CouponMonth[] }) {
  const max = Math.max(...months.map((m) => m.total), 1);
  const pattern = couponPattern(months);
  const empty = pattern.emptyMonths.map(monthShort);
  const label = (m: CouponMonth) => `${monthShort(m.month)} ${m.month.slice(0, 4)}`;
  const description =
    empty.length === 0 ? `Coupons arrive every month. In ${BASE}.` : `Nothing comes in ${listWords(empty, "or")}. In ${BASE}.`;

  return (
    <Panel>
      <PanelHeader title="Coupons, next 12 months" description={description} className="mb-6" />

      {/* Wider screens: a column per month. */}
      <div className="hidden overflow-x-auto sm:block">
        <ul className="grid min-w-[620px] grid-cols-12 gap-1.5" aria-label="Coupon income by month">
          {months.map((m, i) => {
            const height = m.total > 0 ? Math.max(6, (m.total / max) * MONTH_CHART_HEIGHT) : 3;
            const showYear = i === 0 || m.month.slice(5, 7) === "01";
            const who = m.payments.map((p) => p.code).join(", ");
            return (
              <li
                key={m.month}
                className="flex min-w-0 flex-col items-center"
                title={who ? `Paid by ${who}` : undefined}
                aria-label={`${label(m)}: ${m.total > 0 ? `${amount(m.total, BASE)} from ${who}` : "nothing"}`}
              >
                <span className="flex w-full flex-col items-center justify-end" style={{ height: MONTH_CHART_HEIGHT + 22 }}>
                  <span className={`tnum mb-1 text-[11.5px] ${m.total > 0 ? "text-ink" : "text-ink-2"}`}>
                    {m.total > 0 ? amount(m.total, BASE) : "—"}
                  </span>
                  <span
                    className={`block w-full max-w-[40px] rounded-[4px] ${m.total > 0 ? "bg-bond-coupon" : "bg-bond-empty"}`}
                    style={{ height }}
                  />
                </span>
                <span className="mt-2 text-[12px] font-medium text-ink">{monthShort(m.month)}</span>
                <span className="text-[11px] text-ink-2">{showYear ? m.month.slice(0, 4) : " "}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Phones: a row per month. */}
      <ul className="flex flex-col sm:hidden" aria-label="Coupon income by month">
        {months.map((m) => (
          <li
            key={m.month}
            className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line-faint py-2.5 last:border-b-0"
          >
            <span className="text-[13px] font-medium text-ink">{label(m)}</span>
            <span className="h-2 overflow-hidden rounded-full bg-bond-empty">
              <span className="block h-full rounded-full bg-bond-coupon" style={{ width: `${(m.total / max) * 100}%` }} />
            </span>
            <span className={`tnum text-[13px] ${m.total > 0 ? "text-ink" : "text-ink-2"}`}>
              {m.total > 0 ? amount(m.total, BASE) : "—"}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
