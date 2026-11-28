import { fail, ok } from "@/lib/respond";
import { mutateStore, newId } from "@/lib/store";
import { parseTransaction } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await mutateStore((store) => {
      const transaction = { ...parseTransaction(body, store), id: newId("tx") };
      store.transactions.push(transaction);
      return transaction;
    });
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
