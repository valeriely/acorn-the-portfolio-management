"use client";

import { useMemo } from "react";
import { usePortfolio } from "@/components/data-context";
import { DividendPanel } from "@/components/overview/dividend-panel";
import { amountSGD, TransactionsTable } from "@/components/transactions/transactions-table";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Plus } from "@/components/ui/icons";
import { EmptyState, PageHeader, PanelHeader, Skeleton } from "@/components/ui/primitives";
import { money } from "@/lib/format";

export default function DividendsPage() {
  const { store, loading } = usePortfolio();
  const { openNew } = useTransactionDialog();

  const received = useMemo(
    () =>
      (store?.transactions ?? [])
        .filter((tx) => tx.type === "DIVIDEND")
        .sort((a, b) => (a.date > b.date ? -1 : 1)),
    [store],
  );

  const totalReceivedSGD = received.reduce((sum, tx) => sum + amountSGD(tx), 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Dividends"
        description="Projected passive income from what each holding actually pays, alongside the payments you've recorded yourself."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => openNew({ type: "DIVIDEND" })}>
            <Plus />
            Record a dividend
          </button>
        }
      />

      <DividendPanel />

      <section className="panel" aria-label="Recorded payments">
        <PanelHeader
          className="px-5 pb-4 pt-5"
          title="Recorded payments"
          description="Every dividend you've logged as a transaction — this is what actually arrived, not a projection."
          action={
            received.length > 0 && (
              <p className="whitespace-nowrap text-[11.5px] text-ink-4">
                {received.length} {received.length === 1 ? "payment" : "payments"} · S$
                {money(totalReceivedSGD, "SGD")} total
              </p>
            )
          }
        />
        <div className="border-t border-line">
          {loading ? (
            <div className="flex flex-col gap-3 p-5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-5 w-full" />
              ))}
            </div>
          ) : received.length === 0 ? (
            <EmptyState
              title="No dividends recorded yet"
              description="Log each payment as it arrives and it'll show up here, compared against the projection above."
              action={
                <button type="button" className="btn btn-primary" onClick={() => openNew({ type: "DIVIDEND" })}>
                  Record a dividend
                </button>
              }
            />
          ) : (
            <TransactionsTable transactions={received} />
          )}
        </div>
      </section>
    </div>
  );
}
