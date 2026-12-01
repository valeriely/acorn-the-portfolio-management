/* Analysis colours follow the Holdings allocation chart: the app's chart
   series palette (--color-s1…s8), a categorical set validated to stay
   distinguishable with colour-vision deficiency, plus a grey for "Other". */

/** One colour per Analysis section. */
export const SECTION = {
  region: "var(--color-s1)", // blue
  currency: "var(--color-s2)", // orange
  sector: "var(--color-s3)", // green
  concentration: "var(--color-s7)", // violet
  risk: "var(--color-s5)", // pink
  dividends: "var(--color-s4)", // amber
  bonds: "var(--color-bond-coupon)", // teal, as on the Bonds page
} as const;

/** Segments of a breakdown bar, in order — same as the Holdings chart. */
export const SERIES = ["var(--color-s1)", "var(--color-s2)", "var(--color-s3)", "var(--color-s4)"] as const;
export const OTHER = "#5c5c62";

/** A colour at reduced strength, for unselected bars. */
export function shade(color: string, alpha: number) {
  return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
}
