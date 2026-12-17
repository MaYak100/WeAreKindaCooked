// Dev helper: node tools/play.mjs <outPrefix> <query> <t1,t2,...seconds> [WxH]   screenshots of a running solo game
import { chromium } from 'playwright-core';
const [out, query, times, size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] });
const p = await b.newPage({ viewport: { width, height } });
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 500)));
await p.goto('http://localhost:5173/?' + query);
let at = 0;
for (const t of times.split(',').map(Number)) {
  await p.waitForTimeout(Math.max(0, (t - at) * 1000)); at = t;
  await p.screenshot({ path: `${out}-${t}.png` });
  console.log(t, JSON.stringify(await p.evaluate(() => { const c = window.wakc.session?.client; return c && { ph: c.phase, hp: Math.round(c.hp), boss: Math.round(c.bossHp), idx: c.phaseIdx, run: c.running.map((r) => r.name), fps: Math.round(window.wakc.scene.game.loop.actualFps) }; })));
}
await b.close();
