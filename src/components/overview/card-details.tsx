"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useBondDialog } from "@/components/bonds/bond-dialog-provider";
import type { DividendState } from "@/components/overview/dividend-panel";
import type { DividendIncome } from "@/components/dividends/use-dividend-income";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { ArrowUpRight, Close, Plus, Warning } from "@/components/ui/icons";
import { Delta, Segmented, Skeleton, Ticker } from "@/components/ui/primitives";
import { StackedBar } from "@/components/ui/stacked-bar";
import { activeBonds, ladder, paymentSchedule, portfolioTotals, toBase, type Bond, type FxRates } from "@/lib/bonds";
import { money, relativeDays, shares as fmtShares } from "@/lib/format";
import type { Snapshot, Store } from "@/lib/types";

/* ---------------------------------------------------------------------------
   What opens under an Overview card. Every card's detail has the same shape,
   so they read as one family:

     header         title, "Open <page>", close
     three columns  How it's doing, Worth a look, Coming up
     bottom         one picture of where the money is

   Colours follow the app's data palette (globals.css): lagoon teal for money
   you have or receive, dashed cyan for what's expected, ochre only for
   things that need you, khaki for sold, a faint track for "not yet".
--------------------------------------------------------------------------- */

const sgd = (v: number, decimals = 0) => `S$${money(v, "SGD", { decimals })}`;
/** "S$88k" for bar labels, where the exact figure is a tooltip away. */
const sgdK = (v: number) =>
  v >= 1_000_000 ? `S$${(v / 1_000_000).toFixed(1)}m` : v >= 10_000 ? `S$${Math.round(v / 1000)}k` : v >= 1000 ? `S$${(v / 1000).toFixed(1)}k` : sgd(v);
/** "15 Dec" this year, "15 Mar 2027" after it. */
const when = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  const sameYear = iso.slice(0, 4) === String(new Date().getFullYear());
  return d
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .replace("Sept", "Sep");
};

/** Vests on the same day for the same company, as one row. */
function mergeVests<T extends { date: string; ticker: string; shares: number; estValueSGD: number }>(vests: T[]): T[] {
  const out: T[] = [];
  for (const v of vests) {
    const same = out.find((o) => o.date === v.date && o.ticker === v.ticker);
    if (same) {
      same.shares += v.shares;
      same.estValueSGD += v.estValueSGD;
    } else out.push({ ...v });
  }
  return out;
}

const plural = (n: number, word: string, many = `${word}s`) => `${fmtShares(n)} ${n === 1 ? word : many}`;
const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** Employer equity above this share of your stocks get a "worth a look". */
const CONCENTRATION_LIMIT = 0.25;

/* --------------------------------- shell --------------------------------- */

export function DetailShell({
  title,
  href,
  linkLabel,
  onClose,
  doing,
  look,
  coming,
  bottom,
  empty,
}: {
  title: string;
  href: string;
  linkLabel: string;
  onClose: () => void;
  doing?: ReactNode;
  look?: ReactNode;
  coming?: ReactNode;
  bottom?: ReactNode;
  /** Nothing to show yet: one short message in place of the columns. */
  empty?: { title: string; message: ReactNode; action: ReactNode };
}) {
  return (
    <section className="panel overflow-hidden rounded-2xl border-accent/30" aria-label={title}>
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h3>
        <div className="flex items-center gap-1.5">
          <Link href={href} className="btn" aria-label={linkLabel}>
            <span className="sm:hidden">Open</span>
            <span className="hidden sm:inline">{linkLabel}</span>
            <ArrowUpRight />
          </Link>
          <button type="button" className="btn btn-ghost h-[30px] w-[30px] px-0" onClick={onClose} aria-label="Close details">
            <Close />
          </button>
        </div>
      </header>

      {empty ? (
        <div className="flex flex-col items-center px-6 py-12 text-center sm:py-14">
          <p className="text-[15px] font-semibold text-ink">{empty.title}</p>
          <p className="mt-2 max-w-[52ch] text-[13.5px] leading-relaxed text-ink-2">{empty.message}</p>
          <div className="mt-5">{empty.action}</div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 [&>*]:border-line max-lg:[&>*+*]:border-t lg:[&>*+*]:border-l">
            <Column label="How it’s doing">{doing}</Column>
            <Column label="Worth a look">{look}</Column>
            <Column label="Coming up">{coming}</Column>
          </div>

          {bottom && <div className="border-t border-line px-5 py-5 sm:px-6">{bottom}</div>}
        </>
      )}
    </section>
  );
}

function Column({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-5 sm:px-6">
      <p className="eyebrow text-ink-3">{label}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** The column's headline: a small label, a big figure, a line under it. */
function Headline({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className="figure mt-1 text-[32px] font-semibold leading-tight text-ink">{value}</p>
      {note && <div className="mt-1 text-[13.5px] text-ink-2">{note}</div>}
    </div>
  );
}

/** "Worth a look": ochre when it needs you, neutral when it's just good to know. */
function Note({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: "caution" | "info";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const caution = tone === "caution";
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${
        caution ? "border-caution/40 bg-caution-bg" : "border-line bg-raised"
      }`}
    >
      <span className={`mt-[3px] shrink-0 ${caution ? "text-caution" : "text-accent"}`}>{caution ? <Warning /> : <InfoIcon />}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold leading-snug text-ink">{title}</p>
        {children && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{children}</p>}
        {/* On a phone the button sits under the text, so the text keeps its width. */}
        {action && <div className="mt-2.5 sm:hidden">{action}</div>}
      </div>
      {action && <div className="hidden shrink-0 sm:block">{action}</div>}
    </div>
  );
}

const noteAction = "btn h-[28px] shrink-0 border-caution/40 bg-transparent px-2.5 text-caution hover:!border-caution hover:!bg-caution-bg";

function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 7.2v3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="8" cy="5.1" r="0.75" fill="currentColor" />
    </svg>
  );
}

/** A dashed cyan row: something expected, not yet in hand. */
function Upcoming({ ticker, label, value }: { ticker?: string; label: ReactNode; value?: ReactNode }) {
  return (
    <li className="flex min-h-[46px] items-center gap-3 rounded-xl border border-dashed border-upcoming-border bg-upcoming-bg px-3.5 py-2">
      {ticker && <Ticker symbol={ticker} />}
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink">{label}</span>
      {value !== undefined && <span className="tnum shrink-0 text-[13px] font-semibold text-ink">{value}</span>}
    </li>
  );
}

function ComingList({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <>
      <ul className="flex flex-col gap-2.5">{children}</ul>
      {note && <p className="mt-3 text-[12.5px] text-ink-3">{note}</p>}
    </>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="text-[13px] text-ink-3">{children}</p>;
}

function BottomHeading({ title, note, action }: { title: string; note?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h4 className="text-[15px] font-semibold text-ink">{title}</h4>
        {note && <p className="mt-0.5 text-[13px] text-ink-2">{note}</p>}
      </div>
      {action}
    </div>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="tap text-[13px] font-medium text-accent transition-colors hover:text-ink">
      {children}
    </Link>
  );
}

/** One horizontal bar: label on the left, the bar with its share in it, the figure on the right. */
function BarRow({
  label,
  share,
  fill,
  color,
  value,
  extra,
  title,
}: {
  label: ReactNode;
  /** Share of the whole, printed in the bar. */
  share: number;
  /** How full the bar is, 0–1: relative to the biggest row, so the top one fills it. */
  fill: number;
  color: string;
  value: ReactNode;
  extra?: ReactNode;
  title?: string;
}) {
  const pct = Math.max(0, Math.min(1, share)) * 100;
  const width = Math.max(0, Math.min(1, fill)) * 100;
  const shown = pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
  return (
    <div
      className={`grid items-center gap-x-4 gap-y-1.5 py-[5px] ${
        extra ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[220px_minmax(0,1fr)_96px_156px]" : "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[220px_minmax(0,1fr)_96px]"
      }`}
      title={title}
    >
      <div className="min-w-0 truncate text-[13.5px] text-ink">{label}</div>
      <div className="relative order-3 col-span-2 h-[22px] overflow-hidden rounded-[6px] bg-chart-track sm:order-none sm:col-span-1">
        <span
          className="absolute inset-y-0 left-0 rounded-[6px] transition-[width] duration-500 ease-out"
          style={{ width: `${Math.max(width, 1.5)}%`, background: color }}
        />
        <span className="mono absolute inset-y-0 left-2 flex items-center text-[11px] font-medium text-ink">
          {shown}
        </span>
      </div>
      <div className="tnum text-right text-[13.5px] font-semibold text-ink">{value}</div>
      {extra && <div className="tnum hidden whitespace-nowrap text-right text-[12.5px] text-ink-3 sm:block">{extra}</div>}
    </div>
  );
}

const NameCell = ({ ticker, name }: { ticker: string; name: string }) => (
  <span className="flex min-w-0 items-center gap-2.5">
    <Ticker symbol={ticker} />
    <span className="truncate">{name}</span>
  </span>
);

/* -------------------------------- holdings -------------------------------- */

export function HoldingsDetail({
  snapshot,
  income,
  onClose,
}: {
  snapshot: Snapshot;
  income: DividendIncome;
  onClose: () => void;
}) {
  const { openNew } = useTransactionDialog();
  const { holdings, totals, equity } = snapshot;
  const total = totals.marketValueSGD;

  const employerIds = new Set(equity.grants.map((g) => g.instrument.id));
  const employer = holdings.filter((h) => employerIds.has(h.instrument.id));
  const employerValue = employer.reduce((s, h) => s + h.marketValueSGD, 0);
  const employerShare = total > 0 ? employerValue / total : 0;
  const biggest = holdings[0];
  const drop = holdings.filter((h) => h.unrealizedPct < 0).sort((a, b) => a.unrealizedPct - b.unrealizedPct)[0];
  const best = [...holdings].sort((a, b) => b.unrealizedPct - a.unrealizedPct)[0];

  // Coming up: vests and dividends together, soonest first.
  const coming = [
    ...mergeVests(equity.upcoming).map((v) => ({
      date: v.date,
      ticker: v.ticker,
      label: `${fmtShares(v.shares)} ${v.ticker} shares vest ${when(v.date)}`,
      value: `≈ ${sgd(v.estValueSGD)}`,
    })),
    ...income.yearAhead
      .filter((p) => p.amountSGD >= 0.5)
      .map((p) => ({
        date: p.date,
        ticker: p.ticker,
        label: `${income.holdings.find((h) => h.id === p.id)?.name ?? p.ticker} dividend, ${when(p.date)}`,
        value: `≈ ${sgd(p.amountSGD, p.amountSGD < 10 ? 2 : 0)}`,
      })),
  ]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(0, 3);

  const top = holdings.slice(0, 3);
  const largest = Math.max(...top.map((h) => h.marketValueSGD), 1);
  const rest = holdings.slice(3);
  const restValue = rest.reduce((s, h) => s + h.marketValueSGD, 0);

  if (holdings.length === 0) {
    return (
      <DetailShell
        title="Stock holdings"
        href="/holdings"
        linkLabel="Open stock holdings"
        onClose={onClose}
        empty={{
          title: "Your stash is looking a little empty",
          message:
            "Every journey to FIRE starts with a single acorn. Plant your first stock or ETF and watch it grow (or at least wiggle) right here.",
          action: (
            <button type="button" className="btn btn-primary" onClick={() => openNew({ type: "BUY" })}>
              <Plus />
              Plant your first acorn
            </button>
          ),
        }}
      />
    );
  }

  return (
    <DetailShell
      title="Stock holdings"
      href="/holdings"
      linkLabel="Open stock holdings"
      onClose={onClose}
      doing={
        <Headline
          label="Worth now"
          value={sgd(total)}
          note={
            <>
              <p>{plural(holdings.length, "stock")} &amp; ETFs</p>
              <p className="mt-2.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                    totals.dayChangeSGD >= 0 ? "bg-pos/12" : "bg-neg/12"
                  }`}
                >
                  <Delta value={totals.dayChangeSGD} decimals={0} size="md" />
                  <span className="text-ink-2">
                    (<Delta value={totals.dayChangePct} kind="percent" size="md" />) today
                  </span>
                </span>
              </p>
            </>
          }
        />
      }
      look={
        <div className="flex flex-col gap-2.5">
          {employer.length > 0 && employerShare >= CONCENTRATION_LIMIT ? (
            <Note
              tone="caution"
              title={`${Math.round(employerShare * 100)}% is in your employer${employer.length === 1 ? "’s" : "s’"} shares`}
              action={
                <Link href="/analysis" className={noteAction}>
                  Review
                </Link>
              }
            >
              {sgd(employerValue)} of your stocks {employer.length === 1 ? "is" : "are"} {list(employer.map((h) => h.instrument.ticker))}. If
              one company has a bad year, your job and your savings both feel it.
            </Note>
          ) : (
            biggest && (
              <Note title={`Your biggest holding is ${biggest.instrument.ticker}`}>
                {biggest.instrument.name} is {Math.round(biggest.weight * 100)}% of your stocks.
              </Note>
            )
          )}
          {drop ? (
            <Note title="Biggest drop since you bought">
              {drop.instrument.ticker} {drop.instrument.name} is down {Math.abs(Math.round(drop.unrealizedPct))}% on what you paid.
            </Note>
          ) : (
            best && (
              <Note title="Everything is up on what you paid">
                {best.instrument.ticker} has done best, up {Math.round(best.unrealizedPct)}%.
              </Note>
            )
          )}
        </div>
      }
      coming={
        coming.length > 0 ? (
          <ComingList>
            {coming.map((c) => (
              <Upcoming key={`${c.ticker}-${c.date}-${c.label}`} ticker={c.ticker} label={c.label} value={c.value} />
            ))}
          </ComingList>
        ) : (
          <Nothing>No vests or dividends expected soon.</Nothing>
        )
      }
      bottom={
        <>
          <BottomHeading
            title={`Where your ${sgd(total)} is`}
            note="Your biggest holdings first"
            action={<SeeAll href="/holdings">See all {holdings.length}</SeeAll>}
          />
          <div>
            {top.map((h, i) => (
              <BarRow
                key={h.instrument.id}
                label={<NameCell ticker={h.instrument.ticker} name={h.instrument.name} />}
                share={h.weight}
                fill={h.marketValueSGD / Math.max(largest, restValue)}
                color={`var(--color-holding-${i + 1})`}
                value={`≈ ${sgdK(h.marketValueSGD)}`}
                title={`${h.instrument.ticker}: ${sgd(h.marketValueSGD)}`}
              />
            ))}
            {rest.length > 0 && (
              <BarRow
                label={<span className="text-ink-2">{plural(rest.length, "other holding")}</span>}
                share={total > 0 ? restValue / total : 0}
                fill={restValue / Math.max(largest, restValue)}
                color="var(--color-holding-other)"
                value={`≈ ${sgdK(restValue)}`}
                title={`${rest.map((h) => h.instrument.ticker).join(", ")}: ${sgd(restValue)}`}
              />
            )}
          </div>
        </>
      }
    />
  );
}

/* -------------------------------- dividends ------------------------------- */

export function DividendsDetail({
  store,
  forecast,
  income,
  onClose,
}: {
  store: Store;
  forecast: DividendState;
  income: DividendIncome;
  onClose: () => void;
}) {
  const { openNew } = useTransactionDialog();
  const [view, setView] = useState<"paid" | "expected">("paid");
  const data = forecast.data;
  const asOf = income.asOf;

  // Logged payments over the last 12 months, by holding.
  const paid = useMemo(() => {
    const from = new Date(`${asOf}T12:00:00Z`);
    from.setUTCFullYear(from.getUTCFullYear() - 1);
    const since = from.toISOString().slice(0, 10);
    const byId = new Map<string, { id: string; amount: number; count: number; last: string }>();
    for (const t of store.transactions) {
      if (t.type !== "DIVIDEND" || t.date < since || t.date > asOf) continue;
      const net = (t.quantity * t.price - t.fee - (t.tax ?? 0)) * t.fxRate;
      const e = byId.get(t.instrumentId) ?? { id: t.instrumentId, amount: 0, count: 0, last: t.date };
      e.amount += net;
      e.count += 1;
      if (t.date > e.last) e.last = t.date;
      byId.set(t.instrumentId, e);
    }
    return [...byId.values()].sort((a, b) => b.amount - a.amount);
  }, [store, asOf]);

  if (forecast.loading) {
    return (
      <DetailShell
        title="Dividends"
        href="/dividends"
        linkLabel="Open dividends"
        onClose={onClose}
        doing={<Skeleton className="h-24 w-full" />}
        look={<Skeleton className="h-24 w-full" />}
        coming={<Skeleton className="h-24 w-full" />}
      />
    );
  }

  if (!data || data.holdings.length === 0) {
    return (
      <DetailShell
        title="Dividends"
        href="/dividends"
        linkLabel="Open dividends"
        onClose={onClose}
        empty={
          forecast.error
            ? {
                title: "Dividend data isn’t available right now",
                message: "We couldn’t load your payout history. Try again in a moment.",
                action: (
                  <Link href="/dividends" className="btn">
                    Open dividends
                  </Link>
                ),
              }
            : {
                title: "No dividends yet. Your money’s still on its lunch break.",
                message:
                  "Dividends are cash that turns up while you nap, the secret sauce of FIRE. Pick up a stock or ETF that pays them and the payday party starts here.",
                action: (
                  <Link href="/dividends" className="btn btn-primary">
                    Find your first payer
                    <ArrowUpRight />
                  </Link>
                ),
              }
        }
      />
    );
  }

  const instrument = (id: string) => store.instruments.find((i) => i.id === id);
  const received = data.receivedTTMSGD;
  const progress = data.estAnnualIncomeSGD > 0 ? Math.min(1, received / data.estAnnualIncomeSGD) : 0;
  const missing = income.missing;
  const topYield = [...data.holdings].sort((a, b) => b.yieldPct - a.yieldPct)[0];
  const coming = income.nextUp.slice(0, 3);

  const expected = [...data.holdings].sort((a, b) => b.estAnnualIncomeSGD - a.estAnnualIncomeSGD);
  const paidTotal = paid.reduce((s, p) => s + p.amount, 0);
  const paidCount = paid.reduce((s, p) => s + p.count, 0);
  const notYet = data.holdings.filter((h) => !paid.some((p) => p.id === h.instrument.id)).map((h) => h.instrument.ticker);

  return (
    <DetailShell
      title="Dividends"
      href="/dividends"
      linkLabel="Open dividends"
      onClose={onClose}
      doing={
        <>
          <Headline
            label="Your dividends pay you about"
            value={`${sgd(data.estMonthlyIncomeSGD)} a month`}
            note={`${sgd(data.estAnnualIncomeSGD)} a year from ${plural(data.holdings.length, "holding")}`}
          />
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-ink-2">Received, last 12 months</span>
              <span className="tnum font-semibold text-ink">{sgd(received)}</span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-chart-track"
              role="img"
              aria-label={`${sgd(received)} received of about ${sgd(data.estAnnualIncomeSGD)} a year`}
            >
              <span
                className="block h-full rounded-full"
                style={{ width: `${progress * 100}%`, backgroundImage: "var(--gradient-income)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18)" }}
              />
            </div>
          </div>
        </>
      }
      look={
        <div className="flex flex-col gap-2.5">
          {missing.length > 0 ? (
            <Note
              tone="caution"
              title={`${plural(missing.length, "payout")} may not be logged`}
              action={
                <button
                  type="button"
                  className={noteAction}
                  onClick={() =>
                    openNew({ type: "DIVIDEND", instrumentId: missing[0].id, date: missing[0].payDate, quantity: String(missing[0].shares) })
                  }
                >
                  Log it
                </button>
              }
            >
              {instrument(missing[0].id)?.name ?? missing[0].ticker} paid around {when(missing[0].payDate)} (≈ {sgd(missing[0].amountSGD)})
              {missing.length > 1 ? `, and ${plural(missing.length - 1, "other")}` : ""}, but {missing.length === 1 ? "it isn’t" : "they aren’t"} in
              your records.
            </Note>
          ) : (
            <Note title="Every payout is logged">Everything you were due in the last year is in your records.</Note>
          )}
          {topYield && (
            <Note title="Your highest yield">
              {topYield.instrument.ticker} {topYield.instrument.name} pays {topYield.yieldPct.toFixed(2)}% a year on today&rsquo;s price.
            </Note>
          )}
        </div>
      }
      coming={
        coming.length > 0 ? (
          <ComingList note="Estimated from last year’s payouts.">
            {coming.map((p) => (
              <Upcoming
                key={`${p.id}-${p.date}`}
                ticker={p.ticker}
                label={`Around ${when(p.date)}`}
                value={`≈ ${sgd(p.amountSGD, p.amountSGD < 10 ? 2 : 0)}`}
              />
            ))}
          </ComingList>
        ) : (
          <Nothing>{income.ready ? "No payouts expected in the next year." : "Working out what’s coming…"}</Nothing>
        )
      }
      bottom={
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="Which figures"
              value={view}
              onChange={setView}
              options={[
                { key: "paid", label: "Paid you so far" },
                { key: "expected", label: "Expected a year" },
              ]}
            />
            <p className="text-[13px] text-ink-2">{view === "paid" ? "Logged payments, last 12 months" : "At today’s payouts and holdings"}</p>
          </div>

          {view === "paid" ? (
            paid.length === 0 ? (
              <Nothing>No dividends logged in the last 12 months.</Nothing>
            ) : (
              <div>
                {paid.map((p) => {
                  const ins = instrument(p.id);
                  return (
                    <BarRow
                      key={p.id}
                      label={<NameCell ticker={ins?.ticker ?? "?"} name={ins?.name ?? ""} />}
                      share={paidTotal > 0 ? p.amount / paidTotal : 0}
                      fill={p.amount / (paid[0]?.amount || 1)}
                      color="var(--color-chart-bar)"
                      value={sgd(p.amount, 2)}
                      extra={p.count === 1 ? `Paid ${when(p.last)}` : `${p.count} payments, last ${when(p.last)}`}
                    />
                  );
                })}
              </div>
            )
          ) : (
            <div>
              {expected.map((h) => (
                <BarRow
                  key={h.instrument.id}
                  label={<NameCell ticker={h.instrument.ticker} name={h.instrument.name} />}
                  share={data.estAnnualIncomeSGD > 0 ? h.estAnnualIncomeSGD / data.estAnnualIncomeSGD : 0}
                  fill={h.estAnnualIncomeSGD / (expected[0]?.estAnnualIncomeSGD || 1)}
                  color="var(--color-chart-bar)"
                  value={sgd(h.estAnnualIncomeSGD, 2)}
                  extra={`${h.yieldPct.toFixed(2)}% yield`}
                />
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-3 text-[13px]">
            <span className="font-semibold text-ink">
              {view === "paid" ? plural(paidCount, "payment") : `${plural(expected.length, "payer")}`}
            </span>
            {view === "paid" && notYet.length > 0 && (
              <span className="min-w-0 flex-1 text-ink-2">Payers you hold who haven&rsquo;t paid you yet: {notYet.join(", ")}</span>
            )}
            <span className="ml-auto flex items-center gap-6">
              <span className="tnum font-semibold text-ink">{sgd(view === "paid" ? paidTotal : data.estAnnualIncomeSGD, 2)}</span>
              <SeeAll href="/dividends">See every payment</SeeAll>
            </span>
          </div>
        </>
      }
    />
  );
}

/* --------------------------------- equity --------------------------------- */

export function EquityDetail({ snapshot, store, onClose }: { snapshot: Snapshot; store: Store; onClose: () => void }) {
  const { equity, holdings, totals } = snapshot;

  if (equity.grants.length === 0) {
    return (
      <DetailShell
        title="Employer equity"
        href="/equity"
        linkLabel="Open employer equity"
        onClose={onClose}
        empty={{
          title: "No employer equity... yet",
          message:
            "Getting paid in shares is the best office perk going. If the boss hands you RSUs, add a grant and we’ll cheer on every vest on your way to FIRE.",
          action: (
            <Link href="/equity" className="btn btn-primary">
              <Plus />
              Add a grant
            </Link>
          ),
        }}
      />
    );
  }

  const ids = new Set(equity.grants.map((g) => g.instrument.id));
  const tickers = [...new Set(equity.grants.map((g) => g.instrument.ticker))];
  const lastVest = equity.grants
    .flatMap((g) => g.schedule.filter((s) => !s.vested).map((s) => s.date))
    .sort()
    .at(-1);

  // Sold: what's been received net of tax, less what's still held.
  const sold = Math.max(0, equity.totalNetReceived - equity.heldVestedShares);
  const sells = store.transactions.filter((t) => t.type === "SELL" && ids.has(t.instrumentId));
  const soldAll = sells.reduce((s, t) => s + t.quantity, 0);
  const proceedsAll = sells.reduce((s, t) => s + (t.quantity * t.price - t.fee) * t.fxRate, 0);
  const proceeds = soldAll > 0 ? (proceedsAll / soldAll) * Math.min(sold, soldAll) : 0;
  const realized = holdings.filter((h) => ids.has(h.instrument.id)).reduce((s, h) => s + h.realizedSGD, 0);

  const share = totals.marketValueSGD > 0 ? equity.vestedValueSGD / totals.marketValueSGD : 0;
  const coming = mergeVests(equity.upcoming).slice(0, 3);

  return (
    <DetailShell
      title="Employer equity"
      href="/equity"
      linkLabel="Open employer equity"
      onClose={onClose}
      doing={
        <Headline
          label="Vested shares you hold"
          value={sgd(equity.vestedValueSGD)}
          note={
            <>
              <p>RSUs from {plural(equity.grants.length, "grant")}</p>
              {equity.totalUnvested > 0 && (
                <p className="mt-2 text-[14px] text-ink">
                  Plus <span className="font-semibold">≈ {sgd(equity.unvestedValueSGD)}</span>{" "}
                  <span className="text-ink-2">still to vest{lastVest ? `, by ${monthYearLong(lastVest)}` : ""}</span>
                </p>
              )}
            </>
          }
        />
      }
      look={
        <div className="flex flex-col gap-2.5">
          {share >= CONCENTRATION_LIMIT ? (
            <Note
              tone="caution"
              title={share >= 0.5 ? "Most of your stocks come from work" : `${Math.round(share * 100)}% of your stocks come from work`}
              action={
                <Link href="/analysis" className={noteAction}>
                  See options
                </Link>
              }
            >
              Your vested RSUs are {Math.round(share * 100)}% of your stock holdings. Selling some as they vest is one way to spread the risk.
            </Note>
          ) : (
            <Note title="A balanced share">
              Your vested RSUs are {Math.round(share * 100)}% of your stock holdings.
            </Note>
          )}
          <Note title="Sold so far">
            {sold > 0 ? (
              <>
                {sgd(proceeds)} from {plural(sold, "share")}
                {realized !== 0 && (
                  <>
                    , <Delta value={realized} decimals={0} /> {realized > 0 ? "more" : ""} than they were worth at vest
                  </>
                )}
                .
              </>
            ) : (
              "You haven’t sold any vested shares yet."
            )}
          </Note>
        </div>
      }
      coming={
        coming.length > 0 ? (
          <ComingList note={`Values at today’s ${list(tickers)} price.`}>
            {coming.map((v) => (
              <Upcoming
                key={`${v.grantLabel}-${v.date}`}
                ticker={v.ticker}
                label={`${when(v.date)}, ${relativeDays(v.date)}`}
                value={`${fmtShares(v.shares)} sh ≈ ${sgd(v.estValueSGD)}`}
              />
            ))}
          </ComingList>
        ) : (
          <Nothing>Every grant has fully vested.</Nothing>
        )
      }
      bottom={
        <>
          <BottomHeading
            title="Where your shares are"
            note="Every share you’ve been granted"
            action={<SeeAll href="/equity">See all {plural(equity.grants.length, "grant")}</SeeAll>}
          />
          <StackedBar
            label="Where your shares are"
            segments={[
              { id: "held", value: equity.heldVestedShares, color: "var(--color-equity-held)", label: `Held now: ${plural(equity.heldVestedShares, "share")}` },
              { id: "sold", value: sold, color: "var(--color-equity-sold)", label: `Sold: ${plural(sold, "share")}` },
              { id: "unvested", value: equity.totalUnvested, color: "var(--color-equity-unvested)", label: `Not vested yet: ${plural(equity.totalUnvested, "share")}` },
            ]}
          />
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ink-2">
            <Legend color="var(--color-equity-held)" label="Held now" value={sgd(equity.vestedValueSGD)} />
            <Legend color="var(--color-equity-sold)" label="Sold" value={sold > 0 ? sgd(proceeds) : "none"} />
            <Legend color="var(--color-equity-unvested)" label="Not vested yet" value={`≈ ${sgd(equity.unvestedValueSGD)}`} outlined />
          </ul>
        </>
      }
    />
  );
}

const monthYearLong = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }).replace("Sept", "Sep");

function Legend({ color, label, value, outlined }: { color: string; label: string; value: string; outlined?: boolean }) {
  return (
    <li className="flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-[3px] ${outlined ? "border border-line-strong" : ""}`} style={{ background: color }} />
      <span>
        {label}: <span className="tnum text-ink">{value}</span>
      </span>
    </li>
  );
}

/* ---------------------------------- bonds --------------------------------- */

export function BondsDetail({ bonds, asOf, fx, onClose }: { bonds: Bond[]; asOf: string; fx?: FxRates; onClose: () => void }) {
  const { openAdd } = useBondDialog();
  const active = activeBonds(bonds, asOf);
  const totals = portfolioTotals(bonds, asOf, fx);
  const shell = { title: "Bonds", href: "/bonds", linkLabel: "Open bonds", onClose };
  const thisYear = +asOf.slice(0, 4);

  if (active.length === 0) {
    return (
      <DetailShell
        {...shell}
        empty={{
          title: "Not a single bond in the stash",
          message:
            "Bonds are the sensible acorns: they pay you on schedule and hand your money back right on time. Bury one here and your future FIRE self will thank you.",
          action: (
            <button type="button" className="btn btn-primary" onClick={openAdd}>
              <Plus />
              Bury your first bond
            </button>
          ),
        }}
      />
    );
  }

  const nextCoupon = active
    .flatMap((b) => paymentSchedule(b, asOf).map((p) => ({ ...p, base: toBase(p.coupon, b.currency, fx) })))
    .filter((p) => p.coupon > 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const firstDate = nextCoupon[0]?.date;
  const couponDue = nextCoupon.filter((p) => p.date === firstDate);
  const next = totals.next;
  const years = ladder(bonds, asOf, fx).filter((y) => y.year > thisYear || y.principal > 0);
  const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);

  return (
    <DetailShell
      {...shell}
      doing={
        <Headline
          label="Coupon income a year"
          value={sgd(totals.annualIncome)}
          note={`From ${plural(totals.count, "bond")} worth ${sgd(totals.face)} at face value`}
        />
      }
      look={
        <div className="flex flex-col gap-2.5">
          <Note title={`Average yield to maturity ${pct(totals.weightedYtm)}`}>
            What your bonds earn a year if you hold them to the end, counting what you paid for them.
          </Note>
          {next && (
            <Note title={`${sgd(next.principal)} comes back ${relativeDays(next.date)}`}>
              {list(next.bonds.map((b) => b.code))} {next.bonds.length === 1 ? "matures" : "mature"} on {when(next.date)}. Worth planning
              where it goes next.
            </Note>
          )}
        </div>
      }
      coming={
        <ComingList>
          <Upcoming
            label={firstDate ? `Next coupon from ${list(couponDue.map((p) => p.code))}, ${when(firstDate)}` : "Next coupon"}
            value={firstDate ? `≈ ${sgd(couponDue.reduce((s, p) => s + p.base, 0))}` : "—"}
          />
          <Upcoming
            label={next ? `${list(next.bonds.map((b) => b.code))} matures ${when(next.date)}` : "Next bond to mature"}
            value={next ? sgd(next.principal) : "—"}
          />
        </ComingList>
      }
      bottom={
        <>
          <BottomHeading
            title="When your money comes back"
            note="Face value returned, by the year each bond matures"
            action={<SeeAll href="/bonds">See all {plural(active.length, "bond")}</SeeAll>}
          />
          <Ladder years={years.map((y) => ({ year: y.year, principal: y.principal }))} />
        </>
      }
    />
  );
}

/** Money back by year: one column per year, empty years as a faint line. */
function Ladder({ years }: { years: Array<{ year: number; principal: number }> }) {
  const max = Math.max(...years.map((y) => y.principal), 1);
  return (
    <div className="flex items-end gap-2 sm:gap-3" role="group" aria-label="Money back by year">
      {years.map((y) => {
        const h = y.principal / max;
        return (
          <div key={y.year} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <span className="tnum text-[12px] font-medium text-ink-2">{y.principal > 0 ? sgdK(y.principal) : ""}</span>
            <div className="flex h-[96px] w-full items-end">
              {y.principal > 0 ? (
                <span
                  className="block w-full rounded-[6px] bg-bond-principal transition-[height] duration-500 ease-out"
                  style={{ height: `${Math.max(h * 100, 4)}%` }}
                  title={`${y.year}: ${sgd(y.principal)}`}
                />
              ) : (
                <span className="block h-[4px] w-full rounded-full bg-bond-empty" />
              )}
            </div>
            <span className="tnum text-[12px] text-ink-3">{y.year}</span>
          </div>
        );
      })}
    </div>
  );
}
