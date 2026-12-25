/**
 * Dev-only preview of every UI state: ui-preview.html?s=menu|guide|connecting|lobby|wardrobe|hud|intro|deleted|upgrade|summary
 * wardrobe: with a wallet of its own that is not kept, &from=lobby, &tab=skin|color|eyes, &scripts=0, &all (everything found)
 * Extras: &n=1..4 players, &static, &dead, &toast, &join, &notice, &guest, &solo, &full, &pick, &phase, &boss=<id>, &best
 */
import { BOSS_TEXT } from '../config/bossText';
import type { BossId, PlayerInfo } from '../core/types';
import { UPGRADES } from '../config/upgrades';
import type { HudPlayer, LayoutInfo, UiCallbacks } from './api';
import { Backdrop } from '../intro/backdrop';
import { createUi } from './index';
import { CATALOG, KINDS, STARTER, type Kind } from '../config/shop';
import type { Look } from '../config/skins';
import { Wallet } from '../app/wallet';

const q = new URLSearchParams(location.search);
const state = q.get('s') ?? 'menu';
const log = (...a: unknown[]) => console.log('[ui]', ...a);

const cb: UiCallbacks = {
  onSolo: () => log('solo'), onHost: () => log('host'), onJoin: (c) => log('join', c),
  onProfile: (p) => { log('profile', p); onLook(p); }, onStart: () => log('start'), onLeave: () => log('leave'),
  onPick: (i) => log('pick', i), onBackToLobby: () => log('back'), onMute: (m) => log('mute', m), onVolume: (v) => log('volume', v), onArrow: (a) => log('arrow', a),
  onSound: () => {}, onIntro: () => log('intro'), onIntroStart: () => log('intro start'), onIntroSkip: () => log('intro skip'),
};

/** A wallet that lives as long as the page. */
const box = new Map<string, string>(), wallet = new Wallet({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } });
const fill = (scripts: number, all = false) => { box.clear(); box.set('wakc-wallet', JSON.stringify({ v: 1, scripts, found: Object.fromEntries(KINDS.map((k) => [k, all ? CATALOG[k].filter((id) => !STARTER[k].includes(id)) : []])) })); wallet.refresh(); };
fill(Number(q.get('scripts') ?? 250), q.has('all'));
let onLook: (l: Partial<Look>) => void = () => {};

const ui = createUi(document.getElementById('ui')!, cb, wallet);
(window as unknown as { ui: typeof ui }).ui = ui;

const screens = ['menu', 'guide', 'connecting', 'lobby', 'summary', 'wardrobe'];

/** Same maths as computeLayout() in src/render/scene.ts (dpr 1), so the preview matches the game. */
function layout(): LayoutInfo {
  const AW = 448, AH = 252, TITLE = 18, TASK = 12, PAD = 34;
  const w = innerWidth, h = innerHeight;
  const z = Math.max(1, Math.min(w / (AW + PAD * 2), h / (AH + TITLE + 14 + TASK + 22)));
  const uh = Math.ceil(h / z), room = w / z;
  const free = uh - TASK - (AH + TITLE + 3);
  const ax = Math.round((room - AW) / 2);
  const ay = TITLE + ((room - AW) / 2 < 70 ? Math.max(2, Math.min(free - 24, Math.round(free * 0.5))) : Math.max(2, Math.round(free * 0.5)));
  const px = z;
  const fake = document.getElementById('fake')!;
  fake.innerHTML = '';
  const add = (cls: string, st: Partial<CSSStyleDeclaration>) => {
    const d = document.createElement('div');
    d.className = cls;
    Object.assign(d.style, st);
    fake.append(d);
    return d;
  };
  // wallpaper sheets (calm on the left two thirds in the menu)
  const sheets: [string, string, string][] = [
    ['#1c1466', 'polygon(55% 0, 100% 0, 100% 100%, 40% 100%)', ''],
    ['#2a1c86', 'polygon(70% 0, 100% 0, 100% 70%, 62% 100%, 52% 100%)', ''],
    ['#3a27a8', 'polygon(82% 0, 100% 0, 100% 48%, 74% 92%)', ''],
    ['#2f4deb', 'polygon(100% 30%, 100% 100%, 80% 100%)', ''],
    ['#6a46ff', 'polygon(100% 62%, 100% 100%, 92% 100%)', ''],
  ];
  for (const [c, clip] of sheets) add('sheet', { inset: '0', background: c, clipPath: clip });
  if (!screens.includes(state)) {
    const ux = ax * px, uy = ay * px, uw = AW * px, uh2 = AH * px, tb = TITLE * px, b = 3 * px;
    add('win', { left: ux - b + 'px', top: uy - tb + 'px', width: uw + 2 * b + 'px', height: uh2 + tb + b + 'px' });
    add('arena', { left: ux + 'px', top: uy + 'px', width: uw + 'px', height: uh2 + 'px' });
    for (let i = 0; i < 3; i++) {
      add('wbtn', { left: ux + uw - (14 + i * 14) * px + 'px', top: uy - tb + 4 * px + 'px', width: 10 * px + 'px', height: 10 * px + 'px' });
    }
  } else if (state === 'menu' || state === 'guide') {
    add('lab', {}).textContent = 'Attack lab';
  }
  return { px, arena: { x: ax * px, y: ay * px, w: AW * px, h: AH * px }, titleBar: TITLE * px, view: { w, h } };
}
const apply = () => ui.setLayout(layout());
apply();
addEventListener('resize', apply);

const P: PlayerInfo[] = [
  { id: 'a', name: 'Mayak', color: 1, skin: 'mace', eyes: 'ink', host: true },
  { id: 'b', name: 'xX_DriftLord_Xx_extremely_long_name', color: 3, skin: 'sun', eyes: 'white', host: false },
  { id: 'c', name: 'Котик', color: 0, skin: 'club', eyes: 'sly', host: false },
  { id: 'd', name: 'snowball', color: 4, skin: 'cog', eyes: 'visor', host: false },
];
const ME: Look = { color: 2, skin: 'scallop', eyes: 'ink' };
const nPlayers = Math.max(1, Math.min(4, Number(q.get('n') ?? 4)));

const bossId = (q.get('boss') ?? 'defender') as BossId;
const boss = BOSS_TEXT[bossId];

/** Sample builds: many kinds (capped on the HUD), a repeat, a short one, none. */
const BUILDS = [['ram', 'shield', 'overclock', 'overclock', 'zip', 'cron'], ['wipe', 'boost', 'boost', 'grip'], ['phase', 'iframes'], []];

function hudPlayers(t: number): HudPlayer[] {
  const all: HudPlayer[] = [
    { ...P[0], hp: 100 - ((t * 7) % 70), maxHp: 125, state: 'alive', fade: 1, revive: 0, self: true, taken: BUILDS[0] },
    { ...P[1], hp: 22, maxHp: 100, state: 'alive', fade: 1, revive: 0, self: false, taken: BUILDS[1] },
    { ...P[2], hp: 0, maxHp: 100, state: 'dead', fade: 1 - ((t * 0.08) % 1), revive: (t * 0.2) % 1 > 0.5 ? (t * 0.2) % 0.5 * 2 : 0, self: false, taken: BUILDS[2] },
    { ...P[3], hp: 0, maxHp: 100, state: 'out', fade: 0, revive: 0, self: false, taken: BUILDS[3] },
  ];
  return all.slice(0, nPlayers);
}

function runHud(opts: { hp?: boolean } = {}) {
  ui.showHud(true);
  ui.setBoss({ id: bossId, name: boss.name, title: boss.title });
  ui.setTier(3, false);
  ui.setAbility({ name: 'Run as Admin', glyph: '[O]', ready: 0.4, key: 'E' });
  const t0 = performance.now();
  let lastPhase = 0;
  let lastSec = -1;
  const frame = () => {
    const t = (performance.now() - t0) / 1000;
    const frac = q.has('static') ? 0.58 : 1 - ((t * 0.06) % 1);
    const phase = frac > 2 / 3 ? 0 : frac > 1 / 3 ? 1 : 2;
    if (opts.hp !== false) ui.setBossHp(frac, phase);
    if (phase !== lastPhase && phase > 0) ui.phaseCall({ attack: boss.own[phase % boss.own.length], phase });
    lastPhase = phase;
    const sec = Math.floor(t * 2);
    if (sec !== lastSec) {
      lastSec = sec;
      ui.setPlayers(hudPlayers(q.has('static') ? 3 : t));
      ui.setAbility({ name: 'Run as Admin', glyph: '[O]', ready: q.has('static') ? 0.4 : Math.min(1, (t % 8) / 5), key: 'E' });
    }
    requestAnimationFrame(frame);
  };
  frame();
}

switch (state) {
  case 'menu':
  case 'guide': // the menu with the guide open (&best: with a best run)
    new Backdrop(ME).show();
    ui.showMenu({
      name: q.get('name') ?? 'Mayak', look: ME,
      joinCode: q.has('join') ? 'K7QX' : undefined,
      notice: q.has('notice') ? 'The host closed the laptop. Everyone was deleted.' : undefined,
      best: q.has('best') ? { tier: 4, bosses: 7, time: 754 } : null,
    });
    if (state === 'guide') setTimeout(() => document.querySelector<HTMLElement>('.menu-guide')?.click(), 700);
    break;
  case 'connecting':
    ui.showConnecting('Knocking on the room door...');
    break;
  case 'lobby': {
    const solo = q.has('solo');
    const show = (n: number, host = true) => ui.showLobby({
      code: solo ? null : 'K7QX', link: 'https://example.test/#K7QX', players: P.slice(0, n), selfId: 'a', isHost: host, maxPlayers: 4,
    });
    show(q.has('full') ? 4 : 3, !q.has('guest'));
    if (q.has('live')) {
      let n = 3;
      setInterval(() => { n = n === 4 ? 2 : n + 1; show(n, !q.has('guest')); }, 1500);
    }
    break;
  }
  case 'wardrobe': {
    if (q.get('from') === 'lobby') {
      const show = () => ui.showLobby({ code: 'K7QX', link: 'https://example.test/#K7QX', players: P.slice(0, 3), selfId: 'a', isHost: true, maxPlayers: 4 });
      show(); onLook = (l) => { Object.assign(P[0], l); show(); };
    } else {
      const back = new Backdrop(ME); let look = ME;
      back.show(); ui.showMenu({ name: 'Mayak', look, best: { tier: 4, bosses: 7, time: 754 } });
      onLook = (l) => { look = { ...look, ...l }; back.setLook(look); ui.showMenu({ name: 'Mayak', look, best: { tier: 4, bosses: 7, time: 754 } }); };
    }
    document.querySelector<HTMLElement>('.wd-enter')!.click();
    const tab = q.get('tab') as Kind | null;
    if (tab) document.querySelectorAll<HTMLElement>('.wd-tab')[KINDS.indexOf(tab)]?.click();
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;right:12px;bottom:10px;z-index:99;display:flex;gap:6px';
    for (const [name, f] of [['Закрыть всё', () => fill(250)], ['Открыть всё', () => fill(wallet.scripts, true)], ['+100', () => wallet.earn(100)]] as const) {
      const b = document.createElement('button'); b.textContent = name; b.onclick = f; bar.append(b);
    }
    document.body.append(bar);
    break;
  }
  case 'hud':
    runHud();
    ui.setDeadNote(q.has('dead') ? 'You got deleted. Wait for a friend to drive through your file.' : null);
    if (q.has('toast')) {
      ui.toast('snowball left the room', 'bad');
      ui.toast('Mayak restored snowball', 'good', 1);
      ui.toast('Gamepad connected');
    }
    break;
  case 'intro':
    runHud();
    ui.setBossHp(1, 0);
    ui.bossIntro({ id: bossId, name: boss.name, title: boss.title, quip: boss.quips[1], tier: 3 });
    if (q.has('deleted')) setTimeout(() => ui.bossDeleted({ name: boss.name, time: 83, scripts: 5 }), 2600);
    if (q.has('phase')) setTimeout(() => ui.phaseCall({ attack: 'Real-time Protection', phase: 2 }), 100);
    break;
  case 'deleted':
    runHud({ hp: false });
    ui.setBossHp(0, 2);
    ui.bossDeleted({ name: boss.name, time: 83, scripts: 5 });
    break;
  case 'upgrade': {
    runHud();
    const pick = ['ram', 'cron', 'turn'].map((id) => UPGRADES.find((u) => u.id === id)!);
    ui.showUpgrades(pick.map((u) => ({ id: u.id, name: u.name, desc: u.desc, tag: u.tag, glyph: u.glyph })), 12);
    ui.setPickStatus(1, 3);
    if (q.has('pick')) setTimeout(() => ui.navUpgrade(1), 1500), setTimeout(() => ui.navUpgrade(0), 2000);
    break;
  }
  case 'summary':
    ui.showSummary({
      isHost: !q.has('guest'), selfId: 'a', scripts: 42,
      bosses: (['defender', 'kaspersky', 'taskmgr', 'claude', 'defrag'] as BossId[]).map((id) => ({ id, name: BOSS_TEXT[id].name })),
      tier: 5, time: 754, killer: BOSS_TEXT.update.name, killerId: 'update',
      // n=2: Absolute + two leader tags; n=3: a runner-up; n=4: Idle Process. The second name is 16 characters, the longest a host lets through.
      players: [
        { ...P[0], distance: 48211, laps: 17, hits: 12, deaths: 2, revives: 6, damage: 61200, hurt: 240, taken: BUILDS[0] },
        { ...P[1], name: 'xX_DriftLord_Xx!', distance: 39012, laps: 21, hits: 21, deaths: 4, revives: 0, damage: 50100, hurt: 410, taken: BUILDS[1] },
        { ...P[2], distance: 31870, laps: 9, hits: 7, deaths: 1, revives: 2, damage: 38000, hurt: 150, taken: BUILDS[2] },
        { ...P[3], distance: 0, laps: 0, hits: 0, deaths: 1, revives: 0, damage: 0, hurt: 0, taken: BUILDS[3] },
      ].slice(0, nPlayers),
    });
    break;
}
