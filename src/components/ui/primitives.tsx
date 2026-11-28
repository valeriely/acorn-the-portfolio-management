import type { ReactNode } from "react";
import { currencySymbol, money, percent } from "@/lib/format";

/* --------------------------------- surfaces -------------------------------- */

export function Panel({
  children,
  className = "",
  flush = false,
}: {
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return <section className={`panel ${flush ? "" : "p-5"} ${className}`}>{children}</section>;
}

export function PanelHeader({
  title,
  description,
  action,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`flex items-start justify-between gap-6 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium tracking-[-0.012em] text-ink">{title}</h2>
        {description && <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <h1 className="text-[21px] font-semibold tracking-[-0.03em] text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-ink-3">{description}</p>}
        {meta && <div className="mt-3">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

/* --------------------------------- figures --------------------------------- */

/**
 * The sign of a money or percentage figure is the whole point, so it is carried
 * three ways at once: the arithmetic sign, the word order, and only then colour.
 */
export function Delta({
  value,
  kind = "money",
  size = "sm",
  currency = "SGD",
  showZero = true,
  decimals,
}: {
  value: number;
  kind?: "money" | "percent";
  size?: "sm" | "md" | "lg" | "xl";
  currency?: string;
  showZero?: boolean;
  /** Fix the precision when the figure sits in a column that must line up. */
  decimals?: number;
}) {
  const flat = Math.abs(value) < 0.005;
  const tone = flat ? "text-ink-2" : value > 0 ? "text-pos" : "text-neg";
  const sizes = {
    sm: "text-[12.5px]",
    md: "text-[14px] font-medium",
    lg: "text-[17px] font-medium tracking-[-0.02em]",
    xl: "text-[24px] font-semibold tracking-[-0.028em]",
  } as const;

  if (flat && !showZero) return <span className="text-ink-3">—</span>;

  const text =
    kind === "percent"
      ? percent(value, { sign: true })
      : `${value < 0 ? "−" : "+"}${currencySymbol(currency)}${money(Math.abs(value), currency, {
          decimals: decimals ?? 2,
        })}`;

  return <span className={`tnum ${sizes[size]} ${tone}`}>{flat ? text.replace(/^[+−]/, "") : text}</span>;
}

/**
 * A row of figures separated by hairlines. Below the xl breakpoint it folds to
 * two columns; the rules are drawn by the row rather than by each cell, so the
 * dividers stay correct in both arrangements instead of leaving stray edges.
 */
export function StatRow({ columns, children }: { columns: 4 | 5; children: ReactNode }) {
  const wide = columns === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4";
  return (
    <section
      className={`panel grid grid-cols-2 ${wide} [&>*]:border-l [&>*]:border-t [&>*]:border-line [&>*:nth-child(-n+2)]:border-t-0 [&>*:nth-child(odd)]:border-l-0 xl:[&>*]:border-t-0 xl:[&>*]:border-l xl:[&>*:first-child]:border-l-0 xl:[&>*:nth-child(odd)]:border-l`}
    >
      {children}
    </section>
  );
}

export function StatCell({
  label,
  value,
  secondary,
  hint,
  className = "",
}: {
  label: string;
  value: ReactNode;
  secondary?: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="eyebrow">{label}</p>
      <p className="figure mt-2 text-[19px] font-medium text-ink">{value}</p>
      {secondary && <div className="mt-1.5 flex items-baseline gap-2">{secondary}</div>}
      {hint && <p className="mt-1.5 text-[11.5px] leading-snug text-ink-4">{hint}</p>}
    </div>
  );
}

/* ---------------------------------- labels --------------------------------- */

export function Ticker({ symbol, className = "" }: { symbol: string; className?: string }) {
  return (
    <span
      className={`mono inline-flex h-[19px] items-center rounded-[4px] border border-line-strong bg-white/[0.03] px-[5px] text-[11px] font-medium text-ink ${className}`}
    >
      {symbol}
    </span>
  );
}

export type TagTone =
  | "neutral"
  | "accent"
  | "muted"
  | "violet"
  | "blue"
  | "coral"
  | "orange"
  | "pink"
  | "green"
  | "amber"
  | "teal";

export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: TagTone;
}) {
  const tones: Record<TagTone, string> = {
    neutral: "border-line-strong text-ink-2",
    accent: "border-accent/35 text-accent",
    muted: "border-line text-ink-3",
    violet: "border-s7/40 bg-s7/10 text-s7",
    blue: "border-s1/40 bg-s1/10 text-s1",
    coral: "border-s8/40 bg-s8/10 text-s8",
    orange: "border-s2/45 bg-s2/10 text-s2",
    pink: "border-s5/40 bg-s5/10 text-s5",
    green: "border-s6/45 bg-s6/10 text-[#3fae4a]",
    amber: "border-s4/40 bg-s4/10 text-s4",
    teal: "border-s3/45 bg-s3/10 text-[#2bb889]",
  };
  return (
    <span className={`pill border ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function KeyValue({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-[7px]">
      <dt className="text-[12px] text-ink-3">{label}</dt>
      <dd className={`text-[12.5px] text-ink ${mono ? "mono" : "tnum"}`}>{value}</dd>
    </div>
  );
}

/* ---------------------------------- states --------------------------------- */

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <p className="text-[13px] font-medium text-ink-2">{title}</p>
      {description && <p className="mt-1.5 max-w-[46ch] text-[12.5px] leading-relaxed text-ink-4">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-white/[0.045] ${className}`} />;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ key: T; label: string }>;
  value: T;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          data-active={option.key === value}
          aria-pressed={option.key === value}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
