import type { Motion } from './approach';
import type { Box, RainGrid } from './grib2';
import type { Job } from './worker';
type Reply = { id: number; grid?: RainGrid; ms?: number; motion?: Motion; error?: string };
let worker: Worker | undefined, seq = 0;
const waiting = new Map<number, (r: Reply) => void>();
type Ask<T> = T extends Job ? Omit<T, 'id'> : never;
function ask(job: Ask<Job>): Promise<Reply> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
    worker.onerror = () => { waiting.forEach((f, id) => f({ id, error: 'Radar decoder failed to start' })); waiting.clear(); worker = undefined; };
  }
  const id = ++seq;
  return new Promise((ok, no) => { waiting.set(id, (r) => (r.error ? no(new Error(r.error)) : ok(r))); worker!.postMessage({ id, ...job }); });
}
export const loadGrid = async (url: string, box: Box) => { const r = await ask({ url, box }); return { grid: r.grid!, ms: r.ms ?? 0 }; };
export const findMotion = async (a: RainGrid, b: RainGrid) => (await ask({ pair: [a, b] })).motion;
