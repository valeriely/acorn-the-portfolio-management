/* A deliberately small icon set. Icons here exist only where a word would be
   slower to read than a shape: disclosure, dismissal, and state. */

type Props = { className?: string };

const base = "shrink-0";

export const ChevronRight = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ChevronDown = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Plus = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const Close = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const Check = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Warning = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M8 2.8l5.4 9.4H2.6L8 2.8z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M8 6.4v2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="8" cy="10.8" r="0.75" fill="currentColor" />
  </svg>
);

export const Pencil = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M10.6 2.9l2.5 2.5-7.2 7.2-3.1.6.6-3.1 7.2-7.2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

export const Trash = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M3 5h10M6.5 5V3.6h3V5M4.4 5l.6 7.4h6l.6-7.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ArrowUpRight = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M5 11L11 5M11 5H6.4M11 5v4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Refresh = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M13 8a5 5 0 1 1-1.7-3.8M13 2.6V5.4h-2.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Download = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M8 2.5v7.5M4.8 7L8 10.2 11.2 7M3 13h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Upload = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M8 10.5V3M4.8 6.2L8 3l3.2 3.2M3 13h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Menu =({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="15" height="15" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const Search = ({ className = "" }: Props) => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" className={`${base} ${className}`} aria-hidden="true">
    <circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.4" />
    <path d="M10.2 10.2L13.5 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);
