import type { Hole } from './course';
export type Slot = { hole: number; start: number; end: number };
export type Fix = { hole: number; at: number };
export const MIN = 60_000;
const weight = (par: number) => (par <= 3 ? 0.8 : par === 4 ? 1 : 1.2);
/** Splits the round by par. A fix re-times that hole and every later one, and leaves earlier holes alone. */
export function buildSlots(holes: Hole[], tee: number, paceMin: number, fix?: Fix): Slot[] {
  const total = holes.reduce((s, h) => s + weight(h.par), 0);
  let t = tee;
  return holes.map((h) => {
    if (fix && h.n === fix.hole) t = fix.at;
    const start = t;
    t += (paceMin * MIN * weight(h.par)) / total;
    return { hole: h.n, start: Math.round(start), end: Math.round(t) };
  });
}
/** Epoch ms of a wall-clock time in a zone. dayOffset counts from today's date in that zone. */
export function zonedTime(now: number, tz: string, minutes: number, dayOffset = 0): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now).map((x) => [x.type, +x.value]));
  const guess = Date.UTC(p.year, p.month - 1, p.day + dayOffset, 0, minutes);
  const shown = (t: number) => { const q = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute); };
  const first = guess - (shown(guess) - guess);
  return guess - (shown(first) - first);
}
/** Today's round until it finishes, then tomorrow's. */
export function nextTee(now: number, tz: string, teeMin: number, paceMin: number): number {
  const today = zonedTime(now, tz, teeMin);
  return now < today + paceMin * MIN ? today : zonedTime(now, tz, teeMin, 1);
}
