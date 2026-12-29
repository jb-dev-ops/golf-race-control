import type { Grid, Period } from '../forecast/nws';
import { valueAt } from '../forecast/nws';
import type { ModelSeries } from '../forecast/openmeteo';
import type { HoleRow } from '../round/merge';
import { clock, compass } from './format';
const W = 360, H = 78, N = 60;
type Series = { name: string; cls: string; v: (number | undefined)[] };
function Chart({ title, unit, series, rows, at, max, digits = 0 }: { title: string; unit: string; series: Series[]; rows: HoleRow[]; at: number; max?: number; digits?: number }) {
  const all = series.flatMap((s) => s.v).filter((x): x is number => x !== undefined); if (!all.length) return <section class="tel"><h3>{title}</h3><p class="empty">No data from this source.</p></section>;
  const hi = Math.max(max ?? 0, ...all), lo = max !== undefined ? 0 : Math.min(...all) - 2, top = max !== undefined ? hi * 1.08 : hi + 2, a = rows[0].slot.start, b = rows[17].slot.end, X = (t: number) => ((t - a) / (b - a)) * W, Y = (v: number) => H - ((v - lo) / (top - lo)) * (H - 6);
  const k = Math.min(N, Math.max(0, Math.round(((at - a) / (b - a)) * N)));
  return (
    <section class="tel"><h3>{title}<span>{series.map((s) => <i key={s.name} class={s.cls}>{series.length > 1 ? s.name + ' ' : ''}<b>{s.v[k] === undefined ? '–' : s.v[k]!.toFixed(digits)}</b></i>)} {unit}</span></h3>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${title}, peak ${Math.max(...all).toFixed(digits)} ${unit}`}>
        {rows.map((r) => <path key={r.hole.n} class={r.hole.n % 6 === 1 ? 'tick big' : 'tick'} d={`M${X(r.slot.start)} 0V${H}`} />)}
        {series.map((s) => <path key={s.name} class={'trace ' + s.cls} d={s.v.reduce((d, v, i) => (v === undefined ? d : d + `${d && s.v[i - 1] !== undefined ? 'L' : 'M'}${((i / N) * W).toFixed(1)} ${Y(v).toFixed(1)}`), '')} />)}
        <path class="cursor" d={`M${X(at)} 0V${H}`} />
      </svg>
      <div class="ends"><span>{Math.max(...all).toFixed(digits)} {unit} peak</span></div>
    </section>
  );
}
export function Telemetry({ models, grid, rows, at }: { models: ModelSeries[]; grid?: Grid; rows: HoleRow[]; at: number }) {
  const a = rows[0].slot.start, b = rows[17].slot.end, ts = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N - (i === N ? 1 : 0));
  const g = (p: Period[] | undefined, f = (x: number) => x) => ts.map((t) => { const v = p && valueAt(p, t); return v === undefined ? undefined : f(v); }), dir = grid && valueAt(grid.windFrom, at);
  return (
    <div class="telemetry">
      <Chart title="Rain by model" unit="in/h" digits={2} max={0.1} rows={rows} at={at} series={models.map((m, i) => ({ name: m.name, cls: 'm' + i, v: ts.map((t) => m.steps.find((s) => t >= s.start && t < s.end)?.inPerHour) }))} />
      <Chart title={'Wind' + (dir === undefined ? '' : ' from ' + compass(dir))} unit="mph" max={20} rows={rows} at={at} series={[{ name: 'Gust', cls: 'm3', v: g(grid?.gustKmh, (x) => x / 1.609) }, { name: 'Steady', cls: 'm1', v: g(grid?.windKmh, (x) => x / 1.609) }]} />
      <Chart title="Official rain and thunder chance" unit="%" max={100} rows={rows} at={at} series={[{ name: 'Rain', cls: 'm1', v: g(grid?.pop) }, { name: 'Thunder', cls: 'm4', v: g(grid?.thunder) }]} />
      <Chart title="Air temperature" unit="°F" rows={rows} at={at} series={[{ name: 'Air', cls: 'm3', v: g(grid?.tempC, (x) => x * 1.8 + 32) }]} />
      <p class="note">Vertical lines mark each tee. Official chances cover several hours, not one hole.</p>
      <div class="axis"><span>{clock(a)} tee</span><span>{clock(rows[9].slot.start)} turn</span><span>{clock(b)} finish</span></div>
    </div>
  );
}
