/* ---------------------------------------------------------------------------
   Where a holding is listed → the country shown in the Stock holdings filter.
   The one place exchanges are mapped. Add a line here and a new country shows
   up in the filter as soon as someone holds something listed there.

   This is about the listing, not the business: a US-dollar ETF listed in
   London counts as United Kingdom. (Insights' "region" is the business's
   home, set separately in lib/reference.)
   No imports, so it runs under plain `node --test`.
--------------------------------------------------------------------------- */

export interface ListingCountry {
  /** Short and stable, for the URL: ?country=sg */
  code: string;
  name: string;
}

/** Exchange names as they arrive from the quote provider, lower-cased. */
const EXCHANGES: Array<{ country: ListingCountry; exchanges: string[] }> = [
  {
    country: { code: "us", name: "United States" },
    exchanges: ["nasdaq", "nasdaqgs", "nasdaqgm", "nasdaqcm", "nyse", "nysearca", "nyseamerican", "amex", "bats", "cboe", "otc"],
  },
  { country: { code: "sg", name: "Singapore" }, exchanges: ["ses", "sgx"] },
  { country: { code: "hk", name: "Hong Kong" }, exchanges: ["hkex", "hkse"] },
  { country: { code: "gb", name: "United Kingdom" }, exchanges: ["lse", "lon"] },
  { country: { code: "jp", name: "Japan" }, exchanges: ["tse", "jpx", "tokyo"] },
  { country: { code: "au", name: "Australia" }, exchanges: ["asx"] },
  { country: { code: "ca", name: "Canada" }, exchanges: ["tsx", "toronto"] },
  { country: { code: "de", name: "Germany" }, exchanges: ["xetra", "ger", "frankfurt"] },
];

/** The quote provider's exchange codes → the names people know. */
const DISPLAY_NAMES: Record<string, string> = {
  ses: "SGX", // Yahoo calls the Singapore Exchange "SES"…
  singapore: "SGX", // …or, in search results, just "Singapore"
  hkse: "HKEX",
};

/** "SES" → "SGX"; anything else unchanged. Used whenever an exchange is saved. */
export function normalizeExchange(exchange: string): string {
  const trimmed = exchange.trim();
  return DISPLAY_NAMES[trimmed.toLowerCase()] ?? trimmed;
}

export const OTHER_MARKETS: ListingCountry = { code: "other", name: "Other markets" };

const BY_EXCHANGE = new Map(EXCHANGES.flatMap(({ country, exchanges }) => exchanges.map((e) => [e, country] as const)));

export function countryOf(exchange: string): ListingCountry {
  return BY_EXCHANGE.get(exchange.trim().toLowerCase().replace(/\s+/g, "")) ?? OTHER_MARKETS;
}
