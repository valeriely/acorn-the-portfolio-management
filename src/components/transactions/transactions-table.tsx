"use client";

import Link from "next/link";
import { useState } from "react";
import { useBondDialog } from "@/components/bonds/bond-dialog-provider";
import { useAction, usePortfolio } from "@/components/data-context";
import { ConfirmDialog } from "@/components/ui/modal";
import { Pencil, Trash } from "@/components/ui/icons";
import { Tag, Ticker } from "@/components/ui/primitives";
import {
  currencySymbol,
  currencyTone,
  money,
  price as formatPrice,
  shares as formatShares,
  shortDate,
  TX_LABELS,
} from "@/lib/format";
import type { Bond, Transaction } from "@/lib/types";
import { useTransactionDialog } from "./transaction-dialog";

/** Which direction a type pushes the position — the one thing to read at a glance. */
const TONE: Record<string, string> = {
  BUY: "text-pos",
  RSU_VEST: "text-pos",
  SELL: "text-neg",
  TAX_WITHHOLDING: "text-neg",
  DIVIDEND: "text-ink-2",
  SPLIT: "text-ink-2",
  FEE: "text-ink-2",
};

function signedQuantity(tx: Transaction) {
  if (tx.type === "SPLIT") return `× ${tx.splitRatio ?? 1}`;
  if (tx.type === "FEE") return "—";
  if (tx.type === "SELL" || tx.type === "TAX_WITHHOLDING") return `−${formatShares(tx.quantity)}`;
  if (tx.type === "BUY" || tx.type === "RSU_VEST") return `+${formatShares(tx.quantity)}`;
  return formatShares(tx.quantity);
}

/**
 * The SGD value of a transaction, signed by its direction: positive when value
 * comes to you, negative when it leaves. An RSU vest is share-settled — nothing
 * is paid for it — so it counts as value received, not as money spent; the
 * shares surrendered to cover tax are the matching outflow.
 */
export function amountLocal(tx: Transaction) {
  const gross = tx.quantity * tx.price;
  switch (tx.type) {
    case "BUY":
      return -(gross + tx.fee);
    case "RSU_VEST":
      return gross - tx.fee;
    case "SELL":
      return gross - tx.fee;
    case "DIVIDEND":
      return gross - tx.fee - (tx.tax ?? 0);
    case "TAX_WITHHOLDING":
      return -gross;
    case "FEE":
      return -(tx.price + tx.fee);
    default:
      return 0;
  }
}

/** The same amount in SGD, at the exchange rate on the transaction date. */
export function amountSGD(tx: Transaction) {
  return amountLocal(tx) * tx.fxRate;
}

/** A bond purchase, as money out in the bond's currency. */
export function bondAmountLocal(bond: Bond) {
  return -bond.pricePaid * bond.quantity;
}

/**
 * The same in SGD. Bonds don't store the exchange rate on the day they were
 * bought, so a foreign bond uses today's rate and is shown as approximate.
 */
export function bondAmountSGD(bond: Bond, fx: Record<string, number> | undefined) {
  const rate = bond.currency === "SGD" ? 1 : fx?.[bond.currency] ?? 1;
  return bondAmountLocal(bond) * rate;
}

type Row = { kind: "tx"; date: string; tx: Transaction } | { kind: "bond"; date: string; bond: Bond };

export function TransactionsTable({
  transactions,
  bonds = [],
  showInstrument = true,
  emptyMessage = "No transactions recorded yet.",
}: {
  transactions: Transaction[];
  /** Bond purchases to list alongside, newest first by purchase date. */
  bonds?: Bond[];
  showInstrument?: boolean;
  emptyMessage?: string;
}) {
  const { instrument, market } = usePortfolio();
  const { openEdit } = useTransactionDialog();
  const bondDialog = useBondDialog();
  const { run, pending } = useAction();
  const [confirming, setConfirming] = useState<Transaction | null>(null);
  const [confirmingBond, setConfirmingBond] = useState<Bond | null>(null);

  // Transactions arrive already in order; bonds slot in by date. A stable sort
  // keeps same-day transactions as they were.
  const rows: Row[] = [
    ...transactions.map((tx) => ({ kind: "tx" as const, date: tx.date, tx })),
    ...bonds.map((bond) => ({ kind: "bond" as const, date: bond.purchaseDate, bond })),
  ].sort((a, b) => (a.date === b.date ? 0 : a.date > b.date ? -1 : 1));

  if (rows.length === 0) {
    return <p className="px-5 py-12 text-center text-[12.5px] text-ink-4">{emptyMessage}</p>;
  }

  const removeBond = async () => {
    if (!confirmingBond) return;
    const done = await run((send) => send(`/api/bonds/${confirmingBond.id}`, "DELETE"), {
      success: `${confirmingBond.code} removed`,
    });
    if (done) setConfirmingBond(null);
  };

  const remove = async () => {
    if (!confirming) return;
    const done = await run((send) => send(`/api/transactions/${confirming.id}`, "DELETE"), {
      success: "Transaction deleted",
    });
    if (done) setConfirming(null);
  };

  return (
    <>
      <div className="overflow-x-auto">
        <table
          // Too many columns to squash: below this width it scrolls sideways
          // instead of crushing the instrument column.
          className={`grid-table table-fixed ${showInstrument ? "min-w-[1080px]" : "min-w-[860px]"}`}
        >
          <thead>
            <tr>
              <th className="w-[100px]">Date</th>
              <th className="w-[112px]">Type</th>
              {showInstrument ? <th>Instrument</th> : null}
              <th className="num w-[90px]">Quantity</th>
              <th className="num w-[88px]">Price</th>
              <th className="w-[64px]">Ccy</th>
              <th className="num w-[76px]">FX</th>
              <th className="num w-[76px]">Fees</th>
              <th className="num w-[124px]">Amount&nbsp;· Local</th>
              <th className="num w-[112px]">Amount&nbsp;· SGD</th>
              <th className="w-[62px]" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              if (row.kind === "bond") {
                return (
                  <BondRow
                    key={`bond-${row.bond.id}`}
                    bond={row.bond}
                    fx={market?.fx}
                    showInstrument={showInstrument}
                    onEdit={() => bondDialog.openEdit(row.bond)}
                    onDelete={() => setConfirmingBond(row.bond)}
                  />
                );
              }
              const tx = row.tx;
              const asset = instrument(tx.instrumentId);
              const amount = amountSGD(tx);
              const local = amountLocal(tx);
              return (
                <tr key={tx.id} className="row-hover group">
                  <td className="text-ink-2">{shortDate(tx.date)}</td>
                  <td>
                    <span className={`text-[12px] ${TONE[tx.type] ?? "text-ink-2"}`}>{TX_LABELS[tx.type]}</span>
                  </td>
                  {showInstrument && (
                    <td>
                      <span className="flex items-center gap-2">
                        <Ticker symbol={asset?.ticker ?? tx.instrumentId} />
                        <span className="max-w-[180px] truncate text-[12px] text-ink-3">{asset?.name}</span>
                      </span>
                    </td>
                  )}
                  <td className="num text-ink-2">{signedQuantity(tx)}</td>
                  <td className="num text-ink-2">
                    {tx.type === "SPLIT" ? "—" : formatPrice(tx.price, tx.currency)}
                  </td>
                  <td>
                    <Tag tone={currencyTone(tx.currency)}>{tx.currency}</Tag>
                  </td>
                  <td className="num text-[11.5px] text-ink-4">
                    {tx.currency === "SGD" ? "—" : tx.fxRate.toFixed(4)}
                  </td>
                  <td className="num text-[12px] text-ink-3">{tx.fee > 0 ? formatPrice(tx.fee, tx.currency) : "—"}</td>
                  <td className={`num text-[12.5px] ${local > 0 ? "text-pos" : local < 0 ? "text-ink-2" : "text-ink-4"}`}>
                    {Math.abs(local) < 0.005
                      ? "—"
                      : `${local > 0 ? "+" : "−"}${currencySymbol(tx.currency)}${money(Math.abs(local), tx.currency)}`}
                  </td>
                  <td className={`num ${amount > 0 ? "text-pos" : amount < 0 ? "text-ink" : "text-ink-4"}`}>
                    {Math.abs(amount) < 0.005
                      ? "—"
                      : `${amount > 0 ? "+" : "−"}${money(Math.abs(amount), "SGD")}`}
                  </td>
                  <td>
                    {/* Always faintly visible — opacity-0 here would make editing
                        undiscoverable, not just understated. Hover/focus bring it
                        to full strength; the row stays quiet either way. */}
                    <span className="flex items-center justify-end gap-0.5 opacity-45 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        className="btn btn-ghost h-6 w-6 px-0"
                        onClick={() => openEdit(tx)}
                        aria-label={`Edit ${TX_LABELS[tx.type]} on ${shortDate(tx.date)}`}
                        title="Edit"
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-danger h-6 w-6 px-0"
                        onClick={() => setConfirming(tx)}
                        aria-label={`Delete ${TX_LABELS[tx.type]} on ${shortDate(tx.date)}`}
                        title="Delete"
                      >
                        <Trash />
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(confirmingBond)}
        onClose={() => setConfirmingBond(null)}
        onConfirm={() => void removeBond()}
        pending={pending}
        title={`Remove ${confirmingBond?.code ?? "this bond"}?`}
        body="It comes out of your bonds, ladder and income straight away. This can't be undone."
        confirmLabel="Remove bond"
      />

      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={() => void remove()}
        pending={pending}
        title="Delete this transaction?"
        body={
          confirming && (
            <>
              <p>
                {TX_LABELS[confirming.type]} of {formatShares(confirming.quantity)}{" "}
                {instrument(confirming.instrumentId)?.ticker} on {shortDate(confirming.date)}.
              </p>
              <p className="mt-2.5 text-ink-3">
                Every figure derived from it — quantity, average cost, profit and loss — will be recalculated. This
                cannot be undone.
              </p>
            </>
          )
        }
      />
    </>
  );
}

/** A bond purchase in the list: same columns as a transaction, opening the
 *  bond form to edit. */
function BondRow({
  bond,
  fx,
  showInstrument,
  onEdit,
  onDelete,
}: {
  bond: Bond;
  fx: Record<string, number> | undefined;
  showInstrument: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const local = bondAmountLocal(bond);
  const sgd = bondAmountSGD(bond, fx);
  const approx = bond.currency !== "SGD";
  return (
    <tr className="row-hover group">
      <td className="text-ink-2">{shortDate(bond.purchaseDate)}</td>
      <td>
        <span className="text-[12px] text-accent">Bond</span>
      </td>
      {showInstrument && (
        <td>
          <Link href="/bonds?view=stash" className="flex items-center gap-2">
            <Ticker symbol={bond.code} />
            <span className="max-w-[180px] truncate text-[12px] text-ink-3">{bond.issuer}</span>
          </Link>
        </td>
      )}
      <td className="num text-ink-2">+{formatShares(bond.quantity)}</td>
      <td className="num text-ink-2">{formatPrice(bond.pricePaid, bond.currency)}</td>
      <td>
        <Tag tone={currencyTone(bond.currency)}>{bond.currency}</Tag>
      </td>
      <td className="num text-[11.5px] text-ink-4">—</td>
      <td className="num text-[12px] text-ink-3">—</td>
      <td className="num text-[12.5px] text-ink-2">
        −{currencySymbol(bond.currency)}
        {money(Math.abs(local), bond.currency)}
      </td>
      <td className="num text-ink" title={approx ? "At today's exchange rate" : undefined}>
        {approx ? "≈ " : ""}−{money(Math.abs(sgd), "SGD")}
      </td>
      <td>
        <span className="flex items-center justify-end gap-0.5 opacity-45 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            className="btn btn-ghost h-6 w-6 px-0"
            onClick={onEdit}
            aria-label={`Edit bond ${bond.code}`}
            title="Edit"
          >
            <Pencil />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-danger h-6 w-6 px-0"
            onClick={onDelete}
            aria-label={`Remove bond ${bond.code}`}
            title="Remove"
          >
            <Trash />
          </button>
        </span>
      </td>
    </tr>
  );
}
