"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAction } from "@/components/data-context";
import { Field, FormGrid } from "@/components/ui/form";
import { Search } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import type { Currency, Instrument } from "@/lib/types";

interface LookupResult {
  symbol: string;
  ticker: string;
  name: string;
  exchange: string;
  kind: "stock" | "etf";
}

const CURRENCIES: Currency[] = ["SGD", "USD", "HKD", "EUR", "GBP", "JPY", "AUD"];

const blank = {
  ticker: "",
  quoteSymbol: "",
  name: "",
  exchange: "",
  currency: "USD",
  kind: "stock",
};

export function InstrumentDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (instrument: Instrument) => void;
}) {
  const { run, pending } = useAction();
  const [form, setForm] = useState({ ...blank });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LookupResult[]>([]);
  const [searching, setSearching] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      setForm({ ...blank });
      setQuery("");
      setResults([]);
    }
  }, [open]);

  // Symbol search is debounced: one request after typing settles, not one per key.
  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    debounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/lookup?q=${encodeURIComponent(term)}`);
        const json = await res.json();
        setResults(json.results ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query]);

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const pick = async (result: LookupResult) => {
    setForm((prev) => ({
      ...prev,
      ticker: result.ticker,
      quoteSymbol: result.symbol,
      name: result.name,
      exchange: result.exchange,
      kind: result.kind,
    }));
    setResults([]);
    setQuery("");

    // Take the trading currency from the quote itself rather than inferring it
    // from the exchange suffix, which gets dual-listed tickers wrong.
    try {
      const res = await fetch(`/api/symbol?symbol=${encodeURIComponent(result.symbol)}`);
      const meta = await res.json();
      if (meta?.found) {
        setForm((prev) => ({
          ...prev,
          currency: meta.currency ?? prev.currency,
          exchange: meta.exchange ?? prev.exchange,
          kind: meta.kind ?? prev.kind,
        }));
      }
    } catch {
      /* the fields are editable; a failed lookup is not a dead end */
    }
  };

  const ready = useMemo(
    () => Boolean(form.ticker && form.name && form.exchange && form.currency),
    [form],
  );

  const submit = async () => {
    const created = await run(
      async (send) => {
        const instrument = await send<Instrument>("/api/instruments", "POST", {
          ...form,
          quoteSymbol: form.quoteSymbol || form.ticker,
        });
        onCreated?.(instrument);
        return instrument;
      },
      { success: `${form.ticker.toUpperCase()} added` },
    );
    if (created) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add an instrument"
      description="Search for a listing to pull in its name, exchange and quote symbol, or fill the details in by hand."
      width={580}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={!ready || pending}>
            {pending ? "Adding…" : "Add instrument"}
          </button>
        </>
      }
    >
      <div className="relative mb-5">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
          <Search />
        </span>
        <input
          className="input pl-8"
          placeholder="Search by name or ticker — e.g. Tencent, VWRA, D05"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
        {(results.length > 0 || (searching && query.trim().length >= 2)) && (
          <ul className="absolute left-0 right-0 top-[36px] z-10 overflow-hidden rounded-lg border border-line-strong bg-overlay py-1 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.8)]">
            {searching && results.length === 0 && (
              <li className="px-3 py-2 text-[12px] text-ink-4">Searching…</li>
            )}
            {results.map((result) => (
              <li key={result.symbol}>
                <button
                  type="button"
                  onClick={() => void pick(result)}
                  className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition-colors hover:bg-white/[0.045]"
                >
                  <span className="min-w-0">
                    <span className="mono text-[11.5px] text-ink">{result.symbol}</span>
                    <span className="ml-2 truncate text-[12px] text-ink-2">{result.name}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-4">{result.exchange}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FormGrid>
        <Field label="Ticker">
          <input className="input" value={form.ticker} onChange={(e) => set("ticker", e.target.value.toUpperCase())} />
        </Field>
        <Field label="Quote symbol" hint="Exchange-qualified symbol used to pull prices.">
          <input
            className="input"
            placeholder={form.ticker || "NVDA"}
            value={form.quoteSymbol}
            onChange={(e) => set("quoteSymbol", e.target.value)}
          />
        </Field>
        <Field label="Name" span={2}>
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Exchange">
          <input className="input" placeholder="NasdaqGS" value={form.exchange} onChange={(e) => set("exchange", e.target.value)} />
        </Field>
        <Field label="Trading currency">
          <select className="input" value={form.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Asset type">
          <select className="input" value={form.kind} onChange={(e) => set("kind", e.target.value)}>
            <option value="stock">Stock</option>
            <option value="etf">ETF</option>
          </select>
        </Field>
      </FormGrid>
    </Modal>
  );
}
