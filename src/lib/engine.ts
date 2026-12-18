import type {
  EquitySummary,
  Growth,
  GrantSummary,
  Holding,
  Instrument,
  MarketData,
  Snapshot,
  Store,
  Totals,
  Transaction,
} from "./types";

/* ---------------------------------------------------------------------------
   Transaction replay
   ---------------------------------------------------------------------------
   Average-cost method. Cost basis is held in two currencies at once: the
   instrument's own trading currency (so the weighted-average purchase price
   stays meaningful to the person who placed the order) and SGD at the FX rate
   that applied on the transaction date (so portfolio totals are honest about
   when the money was actually converted).
--------------------------------------------------------------------------- */

interface InstrumentState {
  quantity: number;
  costLocal: number;
  costSGD: number;
  realizedSGD: number;
  dividendsSGD: number;
  feesSGD: number;
  rsuQuantity: number;
}

const emptyState = (): InstrumentState => ({
  quantity: 0,
  costLocal: 0,
  costSGD: 0,
  realizedSGD: 0,
  dividendsSGD: 0,
  feesSGD: 0,
  rsuQuantity: 0,
});

export function sortTransactions(txs: Transaction[]): Transaction[] {
  return [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.createdAt ?? "") < (b.createdAt ?? "") ? -1 : 1;
  });
}

/** Acquisition: shares in, cost basis up. Covers BUY and RSU_VEST alike. */
function acquire(state: InstrumentState, tx: Transaction, isRsu: boolean) {
  const gross = tx.quantity * tx.price + tx.fee;
  state.quantity += tx.quantity;
  state.costLocal += gross;
  state.costSGD += gross * tx.fxRate;
  state.feesSGD += tx.fee * tx.fxRate;
  if (isRsu) state.rsuQuantity += tx.quantity;
}

/**
 * Disposal: shares out at average cost. Covers SELL and TAX_WITHHOLDING —
 * withheld shares really are disposed of at fair market value, so running them
 * through the same path keeps the remaining basis correct instead of silently
 * inflating it.
 */
function dispose(state: InstrumentState, tx: Transaction) {
  const qty = Math.min(tx.quantity, Math.max(state.quantity, 0) || tx.quantity);
  const avgLocal = state.quantity > 0 ? state.costLocal / state.quantity : 0;
  const avgSGD = state.quantity > 0 ? state.costSGD / state.quantity : 0;

  const proceedsLocal = qty * tx.price - tx.fee;
  const releasedLocal = avgLocal * qty;
  const releasedSGD = avgSGD * qty;

  state.realizedSGD += proceedsLocal * tx.fxRate - releasedSGD;
  state.feesSGD += tx.fee * tx.fxRate;

  // Which shares left: a disposal tagged to a grant (a tagged sale, or tax
  // withholding) comes out of RSU shares; an untagged sale comes out of
  // shares bought outright first (ESPP, market buys), RSUs only after those.
  const otherQuantity = Math.max(0, state.quantity - state.rsuQuantity);
  const rsuShare = Math.min(state.rsuQuantity, tx.grantId ? qty : Math.max(0, qty - otherQuantity));
  state.quantity -= qty;
  state.costLocal -= releasedLocal;
  state.costSGD -= releasedSGD;
  state.rsuQuantity = Math.max(0, state.rsuQuantity - rsuShare);

  // Guard against float dust leaving a phantom position behind.
  if (Math.abs(state.quantity) < 1e-9) {
    state.quantity = 0;
    state.costLocal = 0;
    state.costSGD = 0;
    state.rsuQuantity = 0;
  }
}

function split(state: InstrumentState, tx: Transaction) {
  const ratio = tx.splitRatio ?? 1;
  if (ratio <= 0) return;
  state.quantity *= ratio;
  state.rsuQuantity *= ratio;
}

export function replay(transactions: Transaction[], upTo?: string): Map<string, InstrumentState> {
  const states = new Map<string, InstrumentState>();

  for (const tx of sortTransactions(transactions)) {
    if (upTo && tx.date > upTo) break;
    let state = states.get(tx.instrumentId);
    if (!state) {
      state = emptyState();
      states.set(tx.instrumentId, state);
    }

    switch (tx.type) {
      case "BUY":
        acquire(state, tx, false);
        break;
      case "RSU_VEST":
        acquire(state, tx, true);
        break;
      case "SELL":
      case "TAX_WITHHOLDING":
        dispose(state, tx);
        break;
      case "DIVIDEND": {
        const net = tx.quantity * tx.price - tx.fee - (tx.tax ?? 0);
        state.dividendsSGD += net * tx.fxRate;
        state.feesSGD += tx.fee * tx.fxRate;
        break;
      }
      case "SPLIT":
        split(state, tx);
        break;
      case "FEE": {
        const amount = (tx.quantity || 1) * tx.price + tx.fee;
        state.feesSGD += amount * tx.fxRate;
        state.costSGD += amount * tx.fxRate;
        state.costLocal += amount;
        break;
      }
    }
  }

  return states;
}

/** Share quantities per instrument as at a given date — used for the value series. */
export function quantitiesAsOf(transactions: Transaction[], date: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, state] of replay(transactions, date)) out.set(id, state.quantity);
  return out;
}

export function costBasisAsOf(transactions: Transaction[], date: string): number {
  let total = 0;
  for (const state of replay(transactions, date).values()) total += state.costSGD;
  return total;
}

/* ---------------------------------------------------------------------------
   Snapshot
--------------------------------------------------------------------------- */

function priceFor(instrument: Instrument, market: MarketData, store: Store) {
  const quote = market.quotes[instrument.id];
  if (quote && quote.price > 0) {
    return { price: quote.price, previousClose: quote.previousClose || quote.price, stale: quote.stale };
  }
  const override = store.priceOverrides.find((p) => p.id === instrument.id);
  if (override) return { price: override.price, previousClose: override.price, stale: true };
  return { price: 0, previousClose: 0, stale: true };
}

export function fxToSGD(currency: string, market: MarketData): number {
  if (currency === "SGD") return 1;
  return market.fx[currency] ?? 1;
}

export function buildHoldings(store: Store, market: MarketData): Holding[] {
  const states = replay(store.transactions);
  const holdings: Holding[] = [];

  for (const instrument of store.instruments) {
    const state = states.get(instrument.id);
    if (!state) continue;
    if (state.quantity <= 1e-9 && Math.abs(state.realizedSGD) < 0.005 && state.dividendsSGD < 0.005) continue;
    if (state.quantity <= 1e-9) continue;

    const { price, previousClose, stale } = priceFor(instrument, market, store);
    const fxRate = fxToSGD(instrument.currency, market);
    const marketValueLocal = state.quantity * price;
    const marketValueSGD = marketValueLocal * fxRate;
    const unrealizedSGD = marketValueSGD - state.costSGD;

    holdings.push({
      instrument,
      quantity: state.quantity,
      avgPriceLocal: state.quantity > 0 ? state.costLocal / state.quantity : 0,
      costLocal: state.costLocal,
      costSGD: state.costSGD,
      price,
      previousClose,
      dayChangePct: previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0,
      marketValueLocal,
      marketValueSGD,
      unrealizedSGD,
      unrealizedLocal: marketValueLocal - state.costLocal,
      unrealizedPct: state.costSGD > 0 ? (unrealizedSGD / state.costSGD) * 100 : 0,
      realizedSGD: state.realizedSGD,
      dividendsSGD: state.dividendsSGD,
      feesSGD: state.feesSGD,
      weight: 0,
      rsuQuantity: state.rsuQuantity,
      fxRate,
      priceIsStale: stale,
    });
  }

  const total = holdings.reduce((s, h) => s + h.marketValueSGD, 0);
  for (const h of holdings) h.weight = total > 0 ? h.marketValueSGD / total : 0;

  return holdings.sort((a, b) => b.marketValueSGD - a.marketValueSGD);
}

/* ---------------------------------------------------------------------------
   Employer equity
   ---------------------------------------------------------------------------
   Vested shares are recognised only through RSU_VEST transactions, so they are
   already inside `buildHoldings`. The grant's schedule supplies the unvested
   remainder, which is reported on its own and never added to portfolio value.
--------------------------------------------------------------------------- */

export function buildEquitySummary(
  store: Store,
  market: MarketData,
  holdings: Holding[],
  today = isoToday(),
): EquitySummary {
  const grants: GrantSummary[] = [];
  const upcoming: EquitySummary["upcoming"] = [];
  let taxWithheldSGD = 0;

  for (const grant of store.grants) {
    const instrument = store.instruments.find((i) => i.id === grant.instrumentId);
    if (!instrument) continue;

    const vests = store.transactions.filter((t) => t.grantId === grant.id && t.type === "RSU_VEST");
    const withholdings = store.transactions.filter((t) => t.grantId === grant.id && t.type === "TAX_WITHHOLDING");

    const sharesVested = vests.reduce((s, t) => s + t.quantity, 0);
    const sharesWithheld = withholdings.reduce((s, t) => s + t.quantity, 0);
    const sharesUnvested = Math.max(0, grant.sharesGranted - sharesVested);
    taxWithheldSGD += withholdings.reduce((s, t) => s + t.quantity * t.price * t.fxRate, 0);

    const { price } = priceFor(instrument, market, store);
    const fxRate = fxToSGD(instrument.currency, market);

    const schedule = grant.vestingSchedule
      .map((event) => {
        const match = vests.find((t) => t.date === event.date);
        return { ...event, vested: Boolean(match) || event.date <= today, txId: match?.id };
      })
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    const future = schedule.filter((e) => !e.vested && e.date > today);
    for (const event of future) {
      upcoming.push({
        date: event.date,
        shares: event.shares,
        grantLabel: grant.label,
        ticker: instrument.ticker,
        estValueSGD: event.shares * price * fxRate,
      });
    }

    grants.push({
      grant,
      instrument,
      sharesGranted: grant.sharesGranted,
      sharesVested,
      sharesUnvested,
      sharesWithheld,
      netSharesReceived: sharesVested - sharesWithheld,
      vestedValueSGD: (sharesVested - sharesWithheld) * price * fxRate,
      unvestedValueSGD: sharesUnvested * price * fxRate,
      nextVest: future[0],
      schedule,
    });
  }

  upcoming.sort((a, b) => (a.date < b.date ? -1 : 1));

  const sum = (fn: (g: GrantSummary) => number) => grants.reduce((s, g) => s + fn(g), 0);

  // Vested value is read off the holdings, not off the grants: once shares vest
  // they are ordinary shares that can be sold, and only the position actually
  // still held is worth anything today.
  const heldVestedValueSGD = holdings.reduce((total, h) => total + h.rsuQuantity * h.price * h.fxRate, 0);
  const heldVestedShares = holdings.reduce((total, h) => total + h.rsuQuantity, 0);

  return {
    heldVestedShares,
    totalGranted: sum((g) => g.sharesGranted),
    totalVested: sum((g) => g.sharesVested),
    totalUnvested: sum((g) => g.sharesUnvested),
    totalWithheld: sum((g) => g.sharesWithheld),
    totalNetReceived: sum((g) => g.netSharesReceived),
    vestedValueSGD: heldVestedValueSGD,
    deliveredValueSGD: sum((g) => g.vestedValueSGD),
    unvestedValueSGD: sum((g) => g.unvestedValueSGD),
    taxWithheldSGD,
    nextVest: upcoming[0],
    grants: grants.sort((a, b) => (a.grant.grantDate < b.grant.grantDate ? 1 : -1)),
    upcoming,
  };
}

export function buildTotals(holdings: Holding[], equity: EquitySummary): Totals {
  const marketValueSGD = holdings.reduce((s, h) => s + h.marketValueSGD, 0);
  const costSGD = holdings.reduce((s, h) => s + h.costSGD, 0);
  const previousValueSGD = holdings.reduce((s, h) => s + h.quantity * h.previousClose * h.fxRate, 0);
  const unrealizedSGD = marketValueSGD - costSGD;

  return {
    marketValueSGD,
    costSGD,
    unrealizedSGD,
    unrealizedPct: costSGD > 0 ? (unrealizedSGD / costSGD) * 100 : 0,
    dayChangeSGD: marketValueSGD - previousValueSGD,
    dayChangePct: previousValueSGD > 0 ? ((marketValueSGD - previousValueSGD) / previousValueSGD) * 100 : 0,
    realizedSGD: holdings.reduce((s, h) => s + h.realizedSGD, 0),
    dividendsSGD: holdings.reduce((s, h) => s + h.dividendsSGD, 0),
    feesSGD: holdings.reduce((s, h) => s + h.feesSGD, 0),
    vestedEquityValueSGD: equity.vestedValueSGD,
    unvestedEquityValueSGD: equity.unvestedValueSGD,
  };
}

/**
 * Every dollar in and out over the life of the portfolio. RSUs are kept apart
 * from cash: they were given, not paid for, and an everyday investor wants to
 * see their own money's growth without the employer's contribution mixed in.
 */
export function buildGrowth(transactions: Transaction[], valueNowSGD: number): Growth {
  let cashInSGD = 0;
  let fromEmployerSGD = 0;
  let takenOutSGD = 0;
  let dividendsSGD = 0;
  let since: string | null = null;

  for (const tx of transactions) {
    const gross = tx.quantity * tx.price;
    switch (tx.type) {
      case "BUY":
        cashInSGD += (gross + tx.fee) * tx.fxRate;
        break;
      case "RSU_VEST":
        fromEmployerSGD += gross * tx.fxRate;
        cashInSGD += tx.fee * tx.fxRate;
        break;
      case "TAX_WITHHOLDING":
        fromEmployerSGD -= (gross - tx.fee) * tx.fxRate;
        break;
      case "SELL":
        takenOutSGD += (gross - tx.fee) * tx.fxRate;
        break;
      case "DIVIDEND":
        dividendsSGD += (gross - tx.fee - (tx.tax ?? 0)) * tx.fxRate;
        break;
      case "FEE":
        cashInSGD += ((tx.quantity || 1) * tx.price + tx.fee) * tx.fxRate;
        break;
    }
    if ((tx.type === "BUY" || tx.type === "RSU_VEST") && (!since || tx.date < since)) since = tx.date;
  }

  const putInSGD = cashInSGD + fromEmployerSGD;
  const grownToSGD = valueNowSGD + takenOutSGD + dividendsSGD;
  const growthSGD = grownToSGD - putInSGD;

  return {
    cashInSGD,
    fromEmployerSGD,
    putInSGD,
    valueNowSGD,
    takenOutSGD,
    dividendsSGD,
    grownToSGD,
    growthSGD,
    growthPct: putInSGD > 0 ? (growthSGD / putInSGD) * 100 : 0,
    since,
  };
}

export function buildSnapshot(store: Store, market: MarketData): Snapshot {
  const holdings = buildHoldings(store, market);
  const equity = buildEquitySummary(store, market, holdings);
  const totals = buildTotals(holdings, equity);
  return {
    holdings,
    totals,
    growth: buildGrowth(store.transactions, totals.marketValueSGD),
    equity,
    asOf: market.asOf,
    offline: market.offline,
  };
}

export function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}
