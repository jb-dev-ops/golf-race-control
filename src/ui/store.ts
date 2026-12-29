import { useEffect, useMemo, useState } from 'preact/hooks';
import { course } from '../course/course';
import { buildSlots, MIN, nextTee, type Fix } from '../course/schedule';
import { rateAt, type RainGrid } from '../radar/grib2';
import { listRadar } from '../radar/list';
import { findMotion, loadGrid as loadRadar } from '../radar/client';
import { GAP_MIN, type Motion } from '../radar/approach';
import { loadAlerts, loadGauges, loadGrid, loadObs, type Alert, type Gauge, type Grid, type Obs } from '../forecast/nws';
import { loadModels, type ModelSeries } from '../forecast/openmeteo';
export type Feed = { name: string; use: string; at?: number; checked?: number; error?: string; amberMin: number };
export type Settings = { teeMin: number; paceMin: number };
export type Data = { models: ModelSeries[]; modelsAt?: number; grid?: Grid; gridAt?: number; alerts: Alert[]; alertsAt?: number; obs: Obs[]; gauges: Gauge[]; gaugesAt?: number; frames: RainGrid[]; track?: { at: number; motion?: Motion }; decodeMs?: number; errors: Record<string, string> };
const read = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? '{}') }; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
// The same area the storm-motion method was scored on. Changing it changes the accuracy.
export const BOX = { row0: 1990, row1: 2250, col0: 1020, col1: 1310 };
const LOOP_MIN = 60, LOOP_STEP = 10 * MIN;
export function useNow(ms: number) { const [n, set] = useState(Date.now()); useEffect(() => { const f = () => set(Date.now()), t = setInterval(f, ms); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, []); return n; }
export function useSettings() {
  const [s, set] = useState<Settings>(() => read('round', { teeMin: 450, paceMin: 255 }));
  return [s, (p: Partial<Settings>) => set((o) => { const n = { ...o, ...p }; write('round', n); return n; })] as const;
}
export function useFix(tee: number) {
  const [f, set] = useState<{ tee?: number; fix?: Fix }>(() => read('fix', {}));
  return [f.tee === tee ? f.fix : undefined, (fix?: Fix) => { const n = { tee, fix }; write('fix', n); set(n); }] as const;
}
export function useData() {
  const [d, set] = useState<Data>(() => ({ ...read('forecast', { models: [], alerts: [], obs: [], gauges: [] }), frames: [], errors: {} } as Data));
  useEffect(() => {
    let live = true, frames: RainGrid[] = [], busy = false;
    const put = (p: Partial<Data>, key?: string, error?: string) => { if (!live) return; set((o) => { const errors = { ...o.errors }; if (key) { if (error) errors[key] = error; else delete errors[key]; } const n = { ...o, ...p, errors }; if (!('frames' in p)) write('forecast', { models: n.models, modelsAt: n.modelsAt, grid: n.grid, gridAt: n.gridAt, alerts: n.alerts, alertsAt: n.alertsAt, obs: n.obs, gauges: n.gauges, gaugesAt: n.gaugesAt }); return n; }); };
    const job = async (key: string, f: () => Promise<Partial<Data>>) => { try { put(await f(), key); } catch (e) { put({}, key, e instanceof Error && e.name === 'TimeoutError' ? 'Timed out' : e instanceof Error ? e.message : 'Failed'); } };
    const forecast = () => Promise.all([
      job('models', async () => ({ models: await loadModels(course.lat, course.lon), modelsAt: Date.now() })),
      job('grid', async () => ({ grid: await loadGrid(course.nwsGrid), gridAt: Date.now() })),
      job('alerts', async () => ({ alerts: await loadAlerts(course.lat, course.lon), alertsAt: Date.now() })),
    ]);
    const ground = () => Promise.all([
      job('gauges', async () => ({ gauges: await loadGauges(course.gauges.product, course.gauges.list.map((g) => g.id)), gaugesAt: Date.now() })),
      job('obs', async () => { const r = (await Promise.allSettled(course.stations.map(loadObs))).flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])); if (!r.length) throw new Error('No station answered'); return { obs: r }; }),
    ]);
    const radar = async () => {
      if (busy) return; busy = true;
      await job('radar', async () => {
        const files = await listRadar(Date.now(), LOOP_MIN + 10), last = files.at(-1);
        if (!last) throw new Error('No recent radar files');
        let ms: number | undefined;
        const add = async (url: string) => { const r = await loadRadar(url, BOX); ms = r.ms; frames = [...frames.filter((f) => f.validAt > last.validAt - (LOOP_MIN + 5) * MIN && f.validAt !== r.grid.validAt), r.grid].sort((a, b) => a.validAt - b.validAt); };
        if (!frames.some((f) => f.validAt === last.validAt)) { await add(last.url); put({ frames, decodeMs: ms }); }
        const before = files.find((f) => f.validAt === last.validAt - GAP_MIN * MIN), at = (t: number) => frames.find((f) => f.validAt === t);
        if (before) { if (!at(before.validAt)) await add(before.url).catch(() => {}); const a = at(before.validAt), b = at(last.validAt); if (a && b) put({ frames, track: { at: b.validAt, motion: await findMotion(a, b) } }); }
        for (const f of files.filter((x) => x.validAt % LOOP_STEP === 0 && x !== last).reverse()) { if (!live || document.hidden) break; if (frames.some((g) => g.validAt === f.validAt)) continue; await add(f.url).catch(() => {}); put({ frames }); }
        return { frames };
      });
      busy = false;
    };
    let lastF = 0, lastR = 0, lastG = 0;
    const tick = () => { if (document.hidden) return; const n = Date.now(); if (n - lastF > 10 * MIN) { lastF = n; forecast(); } if (n - lastG > 5 * MIN) { lastG = n; ground(); } if (n - lastR > 2 * MIN) { lastR = n; radar(); } };
    tick(); const t = setInterval(tick, 15_000);
    const online = () => { lastF = lastR = lastG = 0; tick(); };
    document.addEventListener('visibilitychange', tick); addEventListener('online', online);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', tick); removeEventListener('online', online); };
  }, []);
  return d;
}
/** Highest radar rate along a hole. Missing cells are ignored unless all are missing. */
export function holeRate(g: RainGrid | undefined, hole: number): number | undefined {
  if (!g) return undefined;
  const h = course.holes[hole - 1], v = h.line.flatMap(([lon, lat], i) => { const p = h.line[i + 1]; return p ? [0, 0.5].map((k) => rateAt(g, lon + (p[0] - lon) * k, lat + (p[1] - lat) * k)) : [rateAt(g, lon, lat)]; }).filter((x) => !Number.isNaN(x));
  return v.length ? Math.max(...v) : NaN;
}
export function useRound(now: number, s: Settings) {
  const tee = nextTee(now, course.tz, s.teeMin, s.paceMin), [fix, setFix] = useFix(tee);
  const slots = useMemo(() => buildSlots(course.holes, tee, s.paceMin, fix), [tee, s.paceMin, fix?.hole, fix?.at]);
  return { tee, slots, fix, setFix };
}
