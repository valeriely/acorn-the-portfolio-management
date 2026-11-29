import { KNOWN_FUNDS, regionFromExchange, YAHOO_SECTOR } from "./reference";
import { mutateStore, readStore } from "./store";
import type { Instrument } from "./types";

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
 * Fills in missing analysis tags and marks them "auto": a stock's sector (from
 * Yahoo) and region (from where it's listed); an ETF's fund type when its
 * ticker is a well-known one. Never overwrites a tag that's already set, so
 * a user's own choice always sticks. `only` limits it to some instruments.
 */
export async function autoClassify(only?: string[]): Promise<number> {
  const store = await readStore();
  // A field the user has set — even to "unclassified" — is never auto-filled.
  const open = (i: Instrument, f: "sector" | "region" | "fund") => !i[f] && i.classifiedBy?.[f] !== "user";
  const todo = store.instruments.filter(
    (i) =>
      (!only || only.includes(i.id)) &&
      (i.kind === "etf" ? open(i, "fund") && i.ticker.toUpperCase() in KNOWN_FUNDS : open(i, "sector") || open(i, "region")),
  );
  if (todo.length === 0) return 0;

  const found = new Map<string, Partial<Instrument>>();
  await Promise.all(
    todo.map(async (i) => {
      if (i.kind === "etf") {
        found.set(i.id, { fund: KNOWN_FUNDS[i.ticker.toUpperCase()] });
        return;
      }
      const patch: Partial<Instrument> = {};
      if (open(i, "region")) {
        const region = regionFromExchange(i.exchange);
        if (region) patch.region = region;
      }
      if (open(i, "sector")) {
        const sector = await yahooSector(i.quoteSymbol);
        if (sector) patch.sector = sector;
      }
      if (Object.keys(patch).length) found.set(i.id, patch);
    }),
  );

  return mutateStore((s) => {
    let count = 0;
    for (const instrument of s.instruments) {
      const patch = found.get(instrument.id);
      if (!patch) continue;
      const by = { ...(instrument.classifiedBy ?? {}) };
      for (const field of ["sector", "region", "fund"] as const) {
        if (patch[field] && !instrument[field] && instrument.classifiedBy?.[field] !== "user") {
          instrument[field] = patch[field];
          by[field] = "auto";
        }
      }
      instrument.classifiedBy = by;
      count += 1;
    }
    return count;
  });
}

/** Tags set before sources were tracked count as automatic. */
export async function backfillSources(): Promise<void> {
  const store = await readStore();
  const needs = store.instruments.some((i) =>
    (["sector", "region", "fund"] as const).some((f) => i[f] && !i.classifiedBy?.[f]),
  );
  if (!needs) return;
  await mutateStore((s) => {
    for (const i of s.instruments) {
      const by = { ...(i.classifiedBy ?? {}) };
      for (const f of ["sector", "region", "fund"] as const) if (i[f] && !by[f]) by[f] = "auto";
      i.classifiedBy = by;
    }
  });
}
