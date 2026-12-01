import { createBondLookup } from "@/lib/bond-lookup";
import { ok } from "@/lib/respond";

export const dynamic = "force-dynamic";

/** One lookup service per server process, so its cache is shared. A paid
 *  feed's key, when there is one, comes from the environment. */
const lookup = createBondLookup({ apiKey: process.env.BOND_LOOKUP_API_KEY });

/**
 * GET /api/bonds/lookup?isin=SG7U32949426
 * Always answers 200 with a status, so the form can tell "not found" from
 * "couldn't check": found | not_found | error | invalid.
 */
export async function GET(request: Request) {
  const isin = new URL(request.url).searchParams.get("isin") ?? "";
  return ok(await lookup(isin));
}
