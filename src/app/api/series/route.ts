import { fail, ok } from "@/lib/respond";
import { buildSeries, RANGES, type RangeKey } from "@/lib/series";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const requested = params.get("range") ?? "ALL";
    const range = (RANGES.find((r) => r.key === requested)?.key ?? "ALL") as RangeKey;
    const excludeEquity = params.get("equity") === "exclude";
    const store = await readStore();
    return ok({ range, points: await buildSeries(store, range, { excludeEquity }) });
  } catch (error) {
    return fail(error);
  }
}
