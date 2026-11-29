"use client";

import { useRef, type KeyboardEvent, type ReactElement } from "react";

export type ViewMode = "squirrel" | "owl";

/* Line icons in the app's icon style: 16px, stroke currentColor, 1.8. */
const Squirrel = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 20H8a4 4 0 0 1-4-4c0-2.5 2-4 4-4h1" />
    <path d="M9 12a5 5 0 0 1 5-5h1V5l2-1v3a4 4 0 0 1 3 4v1.5a2.5 2.5 0 0 1-2.5 2.5H15" />
    <path d="M15 15v5M18 9.5h.01" />
  </svg>
);

const Owl = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 4l3 2.5h8L19 4v9a7 7 0 0 1-14 0z" />
    <circle cx="9" cy="11" r="2" />
    <circle cx="15" cy="11" r="2" />
    <path d="M11.2 15l.8 1.2.8-1.2" />
  </svg>
);

const OPTIONS: Array<{ key: ViewMode; Icon: () => ReactElement; persona: string; short: string; description: string }> = [
  { key: "squirrel", Icon: Squirrel, persona: "Squirrel mode", short: "Squirrel", description: "Quick look" },
  { key: "owl", Icon: Owl, persona: "Owl mode", short: "Owl", description: "Deep dive" },
];

/** Compact segmented switch between the two Insights views.
    Tab focuses the selected option; arrow keys move between them. */
export function ModeSwitch({ value, onChange }: { value: ViewMode; onChange: (next: ViewMode) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label="View mode" className="mode-switch">
      {OPTIONS.map(({ key, Icon, persona, short, description }, index) => {
        const on = value === key;
        return (
          <button
            key={key}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${persona}: ${description}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(key)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className="mode-switch__option"
          >
            <Icon />
            <span className="mode-switch__persona">
              <span className="mode-switch__long">{persona}:</span>
              <span className="mode-switch__short">{short}</span>
            </span>
            <span className="mode-switch__description">{description}</span>
          </button>
        );
      })}
    </div>
  );
}
