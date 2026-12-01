import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  annualCouponPerBond,
  annualIncome,
  couponPattern,
  DEFAULT_DENOMINATION,
  defaultNickname,
  faceTotal,
  gainAtMaturity,
  isMatured,
  ladder,
  ladderPlan,
  marketValue,
  next12Months,
  nextMaturity,
  paymentSchedule,
  portfolioTotals,
  ytm,
  ytmFrom,
  type Bond,
} from "./bonds.ts";

const AS_OF = "2026-12-01";

const bond = (
  code: string,
  issuer: string,
  quantity: number,
  couponRate: number,
  pricePaid: number,
  maturityDate: string,
): Bond => ({
  id: code,
  code,
  issuer,
  currency: "SGD",
  quantity,
  couponRate,
  pricePaid,
  maturityDate,
  couponFrequency: 2,
  denomination: DEFAULT_DENOMINATION,
  purchaseDate: "2025-01-15",
  isin: null,
  callable: null,
  nextCallDate: null,
  lookupSource: null,
});

const SAMPLE: Bond[] = [
  bond("HDB-27", "HDB", 10, 0.028, 997.5, "2027-06-12"),
  bond("STE-28", "ST Engineering", 10, 0.035, 1003, "2028-05-10"),
  bond("SGS-29", "Singapore Govt", 15, 0.03, 994, "2029-09-01"),
  bond("UST-30", "US Treasury", 20, 0.0425, 1012, "2030-11-15"),
  bond("CAPL-31", "CapitaLand", 12, 0.039, 981, "2031-03-20"),
  bond("TMSK-33", "Temasek", 8, 0.041, 1026, "2033-08-01"),
];
const byCode = (code: string) => SAMPLE.find((b) => b.code === code)!;

const close = (actual: number | null, expected: number, tolerance: number) => {
  assert.ok(actual !== null, "expected a number, got null");
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
};

describe("one bond", () => {
  test("face, coupon and income", () => {
    const capl = byCode("CAPL-31");
    assert.equal(DEFAULT_DENOMINATION, 1000);
    assert.equal(faceTotal(capl), 12_000);
    close(annualCouponPerBond(capl), 39, 1e-9);
    close(annualIncome(capl), 468, 1e-9);
  });

  test("YTM approximation", () => {
    close(ytm(byCode("CAPL-31"), AS_OF), 0.0438, 0.00005);
    close(ytm(byCode("UST-30"), AS_OF), 0.0392, 0.00005);
  });

  test("gain at maturity can be negative", () => {
    close(gainAtMaturity(byCode("CAPL-31")), 228, 1e-9);
    close(gainAtMaturity(byCode("UST-30")), -240, 1e-9);
  });

  test("market value is the price paid until a price feed exists", () => {
    close(marketValue(byCode("CAPL-31")), 11_772, 1e-9);
  });

  test("last payment is the maturity date with the face value", () => {
    const payments = paymentSchedule(byCode("HDB-27"), AS_OF);
    assert.deepEqual(
      payments.map((p) => [p.date, p.coupon, p.principal]),
      [
        ["2026-12-12", 140, 0],
        ["2027-06-12", 140, 10_000],
      ],
    );
  });

  test("annual coupons step back a year at a time", () => {
    const annual: Bond = { ...byCode("CAPL-31"), couponFrequency: 1 };
    assert.deepEqual(
      paymentSchedule(annual, AS_OF).map((p) => p.date),
      ["2027-03-20", "2028-03-20", "2029-03-20", "2030-03-20", "2031-03-20"],
    );
  });

  test("month-end maturities clamp to the shorter month", () => {
    const b: Bond = { ...byCode("HDB-27"), maturityDate: "2027-08-31" };
    assert.deepEqual(
      paymentSchedule(b, AS_OF).map((p) => p.date),
      ["2027-02-28", "2027-08-31"],
    );
  });
});

describe("matured bonds and edge cases", () => {
  const matured: Bond = bond("OLD-26", "Old Co", 5, 0.05, 990, "2026-11-30");
  const dueToday: Bond = bond("NOW-26", "Today Co", 5, 0.05, 990, AS_OF);

  test("n ≤ 0 counts as matured, with no YTM", () => {
    assert.equal(isMatured(matured, AS_OF), true);
    assert.equal(isMatured(dueToday, AS_OF), true);
    assert.equal(ytm(matured, AS_OF), null);
    assert.deepEqual(paymentSchedule(matured, AS_OF), []);
  });

  test("matured bonds stay out of totals, YTM and the ladder", () => {
    const withMatured = [...SAMPLE, matured];
    const totals = portfolioTotals(withMatured, AS_OF);
    close(totals.face, 75_000, 1e-9);
    close(totals.weightedYtm, portfolioTotals(SAMPLE, AS_OF).weightedYtm!, 1e-12);
    assert.deepEqual(ladder(withMatured, AS_OF), ladder(SAMPLE, AS_OF));
  });

  test("no division by zero", () => {
    assert.equal(ytmFrom(30, 1000, 0, 1000), null);
    assert.equal(ytmFrom(30, -1000, 2, 1000), null);
    assert.equal(ytmFrom(30, 990, 2, 0), null);
    const empty = portfolioTotals([], AS_OF);
    assert.equal(empty.averageCoupon, null);
    assert.equal(empty.weightedYtm, null);
    assert.equal(empty.next, null);
    assert.deepEqual(ladder([], AS_OF), []);
  });
});

describe("portfolio (sample, valued 2026-12-01)", () => {
  const totals = portfolioTotals(SAMPLE, AS_OF);

  test("totals", () => {
    close(totals.face, 75_000, 1e-9);
    close(totals.annualIncome, 2_726, 1e-9);
    close(totals.averageCoupon, 0.0363, 0.00005);
    close(totals.weightedYtm, 0.0366, 0.00005);
    assert.equal(totals.units, 75);
    close(totals.cost, 75_135, 1e-9);
  });

  test("next maturity", () => {
    const next = nextMaturity(SAMPLE, AS_OF)!;
    assert.equal(next.date, "2027-06-12");
    assert.equal(next.days, 193);
    assert.deepEqual(next.bonds.map((b) => b.code), ["HDB-27"]);
    close(next.principal, 10_000, 1e-9);
    close(next.finalCoupon, 140, 1e-9);
  });

  test("coupons by calendar year, with every year present", () => {
    const years = ladder(SAMPLE, AS_OF);
    assert.deepEqual(
      years.map((y) => y.year),
      [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033],
    );
    const coupons = Object.fromEntries(years.map((y) => [y.year, Math.round(y.coupons)]));
    assert.deepEqual(coupons, {
      2026: 140,
      2027: 2586,
      2028: 2271,
      2029: 2096,
      2030: 1646,
      2031: 562,
      2032: 328,
      2033: 328,
    });
  });

  test("principal by year, gaps as zero", () => {
    const years = ladder(SAMPLE, AS_OF);
    const principal = Object.fromEntries(years.map((y) => [y.year, y.principal]));
    assert.deepEqual(principal, {
      2026: 0,
      2027: 10_000,
      2028: 10_000,
      2029: 15_000,
      2030: 20_000,
      2031: 12_000,
      2032: 0,
      2033: 8_000,
    });
    assert.deepEqual(
      years.find((y) => y.year === 2030)!.bonds.map((b) => [b.bond.code, b.quantity]),
      [["UST-30", 20]],
    );
  });

  test("next 12 months, Dec to Nov", () => {
    const months = next12Months(SAMPLE, AS_OF);
    assert.equal(months[0].month, "2026-12-01");
    assert.equal(months[11].month, "2027-11-01");
    assert.deepEqual(
      months.map((m) => Math.round(m.total)),
      [140, 0, 164, 459, 0, 600, 140, 0, 164, 459, 0, 600],
    );
    close(
      months.reduce((s, m) => s + m.total, 0),
      2_726,
      1e-9,
    );
    assert.deepEqual(
      months[3].payments.map((p) => p.code),
      ["SGS-29", "CAPL-31"],
    );
  });

  test("fx converts each bond into the base currency", () => {
    const mixed = SAMPLE.map((b) => (b.code === "UST-30" ? { ...b, currency: "USD" } : b));
    const converted = portfolioTotals(mixed, AS_OF, { SGD: 1, USD: 1.3 });
    close(converted.face, 75_000 + 20_000 * 0.3, 1e-9);
    close(converted.annualIncome, 2_726 + 850 * 0.3, 1e-9);
  });
});

describe("planning (sample, valued 2026-12-01)", () => {
  test("average time to maturity, weighted by face value", () => {
    close(ladderPlan(SAMPLE, AS_OF).averageYears, 3.27, 0.005);
  });

  test("largest year and its share", () => {
    const { largest } = ladderPlan(SAMPLE, AS_OF);
    assert.equal(largest?.year, 2030);
    close(largest?.principal ?? null, 20_000, 1e-9);
    close(largest?.share ?? null, 20_000 / 75_000, 1e-12);
  });

  test("gap years leave out the current year", () => {
    assert.deepEqual(ladderPlan(SAMPLE, AS_OF).gapYears, [2032]);
  });

  test("empty and peak coupon months", () => {
    const pattern = couponPattern(next12Months(SAMPLE, AS_OF));
    assert.deepEqual(pattern.emptyMonths, ["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"]);
    assert.deepEqual(pattern.peakMonths, ["2027-05-01", "2027-11-01"]);
    close(pattern.peak, 600, 1e-9);
  });

  test("nothing held", () => {
    assert.deepEqual(ladderPlan([], AS_OF), { averageYears: null, largest: null, gapYears: [] });
    assert.deepEqual(couponPattern(next12Months([], AS_OF)).peakMonths, []);
  });
});

describe("denomination", () => {
  test("every figure uses the bond's own face value", () => {
    // The same bond quoted per 100 instead of per 1,000.
    const per100: Bond = { ...byCode("CAPL-31"), denomination: 100, pricePaid: 98.1 };
    close(faceTotal(per100), 1_200, 1e-9);
    close(annualCouponPerBond(per100), 3.9, 1e-12);
    close(annualIncome(per100), 46.8, 1e-9);
    close(gainAtMaturity(per100), 22.8, 1e-9);
    // Yield doesn't depend on the unit it is quoted in.
    close(ytm(per100, AS_OF), ytm(byCode("CAPL-31"), AS_OF)!, 1e-12);
    assert.equal(paymentSchedule(per100, AS_OF).at(-1)?.principal, 1_200);
  });

  test("default nickname from issuer and maturity year", () => {
    assert.equal(defaultNickname("CapitaLand", "2031-03-20", []), "CAPI-31");
    assert.equal(defaultNickname("CapitaLand", "2031-03-20", ["capi-31"]), "CAPI-31-2");
    assert.equal(defaultNickname("CapitaLand", "2031-03-20", ["CAPI-31", "CAPI-31-2"]), "CAPI-31-3");
    assert.equal(defaultNickname("3M", "2030-01-01", []), "M-30");
    assert.equal(defaultNickname("123", "2030-01-01", []), "BOND-30");
  });
});
