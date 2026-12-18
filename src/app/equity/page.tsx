"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { VestBar } from "@/components/charts/vesting-timeline";
import {
  AddGrantTile,
  Drawer,
  FullyVestedList,
  GrantCard,
  GrantDetail,
  NewlyVested,
  Overview,
  VestingCalendar,
  type CalendarBlock,
  type DueVest,
  type GrantView,
} from "@/components/equity/equity-views";
import { useAction, usePortfolio } from "@/components/data-context";
import { GrantDialog } from "@/components/equity/grant-dialog";
import { TransactionsTable } from "@/components/transactions/transactions-table";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { ConfirmDialog } from "@/components/ui/modal";
import { EmptyState, PageHeader, PrimaryAction, Segmented, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { price as formatPrice, relativeDays, shares as formatShares, shortDate } from "@/lib/format";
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
  // Which grant's detail drawer is open, or "all" for all equity activity.
  const [open, setOpen] = useState<string | null>(null);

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
      .map(([instrumentId]) => {
        const sells = (store?.transactions ?? []).filter(
          (t) => t.instrumentId === instrumentId && t.type === "SELL",
        );

        const taggedByGrant = new Map<string, number>();
        let untaggedSold = 0;
        let taggedSold = 0;
        let taggedProceedsSGD = 0;
        let untaggedProceedsSGD = 0;
        for (const t of sells) {
          const proceeds = (t.quantity * t.price - t.fee) * t.fxRate;
          if (t.grantId) {
            taggedByGrant.set(t.grantId, (taggedByGrant.get(t.grantId) ?? 0) + t.quantity);
            taggedSold += t.quantity;
            taggedProceedsSGD += proceeds;
          } else {
            untaggedSold += t.quantity;
            untaggedProceedsSGD += proceeds;
          }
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

        // Untagged sales only count against grants for the RSU part of them:
        // the engine sells shares bought outright (ESPP, market buys) first,
        // so what's left is net received − tagged sold − RSU shares still held.
        const holding = snapshot?.holdings.find((h) => h.instrument.id === instrumentId);
        const netReceived = grants.reduce((sum, g) => sum + g.net, 0);
        const untagged = Math.min(
          untaggedSold,
          Math.max(0, Math.round(netReceived - taggedSold - (holding?.rsuQuantity ?? 0))),
        );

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

        const totalVested = netReceived;
        const rsuSells = sells.filter((t) => t.grantId || untagged > 0);
        const saleDates = [...new Set(rsuSells.map((t) => t.date))].sort();
        const rsuSold = taggedSold + untagged;

        return {
          instrument: grants.length > 0 ? equity.grants.find((g) => g.instrument.id === instrumentId)!.instrument : null,
          totalSold: rsuSold,
          totalVested,
          stillHeld: totalVested - rsuSold,
          allocations,
          saleDates,
          fullyRecorded: untagged === 0,
          // Only RSU sales: tagged ones exactly, untagged ones pro rata.
          proceedsSGD: taggedProceedsSGD + (untaggedSold ? (untaggedProceedsSGD * untagged) / untaggedSold : 0),
          realizedSGD: holding?.realizedSGD ?? 0,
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
  const recordOverdue = (summary: GrantSummary) =>
    recordVests(overdueRows(summary).map((e) => ({ summary, date: e.date, shares: e.shares })));

  /** Records a batch of due vests, across one grant or many, each priced at
   *  its own vesting date. */
  const recordVests = async (items: Array<{ summary: GrantSummary; date: string; shares: number }>) => {
    if (items.length === 0) return;

    await run(async (send) => {
      const failed: string[] = [];
      let recordedShares = 0;
      // Several grants often vest on the same day: one price lookup each.
      const quotes = new Map<string, Promise<{ price?: number; fxRate?: number }>>();
      const quote = (instrumentId: string, date: string) => {
        const key = `${instrumentId}|${date}`;
        if (!quotes.has(key)) {
          quotes.set(
            key,
            fetch(`/api/quote?instrument=${encodeURIComponent(instrumentId)}&date=${date}`).then((r) => r.json()),
          );
        }
        return quotes.get(key)!;
      };

      for (const { summary, date, shares } of items) {
        const what = `${summary.grant.label} ${shortDate(date)}`;
        try {
          const data = await quote(summary.instrument.id, date);
          if (!data.price) {
            failed.push(what);
            continue;
          }
          const currency = summary.instrument.currency;
          const fxRate = currency === "SGD" ? 1 : (data.fxRate ?? market?.fx[currency] ?? 1);
          await send("/api/transactions", "POST", {
            type: "RSU_VEST",
            date,
            instrumentId: summary.instrument.id,
            quantity: shares,
            price: data.price,
            currency,
            fxRate,
            fee: 0,
            grantId: summary.grant.id,
          });
          recordedShares += shares;
        } catch {
          failed.push(what);
        }
      }

      const ok = items.length - failed.length;
      const tickers = [...new Set(items.map((i) => i.summary.instrument.ticker))].join(" and ");
      if (ok === 0) {
        toast.error(`Couldn't find a price for any of the ${items.length} vests. Record ${items.length === 1 ? "it" : "them"} by hand instead.`);
      } else if (failed.length === 0) {
        toast.success(`Recorded ${ok} vest${ok === 1 ? "" : "s"} for ${tickers}: ${formatShares(recordedShares)} shares, priced at each vesting date.`);
      } else {
        toast.success(
          `Recorded ${ok} of ${items.length} vests for ${tickers} (${formatShares(recordedShares)} shares). No price found for ${failed.join(", ")}; record ${failed.length === 1 ? "it" : "those"} by hand.`,
        );
      }
    });
  };

  /* ------------------------- new layout's data ------------------------- */

  const quoteOf = (instrumentId: string, currency: string) => {
    const price = market?.quotes[instrumentId]?.price ?? 0;
    const fx = currency === "SGD" ? 1 : (market?.fx[currency] ?? 1);
    return { price, fx };
  };

  const views = useMemo<GrantView[]>(
    () =>
      visibleGrants.map((summary) => {
        const breakdown = saleBreakdowns.find((b) => b.instrument.id === summary.instrument.id);
        const alloc = breakdown?.allocations.find((a) => a.grantId === summary.grant.id);
        const sold = alloc?.shares ?? 0;
        const held = Math.max(0, summary.netSharesReceived - sold);
        const { price, fx } = quoteOf(summary.instrument.id, summary.instrument.currency);
        const tagged = (store?.transactions ?? []).filter((t) => t.type === "SELL" && t.grantId === summary.grant.id);
        const lastTagged = tagged.map((t) => t.date).sort().at(-1);
        const next = summary.schedule.find((e) => !e.vested);
        return {
          summary,
          held,
          sold,
          soldEstimated: Boolean(alloc?.estimated),
          unvested: summary.sharesUnvested,
          vestedPct: summary.sharesGranted ? (summary.sharesVested / summary.sharesGranted) * 100 : 0,
          heldValueSGD: held * price * fx,
          proceedsSGD: breakdown && breakdown.totalSold ? (breakdown.proceedsSGD / breakdown.totalSold) * sold : 0,
          next: next ? { date: next.date, shares: next.shares } : undefined,
          lastSaleDate: lastTagged ?? (sold > 0 ? breakdown?.saleDates.at(-1) : undefined),
          badDate: Number(summary.grant.grantDate.slice(0, 4)) < 1970,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleGrants, saleBreakdowns, store, market],
  );
  const byNewest = (x: GrantView, y: GrantView) => (x.summary.grant.grantDate < y.summary.grant.grantDate ? 1 : -1);
  const stillVesting = views.filter((v) => v.unvested > 0).sort(byNewest);
  const fullyVested = views.filter((v) => v.unvested === 0).sort(byNewest);

  const overview = useMemo(() => {
    const sum = (f: (v: GrantView) => number) => views.reduce((s, v) => s + f(v), 0);
    const lastVest = views
      .flatMap((v) => v.summary.schedule.filter((e) => !e.vested).map((e) => e.date))
      .sort()
      .at(-1);
    return {
      totalGranted: sum((v) => v.summary.sharesGranted),
      held: sum((v) => v.held),
      sold: sum((v) => v.sold),
      unvested: sum((v) => v.unvested),
      heldValueSGD: sum((v) => v.heldValueSGD),
      proceedsSGD: saleBreakdowns.filter((b) => visibleInstrumentIds.has(b.instrument.id)).reduce((s, b) => s + b.proceedsSGD, 0),
      realizedSGD: saleBreakdowns.filter((b) => visibleInstrumentIds.has(b.instrument.id)).reduce((s, b) => s + b.realizedSGD, 0),
      unvestedValueSGD: sum((v) => v.summary.unvestedValueSGD),
      lastVestDate: lastVest,
    };
  }, [views, saleBreakdowns, visibleInstrumentIds]);

  const calendar = useMemo<CalendarBlock[]>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const horizon = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const blocks = new Map<string, CalendarBlock>();
    for (const v of views) {
      const { price, fx } = quoteOf(v.summary.instrument.id, v.summary.instrument.currency);
      for (const e of v.summary.schedule) {
        if (e.vested || e.date < today || e.date > horizon) continue;
        const b = blocks.get(e.date) ?? { date: e.date, shares: 0, valueSGD: 0, rows: [] };
        b.shares += e.shares;
        b.valueSGD += e.shares * price * fx;
        b.rows.push({ label: v.summary.grant.label, ticker: v.summary.instrument.ticker, shares: e.shares });
        blocks.set(e.date, b);
      }
    }
    return [...blocks.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [views, market]);

  // Every vest whose date has passed but isn't recorded yet, oldest first.
  const dueVests = useMemo(
    () =>
      views
        .flatMap((v) =>
          overdueRows(v.summary).map((e) => ({
            summary: v.summary,
            item: {
              grantId: v.summary.grant.id,
              label: v.summary.grant.label,
              ticker: v.summary.instrument.ticker,
              date: e.date,
              shares: e.shares,
            } satisfies DueVest,
          })),
        )
        .sort((a, b) => (a.item.date < b.item.date ? -1 : a.item.date > b.item.date ? 1 : a.item.label.localeCompare(b.item.label))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [views],
  );
  const addDueVests = (chosen: DueVest[]) => {
    const picked = new Set(chosen.map((d) => `${d.grantId}|${d.date}`));
    return recordVests(
      dueVests
        .filter((d) => picked.has(`${d.item.grantId}|${d.item.date}`))
        .map((d) => ({ summary: d.summary, date: d.item.date, shares: d.item.shares })),
    );
  };

  if (loading || !equity) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[160px] w-full" />
        <Skeleton className="h-[320px] w-full" />
      </div>
    );
  }

  const single = effectiveFilter ? companyGroups.find((c) => c.instrument.id === effectiveFilter) : companyGroups.length === 1 ? companyGroups[0] : undefined;
  const showTicker = !single;
  const nextVest = calendar[0] ?? (equity.upcoming.find((u) => visibleGroups.some((c) => c.instrument.ticker === u.ticker)));
  // Plain sentences: who the shares are from, and when the next ones arrive.
  const grantsText = (n: number) => `${n} grant${n === 1 ? "" : "s"}`;
  // One sentence, like every other page's description.
  const nextText = nextVest
    ? `, and your next shares arrive on ${shortDate(nextVest.date)}.`
    : ", and every one of them has fully vested.";
  const subtitle = single
    ? `You have ${grantsText(single.grants.length)} from ${single.instrument.name}${nextText}`
    : `You have ${grantsText(visibleGrants.length)} from ${companyGroups.length} companies${nextText}`;
  // The latest price of each company's shares, as used for the values below.
  const priceNote = visibleGroups
    .map((c) => `${c.instrument.ticker} ${formatPrice(market?.quotes[c.instrument.id]?.price ?? 0, c.instrument.currency)} ${c.instrument.currency}`)
    .join(", ");

  const openView = open && open !== "all" ? views.find((v) => v.summary.grant.id === open) : undefined;
  const holdingQty = (id: string) => snapshot?.holdings.find((h) => h.instrument.id === id)?.quantity ?? 0;

  return (
    <div>
      <PageHeader
        title="Employer equity"
        description={equity.grants.length ? subtitle : "Shares your employer gives you, and when they vest."}
        actions={
          <>
          {companyGroups.length > 1 && (
            <Segmented
              label="Filter by company"
              value={effectiveFilter ?? "all"}
              onChange={(key) => setCompanyFilter(key === "all" ? null : key)}
              options={[{ key: "all", label: "All" }, ...companyGroups.map((c) => ({ key: c.instrument.id, label: c.instrument.ticker }))]}
            />
          )}
          <PrimaryAction onClick={() => openEditor(null)}>Add grant</PrimaryAction>
          </>
        }
      />

      {equity.grants.length === 0 ? (
        <section className="panel rounded-2xl">
          <EmptyState
            title="No grants recorded"
            description="Add a grant with its vesting schedule. As each tranche vests, record the vest and the shares flow into your holdings automatically."
            action={
              <PrimaryAction onClick={() => openEditor(null)}>Add grant</PrimaryAction>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-6">
          <Overview {...overview} priceNote={priceNote} />

          {stillVesting.length === 0 ? (
            // Everything here has vested: lead with the fully vested list, and
            // fold "Still vesting" (and the empty calendar) into one quiet line.
            <div className="flex flex-col gap-4">
              {fullyVested.length > 0 && (
                <section>
                  <h2 className="mb-3 text-[17px] font-semibold text-ink">
                    Fully vested ({fullyVested.length} grant{fullyVested.length === 1 ? "" : "s"})
                  </h2>
                  <FullyVestedList views={fullyVested} showTicker={showTicker} onOpen={setOpen} />
                </section>
              )}
              <section
                aria-label="Still vesting"
                className="panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4"
              >
                <p className="text-[13px] text-ink-2">
                  <span className="font-medium text-ink">Nothing still vesting.</span> Every grant here has fully vested,
                  so there&rsquo;s nothing coming in the next 12 months.
                </p>
                <button type="button" className="btn max-sm:h-11" onClick={() => openEditor(null)}>
                  Add a grant
                </button>
              </section>
            </div>
          ) : (
          <div className="flex flex-col gap-6 min-[900px]:flex-row">
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              <section>
                <h2 className="mb-3 text-[17px] font-semibold text-ink">
                  Still vesting ({stillVesting.length} grant{stillVesting.length === 1 ? "" : "s"})
                </h2>
                <div className="grid grid-cols-1 gap-4 min-[1200px]:grid-cols-2">
                  {stillVesting.map((v) => (
                    <GrantCard key={v.summary.grant.id} v={v} showTicker={showTicker} onOpen={() => setOpen(v.summary.grant.id)} />
                  ))}
                  <AddGrantTile onClick={() => openEditor(null)} />
                </div>
              </section>

              {fullyVested.length > 0 && (
                <section>
                  <h2 className="mb-3 text-[17px] font-semibold text-ink">
                    Fully vested ({fullyVested.length} grant{fullyVested.length === 1 ? "" : "s"})
                  </h2>
                  <FullyVestedList views={fullyVested} showTicker={showTicker} onOpen={setOpen} />
                </section>
              )}
            </div>

            <div className="min-[900px]:w-[330px] min-[900px]:shrink-0">
              {/* Same height as the "Still vesting" heading, so the calendar's top
                  lines up with the first row of grant cards. */}
              <h2 aria-hidden="true" className="invisible mb-3 text-[17px] font-semibold max-[899px]:hidden">
                &nbsp;
              </h2>
              <div className="flex flex-col gap-4">
                {dueVests.length > 0 && (
                  <NewlyVested
                    items={dueVests.map((d) => d.item)}
                    showTicker={showTicker}
                    pending={pending}
                    onAdd={addDueVests}
                  />
                )}
                <VestingCalendar blocks={calendar} showTicker={showTicker} />
              </div>
            </div>
          </div>
          )}
        </div>
      )}

      {openView && (
        <Drawer title="Grant" onClose={() => setOpen(null)}>
          <GrantDetail
            v={openView}
            transactions={store?.transactions ?? []}
            canSell={holdingQty(openView.summary.instrument.id) > 0}
            overdue={overdueRows(openView.summary).length}
            pending={pending}
            onSell={() => openNew({ type: "SELL", instrumentId: openView.summary.instrument.id, grantId: openView.summary.grant.id })}
            onEdit={() => openEditor(openView.summary.grant)}
            onDelete={() => setDeleting(openView.summary.grant)}
            onRecordVest={(date, shares) =>
              openNew({ type: "RSU_VEST", instrumentId: openView.summary.instrument.id, grantId: openView.summary.grant.id, date, quantity: String(shares) })
            }
            onRecordOverdue={() => void recordOverdue(openView.summary)}
            onViewAll={() => setOpen("all")}
          />
        </Drawer>
      )}
      {open === "all" && (
        <Drawer title="All equity activity" onClose={() => setOpen(null)}>
          <h2 className="text-[20px] font-semibold text-ink">Equity activity</h2>
          <p className="description mt-1">Every vest, tax withholding and sale for shares from these grants.</p>
          <div className="panel mt-4 overflow-hidden rounded-xl">
            <TransactionsTable transactions={equityTransactions} emptyMessage="No vests, withholdings, or sales recorded yet." />
          </div>
        </Drawer>
      )}

      <GrantDialog open={dialogOpen} onClose={() => setDialogOpen(false)} editing={editing} />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void (async () => {
          await removeGrant();
          setOpen(null);
        })()}
        pending={pending}
        title="Delete this grant?"
        body={
          deleting && (
            <>
              <p>
                {deleting.label}: {formatShares(deleting.sharesGranted)} shares granted on {shortDate(deleting.grantDate)}.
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
