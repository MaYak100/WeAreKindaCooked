// Dev helper: screenshots of the last phase of a boss. node tools/late.mjs <boss> <tier> <out> [n]
import { chromium } from 'playwright-core';
const [boss, tier, out, n = '4'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 500)));
await p.goto(`http://localhost:5173/?auto=solo&god=1&bot=1&boss=${boss}&tier=${tier}`);
await p.waitForTimeout(8000);
await p.evaluate(() => { const h = window.wakc.session.host; h.hp = h.boss.hpMax * 0.66; });
await p.waitForTimeout(9000);
await p.evaluate(() => { const h = window.wakc.session.host; h.hp = h.boss.hpMax * 0.33; });
for (let i = 0; i < +n; i++) { await p.waitForTimeout(4300); await p.screenshot({ path: `${out}-${i}.png`, clip: { x: 186, y: 72, width: 908, height: 550 } }); console.log(boss, await p.evaluate(() => window.wakc.session.client.running.map((r) => r.name + (r.e.mx ? '(mirrored)' : '') + (r.e.rev ? '(reversed)' : '')).join(', '))); }
await b.close();
