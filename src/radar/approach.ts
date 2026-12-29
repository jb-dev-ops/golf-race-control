import type { RainGrid } from './grib2';
import { cellOf } from './grib2';
/** Cells moved per minute, down and right. */
export type Motion = { dr: number; dc: number };
export const GAP_MIN = 10, RAIN = 0.25;
const MAX = 20;
/** One storm motion for the region: the shift, up to 20 cells, that best lines up two frames 10 minutes apart. This is the method scored on 12 past storms. */
export function motion(a: RainGrid, b: RainGrid): Motion | undefined {
  const { rows, cols } = b;
  if (a.rows !== rows || a.cols !== cols || b.mm.reduce((n, v) => n + +(v >= RAIN), 0) < 30) return undefined;
  const hann = (n: number) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))), wr = hann(rows), wc = hann(cols);
  const prep = (g: RainGrid) => { const o = Float32Array.from(g.mm, (v) => (v > 0 ? Math.log1p(v) : 0)), mean = o.reduce((s, v) => s + v, 0) / o.length; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) o[r * cols + c] = (o[r * cols + c] - mean) * wr[r] * wc[c]; return o; };
  const A = prep(a), B = prep(b); let best = -Infinity, dr = 0, dc = 0;
  for (let y = -MAX; y <= MAX; y++) for (let x = -MAX; x <= MAX; x++) {
    let s = 0;
    for (let r = Math.max(0, -y); r < Math.min(rows, rows - y); r++) { const p = r * cols, q = (r + y) * cols + x, e = Math.min(cols, cols - x); for (let c = Math.max(0, -x); c < e; c++) s += A[p + c] * B[q + c]; }
    if (s > best) { best = s; dr = y; dc = x; }
  }
  return { dr: dr / GAP_MIN, dc: dc / GAP_MIN };
}
/** Minutes until rain on the current track reaches a point, checking every 2 minutes. The point can change with time, because the player moves. */
export function leadTo(g: RainGrid, m: Motion, point: (minutes: number) => [lon: number, lat: number], limit = 40): number | undefined {
  for (let q = 2; q <= limit; q += 2) {
    const c = cellOf(...point(q)), r = Math.round(c.row - g.row0 - m.dr * q), k = Math.round(c.col - g.col0 - m.dc * q);
    if (r >= 0 && k >= 0 && r < g.rows && k < g.cols && g.mm[r * g.cols + k] >= RAIN) return q;
  }
}
export type Approach = { from: number; to: number };
/** Only leads of 4 to 14 minutes scored well enough to announce: rain began within 10 minutes either side about 84% of the time. */
export function announce(lead: number | undefined, validAt: number, now: number): Approach | undefined {
  if (lead === undefined || lead < 4 || lead > 14) return undefined;
  const to = validAt + (lead + 10) * 60_000, from = Math.max(now, validAt + (lead - 10) * 60_000);
  return to - now < 2 * 60_000 || now - validAt > 8 * 60_000 ? undefined : { from, to };
}
