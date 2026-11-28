/** Shared by the chart UI and the series builder, so neither drags the other's
 *  dependencies into its bundle. */
export type RangeKey = "1M" | "3M" | "6M" | "1Y" | "ALL";

export const RANGES: Array<{ key: RangeKey; label: string; months: number | null }> = [
  { key: "1M", label: "1M", months: 1 },
  { key: "3M", label: "3M", months: 3 },
  { key: "6M", label: "6M", months: 6 },
  { key: "1Y", label: "1Y", months: 12 },
  { key: "ALL", label: "All", months: null },
];
