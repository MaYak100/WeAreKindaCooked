/**
 * The wardrobe: the whole look of the player's virus on one screen, opened from the menu and from the own card in the lobby.
 * Three tabs, every item in one grid. What you have is put on with a click; the rest is a dark silhouette without a name. The only thing
 * on sale is an archive: a random item of its own tab that you do not have yet. Numbers: src/config/shop.ts, what is kept: src/app/wallet.ts.
 */
import './wardrobe.css';
import { keepStorage, type Wallet } from '../app/wallet';
import { PAL, PLAYER_COLORS, css } from '../config/palette';
import { CATALOG, KINDS, PRICE, type Kind } from '../config/shop';
import { EYES, SKINS, type EyesId, type Look, type SkinId } from '../config/skins';
import { VIRUS_SIZE } from '../render/paper/api';
import { SKIN_DESIGNS, bodyDraw, eyeArt, eyeSize, lookKey, playerColor } from '../render/paper/virus';
import { T } from '../text';
import { h, txt } from './dom';
import { EASE_IN, EASE_OUT, animAdd, reduced, wait } from './motion';
import { Slip, clearAway, slip, slipButton } from './slip';

interface Item { kind: Kind; id: string; name: string }
const colorIdx = (name: string) => Math.max(0, PLAYER_COLORS.findIndex((c) => c.name === name));
const nameOf = (kind: Kind, id: string): string => (kind === 'skin' ? SKINS.find((s) => s.id === id)?.name : kind === 'eyes' ? EYES.find((e) => e.id === id)?.name : id[0].toUpperCase() + id.slice(1)) ?? id;
const ITEMS = Object.fromEntries(KINDS.map((kind) => [kind, CATALOG[kind].map((id): Item => ({ kind, id, name: nameOf(kind, id) }))])) as Record<Kind, Item[]>;
/** What a look wears of a kind, as an id of the catalogue. */
const wornId = (l: Look, kind: Kind): string => (kind === 'color' ? playerColor(l.color).name : l[kind]);
const part = (it: Item): Partial<Look> => (it.kind === 'color' ? { color: colorIdx(it.id) } : it.kind === 'skin' ? { skin: it.id as SkinId } : { eyes: it.id as EyesId });

// ------------------------------------------------------------------ drawing
const PAD = 2.5;
/** The three layers of virusAvatar(), but it can also be a dark silhouette or (`face`) only the front with the eyes, larger. */
function lookAvatar(size: number, cls = '', face = false) {
  const layer = (c: string) => h('canvas', c, { 'aria-hidden': 'true' }), shadow = layer('av-shadow'), body = layer('av-body'), eyes = layer('av-eyes');
  const el = h('span', 'av av--front ' + cls, { 'aria-hidden': 'true' }, shadow, body, eyes);
  const res = Math.round(size * Math.min(2, devicePixelRatio || 1));
  let was = '';
  /** `dark`: only a silhouette. Of the whole virus, or of the eyes alone on a plain face. */
  return { el, set(l: Look, dark = false) {
    const key = lookKey(l) + dark; if (key === was) return; was = key;
    const col = playerColor(l.color), draw = bodyDraw(SKIN_DESIGNS[l.skin], col), look = eyeArt(l).open;
    for (const cv of [shadow, body, eyes]) {
      cv.width = cv.height = res;
      const g = cv.getContext('2d')!, k = (res / (VIRUS_SIZE + PAD * 2)) * (face ? 2.3 : 1);
      g.translate(res / 2, res / 2 + (face && cv === eyes ? 3 * k : 0)); g.scale(k, k);
      // Eyes for choosing: on plain colour, the drawing of a shape would get in the way.
      if (face && cv !== eyes) { if (cv === body) { g.fillStyle = css(dark ? PAL.frameLo : col.main); g.fillRect(-20, -20, 40, 40); } continue; }
      if (dark && !face && cv !== body) continue;
      if (cv === eyes) { const e = face ? 1 : eyeSize(l.skin); g.translate(0, -3); g.scale(e, e); look(g); } else draw(g);
      if (dark) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = css(PAL.ink3); g.fillRect(0, 0, res, res); }
      if (cv === shadow) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(10, 8, 34, 0.55)'; g.fillRect(0, 0, res, res); }
    }
  } };
}
const scriptIcon = () => h('i', 'script-ic', { 'aria-hidden': 'true' });
/** The archive: a paper folder with a zip down the middle and the thing it holds on its label. */
function archive(kind: Kind) {
  const el = h('span', 'wd-zip', { 'aria-hidden': 'true' }), teeth = Array.from({ length: 9 }, (_, i) => `<path d="M${i % 2 ? 50 : 43} ${20 + i * 7.4}h7v4h-7z"/>`).join('');
  const sign = { skin: '<path d="M67 45l4 8 9 1-6 7 1 9-8-4-8 4 1-9-6-7 9-1z"/>', color: '<circle cx="62" cy="54" r="7"/><circle cx="73" cy="54" r="7" opacity=".6"/><circle cx="67.500" cy="63" r="7" opacity=".8"/>', eyes: '<ellipse cx="62" cy="58" rx="4.500" ry="7"/><ellipse cx="74" cy="58" rx="4.500" ry="7"/>' }[kind];
  el.innerHTML = `<svg viewBox="0 0 100 100"><path d="M7 18L10 13H36L43 20H93V88H7Z" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round"/><path d="M7 18L10 13H36L43 20H93V88H7Z" fill="#e0a310"/><path d="M7 28H93V88H7Z" fill="#ffd23c"/><path d="M41 20H59V88H41Z" fill="#fff0b0"/><g fill="#1b1836">${teeth}<path d="M45 76h10v12h-10z"/></g><path d="M54 40H86V76H54Z" fill="#fff" transform="translate(-1 0) rotate(-3 70 58)"/><g fill="#6a46ff" transform="translate(2 0)">${sign}</g></svg>`;
  return el;
}

// ------------------------------------------------------------------ the screen
export interface WardrobeOpts {
  look: Look;
  wallet: Wallet;
  tab?: Kind;
  /** Colours of the others in the room: everybody has their own. */
  taken?(): number[];
  onWear(l: Partial<Look>): void;
  onClose(): void;
}
export interface Wardrobe { /** `fire` = false: just gone (its screen is leaving), without onClose. */ close(fire?: boolean): void }

export function openWardrobe(root: HTMLElement, o: WardrobeOpts): Wardrobe {
  const { wallet } = o, { color, skin, eyes } = o.look, worn: Look = { color, skin, eyes };
  let tab: Kind = o.tab ?? 'skin', busy = false, gone = false;
  /** While an archive is being opened its prize stays dark in the grid. */
  let secret: string | null = null;
  const has = (it: Item) => it.kind + it.id !== secret && wallet.has(it.kind, it.id);
  const left = (k: Kind) => ITEMS[k].filter((it) => !has(it));
  const isTaken = (it: Item) => it.kind === 'color' && !!o.taken?.().includes(colorIdx(it.id));

  const el = h('div', 'wd', { role: 'dialog', 'aria-modal': 'true', 'aria-label': T().wd.title });
  const title = slip({ paper: 'yellow', tilt: -2, cls: 'wd-title', cut: 8 }); title.face.textContent = T().wd.title;
  const purse = slip({ paper: 'white', tilt: 1.5, cls: 'wd-purse', cut: 6, attrs: { 'aria-label': T().wd.scripts } }), sum = h('b');
  purse.face.append(scriptIcon(), sum);
  const done = slipButton(T().wd.done, { paper: 'white', size: 'mid', tilt: 2, cls: 'wd-done' });

  // --- tabs ---
  const tabs = h('div', 'wd-tabs', { role: 'tablist' });
  const tabSlips = KINDS.map((k) => {
    const s = new Slip({ tag: 'button', paper: 'lilac', maxTilt: 1.5, sticker: false, cls: 'wd-tab', cut: 6, attrs: { role: 'tab' } }), n = h('small');
    s.face.append(h('span', null, null, T().wd.tabs[k]), n);
    s.root.addEventListener('click', () => { if (!busy && tab !== k) { tab = k; build(); sync(); } });
    tabs.append(s.root);
    return { k, s, n };
  });

  // --- the grid ---
  const sheet = slip({ paper: 'white', tilt: -0.4, cls: 'wd-sheet', cut: 9 }), grid = h('div', 'wd-grid');
  sheet.face.append(grid);
  let tiles: { it: Item; s: Slip; av: ReturnType<typeof lookAvatar> }[] = [];
  function build() {
    grid.replaceChildren(); grid.dataset.kind = tab;
    tiles = ITEMS[tab].map((it) => {
      const s = new Slip({ tag: 'button', paper: 'white', sticker: false, cls: 'wd-tile', cut: 5, maxTilt: 3 });
      const av = lookAvatar(tab === 'color' ? 76 : 128, 'wd-av', tab === 'eyes');
      s.face.append(av.el);
      // Nothing to buy here: a dark one only points at the archive below.
      s.root.addEventListener('click', () => { if (busy) return; if (has(it)) { if (isTaken(it)) s.shake(); else wear(it); } else { s.shake(); box.bump(0.12); } });
      grid.append(s.root);
      return { it, s, av };
    });
  }

  // --- the archive of this tab ---
  const box = slip({ paper: 'lilac', tilt: 0.6, cls: 'wd-box', cut: 7 }), boxArt = h('span', 'wd-box-art'), boxName = h('b'), boxNote = h('span', 'wd-note');
  const openBtn = slipButton('', { paper: 'yellow', size: 'mid', tilt: -1.5, cls: 'wd-buy' });
  box.face.append(boxArt, h('span', 'wd-box-text', null, boxName, boxNote), openBtn.root);
  const pay = (b: Slip, label: string, n?: number) => { const f = b.face.querySelector('.btn-label')!; f.replaceChildren(label, ...(n === undefined ? [] : [scriptIcon(), String(n)])); };

  // --- the virus: large, and one of the size of the game driving around it ---
  const hero = lookAvatar(620, 'wd-hero'), mini = lookAvatar(110, 'wd-mini'), stage = h('div', 'wd-stage', null, h('i', 'wd-disc'), h('i', 'wd-road'), mini.el, hero.el);
  const label = slip({ paper: 'white', tilt: -1.5, cls: 'wd-label', cut: 7 }), itemName = h('b');
  label.face.append(itemName);

  const board = h('div', 'wd-board');
  const col = h('div', 'wd-col', null, h('div', 'wd-top', null, title.root, purse.root), tabs, sheet.root, box.root);
  el.append(h('div', 'wd-back'), board, col, h('div', 'wd-right', null, stage, label.root), done.root);

  const hop = () => { if (!reduced()) animAdd(hero.el, [{ transform: 'scale(1.1) rotate(-4deg)' }, { transform: 'scale(0.97) rotate(1deg)', offset: 0.6 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); };
  function wear(it: Item) { if (wornId(worn, it.kind) === it.id) return; Object.assign(worn, part(it)); o.onWear(part(it)); sync(); hop(); }

  function sync() {
    txt(sum, String(wallet.scripts));
    for (const t of tabSlips) {
      const on = t.k === tab;
      t.s.setPaper(on ? 'white' : 'lilac'); t.s.root.classList.toggle('is-on', on); t.s.root.setAttribute('aria-selected', String(on));
      txt(t.n, `${ITEMS[t.k].length - left(t.k).length}/${ITEMS[t.k].length}`);
    }
    for (const t of tiles) {
      const mine = has(t.it), on = wornId(worn, t.it.kind) === t.it.id, taken = mine && !on && isTaken(t.it);
      t.av.set({ ...worn, ...part(t.it) }, !mine);
      t.s.root.classList.toggle('is-worn', on); t.s.root.classList.toggle('is-locked', !mine); t.s.root.classList.toggle('is-taken', taken);
      t.s.root.title = !mine ? T().wd.locked : taken ? T().wd.taken(t.it.name) : t.it.name; t.s.root.setAttribute('aria-label', t.s.root.title);
    }
    hero.set(worn); mini.set(worn); txt(itemName, nameOf(tab, wornId(worn, tab)));
    const rest = left(tab).length, lack = PRICE[tab] - wallet.scripts;
    boxArt.replaceChildren(archive(tab)); txt(boxName, rest ? T().wd.archive[tab] : T().wd.all); txt(boxNote, wallet.saved ? '' : T().wd.notSaved);
    openBtn.root.hidden = !rest;
    pay(openBtn, lack > 0 ? T().wd.lack(lack) : T().wd.open, lack > 0 ? undefined : PRICE[tab]);
    openBtn.setPaper(lack > 0 ? 'white' : 'yellow'); (openBtn.root as HTMLButtonElement).disabled = lack > 0;
  }

  // --- opening an archive ---
  async function unpack() {
    if (busy) return;
    const kind = tab, id = wallet.open(kind); // paid and written down before the show: closing the tab now loses nothing
    if (!id) { sync(); return; }
    busy = true; secret = kind + id;
    keepStorage();
    purse.bump(0.4);
    const it = ITEMS[kind].find((q) => q.id === id)!;
    sync();

    const over = h('div', 'wd-over', { role: 'dialog', 'aria-label': T().wd.archive[tab] }), zip = slip({ paper: 'yellow', tilt: -3, cls: 'wd-pack', cut: 2 });
    zip.face.append(archive(tab)); over.append(h('div', 'wd-dim'), zip.root); el.append(over);
    let hurry = false; over.addEventListener('click', () => { hurry = true; });
    const pause = async (ms: number) => { for (let t = 0; t < ms && !hurry; t += 40) await wait(40); };
    zip.slap(0); await pause(520);
    if (!reduced()) for (let i = 0; i < 2 && !hurry; i++) { zip.shake(); await pause(380); }
    void zip.tear(); await pause(170);
    if (gone) return;
    secret = null; sync(); // only now: a silhouette that lights up earlier gives the surprise away

    const prize = slip({ paper: 'lilac', tilt: -2, cls: 'wd-prize', cut: 12, sticker: true }), av = lookAvatar(420, tab === 'eyes' ? 'wd-prize-av is-face' : 'wd-prize-av', it.kind === 'eyes');
    av.set({ ...worn, ...part(it) });
    const put = slipButton(T().wd.wear, { paper: 'yellow', size: 'big', tilt: -1.5 }), again = slipButton('', { paper: 'white', size: 'mid', tilt: 2, cls: 'wd-buy' }), ok = slipButton(T().wd.back, { paper: 'white', size: 'mid', tilt: -1 });
    const can = left(tab).length > 0 && wallet.scripts >= PRICE[tab]; pay(again, T().wd.again, PRICE[tab]);
    prize.face.append(av.el, h('b', null, null, it.name));
    const row = h('div', 'wd-row', null, put.root, can ? again.root : null, ok.root);
    over.append(prize.root, row);
    prize.slap(0, { from: 0.4 }); [put, again, ok].forEach((s, i) => s.slap(260 + i * 70, { sound: false, from: 1.3 }));
    put.root.focus({ preventScroll: true });
    const shut = () => { busy = false; void clearAway(over); };
    put.root.addEventListener('click', () => { shut(); wear(it); });
    ok.root.addEventListener('click', shut);
    again.root.addEventListener('click', () => { shut(); void unpack(); });
  }
  openBtn.root.addEventListener('click', () => void unpack());

  // --- life ---
  let raf = 0;
  const drive = (now: number) => {
    const a = reduced() ? 2.4 : now / 1500, R = stage.clientWidth * 0.455;
    mini.el.style.transform = `translate(${(Math.cos(a) * R).toFixed(1)}px, ${(Math.sin(a) * R).toFixed(1)}px)`;
    mini.el.style.setProperty('--dir', `${a + Math.PI}rad`);
    if (!reduced()) raf = requestAnimationFrame(drive);
  };
  const back = document.activeElement as HTMLElement | null;
  const off = wallet.onChange(() => { if (!busy) sync(); }); // scripts from another tab
  const close = (fire = true) => {
    if (gone || (fire && busy)) return;
    gone = true; off();
    removeEventListener('keydown', onKey, true); cancelAnimationFrame(raf);
    el.style.pointerEvents = 'none';
    void el.animate(reduced() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateY(-112%) rotate(-3deg)' }], { duration: reduced() ? 140 : 360, easing: EASE_IN, fill: 'forwards' }).finished.then(() => el.remove());
    if (fire) { o.onClose(); back?.focus({ preventScroll: true }); }
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  done.root.addEventListener('click', () => close());

  build(); sync(); root.append(el); drive(performance.now());
  title.slap(60); purse.slap(120, { sound: false }); tabSlips.forEach((t, i) => t.s.slap(140 + i * 50, { sound: false }));
  [sheet, box].forEach((q, i) => q.root.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ translate: '-110% 0' }, { translate: '0 0' }], { duration: 380, delay: 80 + i * 90, easing: EASE_OUT, fill: 'backwards' })); label.slap(380, { sound: false }); done.slap(480, { sound: false, from: 1.3 });
  done.root.focus({ preventScroll: true });
  return { close };
}
