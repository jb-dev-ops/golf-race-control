export type Period = { start: number; end: number; value: number };
export type Alert = { id: string; event: string; severity: string; start: number; end?: number; instruction?: string; red: boolean };
export type Grid = { updated: number; pop: Period[]; thunder: Period[]; qpfMm: Period[]; gustKmh: Period[]; windKmh: Period[]; windFrom: Period[]; tempC: Period[]; humidity: Period[]; cloud: Period[] };
export type Obs = { station: string; name: string; at: number; text: string; rain: boolean };
const API = 'https://api.weather.gov/';
const get = async (path: string) => { const r = await fetch(API + path, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/geo+json' } }); if (!r.ok) throw new Error('NWS ' + r.status); return r.json(); };
/** "2026-12-30T12:00:00+00:00/P1DT6H" to a start and end. */
export function parseSpan(s: string): { start: number; end: number } {
  const [a, d] = s.split('/'), m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d ?? '');
  if (!m) throw new Error('Bad time span ' + s);
  const start = Date.parse(a);
  return { start, end: start + (+(m[1] ?? 0) * 1440 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)) * 60_000 };
}
type Layer = { values?: { validTime: string; value: number | null }[] };
export function parseGrid(j: { properties: Record<string, unknown> }): Grid {
  const p = j.properties, f = (k: string): Period[] => ((p[k] as Layer)?.values ?? []).filter((v) => v.value !== null).map((v) => ({ ...parseSpan(v.validTime), value: v.value as number }));
  return { updated: Date.parse(p.updateTime as string), pop: f('probabilityOfPrecipitation'), thunder: f('probabilityOfThunder'), qpfMm: f('quantitativePrecipitation'), gustKmh: f('windGust'), windKmh: f('windSpeed'), windFrom: f('windDirection'), tempC: f('temperature'), humidity: f('relativeHumidity'), cloud: f('skyCover') };
}
const RED = /^(Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind) Warning$/;
export function parseAlerts(j: { features: { id: string; properties: Record<string, string | null> }[] }): Alert[] {
  return j.features.map(({ id, properties: p }) => ({ id, event: p.event ?? 'Alert', severity: p.severity ?? 'Unknown', start: Date.parse(p.onset ?? p.effective ?? ''), end: p.ends || p.expires ? Date.parse((p.ends ?? p.expires)!) : undefined, instruction: p.instruction ?? undefined, red: RED.test(p.event ?? '') })).sort((a, b) => +b.red - +a.red || a.start - b.start);
}
export function parseObs(id: string, j: { properties: Record<string, unknown> }): Obs {
  const p = j.properties, raw = String(p.rawMessage ?? ''), text = String(p.textDescription ?? '');
  return { station: id, name: String(p.stationName ?? id), at: Date.parse(String(p.timestamp)), text, rain: /\b(rain|drizzle|showers|thunderstorm)/i.test(text) || /\s[-+]?(VC)?(SH|TS)?(RA|DZ)+\w*\s/.test(raw.split('RMK')[0] + ' ') && !/\sVC/.test(raw) };
}
export const valueAt = (ps: Period[], t: number) => ps.find((p) => t >= p.start && t < p.end)?.value;
export const loadGrid = async (g: string) => parseGrid(await get('gridpoints/' + g));
export const loadAlerts = async (lat: number, lon: number) => parseAlerts(await get(`alerts/active?point=${lat},${lon}`));
export const loadObs = async (id: string) => parseObs(id, await get(`stations/${id}/observations/latest`));

export type Gauge = { id: string; at: number; total: number; lastRain?: number; recentIn: number };
/** Reads running rain totals from an NWS gauge bulletin. Rows are ".A ID YYMMDD PS DHhhmmss /PCIRR total:". P or PS is Pacific standard time, used all year. */
export function parseGauges(j: { productText: string }, ids: string[]): Gauge[] {
  const rows = [...j.productText.matchAll(/^\.A (\w+) (\d\d)(\d\d)(\d\d) PS DH(\d\d)(\d\d)(\d\d)? \/PCIRR (-?[\d.]+)/gm)].map((m) => ({ id: m[1], at: Date.UTC(2000 + +m[2], +m[3] - 1, +m[4], +m[5] + 8, +m[6], +(m[7] ?? 0)), total: +m[8] }));
  return ids.flatMap((id) => {
    const r = rows.filter((x) => x.id === id && x.total >= 0).sort((a, b) => a.at - b.at), last = r.at(-1);
    if (!last) return [];
    let lastRain: number | undefined;
    r.forEach((x, i) => { if (i && x.total > r[i - 1].total) lastRain = x.at; });
    // A total that falls means the gauge was reset, so no amount is claimed.
    return [{ id, at: last.at, total: last.total, lastRain, recentIn: Math.max(0, last.total - r[0].total) }];
  });
}
export const loadGauges = async (product: string, ids: string[]) => parseGauges(await get(`products/types/${product}/latest`), ids);
