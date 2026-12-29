import { decodeMrms, type Box } from './grib2';
self.onmessage = async (e: MessageEvent<{ id: number; url: string; box: Box }>) => {
  const { id, url, box } = e.data;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error('Radar file ' + r.status);
    const bytes = new Uint8Array(await r.arrayBuffer()), t = performance.now(), grid = await decodeMrms(bytes, box);
    self.postMessage({ id, grid, ms: Math.round(performance.now() - t) }, { transfer: [grid.mm.buffer] });
  } catch (err) { self.postMessage({ id, error: err instanceof Error ? err.message : String(err) }); }
};
