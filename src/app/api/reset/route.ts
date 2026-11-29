import { DEMO } from "@/lib/demo";
import { fail, ok } from "@/lib/respond";
import { resetStore } from "@/lib/store";

export async function POST() {
  if (DEMO) return Response.json({ error: "Not available in the demo" }, { status: 403 });
  try {
    return ok(await resetStore());
  } catch (error) {
    return fail(error);
  }
}
