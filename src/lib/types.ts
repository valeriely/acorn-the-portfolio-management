import type { Bond } from "./bonds";
import type { DividendGoal } from "./dividend-income";

export type { Bond, DividendGoal };
/* ---------------------------------------------------------------------------
   Domain model
   ---------------------------------------------------------------------------
   Transactions are the single source of truth. Everything a page displays —
   quantities, average cost, market value, P/L, RSU vesting state — is derived
   by replaying transactions through the engine in `engine.ts`.

   Unvested RSUs deliberately have NO transaction. They live only on the grant's
   vesting schedule, which is what keeps them out of portfolio value and makes
   double-counting structurally impossible.
--------------------------------------------------------------------------- */

export type Currency = "SGD" | "USD" | "HKD" | "EUR" | "GBP" | "JPY" | "AUD";

export type TxType =
  | "BUY"
  | "SELL"
  | "DIVIDEND"
  | "RSU_VEST"
  | "TAX_WITHHOLDING"
  | "SPLIT"
  | "FEE";

export type AssetKind = "stock" | "etf";

export interface Instrument {
  id: string;
  ticker: string;
  /** Symbol used to pull quotes, e.g. `D05.SI`, `0700.HK`. */
  quoteSymbol: string;
  name: string;
  exchange: string;
  currency: Currency;
  kind: AssetKind;
  /** Stocks: GICS sector (see lib/reference). Filled from Yahoo, editable. */
  sector?: string;
  /** Stocks: region of the business. Defaults to where it's listed. */
  region?: string;
  /** ETFs: which fund profile to look through (a key of FUNDS). */
  fund?: string;
  /** Where each tag came from: filled automatically, or set by the user. */
  classifiedBy?: Partial<Record<"sector" | "region" | "fund", "auto" | "user">>;
}

export interface Transaction {
  id: string;
  type: TxType;
  /** ISO date, `YYYY-MM-DD`. */
  date: string;
  instrumentId: string;
  /** Shares. For DIVIDEND, the share count the dividend was paid on. */
  quantity: number;
  /** Per-share price in `currency`. FMV per share for RSU_VEST / TAX_WITHHOLDING. */
  price: number;
  currency: Currency;
  /** Units of SGD per 1 unit of `currency`, as at the transaction date. */
  fxRate: number;
  /** Commission and platform fees, in `currency`. */
  fee: number;
  /** Cash tax withheld, in `currency` (RSU vests that withhold cash, not shares). */
  tax?: number;
  /** SPLIT only: new shares per old share. 4 means a 4-for-1 split. */
  splitRatio?: number;
  /** Links RSU_VEST / TAX_WITHHOLDING back to an `RsuGrant.id`. */
  grantId?: string;
  note?: string;
  createdAt: string;
}

export interface VestEvent {
  date: string;
  shares: number;
}

export interface RsuGrant {
  id: string;
  /** Human-facing grant identifier from the equity platform, e.g. `RSU-2024-0417`. */
  label: string;
  instrumentId: string;
  /** Free-text: the brokerage or equity platform administering the grant, e.g. "E*TRADE". */
  platform?: string;
  grantDate: string;
  sharesGranted: number;
  currency: Currency;
  /** Fair market value per share on the grant date. */
  grantPrice: number;
  vestingSchedule: VestEvent[];
  note?: string;
}

export interface PriceOverride {
  /** instrumentId */
  id: string;
  price: number;
  updatedAt: string;
}

export interface CustomFund {
  label: string;
  /** Where it mainly invests. */
  region?: string;
  /** What it mainly invests in; empty for a mix. */
  sector?: string;
}

export interface Profile {
  /** The name used in greetings. */
  name: string;
}

export interface Store {
  baseCurrency: "SGD";
  instruments: Instrument[];
  transactions: Transaction[];
  grants: RsuGrant[];
  /** Manual price entries, used when a live quote is unavailable. */
  priceOverrides: PriceOverride[];
  /** Who uses this copy of Acorn. Asked for on first visit. */
  profile?: Profile;
  /** Fund types the user defined themselves, keyed "custom:<name>". */
  customFunds?: Record<string, CustomFund>;
  /** Bonds held. Inputs only; every figure is derived in lib/bonds.ts. */
  bonds?: Bond[];
  /** What dividend income the user is working toward. */
  dividendGoal?: DividendGoal;
  /** Public payouts the user said weren't theirs ("Not mine"): `${instrumentId}|${date}`. */
  dismissedPayouts?: string[];
}

/* ------------------------------- market data ------------------------------ */

export interface Quote {
  symbol: string;
  price: number;
  previousClose: number;
  changePct: number;
  currency: string;
  stale: boolean;
}

export interface MarketData {
  /** Keyed by instrumentId. */
  quotes: Record<string, Quote>;
  /** SGD per 1 unit of currency. */
  fx: Record<string, number>;
  asOf: string;
  /** True when every quote came from the fallback path. */
  offline: boolean;
}

/* --------------------------------- derived -------------------------------- */

export interface Holding {
  instrument: Instrument;
  quantity: number;
  /** Weighted-average purchase price, in the instrument's trading currency. */
  avgPriceLocal: number;
  costLocal: number;
  costSGD: number;
  price: number;
  previousClose: number;
  dayChangePct: number;
  marketValueLocal: number;
  marketValueSGD: number;
  unrealizedSGD: number;
  unrealizedLocal: number;
  unrealizedPct: number;
  realizedSGD: number;
  dividendsSGD: number;
  feesSGD: number;
  /** Share of total holdings market value, 0–1. */
  weight: number;
  /** Shares currently held that came from RSU vests. */
  rsuQuantity: number;
  fxRate: number;
  priceIsStale: boolean;
}

export interface GrantSummary {
  grant: RsuGrant;
  instrument: Instrument;
  sharesGranted: number;
  sharesVested: number;
  sharesUnvested: number;
  /** Net shares retained after tax withholding. */
  netSharesReceived: number;
  sharesWithheld: number;
  vestedValueSGD: number;
  unvestedValueSGD: number;
  nextVest?: VestEvent;
  schedule: Array<VestEvent & { vested: boolean; txId?: string }>;
}

export interface EquitySummary {
  totalGranted: number;
  totalVested: number;
  totalUnvested: number;
  totalWithheld: number;
  totalNetReceived: number;
  /** Vested shares still held today — vested minus anything sold. */
  heldVestedShares: number;
  /** Market value of the vested shares still held. Already part of portfolio value. */
  vestedValueSGD: number;
  /** What every vest has delivered, net of withholding, valued at today's price. */
  deliveredValueSGD: number;
  unvestedValueSGD: number;
  taxWithheldSGD: number;
  nextVest?: { date: string; shares: number; grantLabel: string; ticker: string; estValueSGD: number };
  grants: GrantSummary[];
  upcoming: Array<{ date: string; shares: number; grantLabel: string; ticker: string; estValueSGD: number }>;
}

export interface Totals {
  marketValueSGD: number;
  costSGD: number;
  unrealizedSGD: number;
  unrealizedPct: number;
  dayChangeSGD: number;
  dayChangePct: number;
  realizedSGD: number;
  dividendsSGD: number;
  feesSGD: number;
  vestedEquityValueSGD: number;
  unvestedEquityValueSGD: number;
}

export interface SeriesPoint {
  date: string;
  value: number;
  cost: number;
}

/**
 * Lifetime money in and out, in SGD at each transaction's own FX rate. Answers
 * "how much have I put in, and how much has it grown?" without any jargon.
 */
export interface Growth {
  /** Paid for purchases, including fees and standalone fees. */
  cashInSGD: number;
  /** Vested RSU shares, valued on vesting day, minus shares withheld for tax. */
  fromEmployerSGD: number;
  /** cashIn + fromEmployer. */
  putInSGD: number;
  /** Market value of everything held today. */
  valueNowSGD: number;
  /** Proceeds from sales, after fees. */
  takenOutSGD: number;
  /** Dividends received, after fees and withholding tax. */
  dividendsSGD: number;
  /** valueNow + takenOut + dividends. */
  grownToSGD: number;
  /** grownTo − putIn. */
  growthSGD: number;
  /** growth ÷ putIn × 100. A simple total, not annualised. */
  growthPct: number;
  /** Date of the first purchase or vest, if any. */
  since: string | null;
}

export interface Snapshot {
  holdings: Holding[];
  totals: Totals;
  growth: Growth;
  equity: EquitySummary;
  asOf: string;
  offline: boolean;
}

/* ------------------------------- dividends ------------------------------- */

export interface DividendHoldingForecast {
  instrument: Instrument;
  quantity: number;
  /** Sum of per-share payouts over the trailing 12 months, in `instrument.currency`. */
  perShareTTM: number;
  /** How many separate payouts made up that trailing-12-month sum. */
  paymentsTTM: number;
  yieldPct: number;
  estAnnualIncomeLocal: number;
  estAnnualIncomeSGD: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
}

export interface DividendForecast {
  holdings: DividendHoldingForecast[];
  estAnnualIncomeSGD: number;
  estMonthlyIncomeSGD: number;
  /** Actually recorded via DIVIDEND transactions in the trailing 12 months — grounds the estimate in what really arrived. */
  receivedTTMSGD: number;
  asOf: string;
}
