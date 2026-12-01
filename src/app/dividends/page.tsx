"use client";

import { useState } from "react";
import { GoalCard, YearsCard } from "@/components/dividends/goal-cards";
import { GoalDialog } from "@/components/dividends/goal-dialog";
import { KeepCard, PayersTable } from "@/components/dividends/keep-and-payers";
import { PayoutsCard } from "@/components/dividends/payouts-card";
import { useDividendIncome } from "@/components/dividends/use-dividend-income";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { EmptyState, PageHeader, PrimaryAction, Skeleton } from "@/components/ui/primitives";

export default function DividendsPage() {
  const data = useDividendIncome();
  const { openNew } = useTransactionDialog();
  const [editingGoal, setEditingGoal] = useState(false);

  return (
    <div>
      <PageHeader
        title="Dividends"
        description="Dividends are cash companies pay you for owning their shares. Here's what you've received, what's on its way, and how close you are to your goal."
        actions={<PrimaryAction onClick={() => openNew({ type: "DIVIDEND" })}>Add dividend</PrimaryAction>}
      />

      {data.failed && !data.ready ? (
        <section className="panel rounded-2xl">
          <EmptyState
            title="Payout history isn't available right now"
            description="Your logged dividends are safe. Try again in a little while."
          />
        </section>
      ) : !data.ready ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {[0, 1].map((i) => (
            <section key={i} className="panel rounded-2xl p-6">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-4 h-10 w-56" />
              <Skeleton className="mt-5 h-3.5 w-full" />
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <GoalCard data={data} onEditGoal={() => setEditingGoal(true)} />
            <YearsCard data={data} />
          </div>
          <PayoutsCard data={data} />
          {data.paying.length > 0 && <KeepCard data={data} />}
          {data.paying.length > 0 ? (
            <PayersTable data={data} />
          ) : (
            <section className="panel rounded-2xl">
              <EmptyState
                title="Nothing you own pays dividends yet"
                description="When you hold shares that pay out, they'll show up here with what each one pays you."
              />
            </section>
          )}
          <p className="text-[13px] leading-relaxed text-ink-2">
            Estimates use last year&rsquo;s payouts × the shares you own today. Companies can change what they pay. Own
            a stock before its ex-dividend date to get the next payout; the cash usually arrives two to four weeks later,
            so pay dates here are estimates.
          </p>
        </div>
      )}

      <GoalDialog open={editingGoal} onClose={() => setEditingGoal(false)} data={data} />
    </div>
  );
}
