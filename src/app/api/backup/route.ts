import { DEMO } from "@/lib/demo";
import { NextResponse } from "next/server";
import { parseBackup, toBackup } from "@/lib/backup";
import { fillMissingFx } from "@/lib/fill-fx";
import { fail, ok } from "@/lib/respond";
import { readStore, replaceStore } from "@/lib/store";
import { ValidationError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Export: downloads everything as one JSON file. */
export async function GET() {
  if (DEMO) return Response.json({ error: "Not available in the demo" }, { status: 403 });
  try {
    const store = await readStore();
    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(toBackup(store), null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="acorn-backup-${today}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

/** Import: validates the file, saves a copy of the current data, then replaces it. */
export async function POST(request: Request) {
  if (DEMO) return Response.json({ error: "Not available in the demo" }, { status: 403 });
  try {
    const body = await request.json().catch(() => {
      throw new ValidationError("That file isn't valid JSON");
    });
    // Rates the file left out are looked up (and noted), never guessed.
    const fxFilled = await fillMissingFx(body);
    const store = parseBackup(body);
    const { savedCopy } = await replaceStore(store);
    return ok({
      savedCopy,
      instruments: store.instruments.length,
      transactions: store.transactions.length,
      grants: store.grants.length,
      fxFilled,
    });
  } catch (error) {
    return fail(error);
  }
}
