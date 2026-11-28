import { buildSnapshot } from "@/lib/engine";
import { getMarketData } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = await readStore();
    const market = await getMarketData(store);
    return ok({ store, market, snapshot: buildSnapshot(store, market) });
  } catch (error) {
    return fail(error);
  }
}
