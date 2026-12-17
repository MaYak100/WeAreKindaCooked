// Multiplayer smoke test: node tools/multi.mjs <players> <seconds> [extra query] [net=local|webrtc]
// Opens N tabs in one browser, hosts in the first, joins from the others, plays with bots and compares the states.
import { chromium } from 'playwright-core';
const [n = '3', secs = '60', extra = '', net = 'local'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const code = 'T' + Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
const tabs = [];
for (let i = 0; i < +n; i++) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(`[tab${i} pageerror]`, e.stack?.slice(0, 400)));
  p.on('console', (m) => { if (m.type() === 'error' || (net === 'webrtc' && m.type() === 'warning')) console.log(`[tab${i}]`, m.text().slice(0, 300)); });
  await p.goto(`http://localhost:5173/?net=${net === 'local' ? 'local' : 'p2p'}&room=${code}&auto=${i ? 'join' : 'host'}&bot=1&name=${['Анна', 'bob', 'kek', 'dan'][i]}&color=${i}&${extra}`);
  tabs.push(p);
}
const t0 = Date.now();
await tabs[0].waitForFunction((k) => window.wakc.session?.client.roster.length === k, +n, { timeout: 60000 });
console.log('everyone joined in', Date.now() - t0, 'ms, room', code);
await tabs[0].waitForTimeout(600);
for (let i = 0; i < +n; i++) await tabs[i].screenshot({ path: `shots/game/mp-lobby-${i}.png` });
await tabs[0].evaluate(() => window.wakc.start());
const state = () => { const s = window.wakc.session; if (!s) return { closed: document.body.innerText.slice(0, 200) }; const c = s.client; return { ph: c.phase, tier: c.tier, boss: Math.round(c.bossHp), me: Math.round(c.car.x) + ',' + Math.round(c.car.y) + ' ' + c.state + ' hp' + Math.round(c.hp), others: [...c.remotes.values()].map((r) => `${Math.round(r.x)},${Math.round(r.y)} ${r.state}`), clouds: c.clouds.length, atk: c.running.map((r) => r.e.id).join(','), rtt: Math.round(s.clock.rtt * 1000) }; };
const end = Date.now() + +secs * 1000;
let k = 0;
while (Date.now() < end) {
  await tabs[0].waitForTimeout(5000);
  const st = await Promise.all(tabs.map((t) => t.evaluate(state)));
  console.log('---', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  st.forEach((s, i) => console.log(i, JSON.stringify(s)));
  if (k++ % 3 === 0) await Promise.all(tabs.map((t, i) => t.screenshot({ path: `shots/game/mp-${k}-${i}.png` })));
}
if (extra.includes('hostleave')) {
  await tabs[0].close(); await tabs[1].waitForTimeout(2500);
  console.log('after host left:', JSON.stringify(await tabs[1].evaluate(state))); await tabs[1].screenshot({ path: 'shots/game/mp-hostleft.png' });
}
await b.close();
