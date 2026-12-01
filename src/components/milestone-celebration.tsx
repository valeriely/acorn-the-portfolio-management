"use client";

import { useEffect, useState } from "react";
import { Celebration, MILESTONE_MESSAGES } from "./celebration";
import { usePortfolio } from "./data-context";
import { money } from "@/lib/format";

/* ---------------------------------------------------------------------------
   Celebrates when the portfolio's total value (the Overview's "Total value")
   first passes S$50k, S$100k, S$150k… Each milestone shows once: the highest
   one reached is remembered, so a dip and recovery doesn't repeat it.
--------------------------------------------------------------------------- */

const STEP = 50_000;
const KEY = "acorn:milestone";

export function MilestoneCelebration({ paused }: { paused?: boolean }) {
  const { snapshot } = usePortfolio();
  const [reached, setReached] = useState<number | null>(null);
  const value = snapshot?.totals.marketValueSGD ?? 0;
  const milestone = Math.floor(value / STEP) * STEP;

  useEffect(() => {
    if (!snapshot || paused || milestone < STEP) return;
    let best: number | null = null;
    try {
      const saved = localStorage.getItem(KEY);
      best = saved === null ? null : Number(saved);
      localStorage.setItem(KEY, String(Math.max(best ?? 0, milestone)));
    } catch {
      return; // can't remember which ones were shown: stay quiet
    }
    // First time we see this portfolio: note where it stands, no party for
    // milestones passed before this feature existed.
    if (best === null) return;
    if (milestone > best) setReached(milestone);
  }, [snapshot, paused, milestone]);

  if (reached === null) return null;
  const label = `S$${reached >= 1_000_000 ? `${+(reached / 1_000_000).toFixed(2)}M` : `${reached / 1000}k`}`;
  return (
    <Celebration
      summary={`Your portfolio just passed ${label}. It's worth S$${money(value, "SGD", { decimals: 0 })} today.`}
      messages={MILESTONE_MESSAGES}
      name={label}
      onClose={() => setReached(null)}
    />
  );
}
