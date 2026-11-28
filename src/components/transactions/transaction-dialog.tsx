"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAction, usePortfolio } from "@/components/data-context";
import { InstrumentDialog } from "@/components/holdings/instrument-dialog";
import { Field, FormDivider, FormGrid, FormSection } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { money, TX_LABELS } from "@/lib/format";
import type { Currency, Transaction, TxType } from "@/lib/types";

/* ---------------------------------------------------------------------------
   The transaction dialog
   ---------------------------------------------------------------------------
   One form covers every transaction type. Which fields appear, and what they
   are called, is driven by the type — an RSU vest asks for fair market value
   and a grant, a split asks only for a ratio. The alternative, seven separate
   forms, would drift apart the first time one of them changed.
--------------------------------------------------------------------------- */

const CURRENCIES: Currency[] = ["SGD", "USD", "HKD", "EUR", "GBP", "JPY", "AUD"];

const TYPE_ORDER: TxType[] = ["BUY", "SELL", "DIVIDEND", "RSU_VEST", "TAX_WITHHOLDING", "SPLIT", "FEE"];

interface Shape {
  quantity?: string;
  price?: string;
  fee?: boolean;
  tax?: string;
  split?: boolean;
  /** Grant link is required to submit — used for RSU vests and withholding. */
  grant?: boolean;
  /** Grant link is offered but not required — used for sales, so a specific
   *  batch can be tagged without forcing it when it's genuinely unknown or
   *  mixed across grants. */
  grantOptional?: boolean;
  blurb: string;
}

const SHAPES: Record<TxType, Shape> = {
  BUY: {
    quantity: "Quantity",
    price: "Price per share",
    fee: true,
    blurb: "Adds shares and raises the cost basis of the holding.",
  },
  SELL: {
    quantity: "Quantity",
    price: "Price per share",
    fee: true,
    grantOptional: true,
    blurb: "Releases cost basis at the weighted-average price and books the realised gain or loss.",
  },
  DIVIDEND: {
    quantity: "Shares held",
    price: "Dividend per share",
    tax: "Tax withheld",
    fee: true,
    blurb: "Recorded as income. It does not change your share count or cost basis.",
  },
  RSU_VEST: {
    quantity: "Shares vested",
    price: "Fair market value per share",
    fee: true,
    grant: true,
    blurb: "Vested shares enter your holdings with the vesting-day value as their cost basis.",
  },
  TAX_WITHHOLDING: {
    quantity: "Shares withheld",
    price: "Fair market value per share",
    grant: true,
    blurb: "Shares surrendered to cover tax. They leave the position at the same value they arrived.",
  },
  SPLIT: {
    split: true,
    blurb: "Multiplies your share count and divides the average price. Total cost basis is unchanged.",
  },
  FEE: {
    price: "Amount",
    blurb: "A standalone cost or adjustment attributed to this holding.",
  },
};

interface FormState {
  type: TxType;
  date: string;
  instrumentId: string;
  quantity: string;
  price: string;
  currency: string;
  fxRate: string;
  fee: string;
  tax: string;
  splitRatio: string;
  grantId: string;
  note: string;
}

const today = () => new Date().toISOString().slice(0, 10);

const emptyForm = (): FormState => ({
  type: "BUY",
  date: today(),
  instrumentId: "",
  quantity: "",
  price: "",
  currency: "USD",
  fxRate: "",
  fee: "0",
  tax: "",
  splitRatio: "",
  grantId: "",
  note: "",
});

const fromTransaction = (tx: Transaction): FormState => ({
  type: tx.type,
  date: tx.date,
  instrumentId: tx.instrumentId,
  quantity: String(tx.quantity ?? ""),
  price: String(tx.price ?? ""),
  currency: tx.currency,
  fxRate: String(tx.fxRate ?? ""),
  fee: String(tx.fee ?? 0),
  tax: tx.tax === undefined ? "" : String(tx.tax),
  splitRatio: tx.splitRatio === undefined ? "" : String(tx.splitRatio),
  grantId: tx.grantId ?? "",
  note: tx.note ?? "",
});

/* ------------------------------- the provider ------------------------------ */

interface DialogApi {
  openNew: (defaults?: Partial<Pick<FormState, "type" | "instrumentId" | "grantId" | "date" | "quantity">>) => void;
  openEdit: (transaction: Transaction) => void;
}

const DialogContext = createContext<DialogApi | null>(null);

export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [seed, setSeed] = useState<Partial<FormState>>({});

  const api = useMemo<DialogApi>(
    () => ({
      openNew: (defaults = {}) => {
        setEditing(null);
        setSeed(defaults);
        setOpen(true);
      },
      openEdit: (transaction) => {
        setEditing(transaction);
        setSeed({});
        setOpen(true);
      },
    }),
    [],
  );

  return (
    <DialogContext.Provider value={api}>
      {children}
      <TransactionDialog open={open} onClose={() => setOpen(false)} editing={editing} seed={seed} />
    </DialogContext.Provider>
  );
}

export function useTransactionDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("useTransactionDialog must be used inside TransactionDialogProvider");
  return ctx;
}

/* --------------------------------- the form -------------------------------- */

function TransactionDialog({
  open,
  onClose,
  editing,
  seed,
}: {
  open: boolean;
  onClose: () => void;
  editing: Transaction | null;
  seed: Partial<FormState>;
}) {
  const { store, market } = usePortfolio();
  const { run, pending } = useAction();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [instrumentDialog, setInstrumentDialog] = useState(false);
  const [autofilling, setAutofilling] = useState(false);
  const [autofilled, setAutofilled] = useState<string | null>(null);

  const instruments = store?.instruments ?? [];
  const grants = store?.grants ?? [];

  useEffect(() => {
    if (!open) return;
    setAutofilled(null);
    if (editing) {
      setForm(fromTransaction(editing));
      return;
    }
    const base = emptyForm();
    const next = { ...base, ...seed };
    if (!next.instrumentId) next.instrumentId = instruments[0]?.id ?? "";
    setForm(next);

    // A seed carrying its own date — a "Record vest" click against a specific
    // tranche, say — already tells us everything needed to look the price up.
    // Fetch it immediately rather than making the person click Fetch for a
    // value the app could already see. (Using `next` directly, not `form`
    // state, sidesteps any race with the state update above landing.)
    if (seed.date && next.instrumentId) {
      setAutofilling(true);
      fetch(`/api/quote?instrument=${encodeURIComponent(next.instrumentId)}&date=${next.date}`)
        .then((res) => res.json())
        .then((data) => {
          setForm((prev) => ({
            ...prev,
            price: data.price ? String(Number(data.price).toFixed(prev.currency === "JPY" ? 0 : 2)) : prev.price,
            fxRate: data.fxRate ? String(Number(data.fxRate).toFixed(4)) : prev.fxRate,
          }));
          setAutofilled(data.priceDate ? `Closing price from ${data.priceDate}` : null);
        })
        .catch(() => setAutofilled(null))
        .finally(() => setAutofilling(false));
    }
    // `seed` and the lists are read only when the dialog opens; re-reading them
    // on every change would stomp on what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const instrument = instruments.find((i) => i.id === form.instrumentId);
  const shape = SHAPES[form.type];

  // Dividends are the one type where every number is already public: how many
  // shares are held, and what the company last actually paid per share. Fill
  // them in the moment DIVIDEND is picked (or the instrument changes while it
  // is), rather than making someone look up their own holding and a payout
  // history that is already sitting in the dividend forecast.
  useEffect(() => {
    if (!open || editing) return;
    if (form.type !== "DIVIDEND" || !form.instrumentId) return;
    let cancelled = false;
    const instrumentId = form.instrumentId;
    setAutofilling(true);
    fetch(`/api/dividend-lookup?instrument=${encodeURIComponent(instrumentId)}`)
      .then((res) => res.json())
      .then(async (data) => {
        if (cancelled) return;
        let fxRate: number | null = null;
        if (data.lastDate) {
          const quote = await fetch(
            `/api/quote?instrument=${encodeURIComponent(instrumentId)}&date=${data.lastDate}`,
          ).then((res) => res.json());
          fxRate = quote.fxRate ?? null;
        }
        if (cancelled) return;
        setForm((prev) => {
          if (prev.instrumentId !== instrumentId || prev.type !== "DIVIDEND") return prev;
          return {
            ...prev,
            quantity: data.quantity ? String(data.quantity) : prev.quantity,
            price: data.lastAmount != null ? String(data.lastAmount) : prev.price,
            date: data.lastDate ?? prev.date,
            fxRate: fxRate ? fxRate.toFixed(4) : prev.fxRate,
          };
        });
        setAutofilled(
          data.lastDate
            ? `Shares held and last public payout — ${data.lastAmount} per share on ${data.lastDate}`
            : data.quantity
              ? "Shares held filled in — no recent public dividend found for this one"
              : null,
        );
      })
      .catch(() => setAutofilled(null))
      .finally(() => {
        if (!cancelled) setAutofilling(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, editing, form.type, form.instrumentId]);

  // The instrument dictates the trading currency, and the live rate is the
  // sensible default for a same-day entry.
  useEffect(() => {
    if (!instrument) return;
    setForm((prev) => {
      if (prev.currency === instrument.currency) return prev;
      return { ...prev, currency: instrument.currency };
    });
  }, [instrument]);

  useEffect(() => {
    if (form.currency === "SGD") {
      if (form.fxRate !== "1") setForm((prev) => ({ ...prev, fxRate: "1" }));
      return;
    }
    if (form.fxRate === "" || form.fxRate === "1") {
      const live = market?.fx[form.currency];
      if (live) setForm((prev) => ({ ...prev, fxRate: live.toFixed(4) }));
    }
  }, [form.currency, form.fxRate, market]);

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setAutofilled(null);
  }, []);

  const autofill = async () => {
    if (!form.instrumentId || !form.date) return;
    setAutofilling(true);
    try {
      const res = await fetch(`/api/quote?instrument=${encodeURIComponent(form.instrumentId)}&date=${form.date}`);
      const data = await res.json();
      setForm((prev) => ({
        ...prev,
        price: data.price ? String(Number(data.price).toFixed(prev.currency === "JPY" ? 0 : 2)) : prev.price,
        fxRate: data.fxRate ? String(Number(data.fxRate).toFixed(4)) : prev.fxRate,
      }));
      setAutofilled(data.priceDate ? `Closing price from ${data.priceDate}` : null);
    } catch {
      setAutofilled(null);
    } finally {
      setAutofilling(false);
    }
  };

  const quantity = Number(form.quantity) || 0;
  const unitPrice = Number(form.price) || 0;
  const fee = Number(form.fee) || 0;
  const tax = Number(form.tax) || 0;
  const fx = Number(form.fxRate) || 0;

  const gross = form.type === "FEE" ? unitPrice : quantity * unitPrice;
  const net =
    form.type === "SELL"
      ? gross - fee
      : form.type === "DIVIDEND"
        ? gross - fee - tax
        : gross + fee;
  const netSGD = net * (fx || 1);

  const relevantGrants = grants.filter((g) => !form.instrumentId || g.instrumentId === form.instrumentId);

  const problems: string[] = [];
  if (!form.instrumentId) problems.push("Choose an instrument");
  if (!form.date) problems.push("Enter a date");
  if (shape.quantity && quantity <= 0) problems.push(`${shape.quantity} must be greater than zero`);
  if (shape.price && form.price === "") problems.push(`Enter the ${shape.price.toLowerCase()}`);
  if (shape.split && !(Number(form.splitRatio) > 0)) problems.push("Enter a split ratio");
  if (shape.grant && !form.grantId) problems.push("Link this to a grant");
  if (form.currency !== "SGD" && !(fx > 0)) problems.push("Enter an exchange rate");

  const submit = async () => {
    const payload: Record<string, unknown> = {
      type: form.type,
      date: form.date,
      instrumentId: form.instrumentId,
      quantity: shape.quantity ? quantity : form.type === "FEE" ? 1 : 0,
      price: shape.price ? unitPrice : 0,
      currency: form.currency,
      fxRate: form.currency === "SGD" ? 1 : fx,
      fee: shape.fee ? fee : 0,
      note: form.note || undefined,
    };
    if (shape.tax) payload.tax = form.tax === "" ? undefined : tax;
    if (shape.split) payload.splitRatio = Number(form.splitRatio);
    if (shape.grant) payload.grantId = form.grantId;
    if (shape.grantOptional) payload.grantId = form.grantId || undefined;

    const done = await run(
      (send) =>
        editing
          ? send(`/api/transactions/${editing.id}`, "PATCH", payload)
          : send("/api/transactions", "POST", payload),
      { success: editing ? "Transaction updated" : `${TX_LABELS[form.type]} recorded` },
    );
    if (done) onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? "Edit transaction" : "Record a transaction"}
        description={shape.blurb}
        width={660}
        footer={
          <>
            <p className="mr-auto text-[11.5px] text-ink-4">
              {problems.length > 0 ? problems[0] : "Transactions drive every figure in the dashboard."}
            </p>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={pending}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={submit}
              disabled={problems.length > 0 || pending}
            >
              {pending ? "Saving…" : editing ? "Save changes" : "Record transaction"}
            </button>
          </>
        }
      >
        <FormSection title="Transaction">
          <FormGrid columns={3}>
            <Field label="Type">
              <select className="input" value={form.type} onChange={(e) => set("type", e.target.value as TxType)}>
                {TYPE_ORDER.map((type) => (
                  <option key={type} value={type}>
                    {TX_LABELS[type]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input className="input" type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
            </Field>

            {shape.grant && (
              <Field label="Grant">
                <select className="input" value={form.grantId} onChange={(e) => set("grantId", e.target.value)}>
                  <option value="">Select…</option>
                  {relevantGrants.map((grant) => (
                    <option key={grant.id} value={grant.id}>
                      {grant.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {shape.grantOptional && relevantGrants.length > 0 && (
              <Field
                label="Which grant?"
                hint="Optional — tags these shares to a specific grant instead of leaving it to be estimated."
              >
                <select className="input" value={form.grantId} onChange={(e) => set("grantId", e.target.value)}>
                  <option value="">Not specified</option>
                  {relevantGrants.map((grant) => (
                    <option key={grant.id} value={grant.id}>
                      {grant.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Instrument" span={3}>
              <div className="flex gap-2">
                <select
                  className="input"
                  value={form.instrumentId}
                  onChange={(e) => set("instrumentId", e.target.value)}
                >
                  <option value="">Select…</option>
                  {instruments.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.ticker} — {i.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn shrink-0 px-2.5"
                  onClick={() => setInstrumentDialog(true)}
                  title="Add a new instrument"
                >
                  New
                </button>
              </div>
            </Field>
          </FormGrid>
        </FormSection>

        <FormDivider />

        <FormSection title="Amounts">
          <FormGrid columns={3}>
            {shape.quantity && (
              <Field label={shape.quantity}>
                <input
                  className="input num-input"
                  type="number"
                  step="any"
                  min="0"
                  value={form.quantity}
                  onChange={(e) => set("quantity", e.target.value)}
                />
              </Field>
            )}

            {shape.price && (
              <Field
                label={shape.price}
                hint={autofilled ?? undefined}
              >
                <div className="flex gap-2">
                  <input
                    className="input num-input"
                    type="number"
                    step="any"
                    min="0"
                    value={form.price}
                    onChange={(e) => set("price", e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn shrink-0 px-2.5"
                    onClick={() => void autofill()}
                    disabled={!form.instrumentId || !form.date || autofilling}
                    title="Fill in the closing price on this date"
                  >
                    {autofilling ? "…" : "Fetch"}
                  </button>
                </div>
              </Field>
            )}

            {shape.split && (
              <Field label="Split ratio" hint="New shares per old share. A 10-for-1 split is 10." span={2}>
                <input
                  className="input num-input"
                  type="number"
                  step="any"
                  min="0"
                  value={form.splitRatio}
                  onChange={(e) => set("splitRatio", e.target.value)}
                />
              </Field>
            )}

            <Field label="Currency">
              <select className="input" value={form.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Exchange rate"
              hint={form.currency === "SGD" ? "Base currency." : `1 ${form.currency} in SGD on this date.`}
            >
              <input
                className="input num-input"
                type="number"
                step="any"
                min="0"
                disabled={form.currency === "SGD"}
                value={form.fxRate}
                onChange={(e) => set("fxRate", e.target.value)}
              />
            </Field>

            {shape.fee && (
              <Field label="Fees" hint={`Commission and platform fees in ${form.currency}.`}>
                <input
                  className="input num-input"
                  type="number"
                  step="any"
                  min="0"
                  value={form.fee}
                  onChange={(e) => set("fee", e.target.value)}
                />
              </Field>
            )}

            {shape.tax && (
              <Field label={shape.tax} hint={`Cash tax withheld in ${form.currency}.`}>
                <input
                  className="input num-input"
                  type="number"
                  step="any"
                  min="0"
                  value={form.tax}
                  onChange={(e) => set("tax", e.target.value)}
                />
              </Field>
            )}
          </FormGrid>

          {(shape.price || shape.quantity) && !shape.split && (
            <div className="mt-4 flex items-center justify-between gap-6 rounded-lg border border-line bg-white/[0.015] px-3.5 py-2.5">
              <div className="flex items-baseline gap-5 text-[12px] text-ink-3">
                <span>
                  Gross{" "}
                  <span className="tnum ml-1 text-ink-2">
                    {money(gross, form.currency)} {form.currency}
                  </span>
                </span>
                {shape.fee && fee > 0 && (
                  <span>
                    Fees{" "}
                    <span className="tnum ml-1 text-ink-2">
                      {money(fee, form.currency)}
                    </span>
                  </span>
                )}
                {shape.tax && tax > 0 && (
                  <span>
                    Tax{" "}
                    <span className="tnum ml-1 text-ink-2">
                      {money(tax, form.currency)}
                    </span>
                  </span>
                )}
              </div>
              <div className="text-right">
                <p className="eyebrow">{form.type === "SELL" || form.type === "DIVIDEND" ? "Net proceeds" : "Net cost"}</p>
                <p className="tnum mt-0.5 text-[14px] font-medium text-ink">
                  S$ {money(netSGD)}
                </p>
              </div>
            </div>
          )}
        </FormSection>

        <FormDivider />

        <Field label="Note" hint="Optional. Anything you'll want to remember about this entry.">
          <textarea
            className="input"
            rows={2}
            value={form.note}
            onChange={(e) => set("note", e.target.value)}
            placeholder="Monthly contribution, rebalance, tax lot detail…"
          />
        </Field>
      </Modal>

      <InstrumentDialog
        open={instrumentDialog}
        onClose={() => setInstrumentDialog(false)}
        onCreated={(created) => setForm((prev) => ({ ...prev, instrumentId: created.id, currency: created.currency }))}
      />
    </>
  );
}
