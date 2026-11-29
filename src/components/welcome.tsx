"use client";

import { useState, type FormEvent } from "react";
import { useAction } from "./data-context";
import { DEMO_UI, saveDemoName } from "./use-name";
import { useToast } from "./ui/toast";
import { Modal } from "./ui/modal";

/* The name prompt: a full-screen welcome on first visit, and the same field in
   a small dialog when changing the name later. */

function NameForm({
  initial = "",
  submitLabel,
  onDone,
  hero = false,
  preview = false,
}: {
  initial?: string;
  submitLabel: string;
  onDone?: () => void;
  /** Underlined field with a round button, for the welcome screen. */
  hero?: boolean;
  /** Preview page: don't save anything. */
  preview?: boolean;
}) {
  const { run, pending } = useAction();
  const toast = useToast();
  const [name, setName] = useState(initial);
  const trimmed = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    if (preview) {
      toast.success(`Preview: would greet "${trimmed}". Nothing saved.`);
      if (hero) window.dispatchEvent(new CustomEvent("acorn:welcomed", { detail: trimmed }));
      return;
    }
    // Demo: the name stays in this visitor's browser, not the shared data.
    if (DEMO_UI) {
      saveDemoName(trimmed);
      onDone?.();
      if (hero) window.dispatchEvent(new CustomEvent("acorn:welcomed", { detail: trimmed }));
      return;
    }
    const done = await run((send) => send("/api/profile", "PUT", { name: trimmed }));
    if (done) {
      onDone?.();
      // First visit only (the big welcome form): the app shell celebrates.
      if (hero) window.dispatchEvent(new CustomEvent("acorn:welcomed", { detail: trimmed }));
    }
  };

  if (hero) {
    // Underlined row: the name on a line, a round dark button at its end.
    return (
      <form onSubmit={(e) => void submit(e)} className="welcome-name">
        <input
          id="name"
          name="name"
          className="welcome-name__input"
          placeholder="Your first name"
          autoComplete="given-name"
          maxLength={40}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" aria-label="Continue" disabled={!trimmed || pending} className="welcome-name__button">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
            <path d="M5 12h13M13 6.5 18.5 12 13 17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex w-full flex-col gap-3">
      <label htmlFor="acorn-name" className="sr-only">
        Your name
      </label>
      <input
        id="acorn-name"
        className="input h-12 rounded-xl px-4 text-[15px]"
        placeholder="Your name"
        autoComplete="given-name"
        maxLength={40}
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="btn btn-primary h-11 rounded-xl text-[14px]" disabled={!trimmed || pending}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

/** Film grain: fractal noise, overlaid. Same noise as the dashboard's stat
    cards (.mesh-card), drawn as inline SVG. */
function Grain({ className, frequency = 0.9 }: { className: string; frequency?: number }) {
  return (
    <svg className={className} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <filter id="welcome-grain">
        <feTurbulence type="fractalNoise" baseFrequency={frequency} numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#welcome-grain)" />
    </svg>
  );
}

/** Long-exposure streaks in Tidal's left-to-right order:
    left / top / width / height (%), colour, opacity. */
const STREAKS: Array<[number, number, number, number, string, number]> = [
  [-18, -2, 42, 30, "#9C9A6A", 0.75],
  [-12, 26, 36, 20, "#4A4A2E", 0.9],
  [28, 0, 42, 24, "#16357E", 0.95],
  [36, 20, 32, 16, "#1C3FB4", 0.85],
  [18, 40, 40, 14, "#16357E", 0.6],
  [52, 10, 22, 20, "#57C0D0", 0.7],
  [62, -2, 40, 22, "#2B8A9A", 0.85],
  [58, 30, 40, 14, "#3FA8A0", 0.55],
  [82, 16, 30, 26, "#6F8A3A", 0.8],
  [88, 2, 22, 16, "#8E9450", 0.6],
  [-10, 46, 40, 12, "#4A4A2E", 0.7],
];

/* Welcome / onboarding: "motion blur + single card". Tidal streaks blurred
   sideways like a long exposure, fading into the app background, with a
   light card that asks for the user's name. */
export function WelcomeScreen({ acorn, preview = false }: { acorn: React.ReactNode; preview?: boolean }) {
  return (
    <main className="welcome">
      <div className="welcome__bg" aria-hidden="true">
        {STREAKS.map(([left, top, width, height, color, opacity], i) => (
          <span
            key={i}
            className="welcome__streak"
            style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, background: color, opacity }}
          />
        ))}
        <span className="welcome__scrim" />
        <Grain className="welcome__grain" frequency={0.9} />
      </div>

      <div className="welcome__container">
        <header className="welcome__nav">
          <span className="welcome__logo">{acorn}</span>
          <span className="welcome__wordmark">Acorn</span>
        </header>

        <section className="welcome__hero">
          <h1 className="welcome__title">
            Watch your
            <br />
            acorns grow.
          </h1>
          <p className="welcome__intro">
            A simple, private tracker for your stocks, ETFs and company shares, all valued in one place.
          </p>
        </section>

        <section className="welcome-card">
          <p className="welcome-card__eyebrow">Start tracking</p>
          <div>
            <label htmlFor="name" className="welcome-card__question">
              What should
              <br />
              we call you?
            </label>
            <NameForm submitLabel="Continue" hero preview={preview} />
          </div>
        </section>
      </div>
    </main>
  );
}

export function EditNameDialog({ open, onClose, current }: { open: boolean; onClose: () => void; current: string }) {
  return (
    <Modal open={open} onClose={onClose} title="Change your name" width={400}>
      {open && <NameForm initial={current} submitLabel="Save" onDone={onClose} />}
    </Modal>
  );
}
