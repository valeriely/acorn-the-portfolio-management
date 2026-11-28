import { getDailySeries } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

function closeOnOrBefore(closes: Record<string, number>, date: string) {
  const entries = Object.entries(closes)
    .filter(([d]) => d <= date)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const last = entries.at(-1);
  return last ? { date: last[0], close: last[1] } : null;
}

/**
 * The closing price and FX rate that applied on a given date — so entering an
 * older transaction doesn't mean digging through a brokerage statement.
 */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const instrumentId = params.get("instrument") ?? "";
    const date = params.get("date") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ok({ error: "A valid date is required" }, 400);

    const store = await readStore();
    const instrument = store.instruments.find((i) => i.id === instrumentId);
    if (!instrument) return ok({ error: "Unknown instrument" }, 400);

    const from = new Date(`${date}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - 21);
    const fromIso = from.toISOString().slice(0, 10);

    const [priceSeries, fxSeries] = await Promise.all([
      getDailySeries(instrument.quoteSymbol, fromIso),
      instrument.currency === "SGD"
        ? Promise.resolve({ closes: {} })
        : getDailySeries(`${instrument.currency}SGD=X`, fromIso),
    ]);

    const price = closeOnOrBefore(priceSeries.closes, date);
    const fx = instrument.currency === "SGD" ? { date, close: 1 } : closeOnOrBefore(fxSeries.closes, date);

    return ok({
      currency: instrument.currency,
      price: price?.close ?? null,
      priceDate: price?.date ?? null,
      fxRate: fx?.close ?? null,
      fxDate: fx?.date ?? null,
    });
  } catch (error) {
    return fail(error);
  }
}
