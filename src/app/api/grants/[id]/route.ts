import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseGrant, ValidationError } from "@/lib/validate";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();
    const updated = await mutateStore((store) => {
      const index = store.grants.findIndex((g) => g.id === id);
      if (index === -1) throw new ValidationError("That grant no longer exists");
      store.grants[index] = { ...parseGrant(body, store, store.grants[index]), id };
      return store.grants[index];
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
      const index = store.grants.findIndex((g) => g.id === id);
      if (index === -1) throw new ValidationError("That grant no longer exists");
      if (store.transactions.some((t) => t.grantId === id)) {
        throw new ValidationError("This grant has vesting transactions. Delete those first.");
      }
      store.grants.splice(index, 1);
    });
    return ok({ id });
  } catch (error) {
    return fail(error);
  }
}
