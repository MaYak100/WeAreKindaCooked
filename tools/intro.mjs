// Dev helper: node tools/intro.mjs <outDir> <t1,t2,...> [WxH]   frames of the intro as PNG (dev server must be running)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [out = 'shots', times = '0,1,2.6,5,6.3,8,10,11.5', size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage({ viewport: { width, height } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text()); });
await p.goto('http://localhost:5173/intro-preview.html?bare');
await p.waitForFunction(() => window.show);
await p.waitForTimeout(500);
for (const t of times.split(',')) {
  const ms = await p.evaluate((v) => { const a = performance.now(); window.show(v); document.getElementById('cv').getContext('2d').getImageData(0, 0, 1, 1); return performance.now() - a; }, Number(t));
  await p.screenshot({ path: `${out}/t${t}.png` });
  console.log(t, ms.toFixed(1) + ' ms');
}
await b.close();
