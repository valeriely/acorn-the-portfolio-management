"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Holding, Instrument, MarketData, Snapshot, Store } from "@/lib/types";
import { useToast } from "./ui/toast";

interface PortfolioPayload {
  store: Store;
  market: MarketData;
  snapshot: Snapshot;
}

interface PortfolioContextValue {
  store: Store | null;
  market: MarketData | null;
  snapshot: Snapshot | null;
  loading: boolean;
  /** A refresh over existing data — charts hold their last render instead of flashing. */
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  send: <T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown) => Promise<T>;
  instrument: (id: string) => Instrument | undefined;
  holding: (id: string) => Holding | undefined;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<PortfolioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      const res = await fetch("/api/portfolio", { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not load your portfolio");
      setData((await res.json()) as PortfolioPayload);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your portfolio");
    } finally {
      inFlight.current = false;
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Quotes move during market hours; a quiet two-minute poll keeps the page
  // current without ever interrupting what the person is reading.
  useEffect(() => {
    const id = setInterval(() => void refresh(), 120_000);
    return () => clearInterval(id);
  }, [refresh]);

  const send = useCallback(
    async <T,>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<T> => {
      const res = await fetch(path, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error ?? "That didn't work. Please try again.");
      await refresh();
      return payload as T;
    },
    [refresh],
  );

  const value = useMemo<PortfolioContextValue>(
    () => ({
      store: data?.store ?? null,
      market: data?.market ?? null,
      snapshot: data?.snapshot ?? null,
      loading,
      refreshing,
      error,
      refresh,
      send,
      instrument: (id) => data?.store.instruments.find((i) => i.id === id),
      holding: (id) => data?.snapshot.holdings.find((h) => h.instrument.id === id),
    }),
    [data, loading, refreshing, error, refresh, send],
  );

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error("usePortfolio must be used inside PortfolioProvider");
  return ctx;
}

/** Wraps a mutation with toast feedback and a pending flag, so no page repeats it. */
export function useAction() {
  const { send } = usePortfolio();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async (
      fn: (send: PortfolioContextValue["send"]) => Promise<unknown>,
      options: { success?: string } = {},
    ): Promise<boolean> => {
      setPending(true);
      try {
        await fn(send);
        if (options.success) toast.success(options.success);
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "That didn't work. Please try again.");
        return false;
      } finally {
        setPending(false);
      }
    },
    [send, toast],
  );

  return { run, pending };
}
