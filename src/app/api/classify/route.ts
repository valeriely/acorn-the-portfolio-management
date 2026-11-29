import { autoClassify, backfillSources } from "@/lib/classify";
import { fail, ok } from "@/lib/respond";

export const dynamic = "force-dynamic";

/** Fill in missing sectors, regions and fund types (never overwriting). */
export async function POST(request: Request) {
  try {
    const only = new URL(request.url).searchParams.get("id");
    await backfillSources();
    const updated = await autoClassify(only ? [only] : undefined);
    return ok({ updated });
  } catch (error) {
    return fail(error);
  }
}
