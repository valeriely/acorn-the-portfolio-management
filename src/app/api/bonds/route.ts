import { fail, ok } from "@/lib/respond";
import { mutateStore, newId } from "@/lib/store";
import { parseBond } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await mutateStore((store) => {
      const bond = { ...parseBond(body, store), id: newId("bond") };
      (store.bonds ??= []).push(bond);
      return bond;
    });
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
