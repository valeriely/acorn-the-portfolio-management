"use client";

import Link from "next/link";
import { Warning } from "@/components/ui/icons";
import { Delta, Ticker } from "@/components/ui/primitives";
import { money, percent, price as formatPrice, shares as formatShares } from "@/lib/format";
import type { Holding } from "@/lib/types";

function HoldingName({ holding }: { holding: Holding }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Ticker symbol={holding.instrument.ticker} />
      <span className="truncate text-[12.5px] text-ink-2">{holding.instrument.name}</span>
      {holding.rsuQuantity > 0 && (
        <span className="pill shrink-0 border border-accent/30 text-[10.5px] text-accent">RSU</span>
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
      <table className="grid-table table-fixed">
        <thead>
          <tr>
            <th>Holding</th>
            <th className="num w-[92px]">Shares</th>
            <th className="num w-[100px]">Avg cost</th>
            <th className="num w-[100px]">Price</th>
            <th className="w-[56px]">Ccy</th>
            <th className="num w-[110px]">Value</th>
            <th className="num w-[120px]">Value&nbsp;· SGD</th>
            <th className="num w-[150px]">P/L&nbsp;· SGD</th>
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

/** Full variant, used on the Holdings page — every position in detail. */
export function HoldingsDetailTable({ holdings }: { holdings: Holding[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-table dense table-fixed">
        <thead>
          <tr>
            <th>Holding</th>
            <th className="w-[100px]">Exchange</th>
            <th className="num w-[92px]">Shares</th>
            <th className="num w-[96px]">Avg cost</th>
            <th className="num w-[92px]">Price</th>
            <th className="w-[52px]">Ccy</th>
            <th className="num w-[104px]">Market value</th>
            <th className="num w-[108px]">Cost basis&nbsp;· SGD</th>
            <th className="num w-[116px]">Market value&nbsp;· SGD</th>
            <th className="num w-[150px]">P/L&nbsp;· SGD</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((holding) => (
            <tr key={holding.instrument.id} className="row-hover">
              <td className="overflow-hidden">
                <Link href={`/holdings/${holding.instrument.id}`} className="block">
                  <HoldingName holding={holding} />
                </Link>
              </td>
              <td className="text-[12px] text-ink-3">{holding.instrument.exchange}</td>
              <td className="num text-ink-2">{formatShares(holding.quantity)}</td>
              <td className="num text-ink-2">{formatPrice(holding.avgPriceLocal, holding.instrument.currency)}</td>
              <td className="num text-ink">{formatPrice(holding.price, holding.instrument.currency)}</td>
              <td className="text-[11.5px] text-ink-4">{holding.instrument.currency}</td>
              <td className="num text-ink-2">{money(holding.marketValueLocal, holding.instrument.currency)}</td>
              <td className="num text-ink-2">{money(holding.costSGD, "SGD")}</td>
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
