import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  barSegments,
  changePct,
  colourIndex,
  countryGroups,
  currencySplit,
  portfolioChange,
  standouts,
  weights,
  type HoldingFigures,
} from "./holdings-view.ts";
import { countryOf, normalizeExchange } from "./listing-country.ts";

const h = (ticker: string, exchange: string, currency: string, worth: number, paid: number): HoldingFigures => ({
  id: ticker,
  ticker,
  exchange,
  currency,
  worth,
  paid,
});

const SAMPLE: HoldingFigures[] = [
  // Made-up figures, not anyone's real portfolio.
  h("MSFT", "NasdaqGS", "USD", 80_000, 70_000),
  h("TSLA", "NasdaqGS", "USD", 50_000, 40_000),
  h("AAPL", "NasdaqGS", "USD", 15_000, 16_000),
  h("D05", "SES", "SGD", 10_000, 11_000),
  h("ES3", "SES", "SGD", 8_000, 10_000),
  h("Z74", "SES", "SGD", 6_000, 6_800),
  h("C38U", "SES", "SGD", 5_000, 5_600),
];

const close = (actual: number | null | undefined, expected: number, tolerance = 1e-9) => {
  assert.ok(actual !== null && actual !== undefined, "expected a number");
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
};

describe("totals", () => {
  test("worth, paid and change", () => {
    const t = portfolioChange(SAMPLE);
    close(t.worth, 174_000, 1e-6);
    close(t.paid, 159_400, 1e-6);
    close(t.change, 14_600, 1e-6);
    close(t.changePct, 14_600 / 159_400, 1e-12);
  });

  test("nothing paid has no change %", () => {
    assert.equal(changePct(100, 0), null);
    assert.equal(portfolioChange([]).changePct, null);
  });

  test("weights add up to one", () => {
    const w = weights(SAMPLE);
    close([...w.values()].reduce((s, x) => s + x, 0), 1);
    close(w.get("MSFT"), 80_000 / 174_000, 1e-12);
  });
});

describe("standouts", () => {
  test("best, worst and biggest", () => {
    const s = standouts(SAMPLE);
    assert.equal(s.best?.holding.ticker, "TSLA");
    assert.equal((s.best!.pct * 100).toFixed(1), "25.0");
    assert.equal(s.worst?.holding.ticker, "ES3");
    assert.equal((s.worst!.pct * 100).toFixed(1), "-20.0");
    assert.equal(s.biggest?.holding.ticker, "MSFT");
  });

  test("one holding: no best or worst", () => {
    const s = standouts([SAMPLE[0]]);
    assert.equal(s.best, null);
    assert.equal(s.worst, null);
    assert.equal(s.biggest?.holding.ticker, "MSFT");
    close(s.biggest?.share, 1);
  });

  test("all down: best is simply the smallest fall", () => {
    const down = SAMPLE.filter((x) => x.worth < x.paid);
    const s = standouts(down);
    assert.equal(s.best?.holding.ticker, "AAPL");
    assert.ok(s.best!.pct < 0);
  });
});

describe("currencies and countries", () => {
  test("currency split, largest first, plain names", () => {
    const split = currencySplit(SAMPLE);
    assert.deepEqual(
      split.map((c) => c.name),
      ["US dollars", "Singapore dollars"],
    );
    close(split[0].share, (80_000 + 50_000 + 15_000) / 174_000, 1e-12);
  });

  test("countries from the exchange, with counts", () => {
    const groups = countryGroups(SAMPLE);
    assert.deepEqual(
      groups.map((g) => [g.name, g.count, g.code]),
      [
        ["United States", 3, "us"],
        ["Singapore", 4, "sg"],
      ],
    );
  });

  test("exchange map", () => {
    assert.equal(countryOf("NYSEArca").name, "United States");
    assert.equal(countryOf("LSE").name, "United Kingdom");
    assert.equal(countryOf(" sgx ").code, "sg");
    assert.equal(countryOf("Bolsa de Madrid").name, "Other markets");
    // Exchange names are shown the way people know them.
    assert.equal(normalizeExchange("SES"), "SGX");
    assert.equal(normalizeExchange("Singapore"), "SGX");
    assert.equal(normalizeExchange("NasdaqGS"), "NasdaqGS");
    assert.equal(countryOf("SGX").code, "sg");
  });
});

describe("bar colours", () => {
  test("seven or fewer: one colour each by size, no Other", () => {
    const segs = barSegments(SAMPLE);
    assert.equal(segs.length, 7);
    assert.deepEqual(
      segs.map((s) => [s.label, s.colour]),
      [
        ["MSFT", 0],
        ["TSLA", 1],
        ["AAPL", 2],
        ["D05", 3],
        ["ES3", 4],
        ["Z74", 5],
        ["C38U", 6],
      ],
    );
  });

  test("more than seven: the rest fold into Other", () => {
    const more = [...SAMPLE, h("NFLX", "NasdaqGS", "USD", 79, 98), h("INTC", "NasdaqGS", "USD", 1_221, 1_326)];
    const segs = barSegments(more);
    assert.equal(segs.length, 8);
    assert.deepEqual(segs.at(-1), {
      id: "other",
      label: "Other 2",
      worth: 1_300,
      share: 1_300 / (174_000 + 1_300),
      colour: null,
    });
    const colours = colourIndex(more);
    assert.equal(colours.get("MSFT"), 0);
    assert.equal(colours.has("NFLX"), false);
  });
});
