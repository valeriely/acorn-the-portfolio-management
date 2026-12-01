import type { ReactNode } from "react";
import { currencySymbol, money, percent } from "@/lib/format";
import { Plus } from "./icons";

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
  return <section className={`panel rounded-2xl ${flush ? "" : "p-6"} ${className}`}>{children}</section>;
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
        {/* The card title used across the app: 15px semibold, grey line under it. */}
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function PageHeader({
  title,
  titleAside,
  description,
  actions,
  meta,
  className = "mb-6",
}: {
  title: ReactNode;
  /** Beside the title, e.g. a view switch (Bonds, Insights). */
  titleAside?: ReactNode;
  description?: ReactNode;
  /** On the right, level with the description. Use PrimaryAction / SecondaryAction. */
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    // The Employer equity header is the standard every page follows.
    // Title and description on the left; actions on the right, centred against
    // both. A long description wraps rather than pushing the actions down.
    <header className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-4 ${className}`}>
      <div className="min-w-0 flex-1 basis-[420px]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] text-ink">{title}</h1>
          {titleAside}
        </div>
        {/* One short sentence, kept on one line where there's room. */}
        {description && <p className="description mt-2.5 max-w-[78ch]">{description}</p>}
        {meta && <div className="mt-3">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A page's main action: "+ Add transaction". Same look on every page. */
export function PrimaryAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-primary max-sm:h-11" onClick={onClick}>
      <Plus />
      {children}
    </button>
  );
}

/** A page's second action, beside the primary one: outlined, no icon. */
export function SecondaryAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="btn max-sm:h-11" onClick={onClick}>
      {children}
    </button>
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

/* ----------------------- page sections (Employer equity style) ----------------------- */

/** A heading above a group of panels: "Still vesting · 3 grants". */
export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-[17px] font-semibold text-ink">{children}</h2>
      {action}
    </div>
  );
}

/** A headline figure in a summary panel: colour key, label, value, note. */
export function SummaryStat({
  label,
  value,
  note,
  color,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** The matching segment's colour, when the panel has a bar. */
  color?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-[13px] text-ink-2">
        {color && <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />}
        {label}
      </p>
      <p className="tnum mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-ink">{value}</p>
      {note && <p className="tnum mt-0.5 text-[13px] text-ink-2">{note}</p>}
    </div>
  );
}

/* ---------------------------------- labels --------------------------------- */

/** Marks a holding that includes employer shares (RSUs). */
export function RsuTag() {
  return <span className="pill shrink-0 border border-accent/30 text-[11px] text-accent">RSU</span>;
}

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
