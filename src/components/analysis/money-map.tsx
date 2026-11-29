"use client";

import { useEffect, useMemo, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { fundProfile, REGIONS } from "@/lib/reference";
import type { Instrument, Store } from "@/lib/types";

/* ---------------------------------------------------------------------------
   "Where your money sits": a sector × region map built from Classifications.

   Each holding's weight = its SGD market value / the portfolio total. Stocks
   sit at (their sector, their region). Funds sit on their own "Funds: <type>"
   row — in their country, or a "Global" column if they span many. With "Look
   inside funds" on, each fund is spread across sectors AND regions using its
   make-up in lib/reference (fund weight × sector % × region %; the two
   breakdowns are combined as if independent, which is an approximation).
--------------------------------------------------------------------------- */

const UNCLASSIFIED = "Unclassified";
const OTHER_REGIONS = "Other regions";
/** Regions get their own column only if they hold at least this share… */
const MIN_COLUMN_PCT = 1;
/** …and at most this many, so the map always fits without scrolling. */
const MAX_COLUMNS = 4;
const GLOBAL = "Global";
const FUND_PREFIX = "Funds: ";
/* Tidal colour scale for the squares, dark to bright (rising lightness, so
   it reads without relying on hue): Abyss → Deep Current → Lagoon Teal →
   Sea Glass → Cyan Glow. */
const TIDAL_SCALE = ["#14201C", "#16357E", "#2B8A9A", "#3FA8A0", "#57C0D0"];
function tidal(t: number) {
  const x = Math.max(0, Math.min(1, t)) * (TIDAL_SCALE.length - 1);
  const i = Math.min(TIDAL_SCALE.length - 2, Math.floor(x));
  const f = x - i;
  const a = parseInt(TIDAL_SCALE[i].slice(1), 16);
  const b = parseInt(TIDAL_SCALE[i + 1].slice(1), 16);
  const mix = (sh: number) => Math.round(((a >> sh) & 255) * (1 - f) + ((b >> sh) & 255) * f);
  return `rgb(${mix(16)}, ${mix(8)}, ${mix(0)})`;
}
/** Position on the scale for a weight: square-root, so small shares still show. */
const level = (w: number) => Math.min(1, 0.08 + Math.sqrt(w / 45) * 0.92);

const SHORT: Record<string, string> = {
  "United States": "US",
  Singapore: "SG",
  "Europe & UK": "EU/UK",
  Japan: "JP",
  "China & Hong Kong": "HK",
  "Other Asia-Pacific": "APAC",
  "Emerging markets": "EM",
  "Other developed": "Oth. dev.",
  Global: "Global",
  Unclassified: "Unclassified",
  "Other regions": "Other",
};

/** Whole numbers from 10%, one decimal below; no trailing ".0". */
export function fmtPct(v: number) {
  if (v > 0 && v < 0.05) return "<0.1%";
  const r = v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${r.toString().replace(/\.0$/, "")}%`;
}

interface Piece {
  row: string;
  col: string;
  /** The real region, when folded into "Other regions". */
  region?: string;
  pct: number;
  ticker: string;
  name: string;
  via?: string;
}

function buildPieces(
  holdings: Analysis["concentration"]["holdings"],
  instruments: Instrument[],
  lookInside: boolean,
  customFunds: Store["customFunds"] = {},
): Piece[] {
  const byId = new Map(instruments.map((i) => [i.id, i]));
  const out: Piece[] = [];
  for (const h of holdings) {
    if (h.pct <= 0) continue;
    const i = byId.get(h.id);
    const base = { ticker: h.ticker, name: h.name };
    if (h.kind !== "etf") {
      out.push({ ...base, row: i?.sector ?? UNCLASSIFIED, col: i?.region ?? UNCLASSIFIED, pct: h.pct });
      continue;
    }
    const fund = fundProfile(i?.fund, customFunds);
    if (!fund) {
      out.push({ ...base, row: `${FUND_PREFIX}${UNCLASSIFIED}`, col: UNCLASSIFIED, pct: h.pct });
      continue;
    }
    const regions = Object.entries(fund.regions).filter(([, w]) => (w ?? 0) > 0) as Array<[string, number]>;
    if (!lookInside) {
      const col = regions.length === 1 ? regions[0][0] : GLOBAL;
      out.push({ ...base, row: `${FUND_PREFIX}${fund.label}`, col, pct: h.pct });
      continue;
    }
    for (const [sector, ws] of Object.entries(fund.sectors) as Array<[string, number]>) {
      for (const [region, wr] of regions) {
        out.push({ ...base, row: sector, col: region, pct: (h.pct * ws * wr) / 10_000, via: fund.label });
      }
    }
  }
  return out;
}

const key = (row: string, col: string) => `${row}|${col}`;

export function MoneyMap({
  data,
  instruments,
  customFunds,
  onClassify,
}: {
  data: Analysis;
  instruments: Instrument[];
  customFunds?: Store["customFunds"];
  onClassify: () => void;
}) {
  // Saved with the other view preferences (this browser).
  const [lookInside, setLookInside] = useState(false);
  useEffect(() => {
    try {
      setLookInside(localStorage.getItem("acorn:look-inside") === "1");
    } catch {
      /* default off */
    }
  }, []);
  const toggle = () => {
    setLookInside((v) => {
      try {
        localStorage.setItem("acorn:look-inside", v ? "0" : "1");
      } catch {
        /* not remembered */
      }
      return !v;
    });
  };

  const pieces = useMemo(() => {
    const raw = buildPieces(data.concentration.holdings, instruments, lookInside, customFunds);
    // Fold small regions into one "Other regions" column.
    const byRegion = new Map<string, number>();
    for (const p of raw) byRegion.set(p.col, (byRegion.get(p.col) ?? 0) + p.pct);
    const keep = new Set(
      [...byRegion.entries()]
        .filter(([, v]) => v >= MIN_COLUMN_PCT)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_COLUMNS)
        .map(([k]) => k),
    );
    return raw.map((p) => (keep.has(p.col) ? p : { ...p, col: OTHER_REGIONS, region: p.col }));
  }, [data, instruments, lookInside, customFunds]);

  const { rows, cols, cells, rowTotals, colTotals } = useMemo(() => {
    const cells = new Map<string, number>();
    const rowTotals = new Map<string, number>();
    const colTotals = new Map<string, number>();
    for (const p of pieces) {
      cells.set(key(p.row, p.col), (cells.get(key(p.row, p.col)) ?? 0) + p.pct);
      rowTotals.set(p.row, (rowTotals.get(p.row) ?? 0) + p.pct);
      colTotals.set(p.col, (colTotals.get(p.col) ?? 0) + p.pct);
    }
    const isFund = (r: string) => r.startsWith(FUND_PREFIX);
    const rank = (r: string) => (isFund(r) ? 2 : r === UNCLASSIFIED ? 1 : 0);
    // Rows too small to show even 0.1% are left out.
    const rows = [...rowTotals.keys()].filter((r) => rowTotals.get(r)! >= 0.05).sort((a, b) => rank(a) - rank(b) || rowTotals.get(b)! - rowTotals.get(a)!);
    const order = [...REGIONS, GLOBAL, OTHER_REGIONS, UNCLASSIFIED] as string[];
    // Standard regions first, then the user's own, then Global / Other / Unclassified.
    const rankCol = (c: string) => {
      const i = order.indexOf(c);
      return i === -1 ? REGIONS.length + 0.5 : i;
    };
    const cols = [...colTotals.keys()].filter((c) => colTotals.get(c)! >= 0.05).sort((a, b) => rankCol(a) - rankCol(b));
    return { rows, cols, cells, rowTotals, colTotals };
  }, [pieces]);

  const largest = useMemo(() => {
    let best: string | null = null;
    let max = -1;
    for (const [k, v] of cells) if (v > max) [best, max] = [k, v];
    return best;
  }, [cells]);

  const [selected, setSelected] = useState<string | null>(null);
  // Keep the selection across a toggle if that cell still exists.
  useEffect(() => {
    setSelected((cur) => (cur && cells.has(cur) ? cur : largest));
  }, [cells, largest]);

  const [selRow, selCol] = (selected ?? "|").split("|");
  const selTotal = selected ? (cells.get(selected) ?? 0) : 0;
  const selHoldings = useMemo(() => {
    const m = new Map<string, { ticker: string; name: string; via?: string; regions: string[]; pct: number }>();
    for (const p of pieces) {
      if (p.row !== selRow || p.col !== selCol) continue;
      // One line per holding: a fund's slices in several small regions merge.
      const k = `${p.ticker}|${p.via ?? ""}`;
      const cur = m.get(k) ?? { ticker: p.ticker, name: p.name, via: p.via, regions: [] as string[], pct: 0 };
      cur.pct += p.pct;
      if (p.region && !cur.regions.includes(p.region)) cur.regions.push(p.region);
      m.set(k, cur);
    }
    return [...m.values()].sort((a, b) => b.pct - a.pct);
  }, [pieces, selRow, selCol]);

  const unclassifiedCount = data.unclassified.length;
  const maxRow = Math.max(...rowTotals.values(), 1);
  const grid = { gridTemplateColumns: `minmax(88px, 190px) repeat(${cols.length}, minmax(48px, 1fr)) minmax(64px, 150px)` };
  const heat = (w: number) => tidal(level(w));

  return (
    <section id="money-map" className="scroll-mt-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-ink">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            Where your money sits
          </h2>
          <p className="description mt-1">
            Sector and region from your Classifications. Click a square to see the holdings in it.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={lookInside}
          onClick={toggle}
          className="flex items-center gap-2.5 text-[13px] text-ink-2 hover:text-ink"
        >
          <span
            className={`relative h-[22px] w-[38px] rounded-full transition-colors ${lookInside ? "bg-accent" : "bg-white/15"}`}
            aria-hidden="true"
          >
            <span
              className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left] duration-200 ${lookInside ? "left-[19px]" : "left-[3px]"}`}
            />
          </span>
          Look inside funds
        </button>
      </header>

      {unclassifiedCount > 0 && (
        <p className="mb-3 text-[12.5px] text-ink-2">
          {unclassifiedCount} holding{unclassifiedCount === 1 ? " isn't" : "s aren't"} classified yet{" "}
          <button type="button" onClick={onClassify} className="font-medium text-ink underline-offset-4 hover:underline">
            → Classify
          </button>
        </p>
      )}

      <div className="flex flex-col gap-5 min-[760px]:flex-row">
        {/* Grid */}
        <div className="panel min-w-0 flex-1 rounded-2xl p-4">
          <div className="overflow-x-auto">
            <div className="grid gap-1.5 tnum max-[759px]:gap-1" style={grid}>
              <span />
              {cols.map((c) => (
                <span
                  key={c}
                  title={c}
                  className="flex h-7 items-center justify-center truncate whitespace-nowrap text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-2"
                >
                  {/* Full names while they fit; short codes on narrow screens. */}
                  <span className="truncate max-[1279px]:hidden">{c}</span>
                  <span className="min-[1280px]:hidden">{SHORT[c] ?? c}</span>
                </span>
              ))}
              <span className="flex h-7 items-center pl-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-2">Total</span>

              {rows.map((r) => {
                const fund = r.startsWith(FUND_PREFIX);
                const total = rowTotals.get(r) ?? 0;
                return (
                  <div key={r} className="contents">
                    <span className={`flex items-center truncate pr-2 text-[12.5px] max-[759px]:text-[11.5px] ${fund ? "text-[#3FA8A0]" : r === UNCLASSIFIED ? "text-ink-4" : "text-ink-2"}`} title={r}>
                      {r}
                    </span>
                    {cols.map((c) => {
                      const k = key(r, c);
                      const w = cells.get(k) ?? 0;
                      const empty = w < 0.05;
                      const on = selected === k;
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={empty}
                          onClick={() => setSelected(k)}
                          title={empty ? `${r} · ${c}: none` : `${r} · ${c}: ${fmtPct(w)}`}
                          aria-pressed={on}
                          className={`h-[46px] rounded-[6px] text-[13px] font-semibold transition-[background-color,box-shadow] duration-200 ${on ? "shadow-[inset_0_0_0_2px_#F2F2F3]" : ""} ${empty ? "cursor-default" : "hover:brightness-110"}`}
                          style={{
                            background: empty ? "rgba(255,255,255,0.03)" : heat(w),
                            // Dark text on the bright end of the scale.
                            color: empty ? "#55555C" : level(w) > 0.72 ? "#0A0A0B" : "#F2F2F3",
                          }}
                        >
                          {empty ? "—" : fmtPct(w)}
                        </button>
                      );
                    })}
                    <span className="flex items-center gap-2 pl-2">
                      <span className="h-1.5 flex-1 rounded-full bg-white/[0.06] max-[759px]:hidden">
                        <span className="block h-full rounded-full" style={{ width: `${(total / maxRow) * 100}%`, background: heat(total) }} />
                      </span>
                      <span className="w-[42px] text-right text-[12.5px] text-ink">{fmtPct(total)}</span>
                    </span>
                  </div>
                );
              })}

              <span className="pt-1 text-[12px] text-ink-3">Total</span>
              {cols.map((c) => (
                <span key={c} className="pt-1 text-center text-[12.5px] font-medium text-ink">
                  {fmtPct(colTotals.get(c) ?? 0)}
                </span>
              ))}
              <span className="pl-2 pt-1 text-right text-[12.5px] font-semibold text-ink">
                {fmtPct([...colTotals.values()].reduce((a, b) => a + b, 0))}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-ink-3">
            <span className="flex items-center gap-2">
              Less
              <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${TIDAL_SCALE.join(", ")})` }} />
              More of your portfolio
            </span>
            <span>
              {lookInside
                ? "Funds are split by what they hold, so their pieces sit inside the sector rows."
                : "Funds show as their own rows; turn on “Look inside funds” to split them."}
            </span>
          </div>
        </div>

        {/* Side panel */}
        <aside className="panel rounded-2xl p-5 min-[760px]:w-[330px] min-[760px]:shrink-0" aria-live="polite">
          {selected ? (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{selCol}</p>
              <p className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{selRow}</p>
              <p className="tnum mt-3 text-[28px] font-bold leading-none tracking-[-0.03em] text-ink">{fmtPct(selTotal)}</p>
              <p className="mt-1 text-[12px] text-ink-3">of your portfolio</p>
              <ul className="mt-5 flex flex-col gap-2.5 border-t border-line pt-4">
                {selHoldings.map((h) => (
                  <li key={`${h.ticker}|${h.via ?? ""}`} className="flex items-center gap-2.5 text-[12.5px]">
                    <span className="mono shrink-0 rounded-[4px] border border-line-strong px-[5px] text-[11px] text-ink">{h.ticker}</span>
                    <span
                      className="min-w-0 flex-1 truncate text-ink-2"
                      title={[h.via ? `${h.ticker} · via ${h.via}` : h.name, h.regions.join(", ")].filter(Boolean).join("\n")}
                    >
                      {h.via ? `${h.ticker} · via ${h.via}` : h.name}
                      {h.regions.length > 0 && (
                        <span className="text-ink-4">
                          {" "}· {h.regions.length === 1 ? h.regions[0] : `${h.regions.length} regions`}
                        </span>
                      )}
                    </span>
                    <span className="tnum shrink-0 text-ink">{fmtPct(h.pct)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={onClassify} className="mt-5 text-[12.5px] text-ink-2 hover:text-ink">
                Wrong sector or region? Edit in Classifications →
              </button>
            </>
          ) : (
            <p className="text-[12.5px] text-ink-3">No holdings to map yet.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
