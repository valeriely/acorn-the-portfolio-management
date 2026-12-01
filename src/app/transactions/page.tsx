"use client";

import { useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/components/data-context";
import { TransactionsTable, amountSGD, bondAmountSGD } from "@/components/transactions/transactions-table";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { Close, Search } from "@/components/ui/icons";
import { EmptyState, PageHeader, PrimaryAction, Skeleton } from "@/components/ui/primitives";
import { money, TX_LABELS } from "@/lib/format";
import type { TxType } from "@/lib/types";

const TYPES: TxType[] = ["BUY", "SELL", "DIVIDEND", "RSU_VEST", "TAX_WITHHOLDING", "SPLIT", "FEE"];
/** Bond purchases sit in the same list, under their own type. */
const BOND = "BOND";
type TypeFilter = "" | TxType | typeof BOND;

export default function TransactionsPage() {
  const { store, market, loading } = usePortfolio();
  const { openNew } = useTransactionDialog();

  const [query, setQuery] = useState("");
  const [type, setType] = useState<TypeFilter>("");

  // Links can open the list filtered: /transactions?type=dividend (or bond, buy…).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("type")?.toUpperCase().replace(/-/g, "_");
    if (wanted && (wanted === BOND || (TYPES as string[]).includes(wanted))) setType(wanted as TypeFilter);
  }, []);

  const instruments = store?.instruments ?? [];

  const filteredBonds = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (type && type !== BOND) return [];
    return (store?.bonds ?? []).filter(
      (b) => !term || [b.code, b.issuer, b.isin, "bond"].filter(Boolean).join(" ").toLowerCase().includes(term),
    );
  }, [store, query, type]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (type === BOND) return [];
    return (store?.transactions ?? [])
      .filter((tx) => {
        if (type && tx.type !== type) return false;
        if (!term) return true;
        const instrument = instruments.find((i) => i.id === tx.instrumentId);
        const haystack = [instrument?.ticker, instrument?.name, tx.note, TX_LABELS[tx.type]]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(term);
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date > b.date ? -1 : 1;
        return (a.createdAt ?? "") > (b.createdAt ?? "") ? -1 : 1;
      });
  }, [store, instruments, query, type]);

  const net =
    filtered.reduce((sum, tx) => sum + amountSGD(tx), 0) +
    filteredBonds.reduce((sum, b) => sum + bondAmountSGD(b, market?.fx), 0);
  const count = filtered.length + filteredBonds.length;
  const hasAny = (store?.transactions ?? []).length + (store?.bonds ?? []).length > 0;
  const filtersActive = Boolean(query || type);

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Every buy, sale and payment you've recorded, all in one place."
        actions={
          <PrimaryAction onClick={() => openNew()}>Add transaction</PrimaryAction>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-[280px]">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
            <Search />
          </span>
          <input
            className="input pl-8"
            placeholder="Search ticker, name or note"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <select className="input w-full sm:w-[172px]" value={type} onChange={(event) => setType(event.target.value as TypeFilter)}>
          <option value="">All types</option>
          {TYPES.map((value) => (
            <option key={value} value={value}>
              {TX_LABELS[value]}
            </option>
          ))}
          <option value={BOND}>Bond</option>
        </select>

        {filtersActive && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setQuery("");
              setType("");
            }}
          >
            <Close />
            Clear
          </button>
        )}

        <p className="ml-auto text-[11.5px] text-ink-4">
          {count} {count === 1 ? "entry" : "entries"}
          {count > 0 && Math.abs(net) > 0.5 && (
            <>
              {" · net "}
              <span className="tnum">
                {net < 0 ? "−" : "+"}S$ {money(Math.abs(net), "SGD")}
              </span>
            </>
          )}
        </p>
      </div>

      <section className="panel" aria-label="Transactions">
        {loading ? (
          <div className="flex flex-col gap-3 p-5">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ) : !hasAny ? (
          <EmptyState
            title="No transactions yet"
            description="Record a purchase, a vest or a dividend. Holdings, average cost and profit are all derived from what you enter here."
            action={
              <PrimaryAction onClick={() => openNew({ type: "BUY" })}>Add transaction</PrimaryAction>
            }
          />
        ) : count === 0 ? (
          <EmptyState
            title="Nothing matches those filters"
            description="Try a different search term or type."
            action={
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery("");
                  setType("");
                }}
              >
                Clear filters
              </button>
            }
          />
        ) : (
          <TransactionsTable transactions={filtered} bonds={filteredBonds} />
        )}
      </section>

      <p className="mt-4 px-1 text-[11.5px] leading-relaxed text-ink-4">
        Cost basis uses the average-cost method. Sales and shares withheld for tax release basis at the
        weighted-average price. Stock splits multiply quantity and divide average price, leaving total cost
        unchanged.
      </p>
    </div>
  );
}
