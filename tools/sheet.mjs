// Dev helper: node tools/sheet.mjs <out.png> <cols> <img...>   joins screenshots into one sheet
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const [out, cols, ...files] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true });
const g = await b.newPage({ viewport: { width: 1800, height: 100 } });
await g.setContent(`<body style="margin:0;background:#333;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;font:13px monospace;color:#fff">` + files.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}"><b style="position:absolute;left:4px;bottom:2px;background:#000a;padding:1px 4px">${f.split('/').pop()}</b></div>`).join('') + '</body>');
await g.waitForTimeout(300);
await g.screenshot({ path: out, fullPage: true });
await b.close();
