"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BackupControls } from "./backup-controls";
import { usePortfolio } from "./data-context";
import { Celebration, WELCOME_MESSAGES } from "./celebration";
import { MilestoneCelebration } from "./milestone-celebration";
import { clearDemoName, DEMO_UI, useUserName } from "./use-name";
import { EditNameDialog, WelcomeScreen } from "./welcome";
import { useTransactionDialog } from "./transactions/transaction-dialog";
import {
  ChevronLeft,
  Close,
  Menu,
  NavAnalysis,
  NavDividends,
  NavEquity,
  NavBonds,
  NavHoldings,
  NavOverview,
  NavTransactions,
  Plus,
  Refresh,
} from "./ui/icons";
import { timeOfDay } from "@/lib/format";

const NAV = [
  {
    heading: "Portfolio",
    items: [
      { href: "/", label: "Overview", Icon: NavOverview },
      { href: "/analysis", label: "Analysis", Icon: NavAnalysis },
      { href: "/bonds", label: "Bonds", Icon: NavBonds },
      { href: "/holdings", label: "Stock holdings", Icon: NavHoldings },
      { href: "/dividends", label: "Dividends", Icon: NavDividends },
      { href: "/equity", label: "Employer equity", Icon: NavEquity },
    ],
  },
  {
    heading: "Records",
    items: [
      { href: "/transactions", label: "Transactions", Icon: NavTransactions },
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
    <Link href="/" className="tap group flex items-center gap-2.5 px-1">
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
      : `Live at ${market ? timeOfDay(market.asOf) : "—"}`;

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
      <p className="sidebar-optional mt-1.5 pl-[13px] text-[11px] text-ink-4">All values in SGD</p>
    </div>
  );
}

const COLLAPSE_KEY = "acorn:sidebar-collapsed";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { store, loading } = usePortfolio();
  const { name, ready: nameReady } = useUserName();
  const [editingName, setEditingName] = useState(false);
  // Set right after a new user enters their name on the welcome page. Lives
  // here (not in the welcome screen), because the welcome screen disappears
  // the moment the name is saved.
  const [welcomed, setWelcomed] = useState<string | null>(null);
  useEffect(() => {
    const onWelcomed = (e: Event) => {
      setWelcomed((e as CustomEvent<string>).detail);
      // On phones the welcome screen is often scrolled (the keyboard pushes
      // it up), and that offset carried into the dashboard. Close the
      // keyboard and start the dashboard at the top.
      (document.activeElement as HTMLElement | null)?.blur();
      const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      toTop();
      requestAnimationFrame(() => requestAnimationFrame(toTop));
      setTimeout(toTop, 350);
    };
    window.addEventListener("acorn:welcomed", onWelcomed);
    return () => window.removeEventListener("acorn:welcomed", onWelcomed);
  }, []);
  const welcomeCelebration = welcomed && (
    <Celebration
      name={welcomed}
      messages={WELCOME_MESSAGES}
      summary="Your portfolio, all in one place. Start by adding what you own."
      buttonLabel="Let’s go"
      onClose={() => setWelcomed(null)}
    />
  );
  const { openNew } = useTransactionDialog();
  const [navOpen, setNavOpen] = useState(false);
  // Desktop only: shrinks the sidebar to an icon strip. Remembered per browser.
  const [collapsed, setCollapsed] = useState(false);
  // Worked out in the browser so it follows your clock, not the server's.
  const [today, setToday] = useState("");

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage unavailable: start expanded */
    }
    setToday(new Date().toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "short", year: "numeric" }));
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, prev ? "0" : "1");
      } catch {
        /* not remembered, still works */
      }
      return !prev;
    });
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // A route change should close the drawer — otherwise the next page loads
  // in behind an overlay the visit never asked to open.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  // Design preview (development only): the welcome screen, saving nothing.
  if (process.env.NODE_ENV === "development" && pathname === "/preview/welcome") {
    return (
      <Suspense>
        <WelcomeScreen acorn={<PixelAcorn />} preview />
        {welcomeCelebration}
      </Suspense>
    );
  }

  // First visit: ask for a name before showing the dashboard.
  if (nameReady && !name) {
    return (
      <Suspense>
        <WelcomeScreen acorn={<PixelAcorn />} />
      </Suspense>
    );
  }

  // The icon strip only applies on desktop; the phone drawer is always full.
  const slim = collapsed && !navOpen;
  const hideWhenSlim = slim ? "lg:hidden" : "";

  return (
    <div className="flex min-h-screen">
      {welcomeCelebration}
      <MilestoneCelebration paused={Boolean(welcomed)} />
      {navOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
          onClick={() => setNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar fixed inset-y-0 left-0 z-40 flex h-screen w-[264px] shrink-0 flex-col [&>*]:shrink-0 overflow-y-auto overflow-x-hidden border-r border-line px-4 sidebar-pad transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:bottom-auto lg:left-auto lg:translate-x-0 ${
          slim ? "lg:w-[76px] lg:px-3" : ""
        } ${navOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Brand and collapse */}
        <div className={`flex items-center justify-between gap-2 ${slim ? "lg:flex-col lg:gap-4" : ""}`}>
          <Link href="/" className="group flex min-w-0 items-center gap-3 px-1 max-lg:min-h-11" title="Acorn">
            <PixelAcorn />
            <span className={`min-w-0 ${hideWhenSlim}`}>
              <span className="block text-[15px] font-semibold tracking-[-0.02em] text-ink">Acorn</span>
              <span className="block truncate text-[12px] text-[#8B8FA3]">Portfolio tracker</span>
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-square max-lg:!hidden"
            onClick={toggleCollapsed}
            aria-label={slim ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!slim}
            title={slim ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ChevronLeft className={`transition-transform duration-200 ${slim ? "rotate-180" : ""}`} />
          </button>
          <button type="button" className="sidebar-square lg:!hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">
            <Close />
          </button>
        </div>

        {/* Greeting */}
        <div className={`sidebar-greeting border-y border-line ${hideWhenSlim}`}>
          <p className="sidebar-greeting__name font-semibold leading-[1.12] tracking-[-0.03em] text-ink">
            Welcome back
            {name && (
              <>
                ,{" "}
                {/* The name itself is the way to change it: no extra icon to wrap. */}
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  // Extra padding on phones grows the tap area to 44px without moving the text.
                  className="cursor-pointer rounded-[4px] max-lg:py-[9px] underline decoration-transparent decoration-dotted decoration-2 underline-offset-[5px] transition-colors hover:decoration-ink-3 focus-visible:decoration-ink-3"
                  aria-label={`${name}. Change your name`}
                  title="Change your name"
                >
                  {name}
                </button>
              </>
            )}
          </p>
          <p className="sidebar-optional mt-2 min-h-[18px] text-[12.5px] text-[#8B8FA3]">{today}</p>
        </div>

        <button
          type="button"
          className={`btn btn-primary sidebar-gap w-full ${slim ? "lg:h-11 lg:px-0" : ""}`}
          onClick={() => openNew()}
          title="Add transaction"
          aria-label="Add transaction"
        >
          <Plus />
          <span className={hideWhenSlim}>Add transaction</span>
        </button>

        <nav className="sidebar-gap sidebar-nav flex flex-1 flex-col" aria-label="Main">
          {NAV.map((group) => (
            <div key={group.heading}>
              <p className={`sidebar-heading px-1 text-[13px] text-[#7E8296] ${hideWhenSlim}`}>{group.heading}</p>
              <ul className="flex flex-col gap-1">
                {group.items.map(({ href, label, Icon }) => {
                  const active = isActive(href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? "page" : undefined}
                        title={slim ? label : undefined}
                        className={`nav-item ${active ? "nav-item--active" : ""} ${slim ? "lg:justify-center lg:px-0" : ""}`}
                      >
                        <Icon />
                        <span className={`truncate ${hideWhenSlim}`}>{label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={`sidebar-gap sidebar-footer flex flex-col ${hideWhenSlim}`}>
          {!DEMO_UI && <BackupControls />}
          <MarketStatus />
        </div>
        <EditNameDialog open={editingName} onClose={() => setEditingName(false)} current={name ?? ""} />
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-bg px-4 py-3 lg:hidden">
          <Wordmark />
          <button
            type="button"
            className="btn btn-ghost h-11 w-11 px-0"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
          >
            <Menu />
          </button>
        </header>

        {DEMO_UI && (
          <p className="border-b border-line bg-accent/10 px-4 py-2 text-center text-[12.5px] text-ink-2">
            <span className="font-semibold text-ink">Demo:</span> sample data, and changes reset every hour.{" "}
            {/* Forgetting the name brings the landing page back, so a visitor
                can start the tour again (or hand it to someone else). */}
            <button
              type="button"
              onClick={() => {
                clearDemoName();
                router.push("/");
              }}
              className="font-medium text-accent underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
            >
              Back to the welcome page
            </button>
          </p>
        )}
        {/* Keyed by route so each page plays its entrance when you arrive. */}
        <div key={pathname} className="page-enter mx-auto max-w-[1180px] px-4 py-6 sm:px-6 sm:py-8 lg:px-9 lg:py-9">
          {children}
        </div>
      </main>
    </div>
  );
}
