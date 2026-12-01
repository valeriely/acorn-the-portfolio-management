import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseDividendGoal } from "@/lib/validate";

/** Set (or replace) the dividend goal. */
export async function PUT(request: Request) {
  try {
    const goal = parseDividendGoal(await request.json());
    await mutateStore((store) => {
      store.dividendGoal = goal;
    });
    return ok(goal);
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE() {
  try {
    await mutateStore((store) => {
      delete store.dividendGoal;
    });
    return ok({ removed: true });
  } catch (error) {
    return fail(error);
  }
}
