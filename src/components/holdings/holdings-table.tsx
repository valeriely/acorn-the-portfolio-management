"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Warning } from "@/components/ui/icons";
import { Delta, RsuTag, Ticker } from "@/components/ui/primitives";
import { money, percent, price as formatPrice, shares as formatShares } from "@/lib/format";
import type { Holding } from "@/lib/types";

function HoldingName({ holding }: { holding: Holding }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Ticker symbol={holding.instrument.ticker} />
      <span className="truncate text-[12.5px] text-ink-2">{holding.instrument.name}</span>
      {holding.rsuQuantity > 0 && (
        <RsuTag />
      )}
      {holding.priceIsStale && (
        <span className="shrink-0 text-s4" title="Live price unavailable — showing the last known price">
          <Warning />
        </span>
      )}
    </span>
  );
}

/** Compact variant: the Overview's answer to "what do I own right now". */
export function HoldingsOverviewTable({ holdings }: { holdings: Holding[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-table sticky-first table-fixed min-w-[900px]">
        <thead>
          <tr>
            <th>Holding</th>
            <th className="num w-[92px]">Shares</th>
            <th className="num w-[100px]">Avg cost</th>
            <th className="num w-[100px]">Price</th>
            <th className="w-[56px]">Ccy</th>
            <th className="num w-[110px]">Value</th>
            <th className="num w-[120px]">Value (SGD)</th>
            <th className="num w-[150px]">P/L (SGD)</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((holding) => (
            <tr key={holding.instrument.id} className="row-hover group">
              <td className="overflow-hidden">
                <Link href={`/holdings/${holding.instrument.id}`} className="block">
                  <HoldingName holding={holding} />
                </Link>
              </td>
              <td className="num text-ink-2">{formatShares(holding.quantity)}</td>
              <td className="num text-ink-2">{formatPrice(holding.avgPriceLocal, holding.instrument.currency)}</td>
              <td className="num text-ink">{formatPrice(holding.price, holding.instrument.currency)}</td>
              <td className="text-[11.5px] text-ink-4">{holding.instrument.currency}</td>
              <td className="num text-ink-2">{money(holding.marketValueLocal, holding.instrument.currency)}</td>
              <td className="num text-ink">{money(holding.marketValueSGD, "SGD")}</td>
              <td className="num">
                <span className="flex items-baseline justify-end gap-2.5">
                  <Delta value={holding.unrealizedSGD} />
                  <span className="tnum w-[58px] text-right text-[11.5px] text-ink-3">
                    {percent(holding.unrealizedPct, { sign: true, decimals: 1 })}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Stock holdings table: six columns, each cell a main line and a muted second
   line. Sortable by any column; 25 rows, then "Show more".
--------------------------------------------------------------------------- */

type SortKey = "holding" | "shares" | "bought" | "worth" | "paid" | "change";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 25;

const COLUMNS: Array<{ key: SortKey; label: string; numeric: boolean; width?: string }> = [
  { key: "holding", label: "Holding", numeric: false },
  { key: "shares", label: "Shares", numeric: true, width: "w-[96px]" },
  { key: "bought", label: "Bought at → now", numeric: true, width: "w-[170px]" },
  { key: "worth", label: "Worth now (S$)", numeric: true, width: "w-[150px]" },
  { key: "paid", label: "You paid (S$)", numeric: true, width: "w-[120px]" },
  { key: "change", label: "Up or down (S$)", numeric: true, width: "w-[140px]" },
];

const sortValue: Record<SortKey, (h: Holding) => number | string> = {
  holding: (h) => h.instrument.ticker.toLowerCase(),
  shares: (h) => h.quantity,
  // Prices are in different currencies, so this sorts by how far each has moved.
  bought: (h) => (h.avgPriceLocal > 0 ? h.price / h.avgPriceLocal : 0),
  worth: (h) => h.marketValueSGD,
  paid: (h) => h.costSGD,
  change: (h) => h.unrealizedSGD,
};

const wholeSgd = (v: number) => money(v, "SGD", { decimals: 0 });

/** Where the Stock holdings page saves its address (filters included), so a
 *  holding's "← Stock holdings" button returns to the same view. */
export const HOLDINGS_URL_KEY = "acorn:holdings-url";

/** Which currency the money columns use: SGD for every row, or each
 *  holding's own trading currency. */
export type TableCurrency = "sgd" | "local";

/** "US$67,790" / "S$10,815" / "HK$1,200": the currency always spelled out,
 *  since rows in this mode mix currencies. */
const SYMBOLS: Record<string, string> = { SGD: "S$", USD: "US$", HKD: "HK$", AUD: "A$", GBP: "£", EUR: "€", JPY: "¥" };
const inCurrency = (v: number, ccy: string) => `${SYMBOLS[ccy] ?? `${ccy} `}${money(Math.abs(v), ccy, { decimals: 0 })}`;

export function StockHoldingsTable({
  holdings,
  colours,
  weights,
  currency = "sgd",
}: {
  holdings: Holding[];
  /** Money columns in SGD (default) or each holding's own currency. Sorting
   *  always uses the SGD figures, so rows in different currencies compare. */
  currency?: TableCurrency;
  /** Holding id → palette index (0–6); missing means the grey "Other". */
  colours: Map<string, number>;
  /** Holding id → share of the whole portfolio (0–1). */
  weights: Map<string, number>;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "worth", dir: "desc" });
  const [shown, setShown] = useState(PAGE_SIZE);

  const rows = useMemo(() => {
    const get = sortValue[sort.key];
    return [...holdings].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      const order = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return sort.dir === "asc" ? order : -order;
    });
  }, [holdings, sort]);

  const local = currency === "local";
  const maxWeight = Math.max(...holdings.map((h) => weights.get(h.instrument.id) ?? 0), 0.0001);
  const visible = rows.slice(0, shown);
  const remaining = rows.length - visible.length;

  const onSort = (key: SortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "holding" ? "asc" : "desc" },
    );

  return (
    <>
      {/* Phones: a list with the two numbers that matter, instead of a wide
          table that hides them off to the side. Tap a row for the detail. */}
      <div className="sm:hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
          <label htmlFor="holdings-sort" className="text-[13px] text-ink-2">
            Sort by
          </label>
          <select
            id="holdings-sort"
            className="input h-11 w-auto pr-8 text-[16px]"
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":") as [SortKey, SortDir];
              setSort({ key, dir });
            }}
          >
            <option value="worth:desc">Worth now, biggest first</option>
            <option value="change:desc">Up the most</option>
            <option value="change:asc">Down the most</option>
            <option value="paid:desc">You paid, most first</option>
            <option value="holding:asc">Name, A to Z</option>
          </select>
        </div>
        <ul>
          {visible.map((h) => {
            const id = h.instrument.id;
            const ccy = h.instrument.currency;
            const colour = colours.get(id);
            const up = (local ? h.unrealizedLocal : h.unrealizedSGD) >= 0;
            return (
              <li key={id} className="border-b border-line-faint last:border-b-0">
                <Link href={`/holdings/${id}`} className="row-hover flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <span
                    aria-hidden="true"
                    className="h-9 w-1 shrink-0 rounded-full"
                    style={{ background: colour === undefined ? "var(--color-holding-other)" : `var(--color-holding-${colour + 1})` }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <Ticker symbol={h.instrument.ticker} />
                      {h.rsuQuantity > 0 && <RsuTag />}
                      {h.priceIsStale && (
                        <span className="shrink-0 text-s4" title="Live price unavailable — showing the last known price">
                          <Warning />
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block truncate text-[13px] text-ink-2">{h.instrument.name}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="tnum block text-[15px] font-semibold text-ink">
                      {local ? inCurrency(h.marketValueLocal, ccy) : `S$${wholeSgd(h.marketValueSGD)}`}
                    </span>
                    <span className={`tnum mt-1 block text-[13px] ${up ? "text-pos" : "text-neg"}`}>
                      {up ? "+" : "−"}
                      {local ? inCurrency(h.unrealizedLocal, ccy) : `S$${wholeSgd(Math.abs(h.unrealizedSGD))}`}
                      {" ("}
                      {percent(h.unrealizedPct, { sign: true, decimals: 1 })}
                      {")"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="grid-table stock-table sticky-first table-fixed min-w-[900px]">
          <caption className="sr-only">
            Your stocks and ETFs, sorted by {COLUMNS.find((c) => c.key === sort.key)?.label},{" "}
            {sort.dir === "asc" ? "smallest first" : "largest first"}.
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((c) => ({ ...c, label: currency === "local" ? c.label.replace(" (S$)", "") : c.label })).map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`${c.numeric ? "num" : ""} ${c.width ?? ""}`}
                  aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className={`inline-flex min-h-8 items-center gap-1 rounded hover:text-ink ${
                      sort.key === c.key ? "text-ink" : ""
                    } ${c.numeric ? "flex-row-reverse" : ""}`}
                  >
                    {c.label}
                    <span aria-hidden="true" className={sort.key === c.key ? "" : "opacity-0"}>
                      {sort.dir === "asc" ? "↑" : "↓"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((h) => {
              const id = h.instrument.id;
              const ccy = h.instrument.currency;
              const colour = colours.get(id);
              const weight = weights.get(id) ?? 0;
              const up = (local ? h.unrealizedLocal : h.unrealizedSGD) >= 0;
              return (
                <tr key={id} className="row-hover">
                  <td className="overflow-hidden">
                    <Link href={`/holdings/${id}`} className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="h-8 w-1 shrink-0 rounded-full"
                        style={{ background: colour === undefined ? "var(--color-holding-other)" : `var(--color-holding-${colour + 1})` }}
                      />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <Ticker symbol={h.instrument.ticker} />
                          <span className="truncate text-[13px] text-ink">{h.instrument.name}</span>
                          {h.rsuQuantity > 0 && <RsuTag />}
                          {h.priceIsStale && (
                            <span className="shrink-0 text-s4" title="Live price unavailable — showing the last known price">
                              <Warning />
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[12px] text-ink-2">
                          {h.instrument.exchange}, {ccy}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="num">
                    <span className="block text-[13px] text-ink">{formatShares(h.quantity)}</span>
                    <span className="mt-0.5 block text-[12px] text-ink-2">{h.rsuQuantity > 0 ? `${formatShares(h.rsuQuantity)} RSU` : "\u00a0"}</span>
                  </td>
                  <td className="num">
                    <span className="block text-[13px]">
                      <span className="text-ink-2">{formatPrice(h.avgPriceLocal, ccy)}</span>
                      <span className="text-ink-3"> → </span>
                      <span className="text-ink">{formatPrice(h.price, ccy)}</span>
                    </span>
                    <span className="mt-0.5 block text-[12px] text-ink-2">in {ccy}</span>
                  </td>
                  <td className="num">
                    <span className="block text-[13px] font-semibold text-ink">{local ? inCurrency(h.marketValueLocal, ccy) : wholeSgd(h.marketValueSGD)}</span>
                    <span className="mt-1 flex items-center justify-end gap-2 text-[12px] text-ink-2">
                      <span className="h-1 w-14 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
                        <span
                          className="block h-full rounded-full bg-ink-2"
                          style={{ width: `${Math.max(2, (weight / maxWeight) * 100)}%` }}
                        />
                      </span>
                      <span className="tnum w-9">{percent(weight * 100, { decimals: 0 })}</span>
                    </span>
                  </td>
                  <td className="num">
                    <span className="block text-[13px] text-ink">{local ? inCurrency(h.costLocal, ccy) : wholeSgd(h.costSGD)}</span>
                    <span className="mt-0.5 block text-[12px]">&nbsp;</span>
                  </td>
                  <td className="num">
                    <span className={`block text-[13px] font-medium ${up ? "text-pos" : "text-neg"}`}>
                      {up ? "+" : "−"}
                      {local ? inCurrency(h.unrealizedLocal, ccy) : wholeSgd(Math.abs(h.unrealizedSGD))}
                    </span>
                    <span className={`mt-0.5 block text-[12px] ${up ? "text-pos" : "text-neg"}`}>
                      {percent(h.unrealizedPct, { sign: true, decimals: 1 })}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {remaining > 0 && (
        <div className="border-t border-line p-3 text-center">
          <button type="button" className="btn btn-ghost max-sm:h-11" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            Show {remaining} more holding{remaining === 1 ? "" : "s"}
          </button>
        </div>
      )}
    </>
  );
}
