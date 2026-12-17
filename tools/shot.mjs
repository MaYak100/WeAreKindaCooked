// Dev helper: node tools/shot.mjs <url> <out.png> [waitMs] [WxH]
import { chromium } from 'playwright-core';
const [url, out, wait = '1000', size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width, height } });
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text()); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(url);
await p.waitForTimeout(Number(wait));
await p.screenshot({ path: out });
await b.close();
console.log('saved', out);
