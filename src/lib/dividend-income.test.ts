import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addYear,
  averageYield,
  breakdownShape,
  dividendYield,
  expectedAnnual,
  expectedNext,
  expectedPayouts,
  goalProgress,
  incomeByYear,
  missingPayouts,
  pendingPayouts,
  upcomingPayouts,
  payoutBreakdown,
  payoutMonths,
  totalExpected,
  trend,
  ttmPerShare,
  type DividendHolding,
  type LoggedDividend,
} from "./dividend-income.ts";
import { withholdingRate } from "./withholding.ts";

const AS_OF = "2026-12-01";
const HISTORY_FROM = "2024-11-01";

const sg = (id: string, shares: number, price: number, payouts: Array<[string, number]>): DividendHolding => ({
  id,
  ticker: id,
  name: id,
  exchange: "SES",
  currency: "SGD",
  shares,
  price,
  fx: 1,
  payouts: payouts.map(([date, amount]) => ({ date, amount })),
});

const SAMPLE: DividendHolding[] = [
  sg("SG_A", 300, 36.05, [["2025-04-24", 0.85], ["2025-08-08", 0.85], ["2026-04-28", 0.71], ["2026-08-07", 0.88]]),
  sg("SG_B", 1_000, 6.72, [["2025-07-30", 0.38], ["2026-08-04", 0.29], ["2026-11-25", 0.15]]),
  sg("SG_C", 10_000, 0.5, [["2026-02-10", 0.0197], ["2026-07-30", 0.0199]]),
  sg("SG_D", 1_000, 8.43, [["2026-05-06", 0.21], ["2026-08-05", 0.15]]),
  sg("SG_E", 100, 66.86, [["2025-11-12", 0.6], ["2026-02-12", 0.81], ["2026-05-13", 0.81], ["2026-08-12", 0.81], ["2026-11-13", 0.81]]),
  sg("SG_F", 8, 0.335, [["2026-02-05", 0.0125], ["2026-07-28", 0.0126]]),
];
const byId = (id: string) => SAMPLE.find((h) => h.id === id)!;

const LOGGED: LoggedDividend[] = [
  ["2026-08-17", "SG_A", 100 * 0.88],
  ["2026-08-11", "SG_D", 1_000 * 0.15],
  ["2026-08-11", "SG_B", 1_000 * 0.29],
  ["2026-08-04", "SG_C", 10_000 * 0.0199],
  ["2026-07-29", "SG_F", 8 * 0.0126],
].map(([date, instrumentId, net]) => ({ date: date as string, instrumentId: instrumentId as string, netSGD: net as number, grossSGD: net as number, taxSGD: 0 }));

/** Everything bought on 1 Jun 2026, except SG_E on 1 Sep. */
const heldOn = (id: string, date: string) => {
  const bought = id === "SG_E" ? "2026-09-01" : "2026-06-01";
  return date >= bought ? byId(id).shares : 0;
};

const close = (actual: number | null | undefined, expected: number, tolerance = 1e-9) => {
  assert.ok(actual !== null && actual !== undefined, "expected a number");
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
};

describe("per holding", () => {
  test("dividend per share over the last 12 months", () => {
    close(ttmPerShare(byId("SG_A"), AS_OF), 1.59);
    close(ttmPerShare(byId("SG_B"), AS_OF), 0.44);
    close(ttmPerShare(byId("SG_C"), AS_OF), 0.0396);
    close(ttmPerShare(byId("SG_D"), AS_OF), 0.36);
    close(ttmPerShare(byId("SG_E"), AS_OF), 3.24);
    close(ttmPerShare(byId("SG_F"), AS_OF), 0.0251);
  });

  test("income a year", () => {
    close(expectedAnnual(byId("SG_A"), AS_OF, true), 477);
    close(expectedAnnual(byId("SG_B"), AS_OF, true), 440);
    close(expectedAnnual(byId("SG_C"), AS_OF, true), 396);
    close(expectedAnnual(byId("SG_D"), AS_OF, true), 360);
    close(expectedAnnual(byId("SG_E"), AS_OF, true), 324);
    close(expectedAnnual(byId("SG_F"), AS_OF, true), 0.2008);
  });

  test("breakdown: list, or count × amount when all equal", () => {
    assert.deepEqual(breakdownShape(payoutBreakdown(byId("SG_A"), AS_OF)), { equal: false, count: 2, amounts: [0.71, 0.88] });
    assert.deepEqual(breakdownShape(payoutBreakdown(byId("SG_E"), AS_OF)), { equal: true, count: 4, amounts: [0.81, 0.81, 0.81, 0.81] });
  });

  test("yield", () => {
    close(dividendYield(byId("SG_E"), AS_OF), 3.24 / 66.86);
    assert.equal(dividendYield({ ...byId("SG_E"), price: 0 }, AS_OF), null);
  });

  test("vs last year, with a 1% tolerance", () => {
    assert.equal(trend(byId("SG_A"), AS_OF, HISTORY_FROM), "cut"); // 1.59 vs 1.70
    assert.equal(trend(byId("SG_E"), AS_OF, HISTORY_FROM), "raised"); // 3.24 vs 0.60
    const steady = sg("X", 1, 1, [["2025-06-01", 1.0], ["2026-06-01", 1.005]]);
    assert.equal(trend(steady, AS_OF, HISTORY_FROM), "same");
    // History too short to compare.
    assert.equal(trend(byId("SG_A"), AS_OF, "2025-12-15"), null);
    // Nothing paid the year before.
    assert.equal(trend(byId("SG_C"), AS_OF, HISTORY_FROM), null);
  });

  test("next payout: last year's, a year on, paid about three weeks after going ex", () => {
    const next = expectedNext(byId("SG_A"), AS_OF, true)!;
    assert.equal(next.exDate, "2027-04-28");
    assert.equal(next.date, "2027-05-19");
    assert.equal(next.kind, "estimate");
    close(next.amountSGD, 0.71 * 300);
    assert.equal(addYear("2028-02-29"), "2029-02-28");
  });

  test("a payout that came early this year isn't counted again", () => {
    // Twice a year; this year's December payout went ex early, on 25 Nov.
    const drift = sg("SG_G", 1_000, 6.72, [["2025-06-10", 0.3], ["2025-12-05", 0.08], ["2026-06-12", 0.29], ["2026-11-25", 0.07]]);
    assert.deepEqual(expectedPayouts(drift, AS_OF, "2027-12-31", true).map((p) => p.exDate), ["2027-06-12", "2027-11-25"]);
    // Monthly payers keep every month.
    const monthly = sg("REIT", 100, 1, [
      ["2025-12-05", 0.01],
      ...Array.from({ length: 11 }, (_, i) => [`2026-${String(i + 1).padStart(2, "0")}-05`, 0.01] as [string, number]),
    ]);
    const ahead = expectedPayouts(monthly, AS_OF, "2027-03-31", true).map((p) => p.exDate);
    assert.deepEqual(ahead, ["2026-12-05", "2027-01-05", "2027-02-05", "2027-03-05"]);
  });

  test("an announced payout replaces the estimate", () => {
    const withDeclared = { ...byId("SG_A"), declared: [{ date: "2027-05-02", amount: 0.9 }] };
    const next = expectedNext(withDeclared, AS_OF, true)!;
    assert.equal(next.kind, "declared");
    assert.equal(next.exDate, "2027-05-02");
    assert.equal(next.date, "2027-05-23");
    close(next.amountSGD, 270);
    // Last year's late-April payout isn't also counted.
    assert.equal(expectedPayouts(withDeclared, AS_OF, "2027-12-31", true).filter((p) => p.exDate === "2027-04-28").length, 0);
  });
});

describe("withholding", () => {
  test("rates by listing country", () => {
    assert.equal(withholdingRate("SES"), 0);
    assert.equal(withholdingRate("NasdaqGS"), 0.3);
    assert.equal(withholdingRate("LSE"), 0);
  });

  test("after tax keeps 70% of a US dividend", () => {
    const goog: DividendHolding = {
      ...sg("GOOG", 13, 291.78, [["2026-03-10", 0.21], ["2026-06-09", 0.21], ["2026-09-08", 0.21]]),
      exchange: "NasdaqGS",
      currency: "USD",
      fx: 1.3,
    };
    const gross = 13 * 0.63 * 1.3;
    close(expectedAnnual(goog, AS_OF, false), gross);
    close(expectedAnnual(goog, AS_OF, true), gross * 0.7);
  });
});

describe("the portfolio", () => {
  test("total, monthly and average yield", () => {
    const total = totalExpected(SAMPLE, AS_OF, true);
    close(total, 1_997.2008, 1e-6);
    close(total / 12, 166.43, 0.01);
    const avg = averageYield(SAMPLE, AS_OF, true)!;
    close(avg, 1_997.2008 / 37_653.68, 1e-9);
    assert.equal((avg * 100).toFixed(1), "5.3");
  });

  test("goal: S$1,000 a month, by 2036", () => {
    const total = totalExpected(SAMPLE, AS_OF, true);
    const g = goalProgress(
      { amount: 1_000, period: "month", targetYear: 2036, afterTax: true, includeCoupons: false },
      total,
      averageYield(SAMPLE, AS_OF, true),
      AS_OF,
    );
    assert.equal((g.progress * 100).toFixed(1), "16.6");
    assert.ok(g.capitalNeeded! > 188_300 && g.capitalNeeded! < 189_000, `capital ${g.capitalNeeded}`);
    assert.ok(g.monthlyToInvest! >= 1_570 && g.monthlyToInvest! < 1_580, `monthly ${g.monthlyToInvest}`);
    assert.equal(g.reached, false);
  });

  test("goal reached, yearly goals, no deadline", () => {
    const g = goalProgress({ amount: 1_200, period: "year", targetYear: null, afterTax: true, includeCoupons: false }, 1_997.2, 0.05, AS_OF);
    assert.equal(g.goalMonthly, 100);
    assert.equal(g.progress, 1);
    assert.equal(g.reached, true);
    assert.equal(g.capitalNeeded, 0);
    assert.equal(g.monthlyToInvest, null);
  });

  test("no yield: no capital figure, no division by zero", () => {
    const g = goalProgress({ amount: 500, period: "month", targetYear: 2030, afterTax: true, includeCoupons: false }, 0, null, AS_OF);
    assert.equal(g.capitalNeeded, null);
    assert.equal(g.monthlyToInvest, null);
  });

  test("gone ex but not paid yet: on its way, not missing", () => {
    // SG_E went ex 13 Nov (pays ~4 Dec), SG_B went ex 25 Nov (pays ~16 Dec).
    assert.deepEqual(missingPayouts(SAMPLE, LOGGED, heldOn, AS_OF), []);
    const pending = pendingPayouts(SAMPLE, LOGGED, heldOn, AS_OF, true);
    assert.deepEqual(
      pending.map((p) => [p.ticker, p.exDate, p.date, Math.round(p.amountSGD), p.kind, p.wentEx]),
      [
        ["SG_E", "2026-11-13", "2026-12-04", 81, "declared", true],
        ["SG_B", "2026-11-25", "2026-12-16", 150, "declared", true],
      ],
    );
  });

  test("missing once the pay date and a week's grace have passed", () => {
    assert.deepEqual(
      missingPayouts(SAMPLE, LOGGED, heldOn, "2026-12-20").map((m) => [m.ticker, m.date, m.payDate, Math.round(m.amountSGD)]),
      [["SG_E", "2026-11-13", "2026-12-04", 81]],
    );
    assert.deepEqual(
      missingPayouts(SAMPLE, LOGGED, heldOn, "2026-12-31").map((m) => m.ticker),
      ["SG_E", "SG_B"],
    );
    // "Not mine" removes one.
    assert.equal(missingPayouts(SAMPLE, LOGGED, heldOn, "2026-12-31", ["SG_B|2026-11-25"]).length, 1);
  });

  test("logged total and the 12-month chart, by pay date", () => {
    close(LOGGED.reduce((s, l) => s + l.netSGD, 0), 727.1008, 1e-6);
    const missing = missingPayouts(SAMPLE, LOGGED, heldOn, AS_OF);
    const coming = upcomingPayouts(SAMPLE, LOGGED, heldOn, AS_OF, "2027-05-31", true);
    const months = payoutMonths(LOGGED, missing, coming, (id) => id, AS_OF);
    assert.equal(months.length, 12);
    assert.equal(months[0].month, "2026-06-01");
    assert.equal(months[6].month, "2026-12-01");
    assert.equal(months[6].isCurrent, true);
    assert.equal(months[11].month, "2027-05-01");
    close(months.find((m) => m.month === "2026-08-01")!.received, 727);
    // November went ex, but the cash comes in December: nothing missing.
    close(months.find((m) => m.month === "2026-11-01")!.missing, 0);
    const dec = months[6];
    assert.deepEqual([...dec.expectedFrom].sort(), ["SG_B", "SG_E"]);
    close(dec.expected, 81 + 150);
    // February's ex-dates (SG_C 10 Feb, SG_E 12 Feb) pay in early March.
    assert.deepEqual([...months.find((m) => m.month === "2027-03-01")!.expectedFrom].sort(), ["SG_C", "SG_E"]);
  });

  test("income by year", () => {
    const years = incomeByYear(LOGGED, 100, AS_OF);
    assert.deepEqual(years.map((y) => y.year), [2026]);
    close(years[0].expected, 827.1008, 1e-6);
    const more = incomeByYear([...LOGGED, { instrumentId: "SG_E", date: "2024-05-10", netSGD: 50, grossSGD: 50, taxSGD: 0 }], 0, AS_OF);
    assert.deepEqual(more.map((y) => [y.year, Math.round(y.received)]), [[2024, 50], [2025, 0], [2026, 727]]);
  });
});
