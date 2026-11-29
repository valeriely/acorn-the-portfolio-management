import { autoClassify } from "@/lib/classify";
import { fail, ok } from "@/lib/respond";
import { mutateStore } from "@/lib/store";
import { ValidationError } from "@/lib/validate";

const clean = (v: unknown) => {
  if (typeof v !== "string") return "";
  const t = v.trim().replace(/\s+/g, " ").slice(0, 40);
  return t === t.toLowerCase() ? t.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : t;
};

/**
 * Rename or delete a sector/region the user typed themselves, on every
 * holding that uses it. { field, from, to } renames; { field, from } deletes,
 * and those holdings go back to automatic classification.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const field = body.field === "region" ? "region" : body.field === "sector" ? "sector" : null;
    const from = typeof body.from === "string" ? body.from : "";
    if (!field || !from) throw new ValidationError("Nothing to change");
    const to = clean(body.to);
    const ids: string[] = [];
    await mutateStore((store) => {
      for (const i of store.instruments) {
        if (i[field] !== from) continue;
        ids.push(i.id);
        if (to) {
          i[field] = to;
        } else {
          delete i[field];
          if (i.classifiedBy) delete i.classifiedBy[field];
        }
      }
    });
    if (!to && ids.length) await autoClassify(ids).catch(() => 0);
    return ok({ updated: ids.length });
  } catch (error) {
    return fail(error);
  }
}
