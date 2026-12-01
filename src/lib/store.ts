import { promises as fs } from "node:fs";
import path from "node:path";
import { todayIso, withBondDefaults } from "./bonds";
import { normalizeExchange } from "./listing-country";
import { baseDir, DEMO, DEMO_RESET_MS } from "./demo";
import type { Store } from "./types";
import seed from "./seed-store.json";

const DATA_DIR = path.join(baseDir(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");
/** Demo mode: when the sample portfolio was last loaded. */
const SEEDED_AT = path.join(DATA_DIR, "seeded-at");

/** Serialises writes so two concurrent mutations can't clobber each other. */
let queue: Promise<unknown> = Promise.resolve();

/** The sample portfolio. */
function fresh(): Store {
  const initial = JSON.parse(JSON.stringify(seed)) as Store;
  return initial;
}

async function ensureStore(): Promise<Store> {
  const store = await loadStore();
  // Stores from before bonds existed get the sample bonds once. After that
  // the key is present, so deleting every bond stays deleted. Done outside
  // loadStore's catch, so a failed write here can never reset the store.
  if (!Array.isArray(store.bonds)) {
    store.bonds = fresh().bonds ?? [];
    await writeStore(store);
  }
  // Bonds saved before denomination, purchase date and ISIN existed:
  // denomination 1,000, bought today, the rest unknown. Once.
  if (store.bonds.some((b) => b.denomination === undefined || b.purchaseDate === undefined)) {
    const today = todayIso();
    store.bonds = store.bonds.map((b) => withBondDefaults(b, today));
    await writeStore(store);
  }
  // Older data saved Yahoo's exchange codes ("SES"); show the names people know ("SGX"). Once.
  if (store.instruments.some((i) => normalizeExchange(i.exchange) !== i.exchange)) {
    for (const i of store.instruments) i.exchange = normalizeExchange(i.exchange);
    await writeStore(store);
  }
  return store;
}

async function loadStore(): Promise<Store> {
  try {
    // Demo mode: back to the sample portfolio once the data is an hour old.
    if (DEMO) {
      const { mtimeMs } = await fs.stat(SEEDED_AT);
      if (Date.now() - mtimeMs > DEMO_RESET_MS) throw new Error("demo reset");
    }
    const raw = await fs.readFile(STORE_PATH, "utf8");
    return JSON.parse(raw) as Store;
  } catch {
    const initial = fresh();
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(initial, null, 2));
    if (DEMO) await fs.writeFile(SEEDED_AT, new Date().toISOString());
    return initial;
  }
}

export async function readStore(): Promise<Store> {
  return ensureStore();
}

export async function writeStore(store: Store): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2));
}

/** Read-modify-write under the shared queue. */
export function mutateStore<T>(fn: (store: Store) => T | Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const store = await ensureStore();
    const result = await fn(store);
    await writeStore(store);
    return result;
  });
  queue = next.catch(() => undefined);
  return next;
}

/**
 * Swaps in a whole new store (an import). The current data is copied to
 * data/backups/ first, so an import of the wrong file is never a loss.
 */
export function replaceStore(next: Store): Promise<{ savedCopy: string }> {
  return mutateStore(async (store) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const savedCopy = path.join("data", "backups", `before-import-${stamp}.json`);
    await fs.mkdir(path.join(DATA_DIR, "backups"), { recursive: true });
    await fs.writeFile(path.join(baseDir(), savedCopy), JSON.stringify(store, null, 2));
    // Keep the current name if the backup doesn't carry one.
    Object.assign(store, next, next.profile ? {} : store.profile ? { profile: store.profile } : {});
    return { savedCopy };
  });
}

/** Restores the sample portfolio. The user's name is kept. */
export function resetStore(): Promise<Store> {
  return mutateStore((store) => {
    const profile = store.profile;
    const initial = JSON.parse(JSON.stringify(seed)) as Store;
    for (const key of Object.keys(store)) delete (store as unknown as Record<string, unknown>)[key];
    Object.assign(store, initial, profile ? { profile } : {});
    return store;
  });
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
