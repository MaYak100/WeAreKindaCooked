import Phaser from 'phaser';
import { Audio } from './audio/sfx';
import { Input } from './app/input';
import { Session } from './app/session';
import { loadBest, saveBest } from './app/best';
import { tabIcon, tabTitle } from './app/tab';
import { hiddenTicker } from './app/ticker';
import { ARENA, BOSS, OVER, PLAYER, bossSpawn } from './config/game';
import { PAL } from './config/palette';
import { BOSS_TEXT } from './config/bossText';
import { skinOf } from './config/skins';
import { ABILITIES, UPGRADES } from './config/upgrades';
import { T, upgradeText } from './text';
import type { BossId } from './core/types';
import { cleanCode, newRoomCode, type TransportKind } from './net/transport';
import { GameScene, computeLayout, type Layout } from './render/scene';
import { Bot } from './sim/bot';
import type { GameEvent } from './sim/client';
import { Intro } from './intro';
import { Backdrop } from './intro/backdrop';
import type { Lab } from './lab/lab';
import { createUi } from './ui';
import type { HudPlayer } from './ui/api';
import { reduced } from './ui/motion';

/**
 * URL parameters:  ?room=ABCD  join link   |  ?net=local  BroadcastChannel instead of WebRTC (several tabs, no network)
 *                  ?intro  show the intro even if it was seen
 * Testing:         ?bot=1 autopilot  ?god=1 no damage  ?boss=claude  ?tier=5  ?auto=solo|host|join
 * Dev server only: ?lab=1 attack lab (a catalogue of every attack and candidate, ratings and notes, a whole fight with a chosen boss)
 */
const q = new URLSearchParams(location.search);
const net: TransportKind = q.get('net') === 'local' ? 'local' : 'webrtc';
let roomParam = cleanCode(q.get('room') ?? '');

const audio = new Audio();
const input = new Input();
const saved = (() => { try { return JSON.parse(localStorage.getItem('wakc-profile') ?? '{}'); } catch { return {}; } })();
const profile = { name: String(q.get('name') ?? saved.name ?? ''), color: Number(q.get('color') ?? saved.color ?? Math.floor(Math.random() * 6)) % 6, skin: skinOf(q.get('skin') ?? saved.skin) };

let session: Session | null = null;
let opening = 0;
let solo = false;
let code = '';
let offers: string[] | null = null;
let offersUntil = 0;
let bot: Bot | null = null;
let hudOn = false;

const scene = new GameScene();
const backdrop = new Backdrop(profile.color, profile.skin);
let lab: Lab | null = null;

const ui = createUi(document.getElementById('ui')!, {
  onSolo: () => void open('solo', true, ''),
  onHost: () => void open(net, true, roomParam && q.get('auto') === 'host' ? roomParam : newRoomCode()),
  onJoin: (c) => void open(net, false, cleanCode(c)),
  onProfile: (p) => saveProfile(p),
  onSkin: (skin) => saveProfile({ skin }),
  onStart: () => session?.startRun(),
  onLeave: () => leave(),
  onPick: (i) => pick(i),
  onBackToLobby: () => { if (solo) leave(); else session?.toLobby(); },
  onMute: (m) => audio.setMuted(m),
  onVolume: (v) => audio.setVolume(v),
  onSound: (s) => audio.play(s),
  onIntro: () => playIntro(false),
  onIntroStart: () => intro?.start(),
  onIntroSkip: () => intro?.skip(),
});
function saveProfile(p: Partial<typeof profile>) {
  Object.assign(profile, p);
  backdrop.setLook(profile.color, profile.skin);
  tabIcon(profile.color, profile.skin);
  localStorage.setItem('wakc-profile', JSON.stringify(profile));
  // In a room the host may have given another colour because ours was taken: keep it.
  session?.setProfile(nick(), session.client.self?.color ?? profile.color, profile.skin);
}
const nick = () => profile.name.trim() || 'virus' + (profile.color + 1);

function showMenu(notice?: string) {
  hudOn = false;
  ui.showHud(false); ui.setBoss(null); ui.hideUpgrades(); ui.setDeadNote(null);
  audio.music(0);
  backdrop.show();
  ui.showMenu({ ...profile, joinCode: roomParam || undefined, notice, best: loadBest() });
  tabTitle(); tabIcon(profile.color, profile.skin);
  showLabBtn(true);
}

// ------------------------------------------------------------------ intro
const INTRO_SEEN = 'wakc-intro';
let intro: Intro | null = null;
/** `gate`: waits for a click first, because browsers allow sound only after one. */
function playIntro(gate: boolean) {
  showLabBtn(false);
  audio.music(0);
  const me: Intro = (intro = new Intro({
    color: profile.color,
    skin: profile.skin,
    gain: audio.gain,
    onStart: () => ui.showIntro({ gate: false }),
    onLogo: () => { backdrop.show(); ui.showMenu({ ...profile, grand: true, best: loadBest() }); },
    onDone: () => {
      if (intro !== me) return;
      intro = null;
      localStorage.setItem(INTRO_SEEN, '1');
      showMenu(); // after a skip the menu is not there yet
    },
  }));
  ui.showIntro({ gate });
  if (!gate) me.start();
}
/** Once per browser, and never in the way: not on an invite link, in tests, or when motion is reduced. */
const wantsIntro = () => q.has('intro') || (!localStorage.getItem(INTRO_SEEN) && !['room', 'auto', 'lab', 'net', 'bot', 'boss'].some((k) => q.has(k)) && !navigator.webdriver && !reduced());

/**
 * Attack lab: every attack of every boss in turn, with ratings and notes, and a whole fight with a chosen boss.
 * A tool of the dev server: a production build has neither the button nor the code (the lab and the candidates it loads).
 */
let labBtn: HTMLButtonElement | null = null;
let labBtnOn = false;
function showLabBtn(on: boolean) { labBtnOn = on; if (labBtn) labBtn.hidden = !on; }
async function openLab() {
  if (import.meta.env.DEV) {
    const { Lab } = await import('./lab/lab');
    await open('solo', true, '', false);
    if (!session) return;
    lab = new Lab(session, scene, () => audio.play('free'), () => leave());
    ui.hideScreens(); ui.showHud(true); hudOn = true;
    lab.start();
  }
}
if (import.meta.env.DEV) void import('./lab/button').then((m) => { labBtn = m.labButton(() => void openLab()); labBtn.hidden = !labBtnOn; });

async function open(kind: TransportKind, host: boolean, roomCode: string, run = true) {
  leave(false);
  showLabBtn(false);
  backdrop.hide();
  const id = ++opening;
  solo = kind === 'solo';
  code = roomCode;
  if (!solo) ui.showConnecting(host ? T().opening : T().looking(roomCode));
  try {
    let own: Session | null = null;
    const s = await Session.open({
      kind, host, code: roomCode, name: nick(), color: profile.color, skin: profile.skin,
      test: ['bot', 'god', 'boss', 'tier'].some((k) => q.has(k)),
      onEvent: (e) => { if (!own || session === own) onEvent(e); },
      onProblem: (t) => ui.toast(t, 'bad'),
      onClosed: (why) => { if (own && session === own) { session = null; scene.client = null; roomParam = ''; showMenu(why); } },
    });
    own = s;
    if (id !== opening) { s.close(); return; } // cancelled while connecting
    session = s;
    scene.client = s.client;
    s.client.god = q.has('god');
    if (q.has('bot')) bot = new Bot(s.client, 0.15, 6, 1.45, true);
    if (s.host) {
      s.host.forceBoss = (q.get('boss') as BossId) in BOSS_TEXT ? (q.get('boss') as BossId) : null;
      s.host.tier0 = Math.max(1, Number(q.get('tier')) || 1);
    }
    if (solo) { if (run) s.startRun(); } else if (host) lobby();
  } catch (e) {
    console.error(e);
    if (id === opening) showMenu(T().cannotOpen(e instanceof Error ? e.message : String(e)));
  }
}

function leave(menu = true) {
  opening++;
  lab?.destroy();
  lab = null;
  session?.close();
  session = null; bot = null;
  scene.client = null;
  if (menu) showMenu();
}

function link() {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('room', code);
  if (net === 'local') u.searchParams.set('net', 'local');
  return u.toString();
}

function lobby() {
  const s = session;
  if (!s || s.client.phase !== 'lobby') return;
  hudOn = false;
  ui.showHud(false); ui.setBoss(null); ui.setDeadNote(null); ui.hideUpgrades();
  audio.music(0);
  ui.showLobby({ code: solo ? null : code, link: solo ? null : link(), players: s.client.roster, selfId: s.selfId, isHost: !!s.host, maxPlayers: PLAYER.maxPlayers });
}

function pick(i: number) {
  if (!offers || !session) return;
  session.client.pick(i, offers);
  const u = UPGRADES.find((x) => x.id === offers![i]);
  if (u?.ability) ui.toast(T().pressKey(u.name, abilityKey()), 'good');
  offers = null;
}
const abilityKey = () => (input.device === 'pad' ? 'X' : 'E');

// ------------------------------------------------------------------ game events -> UI and sound (visuals are in the scene)
function onEvent(e: GameEvent) {
  const s = session;
  if (!s) { queueMicrotask(() => { if (session) onEvent(e); }); return; } // the very first messages arrive while opening
  const c = s.client;
  scene.event(e);
  switch (e.e) {
    case 'roster': if (!lab && c.phase === 'lobby' && c.roster.length) lobby(); break;
    case 'run': onRun(e); break;
    case 'attack': audio.play('tele'); break;
    case 'strike': audio.play(e.big ? 'strikeBig' : 'strike'); break;
    case 'hit': audio.play(e.shield ? 'shield' : 'hit'); break;
    case 'drain': if (!lab) audio.play('drain'); break; // the lab is quiet: no hum of a zone that is stood in for minutes, no music
    case 'boost': audio.play('boost', e.id === s.selfId ? e.power : e.power * 0.4); break;
    case 'bump': audio.play('bump', Math.min(1, 0.3 + e.power / 150)); break;
    case 'wall': audio.play('wall'); break;
    case 'shove': audio.play('bump', 0.35); break;
    case 'lap': if (e.id === s.selfId) { audio.play('lap'); localStorage.setItem('wakc-lapped', '1'); } break;
    case 'ability': audio.play('ability'); break;
    case 'clear': if (e.by) { audio.play('tear'); if (e.by !== s.selfId) ui.toast(T().wiped(nameOf(e.by)), 'good'); } break;
    case 'phase': {
      audio.play('phase'); if (!lab) audio.music(e.i + 1, c.tier);
      ui.phaseCall({ attack: e.name, phase: e.i });
      break;
    }
    case 'dead':
      audio.play('death');
      if (e.id === s.selfId && c.roster.length > 1) ui.setDeadNote(T().deadSelf);
      else if (e.id !== s.selfId) ui.toast(T().deadOther(nameOf(e.id)), 'bad');
      break;
    case 'out':
      if (c.phase !== 'fight') break;
      if (e.id === s.selfId) ui.setDeadNote(T().outSelf);
      else ui.toast(T().outOther(nameOf(e.id)), 'bad');
      break;
    case 'alive':
      if (e.id === s.selfId) ui.setDeadNote(null);
      if (e.by) { audio.play('revive'); ui.toast(T().restored(nameOf(e.by), e.id === s.selfId ? T().restoredYou : nameOf(e.id)), 'good'); }
      break;
    case 'picked': ui.setPickStatus(e.n, e.of); break;
    case 'deny': break;
  }
}
const nameOf = (id: string) => session?.client.roster.find((p) => p.id === id)?.name ?? T().somebody;

function onRun(e: Extract<GameEvent, { e: 'run' }>) {
  const s = session!, c = s.client;
  const text = e.boss ? BOSS_TEXT[e.boss.id] : null;
  if (lab) { if (text) ui.setBoss({ id: e.boss!.id, name: text.name, title: text.title }); ui.setTier(lab.tier, false); return; }
  if (e.phase === 'intro' || e.phase === 'fight') tabTitle(text?.name); else if (e.phase === 'lobby' || e.phase === 'over') tabTitle();
  if (e.phase !== 'upgrade') { offers = null; ui.hideUpgrades(); }
  c.autopilot = e.phase === 'upgrade' || e.phase === 'over';
  switch (e.phase) {
    case 'lobby': lobby(); break;
    case 'intro':
      ui.hideScreens(); ui.setDeadNote(null);
      hudOn = true; ui.showHud(true);
      ui.setBoss({ id: e.boss!.id, name: text!.name, title: text!.title });
      ui.setTier(e.tier, e.tier > 1);
      ui.bossIntro({
        id: e.boss!.id, name: text!.name, title: text!.title, quip: text!.quips[(e.tier + text!.name.length) % text!.quips.length], tier: e.tier,
        // The paths of the boss arrive after this message, so the places come from the same rule the host uses.
        spots: Array.from({ length: e.boss!.bodies }, (_, i) => bossSpawn(i, e.boss!.bodies)), arena: ARENA, peel: BOSS.introPeel,
      });
      audio.play('bossIn');
      if (e.tier > 1) audio.play('tier');
      audio.music(1, e.tier);
      break;
    case 'fight':
      hudOn = true; ui.hideScreens(); ui.showHud(true);
      if (text) { ui.setBoss({ id: e.boss!.id, name: text.name, title: text.title }); ui.phaseCall({ attack: text.uniques[0], phase: 0 }); }
      ui.setTier(e.tier, false);
      if (!localStorage.getItem('wakc-lapped')) ui.toast(T().lapHint, 'good');
      break;
    case 'outro': audio.play('bossOut'); audio.music(0); ui.bossDeleted({ name: text!.name, time: e.time }); ui.setDeadNote(null); break;
    case 'upgrade': {
      if (!e.offers) break;
      offers = e.offers;
      offersUntil = e.until;
      ui.showUpgrades(offers.map((id) => { const u = UPGRADES.find((x) => x.id === id)!; return { id, name: u.name, desc: upgradeText(id).desc, tag: u.tag, glyph: u.glyph }; }), Math.max(1, e.until - s.clock.now() - 1.5));
      break;
    }
    case 'over':
      audio.play('over'); audio.music(0);
      hudOn = false; ui.showHud(false); ui.setBoss(null);
      if (e.sum) saveBest(e.sum);
      // The window closes first (the scene), then the summary lands on the bare desktop. Not if the run was left meanwhile.
      if (e.sum) { const sum = e.sum; setTimeout(() => { if (session === s && s.client.phase === 'over') ui.showSummary({ ...sum, isHost: !!s.host, selfId: s.selfId }); }, reduced() ? 0 : (OVER.press + OVER.drop) * 1000); }
      break;
  }
}

input.onNav = (d) => { if (offers) ui.navUpgrade(d); };

// ------------------------------------------------------------------ loop
function tick(dt: number) {
  audio.update();
  const s = session;
  if (!s) { input.read(); return; }
  const c = s.client, held = input.read();
  s.update(dt, bot && c.phase !== 'upgrade' ? bot.think(s.clock.now()) : held);
  if (session !== s) return; // closed during the update
  lab?.update(dt);
  if (offers && s.clock.now() > offersUntil - 1.4) { pick(Math.floor(Math.random() * offers.length)); ui.hideUpgrades(); } // too slow: a random one
  if (bot && offers && s.clock.now() > offersUntil - 19) { pick(0); ui.hideUpgrades(); }
  if (lab) ui.setTier(lab.tier, false);
  if (hudOn) hud();
}

function hud() {
  const s = session!, c = s.client;
  if (c.boss) ui.setBossHp(Math.max(0, c.bossHp / c.boss.hpMax), c.phaseIdx);
  ui.setPlayers(c.roster.map((p): HudPlayer => {
    const self = p.id === s.selfId, r = c.remotes.get(p.id), cl = c.clouds.find((k) => k.id === p.id);
    return { ...p, self, hp: self ? Math.max(0, Math.ceil(c.hp)) : r?.hp ?? 100, maxHp: self ? c.stats.maxHp : r?.maxHp ?? 100, state: self ? c.state : r?.state ?? 'alive', fade: cl?.fade ?? 1, revive: Math.abs(cl?.prog ?? 0), taken: self ? c.taken : c.takenBy[p.id] ?? [] };
  }));
  ui.setAbility(c.ability ? { name: ABILITIES[c.ability].name, glyph: ABILITIES[c.ability].glyph, ready: c.abilityReady, key: abilityKey() } : null);
}

function layout(l: Layout) {
  ui.setLayout({ px: l.px, arena: { x: l.ax * l.px, y: l.ay * l.px, w: ARENA.w * l.px, h: ARENA.h * l.px }, titleBar: l.title * l.px, view: { w: innerWidth, h: innerHeight } });
}

scene.onTick = tick;
scene.onLayout = layout;
layout(computeLayout());
const dpr = window.devicePixelRatio || 1;
// Art is rasterised with the display font, so it has to be ready first.
void Promise.all(['900 italic 20px Rubik', '700 20px Rubik', '500 20px Rubik'].map((f) => document.fonts.load(f))).catch(() => { /* falls back to a system font */ }).then(() => {
  new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    antialias: true,
    backgroundColor: PAL.desk0,
    scale: { mode: Phaser.Scale.NONE, width: Math.ceil(innerWidth * dpr), height: Math.ceil(innerHeight * dpr), zoom: 1 / dpr },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    banner: false,
    scene,
  });
});
hiddenTicker(tick);

if (wantsIntro()) playIntro(true); else showMenu();
const auto = q.get('auto');
if (q.has('lab')) void openLab();
else if (auto === 'solo') void open('solo', true, '');
else if (auto === 'host') void open(net, true, roomParam || newRoomCode());
else if (auto === 'join') void open(net, false, roomParam);

// Handy in the console and used by the browser tests.
(window as any).wakc = { get session() { return session; }, scene, ui, start: () => session?.startRun(), open };
