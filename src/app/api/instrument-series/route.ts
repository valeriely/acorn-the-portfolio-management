import { getDailySeries } from "@/lib/market";
import { RANGES, type RangeKey } from "@/lib/ranges";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** One instrument's closing prices, in its own trading currency. */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const id = params.get("id") ?? "";
    const requested = params.get("range") ?? "1Y";
    const range = (RANGES.find((r) => r.key === requested)?.key ?? "1Y") as RangeKey;

    const store = await readStore();
    const instrument = store.instruments.find((i) => i.id === id);
    if (!instrument) return ok({ error: "Unknown instrument" }, 400);

    const transactions = store.transactions
      .filter((t) => t.instrumentId === id)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const firstTx = transactions[0]?.date ?? new Date().toISOString().slice(0, 10);

    const months = RANGES.find((r) => r.key === range)?.months ?? null;
    let from = firstTx;
    if (months !== null) {
      const start = new Date();
      start.setUTCMonth(start.getUTCMonth() - months);
      const windowStart = start.toISOString().slice(0, 10);
      from = windowStart > firstTx ? windowStart : firstTx;
    }

    const series = await getDailySeries(instrument.quoteSymbol, from);
    const points = Object.entries(series.closes)
      .filter(([date]) => date >= from)
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([date, value]) => ({ date, value }));

    return ok({ currency: instrument.currency, points });
  } catch (error) {
    return fail(error);
  }
}
