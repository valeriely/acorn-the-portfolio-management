/* ---------------------------------------------------------------------------
   Bonds: every figure the Bonds screen shows, worked out from what was typed in.
   ---------------------------------------------------------------------------
   Pure functions only, and no imports, so the unit tests run under plain
   `node --test` with nothing to build. Nothing here is stored: a bond is only
   its inputs, and everything else is derived on every render.

   Each function takes the valuation date (`asOf`, YYYY-MM-DD) instead of
   reading the clock, so results are reproducible. Nothing is rounded here;
   rounding is for display only.

   Money: a bond's own figures are in its own currency. Portfolio-level totals
   are converted to the base currency (SGD) with `fx` — base units per 1 unit
   of the bond's currency. With no `fx` given, amounts are added as they are,
   which is what the single-currency unit tests rely on.
--------------------------------------------------------------------------- */

/** Face value per bond when none is given: the usual lot for SGS and US
 *  Treasuries at brokers. Each bond carries its own `denomination`. */
export const DEFAULT_DENOMINATION = 1000;
/** Average year length, leap years included. */
export const DAYS_PER_YEAR = 365.25;
const MS_PER_DAY = 86_400_000;

export type CouponFrequency = 1 | 2;

export interface Bond {
  id: string;
  /** Short unique label, e.g. "CAPL-31". */
  code: string;
  issuer: string;
  /** The bond's own currency. Every per-bond figure is in it. */
  currency: string;
  /** Number of bonds held (whole bonds). */
  quantity: number;
  /** Annual coupon as a decimal: 0.039 is 3.9%. */
  couponRate: number;
  /** Price paid per bond, in the bond's currency. */
  pricePaid: number;
  /** YYYY-MM-DD. */
  maturityDate: string;
  /** Payments a year: 2 is semi-annual, 1 is annual. */
  couponFrequency: CouponFrequency;
  /** Face value per bond, in the bond's currency (F in the YTM formula). */
  denomination: number;
  /** YYYY-MM-DD. When the bond was bought ("held since"). */
  purchaseDate: string;
  /** International Securities Identification Number, when known. */
  isin: string | null;
  /** Whether the issuer can repay early. Null when unknown. */
  callable: boolean | null;
  /** YYYY-MM-DD. The first date it can be called, when callable. */
  nextCallDate: string | null;
  /** Where the terms were looked up (e.g. "MAS"), or null if typed in. */
  lookupSource: string | null;
}

/**
 * Fills the fields added after bonds were first stored, so older data and
 * older backups read as complete bonds: denomination 1,000, bought `today`,
 * the rest unknown.
 */
export function withBondDefaults<T extends Partial<Bond>>(raw: T, today: string): T & Bond {
  return {
    ...raw,
    denomination: raw.denomination ?? DEFAULT_DENOMINATION,
    purchaseDate: raw.purchaseDate ?? today,
    isin: raw.isin ?? null,
    callable: raw.callable ?? null,
    nextCallDate: raw.nextCallDate ?? null,
    lookupSource: raw.lookupSource ?? null,
  } as T & Bond;
}

/**
 * The nickname used when none is typed: the issuer's first four letters and
 * the last two digits of the maturity year ("CapitaLand", 2031 → "CAPI-31").
 * A number is added when that one is taken.
 */
export function defaultNickname(issuer: string, maturityDate: string, taken: string[]): string {
  const letters = issuer.replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase() || "BOND";
  const base = `${letters}-${maturityDate.slice(2, 4)}`;
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1) if (!used.has(`${base}-${n}`.toLowerCase())) return `${base}-${n}`;
}

/** Base-currency units per 1 unit of a currency (e.g. { USD: 1.34 }). */
export type FxRates = Record<string, number>;

/* --------------------------------- dates --------------------------------- */

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

/** Whole days since 1970-01-01 for a calendar date, free of time zones. */
function dayNumber(iso: string): number {
  const [y, m, d] = parts(iso);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return dayNumber(toIso) - dayNumber(fromIso);
}

const pad = (n: number) => String(n).padStart(2, "0");

function isoFrom(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Today's calendar date where the code runs, as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return isoFrom(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Moves a date back by whole months, keeping the day of the month where it
 *  exists (31 Aug back 6 months is 28/29 Feb). */
function monthsBack(iso: string, months: number, day: number): string {
  const [y, m] = parts(iso);
  const index = y * 12 + (m - 1) - months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return isoFrom(year, month, Math.min(day, lastDay));
}

/* ------------------------------ one bond ------------------------------ */

export function faceTotal(bond: Bond): number {
  return bond.quantity * bond.denomination;
}

/** Coupon paid on one bond over a year. */
export function annualCouponPerBond(bond: Bond): number {
  return bond.denomination * bond.couponRate;
}

export function annualIncome(bond: Bond): number {
  return annualCouponPerBond(bond) * bond.quantity;
}

/** One coupon payment across the whole holding. */
export function couponPayment(bond: Bond): number {
  return annualIncome(bond) / bond.couponFrequency;
}

export function yearsToMaturity(bond: Bond, asOf: string): number {
  return daysBetween(asOf, bond.maturityDate) / DAYS_PER_YEAR;
}

export function daysToMaturity(bond: Bond, asOf: string): number {
  return daysBetween(asOf, bond.maturityDate);
}

export function isMatured(bond: Bond, asOf: string): boolean {
  return yearsToMaturity(bond, asOf) <= 0;
}

/**
 * Yield to maturity, the standard approximation:
 *   YTM ≈ (C + (F − P) ÷ n) ÷ ((F + P) ÷ 2)
 * C annual coupon per bond, F face value per bond (the denomination), P price
 * paid, n years left.
 * Null once the bond has matured (or for a price that makes it meaningless).
 */
export function ytm(bond: Bond, asOf: string): number | null {
  return ytmFrom(annualCouponPerBond(bond), bond.pricePaid, yearsToMaturity(bond, asOf), bond.denomination);
}

/** The same formula from raw numbers — used by the form's live preview. */
export function ytmFrom(coupon: number, price: number, years: number, face: number): number | null {
  const averageValue = (face + price) / 2;
  if (!(years > 0) || !(face > 0) || !(price > 0) || !Number.isFinite(coupon)) return null;
  return (coupon + (face - price) / years) / averageValue;
}

/** What you get back at maturity over what you paid. Negative when bought above par. */
export function gainAtMaturity(bond: Bond): number {
  return (bond.denomination - bond.pricePaid) * bond.quantity;
}

/** What was paid for the holding, in the bond's currency. Stays fixed when a
 *  price feed arrives; market value is the figure that moves. */
export function costPaid(bond: Bond): number {
  return bond.pricePaid * bond.quantity;
}

/**
 * Current market value, in the bond's currency.
 * TODO: there is no live bond price feed yet, so this is the price paid. When
 * one arrives, take a price here and every total that uses it follows.
 */
export function marketValue(bond: Bond): number {
  return bond.pricePaid * bond.quantity;
}

/* ------------------------------ payments ------------------------------ */

export interface Payment {
  date: string;
  bondId: string;
  code: string;
  currency: string;
  /** Coupon across the whole holding. */
  coupon: number;
  /** Face value returned — only on the maturity date. */
  principal: number;
}

/**
 * Payments still to come, oldest first. Coupons fall on the maturity day and
 * month and every 12 ÷ frequency months back from it; the last one is paid on
 * the maturity date together with the face value. A payment on the valuation
 * date itself counts as already received.
 */
export function paymentSchedule(bond: Bond, asOf: string): Payment[] {
  if (isMatured(bond, asOf)) return [];
  const step = 12 / bond.couponFrequency;
  const day = parts(bond.maturityDate)[2];
  const coupon = couponPayment(bond);
  const payments: Payment[] = [];
  for (let k = 0; ; k += 1) {
    const date = k === 0 ? bond.maturityDate : monthsBack(bond.maturityDate, k * step, day);
    if (daysBetween(asOf, date) <= 0) break;
    payments.push({
      date,
      bondId: bond.id,
      code: bond.code,
      currency: bond.currency,
      coupon,
      principal: k === 0 ? faceTotal(bond) : 0,
    });
  }
  return payments.reverse();
}

/* ------------------------------ portfolio ------------------------------ */

export function toBase(amount: number, currency: string, fx?: FxRates): number {
  if (!fx) return amount;
  const rate = fx[currency];
  return Number.isFinite(rate) && rate > 0 ? amount * rate : amount;
}

export function activeBonds(bonds: Bond[], asOf: string): Bond[] {
  return bonds.filter((b) => !isMatured(b, asOf));
}

export function maturedBonds(bonds: Bond[], asOf: string): Bond[] {
  return bonds.filter((b) => isMatured(b, asOf));
}

export interface NextMaturity {
  date: string;
  days: number;
  bonds: Bond[];
  /** Face value back on that date, in the base currency. */
  principal: number;
  /** The coupon paid alongside it, in the base currency. */
  finalCoupon: number;
  /** The shared currency when every bond maturing that day uses one; else null. */
  currency: string | null;
  /** In that shared currency (equal to the base figures when no fx is given). */
  principalLocal: number;
  finalCouponLocal: number;
}

export function nextMaturity(bonds: Bond[], asOf: string, fx?: FxRates): NextMaturity | null {
  const active = activeBonds(bonds, asOf);
  if (active.length === 0) return null;
  const date = active.reduce((min, b) => (b.maturityDate < min ? b.maturityDate : min), active[0].maturityDate);
  const due = active.filter((b) => b.maturityDate === date);
  const currencies = new Set(due.map((b) => b.currency));
  return {
    date,
    days: daysBetween(asOf, date),
    bonds: due,
    principal: due.reduce((s, b) => s + toBase(faceTotal(b), b.currency, fx), 0),
    finalCoupon: due.reduce((s, b) => s + toBase(couponPayment(b), b.currency, fx), 0),
    currency: currencies.size === 1 ? due[0].currency : null,
    principalLocal: due.reduce((s, b) => s + faceTotal(b), 0),
    finalCouponLocal: due.reduce((s, b) => s + couponPayment(b), 0),
  };
}

export interface BondTotals {
  /** Bonds still paying (matured ones are left out of every total). */
  count: number;
  /** Number of individual bonds, i.e. the sum of quantities. */
  units: number;
  face: number;
  annualIncome: number;
  /** Income ÷ face. Null with nothing held. */
  averageCoupon: number | null;
  /** YTM weighted by market value. Null with nothing held. */
  weightedYtm: number | null;
  marketValue: number;
  /** What was paid, in the base currency. */
  cost: number;
  next: NextMaturity | null;
}

export function portfolioTotals(bonds: Bond[], asOf: string, fx?: FxRates): BondTotals {
  const active = activeBonds(bonds, asOf);
  let face = 0;
  let income = 0;
  let value = 0;
  let cost = 0;
  let weighted = 0;
  let weight = 0;
  for (const b of active) {
    face += toBase(faceTotal(b), b.currency, fx);
    income += toBase(annualIncome(b), b.currency, fx);
    const mv = toBase(marketValue(b), b.currency, fx);
    value += mv;
    cost += toBase(costPaid(b), b.currency, fx);
    const y = ytm(b, asOf);
    if (y !== null && mv > 0) {
      weighted += y * mv;
      weight += mv;
    }
  }
  return {
    count: active.length,
    units: active.reduce((s, b) => s + b.quantity, 0),
    face,
    annualIncome: income,
    averageCoupon: face > 0 ? income / face : null,
    weightedYtm: weight > 0 ? weighted / weight : null,
    marketValue: value,
    cost,
    next: nextMaturity(bonds, asOf, fx),
  };
}

/* -------------------------------- ladder -------------------------------- */

export interface LadderBond {
  bond: Bond;
  quantity: number;
  /** Face value returned, in the bond's own currency. */
  principalLocal: number;
}

export interface LadderYear {
  year: number;
  /** Face value returned that year, in the base currency. */
  principal: number;
  /** Coupons received in that calendar year, in the base currency. */
  coupons: number;
  bonds: LadderBond[];
}

/** One entry per calendar year, this year through the last maturity — gap
 *  years included, with zero principal. */
export function ladder(bonds: Bond[], asOf: string, fx?: FxRates): LadderYear[] {
  const active = activeBonds(bonds, asOf);
  if (active.length === 0) return [];
  const first = parts(asOf)[0];
  const last = Math.max(...active.map((b) => parts(b.maturityDate)[0]));
  const years: LadderYear[] = [];
  for (let year = first; year <= last; year += 1) years.push({ year, principal: 0, coupons: 0, bonds: [] });

  for (const b of active) {
    for (const p of paymentSchedule(b, asOf)) {
      const entry = years[parts(p.date)[0] - first];
      if (!entry) continue;
      entry.coupons += toBase(p.coupon, b.currency, fx);
      if (p.principal > 0) {
        entry.principal += toBase(p.principal, b.currency, fx);
        entry.bonds.push({ bond: b, quantity: b.quantity, principalLocal: p.principal });
      }
    }
  }
  for (const y of years) y.bonds.sort((a, b) => (a.bond.maturityDate < b.bond.maturityDate ? -1 : 1));
  return years;
}

/* ---------------------------- next 12 months ---------------------------- */

export interface CouponMonth {
  /** First of the month, YYYY-MM-01. */
  month: string;
  /** Coupons in the base currency. */
  total: number;
  payments: Payment[];
}

/** Coupon income for the valuation month and the eleven after it. Principal
 *  is not included; this is income only. */
export function next12Months(bonds: Bond[], asOf: string, fx?: FxRates): CouponMonth[] {
  const [y, m] = parts(asOf);
  const months: CouponMonth[] = [];
  for (let i = 0; i < 12; i += 1) {
    const index = y * 12 + (m - 1) + i;
    months.push({ month: isoFrom(Math.floor(index / 12), (index % 12) + 1, 1), total: 0, payments: [] });
  }
  for (const b of activeBonds(bonds, asOf)) {
    for (const p of paymentSchedule(b, asOf)) {
      const [py, pm] = parts(p.date);
      const offset = py * 12 + (pm - 1) - (y * 12 + (m - 1));
      if (offset < 0 || offset >= 12) continue;
      months[offset].total += toBase(p.coupon, b.currency, fx);
      months[offset].payments.push(p);
    }
  }
  for (const month of months) month.payments.sort((a, b) => (a.date < b.date ? -1 : 1));
  return months;
}

/* ------------------------------- planning ------------------------------- */

export interface LadderPlan {
  /** Years to maturity, averaged across bonds weighted by face value. Null with nothing held. */
  averageYears: number | null;
  /** The year with the most face value coming back, and its share of the total. */
  largest: { year: number; principal: number; share: number } | null;
  /** Years with nothing maturing between now and the last maturity. The
   *  current year is left out: it is already under way, so it is not a gap
   *  that can still be filled. */
  gapYears: number[];
}

export function ladderPlan(bonds: Bond[], asOf: string, fx?: FxRates): LadderPlan {
  const active = activeBonds(bonds, asOf);
  let face = 0;
  let weightedYears = 0;
  for (const b of active) {
    const f = toBase(faceTotal(b), b.currency, fx);
    face += f;
    weightedYears += f * yearsToMaturity(b, asOf);
  }
  const years = ladder(bonds, asOf, fx);
  const thisYear = parts(asOf)[0];
  const top = years.reduce<LadderYear | null>((best, y) => (y.principal > (best?.principal ?? 0) ? y : best), null);
  return {
    averageYears: face > 0 ? weightedYears / face : null,
    largest: top && face > 0 ? { year: top.year, principal: top.principal, share: top.principal / face } : null,
    gapYears: years.filter((y) => y.principal === 0 && y.year !== thisYear).map((y) => y.year),
  };
}

export interface CouponPattern {
  /** Months (YYYY-MM-01) with no coupon at all. */
  emptyMonths: string[];
  /** The month(s) paying the most, and how much each pays. */
  peakMonths: string[];
  peak: number;
}

export function couponPattern(months: CouponMonth[]): CouponPattern {
  const peak = Math.max(0, ...months.map((m) => m.total));
  return {
    emptyMonths: months.filter((m) => m.total === 0).map((m) => m.month),
    // Compared with a tolerance: totals converted from other currencies can
    // differ in the last decimal place while being the same amount.
    peakMonths: peak > 0 ? months.filter((m) => Math.abs(m.total - peak) < 0.005).map((m) => m.month) : [],
    peak,
  };
}
