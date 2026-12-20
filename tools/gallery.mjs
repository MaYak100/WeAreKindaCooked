// Dev helper: node tools/gallery.mjs <out.png> <mod,mod,...> [intensity] [t1,t2,t3,t4]   one row per attack module, four moments each
import { chromium } from 'playwright-core';
const [out, mods, inten = '0.4', times = '0.75,1.5,2.4,3.6', boss = 'kaspersky'] = process.argv.slice(2);
const ts = times.split(',').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 600)));
await p.goto('http://localhost:5173/?auto=solo&god=1&bot=1&boss=' + boss);
await p.waitForTimeout(3400);
const shots = [];
for (const mod of mods.split(',')) {
  const t0 = await p.evaluate(async ([spec, I]) => {
    const [mod, bossId] = spec.split('@');
    const A = await import('/src/attacks/index.ts'), M = await import('/src/config/modules.ts'), R = await import('/src/core/rng.ts'), B = await import('/src/config/bosses.ts');
    const s = window.wakc.session, h = s.host, d = M.moduleDef(mod), rng = new R.Rng(5);
    h.director.delay(1e9); h.hp = h.boss.hpMax; h.clearAll([]); h.director.active = [];
    let over; if (bossId) { const bd = B.BOSSES[bossId]; over = [...bd.uniques, ...bd.shared, ...(bd.extra ?? [])].find((x) => x.mod === mod)?.knobs; }
    h.launch({ mod, t: 0, seed: 77, p: A.resolveKnobs(d.knobs, over, I, rng), bi: 0, d: { k: {} } }, mod);
    return performance.now();
  }, [mod, Number(inten)]);
  for (const t of ts) {
    await p.waitForFunction((x) => performance.now() >= x, t0 + t * 1000, { polling: 10 });
    shots.push({ mod, t, d: (await p.screenshot({ clip: await p.evaluate(() => { const l = window.wakc.scene.layout; return { x: (l.ax - 30) * l.px, y: (l.ay - 18) * l.px, width: 468 * l.px, height: 270 * l.px }; }), type: 'jpeg', quality: 80 })).toString('base64') });
  }
}
const g = await b.newPage({ viewport: { width: 1600, height: 100 } });
await g.setContent(`<body style="margin:0;background:#333;display:grid;grid-template-columns:repeat(${ts.length},1fr);gap:4px;font:12px monospace;color:#fff">` + shots.map((s) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${s.d}"><b style="position:absolute;left:4px;top:2px;background:#000a;padding:1px 4px">${s.mod} ${s.t}s</b></div>`).join('') + '</body>');
await g.waitForTimeout(200);
await g.screenshot({ path: out, fullPage: true });
await b.close();
