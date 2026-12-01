/* ---------------------------------------------------------------------------
   Dividend withholding tax, by where a holding is listed, for a Singapore tax
   resident. The one place these rates live.
   No imports beyond the exchange map, so it runs under plain `node --test`.
--------------------------------------------------------------------------- */

import { countryOf } from "./listing-country.ts";

/** Fraction withheld before a dividend reaches you, by listing-country code. */
export const WITHHOLDING_BY_COUNTRY: Record<string, number> = {
  // SGX pays dividends without withholding tax.
  sg: 0,
  // No US–Singapore tax treaty, so the full 30%.
  us: 0.3,
  // The UK and Hong Kong don't withhold on dividends.
  gb: 0,
  hk: 0,
  // TODO: confirm the rates for other markets (e.g. Japan 15.315%, Australia
  // 30% on unfranked dividends) before anyone holds a dividend payer there.
};

/** Rate for a holding listed on `exchange`. Unknown markets count as 0%. */
export function withholdingRate(exchange: string): number {
  return WITHHOLDING_BY_COUNTRY[countryOf(exchange).code] ?? 0;
}
