"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/* ---------------------------------------------------------------------------
   Full-screen celebration, shown after a new purchase is saved. The screen
   dims, the acorn bounces, Tidal-coloured confetti falls, and a "Keep going"
   button (or Esc, or a click outside) closes it. Reduce Motion: no movement.
--------------------------------------------------------------------------- */

/** For a new purchase. */
export const BUY_MESSAGES = [
  "One step closer to your FIRE goals!",
  "Another acorn in the stash.",
  "Future you says thanks.",
  "Small steps, big forest.",
];
/** For a new RSU grant: a little cheekier. */
export const GRANT_MESSAGES = [
  "Ok teacher\u2019s pet, let\u2019s go!",
  "Look at you, getting paid in shares.",
  "The boss likes you. We can tell.",
  "Free shares? Don\u2019t mind if we do.",
  "Golden handcuffs, but make them shiny.",
];
/** When dividends first cover the goal. */
export const GOAL_MESSAGES = [
  "You did it! Your dividends hit the goal.",
  "Goal reached. Your money is paying you now.",
  "Your acorns are paying you back. Goal smashed!",
  "Passive income: unlocked.",
  "Look at that. Money doing the work for once.",
];
/** When the portfolio first passes a milestone. {name} is the amount, e.g. S$100k. */
export const MILESTONE_MESSAGES = [
  "{name}! Look how far you've come.",
  "Hello, {name}. Nice to meet you.",
  "{name} and counting.",
  "Another milestone: {name}!",
  "The stash just hit {name}.",
];
/** For a new bond. */
export const BOND_MESSAGES = [
  "A bond! Steady wins the race.",
  "Locked in. Interest, on its way.",
  "Safe and sound. Nice one.",
  "Another acorn buried for later.",
  "Your future self just got a payday.",
];
/** After someone enters their name on the welcome page. {name} is replaced. */
export const WELCOME_MESSAGES = [
  "Welcome, {name}! Let\u2019s grow that stash.",
  "Hi {name}. The acorns have been expecting you.",
  "{name}, meet your money. Money, meet {name}.",
  "Welcome aboard, {name}. Squirrel mode: activated.",
  "Nice to meet you, {name}. Let\u2019s plant some acorns.",
];
const rotation = new Map<string[], number>();

const TIDAL = ["#57C0D0", "#3FA8A0", "#2B8A9A", "#1C3FB4", "#6F8A3A", "#9C9A6A"];

const ROWS = [".....S....", "....SS....", "..CCCCCC..", ".CCdCCdCC.", "CCdCCCCdCC", "cccccccccc", ".hNNNNNNn.", ".NNeNNeNn.", ".NpNNNNpn.", "..NNNNNn..", "...NNnn..."];
const COL: Record<string, string> = { S: "#6b4423", C: "#9a6332", d: "#7a4a22", c: "#6f4520", N: "#e0a04a", n: "#bf7f30", h: "#f5cf8a", e: "#3a2412", p: "#f29a9a" };

export function Celebration({
  summary,
  onClose,
  messages = BUY_MESSAGES,
  name,
  buttonLabel = "Keep going",
}: {
  summary: string;
  onClose: () => void;
  messages?: string[];
  /** Fills {name} in the message. */
  name?: string;
  buttonLabel?: string;
}) {
  // Pick the message once per celebration, rotating through its list.
  const [message] = useState(() => {
    const i = rotation.get(messages) ?? Math.floor(Math.random() * messages.length);
    rotation.set(messages, i + 1);
    return messages[i % messages.length].replaceAll("{name}", name ?? "");
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 px-6 backdrop-blur-[3px] fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={message}
      onClick={onClose}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {Array.from({ length: 70 }, (_, i) => (
          <span
            key={i}
            className="cel-confetti"
            style={{
              left: `${(i * 97) % 100}%`,
              background: TIDAL[i % TIDAL.length],
              animationDelay: `${(i % 12) * 70}ms`,
              ["--dx" as string]: `${((i * 53) % 160) - 80}px`,
              ["--rot" as string]: `${(i * 47) % 360}deg`,
            }}
          />
        ))}
      </div>
      <div className="cel-pop relative text-center" onClick={(e) => e.stopPropagation()}>
        <div className="cel-bounce mx-auto w-fit" aria-hidden="true">
          <svg viewBox="0 0 10 11" width="84" height="92" shapeRendering="crispEdges">
            {ROWS.flatMap((r, y) =>
              [...r].map((k, x) => (k === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COL[k]} />)),
            )}
          </svg>
        </div>
        <p className="mt-6 text-[36px] font-semibold leading-tight tracking-[-0.035em] text-white max-[640px]:text-[28px]">{message}</p>
        <p className="description tnum mt-2">{summary}</p>
        <button type="button" className="btn btn-primary mt-7 h-10 px-6 text-[14px]" onClick={onClose} autoFocus>
          {buttonLabel}
        </button>
      </div>
    </div>,
    document.body,
  );
}
