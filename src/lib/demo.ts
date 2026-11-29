/* ---------------------------------------------------------------------------
   Demo mode, for a public demo (e.g. on Vercel). Switched on with
   ACORN_DEMO=1 (or NEXT_PUBLIC_ACORN_DEMO=1 for the banner on the page):

   - data lives in the server's temporary folder (the only writable place on
     hosts like Vercel), and resets to the sample portfolio every hour;
   - each visitor's name is kept in their own browser (see use-name.ts),
     so everyone still gets the welcome page;
   - Export/Import and Reset are switched off.
--------------------------------------------------------------------------- */

import os from "node:os";
import path from "node:path";

export const DEMO = process.env.ACORN_DEMO === "1" || process.env.NEXT_PUBLIC_ACORN_DEMO === "1";
export const DEMO_RESET_MS = 60 * 60 * 1000;

/** Where data and the price cache live. */
export const baseDir = () => (DEMO ? path.join(os.tmpdir(), "acorn-demo") : process.cwd());
