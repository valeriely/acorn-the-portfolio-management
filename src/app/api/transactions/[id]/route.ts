import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseTransaction, ValidationError } from "@/lib/validate";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();
    const updated = await mutateStore((store) => {
      const index = store.transactions.findIndex((t) => t.id === id);
      if (index === -1) throw new ValidationError("That transaction no longer exists");
      const next = parseTransaction(body, store, store.transactions[index]);
      store.transactions[index] = { ...next, id };
      return store.transactions[index];
    });
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await mutateStore((store) => {
      const index = store.transactions.findIndex((t) => t.id === id);
      if (index === -1) throw new ValidationError("That transaction no longer exists");
      store.transactions.splice(index, 1);
    });
    return ok({ id });
  } catch (error) {
    return fail(error);
  }
}
