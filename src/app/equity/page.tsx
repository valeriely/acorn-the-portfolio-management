"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { VestingTimeline, type VestBar } from "@/components/charts/vesting-timeline";
import { useAction, usePortfolio } from "@/components/data-context";
import { GrantDialog } from "@/components/equity/grant-dialog";
import { TransactionsTable } from "@/components/transactions/transactions-table";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Trash, Warning } from "@/components/ui/icons";
import { ConfirmDialog } from "@/components/ui/modal";
import { Delta, EmptyState, PageHeader, PanelHeader, Segmented, Skeleton, StatRow, Tag, Ticker } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { money, relativeDays, shares as formatShares, shortDate } from "@/lib/format";
import type { GrantSummary, Instrument, RsuGrant } from "@/lib/types";

interface SaleBreakdown {
  instrument: Instrument;
  totalSold: number;
  totalVested: number;
  stillHeld: number;
  allocations: Array<{ grantId: string; grantLabel: string; shares: number; estimated: boolean }>;
  saleDates: string[];
  /** True once every share in the breakdown was actually tagged to a grant —
   *  nothing in it had to be guessed. */
  fullyRecorded: boolean;
  /** Cash in, converted to SGD at each sale's own rate. */
  proceedsSGD: number;
  /** The position's realised gain/loss to date. For a holding built entirely
   *  from this grant's vests (true for every grant on this page so far) this
   *  *is* the gain from selling the vested shares — but it's drawn from the
   *  whole position, so a stock also bought outright would blend both in. */
  realizedSGD: number;
}

/** One company's worth of grants, with its own rolled-up totals — the unit
 *  this page is actually organised around once there's more than one. */
interface CompanyGroup {
  instrument: Instrument;
  grants: GrantSummary[];
  totalGranted: number;
  totalVested: number;
  totalWithheld: number;
  totalNetReceived: number;
  totalUnvested: number;
  unvestedValueSGD: number;
  /** From the live holding's RSU-sourced quantity — shares still held, not
   *  just ever vested, same distinction the rest of the app makes. */
  vestedValueSGD: number;
  heldVestedShares: number;
}

export default function EquityPage() {
  const { snapshot, store, loading, market } = usePortfolio();
  const { openNew } = useTransactionDialog();
  const { run, pending } = useAction();
  const toast = useToast();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RsuGrant | null>(null);
  const [deleting, setDeleting] = useState<RsuGrant | null>(null);
  const [companyFilter, setCompanyFilter] = useState<string | null>(null);
  const [upcomingPage, setUpcomingPage] = useState(0);
  // Collapsed by default — with several grants, each with its own tranche-by-
  // tranche table, showing all of them expanded turns the page into a very
  // long scroll. The stats row and the overdue alert (if any) stay visible
  // either way, so nothing actionable hides behind the collapse.
  const [expandedGrants, setExpandedGrants] = useState<Set<string>>(new Set());

  const toggleGrant = (id: string) =>
    setExpandedGrants((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const equity = snapshot?.equity;

  // One group per employer a grant points at. Grouping, not filtering, is the
  // default: with a modest number of grants (even across a long career) there
  // isn't a good reason to hide one company's numbers just to see another's —
  // the filter below narrows this further only when asked to.
  const companyGroups = useMemo<CompanyGroup[]>(() => {
    if (!equity) return [];
    const ids = [...new Set(equity.grants.map((g) => g.instrument.id))];
    return ids
      .map((id) => {
        const grants = equity.grants.filter((g) => g.instrument.id === id);
        const holding = snapshot?.holdings.find((h) => h.instrument.id === id);
        return {
          instrument: grants[0].instrument,
          grants,
          totalGranted: grants.reduce((s, g) => s + g.sharesGranted, 0),
          totalVested: grants.reduce((s, g) => s + g.sharesVested, 0),
          totalWithheld: grants.reduce((s, g) => s + g.sharesWithheld, 0),
          totalNetReceived: grants.reduce((s, g) => s + g.netSharesReceived, 0),
          totalUnvested: grants.reduce((s, g) => s + g.sharesUnvested, 0),
          unvestedValueSGD: grants.reduce((s, g) => s + g.unvestedValueSGD, 0),
          vestedValueSGD: holding ? holding.rsuQuantity * holding.price * holding.fxRate : 0,
          heldVestedShares: holding?.rsuQuantity ?? 0,
        };
      })
      .sort((a, b) => a.instrument.ticker.localeCompare(b.instrument.ticker));
  }, [equity, snapshot]);

  // A stale selection (the company's last grant just got deleted, say) falls
  // back to "All" on its own rather than rendering an empty page.
  const effectiveFilter = companyGroups.some((c) => c.instrument.id === companyFilter) ? companyFilter : null;
  const visibleGroups = effectiveFilter ? companyGroups.filter((c) => c.instrument.id === effectiveFilter) : companyGroups;
  const visibleGrants = effectiveFilter ? (equity?.grants ?? []).filter((g) => g.instrument.id === effectiveFilter) : (equity?.grants ?? []);
  const visibleInstrumentIds = useMemo(() => new Set(visibleGroups.map((c) => c.instrument.id)), [visibleGroups]);

  // Every stat on this page scopes to the filter when one's active — selecting
  // a company means seeing that company's picture throughout, not just a
  // narrowed list below an otherwise-unchanged total.
  const visibleTotals = useMemo(
    () => ({
      totalGranted: visibleGroups.reduce((s, c) => s + c.totalGranted, 0),
      totalVested: visibleGroups.reduce((s, c) => s + c.totalVested, 0),
      totalWithheld: visibleGroups.reduce((s, c) => s + c.totalWithheld, 0),
      totalNetReceived: visibleGroups.reduce((s, c) => s + c.totalNetReceived, 0),
      totalUnvested: visibleGroups.reduce((s, c) => s + c.totalUnvested, 0),
      unvestedValueSGD: visibleGroups.reduce((s, c) => s + c.unvestedValueSGD, 0),
      vestedValueSGD: visibleGroups.reduce((s, c) => s + c.vestedValueSGD, 0),
      heldVestedShares: visibleGroups.reduce((s, c) => s + c.heldVestedShares, 0),
    }),
    [visibleGroups],
  );

  const visibleTaxWithheldSGD = useMemo(() => {
    const visibleGrantIds = new Set(visibleGrants.map((g) => g.grant.id));
    return (store?.transactions ?? [])
      .filter((t) => t.type === "TAX_WITHHOLDING" && t.grantId && visibleGrantIds.has(t.grantId))
      .reduce((sum, t) => sum + t.quantity * t.price * t.fxRate, 0);
  }, [store, visibleGrants]);

  const visibleUpcoming = useMemo(() => {
    const tickers = new Set(visibleGroups.map((c) => c.instrument.ticker));
    return (equity?.upcoming ?? []).filter((u) => tickers.has(u.ticker));
  }, [equity, visibleGroups]);

  // Fixed page size rather than a growing list — the whole point is that this
  // panel's height stays matched to the vesting-timeline chart beside it,
  // regardless of how many tranches are actually upcoming.
  const UPCOMING_PAGE_SIZE = 4;
  const upcomingPageCount = Math.max(1, Math.ceil(visibleUpcoming.length / UPCOMING_PAGE_SIZE));
  const currentUpcomingPage = Math.min(upcomingPage, upcomingPageCount - 1);
  const pagedUpcoming = visibleUpcoming.slice(
    currentUpcomingPage * UPCOMING_PAGE_SIZE,
    currentUpcomingPage * UPCOMING_PAGE_SIZE + UPCOMING_PAGE_SIZE,
  );

  const bars = useMemo<VestBar[]>(
    () =>
      visibleGrants
        .flatMap((summary) =>
          summary.schedule.map((event) => ({
            date: event.date,
            shares: event.shares,
            vested: event.vested,
            label: `${summary.grant.label} · ${summary.instrument.ticker}`,
          })),
        )
        .sort((a, b) => (a.date < b.date ? -1 : 1)),
    [visibleGrants],
  );

  const equityTransactions = useMemo(
    () =>
      (store?.transactions ?? [])
        .filter(
          (t) =>
            (t.type === "RSU_VEST" || t.type === "TAX_WITHHOLDING" || t.type === "SELL") &&
            visibleInstrumentIds.has(t.instrumentId),
        )
        .sort((a, b) => (a.date > b.date ? -1 : 1)),
    [store, visibleInstrumentIds],
  );

  // Total sold per instrument — shown as a quick "N sold" badge on every
  // grant card for that company, since a sale can't be pinned to one grant
  // specifically but the person looking at the card still needs to know it
  // happened at all.
  const soldByInstrument = useMemo(() => {
    const map = new Map<string, { quantity: number; proceedsSGD: number }>();
    for (const t of store?.transactions ?? []) {
      if (t.type !== "SELL") continue;
      const entry = map.get(t.instrumentId) ?? { quantity: 0, proceedsSGD: 0 };
      entry.quantity += t.quantity;
      entry.proceedsSGD += (t.quantity * t.price - t.fee) * t.fxRate;
      map.set(t.instrumentId, entry);
    }
    return map;
  }, [store]);

  /**
   * A sale tagged to a grant (via the "Which grant?" field, or pre-filled by
   * clicking "Record sale" on a specific grant's card) is trusted exactly —
   * that's a fact the person recorded, not a guess. Only the untagged
   * remainder — sales with no grant specified — falls back to an estimate:
   * oldest-vested shares sold first (FIFO, the conventional tax-lot
   * assumption), consuming each grant's remaining net-received shares in the
   * order they first vested. Tagged and estimated shares are tracked
   * separately per grant so the breakdown never blurs a recorded fact with a
   * guess.
   */
  const saleBreakdowns = useMemo<SaleBreakdown[]>(() => {
    if (!equity) return [];

    return [...soldByInstrument.entries()]
      .map(([instrumentId, sold]) => {
        const sells = (store?.transactions ?? []).filter(
          (t) => t.instrumentId === instrumentId && t.type === "SELL",
        );

        const taggedByGrant = new Map<string, number>();
        let untagged = 0;
        for (const t of sells) {
          if (t.grantId) taggedByGrant.set(t.grantId, (taggedByGrant.get(t.grantId) ?? 0) + t.quantity);
          else untagged += t.quantity;
        }

        const grants = equity.grants
          .filter((g) => g.instrument.id === instrumentId)
          .map((g) => {
            const firstVestDate =
              g.schedule
                .filter((e) => e.txId)
                .map((e) => e.date)
                .sort()[0] ?? g.grant.grantDate;
            const taggedSold = taggedByGrant.get(g.grant.id) ?? 0;
            return {
              id: g.grant.id,
              label: g.grant.label,
              net: Math.max(0, g.netSharesReceived),
              taggedSold,
              firstVestDate,
            };
          })
          .sort((a, b) => (a.firstVestDate < b.firstVestDate ? -1 : 1));

        // FIFO only covers what's left after honouring every explicit tag,
        // and only up to what each grant still has left to give.
        let remaining = untagged;
        const estimatedByGrant = new Map<string, number>();
        for (const g of grants) {
          if (remaining <= 0) break;
          const capacity = Math.max(0, g.net - g.taggedSold);
          const take = Math.min(remaining, capacity);
          if (take > 0) estimatedByGrant.set(g.id, take);
          remaining -= take;
        }

        const allocations: SaleBreakdown["allocations"] = grants
          .map((g) => {
            const estimated = estimatedByGrant.get(g.id) ?? 0;
            const shares = g.taggedSold + estimated;
            return { grantId: g.id, grantLabel: g.label, shares, estimated: estimated > 0 };
          })
          .filter((a) => a.shares > 0);

        const totalVested = grants.reduce((sum, g) => sum + g.net, 0);
        const saleDates = [...new Set(sells.map((t) => t.date))].sort();

        return {
          instrument: grants.length > 0 ? equity.grants.find((g) => g.instrument.id === instrumentId)!.instrument : null,
          totalSold: sold.quantity,
          totalVested,
          stillHeld: totalVested - sold.quantity,
          allocations,
          saleDates,
          fullyRecorded: untagged === 0,
          proceedsSGD: sold.proceedsSGD,
          realizedSGD: snapshot?.holdings.find((h) => h.instrument.id === instrumentId)?.realizedSGD ?? 0,
        };
      })
      .filter((b): b is SaleBreakdown => b.instrument !== null);
  }, [equity, soldByInstrument, store, snapshot]);

  const openEditor = (grant: RsuGrant | null) => {
    setEditing(grant);
    setDialogOpen(true);
  };

  const removeGrant = async () => {
    if (!deleting) return;
    const done = await run((send) => send(`/api/grants/${deleting.id}`, "DELETE"), { success: "Grant deleted" });
    if (done) setDeleting(null);
  };

  /** The schedule rows, for one grant, whose date has passed but that nobody
   *  has recorded a vest for yet — exactly the "Due — not yet recorded" rows. */
  const overdueRows = (summary: GrantSummary) => summary.schedule.filter((e) => e.vested && !e.txId);

  // A vest transaction is never created silently in the background on its
  // own — the price, and any tax withholding, are facts this app can't
  // assume. But recording a known batch of them should still take one click
  // per grant, not one dialog per tranche.
  const recordOverdue = async (summary: GrantSummary) => {
    const items = overdueRows(summary);
    if (items.length === 0) return;

    await run(async (send) => {
      const failed: string[] = [];
      let recordedShares = 0;

      for (const event of items) {
        try {
          const res = await fetch(
            `/api/quote?instrument=${encodeURIComponent(summary.instrument.id)}&date=${event.date}`,
          );
          const data = await res.json();
          if (!data.price) {
            failed.push(shortDate(event.date));
            continue;
          }
          const currency = summary.instrument.currency;
          const fxRate = currency === "SGD" ? 1 : (data.fxRate ?? market?.fx[currency] ?? 1);
          await send("/api/transactions", "POST", {
            type: "RSU_VEST",
            date: event.date,
            instrumentId: summary.instrument.id,
            quantity: event.shares,
            price: data.price,
            currency,
            fxRate,
            fee: 0,
            grantId: summary.grant.id,
          });
          recordedShares += event.shares;
        } catch {
          failed.push(shortDate(event.date));
        }
      }

      const ok = items.length - failed.length;
      if (ok === 0) {
        toast.error(`Couldn't find a price for any of the ${items.length} overdue vests. Record ${items.length === 1 ? "it" : "them"} by hand instead.`);
      } else if (failed.length === 0) {
        toast.success(`Recorded ${ok} vest${ok === 1 ? "" : "s"} for ${summary.instrument.ticker} — ${formatShares(recordedShares)} shares, priced at each vesting date.`);
      } else {
        toast.success(
          `Recorded ${ok} of ${items.length} vests for ${summary.instrument.ticker} (${formatShares(recordedShares)} shares). No price found for ${failed.join(", ")} — record ${failed.length === 1 ? "it" : "those"} by hand.`,
        );
      }
    });
  };

  if (loading || !equity) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[120px] w-full" />
        <Skeleton className="h-[280px] w-full" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Employer equity"
        description="Restricted stock units, from grant through vesting. Vested shares become ordinary holdings; unvested shares stay on the schedule and out of portfolio value."
        actions={
          <>
            <button type="button" className="btn" onClick={() => openNew({ type: "RSU_VEST" })}>
              Record a vest
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openEditor(null)}>
              <Plus />
              Add grant
            </button>
          </>
        }
      />

      {equity.grants.length === 0 ? (
        <section className="panel">
          <EmptyState
            title="No grants recorded"
            description="Add a grant with its vesting schedule. As each tranche vests, record the vest and the shares flow into your holdings automatically."
            action={
              <button type="button" className="btn btn-primary" onClick={() => openEditor(null)}>
                Add your first grant
              </button>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          {companyGroups.length > 1 && (
            <div className="flex items-center gap-3 px-1">
              <span className="eyebrow">Company</span>
              <Segmented
                label="Filter by company"
                value={effectiveFilter ?? "all"}
                onChange={(key) => setCompanyFilter(key === "all" ? null : key)}
                options={[
                  { key: "all", label: "All" },
                  ...companyGroups.map((c) => ({ key: c.instrument.id, label: c.instrument.ticker })),
                ]}
              />
            </div>
          )}

          <StatRow columns={5}>
            <div className="p-5">
              <p className="eyebrow">Granted</p>
              <p className="figure mt-2 text-[22px] font-medium text-ink">{formatShares(visibleTotals.totalGranted)}</p>
              <p className="mt-1 text-[11.5px] text-ink-4">
                across {visibleGrants.length} grant{visibleGrants.length === 1 ? "" : "s"}
                {!effectiveFilter && companyGroups.length > 1 && `, ${companyGroups.length} companies`}
              </p>
            </div>
            <div className="p-5">
              <p className="eyebrow">Vested</p>
              <p className="figure mt-2 text-[22px] font-medium text-ink">{formatShares(visibleTotals.totalVested)}</p>
              <p className="mt-1 text-[11.5px] text-ink-4">
                {formatShares(visibleTotals.totalNetReceived)} net of {formatShares(visibleTotals.totalWithheld)} withheld
              </p>
            </div>
            <div className="p-5">
              <p className="eyebrow">Unvested</p>
              <p className="figure mt-2 text-[22px] font-medium text-ink">{formatShares(visibleTotals.totalUnvested)}</p>
              <p className="mt-1 text-[11.5px] text-ink-4">
                {((visibleTotals.totalUnvested / (visibleTotals.totalGranted || 1)) * 100).toFixed(0)}% of the total award
              </p>
            </div>
            <div className="p-5">
              <p className="eyebrow">Value of vested shares</p>
              <p className="figure mt-2 text-[22px] font-medium text-ink">
                S$ {money(visibleTotals.vestedValueSGD, "SGD")}
              </p>
              <p className="mt-1 text-[11.5px] text-ink-4">
                {formatShares(visibleTotals.heldVestedShares)} shares · counted in portfolio value
              </p>
            </div>
            <div className="p-5">
              <p className="eyebrow">Unvested, estimated</p>
              <p className="figure mt-2 text-[22px] font-medium text-ink-2">
                S$ {money(visibleTotals.unvestedValueSGD, "SGD")}
              </p>
              <p className="mt-1 text-[11.5px] text-ink-4">At today&rsquo;s price · not in portfolio value</p>
            </div>
          </StatRow>

          <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[1fr_320px]">
            <section className="panel flex flex-col p-5">
              <PanelHeader
                title="Vesting timeline"
                description={effectiveFilter ? "Every tranche for this company, in order." : "Every tranche across every grant, in order."}
                className="mb-4"
              />
              <VestingTimeline bars={bars} />
            </section>

            <section className="panel flex flex-col p-5">
              <PanelHeader
                title="Upcoming"
                description="The next tranches to vest."
                className="mb-3"
                action={
                  upcomingPageCount > 1 ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn btn-ghost h-6 w-6 px-0"
                        onClick={() => setUpcomingPage((p) => Math.max(0, p - 1))}
                        disabled={currentUpcomingPage === 0}
                        aria-label="Earlier upcoming tranches"
                      >
                        <ChevronRight className="rotate-180" />
                      </button>
                      <span className="tnum px-0.5 text-[11px] text-ink-4">
                        {currentUpcomingPage + 1}/{upcomingPageCount}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost h-6 w-6 px-0"
                        onClick={() => setUpcomingPage((p) => Math.min(upcomingPageCount - 1, p + 1))}
                        disabled={currentUpcomingPage >= upcomingPageCount - 1}
                        aria-label="Later upcoming tranches"
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  ) : undefined
                }
              />
              {visibleUpcoming.length === 0 ? (
                <p className="py-8 text-center text-[12.5px] text-ink-4">Everything granted has vested.</p>
              ) : (
                <ul className="divide-y divide-line-faint">
                  {pagedUpcoming.map((event, index) => (
                    <li key={`${event.grantLabel}-${event.date}-${index}`} className="py-3 first:pt-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-[12.5px] text-ink">
                          {formatShares(event.shares)} {event.ticker}
                        </span>
                        <span className="tnum text-[12px] text-ink-2">
                          S$ {money(event.estValueSGD, "SGD")}
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-3">
                        <span className="text-[11.5px] text-ink-4">{shortDate(event.date)}</span>
                        <span className="text-[11.5px] text-ink-4">{relativeDays(event.date)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {visibleTaxWithheldSGD > 0 && (
                <p className="mt-4 border-t border-line pt-3 text-[11.5px] leading-relaxed text-ink-4">
                  S$ {money(visibleTaxWithheldSGD, "SGD")} of share value has been withheld for tax
                  across all vests to date.
                </p>
              )}
            </section>
          </div>

          {visibleGroups.map((group) => (
            <div key={group.instrument.id} className="flex flex-col gap-4">
              {companyGroups.length > 1 && (
                <div className="flex flex-wrap items-baseline justify-between gap-3 px-1 pt-2">
                  <div className="flex items-center gap-2.5">
                    <Ticker symbol={group.instrument.ticker} />
                    <h2 className="text-[14px] font-medium text-ink">{group.instrument.name}</h2>
                    <span className="text-[12px] text-ink-4">
                      {group.grants.length} grant{group.grants.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="text-[12px] text-ink-3">
                    {formatShares(group.totalVested)} vested · {formatShares(group.totalUnvested)} unvested
                  </p>
                </div>
              )}

              {saleBreakdowns
                .filter((b) => b.instrument.id === group.instrument.id)
                .map((breakdown) => (
                  <section
                    key={breakdown.instrument.id}
                    className="panel p-5"
                    aria-label={`${breakdown.instrument.ticker} shares sold`}
                  >
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-[13px] font-medium text-ink">Shares sold</h2>
                      <Ticker symbol={breakdown.instrument.ticker} />
                    </div>

                    <p className="mt-3 text-[13px] leading-relaxed text-ink-2">
                      You sold <span className="font-medium text-ink">{formatShares(breakdown.totalSold)} shares</span>
                      {breakdown.saleDates.length === 1 ? (
                        <>
                          , all on <span className="font-medium text-ink">{shortDate(breakdown.saleDates[0])}</span>
                        </>
                      ) : (
                        <>
                          {" "}
                          across {breakdown.saleDates.length} sales, from{" "}
                          <span className="font-medium text-ink">{shortDate(breakdown.saleDates[0])}</span> to{" "}
                          <span className="font-medium text-ink">
                            {shortDate(breakdown.saleDates[breakdown.saleDates.length - 1])}
                          </span>
                        </>
                      )}
                      :
                    </p>

                    <div className="mt-3 grid grid-cols-2 rounded-lg border border-line [&>*]:border-line [&>*:nth-child(2)]:border-l">
                      <div className="px-3.5 py-3">
                        <p className="eyebrow">Proceeds</p>
                        <p className="tnum mt-1.5 text-[16px] font-medium text-ink">
                          S$ {money(breakdown.proceedsSGD, "SGD")}
                        </p>
                      </div>
                      <div className="px-3.5 py-3">
                        <p className="eyebrow">Realised P/L</p>
                        <p className="mt-1.5">
                          <Delta value={breakdown.realizedSGD} size="md" />
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-ink-4">
                      Realised P/L is this position&rsquo;s total to date — accurate on its own if every{" "}
                      {breakdown.instrument.ticker} share came from these grants, as is the case here.
                    </p>

                    <div className="mt-3 overflow-x-auto">
                      <table className="grid-table table-fixed">
                        <thead>
                          <tr>
                            <th>Grant</th>
                            <th className="num w-[130px]">Shares sold</th>
                          </tr>
                        </thead>
                        <tbody>
                          {breakdown.allocations.map((a) => (
                            <tr key={a.grantId} className="row-hover">
                              <td className="text-ink-2">
                                {a.grantLabel}
                                {a.estimated && <span className="ml-2 text-[11px] text-ink-4">estimated</span>}
                              </td>
                              <td className="num text-ink">{formatShares(a.shares)}</td>
                            </tr>
                          ))}
                          <tr>
                            <td className="border-t border-line pt-2.5 text-[12.5px] font-medium text-ink">Total</td>
                            <td className="num border-t border-line pt-2.5 text-[12.5px] font-medium text-ink">
                              {formatShares(breakdown.totalSold)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <p className="mt-3 text-[13px] leading-relaxed text-ink-2">
                      That&rsquo;s <span className="font-medium text-ink">{formatShares(breakdown.totalSold)}</span> of the{" "}
                      <span className="font-medium text-ink">{formatShares(breakdown.totalVested)}</span> shares that have
                      vested, so you still hold <span className="font-medium text-ink">{formatShares(breakdown.stillHeld)}</span>.
                    </p>

                    <p className="mt-3 text-[11px] leading-relaxed text-ink-4">
                      {breakdown.fullyRecorded
                        ? "Every sale above is tagged to the grant it came from — nothing here is estimated."
                        : "Rows marked “estimated” weren’t tagged to a grant when recorded, so they’re reconstructed with FIFO — the earliest-vested shares treated as sold first. Edit the sale and set “Which grant?” to make it exact."}
                    </p>
                  </section>
                ))}

              {group.grants.map((summary) => (
                <section key={summary.grant.id} className="panel" aria-label={`Grant ${summary.grant.label}`}>
                  <header className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-[13px] font-medium text-ink">{summary.grant.label}</h2>
                        <Ticker symbol={summary.instrument.ticker} />
                        {summary.sharesUnvested === 0 ? (
                          <Tag tone="muted">Fully vested</Tag>
                        ) : (
                          <Tag tone="accent">
                            {((summary.sharesVested / summary.sharesGranted) * 100).toFixed(0)}% vested
                          </Tag>
                        )}
                        {(() => {
                          // The same allocation computed for the breakdown panel
                          // above is the figure that belongs here — this grant's
                          // own share of what's been sold, not the instrument-
                          // wide total repeated on every card for that company.
                          const match = saleBreakdowns
                            .find((b) => b.instrument.id === summary.instrument.id)
                            ?.allocations.find((a) => a.grantId === summary.grant.id);
                          if (!match) return null;
                          return (
                            <span
                              title={
                                match.estimated
                                  ? "Not all of this was tagged to the grant directly — part is estimated with FIFO. See 'Shares sold' above."
                                  : "Recorded directly against this grant."
                              }
                            >
                              <Tag tone="violet">
                                {formatShares(match.shares)} sold{match.estimated && " (est.)"}
                              </Tag>
                            </span>
                          );
                        })()}
                      </div>
                      <p className="mt-1.5 text-[12px] text-ink-3">
                        Granted {shortDate(summary.grant.grantDate)} · {formatShares(summary.sharesGranted)} shares
                        {summary.grant.grantPrice > 0 &&
                          ` at ${summary.grant.grantPrice.toFixed(2)} ${summary.grant.currency}`}
                        {summary.grant.platform && ` · ${summary.grant.platform}`}
                      </p>
                      {summary.grant.note && <p className="mt-1 text-[11.5px] text-ink-4">{summary.grant.note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {(snapshot?.holdings.find((h) => h.instrument.id === summary.instrument.id)?.quantity ?? 0) > 0 && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            openNew({
                              type: "SELL",
                              instrumentId: summary.instrument.id,
                              grantId: summary.grant.id,
                            })
                          }
                          title={`Record a sale of ${summary.instrument.ticker}, tagged to this grant — sold shares drop out of your holdings once recorded.`}
                        >
                          Record sale
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost h-7 w-7 px-0"
                        onClick={() => openEditor(summary.grant)}
                        aria-label={`Edit grant ${summary.grant.label}`}
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-danger h-7 w-7 px-0"
                        onClick={() => setDeleting(summary.grant)}
                        aria-label={`Delete grant ${summary.grant.label}`}
                      >
                        <Trash />
                      </button>
                    </div>
                  </header>

                  <div className="mt-4 grid grid-cols-2 border-y border-line xl:grid-cols-4 [&>*]:border-l [&>*]:border-t [&>*]:border-line [&>*:nth-child(-n+2)]:border-t-0 [&>*:nth-child(odd)]:border-l-0 xl:[&>*]:border-t-0 xl:[&>*:nth-child(odd)]:border-l xl:[&>*:first-child]:border-l-0">
                    <div className="px-5 py-3.5">
                      <p className="eyebrow">Vested</p>
                      <p className="tnum mt-1 text-[14px] text-ink">{formatShares(summary.sharesVested)}</p>
                    </div>
                    <div className="px-5 py-3.5">
                      <p className="eyebrow">Net received</p>
                      <p className="tnum mt-1 text-[14px] text-ink">{formatShares(summary.netSharesReceived)}</p>
                    </div>
                    <div className="px-5 py-3.5">
                      <p className="eyebrow">Unvested</p>
                      <p className="tnum mt-1 text-[14px] text-ink">{formatShares(summary.sharesUnvested)}</p>
                    </div>
                    <div className="px-5 py-3.5">
                      <p className="eyebrow">Unvested value today</p>
                      <p className="tnum mt-1 text-[14px] text-ink-2">
                        S$ {money(summary.unvestedValueSGD, "SGD")}
                      </p>
                    </div>
                  </div>

                  {overdueRows(summary).length > 0 && (
                    <div className="flex items-center justify-between gap-4 border-b border-line bg-s4/[0.05] px-5 py-2.5">
                      <p className="flex items-center gap-2 text-[11.5px] text-ink-3">
                        <span className="text-s4">
                          <Warning />
                        </span>
                        <span className="text-s4">{overdueRows(summary).length} overdue</span>
                        <span className="text-ink-4">·</span>
                        {formatShares(overdueRows(summary).reduce((sum, e) => sum + e.shares, 0))} shares, priced
                        automatically at each vesting date
                      </p>
                      <button
                        type="button"
                        className="btn shrink-0"
                        onClick={() => void recordOverdue(summary)}
                        disabled={pending}
                      >
                        {pending ? "Recording…" : `Record all ${overdueRows(summary).length}`}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleGrant(summary.grant.id)}
                    aria-expanded={expandedGrants.has(summary.grant.id)}
                    className="flex w-full items-center justify-between gap-3 border-t border-line px-5 py-2.5 text-left transition-colors hover:bg-white/[0.025]"
                  >
                    <span className="flex items-center gap-2 text-[12px] text-ink-2">
                      <span className="text-ink-3">
                        {expandedGrants.has(summary.grant.id) ? <ChevronDown /> : <ChevronRight />}
                      </span>
                      Vesting schedule
                      <span className="text-ink-4">
                        · {summary.schedule.length} tranche{summary.schedule.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className="text-[11.5px] text-ink-4">
                      {expandedGrants.has(summary.grant.id) ? "Hide" : "Show"}
                    </span>
                  </button>

                  {expandedGrants.has(summary.grant.id) && (
                  <table className="grid-table table-fixed">
                    <thead>
                      <tr>
                        <th className="w-[30px]" />
                        <th className="w-[120px]">Vesting date</th>
                        <th className="num w-[80px]">Shares</th>
                        <th className="w-[190px]">Status</th>
                        <th className="num w-[150px]">Value at today&rsquo;s price &middot; SGD</th>
                        <th className="w-[110px]" />
                      </tr>
                    </thead>
                    <tbody>
                      {summary.schedule.map((event, index) => {
                        const recorded = Boolean(event.txId);
                        return (
                          <tr key={`${event.date}-${index}`} className="row-hover">
                            <td className="pr-0">
                              <span className={recorded ? "text-pos" : "text-ink-4"}>
                                {recorded ? <Check /> : <span className="block h-[14px] w-[14px]" />}
                              </span>
                            </td>
                            <td className="text-ink-2">{shortDate(event.date)}</td>
                            <td className="num text-ink">{formatShares(event.shares)}</td>
                            <td className="text-[12px]">
                              {recorded ? (
                                <span className="text-ink-2">Vested and recorded</span>
                              ) : event.vested ? (
                                <span className="text-s4">Due — not yet recorded</span>
                              ) : (
                                <span className="text-ink-3">Scheduled · {relativeDays(event.date)}</span>
                              )}
                            </td>
                            <td className="num text-ink-2">
                              {money(
                                event.shares *
                                  (snapshot?.holdings.find((h) => h.instrument.id === summary.instrument.id)?.price ?? 0) *
                                  (snapshot?.holdings.find((h) => h.instrument.id === summary.instrument.id)?.fxRate ?? 1),
                                "SGD",
                              )}
                            </td>
                            <td className="text-right">
                              {!recorded && (
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  onClick={() =>
                                    openNew({
                                      type: "RSU_VEST",
                                      instrumentId: summary.instrument.id,
                                      grantId: summary.grant.id,
                                      date: event.date,
                                      quantity: String(event.shares),
                                    })
                                  }
                                >
                                  Record vest
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  )}
                </section>
              ))}
            </div>
          ))}

          <section className="panel" aria-label="Equity activity">
            <PanelHeader
              className="px-5 pb-4 pt-5"
              title="Equity activity"
              description="Every vest, tax withholding, and sale for shares that came from these grants — with the exact date and price each time."
              action={
                <Link href="/transactions" className="btn btn-ghost">
                  All transactions
                </Link>
              }
            />
            <div className="border-t border-line">
              <TransactionsTable
                transactions={equityTransactions}
                emptyMessage="No vests, withholdings, or sales recorded yet."
              />
            </div>
          </section>
        </div>
      )}

      <GrantDialog open={dialogOpen} onClose={() => setDialogOpen(false)} editing={editing} />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void removeGrant()}
        pending={pending}
        title="Delete this grant?"
        body={
          deleting && (
            <>
              <p>
                {deleting.label} — {formatShares(deleting.sharesGranted)} shares granted on{" "}
                {shortDate(deleting.grantDate)}.
              </p>
              <p className="mt-2.5 text-ink-3">
                Its vesting schedule will be removed. Vesting transactions already recorded must be deleted first, and
                shares that have vested stay in your holdings.
              </p>
            </>
          )
        }
      />
    </div>
  );
}
