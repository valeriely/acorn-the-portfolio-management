"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useAction, usePortfolio } from "@/components/data-context";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Modal } from "@/components/ui/modal";
import { Ticker } from "@/components/ui/primitives";
import { addDays, type ExpectedPayout, type MissingPayout, type PayoutMonth } from "@/lib/dividend-income";
import { shares as formatShares, shortDate } from "@/lib/format";
import { perShare, sgd } from "./goal-cards";
import type { DividendIncome } from "./use-dividend-income";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const mon = (iso: string) => MONTHS[+iso.slice(5, 7) - 1];
const longMon = (iso: string) => LONG_MONTHS[+iso.slice(5, 7) - 1];
const list = (words: string[]) =>
  words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

const CHART_HEIGHT = 110;

export function PayoutsCard({ data }: { data: DividendIncome }) {
  const [reviewing, setReviewing] = useState(false);
  const [everything, setEverything] = useState(false);
  const months = data.months;
  const max = Math.max(...months.map((m) => m.received + m.missing + m.expected), 1);

  // One amber line for everything not logged yet.
  const missingTotal = data.missing.reduce((s, m) => s + m.amountSGD, 0);
  const missingMonths = [...new Set(data.missing.map((m) => m.payDate.slice(0, 7)))];
  const missingWho = [...new Set(data.missing.map((m) => m.ticker))];

  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="payouts-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="payouts-title" className="text-[15px] font-semibold text-ink">
            Your payouts
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">6 months back, 6 months ahead</p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-chart-bar" aria-hidden="true" />
            <dt className="text-ink-2">Came in</dt>
            <dd className="tnum font-medium text-ink">{sgd(data.cameIn)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-accent" aria-hidden="true" />
            <dt className="text-ink-2">Coming</dt>
            <dd className="tnum font-medium text-ink">≈ {sgd(data.comingTotal)}</dd>
          </div>
        </dl>
      </div>

      <MonthChart months={months} max={max} tickerOf={(id) => data.holdings.find((h) => h.id === id)?.ticker ?? id} />

      {data.missing.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-caution/40 bg-caution-bg px-4 py-3">
          <p className="text-[13px] text-ink">
            <span className="mr-2 inline-block h-2.5 w-2.5 rounded-[3px] border border-caution align-middle" aria-hidden="true" />
            {missingMonths.length === 1 ? `${longMon(`${missingMonths[0]}-01`)}'s` : "About"} ≈ {sgd(missingTotal)} from{" "}
            {list(missingWho)} should have been paid by now, but isn&rsquo;t logged
          </p>
          <button type="button" className="btn max-sm:h-11" onClick={() => setReviewing(true)}>
            Review
          </button>
        </div>
      )}

      <div className="mt-5 border-t border-line pt-5">
        <h3 className="text-[13px] font-medium text-ink">Next up</h3>
        {data.nextUp.length === 0 ? (
          <p className="mt-2 text-[13px] text-ink-2">Nothing expected in the next year yet.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {data.nextUp.slice(0, 3).map((p) => (
              <NextUpCard key={`${p.id}-${p.date}`} payout={p} />
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
          <button type="button" className="font-medium text-accent hover:underline max-sm:min-h-11" onClick={() => setEverything(true)}>
            See every payout →
          </button>
          <Link href="/transactions?type=dividend" className="font-medium text-ink-2 hover:text-ink max-sm:min-h-11 max-sm:leading-[44px]">
            Logged dividends in Transactions →
          </Link>
        </div>
      </div>

      <ReviewDialog open={reviewing} onClose={() => setReviewing(false)} missing={data.missing} />
      <EveryPayoutDialog open={everything} onClose={() => setEverything(false)} data={data} />
    </section>
  );
}

/* --------------------------------- the chart --------------------------------- */

/** Under S$10, cents matter (OUE's S$0.10 isn't "S$0"). */
const money = (v: number) => sgd(v, Math.abs(v) < 10 ? 2 : 0);

function MonthChart({
  months,
  max,
  tickerOf,
}: {
  months: PayoutMonth[];
  max: number;
  tickerOf: (id: string) => string;
}) {
  const h = (v: number) => (v / max) * CHART_HEIGHT;
  // Hover or focus previews a month; a click or tap keeps it open.
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const shown = months.find((m) => m.month === (hovered ?? pinned)) ?? null;

  const summary = (m: PayoutMonth) => {
    const parts = [
      m.received > 0 && `${money(m.received)} came in`,
      m.missing > 0 && `${money(m.missing)} not logged`,
      m.expected > 0 && `about ${money(m.expected)} coming`,
    ].filter(Boolean);
    return `${longMon(m.month)} ${m.month.slice(0, 4)}${m.isCurrent ? ", today" : ""}: ${parts.length ? parts.join(", ") : "nothing"}`;
  };

  return (
    <>
      <div className="mt-6 overflow-x-auto" onMouseLeave={() => setHovered(null)}>
        <ul className="grid min-w-[620px] grid-cols-12 gap-1.5">
          {months.map((m) => {
            const total = m.received + m.missing + m.expected;
            const active = shown?.month === m.month;
            return (
              <li key={m.month} className="min-w-0">
                <button
                  type="button"
                  aria-label={summary(m)}
                  aria-expanded={pinned === m.month}
                  aria-controls="payout-month-details"
                  onMouseEnter={() => setHovered(m.month)}
                  onFocus={() => setHovered(m.month)}
                  onBlur={() => setHovered(null)}
                  onClick={() => {
                    // A tap shows the month pressed (and keeps it open); a second tap closes it.
                    const closing = pinned === m.month;
                    setPinned(closing ? null : m.month);
                    setHovered(closing ? null : m.month);
                  }}
                  // This month: a soft highlight, like today in a calendar.
                  className={`flex w-full min-w-0 flex-col items-center rounded-xl px-1 pb-2 pt-2 transition-colors ${
                    m.isCurrent ? "bg-accent/[0.07] ring-1 ring-inset ring-accent/25" : ""
                  } ${active && !m.isCurrent ? "bg-white/[0.04]" : ""} ${active && m.isCurrent ? "bg-accent/[0.12]" : ""}`}
                >
                  <span className="flex w-full flex-col items-center justify-end" style={{ height: CHART_HEIGHT + 22 }}>
                    <span className={`tnum mb-1 text-[11.5px] ${total > 0 ? "text-ink" : "text-ink-2"}`}>
                      {total > 0 ? `${m.received > 0 || m.missing > 0 ? "" : "≈ "}${money(total)}` : "—"}
                    </span>
                    <span className="flex w-full max-w-[40px] flex-col justify-end gap-[2px]">
                      {m.expected > 0 && (
                        <span className="block w-full rounded-[4px] border border-dashed border-accent" style={{ height: Math.max(4, h(m.expected)) }} />
                      )}
                      {m.missing > 0 && (
                        <span className="block w-full rounded-[4px] border-2 border-caution" style={{ height: Math.max(4, h(m.missing)) }} />
                      )}
                      {m.received > 0 && (
                        <span className="block w-full rounded-[4px] bg-chart-bar" style={{ height: Math.max(4, h(m.received)) }} />
                      )}
                      {total === 0 && <span className="block h-[3px] w-full rounded-full bg-equity-track" />}
                    </span>
                  </span>
                  <span className={`mt-2 text-[12px] ${m.isCurrent ? "font-medium text-ink" : "text-ink-2"}`}>{mon(m.month)}</span>
                  {/* Same height in every column, so the month names line up. */}
                  <span className={`text-[11px] font-medium leading-4 ${m.isCurrent ? "text-accent" : "invisible"}`}>Today</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* What's behind the hovered or tapped month. */}
      <div id="payout-month-details" aria-live="polite">
        {shown ? (
          <MonthDetails month={shown} tickerOf={tickerOf} onClose={pinned ? () => setPinned(null) : undefined} />
        ) : (
          <p className="mt-3 text-[12px] text-ink-2">Point at a month, or tap it, to see which dividends it holds.</p>
        )}
      </div>

      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-chart-bar" /> Came in
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] border-2 border-caution" /> Paid out, not logged
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-accent" /> Coming
        </span>
      </p>
      {/* The chart as a table, for screen readers. */}
      <div className="sr-only">
      <table>
        <caption>Dividends by month, six months back and six ahead, in SGD</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Came in</th>
            <th scope="col">Paid out, not logged</th>
            <th scope="col">Coming</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <th scope="row">
                {longMon(m.month)} {m.month.slice(0, 4)}
                {m.isCurrent ? " (now)" : ""}
              </th>
              <td>{m.received > 0 ? `${sgd(m.received)} from ${m.receivedFrom.join(", ")}` : "Nothing"}</td>
              <td>{m.missing > 0 ? `${sgd(m.missing)} from ${m.missingFrom.join(", ")}` : "Nothing"}</td>
              <td>{m.expected > 0 ? `About ${sgd(m.expected)} from ${m.expectedFrom.join(", ")}` : "Nothing"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}

/* --------------------------------- next up --------------------------------- */

function NextUpCard({ payout }: { payout: ExpectedPayout }) {
  const declared = payout.kind === "declared";
  return (
    <li className="rounded-xl border border-line bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-2">
        <Ticker symbol={payout.ticker} />
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] ${
            declared ? "bg-accent text-bg" : "border border-dashed border-accent text-accent"
          }`}
        >
          {declared ? "DECLARED" : "ESTIMATE"}
        </span>
      </div>
      <p className="tnum mt-3 text-[20px] font-semibold text-ink">
        {declared ? "" : "≈ "}
        {sgd(payout.amountSGD, payout.amountSGD < 10 ? 2 : 0)}
      </p>
      <p className="mt-0.5 text-[13px] text-ink-2">Pays around {shortDate(payout.date)}</p>
      <p className="mt-0.5 text-[12px] text-ink-2">
        {payout.wentEx
          ? `Went ex ${shortDate(payout.exDate)}: you're entitled`
          : declared
            ? `Own by ${shortDate(payout.exDate)}`
            : `Ex-date around ${shortDate(payout.exDate)}`}
      </p>
    </li>
  );
}

/* --------------------------------- dialogs --------------------------------- */

function ReviewDialog({ open, onClose, missing }: { open: boolean; onClose: () => void; missing: MissingPayout[] }) {
  const { openNew } = useTransactionDialog();
  const { run } = useAction();
  return (
    <Modal open={open} onClose={onClose} title="Payouts not logged yet" description="You held these shares before each ex-date, and the cash should have arrived by now. Log the ones you received; mark any that weren't yours.">
      {missing.length === 0 ? (
        <p className="text-[13px] text-ink-2">All caught up.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {missing.map((m) => (
            <li key={m.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink">
                  <Ticker symbol={m.ticker} /> Should have paid around {shortDate(m.payDate)}
                </p>
                <p className="mt-0.5 text-[12px] text-ink-2">Went ex {shortDate(m.date)}, while you held the shares</p>
                <p className="tnum mt-1 text-[12.5px] text-ink-2">
                  {formatShares(m.shares)} × {perShare(m.perShare)} ≈ {sgd(m.amountSGD, 2)}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn max-sm:h-11"
                  onClick={() =>
                    void run((send) => send("/api/dividends/dismiss", "POST", { key: m.key }), { success: `${m.ticker} payout dismissed` })
                  }
                >
                  Not mine
                </button>
                <button
                  type="button"
                  className="btn btn-primary max-sm:h-11"
                  onClick={() => {
                    onClose();
                    openNew({ type: "DIVIDEND", instrumentId: m.id, date: m.payDate, quantity: String(m.shares) });
                  }}
                >
                  Log it
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function EveryPayoutDialog({ open, onClose, data }: { open: boolean; onClose: () => void; data: DividendIncome }) {
  const coming = data.yearAhead;
  const byId = (id: string) => data.holdings.find((h) => h.id === id);
  return (
    <Modal open={open} onClose={onClose} title="Every payout" description="What came in, what's missing and what's coming, with the working." width={720}>
      <PayoutSection title="Coming in, next 12 months">
        {coming.map((p) => {
          const h = byId(p.id);
          return (
            <PayoutLine
              key={`c-${p.id}-${p.date}`}
              ticker={p.ticker}
              date={`Pays ≈ ${shortDate(p.date)}, ${p.wentEx ? "went ex" : p.kind === "declared" ? "ex" : "ex ≈"} ${shortDate(p.exDate)}`}
              working={h ? `${formatShares(h.shares)} × ${perShare(p.perShare)} ${h.currency}` : ""}
              amount={`≈ ${sgd(p.amountSGD, 2)}`}
              tone="expected"
            />
          );
        })}
      </PayoutSection>
      {data.missing.length > 0 && (
        <PayoutSection title="Paid out, not logged">
          {data.missing.map((m) => (
            <PayoutLine
              key={`m-${m.key}`}
              ticker={m.ticker}
              date={`Due ≈ ${shortDate(m.payDate)}, went ex ${shortDate(m.date)}`}
              working={`${formatShares(m.shares)} × ${perShare(m.perShare)}`}
              amount={`≈ ${sgd(m.amountSGD, 2)}`}
              tone="missing"
            />
          ))}
        </PayoutSection>
      )}
      <PayoutSection title="Came in, last 12 months">
        <ReceivedLines data={data} />
      </PayoutSection>
      <p className="mt-4 text-[12px] text-ink-2">
        Ex-dates come from the public payout history. Pay dates are estimated at about three weeks after the ex-date,
        until announced dates are available. Coming amounts are after withholding tax.
      </p>
    </Modal>
  );
}

function ReceivedLines({ data }: { data: DividendIncome }) {
  const since = addDays(data.asOf, -365);
  const { store } = usePortfolio();
  const rows = (store?.transactions ?? [])
    .filter((t) => t.type === "DIVIDEND" && t.date > since)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (rows.length === 0) return <p className="py-2 text-[13px] text-ink-2">Nothing logged in the last year.</p>;
  return (
    <>
      {rows.map((t) => {
        const h = data.holdings.find((x) => x.id === t.instrumentId);
        return (
          <PayoutLine
            key={t.id}
            ticker={h?.ticker ?? t.instrumentId}
            date={shortDate(t.date)}
            working={`${formatShares(t.quantity)} × ${perShare(t.price)} ${t.currency}`}
            amount={sgd((t.quantity * t.price - t.fee - (t.tax ?? 0)) * t.fxRate, 2)}
            tone="received"
          />
        );
      })}
    </>
  );
}

function PayoutSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <h3 className="text-[12.5px] font-medium text-ink">{title}</h3>
      <ul className="mt-1.5 flex flex-col divide-y divide-line">{children}</ul>
    </section>
  );
}

function PayoutLine({
  ticker,
  date,
  working,
  amount,
  tone,
}: {
  ticker: string;
  date: string;
  working: string;
  amount: string;
  tone: "received" | "missing" | "expected";
}) {
  const key = {
    received: "bg-chart-bar",
    missing: "border-2 border-caution",
    expected: "border border-dashed border-accent",
  }[tone];
  return (
    <li className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 py-2 text-[13px]">
      <span className={`h-2.5 w-2.5 rounded-[3px] ${key}`} aria-hidden="true" />
      <Ticker symbol={ticker} />
      <span className="min-w-0 truncate text-ink-2">
        {date}
        {working && (
          <>
            {" ("}
            <span className="tnum">{working}</span>
            {")"}
          </>
        )}
      </span>
      <span className="tnum text-right text-ink">{amount}</span>
    </li>
  );
}

/** One month's payouts, grouped: came in, not logged, coming. */
function MonthDetails({
  month,
  tickerOf,
  onClose,
}: {
  month: PayoutMonth;
  tickerOf: (id: string) => string;
  onClose?: () => void;
}) {
  const empty = month.receivedList.length + month.missingList.length + month.expectedList.length === 0;
  return (
    <div className="mt-3 rounded-xl border border-line bg-white/[0.02] px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">
          {longMon(month.month)} {month.month.slice(0, 4)}
        </p>
        {onClose && (
          <button type="button" onClick={onClose} className="text-[12px] text-ink-2 hover:text-ink max-sm:min-h-11">
            Close
          </button>
        )}
      </div>
      {empty ? (
        <p className="mt-1 text-[13px] text-ink-2">No dividends this month.</p>
      ) : (
        <ul className="mt-1.5 flex flex-col divide-y divide-line-faint">
          {month.receivedList.map((l, i) => (
            <PayoutLine
              key={`r${i}`}
              ticker={tickerOf(l.instrumentId)}
              date={`Came in ${shortDate(l.date)}`}
              working=""
              amount={money(l.netSGD)}
              tone="received"
            />
          ))}
          {month.missingList.map((m) => (
            <PayoutLine
              key={`m${m.key}`}
              ticker={m.ticker}
              date={`Due ≈ ${shortDate(m.payDate)}, went ex ${shortDate(m.date)}, not logged`}
              working=""
              amount={`≈ ${money(m.amountSGD)}`}
              tone="missing"
            />
          ))}
          {month.expectedList.map((e) => (
            <PayoutLine
              key={`e${e.id}${e.exDate}`}
              ticker={e.ticker}
              date={`Pays ≈ ${shortDate(e.date)}, ${e.wentEx ? "went ex" : e.kind === "declared" ? "ex" : "ex ≈"} ${shortDate(e.exDate)}${
                e.kind === "estimate" ? " (estimate)" : ""
              }`}
              working=""
              amount={`≈ ${money(e.amountSGD)}`}
              tone="expected"
            />
          ))}
        </ul>
      )}
    </div>
  );
}
