/* ---------------------------------------------------------------------------
   Bond lookup providers: each turns an ISIN into the bond's terms, or null
   when it doesn't know the ISIN. A provider throws only when it couldn't ask
   (network, provider error, unexpected reply), so "not found" and "couldn't
   check" stay distinguishable.

   No imports and no globals: the `fetch` to use is passed in, so the tests can
   hand in canned responses.
--------------------------------------------------------------------------- */

export interface BondTerms {
  issuer: string;
  currency: string;
  /** Decimal: 0.02875 is 2.875%. */
  couponRate: number;
  couponFrequency: 1 | 2;
  /** YYYY-MM-DD. */
  maturityDate: string;
  /** Face value per bond, in `currency`. */
  denomination: number;
  callable?: boolean;
  /** YYYY-MM-DD. */
  nextCallDate?: string | null;
  /** Shown in the form: "Filled from <source>". */
  source: string;
}

export interface BondLookupProvider {
  name: string;
  lookup(isin: string, fetchFn: typeof fetch, signal: AbortSignal): Promise<BondTerms | null>;
}

/** Sent with every request. Generic on purpose: nothing about the user. */
const HEADERS = { Accept: "application/json", "User-Agent": "Acorn-portfolio/1.0" };

async function getJson(fetchFn: typeof fetch, url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetchFn(url, { headers: HEADERS, signal, cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);

/* ------------------------------ MAS (Singapore) ------------------------------ */

const MAS_BASE = "https://eservices.mas.gov.sg/statistics/api/v1/bondsandbills/m/";

interface MasRecord {
  isin_code?: string;
  bill_bond_ind?: string;
  maturity_date?: string;
  rate?: number | null;
  coupon_date_1?: string | null;
  coupon_date_2?: string | null;
  product_type?: string;
}

/**
 * Singapore Government Securities, T-bills and MAS bills, from MAS's free
 * bonds-and-bills API. One record per issue, so a reopened bond appears more
 * than once with the same terms; the first is used. Coupon dates are month-day
 * pairs: two of them mean semi-annual, one annual, none a bill (no coupon).
 * SGS trade in lots of S$1,000.
 * Not covered: Singapore Savings Bonds, which this endpoint doesn't list.
 */
export const masProvider: BondLookupProvider = {
  name: "MAS",
  async lookup(isin, fetchFn, signal) {
    const url = `${MAS_BASE}listbondsandbills?filters=${encodeURIComponent(`isin_code:${isin}`)}&rows=10`;
    const body = (await getJson(fetchFn, url, signal)) as { success?: boolean; result?: { records?: MasRecord[] } };
    if (!body || body.success === false || !Array.isArray(body.result?.records)) {
      throw new Error("Unexpected reply from MAS");
    }
    const record = body.result.records.find((r) => r.isin_code === isin);
    const maturityDate = day(record?.maturity_date);
    if (!record || !maturityDate) return null;
    const couponDates = [record.coupon_date_1, record.coupon_date_2].filter(Boolean).length;
    const isBill = record.bill_bond_ind === "bill" || couponDates === 0;
    return {
      issuer: record.product_type === "M" ? "Monetary Authority of Singapore" : "Singapore Government",
      currency: "SGD",
      couponRate: isBill ? 0 : Number(record.rate ?? 0) / 100,
      couponFrequency: couponDates === 2 ? 2 : 1,
      maturityDate,
      denomination: 1000,
      callable: false,
      nextCallDate: null,
      source: "MAS",
    };
  },
};

/* --------------------------- TreasuryDirect (US) --------------------------- */

const TREASURY_BASE = "https://www.treasurydirect.gov/TA_WS/securities/search";

interface TreasuryRecord {
  cusip?: string;
  type?: string;
  securityType?: string;
  reopening?: string;
  maturityDate?: string;
  interestRate?: string;
  frequencyOfInterestPayments?: string | null;
  floatingRate?: string;
  callable?: string;
  callDate?: string | null;
}

/**
 * US Treasury bills, notes, bonds and TIPS from TreasuryDirect's free
 * securities data. A US ISIN is "US" + the 9-character CUSIP + a check digit;
 * Treasury CUSIPs start with 912. Floating-rate notes have no fixed coupon, so
 * they are treated as not found.
 *
 * Denomination: Treasuries are quoted per $100 and TreasuryDirect sells from
 * $100, but brokers trade and report them in $1,000 bonds, which is also the
 * app's convention (a quote of 101.20 is 1,012.00 per bond).
 */
export const treasuryProvider: BondLookupProvider = {
  name: "TreasuryDirect",
  async lookup(isin, fetchFn, signal) {
    const cusip = isin.slice(2, 11);
    if (!isin.startsWith("US") || !cusip.startsWith("912")) return null;
    const body = await getJson(fetchFn, `${TREASURY_BASE}?cusip=${cusip}&format=json`, signal);
    if (!Array.isArray(body)) throw new Error("Unexpected reply from TreasuryDirect");
    const records = (body as TreasuryRecord[]).filter((r) => r.cusip === cusip);
    // The original auction first; reopenings repeat its terms.
    const record = records.find((r) => r.reopening === "No") ?? records[0];
    const maturityDate = day(record?.maturityDate);
    if (!record || !maturityDate) return null;
    if (record.floatingRate === "Yes" || record.type === "FRN") return null;

    const isBill = (record.securityType ?? record.type) === "Bill";
    const rate = Number(record.interestRate);
    if (!isBill && !(Number.isFinite(rate) && record.interestRate !== "")) return null;
    const frequency = (record.frequencyOfInterestPayments ?? "").toLowerCase();
    const callable = record.callable === "Yes";
    return {
      issuer: "US Treasury",
      currency: "USD",
      couponRate: isBill ? 0 : rate / 100,
      couponFrequency: frequency.startsWith("semi") ? 2 : 1,
      maturityDate,
      denomination: 1000,
      callable,
      nextCallDate: callable ? day(record.callDate) : null,
      source: "TreasuryDirect",
    };
  },
};

/* ------------------------------- everything else ------------------------------ */

/**
 * Corporate and other countries' bonds.
 * TODO: plug in a paid feed (e.g. EODHD or Cbonds) here. Its key comes from
 * the environment (BOND_LOOKUP_API_KEY), never from the code. Until then this
 * finds nothing, and the form asks for the details.
 */
export function stubProvider(apiKey: string | undefined): BondLookupProvider {
  return {
    name: "Other",
    async lookup() {
      // TODO: with `apiKey` set, call the paid feed and map its reply to
      // BondTerms, as masProvider and treasuryProvider do.
      void apiKey;
      return null;
    },
  };
}

/** Which provider knows an ISIN, by its country prefix. */
export function providerFor(isin: string, apiKey?: string): BondLookupProvider {
  if (isin.startsWith("SG")) return masProvider;
  if (isin.startsWith("US")) return treasuryProvider;
  return stubProvider(apiKey);
}
