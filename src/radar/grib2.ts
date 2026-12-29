export type RainGrid = { validAt: number; row0: number; col0: number; rows: number; cols: number; north: number; west: number; step: number; mm: Float32Array };
export type Box = { row0: number; row1: number; col0: number; col1: number };
const inflate = (b: BlobPart, kind: 'gzip' | 'deflate') => new Blob([b]).stream().pipeThrough(new DecompressionStream(kind));
/** Decodes one MRMS file (gzip, GRIB2, 16-bit PNG packing), keeping only the box. Reads rows as a stream and stops at the last one needed. */
export async function decodeMrms(gz: Uint8Array<ArrayBuffer>, box: Box): Promise<RainGrid> {
  const g = new Uint8Array(await new Response(inflate(gz, 'gzip')).arrayBuffer()), v = new DataView(g.buffer);
  if (v.getUint32(0) !== 0x47524942) throw new Error('Not a GRIB file');
  const s16 = (o: number) => { const x = v.getUint16(o); return x & 0x8000 ? -(x & 0x7fff) : x; };
  const s32 = (o: number) => { const x = v.getUint32(o); return x & 0x80000000 ? -(x & 0x7fffffff) : x; };
  let p = 16, R = 0, E = 0, D = 0, ni = 0, nj = 0, la = 0, lo = 0, step = 0, validAt = 0, png: Uint8Array<ArrayBuffer> | undefined;
  while (p < g.length - 4) {
    const len = v.getUint32(p), sec = g[p + 4];
    if (len < 5 || p + len > g.length) throw new Error('Radar file is cut off');
    if (sec === 1) validAt = Date.UTC(v.getUint16(p + 12), g[p + 14] - 1, g[p + 15], g[p + 16], g[p + 17], g[p + 18]);
    if (sec === 3) { ni = v.getUint32(p + 30); nj = v.getUint32(p + 34); la = s32(p + 46) / 1e6; lo = s32(p + 50) / 1e6; step = v.getUint32(p + 63) / 1e6; if (lo > 180) lo -= 360; }
    if (sec === 5) { if (v.getUint16(p + 9) !== 41) throw new Error('Unexpected radar packing'); R = v.getFloat32(p + 11); E = s16(p + 15); D = s16(p + 17); if (g[p + 19] !== 16) throw new Error('Unexpected bit depth'); }
    if (sec === 7) png = g.subarray(p + 5, p + len);
    p += len;
  }
  if (!png) throw new Error('Radar file has no data');
  const pv = new DataView(png.buffer, png.byteOffset, png.length), idat: Uint8Array<ArrayBuffer>[] = [];
  let q = 8, w = 0, h = 0;
  while (q + 12 <= png.length) {
    const len = pv.getUint32(q), type = String.fromCharCode(...png.subarray(q + 4, q + 8));
    if (type === 'IHDR') { w = pv.getUint32(q + 8); h = pv.getUint32(q + 12); if (png[q + 16] !== 16 || png[q + 17] !== 0 || png[q + 20] !== 0) throw new Error('Unexpected image format'); }
    if (type === 'IDAT') idat.push(png.subarray(q + 8, q + 8 + len));
    q += 12 + len;
  }
  if (w !== ni || h !== nj || box.row1 > h || box.col1 > w) throw new Error('Unexpected grid size');
  const rows = box.row1 - box.row0, cols = box.col1 - box.col0, mm = new Float32Array(rows * cols), S = w * 2 + 1, scale = 2 ** E / 10 ** D, base = R / 10 ** D;
  let prev = new Uint8Array(S), cur = new Uint8Array(S), n = 0, row = 0;
  const reader = inflate(new Blob(idat), 'deflate').getReader();
  while (row < box.row1) {
    const { value, done } = await reader.read();
    if (done) throw new Error('Radar image is cut off');
    let i = 0;
    while (i < value.length && row < box.row1) {
      const m = Math.min(S - n, value.length - i);
      cur.set(value.subarray(i, i + m), n); n += m; i += m;
      if (n < S) break;
      n = 0; unfilter(cur, prev, S);
      if (row >= box.row0) for (let c = 0; c < cols; c++) { const o = 1 + (box.col0 + c) * 2, x = base + (cur[o] * 256 + cur[o + 1]) * scale; mm[(row - box.row0) * cols + c] = x < 0 ? NaN : x; }
      [prev, cur] = [cur, prev]; row++;
    }
  }
  reader.cancel().catch(() => {});
  return { validAt, row0: box.row0, col0: box.col0, rows, cols, north: la, west: lo, step, mm };
}
function unfilter(cur: Uint8Array, prev: Uint8Array, S: number) {
  const f = cur[0];
  if (f === 1) for (let x = 3; x < S; x++) cur[x] += cur[x - 2];
  else if (f === 2) for (let x = 1; x < S; x++) cur[x] += prev[x];
  else if (f === 3) for (let x = 1; x < S; x++) cur[x] += ((x > 2 ? cur[x - 2] : 0) + prev[x]) >> 1;
  else if (f === 4) for (let x = 1; x < S; x++) {
    const a = x > 2 ? cur[x - 2] : 0, b = prev[x], c = x > 2 ? prev[x - 2] : 0, z = a + b - c, pa = Math.abs(z - a), pb = Math.abs(z - b), pc = Math.abs(z - c);
    cur[x] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }
}
// MRMS CONUS grid: cell centres start at 54.995 N, 129.995 W, 0.01 degree steps.
export const cellOf = (lon: number, lat: number) => ({ row: Math.round((54.995 - lat) * 100), col: Math.round((lon + 129.995) * 100) });
export function rateAt(g: RainGrid, lon: number, lat: number): number {
  const r = Math.round((g.north - lat) / g.step) - g.row0, c = Math.round((lon - g.west) / g.step) - g.col0;
  return r < 0 || c < 0 || r >= g.rows || c >= g.cols ? NaN : g.mm[r * g.cols + c];
}
