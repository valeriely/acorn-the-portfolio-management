"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { Segmented, Tag } from "@/components/ui/primitives";
import {
  annualCouponPerBond,
  annualIncome,
  daysToMaturity,
  faceTotal,
  gainAtMaturity,
  isMatured,
  toBase,
  yearsToMaturity,
  ytm,
  type Bond,
  type BondTotals,
} from "@/lib/bonds";
import { money, shortDate } from "@/lib/format";
import { amount, BASE, monthYearShort, rate, signedAmount, timeLeft } from "./format";

type SortKey = "maturity" | "ytm" | "coupon";

const SORT_LABELS: Record<SortKey, string> = { maturity: "maturity", ytm: "yield to maturity", coupon: "coupon rate" };

const units = (n: number) => `${n} bond${n === 1 ? "" : "s"}`;

interface Row {
  bond: Bond;
  matured: boolean;
  ytm: number | null;
  days: number;
}

export function LedgerView({
  bonds,
  totals,
  asOf,
  onOpenBond,
}: {
  bonds: Bond[];
  totals: BondTotals;
  asOf: string;
  onOpenBond: (id: string) => void;
}) {
  const { market } = usePortfolio();
  const fx = market?.fx;
  const [sort, setSort] = useState<SortKey>("maturity");

  const rows = useMemo(() => {
    const all: Row[] = bonds.map((bond) => ({
      bond,
      matured: isMatured(bond, asOf),
      ytm: ytm(bond, asOf),
      days: daysToMaturity(bond, asOf),
    }));
    const byMaturity = (a: Row, b: Row) => (a.bond.maturityDate < b.bond.maturityDate ? -1 : 1);
    const compare: Record<SortKey, (a: Row, b: Row) => number> = {
      maturity: byMaturity,
      ytm: (a, b) => (b.ytm ?? -Infinity) - (a.ytm ?? -Infinity) || byMaturity(a, b),
      coupon: (a, b) => b.bond.couponRate - a.bond.couponRate || byMaturity(a, b),
    };
    // Matured bonds always sit at the bottom, out of the way.
    return {
      active: all.filter((r) => !r.matured).sort(compare[sort]),
      matured: all.filter((r) => r.matured).sort(byMaturity),
    };
  }, [bonds, asOf, sort]);

  const longest = Math.max(...rows.active.map((r) => r.days), 1);
  const gainTotal = rows.active.reduce((s, r) => s + toBase(gainAtMaturity(r.bond), r.bond.currency, fx), 0);
  // The example is the bond with the highest yield: the one most worth explaining.
  const example = [...rows.active].sort((a, b) => (b.ytm ?? -Infinity) - (a.ytm ?? -Infinity))[0]?.bond;

  return (
    <div className="flex flex-col gap-5">
      <SummaryBanner totals={totals} gainTotal={gainTotal} bonds={rows.active.map((r) => r.bond)} />

      <section className="panel overflow-hidden rounded-2xl" aria-labelledby="bond-holdings-title">
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
          <div>
            <h2 id="bond-holdings-title" className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
              Your stash
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-2">Sorted by {SORT_LABELS[sort]}</p>
          </div>
          <div className="bond-toggle">
            <Segmented
              label="Sort bonds by"
              value={sort}
              onChange={setSort}
              options={[
                { key: "maturity", label: "Maturity" },
                { key: "ytm", label: "YTM" },
                { key: "coupon", label: "Coupon" },
              ]}
            />
          </div>
        </header>

        {/* Wider screens: the full ledger, scrolling inside its own box. */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="bond-ledger sticky-first w-full min-w-[1000px] table-fixed">
            <caption className="sr-only">Bonds held, sorted by {SORT_LABELS[sort]}. Totals in {BASE}.</caption>
            <thead>
              <tr>
                <th scope="col" className="w-[84px]">Code</th>
                <th scope="col">Issuer</th>
                <th scope="col" className="num w-[60px]">Bonds</th>
                <th scope="col" className="num w-[96px]">Face value</th>
                <th scope="col" className="num w-[92px]" aria-sort={sort === "coupon" ? "descending" : undefined}>
                  Coupon rate
                </th>
                <th scope="col" className="num w-[88px]">Coupon / yr</th>
                <th scope="col" className="num w-[112px]">Price / bond</th>
                <th scope="col" className="num w-[66px]" aria-sort={sort === "ytm" ? "descending" : undefined}>
                  YTM
                </th>
                <th scope="col" className="num w-[118px]">Gain at maturity</th>
                <th scope="col" className="num w-[104px]" aria-sort={sort === "maturity" ? "ascending" : undefined}>
                  Maturity
                </th>
                <th scope="col" className="w-[136px] !pl-6">Time left</th>
              </tr>
            </thead>
            <tbody>
              {[...rows.active, ...rows.matured].map((r) => (
                <LedgerRow key={r.bond.id} row={r} longest={longest} onOpen={onOpenBond} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="text-ink-2">In {BASE}</td>
                <td className="num">{totals.units}</td>
                <td className="num">{amount(totals.face, BASE)}</td>
                <td className="num">{rate(totals.averageCoupon)}</td>
                <td className="num">{amount(totals.annualIncome, BASE)}</td>
                <td className="num">{amount(totals.cost, BASE)}</td>
                <td className="num">{rate(totals.weightedYtm)}</td>
                <td className={`num ${gainTotal < 0 ? "text-neg" : "text-pos"}`}>{signedAmount(gainTotal, BASE)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Phones: a list. */}
        <ul className="flex flex-col border-t border-line sm:hidden">
          {[...rows.active, ...rows.matured].map((r) => (
            <li key={r.bond.id} className="border-b border-line-faint last:border-b-0">
              <button
                type="button"
                onClick={() => onOpenBond(r.bond.id)}
                className="flex min-h-11 w-full items-start justify-between gap-3 px-5 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold tracking-[0.02em] text-ink">{r.bond.code}</span>
                  <span className="mt-1 block text-[12.5px] text-ink-2">
                    {units(r.bond.quantity)}, {amount(faceTotal(r.bond), r.bond.currency)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="tnum block text-[13px] font-medium text-ink">
                    {rate(r.bond.couponRate)} coupon, {r.matured ? "matured" : `YTM ${rate(r.ytm)}`}
                  </span>
                  <span className="mt-1 block text-[12.5px] text-ink-2">{monthYearShort(r.bond.maturityDate)}</span>
                </span>
              </button>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] font-semibold text-ink">
            <span>Total of {totals.units} bonds</span>
            <span className="tnum">
              {amount(totals.face, BASE)}, YTM {rate(totals.weightedYtm)}
            </span>
          </li>
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <HowYtmCard />
        {example && <ExampleCard bond={example} asOf={asOf} />}
      </div>
    </div>
  );
}

/* ------------------------------ summary strip ------------------------------ */

/** One Tidal banner holding the four headline figures (the view's only
 *  gradient surface). Timing (the next maturity) lives on Harvest; these are
 *  about what you own and what it earns. */
function SummaryBanner({ totals, gainTotal, bonds }: { totals: BondTotals; gainTotal: number; bonds: Bond[] }) {
  return (
    <section
      className="tidal grid grid-cols-2 gap-x-6 gap-y-6 rounded-2xl p-6 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.9)] sm:px-9 sm:py-8 xl:grid-cols-4"
      aria-label="Bond summary"
    >
      <Summary label="Face value" value={amount(totals.face, BASE)}>
        {faceNote(bonds, totals.units)}
      </Summary>
      <Summary label="Coupon income / year" value={amount(totals.annualIncome, BASE)}>
        About {amount(totals.annualIncome / 12, BASE)} a month, at an average {rate(totals.averageCoupon)}
      </Summary>
      <Summary label="Avg yield to maturity" value={rate(totals.weightedYtm)}>
        Weighted by market value
      </Summary>
      <Summary label="What you paid" value={amount(totals.cost, BASE)}>
        {signedAmount(gainTotal, BASE)} gain at maturity
      </Summary>
    </section>
  );
}

function Summary({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-medium text-white">{label}</p>
      <p className="figure tnum mt-1.5 text-[24px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[32px]">
        {value}
      </p>
      <p className="mt-1.5 text-[12.5px] leading-snug text-white sm:text-[14px]">{children}</p>
    </div>
  );
}

/** "75 bonds × S$1,000" with one denomination and currency, "75 bonds ×
 *  1,000 face" with one denomination across currencies, else just the count. */
function faceNote(bonds: Bond[], units: number) {
  const first = bonds[0];
  if (!first) return `${units} bonds`;
  const sameFace = bonds.every((b) => b.denomination === first.denomination);
  const sameCcy = bonds.every((b) => b.currency === first.currency);
  if (sameFace && sameCcy) return `${units} bonds × ${amount(first.denomination, first.currency)}`;
  if (sameFace) return `${units} bonds × ${money(first.denomination, BASE, { decimals: 0 })} face`;
  return `${units} bonds, in ${BASE}`;
}

/* --------------------------------- table --------------------------------- */

function LedgerRow({ row, longest, onOpen }: { row: Row; longest: number; onOpen: (id: string) => void }) {
  const { bond, matured } = row;
  const gain = gainAtMaturity(bond);
  const ccy = bond.currency;
  return (
    <tr className="row-hover cursor-pointer" onClick={() => onOpen(bond.id)}>
      <th scope="row">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(bond.id);
          }}
          className="rounded font-semibold tracking-[0.02em] text-ink"
          aria-label={`${bond.code}, ${bond.issuer}. Open details`}
        >
          {bond.code}
        </button>
      </th>
      <td className="truncate text-ink-2">
        {bond.issuer}
        {matured && (
          <span className="ml-2">
            <Tag tone="muted">Matured</Tag>
          </span>
        )}
      </td>
      <td className="num">{bond.quantity}</td>
      <td className="num">{amount(faceTotal(bond), ccy)}</td>
      <td className="num">{rate(bond.couponRate)}</td>
      <td className="num">{amount(annualIncome(bond), ccy)}</td>
      <td className="num">{amount(bond.pricePaid, ccy, 2)}</td>
      <td className="num">{matured ? "—" : rate(row.ytm)}</td>
      <td className={`num ${gain < 0 ? "text-neg" : "text-pos"}`}>{signedAmount(gain, ccy)}</td>
      <td className="num">{shortDate(bond.maturityDate)}</td>
      <td className="!pl-6">
        <span className="flex items-center gap-3">
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-bond-empty" aria-hidden="true">
            <span
              className="block h-full rounded-full bg-bond-principal"
              style={{ width: `${matured ? 0 : Math.max(4, (row.days / longest) * 100)}%` }}
            />
          </span>
          <span className="tnum w-[42px] shrink-0 text-right text-[13px] text-ink-2">{timeLeft(row.days)}</span>
        </span>
      </td>
    </tr>
  );
}

/* --------------------------------- cards --------------------------------- */

function HowYtmCard() {
  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="how-ytm-title">
      <h2 id="how-ytm-title" className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
        How YTM is worked out
      </h2>
      <p className="tnum mt-4 rounded-xl bg-bg px-5 py-4 text-[17px] leading-snug text-ink sm:text-[20px] xl:whitespace-nowrap">
        YTM ≈ ( C + (F − P) ÷ n ) ÷ ( (F + P) ÷ 2 )
      </p>
      <p className="mt-4 text-[14px] leading-relaxed text-ink-2">
        C = yearly coupon (face value × coupon rate), F = face value per bond, P = price you paid, n = years to
        maturity. Paid more than face value, the YTM falls below the coupon rate; paid less, it rises.
      </p>
    </section>
  );
}

function ExampleCard({ bond, asOf }: { bond: Bond; asOf: string }) {
  const ccy = bond.currency;
  const C = annualCouponPerBond(bond);
  const P = bond.pricePaid;
  const F = bond.denomination;
  const diff = F - P;
  const n = yearsToMaturity(bond, asOf);
  const y = ytm(bond, asOf);
  const whole = (v: number) => amount(v, ccy, Number.isInteger(v) ? 0 : 2);
  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="ytm-example-title">
      <h2 id="ytm-example-title" className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
        Example: {bond.code}
      </h2>
      <p className="mt-4 text-[14px] leading-relaxed text-ink-2">
        {units(bond.quantity)} bought at {whole(P)} each. Each pays {whole(C)} a year, and returns{" "}
        {amount(F, ccy)} on {shortDate(bond.maturityDate)}
        {diff === 0
          ? ", the same as you paid."
          : ` — ${whole(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than you paid.`}
      </p>
      <p className="tnum mt-3 text-[14px] text-ink">
        ( {whole(C)} {diff < 0 ? "−" : "+"} {whole(Math.abs(diff))} ÷ {n.toFixed(1)} ) ÷{" "}
        {amount((F + P) / 2, ccy, 2)} = <span className="font-semibold text-bond-ytm">{rate(y)}</span> a year
      </p>
    </section>
  );
}
