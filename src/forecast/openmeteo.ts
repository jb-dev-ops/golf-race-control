export type Step = { start: number; end: number; inPerHour: number };
export type ModelSeries = { id: string; name: string; steps: Step[] };
// Fine models are read in 15-minute steps. The rest are hourly, so 15-minute values would only be interpolated.
const FINE: [string, string][] = [['ncep_rrfs_conus', 'RRFS'], ['gfs_hrrr', 'HRRR']];
const HOURLY: [string, string][] = [['ncep_nbm_conus', 'NBM'], ['ecmwf_ifs025', 'ECMWF'], ['gfs_global', 'GFS']];
export const MODEL_COUNT = FINE.length + HOURLY.length;
type Block = Record<string, (number | null)[] | undefined>;
/** Amounts cover the interval that ENDS at each timestamp. They become rates here, once. */
export function parseOpenMeteo(j: { minutely_15?: Block; hourly?: Block }): ModelSeries[] {
  const read = (b: Block | undefined, id: string, name: string, min: number): ModelSeries => {
    const t = (b?.time ?? []) as number[], v = b?.['precipitation_' + id] ?? [];
    return { id, name, steps: t.flatMap((x, i) => (v[i] == null ? [] : [{ start: (x - min * 60) * 1000, end: x * 1000, inPerHour: (v[i]! * 60) / min }])) };
  };
  return [...FINE.map(([id, n]) => read(j.minutely_15, id, n, 15)), ...HOURLY.map(([id, n]) => read(j.hourly, id, n, 60))].filter((m) => m.steps.length);
}
export async function loadModels(lat: number, lon: number): Promise<ModelSeries[]> {
  const ids = [...FINE, ...HOURLY].map((m) => m[0]).join(',');
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&minutely_15=precipitation&hourly=precipitation&models=${ids}&timeformat=unixtime&timezone=UTC&forecast_days=3&precipitation_unit=inch`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Open-Meteo ' + r.status);
  return parseOpenMeteo(await r.json());
}
