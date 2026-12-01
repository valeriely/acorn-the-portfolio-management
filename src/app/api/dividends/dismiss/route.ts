import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { ValidationError } from "@/lib/validate";

/** "Not mine": stop flagging one public payout as missing. Body: { key: "<instrumentId>|<YYYY-MM-DD>" } */
export async function POST(request: Request) {
  try {
    const { key } = (await request.json()) as { key?: unknown };
    if (typeof key !== "string" || !/^[^|]{1,40}\|\d{4}-\d{2}-\d{2}$/.test(key)) throw new ValidationError("Unknown payout");
    await mutateStore((store) => {
      const list = store.dismissedPayouts ?? [];
      if (!list.includes(key)) list.push(key);
      store.dismissedPayouts = list;
    });
    return ok({ key });
  } catch (error) {
    return fail(error);
  }
}
