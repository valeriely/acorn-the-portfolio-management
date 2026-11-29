"use client";

import type { ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { Skeleton } from "@/components/ui/primitives";
import { money, percent, timeOfDay } from "@/lib/format";

/* ---------------------------------------------------------------------------
   The four headline answers, each in its own card: what it's worth, what you
   put in, how much it has grown, and what happened today. Each card has a
   grainy gradient fill taken from a reference picture. Gains and losses are
   shown in white with their sign, since green and red don't read on colour.
--------------------------------------------------------------------------- */

const ICON = "h-[18px] w-[18px] text-white/85";

const icons = {
  wallet: (
    <svg viewBox="0 0 20 20" fill="none" className={ICON} aria-hidden="true">
      <path d="M3.5 6.5h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-9.5a1 1 0 0 1 1-1h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 11h3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  seed: (
    <svg viewBox="0 0 20 20" fill="none" className={ICON} aria-hidden="true">
      <path d="M10 17V9.5M10 9.5C10 6 7.5 4 4 4c0 3.5 2.5 5.5 6 5.5zM10 12c0-3 2.2-5 5.5-5 0 3-2.2 5-5.5 5z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  growth: (
    <svg viewBox="0 0 20 20" fill="none" className={ICON} aria-hidden="true">
      <path d="M3 14l4.5-4.5 3 3L17 6M12.5 6H17v4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  today: (
    <svg viewBox="0 0 20 20" fill="none" className={ICON} aria-hidden="true">
      <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10 6.5V10l2.5 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

/* Grainy fills drawn only from the Tidal palette, designed as ONE strip cut
   into four: each card's right edge is the next card's left edge colour, and
   all four sit at a similar brightness, so the row reads as a single flow —
   Deep Current → Lagoon Teal → Sea Glass → Fern → olive → teal → back to blue.
   The soft clouds sit inside each card, away from the edges, so the joins
   stay clean. */
const MESHES = {
  // Deep Current → Electric Tide → Lagoon Teal, Cyan Glow above.
  current: [
    "radial-gradient(45% 45% at 65% 12%, #57C0D0 0%, transparent 72%)",
    "radial-gradient(50% 55% at 35% 75%, #1C3FB4 0%, transparent 74%)",
    "linear-gradient(100deg, #1B3C8A 0%, #2A4FA8 45%, #2B8A9A 100%)",
  ],
  // Lagoon Teal → Sea Glass → Fern.
  sea: [
    "radial-gradient(50% 45% at 50% 18%, #4FB4A8 0%, transparent 72%)",
    "radial-gradient(55% 50% at 45% 85%, #2B8A9A 0%, transparent 74%)",
    "linear-gradient(100deg, #2B8A9A 0%, #3FA8A0 45%, #5E8A40 100%)",
  ],
  // Fern → olive green, a Sea Glass glint.
  fern: [
    "radial-gradient(45% 40% at 60% 14%, #8E9450 0%, transparent 72%)",
    "radial-gradient(55% 45% at 40% 82%, #4F7A3C 0%, transparent 74%)",
    "linear-gradient(100deg, #5E8A40 0%, #6F8A3A 45%, #4F6E3C 100%)",
  ],
  // olive green → Lagoon Teal → Deep Current, closing the loop.
  pool: [
    "radial-gradient(45% 40% at 40% 14%, #3FA8A0 0%, transparent 72%)",
    "radial-gradient(50% 50% at 62% 82%, #1C3FB4 0%, transparent 74%)",
    "linear-gradient(100deg, #4F6E3C 0%, #2F6E6C 48%, #1B3C8A 100%)",
  ],
} as const;

/** A gain or loss on a colourful card: white, carried by its sign. */
function Signed({ value }: { value: number }) {
  const flat = Math.abs(value) < 0.005;
  return (
    <span className="tnum">
      {flat ? "" : value > 0 ? "+" : "−"}S$ {money(Math.abs(value), "SGD")}
    </span>
  );
}

function StatCard({
  label,
  icon,
  mesh,
  children,
  hint,
}: {
  label: string;
  icon: ReactNode;
  mesh: keyof typeof MESHES;
  children: ReactNode;
  hint: ReactNode;
}) {
  return (
    <div className="mesh-card flex min-w-0 flex-col rounded-2xl p-5 text-white shadow-[0_14px_30px_-18px_rgba(0,0,0,0.9)] transition-transform duration-200 ease-out hover:-translate-y-0.5 motion-reduce:transform-none">
      <span aria-hidden="true" className="mesh-card__fill" style={{ background: MESHES[mesh].join(", ") }} />
      <span aria-hidden="true" className="mesh-card__scrim" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12.5px] font-medium text-white/90">{label}</p>
        {icon}
      </div>
      <div className="figure mt-2.5 text-[24px] font-semibold leading-tight">{children}</div>
      <div className="mt-2 text-[12px] leading-snug text-white/90">{hint}</div>
    </div>
  );
}

export function StatCards() {
  const { snapshot, market, loading } = usePortfolio();

  if (loading || !snapshot) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-line bg-panel p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-4 h-7 w-36" />
            <Skeleton className="mt-3 h-3 w-28" />
          </div>
        ))}
      </div>
    );
  }

  const { totals, growth, holdings } = snapshot;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total value"
        icon={icons.wallet}
        mesh="current"
        hint={
          snapshot.offline
            ? "Showing the last prices retrieved"
            : `${holdings.length} holding${holdings.length === 1 ? "" : "s"} · priced at ${market ? timeOfDay(market.asOf) : "—"}`
        }
      >
        S$ {money(totals.marketValueSGD, "SGD")}
      </StatCard>

      <StatCard
        label="You put in"
        icon={icons.seed}
        mesh="sea"
        hint={
          growth.fromEmployerSGD > 0.5
            ? `S$ ${money(growth.cashInSGD, "SGD", { decimals: 0 })} yours · S$ ${money(growth.fromEmployerSGD, "SGD", { decimals: 0 })} employer shares`
            : "Everything you paid, including fees"
        }
      >
        S$ {money(growth.putInSGD, "SGD")}
      </StatCard>

      <StatCard
        label="Grown by"
        icon={icons.growth}
        mesh="fern"
        hint={
          growth.putInSGD > 0 ? (
            <>
              <Signed value={growth.growthSGD} /> · every S$1 is now S$
              {(growth.grownToSGD / growth.putInSGD).toFixed(2)}
            </>
          ) : (
            "Nothing invested yet"
          )
        }
      >
        <span className="tnum">{percent(growth.growthPct, { sign: true, decimals: 2 })}</span>
      </StatCard>

      <StatCard
        label="Today"
        icon={icons.today}
        mesh="pool"
        hint={`${percent(totals.dayChangePct, { sign: true })} since yesterday's close`}
      >
        <Signed value={totals.dayChangeSGD} />
      </StatCard>
    </div>
  );
}
