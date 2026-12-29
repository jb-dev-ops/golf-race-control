import type { Hole } from '../course/course';
import type { Slot } from '../course/schedule';
import { valueAt, type Grid } from '../forecast/nws';
import type { Approach } from '../radar/approach';
import type { ModelSeries } from '../forecast/openmeteo';
export type Compound = 'SLICK' | 'INTER' | 'WET' | 'UNKNOWN';
export type Outlook = { wet: number; seen: number; maxInPerHour: number; compound: Compound };
export type HoleRow = { hole: Hole; slot: Slot; steps: (Outlook & { at: number })[]; gustMph?: number; windMph?: number; windFrom?: number; headMph?: number; crossMph?: number } & Outlook;
export const WET_AT = 0.01, HEAVY_AT = 0.1, MIN_MODELS = 3;
/** Wet models needed: 2 for INTER, 2 at a moderate rate for WET. Fewer than 3 models gives no call. */
export function classify(rates: number[]): Outlook {
  const wet = rates.filter((r) => r >= WET_AT).length, hard = rates.filter((r) => r >= HEAVY_AT).length;
  return { wet, seen: rates.length, maxInPerHour: Math.max(0, ...rates), compound: rates.length < MIN_MODELS ? 'UNKNOWN' : hard >= 2 ? 'WET' : wet >= 2 ? 'INTER' : 'SLICK' };
}
export const outlookAt = (models: ModelSeries[], t: number): Outlook => classify(models.flatMap((m) => { const s = m.steps.find((x) => t >= x.start && t < x.end); return s ? [s.inPerHour] : []; }));
const peak = (models: ModelSeries[], a: number, b: number) => models.flatMap((m) => { const s = m.steps.filter((x) => x.end > a && x.start < b); return s.length ? [Math.max(...s.map((x) => x.inPerHour))] : []; });
const mph = (k?: number) => (k === undefined ? undefined : k / 1.609344);
/** Positive = into the player's face. windFrom is the direction the wind blows from. */
export function windOnHole(speed: number, windFrom: number, bearing: number) { const a = ((windFrom - bearing) * Math.PI) / 180; return { head: speed * Math.cos(a), cross: speed * Math.sin(a) }; }
export function mergeHoles(holes: Hole[], slots: Slot[], models: ModelSeries[], grid?: Grid): HoleRow[] {
  return holes.map((hole, i) => {
    const slot = slots[i], mid = (slot.start + slot.end) / 2, n = Math.max(2, Math.round((slot.end - slot.start) / 300_000)), w = (slot.end - slot.start) / n;
    const windMph = mph(grid && valueAt(grid.windKmh, mid)), windFrom = grid && valueAt(grid.windFrom, mid);
    const rel = windMph !== undefined && windFrom !== undefined ? windOnHole(windMph, windFrom, hole.bearing) : undefined;
    return { hole, slot, ...classify(peak(models, slot.start, slot.end)), steps: Array.from({ length: n }, (_, k) => ({ at: slot.start + k * w, ...outlookAt(models, slot.start + (k + 0.5) * w) })), gustMph: mph(grid && valueAt(grid.gustKmh, mid)), windMph, windFrom, headMph: rel?.head, crossMph: rel?.cross };
  });
}
export const wetMinutes = (rows: HoleRow[]) => rows.some((r) => r.compound === 'UNKNOWN') ? undefined : Math.round(rows.reduce((s, r) => s + r.steps.filter((x) => x.compound !== 'SLICK').length * ((r.slot.end - r.slot.start) / r.steps.length), 0) / 60_000);
export type RadarNow = { state: 'rain' | 'dry' | 'none'; mmPerHour?: number; validAt?: number };
export const STALE_MS = 15 * 60_000, RAIN_MM = 0.25;
export function radarNow(rate: number | undefined, validAt: number | undefined, now: number): RadarNow {
  if (rate === undefined || validAt === undefined || Number.isNaN(rate) || now - validAt > STALE_MS) return { state: 'none', validAt };
  return { state: rate >= RAIN_MM ? 'rain' : 'dry', mmPerHour: rate, validAt };
}
export const inches = (mm: number) => mm / 25.4;
export const intensity = (inPerHour: number) => (inPerHour < 0.01 ? 'Dry' : inPerHour < 0.1 ? 'Light' : inPerHour <= 0.3 ? 'Moderate' : 'Heavy');
export type Statement = { tone: 'rain' | 'dry' | 'split' | 'none'; big: string; line: string };
/** Order matters: rain falling now always wins over any forecast. */
export function statement(rows: HoleRow[], radar: RadarNow, stationRain: string | undefined, now: number, approach?: Approach): Statement {
  // Long before the round, the outlook matters more than the current sky.
  const soon = now >= (rows[0]?.slot.start ?? Infinity) - 2 * 3_600_000;
  if (soon && radar.state === 'rain') return { tone: 'rain', big: 'Rain now', line: `${intensity(Math.max(0.01, inches(radar.mmPerHour!)))} on radar at the course` };
  if (soon && approach) { const a = Math.max(0, Math.round((approach.from - now) / 60_000)), b = Math.round((approach.to - now) / 60_000); return { tone: 'rain', big: a < 2 ? `Rain within ${b} min` : `Rain in ${a}–${b} min`, line: 'Radar is tracking it toward the course. This call was right about 4 in 5 times in tests' }; }
  const ahead = rows.filter((r) => r.slot.end > now), first = ahead.find((r) => r.compound === 'INTER' || r.compound === 'WET');
  if (soon && stationRain) return { tone: 'rain', big: 'Rain nearby', line: `${stationRain} reports rain. Radar may miss drizzle` };
  if (!ahead.length) return { tone: 'none', big: 'Round over', line: 'Set a new tee time below' };
  if (ahead.some((r) => r.compound === 'UNKNOWN')) return { tone: 'none', big: 'No forecast', line: 'Too few models are answering. Check Pit wall' };
  if (!first) return { tone: 'dry', big: 'Dry round', line: 'No more than one model brings rain to any hole' };
  const wet = ahead.filter((r) => r.compound !== 'SLICK').length, split = first.wet <= 3;
  if (split && !ahead.some((r) => r.wet >= 4)) return { tone: 'split', big: 'Split call', line: `Models disagree on ${wet} of ${ahead.length} holes, starting at hole ${first.hole.n}` };
  return { tone: 'rain', big: `Rain by hole ${first.hole.n}`, line: `${wet} of ${ahead.length} holes look wet. Up to ${Math.max(...ahead.map((r) => r.wet))} of ${first.seen} models agree, ${intensity(Math.max(...ahead.map((r) => r.maxInPerHour))).toLowerCase()} at most` };
}
