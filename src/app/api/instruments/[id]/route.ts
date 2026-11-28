import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseInstrument, ValidationError } from "@/lib/validate";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();
    const updated = await mutateStore((store) => {
      const index = store.instruments.findIndex((i) => i.id === id);
      if (index === -1) throw new ValidationError("That instrument no longer exists");
      store.instruments[index] = { ...parseInstrument(body, store, store.instruments[index]), id };
      return store.instruments[index];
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
      const index = store.instruments.findIndex((i) => i.id === id);
      if (index === -1) throw new ValidationError("That instrument no longer exists");
      if (store.transactions.some((t) => t.instrumentId === id)) {
        throw new ValidationError("This instrument still has transactions. Delete them first.");
      }
      if (store.grants.some((g) => g.instrumentId === id)) {
        throw new ValidationError("This instrument still has equity grants. Delete them first.");
      }
      store.instruments.splice(index, 1);
    });
    return ok({ id });
  } catch (error) {
    return fail(error);
  }
}
