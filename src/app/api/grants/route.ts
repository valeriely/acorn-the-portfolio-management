import { fail, ok } from "@/lib/respond";
import { mutateStore, newId } from "@/lib/store";
import { parseGrant } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await mutateStore((store) => {
      const grant = { ...parseGrant(body, store), id: newId("grant") };
      store.grants.push(grant);
      return grant;
    });
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
