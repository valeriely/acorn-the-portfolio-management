import { normalizeExchange } from "@/lib/listing-country";
import { fail, ok } from "@/lib/respond";

export const dynamic = "force-dynamic";

interface YahooQuote {
  symbol?: string;
  shortname?: string;
  longname?: string;
  exchDisp?: string;
  quoteType?: string;
}

/** Symbol search, so adding a holding doesn't mean guessing an exchange suffix. */
export async function GET(request: Request) {
  try {
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
    if (query.length < 1) return ok({ results: [] });

    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return ok({ results: [], error: "Symbol search is unavailable right now." });

    const json = await res.json();
    const quotes: YahooQuote[] = json?.quotes ?? [];
    const results = quotes
      .filter((q) => q.symbol && (q.quoteType === "EQUITY" || q.quoteType === "ETF"))
      .map((q) => ({
        symbol: q.symbol!,
        ticker: q.symbol!.split(".")[0],
        name: q.longname ?? q.shortname ?? q.symbol!,
        exchange: normalizeExchange(q.exchDisp ?? ""),
        kind: q.quoteType === "ETF" ? "etf" : "stock",
      }));

    return ok({ results });
  } catch (error) {
    return fail(error);
  }
}
