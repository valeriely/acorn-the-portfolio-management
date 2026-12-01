"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { portfolioTotals, todayIso } from "@/lib/bonds";
import {
  addDays,
  averageYield,
  expectedAnnual,
  expectedAnnualTax,
  upcomingPayouts,
  incomeByYear,
  missingPayouts,
  monthStart,
  payoutMonths,
  totalExpected,
  ttmPerShare,
  type DividendHolding,
  type LoggedDividend,
  type Payout,
} from "@/lib/dividend-income";
import { quantitiesAsOf } from "@/lib/engine";
import { countryOf } from "@/lib/listing-country";
import { withholdingRate } from "@/lib/withholding";

interface IncomePayload {
  historyFrom: string;
  payouts: Record<string, Payout[]>;
  declared: Record<string, Payout[]>;
}

/** Below this, a coming payout isn't worth a "Next up" card. */
const NEXT_UP_MIN_SGD = 1;

/**
 * Everything the Dividends page shows, from the portfolio already loaded and
 * the public payout history (fetched here). Amounts that "arrive" — the
 * monthly chart, Next up, received — are after withholding, like the cash.
 */
export function useDividendIncome() {
  const { store, snapshot, market, refreshing } = usePortfolio();
  const [payload, setPayload] = useState<IncomePayload | null>(null);
  const [failed, setFailed] = useState(false);

  const instrumentCount = store?.instruments.length ?? 0;
  useEffect(() => {
    let off = false;
    fetch("/api/dividends/income", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((d: IncomePayload) => !off && (setPayload(d), setFailed(false)))
      .catch(() => !off && setFailed(true));
    return () => {
      off = true;
    };
  }, [instrumentCount, refreshing]);

  const asOf = todayIso();
  const goal = store?.dividendGoal ?? null;

  const holdings: DividendHolding[] = useMemo(
    () =>
      (snapshot?.holdings ?? []).map((h) => ({
        id: h.instrument.id,
        ticker: h.instrument.ticker,
        name: h.instrument.name,
        exchange: h.instrument.exchange,
        currency: h.instrument.currency,
        shares: h.quantity,
        price: h.price,
        fx: h.fxRate,
        payouts: payload?.payouts[h.instrument.id] ?? [],
        declared: payload?.declared[h.instrument.id] ?? [],
      })),
    [snapshot, payload],
  );

  const logged: LoggedDividend[] = useMemo(
    () =>
      (store?.transactions ?? [])
        .filter((t) => t.type === "DIVIDEND")
        .map((t) => ({
          instrumentId: t.instrumentId,
          date: t.date,
          grossSGD: t.quantity * t.price * t.fxRate,
          taxSGD: (t.tax ?? 0) * t.fxRate,
          netSGD: (t.quantity * t.price - t.fee - (t.tax ?? 0)) * t.fxRate,
        })),
    [store],
  );

  // Shares held on a past date, from the transaction history (memoised per date).
  const heldOn = useMemo(() => {
    const cache = new Map<string, Map<string, number>>();
    const tx = store?.transactions ?? [];
    return (id: string, date: string) => {
      let q = cache.get(date);
      if (!q) cache.set(date, (q = quantitiesAsOf(tx, date)));
      return q.get(id) ?? 0;
    };
  }, [store]);

  const couponsAnnual = useMemo(
    () => (store?.bonds?.length ? portfolioTotals(store.bonds, asOf, market?.fx).annualIncome : 0),
    [store, asOf, market],
  );

  /** Yearly income and average yield, for the goal and its form's preview. */
  const incomeFor = useCallback(
    (afterTax: boolean, includeCoupons: boolean) => {
      const paying = holdings.filter((h) => ttmPerShare(h, asOf) > 0);
      return {
        annual: totalExpected(paying, asOf, afterTax) + (includeCoupons ? couponsAnnual : 0),
        avgYield: averageYield(paying, asOf, afterTax),
      };
    },
    [holdings, asOf, couponsAnnual],
  );

  const view = useMemo(() => {
    const paying = holdings.filter((h) => ttmPerShare(h, asOf) > 0);
    const tickerOf = (id: string) => holdings.find((h) => h.id === id)?.ticker ?? id;

    const dismissed = store?.dismissedPayouts ?? [];
    const missing = missingPayouts(holdings, logged, heldOn, asOf, dismissed);
    // Coming in: gone-ex payouts waiting to be paid, then announced and estimated ones, by pay date.
    const comingBy = (until: string) => upcomingPayouts(holdings, logged, heldOn, asOf, until, true, dismissed);
    const sixAhead = addDays(monthStart(asOf, 6), -1);
    const coming = comingBy(sixAhead);
    const months = payoutMonths(logged, missing, coming, tickerOf, asOf);
    const sixBack = monthStart(asOf, -6);
    const cameIn = logged.filter((l) => l.date >= sixBack && l.date <= asOf).reduce((s, l) => s + l.netSGD, 0);
    const comingTotal = coming.reduce((s, e) => s + e.amountSGD, 0);

    const yearEnd = `${asOf.slice(0, 4)}-12-31`;
    const restOfYear = comingBy(yearEnd).reduce((s, e) => s + e.amountSGD, 0);
    const years = incomeByYear(logged, restOfYear, asOf);

    const yearAhead = comingBy(addDays(asOf, 366));
    const nextUp = yearAhead.filter((e) => e.amountSGD >= NEXT_UP_MIN_SGD);

    const gross = totalExpected(paying, asOf, false);
    const tax = paying.reduce((s, h) => s + expectedAnnualTax(h, asOf), 0);
    const taxedMarkets = [
      ...new Set(paying.filter((h) => withholdingRate(h.exchange) > 0).map((h) => countryOf(h.exchange).name)),
    ];
    const payerMarkets = [...new Set(paying.map((h) => countryOf(h.exchange).name))];

    return {
      paying,
      missing,
      months,
      cameIn,
      comingTotal,
      years,
      nextUp,
      /** Everything coming in the next year, soonest first (after tax). */
      yearAhead,
      keep: {
        gross,
        tax,
        net: gross - tax,
        taxedMarkets,
        payerMarkets,
        // Which holdings the tax comes from, largest first.
        taxedBy: paying
          .map((h) => ({
            id: h.id,
            ticker: h.ticker,
            name: h.name,
            market: countryOf(h.exchange).name,
            rate: withholdingRate(h.exchange),
            gross: expectedAnnual(h, asOf, false),
            tax: expectedAnnualTax(h, asOf),
          }))
          .filter((t) => t.tax > 0)
          .sort((a, b) => b.tax - a.tax),
      },
      totalForTable: paying.reduce((s, h) => s + expectedAnnual(h, asOf, false), 0),
    };
  }, [holdings, logged, heldOn, asOf, store]);

  return {
    ready: Boolean(payload && snapshot && store),
    failed,
    asOf,
    goal,
    holdings,
    historyFrom: payload?.historyFrom ?? asOf,
    couponsAnnual,
    hasBonds: Boolean(store?.bonds?.length),
    incomeFor,
    ...view,
  };
}

export type DividendIncome = ReturnType<typeof useDividendIncome>;
