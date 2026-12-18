"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TransactionsTable } from "@/components/transactions/transactions-table";
import { Check, Close, Pencil, Trash, Warning } from "@/components/ui/icons";
import { Delta, SummaryStat, Ticker } from "@/components/ui/primitives";
import { StackedBar } from "@/components/ui/stacked-bar";
import { money, relativeDays, shares as fmtShares, shortDate } from "@/lib/format";
import type { GrantSummary, Transaction } from "@/lib/types";

/* ---------------------------------------------------------------------------
   Pieces of the Employer equity page: overview bar, grant cards with progress
   rings, the fully-vested list, the vesting calendar and the grant drawer.
--------------------------------------------------------------------------- */

export const HELD = "var(--color-equity-held)";
export const SOLD = "var(--color-equity-sold)";
export const UNVESTED = "var(--color-equity-unvested)";

/** "S$ 48,509" (whole dollars) or with cents. */
export const sgd = (v: number, cents = false) => `S$ ${money(v, "SGD", { decimals: cents ? 2 : 0 })}`;
const fixMonth = (s: string) => s.replace("Sept", "Sep");
/** "15 Dec" */
export const dayMonth = (iso: string) =>
  fixMonth(new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
/** "Jun 2029" */
export const monthYear = (iso: string) =>
  fixMonth(new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }));
/** "In 16 days", "In 3 months" */
export const relCap = (iso: string) => {
  const r = relativeDays(iso);
  return r.charAt(0).toUpperCase() + r.slice(1);
};
const plural = (n: number, word: string) => `${fmtShares(n)} ${word}${n === 1 ? "" : "s"}`;

export interface GrantView {
  summary: GrantSummary;
  held: number;
  sold: number;
  soldEstimated: boolean;
  unvested: number;
  /** Vested share of the grant, 0–100. */
  vestedPct: number;
  heldValueSGD: number;
  proceedsSGD: number;
  next?: { date: string; shares: number };
  lastSaleDate?: string;
  /** A grant date with an impossible year, e.g. 0002. */
  badDate: boolean;
}

/* ------------------------------- overview -------------------------------- */

export function Overview({
  totalGranted,
  held,
  sold,
  unvested,
  heldValueSGD,
  proceedsSGD,
  realizedSGD,
  unvestedValueSGD,
  lastVestDate,
  priceNote,
}: {
  totalGranted: number;
  held: number;
  sold: number;
  unvested: number;
  heldValueSGD: number;
  proceedsSGD: number;
  realizedSGD: number;
  unvestedValueSGD: number;
  lastVestDate?: string;
  priceNote: string;
}) {
  const parts = [
    { key: "Held", n: held, color: HELD },
    { key: "Sold", n: sold, color: SOLD },
    { key: "Not vested yet", n: unvested, color: UNVESTED },
  ].filter((p) => p.n > 0);
  const total = parts.reduce((s, p) => s + p.n, 0) || 1;
  return (
    <section className="panel rounded-2xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Where your {fmtShares(totalGranted)} shares are</h2>
        <p className="text-[13px] text-ink-2">{priceNote}</p>
      </div>
      {/* Spell out the split, so it's clear each share is counted once:
          vested shares are either still held or sold, never both. */}
      <p className="tnum mt-1 text-[13px] text-ink-2">
        {fmtShares(held + sold)} vested so far ({fmtShares(held)} still held + {fmtShares(sold)} sold)
        {unvested > 0 && <>, {fmtShares(unvested)} still to vest</>}.
      </p>
      <div className="mt-4">
        <StackedBar
          label="Where your shares are"
          segments={parts.map((p) => ({ id: p.key, value: p.n, color: p.color, label: `${p.key}: ${plural(p.n, "share")}` }))}
        />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 min-[900px]:grid-cols-3">
        <Stat color={HELD} label="Held now" value={sgd(heldValueSGD)} note={`${plural(held, "vested share")} you still own`} />
        <Stat
          color={SOLD}
          label="Sold"
          value={sold > 0 ? sgd(proceedsSGD) : "—"}
          note={
            sold > 0 ? (
              <>
                {plural(sold, "vested share")} sold, <Delta value={realizedSGD} decimals={0} /> realised
              </>
            ) : (
              "None sold yet"
            )
          }
        />
        <Stat
          color={UNVESTED}
          label="Not vested yet"
          value={unvested > 0 ? `≈ ${sgd(unvestedValueSGD)}` : "—"}
          note={unvested > 0 ? `${plural(unvested, "share")}${lastVestDate ? `, all vested by ${monthYear(lastVestDate)}` : ""}` : "Everything has vested"}
        />
      </div>
    </section>
  );
}

/** Equity's summary figure is the app-wide one. */
const Stat = SummaryStat;

/* ------------------------------ grant cards ------------------------------ */

function Ring({ held, sold, total, pct }: { held: number; sold: number; total: number; pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const h = total ? (held / total) * c : 0;
  const s = total ? (sold / total) * c : 0;
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" className="shrink-0" role="img" aria-label={`${Math.round(pct)}% vested`}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-equity-track)" strokeWidth="7" />
      <g transform="rotate(-90 32 32)">
        {h > 0 && <circle cx="32" cy="32" r={r} fill="none" stroke={HELD} strokeWidth="7" strokeDasharray={`${h} ${c}`} />}
        {s > 0 && (
          <circle cx="32" cy="32" r={r} fill="none" stroke={SOLD} strokeWidth="7" strokeDasharray={`${s} ${c}`} strokeDashoffset={-h} />
        )}
      </g>
      <text x="32" y="36.5" textAnchor="middle" className="tnum fill-ink text-[13px] font-semibold">
        {Math.round(pct)}%
      </text>
    </svg>
  );
}

export function GrantCard({ v, showTicker, onOpen }: { v: GrantView; showTicker: boolean; onOpen: () => void }) {
  const g = v.summary.grant;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="panel flex h-full flex-col rounded-2xl p-5 text-left transition-[border-color,background-color] duration-150 hover:border-line-strong hover:bg-raised"
    >
      <div className="flex items-center gap-4">
        <Ring held={v.held} sold={v.sold} total={v.summary.sharesGranted} pct={v.vestedPct} />
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            {g.label}
            {showTicker && <Ticker symbol={v.summary.instrument.ticker} />}
          </p>
          <p className="tnum mt-0.5 text-[13px] text-ink-2">
            {plural(v.summary.sharesGranted, "share")} granted {shortDate(g.grantDate)}
            {g.platform && ` on ${g.platform}`}
          </p>
          {v.badDate && <BadDate />}
        </div>
      </div>
      <div className="mb-4 mt-4 grid grid-cols-3 gap-3">
        {[
          ["Held", v.held ? fmtShares(v.held) : "0"],
          ["Sold", v.sold ? `${fmtShares(v.sold)}${v.soldEstimated ? "*" : ""}` : "—"],
          ["To vest", fmtShares(v.unvested)],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-[12.5px] font-medium text-ink-3">{label}</p>
            <p className="tnum mt-0.5 text-[17px] font-medium text-ink">{value}</p>
          </div>
        ))}
      </div>
      <div className="tnum mt-auto flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px]">
        <span className="text-ink-2">{v.next ? `Next: ${plural(v.next.shares, "share")} on ${dayMonth(v.next.date)}` : "All vested"}</span>
        <span className="text-ink">{sgd(v.summary.unvestedValueSGD)} to come</span>
      </div>
    </button>
  );
}

function BadDate() {
  return (
    <p className="mt-1 flex items-center gap-1.5 text-[12px] text-caution">
      <Warning /> Check this grant date: the year looks wrong.
    </p>
  );
}

export function AddGrantTile({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-line-strong text-[14px] font-medium text-ink-2 transition-colors hover:border-white/30 hover:text-ink"
    >
      + Add a grant
    </button>
  );
}

export function FullyVestedList({ views, showTicker, onOpen }: { views: GrantView[]; showTicker: boolean; onOpen: (id: string) => void }) {
  return (
    <ul className="panel divide-y divide-line-faint overflow-hidden rounded-2xl">
      {views.map((v) => {
        const g = v.summary.grant;
        const badge = v.held === 0 && v.sold > 0 ? `All ${fmtShares(v.sold)} sold` : `${fmtShares(v.held)} held, ${fmtShares(v.sold)} sold`;
        return (
          <li key={g.id}>
            {/* Same columns on every row, so names, dates, counts and badges line up.
                On phones it wraps instead. */}
            <button
              type="button"
              onClick={() => onOpen(g.id)}
              className={`tnum flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3.5 text-left text-[13px] transition-colors hover:bg-white/[0.03] sm:grid sm:gap-y-0 ${
                showTicker
                  ? "sm:grid-cols-[minmax(96px,160px)_64px_104px_88px_150px_minmax(132px,1fr)_12px]"
                  : "sm:grid-cols-[minmax(96px,160px)_104px_88px_150px_minmax(132px,1fr)_12px]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                <span className="truncate">{g.label}</span>
                {v.badDate && (
                  <span className="shrink-0 text-caution" title="Check this grant date: the year looks wrong.">
                    <Warning />
                  </span>
                )}
              </span>
              {showTicker && (
                <span>
                  <Ticker symbol={v.summary.instrument.ticker} />
                </span>
              )}
              <span className="text-ink-3">{shortDate(g.grantDate)}</span>
              <span className="text-ink-2 sm:text-right">{plural(v.summary.sharesGranted, "share")}</span>
              <span className="sm:justify-self-end">
                <span className="whitespace-nowrap rounded-full bg-equity-sold-bg px-2.5 py-0.5 text-[12px] font-medium text-equity-sold-text">
                  {badge}
                </span>
              </span>
              <span className="whitespace-nowrap text-ink-3">{v.lastSaleDate ? `Sold ${shortDate(v.lastSaleDate)}` : "Not sold"}</span>
              <span className="hidden text-right text-ink-3 sm:block" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ----------------------------- newly vested ------------------------------ */

export interface DueVest {
  grantId: string;
  label: string;
  ticker: string;
  date: string;
  shares: number;
}

const dueKey = (d: DueVest) => `${d.grantId}|${d.date}`;

/**
 * Vests whose date has passed but that nobody has recorded yet, across every
 * grant. Each one is ticked by default; "Add to grant" records the ticked ones
 * at the price on their vesting date.
 */
export function NewlyVested({
  items,
  showTicker,
  pending,
  onAdd,
}: {
  items: DueVest[];
  showTicker: boolean;
  pending: boolean;
  onAdd: (items: DueVest[]) => void;
}) {
  // Unticked rows are remembered; new rows that show up arrive ticked.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const chosen = items.filter((d) => !skipped.has(dueKey(d)));
  const chosenShares = chosen.reduce((s, d) => s + d.shares, 0);
  const toggle = (key: string) =>
    setSkipped((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section
      aria-label="Newly vested"
      className="rounded-2xl border p-5"
      style={{ background: "var(--color-upcoming-bg)", borderColor: "var(--color-upcoming-border)" }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <span className="h-2 w-2 rounded-full" style={{ background: "var(--color-upcoming)" }} aria-hidden="true" />
          Newly vested
        </h2>
        <span className="text-[12.5px]" style={{ color: "var(--color-upcoming)" }}>
          {items.length} not added yet
        </span>
      </div>
      <p className="description mt-0.5">Check these match your statement, then add them to their grants.</p>
      <ul className="mt-3 flex flex-col gap-1">
        {items.map((d) => {
          const key = dueKey(d);
          return (
            <li key={key}>
              <label className="tnum flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-[13px] hover:bg-white/[0.03]">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0"
                  style={{ accentColor: "var(--color-upcoming)" }}
                  checked={!skipped.has(key)}
                  onChange={() => toggle(key)}
                  disabled={pending}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">
                    {showTicker && <span className="text-ink-3">{d.ticker}: </span>}
                    {d.label}
                  </span>
                  <span className="block text-[12px] text-ink-3">Vested {shortDate(d.date)}</span>
                </span>
                <span className="shrink-0 text-right text-ink-2">{plural(d.shares, "share")}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="btn btn-primary mt-3 w-full"
        disabled={chosen.length === 0 || pending}
        onClick={() => onAdd(chosen)}
      >
        {pending
          ? "Adding…"
          : chosen.length === 0
            ? "Nothing ticked"
            : `Add to grant${chosen.length === 1 ? "" : "s"} (${plural(chosenShares, "share")})`}
      </button>
    </section>
  );
}

/* --------------------------- vesting calendar ---------------------------- */

export interface CalendarBlock {
  date: string;
  shares: number;
  valueSGD: number;
  rows: Array<{ label: string; ticker: string; shares: number }>;
}

export function VestingCalendar({ blocks, showTicker }: { blocks: CalendarBlock[]; showTicker: boolean }) {
  const maxTranche = Math.max(1, ...blocks.flatMap((b) => b.rows.map((r) => r.shares)));
  const totalShares = blocks.reduce((s, b) => s + b.shares, 0);
  const totalValue = blocks.reduce((s, b) => s + b.valueSGD, 0);
  return (
    <aside className="panel flex flex-col rounded-2xl p-5">
      <h2 className="text-[15px] font-semibold text-ink">Vesting calendar</h2>
      <p className="description mt-0.5">Next 12 months, all grants combined</p>
      {blocks.length === 0 ? (
        <p className="mt-6 text-[13px] text-ink-3">Nothing vests in the next 12 months.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2.5">
          {blocks.map((b, i) => (
            <li
              key={b.date}
              className="rounded-xl border p-3.5"
              style={
                i === 0
                  ? { background: "var(--color-upcoming-bg)", borderColor: "var(--color-upcoming-border)" }
                  : { background: "rgba(255,255,255,0.02)", borderColor: "var(--color-line)" }
              }
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="tnum text-[15px] font-semibold text-ink">{shortDate(b.date)}</span>
                <span className="text-[12.5px]" style={{ color: i === 0 ? "var(--color-upcoming)" : "var(--color-ink-3)" }}>
                  {relCap(b.date)}
                </span>
              </div>
              <p className="tnum mt-0.5 text-[13px] text-ink-2">
                {plural(b.shares, "share")} ≈ {sgd(b.valueSGD)}
              </p>
              <ul className="mt-2.5 flex flex-col gap-1.5">
                {b.rows.map((r) => (
                  <li key={`${r.ticker}-${r.label}`} className="tnum grid grid-cols-[minmax(0,1fr)_70px_42px] items-center gap-2 text-[11.5px]">
                    <span className="truncate text-ink-3">
                      {showTicker && `${r.ticker}: `}
                      {r.label}
                    </span>
                    <span className="h-1.5 rounded-full bg-white/[0.06]">
                      <span
                        className="block h-full rounded-full"
                        // Still to vest, so cyan (upcoming); the next one stronger than the rest.
                          style={{
                            width: `${(r.shares / maxTranche) * 100}%`,
                            background: i === 0 ? "var(--color-upcoming)" : "color-mix(in srgb, var(--color-upcoming) 45%, transparent)",
                          }}
                      />
                    </span>
                    <span className="text-right text-ink-2">{fmtShares(r.shares)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <div className="tnum mt-4 flex items-baseline justify-between border-t border-line pt-3 text-[13px]">
        <span className="text-ink-2">Next 12 months</span>
        <span className="text-ink">
          {plural(totalShares, "share")} ≈ {sgd(totalValue)}
        </span>
      </div>
    </aside>
  );
}

/* ------------------------------ grant drawer ----------------------------- */

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/55 max-[899px]:hidden" onClick={onClose} aria-hidden="true" />
      <div className="drawer-in absolute inset-y-0 right-0 w-full overflow-y-auto border-l border-line bg-bg min-[900px]:max-w-[620px]">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-bg px-5 py-3">
          <span className="text-[13px] text-ink-3">{title}</span>
          <button type="button" className="btn btn-ghost h-8 w-8 px-0" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function GrantDetail({
  v,
  transactions,
  canSell,
  overdue,
  pending,
  onSell,
  onEdit,
  onDelete,
  onRecordVest,
  onRecordOverdue,
  onViewAll,
}: {
  v: GrantView;
  transactions: Transaction[];
  canSell: boolean;
  overdue: number;
  pending: boolean;
  onSell: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onRecordVest: (date: string, shares: number) => void;
  onRecordOverdue: () => void;
  onViewAll: () => void;
}) {
  const s = v.summary;
  const g = s.grant;
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const sales = transactions.filter((t) => t.type === "SELL" && t.grantId === g.id).sort((a, b) => (a.date > b.date ? -1 : 1));
  const activity = transactions.filter((t) => t.grantId === g.id).sort((a, b) => (a.date > b.date ? -1 : 1));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Ring held={v.held} sold={v.sold} total={s.sharesGranted} pct={v.vestedPct} />
          <div>
            <p className="flex items-center gap-2 text-[20px] font-semibold text-ink">
              {g.label} <Ticker symbol={s.instrument.ticker} />
            </p>
            <p className="tnum mt-0.5 text-[13px] text-ink-2">
              {plural(s.sharesGranted, "share")} granted {shortDate(g.grantDate)}
              {g.grantPrice > 0 && ` at ${g.grantPrice.toFixed(2)} ${g.currency}`}
              {g.platform && ` on ${g.platform}`}
            </p>
            {v.badDate && <BadDate />}
            {g.note && <p className="mt-1 text-[12.5px] text-ink-3">{g.note}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canSell && (
            <button type="button" className="btn" onClick={onSell}>
              Add sale
            </button>
          )}
          <button type="button" className="btn btn-ghost h-8 w-8 px-0" onClick={onEdit} aria-label={`Edit grant ${g.label}`}>
            <Pencil />
          </button>
          <button type="button" className="btn btn-ghost btn-danger h-8 w-8 px-0" onClick={onDelete} aria-label={`Delete grant ${g.label}`}>
            <Trash />
          </button>
        </div>
      </header>

      <div className="tnum grid grid-cols-3 gap-3 rounded-xl border border-line p-4">
        {[
          ["Held", fmtShares(v.held), sgd(v.heldValueSGD, true)],
          ["Sold", v.sold ? fmtShares(v.sold) : "—", v.sold ? sgd(v.proceedsSGD, true) : ""],
          ["To vest", fmtShares(v.unvested), v.unvested ? `≈ ${sgd(s.unvestedValueSGD, true)}` : ""],
        ].map(([l, n, val]) => (
          <div key={l}>
            <p className="text-[12.5px] font-medium text-ink-3">{l}</p>
            <p className="mt-0.5 text-[17px] font-medium text-ink">{n}</p>
            <p className="text-[12.5px] text-ink-2">{val}</p>
          </div>
        ))}
      </div>

      {overdue > 0 && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-caution/40 bg-caution-bg px-4 py-3">
          <p className="flex items-center gap-2 text-[13px] text-ink-2">
            <span className="text-caution">
              <Warning />
            </span>
            {overdue} vest{overdue === 1 ? " is" : "s are"} due but not recorded yet.
          </p>
          <button type="button" className="btn shrink-0" onClick={onRecordOverdue} disabled={pending}>
            {pending ? "Adding…" : `Add all ${overdue}`}
          </button>
        </div>
      )}

      <section>
        <h3 className="text-[15px] font-semibold text-ink">Vesting schedule</h3>
        <ul className="tnum mt-2 divide-y divide-line-faint rounded-xl border border-line">
          {s.schedule.map((e, i) => {
            const tx = e.txId ? byId.get(e.txId) : undefined;
            return (
              <li key={`${e.date}-${i}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px]">
                <span className="w-[100px] text-ink">{shortDate(e.date)}</span>
                <span className="w-[90px] text-ink-2">{plural(e.shares, "share")}</span>
                <span className="flex flex-1 items-center gap-1.5">
                  {e.txId ? (
                    <>
                      {/* Teal: shares you have (green is only for gains). */}
                      <span className="text-chart-bar">
                        <Check />
                      </span>
                      <span className="text-ink-2">
                        Vested{tx ? ` at ${tx.price.toFixed(2)} ${tx.currency}` : ""}
                      </span>
                    </>
                  ) : e.vested ? (
                    <span className="text-caution">Due, not recorded</span>
                  ) : (
                    <span className="text-ink-3">{relCap(e.date)}</span>
                  )}
                </span>
                {!e.txId && (
                  <button type="button" className="btn btn-ghost h-7 px-2" onClick={() => onRecordVest(e.date, e.shares)}>
                    Add vest
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h3 className="text-[15px] font-semibold text-ink">Sales from this grant</h3>
        {v.sold === 0 ? (
          <p className="mt-2 text-[13px] text-ink-3">None sold yet.</p>
        ) : (
          <>
            <ul className="tnum mt-2 divide-y divide-line-faint rounded-xl border border-line">
              {sales.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <span className="text-ink">{shortDate(t.date)}</span>
                  <span className="text-ink-2">
                    {plural(t.quantity, "share")} at {t.price.toFixed(2)} {t.currency}
                  </span>
                  <span className="text-ink">{sgd((t.quantity * t.price - t.fee) * t.fxRate, true)}</span>
                </li>
              ))}
            </ul>
            {v.soldEstimated && (
              <p className="mt-2 text-[12px] text-ink-3">
                * Some sales weren&rsquo;t tagged to a grant, so this grant&rsquo;s share of them is estimated (earliest-vested
                shares sold first). Edit a sale and set &ldquo;Which grant?&rdquo; to make it exact.
              </p>
            )}
          </>
        )}
      </section>

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-ink">Activity</h3>
          <button type="button" className="text-[13px] text-ink-2 hover:text-ink" onClick={onViewAll}>
            View all equity activity →
          </button>
        </div>
        <div className="panel mt-2 overflow-hidden rounded-xl">
          <TransactionsTable transactions={activity} showInstrument={false} emptyMessage="No vests or sales recorded for this grant yet." />
        </div>
        <p className="mt-2 text-[12px] text-ink-3">
          Or see <Link href="/transactions" className="underline-offset-4 hover:underline">all transactions</Link>.
        </p>
      </section>
    </div>
  );
}
