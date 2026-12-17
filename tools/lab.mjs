// Smoke test of the attack lab: plays every entry for a moment, checks rating, notes, pause and the saved file.
import { chromium } from 'playwright-core';
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('feedback/attacks.json')) { console.log('feedback/attacks.json holds real notes: not running, the test would add to it.'); process.exit(1); }
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 400)));
p.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 200)); });
await p.goto('http://localhost:5173/');
await p.waitForTimeout(1800);
await p.screenshot({ path: 'shots/game/lab-menu.png' });
await p.click('.lab-open');
await p.waitForTimeout(4500);
await p.screenshot({ path: 'shots/game/lab-1.png' });
const t = () => p.evaluate(() => window.wakc.session.clock.now());
await p.keyboard.press('4');
await p.keyboard.press('c');
await p.keyboard.press('n');
await p.keyboard.type('test note 123 [ ]');
const a = await t(); await p.waitForTimeout(1500); const c = await t();
console.log('paused while typing:', (c - a).toFixed(3), 's of game time in 1.5 s');
await p.keyboard.press('Control+Enter');
await p.waitForTimeout(900);
console.log('resumed, next attack:', await p.textContent('.lab h2'), '| time moves:', (await t()) > c);
// The same attack inside a normal fight, with its own marks.
await p.keyboard.press('[');
await p.click('.lab-tier:nth-of-type(2)');
await p.keyboard.press('l');
await p.waitForTimeout(9000);
await p.keyboard.press('2'); await p.keyboard.press('v');
await p.keyboard.press('t'); await p.waitForTimeout(6000);
await p.screenshot({ path: 'shots/game/lab-main.png' });
console.log('as in a fight, main size:', await p.textContent('.lab-meter'), '|', await p.textContent('.lab-stats'));
await p.screenshot({ path: 'shots/game/lab-layered.png' });
await p.keyboard.press('l');
await p.waitForTimeout(600);
const n = process.argv[2] ? 4 : await p.evaluate(() => document.querySelectorAll('.lab-list option').length);
const quiet = [];
for (let i = 1; i < n; i++) {
  await p.keyboard.press(']');
  await p.waitForTimeout(1900);
  const r = await p.evaluate(() => { const s = window.wakc.session; return { t: document.querySelector('.lab-sub').textContent + ' / ' + document.querySelector('.lab h2').textContent, run: s.client.running.length, ph: s.client.phase, st: s.client.state }; });
  if (!r.run || r.ph !== 'fight' || r.st !== 'alive') quiet.push(r);
}
console.log('entries', n, 'not playing:', JSON.stringify(quiet));
await p.screenshot({ path: 'shots/game/lab-2.png' });
await p.click('.lab-x'); await p.waitForTimeout(700);
console.log('closed, menu visible:', await p.isVisible('.lab-open'), 'file:', readFileSync('feedback/attacks.json', 'utf8').slice(0, 1600));
await b.close();
