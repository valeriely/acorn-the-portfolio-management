import { getInstrumentDividends } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** About 25 months: enough to compare the last year with the one before. */
const HISTORY_DAYS = 760;

/**
 * Public payout history for every instrument, for the Dividends page.
 * Each payout is dated by its ex-dividend date (the only date the source
 * gives). `declared` is where announced-but-unpaid payouts would go.
 * TODO: a source of declared payouts and pay dates; until then it's empty
 * and the page shows estimates only.
 */
export async function GET() {
  try {
    const store = await readStore();
    const historyFrom = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
    const payouts = await getInstrumentDividends(store.instruments, historyFrom);
    return ok({ historyFrom, payouts, declared: {} as Record<string, never[]> });
  } catch (error) {
    return fail(error);
  }
}
