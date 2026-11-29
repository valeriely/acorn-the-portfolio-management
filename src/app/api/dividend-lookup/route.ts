import { quantitiesAsOf } from "@/lib/engine";
import { getDailySeries, getDividendHistory, type DividendEvent } from "@/lib/market";
import { fail, ok } from "@/lib/respond";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;
const shift = (iso: string, days: number) =>
  new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);

/** How far a payment can land after its ex-dividend date and still match. */
const PAYMENT_WINDOW_DAYS = 60;

/**
 * Which public dividend a payment on `date` belongs to: the most recent
 * ex-dividend date on or before it, within the payment window. Failing that
 * (someone entered the ex-date itself a day or two early), the nearest one
 * shortly after.
 */
function matchDividend(events: DividendEvent[], date: string): DividendEvent | null {
  const earliest = shift(date, -PAYMENT_WINDOW_DAYS);
  const before = events.filter((e) => e.date <= date && e.date >= earliest).at(-1);
  if (before) return before;
  const soon = shift(date, 14);
  return events.find((e) => e.date > date && e.date <= soon) ?? null;
}

/**
 * Everything needed to record a dividend: the payout per share, how many
 * shares were held when it was declared, and the exchange rate.
 *
 * With `date` (the payment date being entered), it finds the dividend that
 * payment belongs to — not simply the latest one. Without it, it returns the
 * most recent dividend.
 *
 * Shares are counted as held at the end of the day before the ex-dividend
 * date, which is what decides entitlement — not today's holding.
 */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const instrumentId = params.get("instrument") ?? "";
    const date = params.get("date") ?? "";
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return ok({ error: "A valid date is required" }, 400);

    const store = await readStore();
    const instrument = store.instruments.find((i) => i.id === instrumentId);
    if (!instrument) return ok({ error: "Unknown instrument" }, 400);

    const today = new Date().toISOString().slice(0, 10);
    const anchor = date || today;
    // Far enough back to catch an annual payer before the anchor date.
    const events = await getDividendHistory(instrument.quoteSymbol, shift(anchor, -400));
    const match = date ? matchDividend(events, date) : (events.at(-1) ?? null);

    const quantity = match
      ? (quantitiesAsOf(store.transactions, shift(match.date, -1)).get(instrumentId) ?? 0)
      : (quantitiesAsOf(store.transactions, anchor).get(instrumentId) ?? 0);

    // Exchange rate on the payment date entered (or the ex-date if none).
    let fxRate: number | null = 1;
    const fxDate = date || match?.date || today;
    if (instrument.currency !== "SGD") {
      const series = await getDailySeries(`${instrument.currency}SGD=X`, shift(fxDate, -21));
      const onOrBefore = Object.entries(series.closes)
        .filter(([d]) => d <= fxDate)
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .at(-1);
      fxRate = onOrBefore ? onOrBefore[1] : null;
    }

    return ok({
      currency: instrument.currency,
      matched: Boolean(match),
      exDate: match?.date ?? null,
      amount: match?.amount ?? null,
      quantity,
      fxRate,
    });
  } catch (error) {
    return fail(error);
  }
}
