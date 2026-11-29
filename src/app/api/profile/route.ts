import { DEMO } from "@/lib/demo";
import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseProfile } from "@/lib/validate";

/** Saves the user's name (first-visit welcome screen, or editing it later). */
export async function PUT(request: Request) {
  if (DEMO) return Response.json({ error: "Not available in the demo" }, { status: 403 });
  try {
    const profile = parseProfile(await request.json());
    await mutateStore((store) => {
      store.profile = profile;
    });
    return ok(profile);
  } catch (error) {
    return fail(error);
  }
}
