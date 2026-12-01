"use client";

import type { ReactNode } from "react";

/** An on/off switch (role="switch") with its label. 44px tall on phones. */
export function Switch({
  checked,
  onChange,
  children,
  describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  children: ReactNode;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5 text-left text-[13px] text-ink-2 hover:text-ink max-sm:min-h-11"
    >
      <span
        className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-white/15"}`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left] duration-200 ${checked ? "left-[19px]" : "left-[3px]"}`}
        />
      </span>
      {children}
    </button>
  );
}
