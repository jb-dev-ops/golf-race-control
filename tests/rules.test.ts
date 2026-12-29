import { describe, expect, it } from 'vitest';
import { course } from '../src/course/course';
import { buildSlots, MIN } from '../src/course/schedule';
import { classify, mergeHoles, radarNow, statement, wetMinutes, windOnHole } from '../src/round/merge';
const tee = Date.UTC(2026, 11, 30, 15, 30), slots = buildSlots(course.holes, tee, 255);
const models = (rates: number[]) => rates.map((r, i) => ({ id: 'm' + i, name: 'M' + i, steps: [{ start: tee - 6e7, end: tee + 6e7, inPerHour: r }] }));
const rows = (...r: number[]) => mergeHoles(course.holes, slots, models(r));
const dry = radarNow(0, tee, tee);
describe('model rules', () => {
  it.each([[[0, 0, 0, 0, 0.05], 'SLICK'], [[0, 0, 0, 0.02, 0.05], 'INTER'], [[0, 0, 0, 0.02, 0.2], 'INTER'], [[0, 0, 0, 0.12, 0.2], 'WET'], [[0.2, 0.2], 'UNKNOWN']])('%j is %s', (r, c) => expect(classify(r).compound).toBe(c));
});
describe('statement', () => {
  it('rain on radar beats a dry forecast', () => expect(statement(rows(0, 0, 0, 0, 0), radarNow(1.2, tee, tee), undefined, tee).big).toBe('Rain now'));
  it('old or missing radar is never dry or raining', () => { expect(radarNow(5, tee - 16 * MIN, tee).state).toBe('none'); expect(radarNow(NaN, tee, tee).state).toBe('none'); });
  it('station rain covers for a dry radar', () => expect(statement(rows(0, 0, 0, 0, 0), dry, 'Torrance', tee).big).toBe('Rain nearby'));
  it('covers dry, split, wet and missing', () => {
    expect(statement(rows(0, 0, 0, 0, 0), dry, undefined, tee).big).toBe('Dry round');
    expect(statement(rows(0, 0, 0, 0.03, 0.03), dry, undefined, tee).big).toBe('Split call');
    expect(statement(rows(0, 0.03, 0.03, 0.03, 0.03), dry, undefined, tee).big).toBe('Rain by hole 1');
    expect(statement(rows(0.03), dry, undefined, tee).big).toBe('No forecast');
    expect(statement(rows(0, 0, 0), dry, undefined, tee + 256 * MIN).big).toBe('Round over');
  });
  it('counts down approaching rain, but never over rain that is falling', () => {
    const a = { from: tee, to: tee + 16 * MIN }, b = { from: tee + 4 * MIN, to: tee + 20 * MIN }, none = rows(0, 0, 0, 0, 0);
    expect(statement(none, dry, undefined, tee, a).big).toBe('Rain within 16 min');
    expect(statement(none, dry, undefined, tee, b).big).toBe('Rain in 4–20 min');
    expect(statement(none, radarNow(1, tee, tee), undefined, tee, a).big).toBe('Rain now');
  });
  it('shows the round outlook, not the current sky, the night before', () => expect(statement(rows(0, 0, 0, 0, 0), radarNow(1, tee - 600 * MIN, tee - 600 * MIN), undefined, tee - 600 * MIN).big).toBe('Dry round'));
  it('counts wet minutes', () => { expect(wetMinutes(rows(0.03, 0.03, 0.03))).toBe(255); expect(wetMinutes(rows(0, 0, 0))).toBe(0); expect(wetMinutes(rows(0.03))).toBeUndefined(); });
});
it('wind is relative to the hole', () => { expect(windOnHole(20, 180, 180).head).toBeCloseTo(20); expect(windOnHole(20, 180, 0).head).toBeCloseTo(-20); expect(Math.abs(windOnHole(20, 90, 0).cross)).toBeCloseTo(20); });
