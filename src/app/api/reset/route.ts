import { fail, ok } from "@/lib/respond";
import { resetStore } from "@/lib/store";

export async function POST() {
  try {
    return ok(await resetStore());
  } catch (error) {
    return fail(error);
  }
}
