"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChartLegend, LineChart, type ChartMarker, type ChartSeries } from "@/components/charts/line-chart";
import { usePortfolio } from "@/components/data-context";
import { TransactionsTable } from "@/components/transactions/transactions-table";
import { useTransactionDialog } from "@/components/transactions/transaction-dialog";
import { ChevronLeft } from "@/components/ui/icons";
import {
  Delta,
  KeyValue,
  PageHeader,
  PrimaryAction,
  SecondaryAction,
  PanelHeader,
  Segmented,
  Skeleton,
  StatRow,
  Tag,
  Ticker,
} from "@/components/ui/primitives";
import {
  currencyTone,
  exchangeTone,
  kindTone,
  money,
  percent,
  price as formatPrice,
  shares as formatShares,
  TX_LABELS,
} from "@/lib/format";
import { RANGES, type RangeKey } from "@/lib/ranges";
import { HOLDINGS_URL_KEY } from "@/components/holdings/holdings-table";

export default function HoldingDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { snapshot, store, loading } = usePortfolio();
  const { openNew } = useTransactionDialog();

  const [range, setRange] = useState<RangeKey>("1Y");
  const [points, setPoints] = useState<Array<{ date: string; value: number }> | null>(null);
  const [chartLoading, setChartLoading] = useState(true);

  const holding = snapshot?.holdings.find((h) => h.instrument.id === id);
  const instrument = store?.instruments.find((i) => i.id === id);

  const transactions = useMemo(
    () =>
      (store?.transactions ?? [])
        .filter((t) => t.instrumentId === id)
        .sort((a, b) => (a.date > b.date ? -1 : 1)),
    [store, id],
  );

  useEffect(() => {
    let cancelled = false;
    setChartLoading(true);
    void (async () => {
      try {
        const res = await fetch(`/api/instrument-series?id=${encodeURIComponent(id)}&range=${range}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!cancelled && Array.isArray(data.points)) setPoints(data.points);
      } catch {
        if (!cancelled) setPoints([]);
      } finally {
        if (!cancelled) setChartLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, range]);

  /**
   * The average-cost line only earns its place while it is near the price. A
   * position up 160% would otherwise drag the axis down and flatten a year of
   * price movement into a band — so when it falls far outside, it is stated as
   * a number under the chart instead of squashing the thing you came to read.
   */
  const { series, costLineHidden } = useMemo<{ series: ChartSeries[]; costLineHidden: boolean }>(() => {
    if (!points || points.length === 0 || !holding) return { series: [], costLineHidden: false };

    const values = points.map((p) => p.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = high - low || high || 1;
    const avg = holding.avgPriceLocal;
    const withinView = avg >= low - span * 0.6 && avg <= high + span * 0.6;

    const priceSeries: ChartSeries = {
      key: "price",
      label: `${holding.instrument.ticker} close`,
      color: "var(--color-accent)",
      fill: true,
      points,
    };

    if (!withinView) return { series: [priceSeries], costLineHidden: true };

    return {
      series: [
        priceSeries,
        {
          key: "avg",
          label: "Your average cost",
          color: "#6b6b73",
          dim: true,
          points: points.map((p) => ({ date: p.date, value: avg })),
        },
      ],
      costLineHidden: false,
    };
  }, [points, holding]);

  // Markers land on the dates you actually traded, so the price line carries
  // your own history rather than just the market's.
  const markers = useMemo<ChartMarker[]>(() => {
    if (!points) return [];
    const dates = new Set(points.map((p) => p.date));
    return transactions
      .filter((t) => dates.has(t.date) && ["BUY", "SELL", "RSU_VEST"].includes(t.type))
      .map((t) => ({
        date: t.date,
        tone: t.type === "SELL" ? ("neg" as const) : ("pos" as const),
        label: `${TX_LABELS[t.type]} ${formatShares(t.quantity)} at ${formatPrice(t.price, t.currency)} ${t.currency}`,
      }));
  }, [transactions, points]);

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[120px] w-full" />
        <Skeleton className="h-[300px] w-full" />
      </div>
    );
  }

  if (!instrument) {
    return (
      <div className="panel p-10 text-center">
        <p className="text-[13px] text-ink-2">That holding doesn&rsquo;t exist.</p>
        <Link href="/holdings" className="btn mt-4">
          Back to holdings
        </Link>
      </div>
    );
  }

  const currency = instrument.currency;

  return (
    <div>
      <BackToHoldings />

      <PageHeader
        title={instrument.name}
        meta={
          <div className="flex items-center gap-2">
            <Ticker symbol={instrument.ticker} />
            <Tag tone={exchangeTone(instrument.exchange)}>{instrument.exchange}</Tag>
            <Tag tone={currencyTone(currency)}>{currency}</Tag>
            <Tag tone={kindTone(instrument.kind)}>{instrument.kind === "etf" ? "ETF" : "Stock"}</Tag>
            {holding && holding.rsuQuantity > 0 && (
              <Tag tone="accent">{formatShares(holding.rsuQuantity)} from vesting</Tag>
            )}
          </div>
        }
        actions={
          <>
            <SecondaryAction onClick={() => openNew({ type: "SELL", instrumentId: id })}>Add sale</SecondaryAction>
            <PrimaryAction onClick={() => openNew({ type: "BUY", instrumentId: id })}>Add purchase</PrimaryAction>
          </>
        }
      />

      {!holding ? (
        <section className="panel p-8 text-center">
          <p className="text-[13px] text-ink-2">You don&rsquo;t hold any {instrument.ticker} right now.</p>
          <p className="mt-1.5 text-[12.5px] text-ink-4">
            {transactions.length > 0
              ? "Past transactions are listed below."
              : "Record a purchase to start tracking this position."}
          </p>
        </section>
      ) : (
        <StatRow columns={5}>
          <div className="p-5">
            <p className="eyebrow">Market value</p>
            <p className="figure mt-2 text-[22px] font-medium text-ink">
              S$ {money(holding.marketValueSGD, "SGD")}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-4">
              {formatPrice(holding.marketValueLocal, currency)} {currency}
            </p>
          </div>
          <div className="p-5">
            <p className="eyebrow">Shares held</p>
            <p className="figure mt-2 text-[22px] font-medium text-ink">{formatShares(holding.quantity)}</p>
          </div>
          <div className="p-5">
            <p className="eyebrow">Average cost</p>
            <p className="figure mt-2 text-[22px] font-medium text-ink">
              {formatPrice(holding.avgPriceLocal, currency)}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-4">{currency} per share, including fees</p>
          </div>
          <div className="p-5">
            <p className="eyebrow">Market price</p>
            <p className="figure mt-2 text-[22px] font-medium text-ink">{formatPrice(holding.price, currency)}</p>
            <p className="mt-1">
              <span
                className={`text-[11.5px] ${
                  Math.abs(holding.dayChangePct) < 0.005
                    ? "text-ink-4"
                    : holding.dayChangePct > 0
                      ? "text-pos"
                      : "text-neg"
                }`}
              >
                {percent(holding.dayChangePct, { sign: true })} today
              </span>
            </p>
          </div>
          <div className="p-5">
            <p className="eyebrow">Unrealised P/L</p>
            <p className="mt-2">
              <Delta value={holding.unrealizedSGD} size="lg" />
            </p>
            <p className="mt-1">
              <Delta value={holding.unrealizedPct} kind="percent" />
            </p>
          </div>
        </StatRow>
      )}

      <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-[1fr_300px]">
        <section className="panel">
          <header className="flex items-start justify-between gap-5 px-5 pt-5">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Price and your entries</h2>
              <p className="mt-0.5 text-[13px] text-ink-2">
                Closing price in {currency}. Markers show the days you bought, sold or vested.
              </p>
            </div>
            <Segmented
              label="Time range"
              value={range}
              onChange={setRange}
              options={RANGES.map((r) => ({ key: r.key, label: r.label }))}
            />
          </header>
          <div className="mt-2 px-2 pb-2">
            <div className="px-3">
              <LineChart
                series={series}
                markers={markers}
                loading={chartLoading}
                height={300}
                ariaLabel={`${instrument.name} closing price with your transaction dates marked`}
                format={(value) => formatPrice(value, currency)}
                formatFull={(value) => `${formatPrice(value, currency)} ${currency}`}
              />
            </div>
          </div>
          <footer className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
            <ChartLegend series={series} />
            {costLineHidden && holding && (
              <p className="text-[11px] text-ink-4">
                Your average cost of {formatPrice(holding.avgPriceLocal, currency)} {currency} sits well below this
                range.
              </p>
            )}
          </footer>
        </section>

        <div className="flex flex-col gap-4">
          <section className="panel p-5">
            <PanelHeader title="Position detail" className="mb-2" />
            <dl className="divide-y divide-line-faint">
              {holding && (
                <>
                  <KeyValue label="Cost basis" value={`S$ ${money(holding.costSGD, "SGD")}`} />
                  <KeyValue
                    label={`Cost basis (${currency})`}
                    value={formatPrice(holding.costLocal, currency)}
                  />
                  <KeyValue label="Portfolio weight" value={percent(holding.weight * 100, { decimals: 1 })} />
                  <KeyValue label="FX rate" value={currency === "SGD" ? "—" : holding.fxRate.toFixed(4)} />
                </>
              )}
              <KeyValue
                label="Realised P/L"
                value={
                  Math.abs(holding?.realizedSGD ?? 0) < 0.5 ? (
                    <span className="text-ink-3">S$ 0</span>
                  ) : (
                    <Delta value={holding?.realizedSGD ?? 0} />
                  )
                }
              />
              <KeyValue
                label="Dividends received"
                value={`S$ ${money(holding?.dividendsSGD ?? 0, "SGD")}`}
              />
              <KeyValue
                label="Fees paid"
                value={`S$ ${money(holding?.feesSGD ?? 0)}`}
              />
              <KeyValue label="Quote symbol" value={instrument.quoteSymbol} mono />
            </dl>
          </section>
        </div>
      </div>

      <section className="panel mt-4" aria-label="Transaction history">
        <PanelHeader
          className="px-5 pb-4 pt-5"
          title="Transaction history"
          description={`${transactions.length} ${transactions.length === 1 ? "entry" : "entries"} for ${instrument.ticker}.`}
        />
        <div className="border-t border-line">
          <TransactionsTable
            transactions={transactions}
            showInstrument={false}
            emptyMessage={`No transactions recorded for ${instrument.ticker} yet.`}
          />
        </div>
      </section>
    </div>
  );
}

/**
 * Back to Stock holdings, with the filters you left it with (the list
 * remembers its own address for this tab; see HOLDINGS_URL_KEY).
 */
function BackToHoldings() {
  const [href, setHref] = useState("/holdings");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(HOLDINGS_URL_KEY);
      if (saved?.startsWith("/holdings")) setHref(saved);
    } catch {
      /* storage off: plain /holdings */
    }
  }, []);
  return (
    <Link href={href} className="btn btn-ghost -ml-2 mb-4 gap-1 px-2 text-[13px] text-ink-2 hover:text-ink">
      <ChevronLeft />
      Stock holdings
    </Link>
  );
}
