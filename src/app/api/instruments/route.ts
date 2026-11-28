import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { parseInstrument } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await mutateStore((store) => {
      const instrument = parseInstrument(body, store);
      store.instruments.push(instrument);
      return instrument;
    });
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
