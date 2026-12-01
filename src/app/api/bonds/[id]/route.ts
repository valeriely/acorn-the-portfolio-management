import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseBond, ValidationError } from "@/lib/validate";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();
    const updated = await mutateStore((store) => {
      const bonds = (store.bonds ??= []);
      const index = bonds.findIndex((b) => b.id === id);
      if (index === -1) throw new ValidationError("That bond no longer exists");
      bonds[index] = { ...parseBond(body, store, bonds[index]), id };
      return bonds[index];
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
      const bonds = store.bonds ?? [];
      const index = bonds.findIndex((b) => b.id === id);
      if (index === -1) throw new ValidationError("That bond no longer exists");
      bonds.splice(index, 1);
    });
    return ok({ id });
  } catch (error) {
    return fail(error);
  }
}
