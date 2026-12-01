import { FUNDS, REGIONS, SECTORS } from "./reference";
import { DEFAULT_DENOMINATION, defaultNickname, todayIso, withBondDefaults } from "./bonds";
import { isinProblem, normalizeIsin } from "./bond-lookup/isin";
import { normalizeExchange } from "./listing-country";
import type { Bond, Currency, DividendGoal, Instrument, Profile, RsuGrant, Store, Transaction, TxType, VestEvent } from "./types";

export class ValidationError extends Error {}

const TX_TYPES: TxType[] = ["BUY", "SELL", "DIVIDEND", "RSU_VEST", "TAX_WITHHOLDING", "SPLIT", "FEE"];
const CURRENCIES: Currency[] = ["SGD", "USD", "HKD", "EUR", "GBP", "JPY", "AUD"];

function fail(message: string): never {
  throw new ValidationError(message);
}

function str(value: unknown, field: string, { max = 160, required = true } = {}): string {
  if (value === undefined || value === null || value === "") {
    if (required) fail(`${field} is required`);
    return "";
  }
  if (typeof value !== "string") fail(`${field} must be text`);
  const trimmed = (value as string).trim();
  if (required && !trimmed) fail(`${field} is required`);
  if (trimmed.length > max) fail(`${field} must be ${max} characters or fewer`);
  return trimmed;
}

function num(value: unknown, field: string, { min = -Infinity, required = true, fallback = 0 } = {}): number {
  if (value === undefined || value === null || value === "") {
    if (required) fail(`${field} is required`);
    return fallback;
  }
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(parsed)) fail(`${field} must be a number`);
  if (parsed < min) fail(`${field} must be at least ${min}`);
  return parsed;
}

function date(value: unknown, field: string): string {
  const raw = str(value, field, { max: 32 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) fail(`${field} must be a date in YYYY-MM-DD form`);
  if (Number.isNaN(new Date(`${raw}T00:00:00Z`).getTime())) fail(`${field} is not a real date`);
  // Catches typos like "0002-06-10" (year 2).
  const year = Number(raw.slice(0, 4));
  if (year < 1970 || year > 2100) fail(`${field} has an unlikely year (${year}). Check the date`);
  return raw;
}

function currency(value: unknown, field: string): Currency {
  const raw = str(value, field, { max: 8 }).toUpperCase();
  if (!CURRENCIES.includes(raw as Currency)) fail(`${field} must be one of ${CURRENCIES.join(", ")}`);
  return raw as Currency;
}

/* ------------------------------- transactions ------------------------------ */

export function parseTransaction(input: unknown, store: Store, existing?: Transaction): Transaction {
  const body = (input ?? {}) as Record<string, unknown>;
  const merged = { ...(existing ?? {}), ...body } as Record<string, unknown>;

  const type = str(merged.type, "Transaction type", { max: 24 }).toUpperCase() as TxType;
  if (!TX_TYPES.includes(type)) fail("Unknown transaction type");

  const instrumentId = str(merged.instrumentId, "Instrument");
  const instrument = store.instruments.find((i) => i.id === instrumentId);
  if (!instrument) fail("That instrument does not exist");

  const quantity = type === "SPLIT" ? 0 : num(merged.quantity, "Quantity", { min: 0 });
  if (type !== "SPLIT" && type !== "FEE" && quantity <= 0) fail("Quantity must be greater than zero");

  const price = type === "SPLIT" ? 0 : num(merged.price, "Price", { min: 0 });

  const splitRatio = type === "SPLIT" ? num(merged.splitRatio, "Split ratio", { min: 0.0001 }) : undefined;

  const grantId = str(merged.grantId, "Grant", { required: false }) || undefined;
  if (grantId && !store.grants.some((g) => g.id === grantId)) fail("That grant does not exist");
  if ((type === "RSU_VEST" || type === "TAX_WITHHOLDING") && !grantId) {
    fail("Vesting and withholding transactions must be linked to a grant");
  }

  const txCurrency = merged.currency ? currency(merged.currency, "Currency") : instrument.currency;
  const fxRate = txCurrency === "SGD" ? 1 : num(merged.fxRate, "Exchange rate", { min: 0.000001 });

  return {
    id: existing?.id ?? "",
    type,
    date: date(merged.date, "Date"),
    instrumentId,
    quantity,
    price,
    currency: txCurrency,
    fxRate,
    fee: num(merged.fee, "Fee", { min: 0, required: false, fallback: 0 }),
    ...(merged.tax !== undefined && merged.tax !== null && merged.tax !== ""
      ? { tax: num(merged.tax, "Tax withheld", { min: 0 }) }
      : {}),
    ...(splitRatio ? { splitRatio } : {}),
    ...(grantId ? { grantId } : {}),
    ...(merged.note ? { note: str(merged.note, "Note", { max: 400, required: false }) } : {}),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
}

/* ------------------------------- instruments ------------------------------- */

export function parseInstrument(input: unknown, store: Store, existing?: Instrument): Instrument {
  const merged = { ...(existing ?? {}), ...((input ?? {}) as Record<string, unknown>) } as Record<string, unknown>;
  const kind = (str(merged.kind ?? "stock", "Asset type", { max: 12 }) as Instrument["kind"]);
  if (kind !== "stock" && kind !== "etf") fail("Asset type must be stock or etf");

  const ticker = str(merged.ticker, "Ticker", { max: 24 }).toUpperCase();
  const id = existing?.id ?? ticker;
  if (!existing && store.instruments.some((i) => i.id === id)) fail(`${ticker} is already tracked`);

  return {
    id,
    ticker,
    quoteSymbol: str(merged.quoteSymbol ?? ticker, "Quote symbol", { max: 32 }),
    name: str(merged.name, "Company name", { max: 120 }),
    exchange: normalizeExchange(str(merged.exchange, "Exchange", { max: 40 })),
    currency: currency(merged.currency, "Trading currency"),
    kind,
    ...classification(merged),
  };
}

/** Optional analysis tags. Unknown values are dropped rather than rejected. */
function classification(merged: Record<string, unknown>): Pick<Instrument, "sector" | "region" | "fund" | "classifiedBy"> {
  const out: Pick<Instrument, "sector" | "region" | "fund" | "classifiedBy"> = {};
  // Listed values, or the user's own (trimmed, up to 40 characters).
  const own = (v: unknown) => {
    if (typeof v !== "string") return "";
    const t = v.trim().replace(/\s+/g, " ").slice(0, 40);
    // All-lowercase entries get capitalised ("middle east" → "Middle East").
    return t === t.toLowerCase() ? t.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : t;
  };
  const sector = own(merged.sector);
  const region = own(merged.region);
  if (sector) out.sector = (SECTORS as readonly string[]).find((x) => x.toLowerCase() === sector.toLowerCase()) ?? sector;
  if (region) out.region = (REGIONS as readonly string[]).find((x) => x.toLowerCase() === region.toLowerCase()) ?? region;
  if (typeof merged.fund === "string" && (merged.fund in FUNDS || /^custom:.{1,40}$/.test(merged.fund))) out.fund = merged.fund;
  // Keep a source only for a tag that's actually set.
  const by = (merged.classifiedBy ?? {}) as Record<string, unknown>;
  const sources: NonNullable<Instrument["classifiedBy"]> = {};
  for (const field of ["sector", "region", "fund"] as const) {
    // "user" is kept even for a cleared value, so auto-fill respects it.
    if (by[field] === "user" || (out[field] && by[field] === "auto")) sources[field] = by[field] as "auto" | "user";
  }
  if (Object.keys(sources).length) out.classifiedBy = sources;
  return out;
}

/* ---------------------------------- grants --------------------------------- */

export function parseGrant(input: unknown, store: Store, existing?: RsuGrant): RsuGrant {
  const merged = { ...(existing ?? {}), ...((input ?? {}) as Record<string, unknown>) } as Record<string, unknown>;

  const instrumentId = str(merged.instrumentId, "Instrument");
  const instrument = store.instruments.find((i) => i.id === instrumentId);
  if (!instrument) fail("That instrument does not exist");

  const rawSchedule = Array.isArray(merged.vestingSchedule) ? merged.vestingSchedule : [];
  const vestingSchedule: VestEvent[] = rawSchedule.map((entry, index) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    return {
      date: date(e.date, `Vesting date ${index + 1}`),
      shares: num(e.shares, `Vesting tranche ${index + 1}`, { min: 0.0001 }),
    };
  });
  if (vestingSchedule.length === 0) fail("A grant needs at least one vesting tranche");

  const sharesGranted = num(merged.sharesGranted, "Shares granted", { min: 0.0001 });
  const scheduled = vestingSchedule.reduce((s, e) => s + e.shares, 0);
  if (Math.abs(scheduled - sharesGranted) > 0.5) {
    fail(`The vesting schedule adds up to ${scheduled} shares but the grant is ${sharesGranted}`);
  }

  return {
    id: existing?.id ?? "",
    label: str(merged.label, "Grant identifier", { max: 60 }),
    instrumentId,
    grantDate: date(merged.grantDate, "Grant date"),
    sharesGranted,
    currency: merged.currency ? currency(merged.currency, "Currency") : instrument.currency,
    grantPrice: num(merged.grantPrice, "Fair market value at grant", { min: 0, required: false, fallback: 0 }),
    vestingSchedule: vestingSchedule.sort((a, b) => (a.date < b.date ? -1 : 1)),
    ...(merged.platform ? { platform: str(merged.platform, "Platform", { max: 80, required: false }) } : {}),
    ...(merged.note ? { note: str(merged.note, "Note", { max: 400, required: false }) } : {}),
  };
}

/* ---------------------------------- bonds ---------------------------------- */

/**
 * Checks a bond as typed into the form. `allowPast` is for restoring a backup,
 * where a bond may have matured since it was saved (and may predate the newer
 * fields, which then take their defaults); an edit that keeps the existing
 * maturity date is allowed for the same reason.
 */
export function parseBond(
  input: unknown,
  store: Store,
  existing?: Bond,
  { allowPast = false }: { allowPast?: boolean } = {},
): Bond {
  const today = todayIso();
  const raw = { ...(existing ?? {}), ...((input ?? {}) as Record<string, unknown>) } as Record<string, unknown>;
  const merged = (allowPast ? withBondDefaults(raw as Partial<Bond>, today) : raw) as Record<string, unknown>;
  const others = (store.bonds ?? []).filter((b) => b.id !== existing?.id);

  const issuer = str(merged.issuer, "Issuer", { max: 80 });

  const isinRaw = typeof merged.isin === "string" ? normalizeIsin(merged.isin) : "";
  const isinError = isinRaw ? isinProblem(isinRaw) : null;
  if (isinError) fail(isinError);
  if (isinRaw && others.some((b) => b.isin === isinRaw)) fail(`You already have a bond with the ISIN ${isinRaw}`);

  const quantity = num(merged.quantity, "Number of bonds", { min: 1 });
  if (!Number.isInteger(quantity)) fail("Number of bonds must be a whole number");

  const couponRate = num(merged.couponRate, "Coupon rate", { min: 0 });
  if (couponRate > 0.2) fail("Coupon rate must be between 0% and 20%");

  const pricePaid = num(merged.pricePaid, "Price paid");
  if (!(pricePaid > 0)) fail("Price paid must be more than 0");

  const denomination = num(merged.denomination ?? DEFAULT_DENOMINATION, "Denomination");
  if (!(denomination > 0)) fail("Denomination must be more than 0");

  const purchaseDate = date(merged.purchaseDate, "Purchase date");
  if (!allowPast && purchaseDate > today) fail("Purchase date can't be in the future");

  const maturityDate = date(merged.maturityDate, "Maturity date");
  if (maturityDate <= purchaseDate) fail("Maturity date must be after the purchase date");
  const unchanged = existing && existing.maturityDate === maturityDate;
  if (!allowPast && !unchanged && maturityDate <= today) fail("Maturity date must be in the future");

  const frequency = Number(merged.couponFrequency ?? 2);
  if (frequency !== 1 && frequency !== 2) fail("Coupons are paid once or twice a year");

  const callable = typeof merged.callable === "boolean" ? merged.callable : null;
  const nextCallDate = callable && merged.nextCallDate ? date(merged.nextCallDate, "Next call date") : null;

  // Nickname: optional. Left empty, it is made from the issuer and maturity year.
  const typed = str(merged.code, "Nickname", { max: 24, required: false });
  const code = typed || defaultNickname(issuer, maturityDate, others.map((b) => b.code));
  if (others.some((b) => b.code.toLowerCase() === code.toLowerCase())) {
    fail(`You already have a bond called ${code}`);
  }

  return {
    id: existing?.id ?? "",
    code,
    issuer,
    currency: currency(merged.currency ?? "SGD", "Currency"),
    quantity,
    couponRate,
    pricePaid,
    maturityDate,
    couponFrequency: frequency,
    denomination,
    purchaseDate,
    isin: isinRaw || null,
    callable,
    nextCallDate,
    lookupSource: typeof merged.lookupSource === "string" && merged.lookupSource ? merged.lookupSource.slice(0, 40) : null,
  };
}

/* ------------------------------- dividend goal ------------------------------- */

export function parseDividendGoal(input: unknown): DividendGoal {
  const body = (input ?? {}) as Record<string, unknown>;
  const amount = num(body.amount, "Goal amount");
  if (!(amount > 0)) fail("Enter an amount more than 0");
  if (amount > 1_000_000) fail("Keep it to 1,000,000 or less");
  const period = body.period === "year" ? "year" : body.period === "month" ? "month" : fail("Pick a month or a year");
  let targetYear: number | null = null;
  if (body.targetYear !== null && body.targetYear !== undefined && body.targetYear !== "") {
    targetYear = num(body.targetYear, "Target year");
    const thisYear = new Date().getFullYear();
    if (!Number.isInteger(targetYear) || targetYear <= thisYear || targetYear > thisYear + 60) fail("Pick a year in the future");
  }
  return {
    amount,
    period,
    targetYear,
    afterTax: body.afterTax !== false,
    includeCoupons: body.includeCoupons === true,
  };
}

/* --------------------------------- profile --------------------------------- */

export function parseProfile(input: unknown): Profile {
  const body = (input ?? {}) as Record<string, unknown>;
  const name = str(body.name, "Name", { max: 40 }).replace(/\s+/g, " ");
  return { name };
}
