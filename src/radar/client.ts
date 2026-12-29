import type { Box, RainGrid } from './grib2';
type Reply = { id: number; grid?: RainGrid; ms?: number; error?: string };
let worker: Worker | undefined, seq = 0;
const waiting = new Map<number, (r: Reply) => void>();
export function loadGrid(url: string, box: Box): Promise<{ grid: RainGrid; ms: number }> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
    worker.onerror = () => { waiting.forEach((f, id) => f({ id, error: 'Radar decoder failed to start' })); waiting.clear(); worker = undefined; };
  }
  const id = ++seq;
  return new Promise((ok, no) => { waiting.set(id, (r) => (r.grid ? ok({ grid: r.grid, ms: r.ms ?? 0 }) : no(new Error(r.error)))); worker!.postMessage({ id, url, box }); });
}
