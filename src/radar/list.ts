const BASE = 'https://noaa-mrms-pds.s3.amazonaws.com/', DIR = 'CONUS/PrecipRate_00.00/';
const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
export type RadarFile = { url: string; validAt: number };
/** Folders change at midnight UTC, so a window that crosses it needs both. */
export function listUrls(from: number, to: number): string[] {
  const a = stamp(from).slice(0, 8), b = stamp(to).slice(0, 8);
  return [...new Set([a, b])].map((d) => `${BASE}?list-type=2&prefix=${DIR}${d}/&start-after=${DIR}${d}/MRMS_PrecipRate_00.00_${stamp(from)}`);
}
export function parseList(xml: string): RadarFile[] {
  return [...xml.matchAll(/<Key>([^<]*_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.grib2\.gz)<\/Key>/g)].map((m) => ({ url: BASE + m[1], validAt: Date.UTC(+m[2], +m[3] - 1, +m[4], +m[5], +m[6], +m[7]) }));
}
export async function listRadar(now: number, backMin: number): Promise<RadarFile[]> {
  const parts = await Promise.all(listUrls(now - backMin * 60_000, now).map(async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('Radar list ' + r.status); return parseList(await r.text()); }));
  return parts.flat().filter((f) => f.validAt <= now + 60_000).sort((a, b) => a.validAt - b.validAt);
}
