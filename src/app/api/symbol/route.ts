import { normalizeExchange } from "@/lib/listing-country";
import { fail, ok } from "@/lib/respond";

export const dynamic = "force-dynamic";

/** Live metadata for one symbol — used to confirm its trading currency on add. */
export async function GET(request: Request) {
  try {
    const symbol = (new URL(request.url).searchParams.get("symbol") ?? "").trim();
    if (!symbol) return ok({ error: "A symbol is required" }, 400);

    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );
    if (!res.ok) return ok({ found: false });

    const meta = (await res.json())?.chart?.result?.[0]?.meta;
    if (!meta) return ok({ found: false });

    return ok({
      found: true,
      symbol: meta.symbol ?? symbol,
      currency: meta.currency ?? null,
      exchange: meta.fullExchangeName ? normalizeExchange(meta.fullExchangeName) : null,
      price: meta.regularMarketPrice ?? null,
      kind: meta.instrumentType === "ETF" ? "etf" : "stock",
    });
  } catch (error) {
    return fail(error);
  }
}
