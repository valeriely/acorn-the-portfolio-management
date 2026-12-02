"use client";

import { Celebration, GRANT_MESSAGES } from "@/components/celebration";
import { InstrumentPicker } from "@/components/ui/instrument-picker";
import { useEffect, useMemo, useState } from "react";
import { useAction, usePortfolio } from "@/components/data-context";
import { Field, FormDivider, FormGrid, FormSection } from "@/components/ui/form";
import { Close, Plus } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/primitives";
import { shares as formatShares, shortDate } from "@/lib/format";
import type { RsuGrant, VestEvent } from "@/lib/types";

interface Row {
  date: string;
  shares: string;
}

type Mode = "detailed" | "bulk";

const today = () => new Date().toISOString().slice(0, 10);

function addMonths(iso: string, months: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

const CADENCE_LABELS: Record<string, string> = { "1": "month", "3": "quarter", "6": "6 months", "12": "year" };

/** Build an even schedule, pushing any rounding remainder onto the last tranche. */
function buildSchedule(granted: number, count: number, months: number, start: string): Row[] {
  if (granted <= 0 || count <= 0) return [];
  const per = Math.floor(granted / count);
  return Array.from({ length: count }, (_, index) => ({
    date: addMonths(start, months * index),
    shares: String(index === count - 1 ? granted - per * (count - 1) : per),
  }));
}

/* ---------------------------------------------------------------------------
   Two ways in.
   ---------------------------------------------------------------------------
   "Detailed" is a fresh grant with a real vesting schedule, tranche dates and
   all — the normal case. "Bulk" is for equity that is already fully vested and
   whose grant date and tranche history nobody remembers anymore: one
   approximate date stands in for the whole thing, and submitting creates the
   grant AND its vest transaction (and the tax withholding, if any) in one go
   rather than making you visit the Equity page a second time to "record the
   vest" by hand.

   Within "Detailed", the schedule itself defaults to a describe-the-pattern
   view (count, cadence, start date → a live, read-only preview) rather than a
   grid of editable rows — that grid only earns its place for the minority of
   grants with a genuinely irregular schedule, reached via "Customize".
--------------------------------------------------------------------------- */

export function GrantDialog({
  open,
  onClose,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  editing?: RsuGrant | null;
}) {
  const { store, market } = usePortfolio();
  const { run, pending } = useAction();

  const [mode, setMode] = useState<Mode>("detailed");
  // Set after a NEW grant is saved: the summary line to celebrate.
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [form, setForm] = useState({
    label: "",
    instrumentId: "",
    platform: "",
    grantDate: today(),
    sharesGranted: "",
    grantPrice: "",
    vestPrice: "",
    sharesWithheld: "",
    note: "",
  });
  const [rows, setRows] = useState<Row[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const [tranches, setTranches] = useState("4");
  const [cadence, setCadence] = useState("12");
  const [firstVest, setFirstVest] = useState("");
  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [priceHint, setPriceHint] = useState<string | null>(null);

  const instruments = store?.instruments ?? [];

  const changeMode = (next: Mode) => {
    setMode(next);
    setCustomizing(false);
  };

  useEffect(() => {
    if (!open) return;
    setMode("detailed");
    setPriceHint(null);
    if (editing) {
      // An existing schedule may well be irregular (a real one usually is, at
      // least slightly) — show it as recorded rather than silently replacing
      // it with a freshly generated pattern.
      setCustomizing(true);
      setForm({
        label: editing.label,
        instrumentId: editing.instrumentId,
        platform: editing.platform ?? "",
        grantDate: editing.grantDate,
        sharesGranted: String(editing.sharesGranted),
        grantPrice: String(editing.grantPrice ?? ""),
        vestPrice: "",
        sharesWithheld: "",
        note: editing.note ?? "",
      });
      setRows(editing.vestingSchedule.map((e) => ({ date: e.date, shares: String(e.shares) })));
      setFirstVest(editing.vestingSchedule[0]?.date ?? "");
      return;
    }
    setCustomizing(false);
    setForm({
      label: "",
      instrumentId: instruments[0]?.id ?? "",
      platform: "",
      grantDate: today(),
      sharesGranted: "",
      grantPrice: "",
      vestPrice: "",
      sharesWithheld: "",
      note: "",
    });
    setTranches("4");
    setCadence("12");
    setFirstVest(addMonths(today(), 12));
    // The lists are only read when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const granted = Number(form.sharesGranted) || 0;
  const withheld = Number(form.sharesWithheld) || 0;
  const instrument = instruments.find((i) => i.id === form.instrumentId);

  // The pattern-based schedule is a pure, derived value — never written into
  // state by an effect. That matters: an effect syncing it into `rows` would
  // race against the "load the real schedule when editing" effect above (both
  // fire on the same render that opens the dialog), and the generated pattern
  // can win that race and silently overwrite a real, already-recorded
  // schedule before the person ever sees it. Deriving it instead means there
  // is nothing to race — `effectiveRows` just reads whichever source applies.
  const months = Math.max(1, Math.floor(Number(cadence) || 0));
  const start = firstVest || addMonths(form.grantDate, months);
  const count = Math.max(1, Math.floor(Number(tranches) || 0));
  const pattern = useMemo(() => buildSchedule(granted, count, months, start), [granted, count, months, start]);
  const effectiveRows = customizing ? rows : pattern;

  const scheduled = effectiveRows.reduce((sum, row) => sum + (Number(row.shares) || 0), 0);
  const balanced = granted > 0 && Math.abs(scheduled - granted) <= 0.5;

  const fetchPrice = async () => {
    if (!form.instrumentId || !form.grantDate) return;
    setFetchingPrice(true);
    try {
      const res = await fetch(`/api/quote?instrument=${encodeURIComponent(form.instrumentId)}&date=${form.grantDate}`);
      const data = await res.json();
      if (data.price) {
        setForm((p) => ({ ...p, vestPrice: String(Number(data.price).toFixed(instrument?.currency === "JPY" ? 0 : 2)) }));
        setPriceHint(`Closing price from ${data.priceDate}`);
      } else {
        setPriceHint("No price found for that date — enter it by hand.");
      }
    } catch {
      setPriceHint(null);
    } finally {
      setFetchingPrice(false);
    }
  };

  const problems = useMemo(() => {
    const list: string[] = [];
    if (!form.label.trim()) list.push("Give the grant an identifier");
    if (!form.instrumentId) list.push("Choose the company");
    if (!form.grantDate) list.push(mode === "bulk" ? "Enter an approximate vesting date" : "Enter the grant date");
    if (granted <= 0) list.push(mode === "bulk" ? "Enter the total shares vested" : "Enter the number of shares granted");

    if (mode === "bulk") {
      if (!(Number(form.vestPrice) > 0)) list.push("Enter the price per share at vesting — or use Fetch");
      if (withheld >= granted && granted > 0) list.push("Shares withheld can't be the whole amount or more");
    } else {
      if (effectiveRows.length === 0) list.push("Add at least one vesting tranche");
      else if (!balanced) list.push(`Schedule totals ${formatShares(scheduled)} of ${formatShares(granted)} shares`);
    }
    return list;
  }, [form, granted, withheld, effectiveRows, balanced, scheduled, mode]);

  const submit = async () => {
    if (mode === "bulk") {
      const vestPriceNum = Number(form.vestPrice) || 0;
      const currency = instrument?.currency ?? "USD";

      const done = await run(
        async (send) => {
          // Resolve the FX rate for the vest date; fall back to today's live
          // rate if the history isn't available — an approximation in keeping
          // with the rest of this entry, which is itself an approximation.
          let fxRate = 1;
          if (currency !== "SGD") {
            try {
              const res = await fetch(
                `/api/quote?instrument=${encodeURIComponent(form.instrumentId)}&date=${form.grantDate}`,
              );
              const data = await res.json();
              fxRate = data.fxRate ?? market?.fx[currency] ?? 1;
            } catch {
              fxRate = market?.fx[currency] ?? 1;
            }
          }

          const grant = await send<RsuGrant>("/api/grants", "POST", {
            label: form.label.trim(),
            instrumentId: form.instrumentId,
            platform: form.platform.trim() || undefined,
            grantDate: form.grantDate,
            sharesGranted: granted,
            grantPrice: vestPriceNum,
            note: form.note || undefined,
            vestingSchedule: [{ date: form.grantDate, shares: granted }],
          });

          await send("/api/transactions", "POST", {
            type: "RSU_VEST",
            date: form.grantDate,
            instrumentId: form.instrumentId,
            quantity: granted,
            price: vestPriceNum,
            currency,
            fxRate,
            fee: 0,
            grantId: grant.id,
            note: "Added as already-vested — exact history unknown.",
          });

          if (withheld > 0) {
            await send("/api/transactions", "POST", {
              type: "TAX_WITHHOLDING",
              date: form.grantDate,
              instrumentId: form.instrumentId,
              quantity: withheld,
              price: vestPriceNum,
              currency,
              fxRate,
              fee: 0,
              grantId: grant.id,
            });
          }

          return grant;
        },
        // A new grant gets the full-screen celebration instead of a toast.
        {},
      );
      if (done) {
        onClose();
        setCelebrate(`Added ${form.label.trim() || "a grant"} with ${formatShares(granted)} shares`);
      }
      return;
    }

    const vestingSchedule: VestEvent[] = effectiveRows.map((row) => ({ date: row.date, shares: Number(row.shares) || 0 }));
    const payload = {
      label: form.label.trim(),
      instrumentId: form.instrumentId,
      platform: form.platform.trim() || undefined,
      grantDate: form.grantDate,
      sharesGranted: granted,
      grantPrice: Number(form.grantPrice) || 0,
      note: form.note || undefined,
      vestingSchedule,
    };
    const done = await run(
      (send) => (editing ? send(`/api/grants/${editing.id}`, "PATCH", payload) : send("/api/grants", "POST", payload)),
      { success: editing ? "Grant updated" : undefined },
    );
    if (done) {
      onClose();
      if (!editing) setCelebrate(`Added ${payload.label} with ${formatShares(granted)} shares`);
    }
  };

  const bulk = mode === "bulk";

  return (
    <>
    {celebrate && <Celebration summary={celebrate} messages={GRANT_MESSAGES} onClose={() => setCelebrate(null)} />}
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Edit grant" : bulk ? "Add already-vested RSUs" : "Add an equity grant"}
      description={
        bulk
          ? "For equity that's already fully vested, when the exact grant date and tranche history aren't something you remember. One approximate date stands in for the whole thing."
          : "Unvested shares live on this schedule and stay out of portfolio value. They only become holdings once you record the vest."
      }
      width={680}
      footer={
        <>
          <p className="mr-auto text-[11.5px] text-ink-4">{problems[0] ?? "Ready to save."}</p>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={problems.length > 0 || pending}
          >
            {pending ? "Saving…" : editing ? "Save changes" : bulk ? "Add vested shares" : "Add grant"}
          </button>
        </>
      }
    >
      {!editing && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border border-line bg-white/[0.015] px-3.5 py-3">
          <div className="min-w-0 flex-1 basis-[240px]">
            <p className="text-[12.5px] font-medium text-ink">
              {bulk ? "Already fully vested" : "I know the vesting schedule"}
            </p>
            <p className="mt-0.5 text-[12px] text-ink-2">
              {bulk
                ? "One approximate date. We'll record the vest for you — no separate step needed."
                : "Exact grant date and tranche dates, for equity still partly unvested."}
            </p>
          </div>
          <Segmented
            label="Entry mode"
            value={mode}
            onChange={changeMode}
            options={[
              { key: "detailed", label: "Detailed" },
              { key: "bulk", label: "Already vested" },
            ]}
          />
        </div>
      )}

      <FormSection title="Grant">
        <FormGrid columns={3}>
          <Field label="Grant identifier" hint={bulk ? "Anything that helps you recognise it later." : undefined}>
            <input
              className="input"
              placeholder={bulk ? "Pre-2024 RSUs" : "RSU-2026-0415"}
              value={form.label}
              onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
            />
          </Field>
          <Field label="Company">
            <InstrumentPicker
              instruments={instruments}
              value={form.instrumentId}
              onChange={(id) => setForm((p) => ({ ...p, instrumentId: id }))}
              placeholder="Search company…"
            />
          </Field>
          <Field label="Equity platform" hint="Optional. Where the grant is administered.">
            <input
              className="input"
              placeholder="E*TRADE, Shareworks…"
              value={form.platform}
              onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value }))}
            />
          </Field>

          <Field
            label={bulk ? "Approximate vesting date" : "Grant date"}
            hint={bulk ? "Your best guess. Used for the grant and the vest alike." : undefined}
          >
            <input
              className="input"
              type="date"
              value={form.grantDate}
              onChange={(e) => {
                setPriceHint(null);
                setForm((p) => ({ ...p, grantDate: e.target.value }));
              }}
            />
          </Field>
          <Field label={bulk ? "Total shares (already vested)" : "Shares granted"}>
            <input
              className="input num-input"
              type="number"
              step="any"
              min="0"
              value={form.sharesGranted}
              onChange={(e) => setForm((p) => ({ ...p, sharesGranted: e.target.value }))}
            />
          </Field>
          {!bulk && (
            <Field label="Value per share at grant" hint="Optional. Used for reference only.">
              <input
                className="input num-input"
                type="number"
                step="any"
                min="0"
                value={form.grantPrice}
                onChange={(e) => setForm((p) => ({ ...p, grantPrice: e.target.value }))}
              />
            </Field>
          )}
        </FormGrid>
      </FormSection>

      <FormDivider />

      {bulk ? (
        <FormSection title="Already vested">
          <FormGrid columns={3}>
            <Field label="Price per share at vesting" hint={priceHint ?? "Leave blank and use Fetch for the closing price on that date."}>
              <div className="flex gap-2">
                <input
                  className="input num-input min-w-0 flex-1"
                  type="number"
                  step="any"
                  min="0"
                  value={form.vestPrice}
                  onChange={(e) => {
                    setPriceHint(null);
                    setForm((p) => ({ ...p, vestPrice: e.target.value }));
                  }}
                />
                <button
                  type="button"
                  className="btn shrink-0 px-2.5"
                  onClick={() => void fetchPrice()}
                  disabled={!form.instrumentId || !form.grantDate || fetchingPrice}
                  title="Fill in the closing price on this date"
                >
                  {fetchingPrice ? "…" : "Fetch"}
                </button>
              </div>
            </Field>
            <Field label="Shares withheld for tax" hint="Optional. Leave blank if you're not sure.">
              <input
                className="input num-input"
                type="number"
                step="any"
                min="0"
                value={form.sharesWithheld}
                onChange={(e) => setForm((p) => ({ ...p, sharesWithheld: e.target.value }))}
              />
            </Field>
          </FormGrid>

          {granted > 0 && (
            <p className="mt-3.5 text-[11.5px] leading-relaxed text-ink-4">
              Adds {formatShares(granted)} shares to your holdings
              {withheld > 0 ? ` (${formatShares(granted - withheld)} net of ${formatShares(withheld)} withheld)` : ""}
              , dated {shortDate(form.grantDate)}. No separate step to "record the vest" afterward.
            </p>
          )}
        </FormSection>
      ) : customizing ? (
        <FormSection title="Vesting schedule">
          <div className="mb-3 flex items-center justify-between gap-4">
            <p className="text-[11.5px] text-ink-4">
              {rows.length > 0 && (
                <span className={balanced ? "text-ink-3" : "text-s4"}>
                  {formatShares(scheduled)} of {formatShares(granted)} shares scheduled
                </span>
              )}
            </p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setCustomizing(false);
                setRows(pattern);
              }}
            >
              Use a regular pattern instead
            </button>
          </div>

          {rows.length > 0 && (
            <ul className="flex flex-col gap-2">
              {rows.map((row, index) => (
                <li key={index} className="flex flex-wrap items-center gap-2.5 sm:flex-nowrap sm:gap-3">
                  <span className="w-[22px] text-right text-[11.5px] text-ink-4">{index + 1}</span>
                  <input
                    className="input w-[160px]"
                    type="date"
                    value={row.date}
                    onChange={(e) =>
                      setRows((prev) => prev.map((r, i) => (i === index ? { ...r, date: e.target.value } : r)))
                    }
                  />
                  <input
                    className="input num-input w-[120px]"
                    type="number"
                    step="any"
                    min="0"
                    value={row.shares}
                    onChange={(e) =>
                      setRows((prev) => prev.map((r, i) => (i === index ? { ...r, shares: e.target.value } : r)))
                    }
                  />
                  <span className="text-[11.5px] text-ink-4">shares</span>
                  <button
                    type="button"
                    className="btn btn-ghost ml-auto h-7 w-7 px-0"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                    aria-label={`Remove tranche ${index + 1}`}
                  >
                    <Close />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            className="btn mt-3"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { date: addMonths(prev.at(-1)?.date ?? form.grantDate, 12), shares: "" },
              ])
            }
          >
            <Plus />
            Add tranche
          </button>
        </FormSection>
      ) : (
        <FormSection title="Vesting schedule">
          <FormGrid columns={3}>
            <Field label="Number of vests" hint="How many separate vesting events.">
              <input
                className="input num-input"
                type="number"
                min="1"
                value={tranches}
                onChange={(e) => setTranches(e.target.value)}
              />
            </Field>
            <Field label="Every">
              <select className="input" value={cadence} onChange={(e) => setCadence(e.target.value)}>
                <option value="1">Month</option>
                <option value="3">Quarter</option>
                <option value="6">6 months</option>
                <option value="12">Year</option>
              </select>
            </Field>
            <Field label="First vest">
              <input className="input" type="date" value={firstVest} onChange={(e) => setFirstVest(e.target.value)} />
            </Field>
          </FormGrid>

          {effectiveRows.length > 0 && (
            <div className="mt-4 rounded-lg border border-line bg-white/[0.015] p-3.5">
              <p className="text-[12px] text-ink-2">
                {effectiveRows.length === 1
                  ? `${formatShares(granted)} shares vesting on ${shortDate(effectiveRows[0].date)}.`
                  : `${effectiveRows.length} vests of about ${formatShares(Number(effectiveRows[0].shares))} shares each, every ${
                      CADENCE_LABELS[cadence] ?? "period"
                    }, starting ${shortDate(effectiveRows[0].date)}.`}
              </p>
              <ul className="mt-2.5 flex flex-col gap-1 border-t border-line-faint pt-2.5">
                {effectiveRows.map((row, index) => (
                  <li key={index} className="flex items-baseline justify-between text-[11.5px]">
                    <span className="text-ink-3">{shortDate(row.date)}</span>
                    <span className="tnum text-ink-2">{formatShares(Number(row.shares) || 0)} shares</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            className="btn btn-ghost -ml-2.5 mt-3"
            onClick={() => {
              // Seed the editable rows from whatever pattern is on screen —
              // with shares granted not filled in yet, that's simply an empty
              // list, and "Add tranche" takes it from there. Never gated: if
              // someone's instinct is to go straight to entering tranches by
              // hand, that should work immediately, not after a detour
              // through a field they may not even want to use.
              setRows(pattern);
              setCustomizing(true);
            }}
          >
            Customize individual tranches
          </button>
        </FormSection>
      )}

      <FormDivider />

      <Field label="Note" hint="Optional.">
        <textarea
          className="input"
          rows={2}
          value={form.note}
          onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
          placeholder={bulk ? "From a previous employer, exact dates lost…" : "New hire grant, annual refresh, promotion award…"}
        />
      </Field>
    </Modal>
    </>
  );
}
