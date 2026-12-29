import { motion } from './approach';
import { decodeMrms, type Box, type RainGrid } from './grib2';
export type Job = { id: number; url: string; box: Box } | { id: number; pair: [RainGrid, RainGrid] };
self.onmessage = async (e: MessageEvent<Job>) => {
  const { id } = e.data;
  try {
    if ('pair' in e.data) return self.postMessage({ id, motion: motion(...e.data.pair) });
    const { url, box } = e.data;
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error('Radar file ' + r.status);
    const bytes = new Uint8Array(await r.arrayBuffer()), t = performance.now(), grid = await decodeMrms(bytes, box);
    self.postMessage({ id, grid, ms: Math.round(performance.now() - t) }, { transfer: [grid.mm.buffer] });
  } catch (err) { self.postMessage({ id, error: err instanceof Error ? err.message : String(err) }); }
};
