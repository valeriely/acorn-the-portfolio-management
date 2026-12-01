/* ---------------------------------------------------------------------------
   Stock holdings page: the figures it shows, derived from holdings that the
   engine has already valued. Pure functions, nothing stored, no rounding
   (that happens on screen). Imports only the exchange map, so the tests run
   under plain `node --test`.
--------------------------------------------------------------------------- */

import { countryOf, type ListingCountry } from "./listing-country.ts";

/** What these functions need from a holding. Money is in SGD. */
export interface HoldingFigures {
  id: string;
  ticker: string;
  exchange: string;
  currency: string;
  /** Market value now, SGD. */
  worth: number;
  /** Cost basis, SGD. */
  paid: number;
}

/** How many holdings get their own colour; the rest share "Other". */
export const COLOURED = 7;

/** Change on what was paid, as a fraction. Null when nothing was paid. */
export function changePct(worth: number, paid: number): number | null {
  return paid > 0 ? (worth - paid) / paid : null;
}

export function portfolioChange(holdings: HoldingFigures[]) {
  const worth = holdings.reduce((s, h) => s + h.worth, 0);
  const paid = holdings.reduce((s, h) => s + h.paid, 0);
  return { worth, paid, change: worth - paid, changePct: changePct(worth, paid) };
}

/** Each holding's share of the total worth, as a fraction. */
export function weights(holdings: HoldingFigures[]): Map<string, number> {
  const total = holdings.reduce((s, h) => s + h.worth, 0);
  return new Map(holdings.map((h) => [h.id, total > 0 ? h.worth / total : 0]));
}

export interface Standouts {
  /** Highest % change. Null with fewer than two holdings to compare. */
  best: { holding: HoldingFigures; pct: number } | null;
  worst: { holding: HoldingFigures; pct: number } | null;
  biggest: { holding: HoldingFigures; share: number } | null;
}

export function standouts(holdings: HoldingFigures[]): Standouts {
  const total = holdings.reduce((s, h) => s + h.worth, 0);
  const biggest = holdings.reduce<HoldingFigures | null>((b, h) => (!b || h.worth > b.worth ? h : b), null);
  const scored = holdings
    .map((holding) => ({ holding, pct: changePct(holding.worth, holding.paid) }))
    .filter((x): x is { holding: HoldingFigures; pct: number } => x.pct !== null);
  const enough = holdings.length >= 2 && scored.length >= 2;
  const sorted = [...scored].sort((a, b) => b.pct - a.pct);
  return {
    best: enough ? sorted[0] : null,
    worst: enough ? sorted[sorted.length - 1] : null,
    biggest: biggest && total > 0 ? { holding: biggest, share: biggest.worth / total } : null,
  };
}

const CURRENCY_NAMES: Record<string, string> = {
  SGD: "Singapore dollars",
  USD: "US dollars",
  GBP: "British pounds",
  HKD: "Hong Kong dollars",
  EUR: "euros",
  JPY: "Japanese yen",
  AUD: "Australian dollars",
};

export function currencyName(code: string): string {
  return CURRENCY_NAMES[code] ?? code;
}

/** Worth by trading currency, largest first. */
export function currencySplit(holdings: HoldingFigures[]) {
  const total = holdings.reduce((s, h) => s + h.worth, 0);
  const by = new Map<string, number>();
  for (const h of holdings) by.set(h.currency, (by.get(h.currency) ?? 0) + h.worth);
  return [...by.entries()]
    .map(([currency, worth]) => ({ currency, name: currencyName(currency), worth, share: total > 0 ? worth / total : 0 }))
    .sort((a, b) => b.worth - a.worth);
}

export interface CountryGroup extends ListingCountry {
  count: number;
  worth: number;
}

/** Countries held, from each holding's exchange, largest worth first. */
export function countryGroups(holdings: HoldingFigures[]): CountryGroup[] {
  const by = new Map<string, CountryGroup>();
  for (const h of holdings) {
    const c = countryOf(h.exchange);
    const g = by.get(c.code) ?? { ...c, count: 0, worth: 0 };
    g.count += 1;
    g.worth += h.worth;
    by.set(c.code, g);
  }
  return [...by.values()].sort((a, b) => b.worth - a.worth);
}

export interface BarSegment {
  /** A holding id, or "other". */
  id: string;
  label: string;
  worth: number;
  share: number;
  /** 0–6 for the seven largest holdings; null for "Other". */
  colour: number | null;
}

/** The seven largest holdings get colours 1–7 by size; the rest fold into
 *  one "Other {n}" segment, which only exists with more than seven. */
export function barSegments(holdings: HoldingFigures[]): BarSegment[] {
  const total = holdings.reduce((s, h) => s + h.worth, 0);
  const sorted = [...holdings].sort((a, b) => b.worth - a.worth);
  const share = (v: number) => (total > 0 ? v / total : 0);
  const head: BarSegment[] = sorted
    .slice(0, COLOURED)
    .map((h, i) => ({ id: h.id, label: h.ticker, worth: h.worth, share: share(h.worth), colour: i }));
  const tail = sorted.slice(COLOURED);
  if (tail.length === 0) return head;
  const worth = tail.reduce((s, h) => s + h.worth, 0);
  return [...head, { id: "other", label: `Other ${tail.length}`, worth, share: share(worth), colour: null }];
}

/** Holding id → colour index (0–6), for the table's stripes. Missing = grey. */
export function colourIndex(holdings: HoldingFigures[]): Map<string, number> {
  return new Map(
    barSegments(holdings)
      .filter((s) => s.colour !== null)
      .map((s) => [s.id, s.colour as number]),
  );
}
