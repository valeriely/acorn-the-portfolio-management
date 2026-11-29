import { buildAnalysis } from "@/lib/analysis";
import { buildHoldings } from "@/lib/engine";
import { getMarketData } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Exposure, concentration, benchmark tilt and dividends by year. */
export async function GET(request: Request) {
  try {
    const benchmark = new URL(request.url).searchParams.get("benchmark") === "sp500" ? "sp500" : "allworld";
    const store = await readStore();
    const market = await getMarketData(store);
    const holdings = buildHoldings(store, market);
    return ok(buildAnalysis(holdings, store.transactions, benchmark, store.customFunds));
  } catch (error) {
    return fail(error);
  }
}
