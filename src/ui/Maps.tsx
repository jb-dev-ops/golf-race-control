import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { course, type LonLat } from '../course/course';
import coast from '../course/coast-socal.json';
import type { RainGrid } from '../radar/grib2';
import type { HoleRow } from '../round/merge';
import { clockAp } from './format';
const pts = course.holes.flatMap((h) => h.line), pad = 0.0008;
const la0 = Math.min(...pts.map((p) => p[1])) - pad, la1 = Math.max(...pts.map((p) => p[1])) + pad, lo0 = Math.min(...pts.map((p) => p[0])) - pad, lo1 = Math.max(...pts.map((p) => p[0])) + pad;
const K = Math.cos((course.lat * Math.PI) / 180), W = 360, SC = W / (la1 - la0), H = Math.round((lo1 - lo0) * K * SC);
/** The course runs east to west, so the map is turned: north is right, east is up. That fills a tall phone. */
const P = ([lon, lat]: LonLat): [number, number] => [(lat - la0) * SC, H - (lon - lo0) * K * SC];
const path = (g: LonLat[], close: boolean) => 'M' + g.map((p) => P(p).map((v) => v.toFixed(1)).join(' ')).join('L') + (close ? 'Z' : '');
export function along(line: LonLat[], f: number): LonLat {
  const d = line.slice(1).map((p, i) => Math.hypot((p[0] - line[i][0]) * K, p[1] - line[i][1])), total = d.reduce((a, b) => a + b, 0);
  let left = Math.min(1, Math.max(0, f)) * total;
  for (let i = 0; i < d.length; i++) { if (left <= d[i]) { const k = d[i] ? left / d[i] : 0; return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]; } left -= d[i]; }
  return line.at(-1)!;
}
export function Circuit({ rows, at, current, rain, onHole }: { rows: HoleRow[]; at: number; current?: number; rain: 'SLICK' | 'INTER' | 'WET' | 'UNKNOWN'; onHole: (n: number) => void }) {
  const base = useMemo(() => Object.entries(course.shapes).map(([k, gs]) => <path key={k} class={'g-' + k} d={gs.map((g) => path(g, true)).join('')} />), []);
  const row = rows.find((r) => r.hole.n === current), you = row && P(along(row.hole.line, (at - row.slot.start) / (row.slot.end - row.slot.start)));
  return (
    <svg class="circuit" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Course map. Each hole is coloured by its rain outlook">
      <defs><pattern id="rain" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><path d="M3 0V5" class={'drop ' + rain} /></pattern></defs>
      {base}
      {rows.map((r) => <path key={r.hole.n} class={`line ${r.compound}${r.hole.n === current ? ' on' : ''}`} d={path(r.hole.line, false)} />)}
      {(rain === 'INTER' || rain === 'WET') && <rect class="fall" x="0" y="-20" width={W} height={H + 40} fill="url(#rain)" />}
      {rows.map((r) => { const [x, y] = P(r.hole.line.at(-1)!); return <g key={r.hole.n} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} onClick={() => onHole(r.hole.n)}><circle r="20" fill="transparent" /><circle r="9.5" class={'pin ' + (r.hole.n === current ? 'on' : '')} /><text y="4">{r.hole.n}</text></g>; })}
      {you && <g class="you" transform={`translate(${you[0].toFixed(1)} ${you[1].toFixed(1)})`}><circle r="12" /><circle r="5.5" /></g>}
      <g transform="translate(20 22)" class="north"><path d="M-8 0H8M3 -5L9 0L3 5" /><text x="18" y="4">N</text></g>
    </svg>
  );
}
const SCALE: [number, number, number, number][] = [[0.25, 38, 110, 190], [1, 53, 167, 255], [2.5, 120, 210, 255], [5, 177, 76, 255], [10, 255, 90, 200], [25, 255, 240, 245]];
export function RadarLoop({ frames, now }: { frames: RainGrid[]; now: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [i, setI] = useState(-1), [play, setPlay] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const idx = i < 0 || i >= frames.length ? frames.length - 1 : i, g = frames[idx];
  useEffect(() => { if (!play || frames.length < 2) return; const t = setTimeout(() => setI((idx + 1) % frames.length), idx === frames.length - 1 ? 1600 : 450); return () => clearTimeout(t); }, [play, idx, frames.length]);
  useEffect(() => {
    const cv = ref.current; if (!cv || !g) return;
    const w = (cv.width = Math.round(cv.clientWidth * Math.min(3, devicePixelRatio))), cellW = w / g.cols, cellH = cellW / K, h = (cv.height = Math.round(cellH * g.rows)), x = cv.getContext('2d')!;
    const im = new ImageData(g.cols, g.rows);
    for (let k = 0; k < g.mm.length; k++) { const v = g.mm[k]; if (Number.isNaN(v)) { im.data.set([70, 78, 86, 90], k * 4); continue; } const c = SCALE.findLast((s) => v >= s[0]); if (c) im.data.set([c[1], c[2], c[3], 235], k * 4); }
    const tmp = document.createElement('canvas'); tmp.width = g.cols; tmp.height = g.rows; tmp.getContext('2d')!.putImageData(im, 0, 0);
    x.fillStyle = '#0b1015'; x.fillRect(0, 0, w, h); x.imageSmoothingEnabled = false; x.drawImage(tmp, 0, 0, w, h);
    const Q = (lon: number, lat: number): [number, number] => [((lon - g.west) / g.step - g.col0 + 0.5) * cellW, ((g.north - lat) / g.step - g.row0 + 0.5) * cellH];
    x.strokeStyle = '#8fa1ad'; x.lineWidth = w / 330; for (const l of coast as LonLat[][]) { x.beginPath(); l.forEach((p, k) => (k ? x.lineTo(...Q(...p)) : x.moveTo(...Q(...p)))); x.stroke(); }
    const [cx, cy] = Q(course.lon, course.lat); x.strokeStyle = '#ffd21f'; x.lineWidth = w / 200;
    for (const mi of [25, 50]) { x.globalAlpha = 0.45; x.beginPath(); x.ellipse(cx, cy, (mi * 1.609) / (1.1132 * K) * cellW, (mi * 1.609) / 1.1132 * cellH, 0, 0, 7); x.stroke(); }
    x.globalAlpha = 1; x.beginPath(); x.arc(cx, cy, w / 60, 0, 7); x.stroke();
    x.fillStyle = '#ffd21f'; x.font = `600 ${w / 28}px "Saira Condensed", sans-serif`; x.fillText('Course', cx + w / 36, cy + w / 90); x.fillText('25 mi', cx + w / 60, cy - (25 * 1.609) / 1.1132 * cellH + w / 24);
  }, [g]);
  if (!g) return <p class="empty">Radar is loading. If this stays here, check Pit wall.</p>;
  const old = now - g.validAt;
  return (
    <div>
      <canvas ref={ref} class="radar" role="img" aria-label={`Rain radar around the course at ${clockAp(g.validAt)}`} />
      <div class="loopbar"><button onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Play'}</button><input type="range" aria-label="Radar time" min="0" max={frames.length - 1} value={idx} onInput={(e) => { setPlay(false); setI(+e.currentTarget.value); }} /><b>{clockAp(g.validAt)}<small>{Math.round(old / 60_000)} min ago</small></b></div>
      <div class="scale">{SCALE.map((s, k) => <span key={k} style={{ '--k': `rgb(${s[1]} ${s[2]} ${s[3]})` }}>{(s[0] / 25.4).toFixed(2)}</span>)}<em>in/h</em></div>
    </div>
  );
}
