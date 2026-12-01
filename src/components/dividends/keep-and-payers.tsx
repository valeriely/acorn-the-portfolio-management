"use client";

import { StackedBar } from "@/components/ui/stacked-bar";
import { SummaryStat, Ticker } from "@/components/ui/primitives";
import {
  breakdownShape,
  dividendYield,
  expectedAnnual,
  payoutBreakdown,
  trend,
  ttmPerShare,
} from "@/lib/dividend-income";
import { money, shares as formatShares, shortDate } from "@/lib/format";
import { perShare, sgd } from "./goal-cards";
import type { DividendIncome } from "./use-dividend-income";

const TAX = "var(--color-neg)";
const LANDS = "var(--color-chart-bar)";

/* --------------------------- what you actually keep --------------------------- */

export function KeepCard({ data }: { data: DividendIncome }) {
  const { gross, tax, net, taxedMarkets, payerMarkets, taxedBy } = data.keep;
  const share = (v: number) => (gross > 0 ? `${Math.round((v / gross) * 100)}%` : "0%");
  const note =
    tax <= 0
      ? payerMarkets.length === 1 && payerMarkets[0] === "Singapore"
        ? "All your payers are on SGX, which pays dividends without withholding tax."
        : `None of your payers' markets (${payerMarkets.join(", ")}) take withholding tax from you.`
      : taxedMarkets.length === 1 && taxedMarkets[0] === "United States"
        ? "The US keeps 30% of the dividends it pays you, as Singapore has no tax treaty with it. Your Singapore payers aren't taxed."
        : `${taxedMarkets.join(" and ")} take tax before dividends reach you.`;

  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="keep-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="keep-title" className="text-[15px] font-semibold text-ink">
          What you actually keep
        </h2>
        <p className="text-[13px] text-ink-2">A year, at today&rsquo;s payouts</p>
      </div>
      <div className="mt-4">
        <StackedBar
          label="Dividends a year: what lands in your account and the tax withheld"
          segments={[
            { id: "lands", value: net, color: LANDS, label: `Lands in your account · ${sgd(net)} · ${share(net)}` },
            { id: "tax", value: tax, color: TAX, label: `Tax withheld · ${sgd(tax)} · ${share(tax)}` },
          ]}
        />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
        <SummaryStat label="Paid out by companies" value={sgd(gross)} note="Before any tax" />
        <SummaryStat label="Tax withheld" color={TAX} value={tax > 0 ? `−${sgd(tax)}` : sgd(0)} note={share(tax)} />
        <SummaryStat
          label="Lands in your account"
          color={LANDS}
          value={sgd(net)}
          note={`About ${sgd(net / 12)} a month`}
        />
      </div>
      {taxedBy.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-[13px] font-medium text-ink">Where the tax comes from</h3>
          <table className="mt-2 w-full text-[13px]">
            <caption className="sr-only">Tax withheld a year, by holding, in SGD</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Holding</th>
                <th scope="col">Market and rate</th>
                <th scope="col">Dividends before tax</th>
                <th scope="col">Tax withheld</th>
              </tr>
            </thead>
            <tbody>
              {taxedBy.map((t) => (
                <tr key={t.id} className="border-b border-line-faint last:border-b-0">
                  <td className="py-2 pr-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <Ticker symbol={t.ticker} />
                      <span className="hidden truncate text-ink-2 sm:inline">{t.name}</span>
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-ink-2">
                    {t.market} · {Math.round(t.rate * 100)}%
                  </td>
                  <td className="tnum whitespace-nowrap py-2 pr-3 text-right text-ink-2">
                    of {sgd(t.gross, t.gross < 100 ? 2 : 0)}
                  </td>
                  <td className="tnum whitespace-nowrap py-2 text-right text-neg">−{sgd(t.tax, t.tax < 100 ? 2 : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-[13px] text-ink-2">{note}</p>
    </section>
  );
}

/* -------------------------- where your dividends come from -------------------------- */

const TREND = {
  raised: { text: "Raised ▲", tone: "text-pos" },
  same: { text: "Same", tone: "text-ink-2" },
  cut: { text: "Cut ▼", tone: "text-neg" },
} as const;

export function PayersTable({ data }: { data: DividendIncome }) {
  const asOf = data.asOf;
  const rows = data.paying
    .map((h) => ({ h, income: expectedAnnual(h, asOf, false) }))
    .sort((a, b) => b.income - a.income);
  const total = rows.reduce((s, r) => s + r.income, 0);
  const worth = rows.reduce((s, r) => s + r.h.shares * r.h.price * r.h.fx, 0);
  const avgYield = worth > 0 ? total / worth : null;
  const maxIncome = Math.max(...rows.map((r) => r.income), 0.0001);
  const showTrend = rows.some((r) => trend(r.h, asOf, data.historyFrom) !== null);

  return (
    <section aria-labelledby="payers-title">
      <div className="mb-3">
        <h2 id="payers-title" className="text-[17px] font-semibold text-ink">
          Where your dividends come from
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-2">
          {rows.length === 1 ? "1 of your holdings pays" : `${rows.length} of your holdings pay`} dividends. Shares ×
          dividend per share = what you get a year.
        </p>
      </div>
      <div className="panel overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="grid-table stock-table payers-table sticky-first min-w-[1000px] table-fixed">
            <caption className="sr-only">
              Each holding that pays dividends: shares times dividend per share over the last 12 months gives the
              dividend income a year, in SGD before tax.
            </caption>
            <thead>
              <tr>
                <th scope="col">Holding</th>
                <th scope="col" className="num w-[72px]">Shares</th>
                <th aria-hidden="true" className="w-[20px]" />
                <th scope="col" className="num w-[140px]">Dividend per share</th>
                <th aria-hidden="true" className="w-[20px]" />
                <th scope="col" className="num w-[185px]">Dividend income a year · S$</th>
                <th scope="col" className="num w-[60px]">Yield</th>
                {showTrend && (
                  <th scope="col" className="w-[100px]">
                    Vs last year
                  </th>
                )}
                <th scope="col" className="w-[200px]">Next pay date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ h, income }) => {
                const payouts = payoutBreakdown(h, asOf);
                const shape = breakdownShape(payouts);
                const amount = perShare;
                const breakdown = shape.equal ? `${shape.count} × ${amount(shape.amounts[0])}` : shape.amounts.map(amount).join(" + ");
                const yieldValue = dividendYield(h, asOf);
                const t = trend(h, asOf, data.historyFrom);
                const next = data.yearAhead.find((p) => p.id === h.id);
                return (
                  <tr key={h.id} className="row-hover">
                    <td className="overflow-hidden">
                      <span className="flex min-w-0 items-center gap-2">
                        <Ticker symbol={h.ticker} />
                        <span className="truncate text-[13px] text-ink">{h.name}</span>
                      </span>
                    </td>
                    <td className="num text-[13px] text-ink">{formatShares(h.shares)}</td>
                    <td aria-hidden="true" className="text-center text-ink-3">×</td>
                    <td className="num">
                      <span className="block text-[13px] text-ink">
                        {amount(ttmPerShare(h, asOf))} <span className="text-[11.5px] text-ink-2">{h.currency}</span>
                      </span>
                      <span
                        className="mt-0.5 block truncate text-[12px] text-ink-2"
                        title={payouts.map((p) => `${shortDate(p.date)}: ${amount(p.amount)}`).join("\n")}
                        aria-label={`Paid ${payouts.map((p) => `${amount(p.amount)} on ${shortDate(p.date)}`).join(", ")}`}
                      >
                        {breakdown}
                      </span>
                    </td>
                    <td aria-hidden="true" className="text-center text-ink-3">=</td>
                    <td className="num">
                      <span className="block text-[13px] font-semibold text-ink">{money(income, "SGD")}</span>
                      <span className="mt-1 flex items-center justify-end gap-2 text-[12px] text-ink-2">
                        <span className="h-1 w-14 overflow-hidden rounded-full bg-equity-track" aria-hidden="true">
                          <span className="block h-full rounded-full bg-chart-bar" style={{ width: `${Math.max(2, (income / maxIncome) * 100)}%` }} />
                        </span>
                        <span className="tnum w-9">{total > 0 ? `${Math.round((income / total) * 100)}%` : "—"}</span>
                      </span>
                    </td>
                    <td className="num text-[13px] text-ink">{yieldValue !== null ? `${(yieldValue * 100).toFixed(1)}%` : "—"}</td>
                    {showTrend && (
                      <td className={`text-[13px] ${t ? TREND[t].tone : "text-ink-2"}`}>{t ? TREND[t].text : "—"}</td>
                    )}
                    <td>
                      {next ? (
                        <>
                          <span className="block text-[13px] text-ink">
                            {shortDate(next.date)}{" "}
                            <span className="text-ink-2">
                              ≈ {amount(next.perShare)}/share
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[12px] text-ink-2">
                            {next.wentEx ? "went ex " : next.kind === "declared" ? "own by " : "ex ≈ "}
                            {shortDate(next.exDate)}
                          </span>
                        </>
                      ) : (
                        <span className="text-[13px] text-ink-2">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="text-left text-[13px] font-semibold text-ink">
                  Total
                </th>
                <td colSpan={4} />
                <td className="num text-[13px] font-semibold text-ink">{money(total, "SGD")}</td>
                <td className="num text-[13px] font-semibold text-ink">{avgYield !== null ? `${(avgYield * 100).toFixed(1)}%` : "—"}</td>
                <td colSpan={showTrend ? 2 : 1} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}
