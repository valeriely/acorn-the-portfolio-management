import { getFxSeries } from "./market";
import type { Currency } from "./types";

/* ---------------------------------------------------------------------------
   Missing exchange rates on import
   ---------------------------------------------------------------------------
   Spreadsheets rarely record what a dollar was worth in SGD on each trade
   date, and an AI filling the import template is told not to guess. So a
   transaction that comes in without "fxRate" gets the real closing rate for
   its date (or the last trading day before it), and a note saying so. One
   that still can't be filled is left as is, so Import rejects it by name.
--------------------------------------------------------------------------- */

type Raw = Record<string, unknown>;

const closeOnOrBefore = (closes: Record<string, number>, date: string) => {
  let best: [string, number] | undefined;
  for (const [d, close] of Object.entries(closes)) if (d <= date && (!best || d > best[0])) best = [d, close];
  return best;
};

const missing = (v: unknown) => v === undefined || v === null || v === "";

/** Fills missing fxRates in an uploaded backup, in place. Returns how many it filled. */
export async function fillMissingFx(input: unknown): Promise<number> {
  if (!input || typeof input !== "object") return 0;
  const wrapper = input as Raw;
  const data = (wrapper.app === "acorn" && wrapper.data && typeof wrapper.data === "object" ? wrapper.data : wrapper) as Raw;
  if (!Array.isArray(data.transactions) || !Array.isArray(data.instruments)) return 0;

  const currencyOf = new Map(
    (data.instruments as Raw[]).filter((i) => i && typeof i === "object").map((i) => [i.id, String(i.currency ?? "").toUpperCase()]),
  );
  const needs = (data.transactions as Raw[])
    .filter((t) => t && typeof t === "object" && missing(t.fxRate) && typeof t.date === "string")
    .map((t) => ({ t, currency: String(t.currency || currencyOf.get(t.instrumentId) || "").toUpperCase() }))
    .filter(({ currency }) => currency && currency !== "SGD");
  if (needs.length === 0) return 0;

  // A week before the earliest date, so a weekend or holiday still finds a close.
  const earliest = needs.map(({ t }) => t.date as string).sort()[0];
  const from = new Date(`${earliest}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 7);
  const series = await getFxSeries([...new Set(needs.map((n) => n.currency))] as Currency[], from.toISOString().slice(0, 10));

  let filled = 0;
  for (const { t, currency } of needs) {
    const hit = closeOnOrBefore(series[currency]?.closes ?? {}, t.date as string);
    if (!hit) continue;
    t.fxRate = Number(hit[1].toFixed(6));
    const flag = `Exchange rate looked up by Acorn (${currency}→SGD close on ${hit[0]}).`;
    const own = typeof t.note === "string" ? t.note.trim() : "";
    t.note = own ? `${/[.!?]$/.test(own) ? own : `${own}.`} ${flag}`.slice(0, 400) : flag;
    filled += 1;
  }
  return filled;
}
