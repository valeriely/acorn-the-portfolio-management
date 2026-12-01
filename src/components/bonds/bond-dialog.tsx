"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BOND_MESSAGES, Celebration } from "@/components/celebration";
import { useAction } from "@/components/data-context";
import { describedBy, Field, FormDivider, FormGrid, FormSection } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { daysBetween, DAYS_PER_YEAR, DEFAULT_DENOMINATION, defaultNickname, todayIso, ytmFrom, type Bond } from "@/lib/bonds";
import { isinProblem, normalizeIsin } from "@/lib/bond-lookup/isin";
import type { LookupResult } from "@/lib/bond-lookup";
import { shortDate } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { amount, rate } from "./format";

const CURRENCIES: Currency[] = ["SGD", "USD", "HKD", "EUR", "GBP", "JPY", "AUD"];
/** A little longer than the server's own 8-second limit, so its answer wins. */
const CLIENT_TIMEOUT_MS = 10_000;

interface FormState {
  isin: string;
  /** The nickname; optional. */
  code: string;
  issuer: string;
  currency: string;
  quantity: string;
  /** Typed as a percentage: "3.9" means 3.9%. */
  couponPct: string;
  pricePaid: string;
  denomination: string;
  purchaseDate: string;
  maturityDate: string;
  couponFrequency: "1" | "2";
  callable: boolean | null;
  nextCallDate: string | null;
  lookupSource: string | null;
}

type Key = keyof FormState;
type Errors = Partial<Record<Key, string>>;

/** Order of the fields on screen: the first invalid one gets focus on submit. */
const FIELD_ORDER: Key[] = [
  "isin",
  "code",
  "issuer",
  "currency",
  "quantity",
  "pricePaid",
  "denomination",
  "couponPct",
  "couponFrequency",
  "purchaseDate",
  "maturityDate",
];

/** Filled by a lookup, and read-only until "Edit". */
const LOOKED_UP: Key[] = ["issuer", "currency", "couponPct", "couponFrequency", "maturityDate", "denomination"];

const fieldId = (key: Key) => `bond-${key}`;

const empty = (): FormState => ({
  isin: "",
  code: "",
  issuer: "",
  currency: "SGD",
  quantity: "",
  couponPct: "",
  pricePaid: "",
  denomination: String(DEFAULT_DENOMINATION),
  purchaseDate: todayIso(),
  maturityDate: "",
  couponFrequency: "2",
  callable: null,
  nextCallDate: null,
  lookupSource: null,
});

/** Undo the float noise of ×100 (0.039 × 100 = 3.9000000000000004). */
const asPercent = (decimal: number) => String(Number((decimal * 100).toPrecision(12)));

function fromBond(bond: Bond): FormState {
  return {
    isin: bond.isin ?? "",
    code: bond.code,
    issuer: bond.issuer,
    currency: bond.currency,
    quantity: String(bond.quantity),
    couponPct: asPercent(bond.couponRate),
    pricePaid: String(bond.pricePaid),
    denomination: String(bond.denomination),
    purchaseDate: bond.purchaseDate,
    maturityDate: bond.maturityDate,
    couponFrequency: bond.couponFrequency === 1 ? "1" : "2",
    callable: bond.callable,
    nextCallDate: bond.nextCallDate,
    lookupSource: bond.lookupSource,
  };
}

const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(/,/g, "")));
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The same rules the server applies, in the form's words. */
function validate(form: FormState, bonds: Bond[], today: string, existing?: Bond): Errors {
  const errors: Errors = {};
  const others = bonds.filter((b) => b.id !== existing?.id);

  const isin = normalizeIsin(form.isin);
  const isinError = isinProblem(isin);
  if (isinError) errors.isin = isinError;
  else if (isin) {
    const twin = others.find((b) => b.isin === isin);
    if (twin) errors.isin = `You already have this ISIN, as ${twin.code}`;
  }

  const code = form.code.trim();
  if (code.length > 24) errors.code = "Give the bond a short nickname, like CAPL-31";
  else if (code && others.some((b) => b.code.toLowerCase() === code.toLowerCase())) errors.code = `You already have ${code}`;

  if (!form.issuer.trim()) errors.issuer = "Who issued it?";
  if (!/^[A-Z]{3}$/.test(form.currency)) errors.currency = "Pick a currency";

  const quantity = toNumber(form.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) errors.quantity = "A whole number, 1 or more";

  const coupon = toNumber(form.couponPct);
  if (!Number.isFinite(coupon) || coupon < 0 || coupon > 20) errors.couponPct = "Between 0% and 20%";

  const price = toNumber(form.pricePaid);
  if (!Number.isFinite(price) || price <= 0) errors.pricePaid = "More than 0";

  const denomination = toNumber(form.denomination);
  if (!Number.isFinite(denomination) || denomination <= 0) errors.denomination = "More than 0, usually 1,000";

  if (!isDate(form.purchaseDate)) errors.purchaseDate = "When did you buy it?";
  else if (form.purchaseDate > today) errors.purchaseDate = "Can't be in the future";

  const unchanged = existing && existing.maturityDate === form.maturityDate;
  if (!isDate(form.maturityDate)) errors.maturityDate = "Pick the maturity date";
  else if (isDate(form.purchaseDate) && form.maturityDate <= form.purchaseDate)
    errors.maturityDate = "Must be after the purchase date";
  else if (!unchanged && form.maturityDate <= today) errors.maturityDate = "Must be in the future";
  return errors;
}

type LookupState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "found"; source: string }
  | { kind: "not_found" }
  | { kind: "error" };

export function BondDialog({
  open,
  bond,
  bonds,
  asOf,
  onClose,
}: {
  open: boolean;
  bond?: Bond;
  bonds: Bond[];
  asOf: string;
  onClose: () => void;
}) {
  const [form, setForm] = useState<FormState>(empty);
  /** Fields the person has typed in, and fields they have left: an error
   *  shows once both are true, or after "Add bond". */
  const [changed, setChanged] = useState<Partial<Record<Key, boolean>>>({});
  const [left, setLeft] = useState<Partial<Record<Key, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [lookup, setLookup] = useState<LookupState>({ kind: "idle" });
  const [locked, setLocked] = useState(false);
  const lookupAbort = useRef<AbortController | null>(null);
  const { run, pending } = useAction();
  // Set after a new bond is saved: the summary line to celebrate.
  const [celebrate, setCelebrate] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(bond ? fromBond(bond) : empty());
    setChanged({});
    setLeft({});
    setSubmitted(false);
    setLookup({ kind: "idle" });
    setLocked(false);
    return () => lookupAbort.current?.abort();
  }, [open, bond]);

  const set = <K extends Key>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setChanged((prev) => ({ ...prev, [key]: true }));
  };
  const leave = (key: Key) => setLeft((prev) => ({ ...prev, [key]: true }));

  const errors = useMemo(() => validate(form, bonds, asOf, bond), [form, bonds, asOf, bond]);
  const show = (key: Key) => (submitted || (changed[key] && left[key]) ? errors[key] : undefined);

  const nicknamePreview = useMemo(
    () =>
      form.issuer.trim() && isDate(form.maturityDate)
        ? defaultNickname(form.issuer, form.maturityDate, bonds.filter((b) => b.id !== bond?.id).map((b) => b.code))
        : "e.g. CAPL-31",
    [form.issuer, form.maturityDate, bonds, bond],
  );

  /* ------------------------------- lookup ------------------------------- */

  const runLookup = async () => {
    const isin = normalizeIsin(form.isin);
    const problem = isinProblem(isin) ?? (isin ? null : "Type an ISIN to look it up");
    if (problem) {
      setChanged((p) => ({ ...p, isin: true }));
      setLeft((p) => ({ ...p, isin: true }));
      if (!isin) setLookup({ kind: "idle" });
      return;
    }
    lookupAbort.current?.abort();
    const controller = new AbortController();
    lookupAbort.current = controller;
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    setLookup({ kind: "loading" });
    try {
      const res = await fetch(`/api/bonds/lookup?isin=${encodeURIComponent(isin)}`, { signal: controller.signal });
      const result = (await res.json()) as LookupResult;
      if (result.status === "found") {
        const t = result.terms;
        setForm((prev) => ({
          ...prev,
          isin,
          issuer: t.issuer,
          currency: CURRENCIES.includes(t.currency as Currency) ? t.currency : prev.currency,
          couponPct: asPercent(t.couponRate),
          couponFrequency: t.couponFrequency === 1 ? "1" : "2",
          maturityDate: t.maturityDate,
          denomination: String(t.denomination),
          callable: t.callable ?? null,
          nextCallDate: t.nextCallDate ?? null,
          lookupSource: t.source,
        }));
        setLocked(true);
        setLookup({ kind: "found", source: t.source });
      } else if (result.status === "not_found") {
        setLookup({ kind: "not_found" });
      } else {
        setLookup({ kind: "error" });
      }
    } catch {
      // Cancelled because the ISIN changed: say nothing. A timeout or a
      // network failure: say the lookup isn't available.
      if (lookupAbort.current === controller) setLookup({ kind: "error" });
    } finally {
      clearTimeout(timer);
    }
  };

  const onIsinChange = (value: string) => {
    // A different ISIN: the filled-in terms may no longer apply, so free them.
    const next = normalizeIsin(value);
    if (next !== normalizeIsin(form.isin) && lookup.kind !== "idle") {
      lookupAbort.current?.abort();
      lookupAbort.current = null;
      setLookup({ kind: "idle" });
      setLocked(false);
      setForm((prev) => ({ ...prev, lookupSource: null, callable: null, nextCallDate: null }));
    }
    set("isin", next);
  };

  const onIsinKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void runLookup();
    }
  };

  /* ------------------------------- preview ------------------------------- */

  const preview = useMemo(() => {
    const quantity = toNumber(form.quantity);
    const coupon = toNumber(form.couponPct) / 100;
    const price = toNumber(form.pricePaid);
    const face = toNumber(form.denomination);
    const ok = (k: Key) => !errors[k];
    const income = ok("quantity") && ok("denomination") && ok("couponPct") ? quantity * face * coupon : null;
    const years = isDate(form.maturityDate) ? daysBetween(asOf, form.maturityDate) / DAYS_PER_YEAR : NaN;
    const yieldValue =
      ok("couponPct") && ok("pricePaid") && ok("denomination") && years > 0 ? ytmFrom(face * coupon, price, years, face) : null;
    const back = ok("quantity") && ok("denomination") && isDate(form.maturityDate) ? quantity * face : null;
    return { income, yieldValue, back };
  }, [form, errors, asOf]);

  /* ------------------------------- submit ------------------------------- */

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const firstBad = FIELD_ORDER.find((k) => errors[k]);
    if (firstBad) {
      document.getElementById(fieldId(firstBad))?.focus();
      return;
    }
    const body = {
      isin: normalizeIsin(form.isin) || null,
      code: form.code.trim(),
      issuer: form.issuer.trim(),
      currency: form.currency,
      quantity: toNumber(form.quantity),
      couponRate: toNumber(form.couponPct) / 100,
      pricePaid: toNumber(form.pricePaid),
      denomination: toNumber(form.denomination),
      purchaseDate: form.purchaseDate,
      maturityDate: form.maturityDate,
      couponFrequency: Number(form.couponFrequency),
      callable: form.callable,
      nextCallDate: form.nextCallDate,
      lookupSource: form.lookupSource,
    };
    const saved = await run(
      (send) => (bond ? send<Bond>(`/api/bonds/${bond.id}`, "PATCH", body) : send<Bond>("/api/bonds", "POST", body)),
      { success: bond ? "Bond updated" : "Bond added" },
    );
    if (!saved) return;
    if (!bond) {
      const back = preview.back;
      setCelebrate(
        `${body.quantity} × ${body.code || body.issuer}` +
          (back !== null ? ` · ${amount(back, ccy)} back on ${shortDate(body.maturityDate)}` : ""),
      );
    }
    onClose();
  };

  /* -------------------------------- render -------------------------------- */

  const ccy = form.currency;
  const isLocked = (k: Key) => locked && LOOKED_UP.includes(k);
  const control = (k: Key, extra = "") =>
    `input max-sm:h-11 ${isLocked(k) ? "cursor-default bg-white/[0.02] text-ink-2" : ""} ${extra}`;
  /** Props every input shares: id, error wiring, read-only while locked. */
  const wire = (k: Key, hint?: unknown) => ({
    id: fieldId(k),
    "aria-invalid": Boolean(show(k)),
    "aria-describedby": describedBy(fieldId(k), { error: show(k), hint }),
    onBlur: () => leave(k),
  });

  const treasuryHint =
    ccy === "USD" && (form.lookupSource === "TreasuryDirect" || normalizeIsin(form.isin).startsWith("US912"))
      ? `Treasuries are quoted per US$100: a quote of 101.20 is 1,012.00 per US$${Number(form.denomination || 1000).toLocaleString("en-SG")} bond.`
      : undefined;
  const callableNote = form.callable
    ? form.nextCallDate
      ? `Callable from ${shortDate(form.nextCallDate)}. It may be repaid early.`
      : "Callable. It may be repaid early."
    : undefined;

  return (
    <>
    {celebrate && <Celebration summary={celebrate} messages={BOND_MESSAGES} onClose={() => setCelebrate(null)} />}
    <Modal
      open={open}
      onClose={onClose}
      title={bond ? `Edit ${bond.code}` : "Add a bond"}
      description="Prices are per bond, in the bond's own currency."
      width={680}
      footer={
        <>
          <button type="button" className="btn btn-ghost max-sm:h-11" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="submit" form="bond-form" className="btn btn-primary max-sm:h-11" disabled={pending}>
            {pending ? "Saving…" : bond ? "Save changes" : "Add bond"}
          </button>
        </>
      }
    >
      <form id="bond-form" onSubmit={(e) => void submit(e)} noValidate>
        <FormSection title="Bond">
          <FormGrid columns={3}>
            <Field
              id={fieldId("isin")}
              label="ISIN (optional)"
              span={2}
              hint="Look it up to fill in the terms. Singapore and US government bonds for now."
              error={show("isin")}
            >
              <div className="flex gap-2">
                <input
                  {...wire("isin", true)}
                  className="input mono min-w-0 flex-1 uppercase max-sm:h-11"
                  value={form.isin}
                  onChange={(e) => onIsinChange(e.target.value)}
                  onKeyDown={onIsinKey}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={16}
                  placeholder="SG7U32949426"
                />
                <button
                  type="button"
                  onClick={() => void runLookup()}
                  disabled={lookup.kind === "loading" || !form.isin}
                  aria-busy={lookup.kind === "loading"}
                  className="btn shrink-0 rounded-full px-4 max-sm:h-11"
                >
                  {lookup.kind === "loading" && <span className="spinner" aria-hidden="true" />}
                  {lookup.kind === "loading" ? "Looking up" : "Look up"}
                </button>
              </div>
            </Field>
            <Field
              id={fieldId("code")}
              label="Nickname (optional)"
              hint={`Left empty: ${nicknamePreview}`}
              error={show("code")}
            >
              <input
                {...wire("code", true)}
                className={control("code")}
                value={form.code}
                onChange={(e) => set("code", e.target.value)}
                placeholder={nicknamePreview}
                maxLength={30}
              />
            </Field>

            {/* Lookup status, announced as it changes. */}
            <div className="col-span-1 -mt-1 sm:col-span-3" role="status" aria-live="polite">
              {lookup.kind === "found" && (
                <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
                  <span>
                    Filled from <span className="text-ink">{lookup.source}</span>
                  </span>
                  {locked && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline sm:min-h-0"
                        onClick={() => setLocked(false)}
                      >
                        Edit
                      </button>
                    </>
                  )}
                </p>
              )}
              {lookup.kind === "not_found" && (
                <p className="text-[12.5px] text-ink-2">We couldn&rsquo;t find that ISIN. Enter the details below.</p>
              )}
              {lookup.kind === "error" && (
                <p className="text-[12.5px] text-ink-2">Lookup isn&rsquo;t available right now. Enter the details below.</p>
              )}
            </div>

            <Field id={fieldId("issuer")} label="Issuer" span={2} error={show("issuer")}>
              <input
                {...wire("issuer")}
                className={control("issuer")}
                value={form.issuer}
                readOnly={isLocked("issuer")}
                onChange={(e) => set("issuer", e.target.value)}
              />
            </Field>
            <Field id={fieldId("currency")} label="Currency" error={show("currency")}>
              <select
                {...wire("currency")}
                className={control("currency")}
                value={form.currency}
                disabled={isLocked("currency")}
                onChange={(e) => set("currency", e.target.value)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </FormGrid>
        </FormSection>

        <FormDivider />

        <FormSection title="Terms">
          <FormGrid columns={3}>
            <Field id={fieldId("quantity")} label="Number of bonds" error={show("quantity")}>
              <input
                {...wire("quantity")}
                className={control("quantity", "num-input")}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={form.quantity}
                onChange={(e) => set("quantity", e.target.value)}
              />
            </Field>
            <Field
              id={fieldId("pricePaid")}
              label={`Price paid per bond (${ccy})`}
              hint={treasuryHint}
              error={show("pricePaid")}
            >
              <input
                {...wire("pricePaid", treasuryHint)}
                className={control("pricePaid", "num-input")}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form.pricePaid}
                onChange={(e) => set("pricePaid", e.target.value)}
              />
            </Field>
            <Field
              id={fieldId("denomination")}
              label={`Denomination per bond (${ccy})`}
              hint="Face value of one bond"
              error={show("denomination")}
            >
              <input
                {...wire("denomination", true)}
                className={control("denomination", "num-input")}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form.denomination}
                readOnly={isLocked("denomination")}
                onChange={(e) => set("denomination", e.target.value)}
              />
            </Field>

            <Field id={fieldId("couponPct")} label="Coupon rate (% a year)" error={show("couponPct")}>
              <input
                {...wire("couponPct")}
                className={control("couponPct", "num-input")}
                type="number"
                inputMode="decimal"
                min="0"
                max="20"
                step="any"
                value={form.couponPct}
                readOnly={isLocked("couponPct")}
                onChange={(e) => set("couponPct", e.target.value)}
              />
            </Field>
            <Field id={fieldId("couponFrequency")} label="Coupons paid">
              <select
                {...wire("couponFrequency")}
                className={control("couponFrequency")}
                value={form.couponFrequency}
                disabled={isLocked("couponFrequency")}
                onChange={(e) => set("couponFrequency", e.target.value as "1" | "2")}
              >
                <option value="2">Twice a year</option>
                <option value="1">Once a year</option>
              </select>
            </Field>
            <Field id={fieldId("purchaseDate")} label="Purchase date" error={show("purchaseDate")}>
              <input
                {...wire("purchaseDate")}
                className={control("purchaseDate")}
                type="date"
                max={asOf}
                value={form.purchaseDate}
                onChange={(e) => set("purchaseDate", e.target.value)}
              />
            </Field>

            <Field id={fieldId("maturityDate")} label="Maturity date" hint={callableNote} error={show("maturityDate")}>
              <input
                {...wire("maturityDate", callableNote)}
                className={control("maturityDate")}
                type="date"
                value={form.maturityDate}
                readOnly={isLocked("maturityDate")}
                onChange={(e) => set("maturityDate", e.target.value)}
              />
            </Field>
          </FormGrid>
        </FormSection>

        <div
          className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3.5 sm:grid-cols-3"
          aria-live="polite"
        >
          <div>
            <p className="text-[12px] text-ink-2">Income a year</p>
            <p className="tnum mt-1 text-[16px] font-medium text-ink">
              {preview.income === null ? "—" : amount(preview.income, ccy, 2)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-ink-2">Yield to maturity</p>
            <p className="tnum mt-1 text-[16px] font-medium text-bond-ytm">{rate(preview.yieldValue)}</p>
          </div>
          <div>
            <p className="text-[12px] text-ink-2">Back at maturity</p>
            <p className="tnum mt-1 text-[16px] font-medium text-ink">
              {preview.back === null ? "—" : amount(preview.back, ccy)}
            </p>
            {preview.back !== null && <p className="mt-0.5 text-[12px] text-ink-2">on {shortDate(form.maturityDate)}</p>}
          </div>
        </div>
      </form>
    </Modal>
    </>
  );
}
