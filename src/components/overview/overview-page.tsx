"use client";

import { useEffect, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { useUserName } from "@/components/use-name";
import { PerformancePanel } from "@/components/overview/performance-panel";
import { PortfolioCards } from "@/components/overview/portfolio-cards";
import { StatCards } from "@/components/overview/stat-cards";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Plus, Warning } from "@/components/ui/icons";

function greeting(hour: number) {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function OverviewPage() {
  const { error, store } = usePortfolio();
  const { name } = useUserName();
  const { openNew } = useTransactionDialog();
  // Worked out in the browser, so it follows your clock, not the server's.
  const [hello, setHello] = useState("Hello");
  useEffect(() => setHello(greeting(new Date().getHours())), []);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.03em] text-ink">
            {hello}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="description mt-1">Here&rsquo;s how your portfolio is doing today.</p>
        </div>
        <button type="button" className="btn btn-primary h-9 px-4" onClick={() => openNew()}>
          <Plus />
          New transaction
        </button>
      </header>

      {error ? (
        <div className="panel flex items-start gap-3 p-5">
          <span className="mt-0.5 text-neg">
            <Warning />
          </span>
          <div>
            <p className="text-[13px] font-medium text-ink">We couldn&rsquo;t load your portfolio</p>
            <p className="mt-1 text-[12.5px] text-ink-3">{error}</p>
          </div>
        </div>
      ) : (
        <>
          <StatCards />
          <PerformancePanel />
          <PortfolioCards />
        </>
      )}
    </div>
  );
}
