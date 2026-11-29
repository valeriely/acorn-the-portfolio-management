import { ASOF, BENCHMARKS, fundProfile, REGIONS, SECTORS } from "./reference";
import type { Holding, Transaction } from "./types";

/* ---------------------------------------------------------------------------
   Portfolio analysis: exposure, concentration, benchmark tilt and dividend
   income by year. All amounts in SGD at today's market value.

   ETFs are looked through: a fund's value is spread across sectors and
   regions by its profile in lib/reference. An ETF with no profile, or a stock
   with no sector, lands in "Unclassified" rather than being guessed.
--------------------------------------------------------------------------- */

export const UNCLASSIFIED = "Unclassified";

export interface Slice {
  key: string;
  valueSGD: number;
  /** Share of the portfolio, 0–100. */
  pct: number;
  /** Benchmark share, 0–100, where one applies. */
  benchmarkPct?: number;
  /** pct − benchmarkPct, in percentage points. */
  tilt?: number;
  /** Holdings contributing to this slice, largest first. */
  holdings: Array<{ ticker: string; valueSGD: number }>;
}

export interface Analysis {
  totalSGD: number;
  benchmark: { key: "sp500" | "allworld"; label: string; asOf: string };
  regions: Slice[];
  sectors: Slice[];
  currencies: Slice[];
  concentration: {
    holdings: Array<{ id: string; ticker: string; name: string; kind: string; valueSGD: number; pct: number }>;
    top1: number;
    top3: number;
    top5: number;
    /** 1 / Σw² — how many equal-sized holdings this portfolio behaves like. */
    effectiveHoldings: number;
  };
  dividendsByYear: Array<{ year: number; totalSGD: number; byHolding: Array<{ ticker: string; valueSGD: number }> }>;
  /** Holdings that couldn't be classified, so the page can ask about them. */
  unclassified: Array<{ id: string; ticker: string; kind: string; missing: string[] }>;
}

type Bucket = Map<string, { valueSGD: number; by: Map<string, number> }>;

function add(bucket: Bucket, key: string, ticker: string, value: number) {
  if (value <= 0) return;
  const entry = bucket.get(key) ?? { valueSGD: 0, by: new Map() };
  entry.valueSGD += value;
  entry.by.set(ticker, (entry.by.get(ticker) ?? 0) + value);
  bucket.set(key, entry);
}

function toSlices(bucket: Bucket, total: number, order: readonly string[], benchmark?: Partial<Record<string, number>>): Slice[] {
  const keys = new Set<string>([...bucket.keys(), ...(benchmark ? Object.keys(benchmark) : [])]);
  const rank = (k: string) => (k === UNCLASSIFIED ? 1e9 : order.indexOf(k) === -1 ? 1e6 : order.indexOf(k));
  return [...keys]
    .map((key) => {
      const entry = bucket.get(key);
      const valueSGD = entry?.valueSGD ?? 0;
      const pct = total > 0 ? (valueSGD / total) * 100 : 0;
      const benchmarkPct = benchmark ? (benchmark[key] ?? (key === UNCLASSIFIED ? undefined : 0)) : undefined;
      return {
        key,
        valueSGD,
        pct,
        ...(benchmarkPct !== undefined ? { benchmarkPct, tilt: pct - benchmarkPct } : {}),
        holdings: [...(entry?.by ?? new Map<string, number>()).entries()]
          .map(([ticker, v]) => ({ ticker, valueSGD: v }))
          .sort((a, b) => b.valueSGD - a.valueSGD),
      };
    })
    .sort((a, b) => b.pct - a.pct || rank(a.key) - rank(b.key));
}

export function buildAnalysis(
  holdings: Holding[],
  transactions: Transaction[],
  benchmarkKey: "sp500" | "allworld" = "allworld",
  customFunds: Record<string, { label: string; region?: string; sector?: string }> = {},
): Analysis {
  const live = holdings.filter((h) => h.marketValueSGD > 0);
  const total = live.reduce((s, h) => s + h.marketValueSGD, 0);

  const regions: Bucket = new Map();
  const sectors: Bucket = new Map();
  const currencies: Bucket = new Map();
  const unclassified: Analysis["unclassified"] = [];

  for (const h of live) {
    const i = h.instrument;
    const value = h.marketValueSGD;
    add(currencies, i.currency, i.ticker, value);

    if (i.kind === "etf") {
      const fund = fundProfile(i.fund, customFunds);
      if (!fund) {
        add(regions, UNCLASSIFIED, i.ticker, value);
        add(sectors, UNCLASSIFIED, i.ticker, value);
        unclassified.push({ id: i.id, ticker: i.ticker, kind: i.kind, missing: ["fund profile"] });
        continue;
      }
      for (const [k, w] of Object.entries(fund.regions)) add(regions, k, i.ticker, (value * (w ?? 0)) / 100);
      for (const [k, w] of Object.entries(fund.sectors)) add(sectors, k, i.ticker, (value * (w ?? 0)) / 100);
    } else {
      add(regions, i.region ?? UNCLASSIFIED, i.ticker, value);
      add(sectors, i.sector ?? UNCLASSIFIED, i.ticker, value);
      const missing = [!i.sector && "sector", !i.region && "region"].filter(Boolean) as string[];
      if (missing.length) unclassified.push({ id: i.id, ticker: i.ticker, kind: i.kind, missing });
    }
  }

  const benchmark = BENCHMARKS[benchmarkKey];
  const ranked = [...live]
    .sort((a, b) => b.marketValueSGD - a.marketValueSGD)
    .map((h) => ({
      id: h.instrument.id,
      ticker: h.instrument.ticker,
      name: h.instrument.name,
      kind: h.instrument.kind,
      valueSGD: h.marketValueSGD,
      pct: total > 0 ? (h.marketValueSGD / total) * 100 : 0,
    }));
  const topN = (n: number) => ranked.slice(0, n).reduce((s, h) => s + h.pct, 0);
  const sumSquares = ranked.reduce((s, h) => s + (h.pct / 100) ** 2, 0);

  // Dividends actually received, net of fees and withholding, by year.
  const years = new Map<number, Map<string, number>>();
  const tickerOf = new Map(holdings.map((h) => [h.instrument.id, h.instrument.ticker]));
  for (const tx of transactions) {
    if (tx.type !== "DIVIDEND") continue;
    const year = Number(tx.date.slice(0, 4));
    const net = (tx.quantity * tx.price - tx.fee - (tx.tax ?? 0)) * tx.fxRate;
    const byHolding = years.get(year) ?? new Map<string, number>();
    const ticker = tickerOf.get(tx.instrumentId) ?? tx.instrumentId;
    byHolding.set(ticker, (byHolding.get(ticker) ?? 0) + net);
    years.set(year, byHolding);
  }
  const dividendsByYear = [...years.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, by]) => ({
      year,
      totalSGD: [...by.values()].reduce((s, v) => s + v, 0),
      byHolding: [...by.entries()].map(([ticker, valueSGD]) => ({ ticker, valueSGD })).sort((a, b) => b.valueSGD - a.valueSGD),
    }));

  return {
    totalSGD: total,
    benchmark: { key: benchmarkKey, label: benchmark.label, asOf: ASOF },
    regions: toSlices(regions, total, REGIONS, benchmark.regions),
    sectors: toSlices(sectors, total, SECTORS, benchmark.sectors),
    currencies: toSlices(currencies, total, []),
    concentration: {
      holdings: ranked,
      top1: topN(1),
      top3: topN(3),
      top5: topN(5),
      effectiveHoldings: sumSquares > 0 ? 1 / sumSquares : 0,
    },
    dividendsByYear,
    unclassified,
  };
}
