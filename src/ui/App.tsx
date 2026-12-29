import { useMemo, useState } from 'preact/hooks';
import { course } from '../course/course';
import { buildSlots, MIN } from '../course/schedule';
import { valueAt } from '../forecast/nws';
import { MODEL_COUNT } from '../forecast/openmeteo';
import { inches, intensity, mergeHoles, outlookAt, radarNow, statement, wetMinutes, type Compound, type HoleRow } from '../round/merge';
import { age, clock, clockAp, compass, dayClock, weekday, windWord } from './format';
import { Circuit, RadarLoop } from './Maps';
import { Telemetry } from './Telemetry';
import { holeRate, useData, useNow, useRound, useSettings } from './store';
const TABS = ['Control', 'Circuit', 'Radar', 'Telemetry', 'Pit wall'] as const;
const WORD: Record<Compound, string> = { SLICK: 'Dry', INTER: 'Light', WET: 'Wet', UNKNOWN: 'No call' };
/** Fainter blocks mean fewer models agree. */
const strength = (s: { compound: Compound; wet: number; seen: number }) => (s.compound === 'INTER' || s.compound === 'WET' ? 0.35 + 0.65 * (s.wet / s.seen) : 1);
const groundWord = (g: { recentIn: number; lastRain?: number }) => (g.lastRain ? `${g.recentIn.toFixed(2)} in, last rise ${clockAp(g.lastRain)}` : 'No new rain');
function Tape({ rows, at, now }: { rows: HoleRow[]; at: number; now: number }) {
  const a = rows[0].slot.start, b = rows[17].slot.end, x = (t: number) => ((t - a) / (b - a)) * 100 + '%';
  return <div class="tape" role="img" aria-label="Rain outlook across the round"><div class="cells">{rows.map((r) => <div key={r.hole.n} style={{ flexGrow: r.slot.end - r.slot.start }}><span>{r.steps.map((s) => <i key={s.at} class={s.compound} style={{ opacity: strength(s) }} />)}</span><b>{r.hole.n}</b></div>)}</div>{now >= a && now <= b && <u class="now" style={{ left: x(now) }} />}{at !== now && <u class="at" style={{ left: x(at) }} />}</div>;
}
export function App() {
  const now = useNow(15_000), [set, save] = useSettings(), d = useData(), { tee, slots, fix, setFix } = useRound(now, set), [tab, setTab] = useState<(typeof TABS)[number]>('Control'), [scrub, setScrub] = useState<number>(), [open, setOpen] = useState<number>();
  // A forecast older than 3 hours is treated as missing, so old data can never look current.
  const fresh = (t?: number) => t !== undefined && now - t < 180 * MIN, models = fresh(d.modelsAt) ? d.models : [], grid = fresh(d.gridAt) ? d.grid : undefined;
  const rows = useMemo(() => mergeHoles(course.holes, slots, models, grid), [slots, models, grid]);
  const end = slots[17].end, playing = now >= tee && now < end, at = Math.min(end - 1, Math.max(tee, scrub ?? now)), live = scrub === undefined;
  const cur = rows.find((r) => at >= r.slot.start && at < r.slot.end) ?? rows[0], last = d.frames.at(-1), here = playing ? rows.find((r) => now < r.slot.end)!.hole.n : 1;
  const radar = radarNow(holeRate(last, here), last?.validAt, now), wetStation = d.obs.find((o) => o.rain && now - o.at < 90 * MIN), wetGauge = d.gauges.find((g) => g.lastRain && now - g.lastRain < 30 * MIN), gaugeName = (id: string) => course.gauges.list.find((g) => g.id === id)?.name ?? id, say = statement(rows, radar, wetGauge ? gaugeName(wetGauge.id) + ' gauge' : wetStation?.name.split(',')[0], now);
  const pop = grid && valueAt(grid.pop, at), thunder = grid && Math.max(0, ...grid.thunder.filter((p) => p.end > Math.max(now, tee) && p.start < end).map((p) => p.value));
  const options = [0, 45, 90].map((m) => { const s = buildSlots(course.holes, tee + m * MIN, set.paceMin), r = mergeHoles(course.holes, s, models, grid); return { m, t: tee + m * MIN, wet: wetMinutes(r), gust: Math.max(0, ...r.map((x) => x.gustMph ?? 0)) }; });
  const best = Math.min(...options.map((o) => o.wet ?? Infinity)), gap = options[0].wet === undefined ? undefined : options[0].wet - best;
  const alerts = d.alerts.filter((a) => !a.end || a.end > now), red = alerts.some((a) => a.red && a.start <= now), covers = (a: { start: number; end?: number }) => a.start < end && (a.end ?? Infinity) > tee;
  const tele = (v: number | undefined, f = (x: number) => String(Math.round(x))) => (v === undefined ? '–' : f(v));
  const feeds = [
    { name: 'Rain radar', src: 'NOAA MRMS, every 2 min', at: last?.validAt, err: d.errors.radar, amber: 7, extra: d.decodeMs ? `Decoded in ${d.decodeMs} ms on this device` : '' },
    { name: 'Rain models', src: `${models.map((m) => m.name).join(', ') || 'none'} via Open-Meteo`, at: d.modelsAt, err: d.errors.models, amber: 30, extra: `${models.length} of ${MODEL_COUNT} models answering. Age is the time since download` },
    { name: 'Official forecast', src: 'National Weather Service grid', at: d.grid?.updated, err: d.errors.grid, amber: 480, extra: '' },
    { name: 'Alerts', src: 'National Weather Service', at: d.alertsAt, err: d.errors.alerts, amber: 30, extra: `${alerts.length} active` },
    ...course.gauges.list.map((c) => { const g = d.gauges.find((x) => x.id === c.id); return { name: `${c.name} rain gauge`, src: `${c.where} of the course`, at: g?.at, err: d.errors.gauges, amber: 90, extra: g ? groundWord(g) : '' }; }),
    ...(d.obs.length ? d.obs : []).map((o) => ({ name: o.name.split(',')[0], src: `Station ${o.station}`, at: o.at, err: undefined, amber: 90, extra: o.text || 'No weather text reported' })),
  ];
  const ground = [...course.gauges.list.map((c) => { const g = d.gauges.find((x) => x.id === c.id); return { k: c.id, name: c.name, where: c.where, wet: !!g?.lastRain && now - g.lastRain < 60 * MIN, text: g && now - g.at < 90 * MIN ? groundWord(g) : 'No recent report', at: g?.at }; }), ...d.obs.filter((o) => o.station === 'KAVX' || o.station === 'KTOA').map((o) => ({ k: o.station, name: o.station === 'KAVX' ? 'Catalina airport' : 'Torrance airport', where: o.station === 'KAVX' ? '23 mi south, upwind in a south wind' : '5 mi north', wet: o.rain && now - o.at < 90 * MIN, text: now - o.at < 90 * MIN ? o.text || 'No weather text' : 'No recent report', at: o.at }))];
  const scrubber = <div class="scrub"><input type="range" aria-label="Time in round" min={tee} max={end - 1} step={MIN} value={at} onInput={(e) => setScrub(+e.currentTarget.value)} /><div><b>{clockAp(at)}</b><span>Hole {cur.hole.n} · {WORD[outlookAt(models, at).compound]}</span><button disabled={live} onClick={() => setScrub(undefined)}>{playing ? 'Now' : 'Tee time'}</button></div></div>;
  const stateWord = radar.state === 'none' ? 'Radar unavailable' : `Radar ${age(radar.validAt, now)}`;
  return (
    <div class={'app' + (red ? ' red' : '')}>
      <header><h1>{course.name}</h1><span>{weekday(tee)}, tee {clockAp(tee)}</span></header>
      <main>
        {red && <div class="redflag" role="alert"><b>Red flag</b><p>Official warning in effect. Get to a building or a closed, hard-topped car.</p></div>}
        {tab === 'Control' && <>
          {(alerts.length > 0 || (thunder ?? 0) >= 5) && <details class="msgs"><summary><b>{alerts.length || '!'}</b><span>{alerts[0] ? `${alerts[0].event}${alerts[0].start > now ? ' from ' + dayClock(alerts[0].start) : ' in effect'}` : 'Thunder is possible'}<small>{alerts.slice(1).map((a) => `${a.event}${a.start > now ? ' from ' + dayClock(a.start) : ' in effect'}`).join('. ')}</small></span></summary>
            {alerts.map((a) => <div key={a.id}><h4>{a.event}</h4><p>{a.start > now ? `Starts ${dayClock(a.start)}` : 'In effect'}{a.end ? `, until ${dayClock(a.end)}` : ''}. {covers(a) ? 'Covers your round.' : 'Outside your round.'}</p>{a.instruction && <p class="ins">{a.instruction}</p>}</div>)}
            <div><h4>Lightning</h4><p>{thunder === undefined ? 'No thunder forecast available.' : `Thunder chance up to ${thunder}% during your round.`} This app does not detect lightning. If you hear thunder, go inside and wait 30 minutes after the last clap.</p></div></details>}
          <section class={'hero ' + say.tone} aria-live="polite"><div class="top"><span>{radar.state === 'dry' ? 'Dry on radar now' : radar.state === 'rain' ? 'Live radar' : 'No live radar'}</span><span>{stateWord}</span></div><h2>{say.big}</h2><p>{say.line}</p></section>
          <div class="chips"><div><span>Air</span><b>{tele(grid && valueAt(grid.tempC, at), (x) => Math.round(x * 1.8 + 32) + '°')}</b></div><div><span>Humidity</span><b>{tele(grid && valueAt(grid.humidity, at), (x) => x + '%')}</b></div><div><span>Wind</span><b>{cur.windFrom === undefined ? '–' : `${compass(cur.windFrom)} ${tele(cur.windMph)}`}</b></div><div><span>Gust</span><b>{tele(cur.gustMph)}</b></div><div><span>Rain chance</span><b>{tele(pop, (x) => x + '%')}</b></div></div>
          <p class="when">At {clockAp(at)}. Wind in mph. Rain chance is official and covers several hours.</p>
          <Tape rows={rows} at={at} now={now} />{scrubber}
          <section class="tower"><div class="head"><span>Hole</span><span>Tee off</span><span>Rain outlook</span><span>Models</span><span>Wind mph</span><span /></div>
            {rows.map((r) => <div key={r.hole.n}>{r.hole.n % 6 === 1 && <h3>Sector {(r.hole.n - 1) / 6 + 1}</h3>}
              <button class={'row' + (r.hole.n === cur.hole.n && (playing || !live) ? ' me' : '')} aria-expanded={open === r.hole.n} onClick={() => setOpen(open === r.hole.n ? undefined : r.hole.n)}><b class="n">{r.hole.n}</b><span>{clock(r.slot.start)}</span><span class="ms">{r.steps.map((s) => <i key={s.at} class={s.compound} style={{ opacity: strength(s) }} />)}</span><span>{r.seen ? `${r.wet}/${r.seen}` : '–'}</span><span class="w">{windWord(r.headMph, r.crossMph)}</span><em class={r.compound}>{WORD[r.compound]}</em></button>
              {open === r.hole.n && <div class="detail"><p>Par {r.hole.par}, {r.hole.yards} yards from the back tee. {clockAp(r.slot.start)} to {clockAp(r.slot.end)}.</p><p>{r.seen ? `${r.wet} of ${r.seen} models bring rain. The wettest shows ${r.maxInPerHour.toFixed(2)} in/h (${intensity(r.maxInPerHour).toLowerCase()}).` : 'No model data.'}{r.gustMph ? ` Gusts to ${Math.round(r.gustMph)} mph.` : ''}</p><p>{(() => { const q = holeRate(last, r.hole.n); return q === undefined || Number.isNaN(q) || !last || now - last.validAt > 15 * MIN ? 'No live radar reading here.' : `Radar here now: ${q >= 0.25 ? inches(q).toFixed(2) + ' in/h' : 'dry'}.`; })()}</p><button onClick={() => { setFix({ hole: r.hole.n, at: Date.now() }); setScrub(undefined); }} disabled={now < tee - 60 * MIN}>I'm on hole {r.hole.n} now</button>{now < tee - 60 * MIN && <small>Opens an hour before your tee time.</small>}</div>}
            </div>)}
            {fix && <p class="note">Later holes are timed from hole {fix.hole} at {clockAp(fix.at)}. <button class="link" onClick={() => setFix(undefined)}>Reset</button></p>}
          </section>
          <section class="strategy"><h3>Tee time strategy</h3><div>{options.map((o) => <div key={o.m} class={o.wet !== undefined && o.wet === best && gap ? 'best' : ''}><span>{clock(o.t)}{o.m === 0 ? ' yours' : ''}</span><b>{o.wet ?? '–'}<small> wet min</small></b><span>Gust {Math.round(o.gust) || '–'}</span></div>)}</div><p>{gap === undefined ? 'Waiting for enough models.' : gap > 5 ? `${clock(options.find((o) => o.wet === best)!.t)} is ${gap} minutes drier than your time.` : 'No later start here is meaningfully drier.'}</p></section>
          <section class="setup"><h3>Your round</h3><label>Tee time<input type="time" value={`${String(Math.floor(set.teeMin / 60)).padStart(2, '0')}:${String(set.teeMin % 60).padStart(2, '0')}`} onChange={(e) => { const [h, m] = e.currentTarget.value.split(':').map(Number); if (!Number.isNaN(h) && !Number.isNaN(m)) { save({ teeMin: h * 60 + m }); setScrub(undefined); } }} /></label><label>Pace<select value={set.paceMin} onChange={(e) => save({ paceMin: +e.currentTarget.value })}>{[210, 225, 240, 255, 270, 285, 300, 330].map((m) => <option key={m} value={m}>{Math.floor(m / 60)} h {m % 60 ? (m % 60) + ' min' : ''}</option>)}</select></label><p>Golf shop <a href={'tel:' + course.phone}>{course.phone}</a></p></section>
        </>}
        {tab === 'Circuit' && <><Circuit rows={rows} at={at} current={cur.hole.n} rain={live && playing && radar.state !== 'none' ? (radar.state === 'rain' ? 'INTER' : 'SLICK') : outlookAt(models, at).compound} onHole={(n) => setScrub(rows[n - 1].slot.start)} /><div class="key"><span class="SLICK">Dry</span><span class="INTER">Light</span><span class="WET">Moderate or more</span></div>{scrubber}<p class="note">Holes are coloured by the rain outlook for when you play them. Tap a hole to jump to it.</p></>}
        {tab === 'Radar' && <><RadarLoop frames={d.frames} now={now} /><section class="ground"><h3>On the ground</h3>{ground.map((g) => <div key={g.k}><i class={g.wet ? 'INTER' : 'none'} /><p><b>{g.name}</b>{g.where}</p><p class="r"><b>{g.text}</b>{age(g.at, now)}</p></div>)}</section><p class="note">Observed rain only. The course covers about six radar squares, and rain can drift between the radar beam and the ground.</p></>}
        {tab === 'Telemetry' && <><Telemetry models={models} grid={grid} rows={rows} at={at} />{scrubber}</>}
        {tab === 'Pit wall' && <><section class="feeds"><h3>Sources</h3>{feeds.map((f) => { const bad = !f.at || f.err, old = f.at && now - f.at > f.amber * MIN; return <div key={f.name}><i class={bad ? 'bad' : old ? 'old' : 'ok'}>{bad ? 'Fault' : old ? 'Late' : 'Live'}</i><p><b>{f.name}</b>{f.src}<small>{f.err ?? f.extra}</small></p><span>{age(f.at, now)}</span></div>; })}</section>
          <section class="how"><h3>How to read it</h3><p>While the app is open, radar updates every 2 minutes, ground reports every 5 and forecasts every 10. It pauses in the background and catches up when you return.</p><p>Each hole counts how many of five weather models bring rain while you play it. Two or more means light rain gear. Two or more at 0.10 in/h means wet.</p><p>A radar countdown to the exact minute is not shown. Tests on recent showers found it was usually wrong.</p><h3>Credits</h3><p>Course map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL. <a href="trump-la.osm.json" target="_blank">Map data file</a>. Models by <a href="https://open-meteo.com/">Open-Meteo</a>, CC BY 4.0, combined into the outlook here. Radar, forecasts and alerts from NOAA and the National Weather Service. Coastline by Natural Earth. Personal project, not affiliated with the club or any racing series.</p></section></>}
      </main>
      <nav>{TABS.map((t) => <button key={t} class={t === tab ? 'on' : ''} aria-current={t === tab ? 'page' : undefined} onClick={() => { setTab(t); scrollTo(0, 0); }}>{t}</button>)}</nav>
    </div>
  );
}
