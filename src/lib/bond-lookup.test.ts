import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createBondLookup } from "./bond-lookup/index.ts";
import { isinProblem, isValidIsin, normalizeIsin } from "./bond-lookup/isin.ts";
import { masProvider, providerFor, treasuryProvider } from "./bond-lookup/providers.ts";

const SG = "SG7U32949426";
const US = "US91282CLW90";

/** A fetch that answers with `body` and records what it was asked. */
function fakeFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  const fn = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fn, calls };
}

const masReply = (records: unknown[]) => ({ success: true, result: { total: records.length, records } });

describe("ISIN", () => {
  test("format and check digit", () => {
    assert.equal(isValidIsin(SG), true);
    assert.equal(isValidIsin(US), true);
    assert.equal(isValidIsin("US0378331005"), true); // Apple
    assert.equal(isValidIsin("US0378331006"), false); // wrong check digit
    assert.equal(isValidIsin("US037833100"), false); // too short
    assert.equal(isValidIsin("1S0378331005"), false); // country must be letters
  });

  test("tidied as typed", () => {
    assert.equal(normalizeIsin(" sg7u 3294 9426 "), SG);
    assert.equal(isinProblem(""), null);
    assert.match(isinProblem("SG7U3294942")!, /12 characters/);
    assert.match(isinProblem("SG7U32949427")!, /doesn't check out/);
  });

  test("provider by country prefix", () => {
    assert.equal(providerFor(SG).name, "MAS");
    assert.equal(providerFor(US).name, "TreasuryDirect");
    assert.equal(providerFor("XS0000000009").name, "Other");
  });
});

describe("MAS provider", () => {
  test("a match maps to bond terms", async () => {
    const { fn, calls } = fakeFetch(
      masReply([
        {
          isin_code: SG,
          bill_bond_ind: "bond",
          maturity_date: "2030-09-01",
          rate: 2.875,
          coupon_date_1: "09-01",
          coupon_date_2: "03-01",
          product_type: "N",
        },
      ]),
    );
    const terms = await masProvider.lookup(SG, fn, new AbortController().signal);
    assert.match(calls[0], /listbondsandbills\?filters=isin_code%3ASG7U32949426/);
    assert.deepEqual(terms, {
      issuer: "Singapore Government",
      currency: "SGD",
      couponRate: 0.02875,
      couponFrequency: 2,
      maturityDate: "2030-09-01",
      denomination: 1000,
      callable: false,
      nextCallDate: null,
      source: "MAS",
    });
  });

  test("no match is null", async () => {
    const { fn } = fakeFetch(masReply([]));
    assert.equal(await masProvider.lookup(SG, fn, new AbortController().signal), null);
  });

  test("an error reply throws", async () => {
    const { fn } = fakeFetch({ message: "down" }, 503);
    await assert.rejects(masProvider.lookup(SG, fn, new AbortController().signal));
  });
});

describe("TreasuryDirect provider", () => {
  test("a match maps to bond terms", async () => {
    const { fn, calls } = fakeFetch([
      {
        cusip: "91282CLW9",
        type: "Note",
        securityType: "Note",
        reopening: "No",
        maturityDate: "2034-11-15T00:00:00",
        interestRate: "4.250",
        frequencyOfInterestPayments: "Semi-Annual",
        floatingRate: "No",
        callable: "No",
        callDate: null,
      },
    ]);
    const terms = await treasuryProvider.lookup(US, fn, new AbortController().signal);
    assert.match(calls[0], /cusip=91282CLW9&format=json/);
    assert.equal(terms?.issuer, "US Treasury");
    assert.equal(terms?.currency, "USD");
    assert.equal(terms?.couponRate, 0.0425);
    assert.equal(terms?.couponFrequency, 2);
    assert.equal(terms?.maturityDate, "2034-11-15");
    assert.equal(terms?.denomination, 1000);
  });

  test("floating-rate notes and unknown CUSIPs are not found", async () => {
    const frn = fakeFetch([{ cusip: "91282CLW9", type: "FRN", floatingRate: "Yes", maturityDate: "2027-01-31T00:00:00", interestRate: "" }]);
    assert.equal(await treasuryProvider.lookup(US, frn.fn, new AbortController().signal), null);
    const none = fakeFetch([]);
    assert.equal(await treasuryProvider.lookup(US, none.fn, new AbortController().signal), null);
    // Not a Treasury CUSIP: no request at all.
    const apple = fakeFetch([]);
    assert.equal(await treasuryProvider.lookup("US0378331005", apple.fn, new AbortController().signal), null);
    assert.equal(apple.calls.length, 0);
  });
});

describe("lookup service", () => {
  const found = masReply([
    { isin_code: SG, bill_bond_ind: "bond", maturity_date: "2030-09-01", rate: 2.875, coupon_date_1: "09-01", coupon_date_2: "03-01" },
  ]);

  test("match, cached by ISIN", async () => {
    const { fn, calls } = fakeFetch(found);
    const lookup = createBondLookup({ fetchFn: fn });
    const first = await lookup(" sg7u32949426 ");
    assert.equal(first.status, "found");
    const second = await lookup(SG);
    assert.deepEqual(second, first);
    assert.equal(calls.length, 1);
  });

  test("no match", async () => {
    const { fn } = fakeFetch(masReply([]));
    assert.deepEqual(await createBondLookup({ fetchFn: fn })(SG), { status: "not_found" });
  });

  test("errors are reported and not cached", async () => {
    let fail = true;
    const fn = (async () =>
      fail
        ? new Response("oops", { status: 500 })
        : new Response(JSON.stringify(found), { status: 200 })) as typeof fetch;
    const lookup = createBondLookup({ fetchFn: fn });
    assert.deepEqual(await lookup(SG), { status: "error" });
    fail = false;
    assert.equal((await lookup(SG)).status, "found");
  });

  test("times out", async () => {
    // Never answers until aborted.
    const fn = ((_url: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))) as typeof fetch;
    const started = Date.now();
    const result = await createBondLookup({ fetchFn: fn, timeoutMs: 50 })(SG);
    assert.deepEqual(result, { status: "error" });
    assert.ok(Date.now() - started < 2_000);
  });

  test("an invalid ISIN never reaches a provider", async () => {
    const { fn, calls } = fakeFetch(found);
    assert.deepEqual(await createBondLookup({ fetchFn: fn })("SG7U32949427"), { status: "invalid" });
    assert.equal(calls.length, 0);
  });

  test("other countries find nothing yet", async () => {
    const { fn, calls } = fakeFetch(found);
    assert.deepEqual(await createBondLookup({ fetchFn: fn })("AU0000XVGZA3"), { status: "not_found" });
    assert.equal(calls.length, 0);
  });
});
