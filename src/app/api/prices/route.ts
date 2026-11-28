import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { ValidationError } from "@/lib/validate";

/** Manual price entry, for anything a live quote can't reach. */
export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; price?: unknown };
    const id = String(body.id ?? "");
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) throw new ValidationError("Enter a valid price");

    const saved = await mutateStore((store) => {
      if (!store.instruments.some((i) => i.id === id)) throw new ValidationError("That instrument does not exist");
      const existing = store.priceOverrides.find((p) => p.id === id);
      const entry = { id, price, updatedAt: new Date().toISOString() };
      if (existing) Object.assign(existing, entry);
      else store.priceOverrides.push(entry);
      return entry;
    });
    return ok(saved);
  } catch (error) {
    return fail(error);
  }
}
