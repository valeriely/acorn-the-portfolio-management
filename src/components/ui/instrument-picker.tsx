"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Instrument } from "@/lib/types";
import { Search } from "./icons";

/* ---------------------------------------------------------------------------
   Instrument picker: a search box instead of a long dropdown. Type a ticker,
   company name or exchange and matching instruments appear, best first.
   ↑/↓ to move, Enter to pick, Esc to close and keep the previous choice.
--------------------------------------------------------------------------- */

function rank(instrument: Instrument, query: string): number {
  const q = query.toLowerCase();
  const ticker = instrument.ticker.toLowerCase();
  const name = instrument.name.toLowerCase();
  if (ticker === q) return 0;
  if (ticker.startsWith(q)) return 1;
  if (name.split(/[\s.,&()-]+/).some((word) => word.startsWith(q))) return 2;
  if (ticker.includes(q)) return 3;
  if (name.includes(q)) return 4;
  if (instrument.exchange.toLowerCase().includes(q) || instrument.currency.toLowerCase() === q) return 5;
  return -1;
}

/** Wraps the part of `text` that matches the query in a highlight. */
function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[2px] bg-accent/25 text-ink">{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

const label = (i: Instrument) => `${i.ticker} — ${i.name}`;

export function InstrumentPicker({
  instruments,
  value,
  onChange,
  onAddNew,
  placeholder = "Search ticker or company…",
}: {
  instruments: Instrument[];
  value: string;
  onChange: (id: string) => void;
  /** Offered when nothing matches. */
  onAddNew?: () => void;
  placeholder?: string;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = instruments.find((i) => i.id === value);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return instruments;
    return instruments
      .map((instrument, index) => ({ instrument, index, score: rank(instrument, q) }))
      .filter((r) => r.score >= 0)
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((r) => r.instrument);
  }, [instruments, query]);

  // Keep the highlighted suggestion in view while arrowing through.
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (instrument: Instrument) => {
    onChange(instrument.id);
    setQuery("");
    setOpen(false);
  };

  const close = () => {
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (event.key === "Enter") {
      if (open && results[active]) {
        event.preventDefault();
        choose(results[active]);
      }
    } else if (event.key === "Escape" && open) {
      // Close the list only — not the dialog around it. The dialog listens on
      // the document, the same node React handles events on, so the native
      // event has to be stopped there too.
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      close();
    }
  };

  // While typing, the box shows what's typed; otherwise the current choice.
  const shown = open ? query : selected ? label(selected) : "";

  return (
    <div className="relative min-w-0 flex-1">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
        <Search />
      </span>
      <input
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        className="input truncate pl-8"
        placeholder={selected ? label(selected) : placeholder}
        value={shown}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onClick={() => {
          if (!open) {
            setActive(Math.max(0, results.findIndex((i) => i.id === value)));
            setOpen(true);
          }
        }}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={close}
        onKeyDown={onKeyDown}
        autoComplete="off"
        spellCheck={false}
      />

      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          className="scale-in absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-[280px] overflow-y-auto rounded-lg border border-line-strong bg-overlay p-1 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85)]"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-[12.5px] text-ink-3">
              No match for “{query.trim()}”.
              {onAddNew && (
                <button
                  type="button"
                  className="ml-1 text-accent hover:underline"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    close();
                    onAddNew();
                  }}
                >
                  Add it as a new instrument
                </button>
              )}
            </li>
          ) : (
            results.map((instrument, index) => (
              <li
                key={instrument.id}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={index === active}
                // Keep focus in the box so blur doesn't close before the click.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(instrument)}
                onMouseMove={() => setActive(index)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] ${
                  index === active ? "bg-white/[0.07]" : ""
                }`}
              >
                <span className="mono inline-flex h-[19px] min-w-[44px] shrink-0 items-center justify-center rounded-[4px] border border-line-strong bg-white/[0.03] px-[5px] text-[11px] font-medium text-ink">
                  <Highlight text={instrument.ticker} query={query} />
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-2">
                  <Highlight text={instrument.name} query={query} />
                </span>
                <span className="shrink-0 text-[11px] text-ink-4">
                  {instrument.exchange} · {instrument.currency}
                </span>
                {instrument.id === value && <span className="shrink-0 text-accent">✓</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
