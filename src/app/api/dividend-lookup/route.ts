import { buildHoldings } from "@/lib/engine";
import { getDividendHistory, getMarketData } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * What recording a dividend by hand would otherwise need looked up: how many
 * shares you hold today, and the most recent payout this instrument has
 * actually made public — not scoped to the SGD-only forecast on the
 * Dividends page, since you can still log a payment from any holding.
 */
export async function GET(request: Request) {
  try {
    const instrumentId = new URL(request.url).searchParams.get("instrument") ?? "";
    const store = await readStore();
    const instrument = store.instruments.find((i) => i.id === instrumentId);
    if (!instrument) return ok({ error: "Unknown instrument" }, 400);

    const market = await getMarketData(store);
    const holding = buildHoldings(store, market).find((h) => h.instrument.id === instrumentId);

    // Far enough back to catch an annual payer, not just a quarterly one.
    const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    const events = await getDividendHistory(instrument.quoteSymbol, since);
    const last = events.at(-1) ?? null;

    return ok({
      currency: instrument.currency,
      quantity: holding?.quantity ?? 0,
      lastDate: last?.date ?? null,
      lastAmount: last?.amount ?? null,
    });
  } catch (error) {
    return fail(error);
  }
}
