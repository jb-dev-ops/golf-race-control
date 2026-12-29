import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { course } from '../src/course/course';
import { buildSlots, MIN, nextTee, zonedTime } from '../src/course/schedule';
import { cellOf, decodeMrms, rateAt } from '../src/radar/grib2';
import { listUrls, parseList } from '../src/radar/list';
import { parseAlerts, parseGauges, parseGrid, parseObs, parseSpan, valueAt } from '../src/forecast/nws';
import { parseOpenMeteo } from '../src/forecast/openmeteo';
const read = (f: string) => fs.readFileSync(new URL('./fixtures/' + f, import.meta.url));
const json = (f: string) => JSON.parse(read(f).toString());
describe('course', () => {
  it('has 18 holes, par 71, and matching details', () => {
    expect(course.holes.map((h) => h.n)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(course.holes.reduce((s, h) => s + h.par, 0)).toBe(71);
    expect(course.holes[3]).toMatchObject({ par: 3, yards: 171 });
    expect(course.shapes.green).toHaveLength(20);
  });
  it('touches the six known radar cells', () => {
    const s = new Set<string>();
    for (const h of course.holes) for (let i = 1; i < h.line.length; i++) for (let k = 0; k <= 20; k++) { const [a, b] = [h.line[i - 1], h.line[i]], c = cellOf(a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20); s.add(c.row + ',' + c.col); }
    expect([...s].sort()).toEqual(['2126,1164', '2126,1165', '2126,1166', '2127,1164', '2127,1165', '2127,1166']);
  });
});
describe('schedule', () => {
  const tee = Date.UTC(2026, 11, 30, 15, 30);
  it('ends on time with no gaps', () => {
    const s = buildSlots(course.holes, tee, 255);
    expect(Math.abs(s[17].end - (tee + 255 * MIN))).toBeLessThan(5);
    for (let i = 1; i < 18; i++) expect(s[i].start).toBe(s[i - 1].end);
    expect(s[3].end - s[3].start).toBeLessThan(s[1].end - s[1].start);
  });
  it('a tap moves only later holes', () => {
    const a = buildSlots(course.holes, tee, 255), b = buildSlots(course.holes, tee, 255, { hole: 9, at: a[8].start + 20 * MIN });
    expect(b.slice(0, 8)).toEqual(a.slice(0, 8));
    expect(b[17].end - a[17].end).toBeCloseTo(20 * MIN, 0);
  });
  it('handles zones, clock changes and tomorrow', () => {
    const tz = course.tz, now = Date.UTC(2026, 11, 29, 23);
    expect(zonedTime(now, tz, 450)).toBe(Date.UTC(2026, 11, 29, 15, 30));
    expect(nextTee(now, tz, 450, 255)).toBe(tee);
    expect(nextTee(tee + 60 * MIN, tz, 450, 255)).toBe(tee);
    expect(zonedTime(Date.UTC(2027, 2, 13, 20), tz, 450, 1)).toBe(Date.UTC(2027, 2, 14, 14, 30));
  });
});
describe('radar', () => {
  const ref = json('radar-reference.json'), box = { row0: ref.rowStart, row1: ref.rowEnd, col0: ref.colStart, col1: ref.colEnd };
  it('matches the reference decoder', async () => {
    const g = await decodeMrms(new Uint8Array(read('radar.grib2.gz')), box);
    expect(g.validAt).toBe(Date.UTC(2026, 11, 29, 22, 50));
    expect(Math.max(...g.mm)).toBeCloseTo(ref.max, 3);
    expect(g.mm[(ref.maxCell[0] - g.row0) * g.cols + ref.maxCell[1] - g.col0]).toBeCloseTo(ref.max, 3);
    expect(Math.abs(g.mm.reduce((a, b) => a + b, 0) - ref.sum)).toBeLessThan(0.5);
    expect(rateAt(g, course.lon, course.lat)).toBe(0);
    expect(rateAt(g, -80, 40)).toBeNaN();
  });
  it('rejects a cut-off file', async () => { await expect(decodeMrms(new Uint8Array(read('radar.grib2.gz').subarray(0, 200_000)), box)).rejects.toThrow(); });
  it('lists both folders across midnight UTC', () => {
    const m = Date.UTC(2026, 11, 30, 0, 4), u = listUrls(m - 10 * MIN, m);
    expect(u).toHaveLength(2); expect(u[0]).toContain('20261229-235400'); expect(u[1]).toContain('/20261230/');
    expect(parseList('<Key>CONUS/PrecipRate_00.00/20261230/MRMS_PrecipRate_00.00_20261230-000200.grib2.gz</Key>')[0].validAt).toBe(Date.UTC(2026, 11, 30, 0, 2));
  });
});
describe('forecast', () => {
  it('reads NWS spans, gusts and alerts', () => {
    expect(parseSpan('2026-12-30T12:00:00+00:00/P1DT6H').end - parseSpan('2026-12-30T12:00:00+00:00/P1DT6H').start).toBe(30 * 60 * MIN);
    const g = parseGrid(json('fx_grid.json')), t = Date.UTC(2026, 11, 30, 15, 30);
    expect(Math.round(valueAt(g.gustKmh, t)! / 1.609)).toBe(29); expect(valueAt(g.pop, t)).toBe(68);
    const a = parseAlerts(json('fx_alerts.json'));
    expect(a.find((x) => x.event === 'Flood Watch')).toMatchObject({ red: false, start: Date.parse('2026-12-30T22:00:00-08:00') });
  });
  it('spots rain in station reports only when it is there', () => {
    expect(parseObs('KTOA', json('fx_obs.json')).rain).toBe(false);
    const o = (rawMessage: string, textDescription = '') => parseObs('X', { properties: { rawMessage, textDescription, timestamp: '2026-12-30T15:00:00Z' } }).rain;
    expect(o('KTOA 301550Z 18010KT 5SM -RA BR OVC015 15/14 A2980')).toBe(true);
    expect(o('KTOA 301550Z 18010KT 5SM -DZ OVC015 15/14')).toBe(true);
    expect(o('KTOA 301550Z 18010KT 10SM OVC015 15/14 A2980 RMK RAB05E20')).toBe(false);
  });
  it('turns amounts into rates for the interval that ends at each stamp', () => {
    const t = 1_800_000_000, m = parseOpenMeteo({ minutely_15: { time: [t], precipitation_gfs_hrrr: [0.01] }, hourly: { time: [t], precipitation_gfs_global: [0.01], precipitation_ecmwf_ifs025: [null] } });
    expect(m.map((x) => x.name)).toEqual(['HRRR', 'GFS']);
    expect(m[0].steps[0]).toEqual({ start: (t - 900) * 1000, end: t * 1000, inPerHour: 0.04 });
    expect(m[1].steps[0].inPerHour).toBeCloseTo(0.01);
    expect(parseOpenMeteo(json('fx_om.json'))).toHaveLength(5);
  });
  it('reads gauge totals and when they last rose', () => {
    const row = (d: string, t: string, v: string) => `.A PVLC1 ${d} PS DH${t} /PCIRR ${v}:\n`, one = (x: string) => parseGauges({ productText: x }, ['PVLC1', 'NONE1']);
    expect(one(row('261230', '070056', '6.41') + row('261230', '071512', '6.45') + row('261230', '080056', '6.45'))).toEqual([{ id: 'PVLC1', at: Date.UTC(2026, 11, 30, 16, 0, 56), total: 6.45, lastRain: Date.UTC(2026, 11, 30, 15, 15, 12), recentIn: expect.closeTo(0.04) }]);
    expect(one(row('261230', '070056', '6.41') + row('261230', '080056', '0.00'))[0]).toMatchObject({ recentIn: 0, lastRain: undefined });
    expect(one('')).toEqual([]);
    expect(parseGauges(json('fx_rr2.json'), ['PVLC1', 'RLHC1'])).toHaveLength(2);
  });
});
