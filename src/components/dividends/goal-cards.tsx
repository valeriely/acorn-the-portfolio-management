"use client";

import { useEffect, useState } from "react";
import { Celebration, GOAL_MESSAGES } from "@/components/celebration";
import { PrimaryAction } from "@/components/ui/primitives";
import { ProgressBar } from "@/components/ui/progress-bar";
import { goalProgress, type DividendGoal } from "@/lib/dividend-income";
import { money } from "@/lib/format";
import type { DividendIncome } from "./use-dividend-income";

export const sgd = (v: number, decimals = 0) => `S$${money(Math.abs(v), "SGD", { decimals })}`;

/** Per-share amounts: 0.71, 0.0197, 3.24 (no padding zeros). */
export function perShare(v: number): string {
  if (v >= 1) return v.toFixed(2);
  const fixed = v.toFixed(4).replace(/0+$/, "");
  return fixed.split(".")[1].length < 2 ? v.toFixed(2) : fixed;
}

const pct = (fraction: number, decimals = 1) => `${(fraction * 100).toFixed(decimals)}%`;

/* ----------------------------------- goal ----------------------------------- */

/** Remembers which goal was celebrated, so it's once per goal, not per visit. */
const CELEBRATED_KEY = "acorn:goal-celebrated";

export function GoalCard({ data, onEditGoal }: { data: DividendIncome; onEditGoal: () => void }) {
  const goal = data.goal;
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const reached = goal ? goalProgress(goal, data.incomeFor(goal.afterTax, goal.includeCoupons).annual, null, data.asOf).reached : false;
  const goalKey = goal ? `${goal.amount}/${goal.period}/${goal.afterTax}/${goal.includeCoupons}` : "";
  useEffect(() => {
    if (!goal || !reached) return;
    try {
      if (localStorage.getItem(CELEBRATED_KEY) === goalKey) return;
      localStorage.setItem(CELEBRATED_KEY, goalKey);
    } catch {
      /* can't remember: celebrate anyway */
    }
    const { annual } = data.incomeFor(goal.afterTax, goal.includeCoupons);
    const per = goal.period === "year" ? "a year" : "a month";
    const now = goal.period === "year" ? annual : annual / 12;
    setCelebrate(`Your dividends now pay ${sgd(now)} ${per}, against a goal of ${sgd(goal.amount)}.`);
    // Only when the goal or whether it's reached changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reached, goalKey]);
  const party = celebrate && (
    <Celebration summary={celebrate} messages={GOAL_MESSAGES} onClose={() => setCelebrate(null)} />
  );

  if (!goal) {
    return (
      <section className="panel flex flex-col justify-center rounded-2xl p-6" aria-labelledby="goal-title">
        <h2 id="goal-title" className="text-[15px] font-semibold text-ink">
          Set a dividend income goal
        </h2>
        <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-ink-2">
          Pick an amount you&rsquo;d like your dividends to pay you, like a monthly bill. You&rsquo;ll see how close
          you are and what it would take to get there.
        </p>
        <div className="mt-5">
          <PrimaryAction onClick={onEditGoal}>Set goal</PrimaryAction>
        </div>
      </section>
    );
  }

  const { annual, avgYield } = data.incomeFor(goal.afterTax, goal.includeCoupons);
  const g = goalProgress(goal, annual, avgYield, data.asOf);
  const yearly = goal.period === "year";
  const per = yearly ? "a year" : "a month";
  const scale = yearly ? 12 : 1;
  const target = g.goalMonthly * scale;
  const current = g.currentMonthly * scale;

  return (
    <section className="panel rounded-2xl p-6" aria-labelledby="goal-title">
      {party}
      {/* Titled like the other cards: a heading, then a grey line under it. */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="goal-title" className="text-[15px] font-semibold text-ink">
            Your goal
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {sgd(target)} {per}
            {goal.targetYear && ` by ${goal.targetYear}`}
          </p>
        </div>
        <button type="button" className="btn btn-ghost -mr-2 -mt-1 max-sm:h-11" onClick={onEditGoal}>
          Edit goal
        </button>
      </div>

      {g.reached ? (
        <>
          <p className="mt-4 text-[28px] font-semibold tracking-[-0.03em] text-accent">You&rsquo;ve reached your goal</p>
          <p className="mt-1 text-[13px] text-ink-2">
            Your dividends pay {sgd(current)} {per}. Nice work. Raise the goal to keep going.
          </p>
        </>
      ) : (
        <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
          <span className="tnum text-[40px] font-semibold leading-none tracking-[-0.035em] text-ink">{sgd(current)}</span>
          <span className="text-[15px] text-ink-2">{per} so far</span>
        </p>
      )}

      <div className="mt-5">
        <div className="mb-1.5 flex justify-end text-[13px] font-medium text-ink">{pct(g.progress, 0)} there</div>
        <ProgressBar
          value={g.progress}
          label="Progress toward your dividend goal"
          valueText={`${sgd(current)} of ${sgd(target)} ${per}, ${pct(g.progress, 0)}`}
          markers={[0.25, 0.5, 0.75, 1].map((at) => ({ at, text: at === 1 ? "" : sgd(target * at) }))}
        />
      </div>

      {!g.reached && (
        <div className="mt-4 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-2">
          {g.capitalNeeded !== null && avgYield !== null ? (
            <>
              To close the gap: <span className="text-ink">≈ {sgd(g.capitalNeeded)}</span> more invested at your{" "}
              {pct(avgYield)} average yield
              {g.monthlyToInvest !== null && goal.targetYear && (
                <>
                  , or about <span className="text-ink">{sgd(g.monthlyToInvest)} a month</span> for{" "}
                  {goal.targetYear - +data.asOf.slice(0, 4)} years
                </>
              )}
              .
            </>
          ) : (
            "Once you own something that pays dividends, you'll see what it takes to reach this."
          )}
        </div>
      )}
    </section>
  );
}

/* ---------------------------- income per year ---------------------------- */

/** Numbers, not a chart: this year's expected total, then each past year. */
export function YearsCard({ data }: { data: DividendIncome }) {
  const years = data.years;
  const thisYear = years.at(-1);
  const first = years[0];
  if (!thisYear) return null;
  const expected = thisYear.expected ?? thisYear.received;
  const stillComing = Math.max(expected - thisYear.received, 0);
  const past = years.slice(0, -1).reverse();

  // "Up 4× since 2023": this year's expected total against the first year logged.
  let headline: string | null = null;
  if (years.length >= 2 && first.received > 0) {
    const ratio = expected / first.received;
    headline =
      ratio >= 1.95
        ? `Up ${ratio.toFixed(ratio >= 10 ? 0 : 1).replace(/\.0$/, "")}× since ${first.year}`
        : ratio >= 1
          ? `Up ${Math.round((ratio - 1) * 100)}% since ${first.year}`
          : `Down ${Math.round((1 - ratio) * 100)}% since ${first.year}`;
  }

  return (
    <section className="panel flex flex-col rounded-2xl p-6" aria-labelledby="years-title">
      <h2 id="years-title" className="text-[15px] font-semibold text-ink">
        Dividend income per year
      </h2>

      <p className="mt-4 text-[13px] text-ink-2">Expected in {thisYear.year}</p>
      <p className="tnum mt-1 text-[40px] font-semibold leading-none tracking-[-0.035em] text-ink">≈ {sgd(expected)}</p>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-chart-bar" aria-hidden="true" />
          <dt className="text-ink-2">Came in</dt>
          <dd className="tnum text-ink">{sgd(thisYear.received)}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-accent" aria-hidden="true" />
          <dt className="text-ink-2">Still coming</dt>
          <dd className="tnum text-ink">≈ {sgd(stillComing)}</dd>
        </div>
      </dl>
      {headline && <p className="mt-3 text-[13px] font-medium text-accent">{headline}</p>}

      <div className="mt-auto pt-5">
        {past.length > 0 ? (
          <dl className="border-t border-line pt-3">
            {past.map((y) => (
              <div key={y.year} className="flex items-baseline justify-between py-1.5 text-[13px]">
                <dt className="text-ink-2">{y.year}</dt>
                <dd className="tnum text-ink">{sgd(y.received)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="border-t border-line pt-3 text-[13px] text-ink-2">
            Earlier years appear here once you&rsquo;ve logged dividends from them.
          </p>
        )}
      </div>
    </section>
  );
}

export type { DividendGoal };
