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

const MESHES = {
  // Olive with teal streaks drifting in from the right, a teal-blue band below.
  lagoon: [
    "radial-gradient(50% 22% at 92% 8%, #5CB2A2 0%, transparent 76%)",
    "radial-gradient(70% 24% at 78% 44%, #58AAA2 0%, transparent 76%)",
    "radial-gradient(140% 30% at 40% 82%, #3E96AA 0%, transparent 76%)",
    "radial-gradient(120% 12% at 50% 102%, #8A6E3C 0%, transparent 75%)",
    "linear-gradient(180deg, #868E31, #848B30)",
  ],
  // Horizontal bands: green-olive, teal, warm olive-amber, teal, deep navy
  // teal at the bottom, with a touch of dusty rose in the corner.
  tide: [
    "radial-gradient(140% 16% at 50% 0%, #6E9A5A 0%, transparent 75%)",
    "radial-gradient(140% 24% at 50% 24%, #49A39E 0%, transparent 76%)",
    "radial-gradient(120% 18% at 62% 52%, #9C8A3E 0%, transparent 76%)",
    "radial-gradient(130% 22% at 45% 72%, #3E8E98 0%, transparent 76%)",
    "radial-gradient(26% 24% at 2% 102%, #B87A7C 0%, transparent 72%)",
    "linear-gradient(180deg, #5E9C7E 0%, #45A09C 22%, #8E8A42 48%, #3B8A94 68%, #234E66 100%)",
  ],
  // Pale lavender cloud, deep blue beneath, purple turning coral bottom-right.
  dusk: [
    "radial-gradient(48% 30% at 62% 26%, #BAC0D9 0%, transparent 72%)",
    "radial-gradient(30% 26% at 4% 96%, #B6BCD6 0%, transparent 72%)",
    "radial-gradient(60% 45% at 40% 72%, #4648D2 0%, transparent 75%)",
    "radial-gradient(45% 45% at 102% 102%, #C2686A 0%, transparent 72%)",
    "linear-gradient(200deg, #4A4DD6 0%, #5A4FC8 50%, #7A56B4 100%)",
  ],
  // Sage grey on top with an orange corner, red and pink below, deep rose at the bottom.
  blush: [
    "radial-gradient(45% 22% at 82% 4%, #D9573A 0%, transparent 72%)",
    "radial-gradient(80% 26% at 30% 50%, #D8463E 0%, transparent 72%)",
    "radial-gradient(55% 28% at 20% 80%, #E27C93 0%, transparent 72%)",
    "radial-gradient(50% 30% at 88% 66%, #D24A36 0%, transparent 72%)",
    "radial-gradient(120% 16% at 50% 102%, #8E3A44 0%, transparent 72%)",
    "linear-gradient(180deg, #A39C88 0%, #949A8C 30%, #C8564A 58%, #D9707E 85%, #96404A 100%)",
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
        mesh="lagoon"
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
        mesh="tide"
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
        mesh="dusk"
        hint={
          growth.putInSGD > 0 ? (
            <>
              {percent(growth.growthPct, { sign: true, decimals: 1 })} · every S$1 is now S$
              {(growth.grownToSGD / growth.putInSGD).toFixed(2)}
            </>
          ) : (
            "Nothing invested yet"
          )
        }
      >
        <Signed value={growth.growthSGD} />
      </StatCard>

      <StatCard
        label="Today"
        icon={icons.today}
        mesh="blush"
        hint={`${percent(totals.dayChangePct, { sign: true })} since yesterday's close`}
      >
        <Signed value={totals.dayChangeSGD} />
      </StatCard>
    </div>
  );
}
