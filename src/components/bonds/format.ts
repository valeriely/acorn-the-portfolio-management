import { currencySymbol, money } from "@/lib/format";

/** "S$10,000" / "$425.00" — always with the currency's symbol, so a bond's
 *  own figures can't be mistaken for SGD totals beside them. */
export function amount(value: number, currency: string, decimals = 0): string {
  const sign = value < 0 ? "−" : "";
  return `${sign}${symbol(currency)}${money(Math.abs(value), currency, { decimals })}`;
}

/** Gain or loss with its sign always shown. */
export function signedAmount(value: number, currency: string, decimals = 0): string {
  return `${value < 0 ? "−" : "+"}${symbol(currency)}${money(Math.abs(value), currency, { decimals })}`;
}

/** Bonds sit in SGD and USD side by side with no currency column, so US
 *  dollars are spelled "US$" — a bare "$" next to "S$" is easy to misread. */
function symbol(currency: string): string {
  return currency === "USD" ? "US$" : currencySymbol(currency);
}

/** A decimal rate (0.039) as "3.90%". */
export function rate(value: number | null, decimals = 2): string {
  return value === null || !Number.isFinite(value) ? "—" : `${(value * 100).toFixed(decimals)}%`;
}

/** "6 mo" under a year, "4.3 yr" after. */
export function timeLeft(days: number): string {
  if (days <= 0) return "Matured";
  if (days < 365.25) return `${Math.max(1, Math.round(days / 30.44))} mo`;
  return `${(days / 365.25).toFixed(1)} yr`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthShort(iso: string): string {
  return MONTHS[Number(iso.slice(5, 7)) - 1];
}

export function monthYearShort(iso: string): string {
  return `${monthShort(iso)} ${iso.slice(0, 4)}`;
}

export const BASE = "SGD";
