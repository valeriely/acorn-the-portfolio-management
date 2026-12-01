"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/components/data-context";
import { FilterPills } from "@/components/ui/filter-pills";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/primitives";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Switch } from "@/components/ui/switch";
import { goalProgress, monthsUntil, type DividendGoal } from "@/lib/dividend-income";
import { money } from "@/lib/format";
import { sgd } from "./goal-cards";
import type { DividendIncome } from "./use-dividend-income";

type Period = "month" | "year";

/** Real bills, as monthly amounts. */
const PRESETS = [
  { label: "Phone & internet", monthly: 150 },
  { label: "Groceries", monthly: 600 },
  { label: "Half my rent", monthly: 1_000 },
  { label: "All my bills", monthly: 3_000 },
];

const DEADLINES = [
  { key: "5", label: "In 5 years" },
  { key: "10", label: "In 10 years" },
  { key: "15", label: "In 15 years" },
  { key: "none", label: "No deadline" },
] as const;

const MAX = 1_000_000;

export function GoalDialog({ open, onClose, data }: { open: boolean; onClose: () => void; data: DividendIncome }) {
  const thisYear = +data.asOf.slice(0, 4);
  const existing = data.goal;
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState<Period>("month");
  const [deadline, setDeadline] = useState<string>("none");
  const [afterTax, setAfterTax] = useState(true);
  const [includeCoupons, setIncludeCoupons] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { run, pending } = useAction();

  useEffect(() => {
    if (!open) return;
    setAmount(existing ? String(existing.amount) : "");
    setPeriod(existing?.period ?? "month");
    // A saved target year shows as the nearest preset (or none).
    const years = existing?.targetYear ? existing.targetYear - thisYear : null;
    setDeadline(years && ["5", "10", "15"].includes(String(years)) ? String(years) : existing?.targetYear ? `y${existing.targetYear}` : "none");
    setAfterTax(existing?.afterTax ?? true);
    setIncludeCoupons(existing?.includeCoupons ?? false);
    setTouched(false);
    setSubmitted(false);
  }, [open, existing, thisYear]);

  const value = Number(amount.replace(/,/g, ""));
  const error =
    amount.trim() === "" || !Number.isFinite(value) || value <= 0
      ? "Enter how much you'd like, more than 0"
      : value > MAX
        ? "Keep it to 1,000,000 or less"
        : null;
  const showError = (touched || submitted) && error;

  const targetYear =
    deadline === "none" ? null : deadline.startsWith("y") ? Number(deadline.slice(1)) : thisYear + Number(deadline);

  // Switching period converts what's typed, so the goal stays the same size.
  const switchPeriod = (next: Period) => {
    if (next === period) return;
    if (!error) {
      const converted = next === "year" ? value * 12 : value / 12;
      setAmount(String(Math.round(converted * 100) / 100));
    }
    setPeriod(next);
  };

  const scale = period === "year" ? 12 : 1;
  const presetKey = PRESETS.find((p) => p.monthly * scale === value)?.label ?? "";

  // Live preview, from the same figures as the page.
  const goal: DividendGoal = { amount: error ? 0 : value, period, targetYear, afterTax, includeCoupons };
  const { annual, avgYield } = data.incomeFor(afterTax, includeCoupons);
  const g = goalProgress(goal, annual, avgYield, data.asOf);
  const months = targetYear ? monthsUntil(targetYear, data.asOf) : 0;

  const save = async () => {
    setSubmitted(true);
    if (error) {
      document.getElementById("goal-amount")?.focus();
      return;
    }
    const ok = await run((send) => send("/api/dividend-goal", "PUT", goal), { success: "Goal saved" });
    if (ok) onClose();
  };

  const remove = async () => {
    const ok = await run((send) => send("/api/dividend-goal", "DELETE"), { success: "Goal removed" });
    if (ok) {
      setConfirmRemove(false);
      onClose();
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Your dividend goal"
        description="How much dividend income are you working toward?"
        width={600}
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            {existing && (
              <button type="button" className="btn btn-ghost mr-auto text-neg max-sm:h-11" onClick={() => setConfirmRemove(true)} disabled={pending}>
                Remove goal
              </button>
            )}
            <div className="ml-auto flex gap-2">
              <button type="button" className="btn btn-ghost max-sm:h-11" onClick={onClose} disabled={pending}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary max-sm:h-11" onClick={() => void save()} disabled={pending}>
                {pending ? "Saving…" : "Save goal"}
              </button>
            </div>
          </div>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
          className="flex flex-col gap-6"
        >
          <div>
            <label htmlFor="goal-amount" className="field-label">
              I want to earn
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <div className="relative w-[200px]">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-2">S$</span>
                <input
                  id="goal-amount"
                  className="input num-input pl-9 max-sm:h-11"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={MAX}
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onBlur={() => setTouched(true)}
                  aria-invalid={Boolean(showError)}
                  aria-describedby="goal-amount-error"
                />
              </div>
              <Segmented
                label="Per month or per year"
                value={period}
                onChange={switchPeriod}
                options={[
                  { key: "month", label: "a month" },
                  { key: "year", label: "a year" },
                ]}
              />
            </div>
            <div id="goal-amount-error" aria-live="polite">
              {showError && <p className="mt-1.5 text-[12px] text-neg">{error}</p>}
            </div>
            <div className="mt-3">
              <FilterPills
                label="Pick a bill"
                value={presetKey}
                onChange={(key) => {
                  const preset = PRESETS.find((p) => p.label === key);
                  if (preset) setAmount(String(preset.monthly * scale));
                }}
                options={PRESETS.map((p) => ({ key: p.label, label: `${p.label} ${sgd(p.monthly * scale)}` }))}
              />
            </div>
            <p className="mt-2 text-[12px] text-ink-2">
              Tip: pick a real bill. &lsquo;Covers my groceries&rsquo; is easier to stick with than a random number.
            </p>
          </div>

          <div>
            <p className="field-label" id="goal-deadline">
              By when? (optional)
            </p>
            <div className="mt-1.5">
              <FilterPills
                label="By when"
                value={deadline}
                onChange={setDeadline}
                options={[
                  ...DEADLINES.map((d) => ({ key: d.key as string, label: d.label })),
                  ...(deadline.startsWith("y") ? [{ key: deadline, label: `By ${deadline.slice(1)}` }] : []),
                ]}
              />
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div>
              <Switch checked={afterTax} onChange={setAfterTax} describedBy="goal-tax-hint">
                Count what I keep after tax
              </Switch>
              <p id="goal-tax-hint" className="ml-[48px] mt-0.5 text-[12px] text-ink-2">
                US dividends lose 30% before they reach you
              </p>
            </div>
            {data.hasBonds && (
              <div>
                <Switch checked={includeCoupons} onChange={setIncludeCoupons} describedBy="goal-coupon-hint">
                  Include bond coupons
                </Switch>
                <p id="goal-coupon-hint" className="ml-[48px] mt-0.5 text-[12px] text-ink-2">
                  Adds the {sgd(data.couponsAnnual)} a year your bonds pay
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-line bg-white/[0.02] p-4" aria-live="polite">
            {error ? (
              <p className="text-[13px] text-ink-2">Enter an amount to see how close you are.</p>
            ) : (
              <>
                <p className="text-[13px] text-ink">
                  You&rsquo;re at <span className="tnum font-medium">{sgd(g.currentMonthly)}</span> of{" "}
                  <span className="tnum font-medium">{sgd(g.goalMonthly)}</span> a month · {Math.round(g.progress * 100)}%
                </p>
                <div className="mt-2.5">
                  <ProgressBar
                    value={g.progress}
                    label="Progress toward this goal"
                    valueText={`${sgd(g.currentMonthly)} of ${sgd(g.goalMonthly)} a month`}
                  />
                </div>
                <p className="mt-3 text-[13px] text-ink">
                  {g.reached
                    ? "You've already reached this goal. Nice work."
                    : g.capitalNeeded === null
                      ? "Once you own something that pays dividends, you'll see what it takes to get there."
                      : targetYear && g.monthlyToInvest !== null && months > 0
                        ? `To get there by ${targetYear}: invest about ${sgd(g.monthlyToInvest)} a month (${sgd(g.capitalNeeded)} more in total).`
                        : `You need about ${sgd(g.capitalNeeded)} more invested to get there.`}
                </p>
                {avgYield !== null && !g.reached && (
                  <p className="mt-1.5 text-[12px] text-ink-2">
                    Assumes your {(avgYield * 100).toFixed(1)}% average yield stays the same. Doesn&rsquo;t count price
                    growth or reinvested dividends.
                  </p>
                )}
              </>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => void remove()}
        pending={pending}
        title="Remove your dividend goal?"
        body={`Your goal of ${existing ? `S$${money(existing.amount, "SGD", { decimals: 0 })} ${existing.period === "year" ? "a year" : "a month"}` : ""} will be removed. You can set a new one any time.`}
        confirmLabel="Remove goal"
      />
    </>
  );
}
