/* ---------------------------------------------------------------------------
   Dividend income: every figure on the Dividends page, worked out from the
   shares you hold, public payout history and the dividends you've logged.
   Pure functions; dates are YYYY-MM-DD; money is SGD unless it says
   otherwise; nothing is rounded here.

   About dates: the public history gives each payout's EX-DIVIDEND date (own
   the shares the day before it to be entitled), not the day the cash
   arrives. Pay dates are estimated as ex-date + PAY_LAG_DAYS, and every
   payout carries both. Nothing is "missing" until its estimated pay date
   (plus a grace period) has passed. (TODO: a source of real pay dates.)
--------------------------------------------------------------------------- */

import { withholdingRate } from "./withholding.ts";

export interface Payout {
  /** Ex-dividend date. */
  date: string;
  /** Per share, in the holding's currency. */
  amount: number;
}

export interface DividendHolding {
  id: string;
  ticker: string;
  name: string;
  exchange: string;
  currency: string;
  shares: number;
  /** Current price, in the holding's currency. */
  price: number;
  /** SGD per 1 unit of the holding's currency, today. */
  fx: number;
  /** Public payout history, oldest first. */
  payouts: Payout[];
  /** Payouts the company has announced but not paid yet (none until a source exists). */
  declared?: Payout[];
}

export interface LoggedDividend {
  instrumentId: string;
  date: string;
  /** What arrived, after fees and withholding, SGD. */
  netSGD: number;
  /** Before tax, SGD. */
  grossSGD: number;
  taxSGD: number;
}

/* ---------------------------------- dates --------------------------------- */

const DAY = 86_400_000;
const toTime = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromTime = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => fromTime(toTime(iso) + days * DAY);

/** The same day a year later (29 Feb → 28 Feb). */
export function addYear(iso: string): string {
  const y = +iso.slice(0, 4) + 1;
  const m = +iso.slice(5, 7);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${iso.slice(5, 7)}-${String(Math.min(+iso.slice(8, 10), last)).padStart(2, "0")}`;
}

/** First of the month, `offset` months from `iso`'s month. */
export function monthStart(iso: string, offset = 0): string {
  const index = +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1) + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** Typical days from ex-dividend date to payment, for SGX and US payers alike
 *  (usually two to four weeks). Used until real pay dates are available. */
export const PAY_LAG_DAYS = 21;
/** How long past its estimated pay date an unlogged payout waits before it's flagged. */
export const MISSING_GRACE_DAYS = 7;

/** When the cash from a payout with this ex-date should arrive. */
export const estimatedPayDate = (exDate: string) => addDays(exDate, PAY_LAG_DAYS);

const inLastYear = (date: string, asOf: string) => date > addDays(asOf, -365) && date <= asOf;
const inYearBefore = (date: string, asOf: string) => date > addDays(asOf, -730) && date <= addDays(asOf, -365);

/* ------------------------------- per holding ------------------------------- */

/** Payouts in the last 12 months, oldest first. */
export function payoutBreakdown(h: DividendHolding, asOf: string): Payout[] {
  return h.payouts.filter((p) => inLastYear(p.date, asOf));
}

/** Dividend per share over the last 12 months, in the holding's currency. */
export function ttmPerShare(h: DividendHolding, asOf: string): number {
  return payoutBreakdown(h, asOf).reduce((s, p) => s + p.amount, 0);
}

/** "0.71 + 0.88", or "4 × 0.81" when every payout is the same. */
export function breakdownShape(payouts: Payout[]): { equal: boolean; count: number; amounts: number[] } {
  const amounts = payouts.map((p) => p.amount);
  const equal = amounts.length > 1 && amounts.every((a) => Math.abs(a - amounts[0]) < 1e-9);
  return { equal, count: amounts.length, amounts };
}

/**
 * Expected income from a holding over the next year: shares × dividend per
 * share, in SGD at today's rate, less withholding when `afterTax`.
 */
export function expectedAnnual(h: DividendHolding, asOf: string, afterTax: boolean): number {
  const gross = h.shares * ttmPerShare(h, asOf) * h.fx;
  return afterTax ? gross * (1 - withholdingRate(h.exchange)) : gross;
}

export function expectedAnnualTax(h: DividendHolding, asOf: string): number {
  return h.shares * ttmPerShare(h, asOf) * h.fx * withholdingRate(h.exchange);
}

/** Dividend per share ÷ price. Null without a price. */
export function dividendYield(h: DividendHolding, asOf: string): number | null {
  return h.price > 0 ? ttmPerShare(h, asOf) / h.price : null;
}

export type Trend = "raised" | "same" | "cut";

/**
 * Last 12 months per share against the 12 before (±1% counts as the same).
 * Null when the history doesn't reach back two years, or there's nothing to
 * compare with.
 */
export function trend(h: DividendHolding, asOf: string, historyFrom: string): Trend | null {
  if (historyFrom > addDays(asOf, -730)) return null;
  const now = ttmPerShare(h, asOf);
  const before = h.payouts.filter((p) => inYearBefore(p.date, asOf)).reduce((s, p) => s + p.amount, 0);
  if (before <= 0 || now <= 0) return null;
  const change = now / before - 1;
  return Math.abs(change) <= 0.01 ? "same" : change > 0 ? "raised" : "cut";
}

export interface ExpectedPayout {
  id: string;
  ticker: string;
  /** When the cash should arrive (estimated: ex-date + PAY_LAG_DAYS). */
  date: string;
  /** Own the shares the day before this to be entitled. Estimated for estimates. */
  exDate: string;
  perShare: number;
  /** In SGD at today's rate, after withholding when `afterTax`. */
  amountSGD: number;
  /**
   * "declared": the amount is set, either announced or already gone ex and
   * waiting to be paid. "estimate": last year's matching payout, a year on.
   */
  kind: "declared" | "estimate";
  /** The ex-date has passed: you're entitled and it's just waiting to be paid. */
  wentEx?: boolean;
  /** Ex-date of last year's payout this estimate repeats. */
  basedOn?: string;
}

/**
 * Payouts whose ex-date is still ahead, paying after `asOf` and up to
 * `until`: announced ones as they are, otherwise each payout from about a
 * year ago repeated a year on. An announced payout replaces the estimate
 * within a month of it. (Payouts that have already gone ex are in
 * `pendingPayouts`, which needs your share history.)
 */
export function expectedPayouts(h: DividendHolding, asOf: string, until: string, afterTax: boolean): ExpectedPayout[] {
  const keep = afterTax ? 1 - withholdingRate(h.exchange) : 1;
  const make = (exDate: string, perShare: number, kind: ExpectedPayout["kind"], basedOn?: string): ExpectedPayout => ({
    id: h.id,
    ticker: h.ticker,
    date: estimatedPayDate(exDate),
    exDate,
    perShare,
    amountSGD: perShare * h.shares * h.fx * keep,
    kind,
    ...(basedOn ? { basedOn } : {}),
  });
  const inWindow = (p: ExpectedPayout) => p.date > asOf && p.date <= until;
  const declared = (h.declared ?? []).filter((p) => p.date > asOf).map((p) => make(p.date, p.amount, "declared")).filter(inWindow);
  // Payouts drift a little year to year (5 Dec last year, 25 Nov this year).
  // If this cycle's payout has already gone ex, last year's isn't repeated.
  // "This cycle" is half the usual gap between payouts: about three months
  // for twice-yearly payers, about two weeks for monthly ones.
  const perYear = Math.max(payoutBreakdown(h, asOf).length, 1);
  const halfGap = 365 / perYear / 2;
  const alreadyPaid = (nextEx: string) =>
    h.payouts.some((q) => q.date <= asOf && q.date > addDays(nextEx, -halfGap));
  const estimates = h.payouts
    .map((p) => ({ p, nextEx: addYear(p.date) }))
    .filter(({ nextEx }) => nextEx > asOf)
    .filter(({ nextEx }) => !alreadyPaid(nextEx))
    .filter(({ nextEx }) => !declared.some((d) => Math.abs(toTime(d.exDate) - toTime(nextEx)) <= 31 * DAY))
    .map(({ p, nextEx }) => make(nextEx, p.amount, "estimate", p.date))
    .filter(inWindow);
  return [...declared, ...estimates].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The next payout from a holding, within a year. */
export function expectedNext(h: DividendHolding, asOf: string, afterTax: boolean): ExpectedPayout | null {
  return expectedPayouts(h, asOf, addDays(asOf, 366), afterTax)[0] ?? null;
}

/* ------------------------------- the portfolio ------------------------------ */

export function totalExpected(holdings: DividendHolding[], asOf: string, afterTax: boolean): number {
  return holdings.reduce((s, h) => s + expectedAnnual(h, asOf, afterTax), 0);
}

/** Expected yearly income ÷ what the paying holdings are worth (SGD). */
export function averageYield(holdings: DividendHolding[], asOf: string, afterTax: boolean): number | null {
  const paying = holdings.filter((h) => ttmPerShare(h, asOf) > 0);
  const worth = paying.reduce((s, h) => s + h.shares * h.price * h.fx, 0);
  return worth > 0 ? totalExpected(paying, asOf, afterTax) / worth : null;
}

export interface MissingPayout {
  /** `${instrumentId}|${exDate}`, used to dismiss it. */
  key: string;
  id: string;
  ticker: string;
  /** Ex-dividend date. */
  date: string;
  /** When it should have been paid (estimated). */
  payDate: string;
  perShare: number;
  shares: number;
  amountSGD: number;
}

/** Gone-ex public payouts you were entitled to (held shares the day before
 *  the ex-date) and haven't logged, with their estimated pay dates. */
function entitledUnlogged(
  holdings: DividendHolding[],
  logged: LoggedDividend[],
  heldOn: (id: string, date: string) => number,
  asOf: string,
  dismissed: string[],
) {
  const out: Array<{ h: DividendHolding; p: Payout; shares: number; key: string; payDate: string }> = [];
  for (const h of holdings) {
    for (const p of h.payouts) {
      if (!inLastYear(p.date, asOf)) continue;
      const key = `${h.id}|${p.date}`;
      if (dismissed.includes(key)) continue;
      const shares = heldOn(h.id, addDays(p.date, -1));
      if (!(shares > 0)) continue;
      // Logged from 10 days before the ex-date to 60 after counts as this payout.
      const from = addDays(p.date, -10);
      const to = addDays(p.date, 60);
      if (logged.some((l) => l.instrumentId === h.id && l.date >= from && l.date <= to)) continue;
      out.push({ h, p, shares, key, payDate: estimatedPayDate(p.date) });
    }
  }
  return out;
}

/**
 * Payouts you should have received by now but haven't logged: you were
 * entitled, and its estimated pay date plus MISSING_GRACE_DAYS has passed.
 * Dismissed ones ("Not mine") are left out.
 */
export function missingPayouts(
  holdings: DividendHolding[],
  logged: LoggedDividend[],
  heldOn: (id: string, date: string) => number,
  asOf: string,
  dismissed: string[] = [],
): MissingPayout[] {
  return entitledUnlogged(holdings, logged, heldOn, asOf, dismissed)
    .filter((x) => addDays(x.payDate, MISSING_GRACE_DAYS) <= asOf)
    .map(({ h, p, shares, key, payDate }) => ({
      key,
      id: h.id,
      ticker: h.ticker,
      date: p.date,
      payDate,
      perShare: p.amount,
      shares,
      amountSGD: p.amount * shares * h.fx,
    }))
    .sort((a, b) => (a.payDate < b.payDate ? -1 : 1));
}

/**
 * Payouts that have gone ex (you're entitled, the amount is set) but aren't
 * due yet: on their way, not missing. Counted as coming, marked declared.
 */
export function pendingPayouts(
  holdings: DividendHolding[],
  logged: LoggedDividend[],
  heldOn: (id: string, date: string) => number,
  asOf: string,
  afterTax: boolean,
  dismissed: string[] = [],
): ExpectedPayout[] {
  return entitledUnlogged(holdings, logged, heldOn, asOf, dismissed)
    .filter((x) => addDays(x.payDate, MISSING_GRACE_DAYS) > asOf)
    .map(({ h, p, shares, payDate }) => ({
      id: h.id,
      ticker: h.ticker,
      date: payDate,
      exDate: p.date,
      perShare: p.amount,
      amountSGD: p.amount * shares * h.fx * (afterTax ? 1 - withholdingRate(h.exchange) : 1),
      kind: "declared" as const,
      wentEx: true,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Everything coming in up to `until`: gone-ex payouts waiting to be paid,
 *  then announced and estimated ones. */
export function upcomingPayouts(
  holdings: DividendHolding[],
  logged: LoggedDividend[],
  heldOn: (id: string, date: string) => number,
  asOf: string,
  until: string,
  afterTax: boolean,
  dismissed: string[] = [],
): ExpectedPayout[] {
  const pending = pendingPayouts(holdings, logged, heldOn, asOf, afterTax, dismissed).filter((p) => p.date <= until);
  const ahead = holdings.flatMap((h) => expectedPayouts(h, asOf, until, afterTax));
  return [...pending, ...ahead].sort((a, b) => (a.date < b.date ? -1 : 1));
}

export interface PayoutMonth {
  /** YYYY-MM-01 */
  month: string;
  isCurrent: boolean;
  received: number;
  missing: number;
  expected: number;
  /** Tickers behind the figures, for the chart's text version. */
  receivedFrom: string[];
  missingFrom: string[];
  expectedFrom: string[];
  /** The payouts themselves, for the month's details. */
  receivedList: LoggedDividend[];
  missingList: MissingPayout[];
  expectedList: ExpectedPayout[];
}

/** Six months back, this month, and five ahead. */
export function payoutMonths(
  logged: LoggedDividend[],
  missing: MissingPayout[],
  expected: ExpectedPayout[],
  tickerOf: (id: string) => string,
  asOf: string,
): PayoutMonth[] {
  const months: PayoutMonth[] = [];
  for (let i = -6; i <= 5; i += 1) {
    const month = monthStart(asOf, i);
    const next = monthStart(asOf, i + 1);
    const inMonth = (d: string) => d >= month && d < next;
    const rec = logged.filter((l) => inMonth(l.date));
    const mis = missing.filter((m) => inMonth(m.payDate));
    const exp = expected.filter((e) => inMonth(e.date));
    months.push({
      month,
      isCurrent: i === 0,
      received: rec.reduce((s, l) => s + l.netSGD, 0),
      missing: mis.reduce((s, m) => s + m.amountSGD, 0),
      expected: exp.reduce((s, e) => s + e.amountSGD, 0),
      receivedFrom: [...new Set(rec.map((l) => tickerOf(l.instrumentId)))],
      missingFrom: [...new Set(mis.map((m) => m.ticker))],
      expectedFrom: [...new Set(exp.map((e) => e.ticker))],
      receivedList: [...rec].sort((a, b) => (a.date < b.date ? -1 : 1)),
      missingList: mis,
      expectedList: exp,
    });
  }
  return months;
}

/**
 * Dividends received each calendar year, oldest first, from what's logged.
 * This year also gets an expected total: received so far plus what's still
 * expected before the year ends.
 */
export function incomeByYear(
  logged: LoggedDividend[],
  expectedThisYear: number,
  asOf: string,
): Array<{ year: number; received: number; expected: number | null }> {
  const thisYear = +asOf.slice(0, 4);
  const by = new Map<number, number>();
  for (const l of logged) by.set(+l.date.slice(0, 4), (by.get(+l.date.slice(0, 4)) ?? 0) + l.netSGD);
  const first = Math.min(thisYear, ...by.keys());
  const years = [];
  for (let y = first; y <= thisYear; y += 1) {
    const received = by.get(y) ?? 0;
    years.push({ year: y, received, expected: y === thisYear ? received + expectedThisYear : null });
  }
  return years;
}

/* ----------------------------------- goal ----------------------------------- */

export interface DividendGoal {
  amount: number;
  period: "month" | "year";
  targetYear: number | null;
  afterTax: boolean;
  includeCoupons: boolean;
}

export const goalMonthly = (goal: Pick<DividendGoal, "amount" | "period">) =>
  goal.period === "month" ? goal.amount : goal.amount / 12;

/** Months to save toward a target year: whole years from now, × 12. */
export function monthsUntil(targetYear: number, asOf: string): number {
  return Math.max(0, (targetYear - +asOf.slice(0, 4)) * 12);
}

export interface GoalProgress {
  goalMonthly: number;
  currentMonthly: number;
  /** 0–1, capped. */
  progress: number;
  reached: boolean;
  /** More invested at the average yield to close the gap. Null without a yield. */
  capitalNeeded: number | null;
  /** Spread over the months to the target year. Null without one. */
  monthlyToInvest: number | null;
}

export function goalProgress(
  goal: DividendGoal,
  expectedAnnualIncome: number,
  avgYield: number | null,
  asOf: string,
): GoalProgress {
  const monthly = goalMonthly(goal);
  const current = expectedAnnualIncome / 12;
  const gapAnnual = Math.max(monthly * 12 - expectedAnnualIncome, 0);
  const capitalNeeded = gapAnnual === 0 ? 0 : avgYield && avgYield > 0 ? gapAnnual / avgYield : null;
  const months = goal.targetYear ? monthsUntil(goal.targetYear, asOf) : 0;
  return {
    goalMonthly: monthly,
    currentMonthly: current,
    progress: monthly > 0 ? Math.min(current / monthly, 1) : 0,
    reached: gapAnnual === 0,
    capitalNeeded,
    monthlyToInvest: capitalNeeded !== null && months > 0 ? capitalNeeded / months : null,
  };
}
