// Turns a raw Overpass reply (out geom) into the compact course file. Usage: node build-course.mjs raw.json out.json
import fs from 'node:fs';
const [, , inFile, outFile] = process.argv;
const els = JSON.parse(fs.readFileSync(inFile, 'utf8')).elements;
const r = (g) => g.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
const kinds = ['rough', 'penalty_area', 'water_hazard', 'fairway', 'tee', 'bunker', 'green'];
const shapes = Object.fromEntries(kinds.map((k) => [k, []]));
const holes = [];
for (const e of els) {
  const k = e.tags?.golf;
  if (k === 'hole') {
    const a = e.geometry[0], b = e.geometry.at(-1), c = Math.cos((a.lat * Math.PI) / 180);
    holes.push({ n: +e.tags.ref, par: +e.tags.par, bearing: Math.round(((Math.atan2((b.lon - a.lon) * c, b.lat - a.lat) * 180) / Math.PI + 360) % 360), line: r(e.geometry) });
  } else if (shapes[k]) {
    const rings = e.geometry ? [e.geometry] : (e.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry);
    for (const g of rings) if (g.length > 2) shapes[k].push(r(g));
  }
}
holes.sort((a, b) => a.n - b.n);
fs.writeFileSync(outFile, JSON.stringify({ license: 'ODbL-1.0', attribution: '© OpenStreetMap contributors', holes, shapes }));
console.log(holes.length, 'holes', Object.entries(shapes).map(([k, v]) => k + ':' + v.length).join(' '));
