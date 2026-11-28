import type { DividendEvent } from "./market";
import type { DividendForecast, DividendHoldingForecast, Holding, Transaction } from "./types";

const DAY_MS = 86_400_000;

/**
 * Projects passive income from what each holding has actually paid out over
 * the last 12 months, scaled to the shares held today — not a headline yield
 * figure, which can lag a company's real payout pattern by a quarter or more.
 */
export function buildDividendForecast(
  holdings: Holding[],
  dividendHistory: Record<string, DividendEvent[]>,
  transactions: Transaction[],
): DividendForecast {
  const now = Date.now();
  const since = now - 365 * DAY_MS;

  const rows: DividendHoldingForecast[] = [];
  for (const holding of holdings) {
    // Scoped to SGD-currency holdings — the Singapore-listed names you actually
    // think of as "dividend stocks." A foreign payer like NVIDIA's token
    // quarterly dividend doesn't belong in that picture.
    if (holding.instrument.currency !== "SGD") continue;

    const events = (dividendHistory[holding.instrument.id] ?? []).filter(
      (e) => new Date(`${e.date}T00:00:00Z`).getTime() >= since,
    );
    if (events.length === 0) continue;

    const perShareTTM = events.reduce((sum, e) => sum + e.amount, 0);
    const last = events[events.length - 1];
    const estAnnualIncomeLocal = perShareTTM * holding.quantity;

    rows.push({
      instrument: holding.instrument,
      quantity: holding.quantity,
      perShareTTM,
      paymentsTTM: events.length,
      yieldPct: holding.price > 0 ? (perShareTTM / holding.price) * 100 : 0,
      estAnnualIncomeLocal,
      estAnnualIncomeSGD: estAnnualIncomeLocal * holding.fxRate,
      lastPaymentDate: last.date,
      lastPaymentAmount: last.amount,
    });
  }

  rows.sort((a, b) => b.estAnnualIncomeSGD - a.estAnnualIncomeSGD);

  const estAnnualIncomeSGD = rows.reduce((sum, r) => sum + r.estAnnualIncomeSGD, 0);

  const sinceIso = new Date(since).toISOString().slice(0, 10);
  const receivedTTMSGD = transactions
    .filter((tx) => tx.type === "DIVIDEND" && tx.date >= sinceIso)
    .reduce((sum, tx) => sum + (tx.quantity * tx.price - tx.fee - (tx.tax ?? 0)) * tx.fxRate, 0);

  return {
    holdings: rows,
    estAnnualIncomeSGD,
    estMonthlyIncomeSGD: estAnnualIncomeSGD / 12,
    receivedTTMSGD,
    asOf: new Date().toISOString(),
  };
}
