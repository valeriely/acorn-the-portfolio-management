"use client";

import { useCallback, useEffect, useState } from "react";
import { usePortfolio } from "./data-context";

/* ---------------------------------------------------------------------------
   The user's name. Normally it's saved with their data (store.profile). In
   the public demo (NEXT_PUBLIC_ACORN_DEMO=1) everyone shares one portfolio, so
   each visitor's name lives in their own browser instead.
--------------------------------------------------------------------------- */

export const DEMO_UI = process.env.NEXT_PUBLIC_ACORN_DEMO === "1";
const KEY = "acorn:demo-name";
const EVENT = "acorn:demo-name-changed";

function readLocal(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Save a demo visitor's name in their browser. */
export function saveDemoName(name: string) {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    /* private mode: it just won't be remembered */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Forget a demo visitor's name, which brings back the landing page. */
export function clearDemoName() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing saved */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** { name, ready }: ready is false until we know whether there is a name. */
export function useUserName(): { name: string | null; ready: boolean } {
  const { store, loading } = usePortfolio();
  const [local, setLocal] = useState<string | null>(null);
  const [localReady, setLocalReady] = useState(false);

  const sync = useCallback(() => {
    setLocal(readLocal());
    setLocalReady(true);
  }, []);
  useEffect(() => {
    if (!DEMO_UI) return;
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, [sync]);

  if (DEMO_UI) return { name: local, ready: localReady };
  return { name: store?.profile?.name ?? null, ready: !loading && Boolean(store) };
}
