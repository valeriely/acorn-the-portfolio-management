"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BackupControls } from "./backup-controls";
import { usePortfolio } from "./data-context";
import { useTransactionDialog } from "./transactions/transaction-dialog";
import { Close, Menu, Plus, Refresh } from "./ui/icons";
import { timeOfDay } from "@/lib/format";

const NAV = [
  {
    heading: "Portfolio",
    items: [
      { href: "/", label: "Overview" },
      { href: "/holdings", label: "Holdings" },
      { href: "/equity", label: "Employer equity" },
    ],
  },
  {
    heading: "Records",
    items: [
      { href: "/transactions", label: "Transactions" },
      { href: "/dividends", label: "Dividends" },
    ],
  },
];

/* Pixel-art acorn, drawn on a 10×11 grid. Each character is one pixel;
   "." is transparent. Edit the rows to redraw it. */
const ACORN_PIXELS = [
  ".....S....",
  "....SS....",
  "..CCCCCC..",
  ".CCdCCdCC.",
  "CCdCCCCdCC",
  "cccccccccc",
  ".hNNNNNNn.",
  ".NNeNNeNn.",
  ".NpNNNNpn.",
  "..NNNNNn..",
  "...NNnn...",
];

const ACORN_COLORS: Record<string, string> = {
  S: "#6b4423", // stem
  C: "#9a6332", // cap
  d: "#7a4a22", // cap texture
  c: "#6f4520", // cap rim
  N: "#e0a04a", // nut
  n: "#bf7f30", // nut shadow
  h: "#f5cf8a", // highlight
  e: "#3a2412", // eyes
  p: "#f29a9a", // blush
};

function PixelAcorn() {
  return (
    <svg
      width="20"
      height="22"
      viewBox="0 0 10 11"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="shrink-0 transition-transform group-hover:-rotate-6"
    >
      {ACORN_PIXELS.flatMap((row, y) =>
        [...row].map((key, x) =>
          key === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={ACORN_COLORS[key]} />,
        ),
      )}
    </svg>
  );
}

function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-2.5 px-1">
      <PixelAcorn />
      <span className="text-[13.5px] font-semibold tracking-[-0.022em] text-ink">Acorn</span>
    </Link>
  );
}

function MarketStatus() {
  const { market, snapshot, refreshing, refresh } = usePortfolio();
  const offline = snapshot?.offline ?? false;
  const stale = market ? Object.values(market.quotes).some((q) => q.stale) : false;

  const tone = offline ? "bg-neg" : stale ? "bg-s4" : "bg-pos";
  const label = offline
    ? "Last known prices"
    : stale
      ? "Some prices delayed"
      : `Live · ${market ? timeOfDay(market.asOf) : "—"}`;

  return (
    <div className="px-1">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-[5px] w-[5px] shrink-0 rounded-full ${tone}`} />
          <span className="truncate text-[11.5px] text-ink-3">{label}</span>
        </span>
        <button
          type="button"
          onClick={() => void refresh()}
          className="btn btn-ghost h-6 w-6 px-0"
          aria-label="Refresh prices"
          title="Refresh prices"
        >
          <Refresh className={refreshing ? "animate-spin" : ""} />
        </button>
      </div>
      <p className="mt-1.5 pl-[13px] text-[11px] text-ink-4">All values in SGD</p>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { openNew } = useTransactionDialog();
  const [navOpen, setNavOpen] = useState(false);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // A route change should close the drawer — otherwise the next page loads
  // in behind an overlay the visit never asked to open.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      {navOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
          onClick={() => setNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-[218px] shrink-0 flex-col gap-6 border-r border-line bg-bg px-4 py-5 transition-transform duration-200 lg:sticky lg:top-0 lg:bottom-auto lg:left-auto lg:translate-x-0 ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <Wordmark />
          <button
            type="button"
            className="btn btn-ghost h-7 w-7 px-0 lg:hidden"
            onClick={() => setNavOpen(false)}
            aria-label="Close menu"
          >
            <Close />
          </button>
        </div>

        <button type="button" className="btn btn-primary w-full" onClick={() => openNew()}>
          <Plus />
          New transaction
        </button>

        <nav className="flex flex-1 flex-col gap-6">
          {NAV.map((group) => (
            <div key={group.heading}>
              <p className="eyebrow mb-2 px-1">{group.heading}</p>
              <ul className="flex flex-col gap-px">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`flex h-[29px] items-center rounded-[6px] px-2 text-[12.5px] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transform-none ${
                          active
                            ? "bg-white/[0.055] font-medium text-ink"
                            : "text-ink-2 hover:translate-x-0.5 hover:bg-white/[0.028] hover:text-ink"
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <BackupControls />

        <MarketStatus />
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-bg px-4 py-3 lg:hidden">
          <Wordmark />
          <button
            type="button"
            className="btn btn-ghost h-8 w-8 px-0"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
          >
            <Menu />
          </button>
        </header>

        {/* Keyed by route so each page plays its entrance when you arrive. */}
        <div key={pathname} className="page-enter mx-auto max-w-[1180px] px-4 py-6 sm:px-6 sm:py-8 lg:px-9 lg:py-9">
          {children}
        </div>
      </main>
    </div>
  );
}
