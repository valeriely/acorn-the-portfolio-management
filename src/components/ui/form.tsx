"use client";

import type { ReactNode } from "react";

export function Field({
  label,
  hint,
  error,
  children,
  span = 1,
  id,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  span?: 1 | 2 | 3;
  /**
   * The input's id. With it, the label points at the input, and the hint and
   * error get ids (`<id>-hint`, `<id>-error`) for the input's
   * aria-describedby; the error sits in a live region so it is announced.
   */
  id?: string;
}) {
  // Single column on phones; the requested span applies from `sm` up.
  const spans = { 1: "col-span-1", 2: "col-span-1 sm:col-span-2", 3: "col-span-1 sm:col-span-3" } as const;
  if (id) {
    return (
      <div className={`min-w-0 ${spans[span]}`}>
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {children}
        <div id={`${id}-error`} aria-live="polite">
          {error && <p className="mt-1.5 text-[12px] text-neg">{error}</p>}
        </div>
        {!error && hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-[12px] leading-snug text-ink-2">
            {hint}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className={`min-w-0 ${spans[span]}`}>
      <label className="field-label">{label}</label>
      {children}
      {error ? (
        <p className="mt-1.5 text-[11.5px] text-neg">{error}</p>
      ) : (
        hint && <p className="mt-1.5 text-[11.5px] leading-snug text-ink-4">{hint}</p>
      )}
    </div>
  );
}

/** aria-describedby for an input inside a `Field` with that id. */
export function describedBy(id: string, { error, hint }: { error?: string; hint?: unknown }) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined;
}

export function FormGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 }) {
  return <div className={`grid gap-x-4 gap-y-4 ${columns === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"}`}>{children}</div>;
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="eyebrow mb-3.5">{title}</p>
      {children}
    </div>
  );
}

export function FormDivider() {
  return <div className="my-6 border-t border-line" />;
}
