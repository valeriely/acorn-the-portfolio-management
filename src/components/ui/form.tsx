"use client";

import type { ReactNode } from "react";

export function Field({
  label,
  hint,
  error,
  children,
  span = 1,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  span?: 1 | 2 | 3;
}) {
  const spans = { 1: "col-span-1", 2: "col-span-2", 3: "col-span-3" } as const;
  return (
    <div className={spans[span]}>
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

export function FormGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 }) {
  return <div className={`grid gap-x-4 gap-y-4 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}>{children}</div>;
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
