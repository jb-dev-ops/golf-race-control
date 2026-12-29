import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { announce, leadTo, motion } from '../src/radar/approach';
import type { RainGrid } from '../src/radar/grib2';
const R = 260, C = 290, MIN = 60_000, home = (): [number, number] => [-118.345, 33.735];
const grid = (mm: Float32Array): RainGrid => ({ validAt: 0, row0: 1990, col0: 1020, rows: R, cols: C, north: 54.995, west: -129.995, step: 0.01, mm });
const blob = (r: number, c: number) => grid(Float32Array.from({ length: R * C }, (_, i) => { const y = Math.floor(i / C) - r, x = (i % C) - c; return y * y + x * x < 36 ? 4 : 0; }));
describe('storm motion', () => {
  const raw = gunzipSync(fs.readFileSync(new URL('./fixtures/motion.bin.gz', import.meta.url))), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), cases = JSON.parse(fs.readFileSync(new URL('./fixtures/motion.json', import.meta.url), 'utf8')) as { day: string; dr: number; dc: number; lead: number }[];
  it.each(cases.map((c, i) => [c.day, c, i] as const))('matches the scored method on %s', (_, c, i) => {
    const f = (k: number) => grid(Float32Array.from(all.subarray(k * R * C, (k + 1) * R * C), (v) => v / 10)), a = f(i * 2), b = f(i * 2 + 1), m = motion(a, b)!;
    expect(m.dr).toBeCloseTo(c.dr); expect(m.dc).toBeCloseTo(c.dc); expect(leadTo(b, m, home)).toBe(c.lead);
  });
  it('tracks a made-up shower to the known minute', () => {
    // Course is at row 136, col 145. The shower moves 1 cell right per minute and its edge starts 12 cells away.
    const m = motion(blob(136, 117), blob(136, 127))!; expect(m).toEqual({ dr: 0, dc: 1 }); expect(leadTo(blob(136, 127), m, home)).toBe(14);
    expect(leadTo(blob(136, 163), m, home)).toBeUndefined();
  });
  it('gives nothing without rain or with missing data', () => { const e = grid(new Float32Array(R * C)); expect(motion(e, e)).toBeUndefined(); expect(leadTo(grid(new Float32Array(R * C).fill(NaN)), { dr: 0, dc: 1 }, home)).toBeUndefined(); });
});
it('announces only tested leads from fresh radar', () => {
  expect(announce(10, 0, 4 * MIN)).toEqual({ from: 4 * MIN, to: 20 * MIN });
  expect(announce(14, 0, 3 * MIN)).toEqual({ from: 4 * MIN, to: 24 * MIN });
  for (const q of [undefined, 2, 16, 30]) expect(announce(q, 0, 4 * MIN)).toBeUndefined();
  expect(announce(10, 0, 9 * MIN)).toBeUndefined();
});
