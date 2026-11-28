const CURRENCY_DECIMALS: Record<string, number> = { JPY: 0 };

/** The short prefix people actually read — "S$" rather than the ISO code,
 *  for the currencies this app trades in. Used anywhere a number stands alone
 *  and could otherwise be mistaken for a different currency sitting nearby. */
const CURRENCY_SYMBOLS: Record<string, string> = {
  SGD: "S$",
  USD: "$",
  HKD: "HK$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  AUD: "A$",
};

export function currencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency] ?? `${currency} `;
}

export function money(value: number, currency = "SGD", opts: { decimals?: number; sign?: boolean } = {}) {
  const decimals = opts.decimals ?? CURRENCY_DECIMALS[currency] ?? 2;
  const formatted = new Intl.NumberFormat("en-SG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));
  const sign = value < 0 ? "−" : opts.sign ? "+" : "";
  return `${sign}${formatted}`;
}

/** Large values lose their decimals — nobody reads cents on a six-figure total. */
export function moneyCoarse(value: number, opts: { sign?: boolean } = {}) {
  const abs = Math.abs(value);
  const decimals = abs >= 10_000 ? 0 : 2;
  return money(value, "SGD", { decimals, sign: opts.sign });
}

export function compact(value: number) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export function percent(value: number, opts: { sign?: boolean; decimals?: number } = {}) {
  const decimals = opts.decimals ?? 2;
  const sign = value < 0 ? "−" : opts.sign ? "+" : "";
  return `${sign}${Math.abs(value).toFixed(decimals)}%`;
}

export function shares(value: number) {
  const decimals = Number.isInteger(value) ? 0 : value < 10 ? 4 : 2;
  return new Intl.NumberFormat("en-SG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Quote-sized prices keep more precision when the instrument is cheap. */
export function price(value: number, currency = "USD") {
  const decimals = value !== 0 && Math.abs(value) < 1 ? 4 : CURRENCY_DECIMALS[currency] ?? 2;
  return new Intl.NumberFormat("en-SG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** en-GB abbreviates September to four letters, which breaks a date column's
 *  rhythm; every month gets three. */
const trimMonth = (value: string) => value.replace("Sept", "Sep");

export function shortDate(iso: string) {
  if (!iso) return "—";
  return trimMonth(
    new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
  );
}

export function compactDate(iso: string) {
  if (!iso) return "—";
  return trimMonth(
    new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
  );
}

/** `Nov '25` — an apostrophe so an axis tick never reads as a day of the month. */
export function monthYear(iso: string) {
  if (!iso) return "—";
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const month = trimMonth(date.toLocaleDateString("en-GB", { month: "short" }));
  return `${month} \u2019${String(date.getUTCFullYear()).slice(2)}`;
}

export function relativeDays(iso: string, from = new Date()) {
  const target = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getTime();
  const days = Math.round((target - from.getTime()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 0) {
    if (days < 31) return `in ${days} days`;
    const months = Math.round(days / 30.44);
    if (months < 24) return `in ${months} month${months === 1 ? "" : "s"}`;
    return `in ${(days / 365.25).toFixed(1)} years`;
  }
  const past = Math.abs(days);
  if (past < 31) return `${past} days ago`;
  const months = Math.round(past / 30.44);
  if (months < 24) return `${months} month${months === 1 ? "" : "s"} ago`;
  return `${(past / 365.25).toFixed(1)} years ago`;
}

export function timeOfDay(iso: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-SG", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export const TX_LABELS: Record<string, string> = {
  BUY: "Buy",
  SELL: "Sell",
  DIVIDEND: "Dividend",
  RSU_VEST: "RSU vest",
  TAX_WITHHOLDING: "Tax withholding",
  SPLIT: "Stock split",
  FEE: "Fee / adjustment",
};

/* ---------------------------------------------------------------------------
   Tag colours. Exchange and currency share one colour per country or region,
   so a US-listed stock reads blue twice, and a London-listed ETF priced in
   dollars shows violet and blue: the mismatch is visible at a glance.
--------------------------------------------------------------------------- */

type Region = "US" | "SG" | "UK" | "HK" | "EU" | "JP" | "AU";

const REGION_TONE = {
  US: "blue",
  SG: "coral",
  UK: "violet",
  HK: "orange",
  EU: "pink",
  JP: "pink",
  AU: "green",
} as const;

const CURRENCY_REGION: Record<string, Region> = {
  USD: "US",
  SGD: "SG",
  GBP: "UK",
  HKD: "HK",
  EUR: "EU",
  JPY: "JP",
  AUD: "AU",
};

function exchangeRegion(exchange: string): Region | null {
  const e = exchange.toLowerCase();
  if (/nasdaq|nyse|amex|arca|bats|cboe|otc/.test(e)) return "US";
  if (/^ses$|sgx|singapore/.test(e)) return "SG";
  if (/^lse$|london|^lon$/.test(e)) return "UK";
  if (/hkse|hkex|hong ?kong|^hkg$/.test(e)) return "HK";
  if (/tokyo|^tse$|jpx/.test(e)) return "JP";
  if (/^asx|australia/.test(e)) return "AU";
  if (/xetra|euronext|frankfurt|paris|amsterdam|milan|madrid|swiss|^ger$|^par$|^ams$/.test(e)) return "EU";
  return null;
}

export function exchangeTone(exchange: string) {
  const region = exchangeRegion(exchange);
  return region ? REGION_TONE[region] : "muted";
}

export function currencyTone(currency: string) {
  const region = CURRENCY_REGION[currency.toUpperCase()];
  return region ? REGION_TONE[region] : "muted";
}

export function kindTone(kind: string) {
  return kind === "etf" ? "teal" : "amber";
}
