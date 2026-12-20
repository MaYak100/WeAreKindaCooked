// Smoke test of the attack lab: plays every entry for a moment, checks rating, notes, pause, the window dials, copying and saving.
// Saving goes to memory: the author's feedback/attacks.json is never touched. `node tools/lab.mjs short` skips most entries.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const p = await ctx.newPage();
let file = '{}';
await p.route('**/__lab', (r) => { if (r.request().method() === 'POST') { file = r.request().postData(); return r.fulfill({ json: { ok: true } }); } return r.fulfill({ body: file, contentType: 'application/json' }); });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 400)));
p.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 200)); });
await p.goto('http://localhost:5173/');
await p.waitForTimeout(1800);
await p.screenshot({ path: 'shots/game/lab-menu.png' });
await p.click('.lab-open');
await p.waitForTimeout(4500);
await p.screenshot({ path: 'shots/game/lab-catalog.png' });
// The lab opens with its catalogue on the screen: pick the first shared attack there.
await p.fill('.cat-search', 'Walls');
await p.keyboard.press('Enter');
await p.waitForTimeout(1500);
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
// The dials: earlier by 2 s, half the time, back to the game's own.
const copied = async () => { await p.click('.lab-copy'); await p.waitForTimeout(200); return `${await p.textContent('.lab-state')}\n${await p.evaluate(() => navigator.clipboard.readText())}`; };
for (let i = 0; i < 10; i++) await p.keyboard.press('-');
await p.waitForTimeout(12000);
await p.screenshot({ path: 'shots/game/lab-window.png' });
console.log('dials:', await p.innerText('.lab-dials'), '|', await p.textContent('.lab-stats'), '|', await p.textContent('.lab-meter'));
console.log('copy 1:', await copied());
await p.keyboard.press('9');
console.log('copy 2, only the dial is new:', await copied());
console.log('copy 3, nothing new:', await copied());
await p.click('.lab-dials button');
console.log('copy 4, the dial is back:', await copied());
await p.keyboard.press('l');
await p.waitForTimeout(600);
const n = process.argv[2] ? 4 : await p.evaluate(() => Number(document.querySelector('.lab').dataset.items));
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
console.log('closed, menu visible:', await p.isVisible('.lab-open'), 'file:', file.slice(0, 1600));
await b.close();
