// Drives the built app at phone size against live feeds, then with failures and rain simulated. Usage: node e2e/smoke.mjs <url> <shots dir>
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [, , url, out] = process.argv, b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu'] });
fs.mkdirSync(out, { recursive: true }); let bad = 0; const check = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) bad++; };
const open = async (o = {}, setup) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...o }), p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); if (setup) await setup(p, c); await p.goto(url); return { c, p, errs }; };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click(), hero = (p) => p.locator('.hero h2').innerText();
const live = (async () => {
  const { p, errs } = await open(); await p.locator('.hero').waitFor(); await p.waitForFunction(() => /min old/.test(document.querySelector('.hero')?.textContent ?? ''), null, { timeout: 25000 }).catch(() => {}); await p.waitForTimeout(2500);
  check('hero', !!(await hero(p)), await hero(p)); check('18 rows', (await p.locator('.row').count()) === 18); check('radar live', /Radar \d+ min old/.test(await p.locator('.hero').innerText()));
  const top = await p.locator('.row').first().boundingBox(); console.log('     first row at y', Math.round(top.y));
  await p.screenshot({ path: out + '/1-control.png' }); await p.screenshot({ path: out + '/1-control-full.png', fullPage: true });
  await p.locator('.row').nth(4).click(); check('hole detail', /Par 4, 513/.test(await p.locator('.detail').innerText()));
  for (const [i, t] of ['Circuit', 'Radar', 'Telemetry', 'Pit wall'].entries()) { await tab(p, t); await p.waitForTimeout(t === 'Radar' ? 6000 : 400); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(t + ' fits', over <= 0, over || ''); await p.screenshot({ path: `${out}/${i + 2}-${t.replace(' ', '')}.png`, fullPage: true }); if (t === 'Pit wall') console.log((await p.locator('.feeds').innerText()).replace(/\n+/g, ' | ')); }
  check('no page errors', !errs.length, errs.join(';'));
})();
const down = (async () => {
  const { p, errs } = await open({}, (p) => p.route(/amazonaws|open-meteo|weather\.gov/, (r) => r.abort())); await p.waitForTimeout(1500);
  check('all feeds down is not dry', (await hero(p)) === 'No forecast', await hero(p)); await tab(p, 'Pit wall'); check('faults shown', (await p.locator('.feeds .bad').count()) >= 4); await p.screenshot({ path: out + '/6-down.png' }); check('no errors when down', !errs.length, errs.join(';'));
})();
const mid = (async () => {
  const t = new Date('2026-12-30T17:05:00Z'); const { p } = await open({}, async (p) => { await p.clock.setFixedTime(t); await p.route(/amazonaws/, (r) => r.abort());
    await p.route(/alerts\/active/, (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { features: [{ id: 'x', properties: { event: 'Tornado Warning', severity: 'Extreme', onset: '2026-12-30T09:00:00-08:00', ends: '2026-12-30T10:00:00-08:00', instruction: 'TEST' } }] } })); });
  await p.waitForTimeout(3500); check('mid-round pins current hole', (await p.locator('.row.me .n').innerText()) === '7', await p.locator('.row.me').innerText().then((x) => x.replace(/\n/g, ' '))); check('red flag', await p.locator('.redflag').isVisible()); check('radar missing is stated', /unavailable/.test(await p.locator('.hero').innerText()));
  await p.screenshot({ path: out + '/7-midround.png' }); await p.locator('.row').nth(8).click(); await p.locator('.detail button').click(); check('hole tap re-times', (await p.locator('.row').nth(8).innerText()).includes('9:05')); await p.reload(); await p.waitForTimeout(800); check('hole tap survives reload', (await p.locator('.row').nth(8).innerText()).includes('9:05'));
})();
const offline = (async () => { const { p, c } = await open(); await p.waitForTimeout(6000); await c.setOffline(true); await p.reload().catch(() => {}); await p.waitForTimeout(1000); check('opens offline with saved forecast', (await p.locator('.row').count()) === 18 && (await hero(p)) !== 'No forecast'); })();
const small = (async () => { const { p } = await open({ viewport: { width: 320, height: 640 } }); await p.waitForTimeout(3000); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check('320 px fits', over <= 0, over || ''); await p.screenshot({ path: out + '/8-small.png', fullPage: true }); })();
// Replays a real storm from the radar archive: 1 January 2026, with a shower tracked 14 minutes out.
const storm = (async () => {
  const t = new Date('2026-01-01T09:40:00Z'), { p, errs } = await open({}, async (p) => { await p.clock.install({ time: new Date(+t + 4 * 60e3) }); await p.addInitScript((m) => localStorage.setItem('round', JSON.stringify({ teeMin: m, paceMin: 255 })), (((t.getUTCHours() + 16) % 24) * 60 + t.getUTCMinutes() + 1410) % 1440); });
  await p.waitForFunction(() => /Rain (within|in) /.test(document.querySelector('.hero h2')?.textContent ?? ''), null, { timeout: 25000 }).catch(() => {});
  check('past storm gives a countdown', /^Rain (within|in) .*min$/.test(await hero(p)), await hero(p)); await p.screenshot({ path: out + '/9-storm.png' }); await tab(p, 'Radar'); await p.waitForTimeout(4000); check('rain track text', /Expected between/.test(await p.locator('.track').innerText()), (await p.locator('.track p').innerText())); await p.screenshot({ path: out + '/10-storm-radar.png' }); check('no storm errors', !errs.length, errs.join(';'));
})();
for (const r of await Promise.allSettled([live, down, mid, offline, small, storm])) if (r.status === 'rejected') check('run', false, r.reason.message);
await b.close(); process.exit(bad ? 1 : 0);
