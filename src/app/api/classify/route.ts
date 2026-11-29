import { KNOWN_FUNDS, regionFromExchange, YAHOO_SECTOR } from "@/lib/reference";
import { fail, ok } from "@/lib/respond";
import { mutateStore, readStore } from "@/lib/store";
import type { Instrument } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Yahoo's sector for a symbol, mapped to GICS. Null when it has none (ETFs). */
async function yahooSector(symbol: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=1&newsCount=0`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    const quote = (await res.json())?.quotes?.[0];
    const raw = quote?.sector ?? quote?.sectorDisp;
    return (raw && YAHOO_SECTOR[raw]) ?? null;
  } catch {
    return null;
  }
}

/**
 * Fills in missing analysis tags: a stock's sector (from Yahoo) and region
 * (from where it's listed); an ETF's fund profile when its ticker is a known
 * one. Never overwrites a tag that's already set, so manual edits stick.
 */
export async function POST() {
  try {
    const store = await readStore();
    const todo = store.instruments.filter((i) =>
      i.kind === "etf" ? !i.fund && i.ticker.toUpperCase() in KNOWN_FUNDS : !i.sector || !i.region,
    );
    if (todo.length === 0) return ok({ updated: 0 });

    const found = new Map<string, Partial<Instrument>>();
    await Promise.all(
      todo.map(async (i) => {
        if (i.kind === "etf") {
          found.set(i.id, { fund: KNOWN_FUNDS[i.ticker.toUpperCase()] });
          return;
        }
        const patch: Partial<Instrument> = {};
        if (!i.region) {
          const region = regionFromExchange(i.exchange);
          if (region) patch.region = region;
        }
        if (!i.sector) {
          const sector = await yahooSector(i.quoteSymbol);
          if (sector) patch.sector = sector;
        }
        if (Object.keys(patch).length) found.set(i.id, patch);
      }),
    );

    const updated = await mutateStore((s) => {
      let count = 0;
      for (const instrument of s.instruments) {
        const patch = found.get(instrument.id);
        if (!patch) continue;
        // Only fill gaps, in case something was set meanwhile.
        if (patch.sector && !instrument.sector) instrument.sector = patch.sector;
        if (patch.region && !instrument.region) instrument.region = patch.region;
        if (patch.fund && !instrument.fund) instrument.fund = patch.fund;
        count += 1;
      }
      return count;
    });
    return ok({ updated });
  } catch (error) {
    return fail(error);
  }
}
