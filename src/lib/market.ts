import { baseDir } from "./demo";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Currency, Instrument, MarketData, Quote, Store } from "./types";

/* ---------------------------------------------------------------------------
   Market data
   ---------------------------------------------------------------------------
   Quotes and FX come from a public endpoint with no key. Two layers of fallback
   keep the dashboard honest rather than blank: a short in-process cache, then a
   last-known-good cache on disk. Anything served from the disk cache (or from a
   manual override) is flagged `stale` so the UI can say so instead of pretending.
--------------------------------------------------------------------------- */

const CACHE_DIR = path.join(baseDir(), ".cache");
const QUOTE_CACHE = path.join(CACHE_DIR, "quotes.json");
const HISTORY_CACHE = path.join(CACHE_DIR, "history.json");
const DIVIDEND_CACHE = path.join(CACHE_DIR, "dividends.json");

const LIVE_TTL_MS = 60_000;
const HISTORY_TTL_MS = 6 * 60 * 60 * 1000;
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" };

export interface DailySeries {
  /** `YYYY-MM-DD` -> close. */
  closes: Record<string, number>;
}

export interface DividendEvent {
  /** ISO date, `YYYY-MM-DD` — the ex-dividend date Yahoo reports the payout under. */
  date: string;
  /** Per-share amount, in the instrument's trading currency. */
  amount: number;
}

interface MemoEntry<T> {
  at: number;
  value: T;
}

const liveMemo = new Map<string, MemoEntry<Quote>>();
const historyMemo = new Map<string, MemoEntry<DailySeries>>();
const dividendMemo = new Map<string, MemoEntry<DividendEvent[]>>();

async function readCache<T>(file: string): Promise<Record<string, T>> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as Record<string, T>;
  } catch {
    return {};
  }
}

async function writeCache(file: string, data: unknown) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(file, JSON.stringify(data));
  } catch {
    /* a cache miss is survivable; a crashed request is not */
  }
}

async function chart(symbol: string, params: string) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${params}`;
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(9000), cache: "no-store" });
  if (!res.ok) throw new Error(`${symbol}: HTTP ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(`${symbol}: empty result`);
  return result;
}

async function fetchQuote(symbol: string): Promise<Quote> {
  const result = await chart(symbol, "range=5d&interval=1d");
  const meta = result.meta ?? {};
  const closes: number[] = (result.indicators?.quote?.[0]?.close ?? []).filter((c: number | null) => c != null);
  const price = Number(meta.regularMarketPrice ?? closes.at(-1) ?? 0);

  // `chartPreviousClose` is the close before the requested window, not
  // yesterday's — using it turns a one-day move into a five-day one. The
  // reported day-change percentage is the reliable source; the previous bar in
  // the series is the fallback.
  const changePct = Number(meta.regularMarketChangePercent);
  const previousClose = Number.isFinite(changePct) && changePct !== -100
    ? price / (1 + changePct / 100)
    : Number(closes.at(-2) ?? price);

  return {
    symbol,
    price,
    previousClose,
    changePct: previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0,
    currency: String(meta.currency ?? ""),
    stale: false,
  };
}

async function quoteWithFallback(symbol: string, disk: Record<string, Quote>): Promise<Quote> {
  const memo = liveMemo.get(symbol);
  if (memo && Date.now() - memo.at < LIVE_TTL_MS) return memo.value;

  try {
    const quote = await fetchQuote(symbol);
    liveMemo.set(symbol, { at: Date.now(), value: quote });
    return quote;
  } catch {
    const cached = disk[symbol];
    if (cached) return { ...cached, stale: true };
    return { symbol, price: 0, previousClose: 0, changePct: 0, currency: "", stale: true };
  }
}

const fxSymbol = (currency: string) => `${currency}SGD=X`;

export async function getMarketData(store: Store): Promise<MarketData> {
  const disk = await readCache<Quote>(QUOTE_CACHE);
  const currencies = [...new Set(store.instruments.map((i) => i.currency))].filter((c) => c !== "SGD");

  const instrumentQuotes = await Promise.all(
    store.instruments.map(async (instrument) => [instrument.id, await quoteWithFallback(instrument.quoteSymbol, disk)] as const),
  );
  const fxQuotes = await Promise.all(
    currencies.map(async (currency) => [currency, await quoteWithFallback(fxSymbol(currency), disk)] as const),
  );

  const quotes: Record<string, Quote> = {};
  const fresh: Record<string, Quote> = { ...disk };
  for (const [id, quote] of instrumentQuotes) {
    quotes[id] = quote;
    if (!quote.stale && quote.price > 0) fresh[quote.symbol] = quote;
  }

  const fx: Record<string, number> = { SGD: 1 };
  for (const [currency, quote] of fxQuotes) {
    fx[currency] = quote.price > 0 ? quote.price : (disk[fxSymbol(currency)]?.price ?? 1);
    if (!quote.stale && quote.price > 0) fresh[quote.symbol] = quote;
  }

  await writeCache(QUOTE_CACHE, fresh);

  const live = Object.values(quotes).filter((q) => !q.stale && q.price > 0);
  // With no instruments tracked yet there is nothing to be stale about — only
  // flag "offline" when quotes were actually attempted and every one failed.
  const offline = store.instruments.length > 0 && live.length === 0;
  return {
    quotes,
    fx,
    asOf: new Date().toISOString(),
    offline,
  };
}

/* ------------------------------- daily series ------------------------------ */

async function fetchHistory(symbol: string, from: string): Promise<DailySeries> {
  const period1 = Math.floor(new Date(`${from}T00:00:00Z`).getTime() / 1000);
  const result = await chart(symbol, `period1=${period1}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`);
  const timestamps: number[] = result.timestamp ?? [];
  const values: (number | null)[] = result.indicators?.quote?.[0]?.close ?? [];
  const closes: Record<string, number> = {};
  timestamps.forEach((t, i) => {
    const close = values[i];
    if (close != null) closes[new Date(t * 1000).toISOString().slice(0, 10)] = close;
  });
  return { closes };
}

export async function getDailySeries(symbol: string, from: string): Promise<DailySeries> {
  const key = `${symbol}|${from}`;
  const memo = historyMemo.get(key);
  if (memo && Date.now() - memo.at < HISTORY_TTL_MS) return memo.value;

  const disk = await readCache<DailySeries>(HISTORY_CACHE);
  try {
    const series = await fetchHistory(symbol, from);
    if (Object.keys(series.closes).length === 0) throw new Error("no closes");
    historyMemo.set(key, { at: Date.now(), value: series });
    await writeCache(HISTORY_CACHE, { ...disk, [key]: series });
    return series;
  } catch {
    return disk[key] ?? { closes: {} };
  }
}

export async function getInstrumentSeries(instruments: Instrument[], from: string) {
  const entries = await Promise.all(
    instruments.map(async (i) => [i.id, await getDailySeries(i.quoteSymbol, from)] as const),
  );
  return Object.fromEntries(entries) as Record<string, DailySeries>;
}

export async function getFxSeries(currencies: Currency[], from: string) {
  const entries = await Promise.all(
    currencies
      .filter((c) => c !== "SGD")
      .map(async (c) => [c, await getDailySeries(fxSymbol(c), from)] as const),
  );
  return Object.fromEntries(entries) as Record<string, DailySeries>;
}

/* ------------------------------- dividends --------------------------------
   Real, publicly reported per-share payouts — not an estimate pulled from a
   headline yield figure, which goes stale the moment a company changes its
   payout. An instrument with no dividend history (growth stocks, accumulating
   ETFs) simply comes back empty rather than erroring.
--------------------------------------------------------------------------- */

async function fetchDividends(symbol: string, from: string): Promise<DividendEvent[]> {
  const period1 = Math.floor(new Date(`${from}T00:00:00Z`).getTime() / 1000);
  const result = await chart(symbol, `period1=${period1}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div`);
  const dividends = result.events?.dividends ?? {};
  return Object.values(dividends as Record<string, { amount: number; date: number }>)
    .map((d) => ({ date: new Date(d.date * 1000).toISOString().slice(0, 10), amount: d.amount }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function getDividendHistory(symbol: string, from: string): Promise<DividendEvent[]> {
  const key = `${symbol}|${from}`;
  const memo = dividendMemo.get(key);
  if (memo && Date.now() - memo.at < HISTORY_TTL_MS) return memo.value;

  const disk = await readCache<DividendEvent[]>(DIVIDEND_CACHE);
  try {
    const events = await fetchDividends(symbol, from);
    dividendMemo.set(key, { at: Date.now(), value: events });
    await writeCache(DIVIDEND_CACHE, { ...disk, [key]: events });
    return events;
  } catch {
    return disk[key] ?? [];
  }
}

export async function getInstrumentDividends(instruments: Instrument[], from: string) {
  const entries = await Promise.all(
    instruments.map(async (i) => [i.id, await getDividendHistory(i.quoteSymbol, from)] as const),
  );
  return Object.fromEntries(entries) as Record<string, DividendEvent[]>;
}
