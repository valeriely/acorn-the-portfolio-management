import { autoClassify } from "@/lib/classify";
import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { ValidationError } from "@/lib/validate";

const clean = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 40) : "");
const keyOf = (label: string) => `custom:${label.toLowerCase()}`;

/** Create a fund type the user defined: name, main region, main sector. */
export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const label = clean(body.label);
    if (!label) throw new ValidationError("Give the fund type a name");
    const key = keyOf(label);
    const fund = {
      label,
      ...(clean(body.region) ? { region: clean(body.region) } : {}),
      ...(clean(body.sector) ? { sector: clean(body.sector) } : {}),
    };
    await mutateStore((store) => {
      store.customFunds = { ...(store.customFunds ?? {}), [key]: fund };
    });
    return ok({ key, ...fund });
  } catch (error) {
    return fail(error);
  }
}

/** Edit one: { key, label, region, sector }. Renaming moves every ETF using it. */
export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const oldKey = typeof body.key === "string" ? body.key : "";
    const label = clean(body.label);
    if (!label) throw new ValidationError("Give the fund type a name");
    const newKey = keyOf(label);
    const result = await mutateStore((store) => {
      const funds = { ...(store.customFunds ?? {}) };
      if (!funds[oldKey]) throw new ValidationError("That fund type no longer exists");
      if (newKey !== oldKey && funds[newKey]) throw new ValidationError(`"${label}" already exists`);
      delete funds[oldKey];
      funds[newKey] = {
        label,
        ...(clean(body.region) ? { region: clean(body.region) } : {}),
        ...(clean(body.sector) ? { sector: clean(body.sector) } : {}),
      };
      store.customFunds = funds;
      for (const i of store.instruments) if (i.fund === oldKey) i.fund = newKey;
      return { key: newKey };
    });
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}

/** Delete one: ?key=… — ETFs using it go back to automatic / unclassified. */
export async function DELETE(request: Request) {
  try {
    const key = new URL(request.url).searchParams.get("key") ?? "";
    const ids: string[] = [];
    await mutateStore((store) => {
      if (!store.customFunds?.[key]) throw new ValidationError("That fund type no longer exists");
      const { [key]: _gone, ...rest } = store.customFunds;
      store.customFunds = rest;
      for (const i of store.instruments) {
        if (i.fund !== key) continue;
        ids.push(i.id);
        delete i.fund;
        if (i.classifiedBy) delete i.classifiedBy.fund;
      }
    });
    if (ids.length) await autoClassify(ids).catch(() => 0);
    return ok({ updated: ids.length });
  } catch (error) {
    return fail(error);
  }
}
