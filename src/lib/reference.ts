/* ---------------------------------------------------------------------------
   Reference data for portfolio analysis.

   SOURCE OF THE FUND & BENCHMARK WEIGHTS: approximate sector and region
   weights from the index providers' published factsheets (S&P Dow Jones
   Indices, FTSE Russell, MSCI, Nasdaq, SGX/STI), rounded, as of 2025. Update
   the numbers below and ASOF when refreshing them.

   Sectors use the 11 GICS sectors. Regions are coarse on purpose — enough to
   see where your money sits, without pretending to more precision than the
   data has.

   FUND and BENCHMARK breakdowns are APPROXIMATE, DATED SNAPSHOTS of published
   weights, not live data (no free source provides it). They move slowly, so
   they're good for spotting tilts. Update the numbers and ASOF here when you
   want fresher ones; every breakdown must add up to 100.
--------------------------------------------------------------------------- */

export const SECTORS = [
  "Information Technology",
  "Financials",
  "Communication Services",
  "Consumer Discretionary",
  "Health Care",
  "Industrials",
  "Consumer Staples",
  "Energy",
  "Utilities",
  "Real Estate",
  "Materials",
] as const;
export type Sector = (typeof SECTORS)[number];

export const REGIONS = [
  "United States",
  "Singapore",
  "Europe & UK",
  "Japan",
  "China & Hong Kong",
  "Other Asia-Pacific",
  "Emerging markets",
  "Other developed",
] as const;
export type Region = (typeof REGIONS)[number];

/** Yahoo's sector names → GICS. */
export const YAHOO_SECTOR: Record<string, Sector> = {
  Technology: "Information Technology",
  "Financial Services": "Financials",
  "Communication Services": "Communication Services",
  "Consumer Cyclical": "Consumer Discretionary",
  Healthcare: "Health Care",
  Industrials: "Industrials",
  "Consumer Defensive": "Consumer Staples",
  Energy: "Energy",
  Utilities: "Utilities",
  "Real Estate": "Real Estate",
  "Basic Materials": "Materials",
};

/** Where a stock is listed → its region. A reasonable default; editable. */
export function regionFromExchange(exchange: string): Region | null {
  const e = exchange.toLowerCase();
  if (/nasdaq|nyse|arca|amex|bats|cboe|otc/.test(e)) return "United States";
  if (/^ses$|sgx|singapore/.test(e)) return "Singapore";
  if (/^lse$|london|xetra|euronext|frankfurt|paris|amsterdam|milan|madrid|swiss/.test(e)) return "Europe & UK";
  if (/tokyo|^tse$|jpx/.test(e)) return "Japan";
  if (/hkse|hkex|hong ?kong|shanghai|shenzhen/.test(e)) return "China & Hong Kong";
  if (/^asx|australia|nzx/.test(e)) return "Other Asia-Pacific";
  if (/tsx|toronto/.test(e)) return "Other developed";
  return null;
}

type Weights<K extends string> = Partial<Record<K, number>>;

export interface Breakdown {
  label: string;
  description: string;
  sectors: Weights<Sector>;
  regions: Weights<Region>;
}

export const ASOF = "2025 (approximate)";

const SP500_SECTORS: Weights<Sector> = {
  "Information Technology": 33,
  Financials: 13.5,
  "Consumer Discretionary": 10.5,
  "Communication Services": 10,
  "Health Care": 9.5,
  Industrials: 8.5,
  "Consumer Staples": 5.5,
  Energy: 3,
  Utilities: 2.5,
  "Real Estate": 2,
  Materials: 2,
};

const ALLWORLD_SECTORS: Weights<Sector> = {
  "Information Technology": 26.5,
  Financials: 16.5,
  Industrials: 11,
  "Consumer Discretionary": 10.5,
  "Health Care": 9.5,
  "Communication Services": 8,
  "Consumer Staples": 5.5,
  Energy: 4,
  Materials: 3.5,
  Utilities: 2.8,
  "Real Estate": 2.2,
};

const ALLWORLD_REGIONS: Weights<Region> = {
  "United States": 62,
  "Europe & UK": 15,
  Japan: 5.5,
  "China & Hong Kong": 3,
  "Other Asia-Pacific": 5,
  "Emerging markets": 6.5,
  "Other developed": 3,
};

/** Fund profiles an ETF can be assigned (look-through). */
export const FUNDS: Record<string, Breakdown> = {
  sp500: {
    label: "S&P 500",
    description: "US large caps (e.g. CSPX, VOO, SPY, IVV)",
    sectors: SP500_SECTORS,
    regions: { "United States": 100 },
  },
  allworld: {
    label: "Global all-world",
    description: "Developed + emerging markets (e.g. VWRA, VWRL, ACWI)",
    sectors: ALLWORLD_SECTORS,
    regions: ALLWORLD_REGIONS,
  },
  developed: {
    label: "Global developed",
    description: "Developed markets only (e.g. IWDA, SWRD, URTH)",
    sectors: { ...ALLWORLD_SECTORS, "Information Technology": 27.5, Financials: 15.5 },
    regions: { "United States": 71, "Europe & UK": 16, Japan: 6, "Other Asia-Pacific": 4, "Other developed": 3 },
  },
  nasdaq100: {
    label: "Nasdaq-100",
    description: "US tech-heavy large caps (e.g. QQQ, EQQQ, CNDX)",
    sectors: {
      "Information Technology": 50,
      "Communication Services": 16,
      "Consumer Discretionary": 14,
      "Health Care": 6,
      "Consumer Staples": 6,
      Industrials: 5,
      Utilities: 1.5,
      Materials: 1,
      Energy: 0.5,
    },
    regions: { "United States": 100 },
  },
  usvalue: {
    label: "US value",
    description: "US large-cap value (e.g. VTV)",
    sectors: {
      Financials: 23,
      "Health Care": 15,
      Industrials: 14,
      "Information Technology": 9,
      "Consumer Staples": 9,
      Energy: 7,
      Utilities: 5,
      "Consumer Discretionary": 5,
      "Real Estate": 5,
      "Communication Services": 4,
      Materials: 4,
    },
    regions: { "United States": 100 },
  },
  emerging: {
    label: "Emerging markets",
    description: "e.g. EIMI, VWO, EEM",
    sectors: {
      "Information Technology": 24,
      Financials: 23,
      "Consumer Discretionary": 13,
      "Communication Services": 9,
      Industrials: 7,
      Materials: 6,
      Energy: 5,
      "Consumer Staples": 5,
      "Health Care": 4,
      Utilities: 2.5,
      "Real Estate": 1.5,
    },
    regions: { "Emerging markets": 75, "China & Hong Kong": 25 },
  },
  sti: {
    label: "Singapore STI",
    description: "Straits Times Index (e.g. ES3, G3B)",
    sectors: {
      Financials: 50,
      "Real Estate": 15,
      Industrials: 15,
      "Communication Services": 8,
      "Consumer Staples": 5,
      "Consumer Discretionary": 4,
      Utilities: 3,
    },
    regions: { Singapore: 100 },
  },
};

/** Benchmarks to compare against. */
export const BENCHMARKS: Record<"sp500" | "allworld", Breakdown> = {
  sp500: { ...FUNDS.sp500, label: "S&P 500", description: "US large caps" },
  allworld: { ...FUNDS.allworld, label: "All-World", description: "FTSE All-World" },
};

/** Tickers we can recognise without asking. Anything else stays unclassified. */
export const KNOWN_FUNDS: Record<string, keyof typeof FUNDS> = {
  CSPX: "sp500",
  VOO: "sp500",
  SPY: "sp500",
  IVV: "sp500",
  VUAA: "sp500",
  VUSD: "sp500",
  SPXL: "sp500",
  VWRA: "allworld",
  VWRL: "allworld",
  ACWI: "allworld",
  SSAC: "allworld",
  IWDA: "developed",
  SWRD: "developed",
  URTH: "developed",
  QQQ: "nasdaq100",
  EQQQ: "nasdaq100",
  CNDX: "nasdaq100",
  VTV: "usvalue",
  EIMI: "emerging",
  VWO: "emerging",
  EEM: "emerging",
  ES3: "sti",
  G3B: "sti",
};

/** A best guess at an ETF's fund type from its name, for the user to confirm. */
export function guessFund(name: string, ticker: string): keyof typeof FUNDS | null {
  const n = `${name} ${ticker}`.toLowerCase();
  if (/s&p ?500|sp ?500|\bspx\b|core s&p/.test(n)) return "sp500";
  if (/nasdaq|qqq|ndx/.test(n)) return "nasdaq100";
  if (/all[- ]?world|acwi|ftse all|total world/.test(n)) return "allworld";
  if (/emerging|\bem\b|eimi/.test(n)) return "emerging";
  if (/developed|msci world|\bworld\b/.test(n)) return "developed";
  if (/value/.test(n)) return "usvalue";
  if (/straits|\bsti\b|singapore/.test(n)) return "sti";
  return null;
}

/** A fund profile by key: built-in, or one the user defined (custom:…). A
    custom fund counts entirely in its chosen region and sector. */
export function fundProfile(
  key: string | undefined,
  custom: Record<string, { label: string; region?: string; sector?: string }> = {},
): Breakdown | undefined {
  if (!key) return undefined;
  if (key in FUNDS) return FUNDS[key];
  const c = custom[key];
  if (!c) return undefined;
  return {
    label: c.label,
    description: "Your own fund type",
    sectors: { [c.sector || "Unclassified"]: 100 } as Breakdown["sectors"],
    regions: { [c.region || "Unclassified"]: 100 } as Breakdown["regions"],
  };
}
