"use client";

import { useState, type FormEvent } from "react";

const OTHER = "__other__";

/**
 * A Classifications dropdown with "Other (type your own)…" at the bottom.
 * Picking it swaps in a small text box; a value that isn't in the list is
 * still shown as the current choice.
 */
export function ClassSelect({
  value,
  options,
  placeholder,
  label,
  onChange,
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const listed = options.some((o) => o.value === value);

  if (typing) {
    const save = (e: FormEvent) => {
      e.preventDefault();
      const v = text.trim();
      if (!v) return;
      onChange(v);
      setTyping(false);
    };
    return (
      <form onSubmit={save} className="flex gap-1.5">
        <input
          className="input h-8 min-w-0 flex-1"
          autoFocus
          maxLength={40}
          placeholder="Type your own…"
          aria-label={`${label}: your own`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setTyping(false)}
        />
        <button type="submit" className="btn btn-primary h-8 px-2.5" disabled={!text.trim()}>
          Save
        </button>
        <button type="button" className="btn btn-ghost h-8 px-2" onClick={() => setTyping(false)}>
          Cancel
        </button>
      </form>
    );
  }

  return (
    <select
      className="input h-8"
      value={value}
      aria-label={label}
      onChange={(e) => {
        if (e.target.value === OTHER) {
          setText(listed ? "" : value);
          setTyping(true);
        } else onChange(e.target.value);
      }}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      {value && !listed && <option value={value}>{value} (yours)</option>}
      <option value={OTHER}>Other (type your own)…</option>
    </select>
  );
}

/** For a fund type the user names themselves: name, main region, main sector. */
export function CustomFundForm({
  regions,
  sectors,
  onSave,
  onCancel,
}: {
  regions: readonly string[];
  sectors: readonly string[];
  onSave: (fund: { label: string; region: string; sector: string }) => void;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState("");
  const [region, setRegion] = useState("");
  const [sector, setSector] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (label.trim()) onSave({ label: label.trim(), region, sector });
      }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <input
        className="input h-8 min-w-[160px] flex-1"
        autoFocus
        maxLength={40}
        placeholder="Fund type name, e.g. Asia tech"
        aria-label="Fund type name"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <select className="input h-8 w-[150px]" value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Main region">
        <option value="">Main region…</option>
        {regions.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <select className="input h-8 w-[170px]" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Main sector">
        <option value="">Mixed sectors</option>
        {sectors.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn-primary h-8 px-2.5" disabled={!label.trim()}>
        Save
      </button>
      <button type="button" className="btn btn-ghost h-8 px-2" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
