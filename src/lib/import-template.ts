import { FUNDS, REGIONS, SECTORS } from "./reference";
import type { Bond, Instrument, RsuGrant, Transaction } from "./types";

/* ---------------------------------------------------------------------------
   Import template
   ---------------------------------------------------------------------------
   A file a new user can hand to an AI together with their own spreadsheet or
   broker statements, to get back a file Import accepts. It is a normal Acorn
   backup (app / version / data) with a worked example of every kind of entry,
   plus "_"-prefixed guide fields that Import ignores.

   Allowed values come from the same lists the forms validate against, so the
   template can't drift from the app. import-template.test.ts runs the example
   through the real import check.
--------------------------------------------------------------------------- */

export const TEMPLATE_FILENAME = "acorn-import-template.json";

/** What to paste into the AI chat along with the template and your data. */
export const AI_PROMPT =
  "Here's my portfolio, plus a template from Acorn, the app I use to track it. " +
  "Please fill in the template with my data, following the instructions inside it, " +
  "and swap out all the example entries for mine. " +
  "Only use what's actually in my data, and don't guess anything. " +
  "Send back the finished JSON file, then list anything you had to leave out and why.";

const CURRENCIES = ["SGD", "USD", "HKD", "EUR", "GBP", "JPY", "AUD"] as const;
const TX_TYPES = ["BUY", "SELL", "DIVIDEND", "RSU_VEST", "TAX_WITHHOLDING", "SPLIT", "FEE"] as const;

const AI_INSTRUCTIONS = [
  `Replace EVERY example entry in "data" with the user's own records. Do not keep any example entry.`,
  `Output valid JSON only: no comments, no trailing commas. Keep "app": "acorn" and "version": 1 at the top level. You may keep or drop the "_" fields; the app ignores them.`,
  `NEVER GUESS OR ESTIMATE. Use only values that are actually in the user's data. If an entry is missing a REQUIRED value (other than "fxRate", see below), leave that whole entry OUT of the file.`,
  `After the JSON, list every entry you left out and exactly which value was missing, e.g. "TSLA sale on 2024-05-02: no price". Also list anything in the source you couldn't map. If nothing was left out, say so.`,
  `"fxRate" is how many SGD one unit of the transaction's currency was worth on that date. Include it only if the user's data has it (or the SGD amount, to work it out from). Otherwise LEAVE "fxRate" OUT: Acorn looks up the real rate for that date when importing and notes it on the transaction. Use 1 for SGD.`,
  `One "instruments" entry per stock or ETF, with "id" equal to the ticker in capitals. Transactions and grants point to it with "instrumentId".`,
  `Every "id" must be unique within its list. Simple ids like "tx_001" or "grant_001" are fine.`,
  `Dates are "YYYY-MM-DD". Numbers are plain JSON numbers: no thousands separators, no currency symbols, no quotes.`,
  `If the source only has CURRENT positions and no trade history, add one BUY per holding with the total quantity, the average cost per share as "price", and the purchase date, but only if the source has all three. Otherwise leave it out and list it.`,
  `Employer RSUs: one "grants" entry per grant, with its full vesting schedule (the tranches must add up to "sharesGranted"). Add an RSU_VEST transaction only for tranches that HAVE vested, at the share price on the vest date. Future tranches live only in the schedule. Shares the employer kept back for tax are a TAX_WITHHOLDING. Sales of RSU shares are SELLs with "grantId" set to the grant they came from.`,
  `ESPP purchases and any shares bought with your own money are BUYs, not grants.`,
  `Currencies must be one of: ${CURRENCIES.join(", ")}. Holdings in other currencies can't be added; list them after the JSON instead.`,
  `Leave "priceOverrides" empty. It's only for holdings with no live price, and the user can set that in the app.`,
  `Importing this file REPLACES everything currently in the user's Acorn (a copy is saved first).`,
];

const FIELD_GUIDE = {
  instruments: {
    _about: "Every stock or ETF the user has ever held. Required unless marked optional.",
    id: "Same as ticker, in capitals. Transactions and grants refer to this.",
    ticker: 'Ticker as the exchange shows it, e.g. "MSFT", "D05", "VWRA".',
    quoteSymbol:
      'The Yahoo Finance symbol, used for live prices. US: the ticker as is. SGX: add ".SI" (D05.SI). Hong Kong: 4 digits + ".HK" (0700.HK). London: ".L" (VWRA.L). Tokyo: ".T". ASX: ".AX". Toronto: ".TO". Xetra: ".DE".',
    name: 'Company or fund name, e.g. "Microsoft Corporation".',
    exchange: 'Where it\'s listed, e.g. "NasdaqGS", "NYSE", "NYSEArca", "SGX", "HKEX", "LSE", "TSE", "ASX".',
    currency: `Trading currency. One of: ${CURRENCIES.join(", ")}.`,
    kind: '"stock" or "etf".',
    sector: `Optional, stocks only. One of: ${SECTORS.join(", ")}.`,
    region: `Optional, stocks only: where the business mainly is. One of: ${REGIONS.join(", ")}.`,
    fund: `Optional, ETFs only: what it tracks. One of: ${Object.entries(FUNDS)
      .map(([key, f]) => `"${key}" (${f.label})`)
      .join(", ")}.`,
  },
  transactions: {
    _about:
      "Everything that happened, one entry per event. Holdings, cost, gains and dividends are all worked out from these.",
    id: "Unique text id.",
    type: `One of: ${TX_TYPES.join(", ")}.`,
    date: "YYYY-MM-DD, the trade or payment date.",
    instrumentId: "The id of the instrument.",
    quantity:
      "Number of shares. DIVIDEND: the number of shares the dividend was paid on. FEE: usually 0. SPLIT: 0.",
    price:
      "Per share, in the transaction currency. BUY/SELL: the trade price. RSU_VEST/TAX_WITHHOLDING: the share price on the vest date. DIVIDEND: the dividend per share (before tax). FEE: the fee amount. SPLIT: 0.",
    currency: `One of: ${CURRENCIES.join(", ")}. Usually the instrument's trading currency.`,
    fxRate:
      "SGD per 1 unit of the transaction currency, on that date. 1 when the currency is SGD. Leave it out if the data doesn't have it: Acorn looks up the real rate when importing.",
    fee: "Commission and platform fees for this trade, in the transaction currency. 0 if none.",
    tax: "Optional. DIVIDEND: tax withheld from it, in the transaction currency (e.g. 30% US withholding).",
    splitRatio: "SPLIT only: new shares per old share. 4 means a 4-for-1 split; 1.1 means a 1-for-10 bonus issue.",
    grantId:
      "RSU_VEST and TAX_WITHHOLDING: required, the grant's id. SELL: optional, the grant the sold shares came from. Otherwise leave it out.",
    note: "Optional, up to 400 characters.",
  },
  grants: {
    _about: "Employer RSU grants. Leave the list empty if there are none.",
    id: "Unique text id.",
    label: 'The grant number from the equity platform, e.g. "RSU-2024-0417".',
    instrumentId: "The id of the employer's instrument.",
    platform: 'Optional: who administers it, e.g. "E*TRADE", "Schwab", "Fidelity".',
    grantDate: "YYYY-MM-DD.",
    sharesGranted: "Total shares in the grant, vested and unvested.",
    currency: "The share's trading currency.",
    grantPrice: "Optional: share price on the grant date. 0 if unknown.",
    vestingSchedule:
      'Every tranche, past and future: [{ "date": "YYYY-MM-DD", "shares": number }]. The shares must add up to sharesGranted.',
    note: "Optional, up to 400 characters.",
  },
  bonds: {
    _about: "Individual bonds held (not bond ETFs, which are instruments). Leave the list empty if there are none.",
    id: "Unique text id.",
    code: 'Optional short nickname, unique, up to 24 characters, e.g. "SGS-29". Made from the issuer and year if left out.',
    issuer: 'Who issued it, e.g. "Singapore Government".',
    currency: `One of: ${CURRENCIES.join(", ")}.`,
    quantity: "Number of bonds held, a whole number.",
    couponRate: "Yearly coupon as a DECIMAL: 3.9% is 0.039.",
    pricePaid: "Price paid per bond, in the bond's currency.",
    denomination: "Face value of one bond, e.g. 1000.",
    purchaseDate: "YYYY-MM-DD.",
    maturityDate: "YYYY-MM-DD, after purchaseDate.",
    couponFrequency: "Coupon payments a year: 2 or 1.",
    isin: "Optional: the 12-character ISIN, or null.",
    callable: "Optional: true, false, or null if unknown.",
    nextCallDate: "Optional: YYYY-MM-DD when callable, otherwise null.",
    lookupSource: "Always null.",
  },
  dividendGoal: {
    _about: "Optional. Leave out unless the user has a goal.",
    amount: "Income to aim for, in SGD.",
    period: '"month" or "year".',
    targetYear: "A future year, or null.",
    afterTax: "true or false.",
    includeCoupons: "true to count bond coupons toward the goal.",
  },
  priceOverrides: {
    _about: "Leave empty.",
  },
};

/* ----------------------------- worked example ----------------------------- */

const instruments: Instrument[] = [
  {
    id: "MSFT",
    ticker: "MSFT",
    quoteSymbol: "MSFT",
    name: "Microsoft Corporation",
    exchange: "NasdaqGS",
    currency: "USD",
    kind: "stock",
    sector: "Information Technology",
    region: "United States",
  },
  {
    id: "TSLA",
    ticker: "TSLA",
    quoteSymbol: "TSLA",
    name: "Tesla, Inc.",
    exchange: "NasdaqGS",
    currency: "USD",
    kind: "stock",
    sector: "Consumer Discretionary",
    region: "United States",
  },
  {
    id: "D05",
    ticker: "D05",
    quoteSymbol: "D05.SI",
    name: "DBS Group Holdings",
    exchange: "SGX",
    currency: "SGD",
    kind: "stock",
    sector: "Financials",
    region: "Singapore",
  },
  {
    id: "VWRA",
    ticker: "VWRA",
    quoteSymbol: "VWRA.L",
    name: "Vanguard FTSE All-World UCITS ETF",
    exchange: "LSE",
    currency: "USD",
    kind: "etf",
    fund: "allworld",
  },
];

const grants: RsuGrant[] = [
  {
    id: "grant_001",
    label: "RSU-2024-0001",
    instrumentId: "MSFT",
    platform: "E*TRADE",
    grantDate: "2024-03-15",
    sharesGranted: 40,
    currency: "USD",
    grantPrice: 420,
    vestingSchedule: [
      { date: "2025-03-15", shares: 10 },
      { date: "2026-03-15", shares: 10 },
      { date: "2027-03-15", shares: 10 },
      { date: "2028-03-15", shares: 10 },
    ],
  },
];

type ExampleTx = Omit<Transaction, "createdAt">;
const transactions: ExampleTx[] = [
  { id: "tx_001", type: "BUY", date: "2024-01-10", instrumentId: "TSLA", quantity: 20, price: 230, currency: "USD", fxRate: 1.34, fee: 1 },
  { id: "tx_002", type: "BUY", date: "2024-02-05", instrumentId: "VWRA", quantity: 100, price: 115, currency: "USD", fxRate: 1.345, fee: 2.5 },
  { id: "tx_003", type: "BUY", date: "2024-02-20", instrumentId: "D05", quantity: 300, price: 33.5, currency: "SGD", fxRate: 1, fee: 25 },
  {
    id: "tx_004",
    type: "SPLIT",
    date: "2024-04-15",
    instrumentId: "D05",
    quantity: 0,
    price: 0,
    currency: "SGD",
    fxRate: 1,
    fee: 0,
    splitRatio: 1.1,
    note: "1-for-10 bonus issue",
  },
  { id: "tx_005", type: "DIVIDEND", date: "2024-05-15", instrumentId: "D05", quantity: 330, price: 0.54, currency: "SGD", fxRate: 1, fee: 0 },
  { id: "tx_006", type: "FEE", date: "2025-01-02", instrumentId: "VWRA", quantity: 0, price: 5, currency: "USD", fxRate: 1.36, fee: 0, note: "Yearly custody fee" },
  { id: "tx_007", type: "RSU_VEST", date: "2025-03-15", instrumentId: "MSFT", quantity: 10, price: 390, currency: "USD", fxRate: 1.33, fee: 0, grantId: "grant_001" },
  { id: "tx_008", type: "TAX_WITHHOLDING", date: "2025-03-15", instrumentId: "MSFT", quantity: 3, price: 390, currency: "USD", fxRate: 1.33, fee: 0, grantId: "grant_001", note: "Shares kept back for tax" },
  { id: "tx_009", type: "DIVIDEND", date: "2025-06-12", instrumentId: "MSFT", quantity: 7, price: 0.83, currency: "USD", fxRate: 1.29, fee: 0, tax: 1.74, note: "30% US withholding tax" },
  { id: "tx_010", type: "SELL", date: "2025-12-01", instrumentId: "TSLA", quantity: 5, price: 350, currency: "USD", fxRate: 1.3, fee: 1 },
  { id: "tx_011", type: "RSU_VEST", date: "2026-03-15", instrumentId: "MSFT", quantity: 10, price: 400, currency: "USD", fxRate: 1.3, fee: 0, grantId: "grant_001" },
  { id: "tx_012", type: "SELL", date: "2026-04-01", instrumentId: "MSFT", quantity: 5, price: 410, currency: "USD", fxRate: 1.3, fee: 0.1, grantId: "grant_001" },
];

const bonds: Omit<Bond, "lookupSource">[] = [
  {
    id: "bond_001",
    code: "SGS-29",
    issuer: "Singapore Government",
    currency: "SGD",
    quantity: 10,
    couponRate: 0.0275,
    pricePaid: 1005,
    denomination: 1000,
    purchaseDate: "2024-06-03",
    maturityDate: "2029-07-01",
    couponFrequency: 2,
    isin: null,
    callable: false,
    nextCallDate: null,
  },
];

/** The downloadable template: a valid Acorn backup, with guide fields. */
export function buildImportTemplate() {
  return {
    _readMe:
      "Hi! This is Acorn's import template. Give it to an AI along with your spreadsheet, and it'll fill this in for you. Everything under \"data\" is just an example to show the format.",
    _howToUse: [
      "1. Send this file and your spreadsheet (or statements) to an AI chat.",
      `2. Paste this message: ${AI_PROMPT}`,
      "3. Save what it sends back as a .json file.",
      "4. In Acorn, click Import and pick that file. If Acorn spots a problem, paste its message back to the AI and it'll fix it.",
    ],
    _aiInstructions: AI_INSTRUCTIONS,
    _fieldGuide: FIELD_GUIDE,
    app: "acorn" as const,
    version: 1 as const,
    data: {
      baseCurrency: "SGD" as const,
      instruments,
      grants,
      transactions,
      bonds: bonds.map((b) => ({ ...b, lookupSource: null })),
      dividendGoal: { amount: 500, period: "month", targetYear: 2040, afterTax: true, includeCoupons: false },
      priceOverrides: [],
    },
  };
}
