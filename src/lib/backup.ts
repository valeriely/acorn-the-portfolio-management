import type { Bond, Instrument, PriceOverride, RsuGrant, Store, Transaction } from "./types";
import { parseBond, parseDividendGoal, parseGrant, parseInstrument, parseProfile, parseTransaction, ValidationError } from "./validate";

/* ---------------------------------------------------------------------------
   Backup files
   ---------------------------------------------------------------------------
   An export is the whole store wrapped with a little metadata, so a file on
   its own says what it is and when it was taken. Import accepts that format
   or a bare store (e.g. a copy of data/store.json), and checks every entry
   with the same rules the forms use before anything is replaced.
--------------------------------------------------------------------------- */

export interface BackupFile {
  app: "acorn";
  version: 1;
  exportedAt: string;
  data: Store;
}

export function toBackup(store: Store): BackupFile {
  return { app: "acorn", version: 1, exportedAt: new Date().toISOString(), data: store };
}

function list(value: unknown, field: string): Record<string, unknown>[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ValidationError(`"${field}" in the file should be a list`);
  return value.map((item) => (item && typeof item === "object" ? item : {})) as Record<string, unknown>[];
}

function id(raw: Record<string, unknown>, where: string): string {
  if (typeof raw.id !== "string" || !raw.id.trim()) throw new ValidationError(`${where} is missing its id`);
  return raw.id;
}

/** Prefixes a validation error with which entry in the file it came from. */
function at<T>(where: string, fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof ValidationError) throw new ValidationError(`${where}: ${error.message}`);
    throw error;
  }
}

/** Turns an uploaded file's contents into a clean, fully validated store. */
export function parseBackup(input: unknown): Store {
  if (!input || typeof input !== "object") throw new ValidationError("That file isn't an Acorn backup");
  const wrapper = input as Record<string, unknown>;
  const raw = (wrapper.app === "acorn" && wrapper.data && typeof wrapper.data === "object"
    ? wrapper.data
    : wrapper) as Record<string, unknown>;

  if (!Array.isArray(raw.instruments) || !Array.isArray(raw.transactions)) {
    throw new ValidationError("That file isn't an Acorn backup — it has no holdings or transactions in it");
  }

  const store: Store = { baseCurrency: "SGD", instruments: [], transactions: [], grants: [], priceOverrides: [] };

  for (const [index, item] of list(raw.instruments, "instruments").entries()) {
    const where = `Holding ${index + 1}${typeof item.ticker === "string" ? ` (${item.ticker})` : ""}`;
    const instrument = at(where, () =>
      parseInstrument(item, store, { ...(item as unknown as Instrument), id: id(item, where) }),
    );
    if (store.instruments.some((i) => i.id === instrument.id)) {
      throw new ValidationError(`${where} appears more than once in the file`);
    }
    store.instruments.push(instrument);
  }

  for (const [index, item] of list(raw.grants, "grants").entries()) {
    const where = `RSU grant ${index + 1}${typeof item.label === "string" ? ` (${item.label})` : ""}`;
    const grant = at(where, () => parseGrant(item, store, { ...(item as unknown as RsuGrant), id: id(item, where) }));
    store.grants.push(grant);
  }

  for (const [index, item] of list(raw.transactions, "transactions").entries()) {
    const where = `Transaction ${index + 1}${typeof item.date === "string" ? ` (${item.date})` : ""}`;
    const existing = { ...(item as unknown as Transaction), id: id(item, where) };
    if (typeof existing.createdAt !== "string") existing.createdAt = new Date().toISOString();
    store.transactions.push(at(where, () => parseTransaction(item, store, existing)));
  }

  for (const item of list(raw.priceOverrides, "priceOverrides")) {
    const override = item as unknown as PriceOverride;
    if (
      store.instruments.some((i) => i.id === override.id) &&
      typeof override.price === "number" &&
      Number.isFinite(override.price) &&
      override.price >= 0
    ) {
      store.priceOverrides.push({
        id: override.id,
        price: override.price,
        updatedAt: typeof override.updatedAt === "string" ? override.updatedAt : new Date().toISOString(),
      });
    }
  }

  // Bonds travel with a backup. An older backup without them leaves the
  // current bonds as they are.
  if (raw.bonds !== undefined) {
    store.bonds = [];
    for (const [index, item] of list(raw.bonds, "bonds").entries()) {
      const where = `Bond ${index + 1}${typeof item.code === "string" ? ` (${item.code})` : ""}`;
      const bond = at(where, () =>
        parseBond(item, store, { ...(item as unknown as Bond), id: id(item, where) }, { allowPast: true }),
      );
      store.bonds.push(bond);
    }
  }

  // The dividend goal and "Not mine" choices travel with a backup; a bad
  // goal is dropped rather than failing the import.
  if (raw.dividendGoal) {
    try {
      store.dividendGoal = parseDividendGoal(raw.dividendGoal);
    } catch {
      /* ignore */
    }
  }
  if (Array.isArray(raw.dismissedPayouts)) {
    store.dismissedPayouts = raw.dismissedPayouts.filter((k): k is string => typeof k === "string" && k.length < 80);
  }

  // Custom fund types travel with a backup.
  if (raw.customFunds && typeof raw.customFunds === "object") {
    const funds: NonNullable<Store["customFunds"]> = {};
    for (const [k, v] of Object.entries(raw.customFunds as Record<string, Record<string, unknown>>)) {
      if (/^custom:.{1,40}$/.test(k) && typeof v?.label === "string") {
        funds[k] = {
          label: v.label.slice(0, 40),
          ...(typeof v.region === "string" && v.region ? { region: v.region.slice(0, 40) } : {}),
          ...(typeof v.sector === "string" && v.sector ? { sector: v.sector.slice(0, 40) } : {}),
        };
      }
    }
    store.customFunds = funds;
  }

  // The name travels with a backup; a bad one is dropped rather than
  // failing the whole import.
  if (raw.profile) {
    try {
      store.profile = parseProfile(raw.profile);
    } catch {
      /* ignore */
    }
  }

  return store;
}
