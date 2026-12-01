/* ---------------------------------------------------------------------------
   Bond lookup service: validates the ISIN, picks the provider, applies the
   timeout and caches what comes back. Server-side only (the API route uses
   it), so provider keys stay private and the browser never meets CORS.
--------------------------------------------------------------------------- */

import { isValidIsin, normalizeIsin } from "./isin.ts";
import { providerFor, type BondLookupProvider, type BondTerms } from "./providers.ts";

export type LookupResult =
  | { status: "found"; terms: BondTerms }
  | { status: "not_found" }
  /** The provider couldn't be reached or answered strangely. Never cached. */
  | { status: "error" }
  | { status: "invalid" };

export const LOOKUP_TIMEOUT_MS = 8_000;
/** Bond terms almost never change. */
const FOUND_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A new issue may appear soon, so a miss is remembered only briefly. */
const NOT_FOUND_TTL_MS = 60 * 60 * 1000;

interface Options {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  /** Override the provider choice (tests). */
  provider?: (isin: string) => BondLookupProvider;
  now?: () => number;
  apiKey?: string;
}

export function createBondLookup(options: Options = {}) {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? LOOKUP_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  const pick = options.provider ?? ((isin: string) => providerFor(isin, options.apiKey));
  const cache = new Map<string, { result: LookupResult; expires: number }>();

  return async function lookup(raw: string): Promise<LookupResult> {
    const isin = normalizeIsin(raw);
    if (!isValidIsin(isin)) return { status: "invalid" };

    const hit = cache.get(isin);
    if (hit && hit.expires > now()) return hit.result;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Lookup timed out"));
      }, timeoutMs);
    });

    let result: LookupResult;
    try {
      const terms = await Promise.race([pick(isin).lookup(isin, fetchFn, controller.signal), timeout]);
      result = terms ? { status: "found", terms } : { status: "not_found" };
    } catch {
      return { status: "error" };
    } finally {
      clearTimeout(timer);
    }
    cache.set(isin, { result, expires: now() + (result.status === "found" ? FOUND_TTL_MS : NOT_FOUND_TTL_MS) });
    return result;
  };
}
