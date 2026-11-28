/** Rounded axis ticks: 1 / 2 / 2.5 / 5 × 10ⁿ, the steps people read without effort. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return [min || 0];
  }
  const raw = (max - min) / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalised = raw / magnitude;
  const step = (normalised >= 5 ? 5 : normalised >= 2.5 ? 2.5 : normalised >= 2 ? 2 : 1) * magnitude;

  const first = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= max + step * 0.001; value += step) {
    ticks.push(Math.round(value / step) * step);
  }
  return ticks;
}

/**
 * Pad a value range so the line never touches the frame. A trend chart is not
 * forced to zero — the shape is the point — so the axis is always labelled.
 */
export function paddedDomain(values: number[], padding = 0.08): [number, number] {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length === 0) return [0, 1];
  let min = Math.min(...clean);
  let max = Math.max(...clean);
  if (min === max) {
    const spread = Math.abs(min) * 0.1 || 1;
    min -= spread;
    max += spread;
  }
  const pad = (max - min) * padding;
  return [min - pad, max + pad];
}

/** Evenly spaced label positions across an axis of `length` items. */
export function labelIndices(length: number, count: number): number[] {
  if (length <= count) return Array.from({ length }, (_, i) => i);
  const step = (length - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}
