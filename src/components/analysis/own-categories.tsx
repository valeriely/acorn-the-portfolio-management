"use client";

import { useState } from "react";
import { useAction } from "@/components/data-context";
import { ConfirmDialog } from "@/components/ui/modal";
import type { Instrument, Store } from "@/lib/types";

type Field = "sector" | "region";

interface Row {
  kind: "sector" | "region" | "fund";
  /** Value (sector/region) or key (fund). */
  id: string;
  label: string;
  detail?: string;
  uses: number;
}

/** Everything the user typed in Classifications, with Edit and Delete. */
export function OwnCategories({
  instruments,
  customFunds = {},
  regions,
  sectors,
}: {
  instruments: Instrument[];
  customFunds?: Store["customFunds"];
  regions: readonly string[];
  sectors: readonly string[];
}) {
  const { run, pending } = useAction();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ label: "", region: "", sector: "" });
  const [deleting, setDeleting] = useState<Row | null>(null);

  const own = (field: Field, list: readonly string[]) =>
    [...new Set(instruments.map((i) => i[field]).filter((v): v is string => !!v && !list.includes(v)))].map(
      (v): Row => ({ kind: field, id: v, label: v, uses: instruments.filter((i) => i[field] === v).length }),
    );
  const rows: Row[] = [
    ...own("sector", sectors),
    ...own("region", regions),
    ...Object.entries(customFunds ?? {}).map(
      ([key, f]): Row => ({
        kind: "fund",
        id: key,
        label: f.label,
        detail: [f.region, f.sector || "Mixed sectors"].filter(Boolean).join(" · "),
        uses: instruments.filter((i) => i.fund === key).length,
      }),
    ),
  ];
  if (rows.length === 0) return null;

  const rowKey = (r: Row) => `${r.kind}|${r.id}`;
  const startEdit = (r: Row) => {
    const f = r.kind === "fund" ? customFunds?.[r.id] : undefined;
    setDraft({ label: r.label, region: f?.region ?? "", sector: f?.sector ?? "" });
    setEditing(rowKey(r));
  };

  const save = async (r: Row) => {
    const label = draft.label.trim();
    if (!label) return;
    const done = await run(
      (send) =>
        r.kind === "fund"
          ? send("/api/custom-funds", "PATCH", { key: r.id, label, region: draft.region, sector: draft.sector })
          : send("/api/custom-values", "POST", { field: r.kind, from: r.id, to: label }),
      { success: "Updated" },
    );
    if (done) setEditing(null);
  };

  const remove = async () => {
    if (!deleting) return;
    const r = deleting;
    const done = await run(
      (send) =>
        r.kind === "fund"
          ? send(`/api/custom-funds?key=${encodeURIComponent(r.id)}`, "DELETE")
          : send("/api/custom-values", "POST", { field: r.kind, from: r.id }),
      { success: "Deleted" },
    );
    if (done) setDeleting(null);
  };

  const KIND = { sector: "Sector", region: "Region", fund: "Fund type" } as const;

  return (
    <div className="border-t border-line px-5 py-4">
      <p className="text-[13px] font-medium text-ink">Your own categories</p>
      <p className="description mt-0.5">Ones you typed yourself. Fix a typo or remove any you don&rsquo;t need.</p>
      <ul className="mt-3 flex flex-col divide-y divide-line-faint">
        {rows.map((r) => (
          <li key={rowKey(r)} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-[12.5px]">
            <span className="w-[72px] shrink-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
              {KIND[r.kind]}
            </span>
            {editing === rowKey(r) ? (
              <form
                className="flex flex-1 flex-wrap items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(r);
                }}
              >
                <input
                  className="input h-8 min-w-[160px] flex-1"
                  autoFocus
                  maxLength={40}
                  aria-label={`New name for ${r.label}`}
                  value={draft.label}
                  onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                />
                {r.kind === "fund" && (
                  <>
                    <select className="input h-8 w-[150px]" value={draft.region} onChange={(e) => setDraft((d) => ({ ...d, region: e.target.value }))} aria-label="Main region">
                      <option value="">Main region…</option>
                      {regions.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                    <select className="input h-8 w-[170px]" value={draft.sector} onChange={(e) => setDraft((d) => ({ ...d, sector: e.target.value }))} aria-label="Main sector">
                      <option value="">Mixed sectors</option>
                      {sectors.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <button type="submit" className="btn btn-primary h-8 px-2.5" disabled={pending || !draft.label.trim()}>
                  Save
                </button>
                <button type="button" className="btn btn-ghost h-8 px-2" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-ink">{r.label}</span>
                  {r.detail && <span className="text-ink-3"> · {r.detail}</span>}
                  <span className="text-ink-4">
                    {" "}
                    · used by {r.uses} holding{r.uses === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" className="btn btn-ghost h-7 px-2" onClick={() => startEdit(r)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-ghost btn-danger h-7 px-2" onClick={() => setDeleting(r)}>
                    Delete
                  </button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
        pending={pending}
        title={`Delete "${deleting?.label ?? ""}"?`}
        body={
          deleting && (
            <p>
              {deleting.uses > 0
                ? `${deleting.uses} holding${deleting.uses === 1 ? " uses" : "s use"} it. They'll go back to being classified automatically, or "Unclassified" if nothing can be found.`
                : "Nothing uses it right now."}
            </p>
          )
        }
      />
    </div>
  );
}
