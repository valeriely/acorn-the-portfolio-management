import { replay, sortTransactions } from "./engine";
import { getFxSeries, getInstrumentSeries, type DailySeries } from "./market";
import { RANGES, type RangeKey } from "./ranges";
import type { Currency, SeriesPoint, Store } from "./types";

export { RANGES, type RangeKey };

const iso = (d: Date) => d.toISOString().slice(0, 10);

function shiftMonths(date: Date, months: number) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() - months);
  return next;
}

function shiftDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() - days);
  return next;
}

/**
 * Carry-forward price lookup. Exchanges keep different holidays, so a date that
 * is a trading day somewhere is a gap elsewhere; the last known close is the
 * honest value to hold a position at, and interpolating would invent prices.
 */
class Carry {
  private readonly dates: string[];
  private readonly closes: number[];
  private cursor = 0;
  private last = 0;

  constructor(series: DailySeries | undefined) {
    const entries = Object.entries(series?.closes ?? {}).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    this.dates = entries.map(([d]) => d);
    this.closes = entries.map(([, c]) => c);
  }

  /** Must be called with non-decreasing dates. */
  at(date: string): number {
    while (this.cursor < this.dates.length && this.dates[this.cursor] <= date) {
      this.last = this.closes[this.cursor];
      this.cursor += 1;
    }
    return this.last;
  }

  get hasData() {
    return this.dates.length > 0;
  }

  get firstDate() {
    return this.dates[0];
  }
}

export async function buildSeries(
  store: Store,
  range: RangeKey,
  opts: { excludeEquity?: boolean } = {},
): Promise<SeriesPoint[]> {
  const txs = sortTransactions(store.transactions);
  if (txs.length === 0) return [];

  const today = new Date();
  const firstTx = txs[0].date;
  const rangeDef = RANGES.find((r) => r.key === range) ?? RANGES[4];
  const windowStart = rangeDef.months === null ? firstTx : iso(shiftMonths(today, rangeDef.months));
  const from = windowStart > firstTx ? windowStart : firstTx;

  // Reach back before the window so a position that didn't trade on day one
  // still has a price to be held at.
  const fetchFrom = iso(shiftDays(new Date(`${from}T00:00:00Z`), 21));

  const currencies = [...new Set(store.instruments.map((i) => i.currency))] as Currency[];
  const [priceSeries, fxSeries] = await Promise.all([
    getInstrumentSeries(store.instruments, fetchFrom),
    getFxSeries(currencies, fetchFrom),
  ]);

  // The date axis is every day any held market traded, so a US-only move still
  // shows up on a day the SGX was shut.
  const axis = new Set<string>();
  for (const series of Object.values(priceSeries)) {
    for (const date of Object.keys(series.closes)) if (date >= from) axis.add(date);
  }
  const dates = [...axis].sort();
  if (dates.length === 0) return [];

  const priceCarry = new Map(store.instruments.map((i) => [i.id, new Carry(priceSeries[i.id])]));
  const fxCarry = new Map(currencies.filter((c) => c !== "SGD").map((c) => [c, new Carry(fxSeries[c])]));

  const points: SeriesPoint[] = [];
  for (const date of dates) {
    const states = replay(txs, date);
    let value = 0;
    let cost = 0;

    for (const instrument of store.instruments) {
      const state = states.get(instrument.id);
      if (!state) continue;

      // Equity-sourced shares (RSU_VEST) carry an average cost just like any
      // other lot, so their share of cost is read off the same ratio used to
      // split a sale between RSU and non-RSU shares elsewhere.
      const rsuQty = opts.excludeEquity ? Math.min(state.rsuQuantity, state.quantity) : 0;
      const rsuCostSGD = state.quantity > 0 ? (rsuQty / state.quantity) * state.costSGD : 0;
      const quantity = state.quantity - rsuQty;

      cost += state.costSGD - rsuCostSGD;
      if (quantity <= 0) continue;

      const close = priceCarry.get(instrument.id)?.at(date) ?? 0;
      const fx = instrument.currency === "SGD" ? 1 : fxCarry.get(instrument.currency)?.at(date) ?? 1;
      value += quantity * close * fx;
    }

    if (value > 0 || cost > 0) points.push({ date, value, cost });
  }

  return points;
}

/** Index a series to 100 at its first point — the honest way to compare shapes. */
export function indexed(points: SeriesPoint[]): Array<{ date: string; value: number }> {
  const base = points[0]?.value ?? 0;
  if (base <= 0) return points.map((p) => ({ date: p.date, value: 100 }));
  return points.map((p) => ({ date: p.date, value: (p.value / base) * 100 }));
}
