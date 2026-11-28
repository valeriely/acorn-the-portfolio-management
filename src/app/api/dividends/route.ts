import { buildDividendForecast } from "@/lib/dividends";
import { buildHoldings } from "@/lib/engine";
import { getInstrumentDividends, getMarketData } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = await readStore();
    const market = await getMarketData(store);
    const holdings = buildHoldings(store, market);

    // A year back is enough to catch every payout frequency (monthly through
    // annual) without dragging in a decade of history nobody asked for.
    const since = new Date(Date.now() - 370 * 86_400_000).toISOString().slice(0, 10);
    const dividendHistory = await getInstrumentDividends(
      holdings.map((h) => h.instrument),
      since,
    );

    return ok(buildDividendForecast(holdings, dividendHistory, store.transactions));
  } catch (error) {
    return fail(error);
  }
}
