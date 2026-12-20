import { INTRO } from '../config/intro';
import { PLAYER_COLORS } from '../config/palette';
import { SKINS, SKIN_DEFAULT, type SkinId } from '../config/skins';
import { T } from '../text';
import type { UiCallbacks } from './api';
import { virusAvatar, type Avatar } from './avatar';
import { fmtTime, h } from './dom';
import { openGuide, type Guide } from './guide';
import { EASE_OUT, rand, reduced } from './motion';
import type { Screen } from './screen';
import { Slip, slip, slipButton } from './slip';

export interface MenuOpts {
  name: string; color: number; skin: SkinId; joinCode?: string; notice?: string; grand?: boolean;
  /** The best run of this browser (src/app/best.ts). */
  best?: { tier: number; bosses: number; time: number } | null;
}

const NAME_MAX = 16;
/** Set once the guide was seen. Until then the first Solo / Host / Join opens it first. */
const GUIDE_SEEN = 'wakc-guide';
const guideSeen = () => { try { return !!localStorage.getItem(GUIDE_SEEN); } catch { return true; } };
const markGuide = () => { try { localStorage.setItem(GUIDE_SEEN, '1'); } catch { /* private mode */ } };
/** After the intro: how long the logo is alone on the scene, as the line of the virus, before the menu opens around it. */
export const GRAND_MS = (INTRO.menu - INTRO.logo) * 1000;

/** The title: four big slips, display weight, one for every word. */
function buildLogo(): { el: HTMLElement; slips: Slip[] } {
  const we = slip({ paper: 'white', tilt: -4, cls: 'logo-word logo-we', cut: 9 });
  we.face.textContent = 'We';
  const are = slip({ paper: 'white', tilt: -1.5, cls: 'logo-word logo-are', cut: 9 });
  are.face.textContent = 'are';
  const kinda = slip({ paper: 'lilac', tilt: 2, cls: 'logo-word logo-kinda', cut: 9 });
  kinda.face.textContent = 'kinda';
  const cooked = slip({ paper: 'yellow', tilt: -1.5, cls: 'logo-word logo-cooked', cut: 16 });
  cooked.face.textContent = 'cooked';
  const el = h('div', 'logo', { role: 'heading', 'aria-level': '1', 'aria-label': 'We Are Kinda Cooked' },
    h('div', 'logo-row', null, we.root, are.root, kinda.root), h('div', 'logo-row', null, cooked.root));
  return { el, slips: [we, are, kinda, cooked] };
}

export function createMenu(cb: UiCallbacks): Screen<MenuOpts> {
  let name = '';
  let color = -1;
  let skin: SkinId = SKIN_DEFAULT;
  let joinCode: string | undefined;
  let notice: string | undefined;
  let noticeSlip: Slip | null = null;
  let profileTimer = 0;

  const el = h('div', 'screen screen-menu');
  const logo = buildLogo();
  const tail = h('i', 'logo-tail', { 'aria-hidden': 'true' }); // makes the logo a line that the virus says
  logo.el.append(tail);

  // --- name ---
  const nameSlip = slip({ paper: 'white', tilt: -1.2, cls: 'menu-name', cut: 7 });
  const nameInput = h('input', 'field-input name-input', {
    type: 'text', maxlength: NAME_MAX, spellcheck: 'false', autocomplete: 'off', placeholder: T().namePlaceholder, id: 'wakc-name',
  });
  const nameLabel = h('label', 'field-label', { for: 'wakc-name' }, T().name);
  nameSlip.face.append(nameLabel, nameInput);

  // --- colour ---
  const colorSlip = slip({ paper: 'lilac', tilt: 1.4, cls: 'menu-colors', cut: 7 });
  const swatches = h('div', 'swatches', { role: 'radiogroup', 'aria-label': T().virusColour });
  const swatchSlips: Slip[] = [];
  const swatchAvs: Avatar[] = [];
  PLAYER_COLORS.forEach((c, i) => {
    const s = new Slip({ tag: 'button', paper: 'white', sticker: false, cls: 'swatch', cut: 5, maxTilt: 5,
      attrs: { role: 'radio', 'aria-label': c.name } });
    const av = virusAvatar(i, skin, 56, 'swatch-av');
    s.face.append(av.el);
    swatchAvs.push(av);
    s.root.addEventListener('click', () => { if (color !== i) { setLook(i, skin); pushProfile(true); } });
    s.root.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const n = (i + d + PLAYER_COLORS.length) % PLAYER_COLORS.length;
      setLook(n, skin); pushProfile(true);
      swatchSlips[n].root.focus();
    });
    swatches.append(s.root);
    swatchSlips.push(s);
  });
  colorSlip.face.append(swatches);

  // --- actions ---
  const soloBtn = slipButton(T().solo, { paper: 'yellow', size: 'big', tilt: -2 });
  const hostBtn = slipButton(T().host, { paper: 'mint', size: 'big', tilt: 1.5 });
  const joinBox = slip({ paper: 'sky', tilt: -1, cls: 'join-box', cut: 8, sticker: true });
  const codeInput = h('input', 'field-input code-input', {
    type: 'text', maxlength: 4, spellcheck: 'false', autocomplete: 'off', 'aria-label': T().roomCode, placeholder: T().codePlaceholder,
    autocapitalize: 'characters',
  });
  const joinBtn = slipButton(T().join, { paper: 'ink', size: 'mid', tilt: 2, sticker: false, cls: 'join-btn' });
  joinBox.face.append(codeInput, joinBtn.root);
  const actions = h('div', 'menu-actions', null, soloBtn.root, hostBtn.root, joinBox.root);

  const flush = () => { clearTimeout(profileTimer); cb.onProfile({ name: name.trim(), color, skin }); };
  const pushProfile = (now = false) => {
    clearTimeout(profileTimer);
    if (now) flush(); else profileTimer = window.setTimeout(flush, 250);
  };
  const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const doJoin = (code: string) => {
    const c = cleanCode(code);
    if (c.length !== 4) { joinBox.shake(); codeInput.focus(); return; }
    flush();
    firstGuide(() => cb.onJoin(c));
  };

  nameInput.addEventListener('input', () => {
    if (nameInput.value.length > NAME_MAX) nameInput.value = nameInput.value.slice(0, NAME_MAX);
    name = nameInput.value;
    pushProfile();
  });
  nameInput.addEventListener('change', () => pushProfile(true));
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });
  const syncReady = () => joinBox.root.classList.toggle('is-ready', codeInput.value.length === 4);
  codeInput.addEventListener('input', () => {
    const v = cleanCode(codeInput.value);
    if (v !== codeInput.value) codeInput.value = v;
    syncReady();
  });
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(codeInput.value); });
  joinBtn.root.addEventListener('click', () => doJoin(codeInput.value));
  soloBtn.root.addEventListener('click', () => { flush(); firstGuide(() => cb.onSolo()); });
  hostBtn.root.addEventListener('click', () => { flush(); firstGuide(() => cb.onHost()); });

  // --- the guide (the controls live there too) ---
  let guide: Guide | null = null;
  const showGuide = (after?: () => void) => {
    if (guide) return;
    const root = (el.closest('.ui-root') as HTMLElement | null) ?? el;
    guide = openGuide(root, { color, skin, onClose: () => { guide = null; el.inert = false; after?.(); } });
    el.inert = true; // after openGuide: it remembers the focused button to give the focus back
  };
  /** Nobody opens a guide on their own: the very first game starts with it. Never in browser tests. */
  const firstGuide = (go: () => void) => {
    if (guideSeen() || navigator.webdriver) { go(); return; }
    showGuide(() => { markGuide(); go(); });
  };

  // --- the best run: the top tier, as the yellow tier badge of a fight ---
  const bestSlip = slip({ paper: 'yellow', tilt: -2.5, cls: 'menu-best', cut: 6, sticker: true });
  const bestTier = h('b'), bestTime = h('span', 'menu-best-time');
  bestSlip.face.append(h('span', 'menu-best-k', null, h('span', null, null, T().topTier), bestTime), bestTier);

  // --- skins, under the player's virus (the virus itself is a part of the background, see src/intro/backdrop.ts) ---
  const skinSlip = slip({ paper: 'lilac', tilt: -1.2, cls: 'menu-skins', cut: 7 });
  const skinRow = h('div', 'swatches', { role: 'radiogroup', 'aria-label': T().virusSkin });
  const skinTiles = SKINS.map((k, i) => {
    const s = new Slip({ tag: 'button', paper: 'white', sticker: false, cls: 'swatch', cut: 5, maxTilt: 5, attrs: { role: 'radio', 'aria-label': k.name, title: k.name } });
    const av = virusAvatar(0, k.id, 72, 'swatch-av');
    s.face.append(av.el);
    const pick = (id: SkinId) => { if (id !== skin) { setLook(color, id); pushProfile(true); } };
    s.root.addEventListener('click', () => pick(k.id));
    s.root.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const n = (i + d + SKINS.length) % SKINS.length;
      pick(SKINS[n].id);
      skinTiles[n].s.root.focus();
    });
    skinRow.append(s.root);
    return { id: k.id, s, av };
  });
  skinSlip.face.append(skinRow);
  const heroWrap = h('div', 'menu-hero', null, skinSlip.root);

  const noticeSpot = h('div', 'menu-notice-spot');
  const profileRow = h('div', 'menu-row', null, nameSlip.root, colorSlip.root);
  const board = h('div', 'menu-board', null); // a dark sheet under the left side, so everything on it is easy to read
  const col = h('div', 'menu-col', null, board, logo.el, noticeSpot, profileRow, actions, bestSlip.root);
  const replay = slipButton(T().intro, { paper: 'white', size: 'small', tilt: -2, cls: 'menu-replay', attrs: { title: T().introTitle } });
  replay.root.addEventListener('click', () => { flush(); cb.onIntro(); });
  const guideBtn = slipButton(T().guide, { paper: 'white', size: 'small', tilt: 1.5, cls: 'menu-guide', attrs: { title: T().guideTitle } });
  guideBtn.root.addEventListener('click', () => { flush(); markGuide(); showGuide(); });
  el.append(col, heroWrap, h('div', 'menu-corner', null, guideBtn.root, replay.root));

  function setJoinCode(jc: string | undefined) {
    joinCode = jc;
    if (jc && !codeInput.value) codeInput.value = jc;
    syncReady();
    // An invite link makes Join the obvious choice.
    joinBox.setPaper(jc ? 'yellow' : 'sky');
    soloBtn.setPaper(jc ? 'white' : 'yellow');
  }

  function setLook(i: number, wear: SkinId) {
    const n = ((i % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length;
    color = n; skin = wear;
    swatchSlips.forEach((s, j) => {
      const on = j === n;
      s.root.classList.toggle('is-picked', on);
      s.root.setAttribute('aria-checked', String(on));
      s.root.tabIndex = on ? 0 : -1;
      swatchAvs[j].setLook(j, skin);
    });
    for (const k of skinTiles) {
      const on = k.id === skin;
      k.s.root.classList.toggle('is-picked', on);
      k.s.root.setAttribute('aria-checked', String(on));
      k.s.root.tabIndex = on ? 0 : -1;
      k.av.setLook(n, k.id);
    }
  }

  function setNotice(text: string | undefined, animate: boolean) {
    if (text === notice && (noticeSlip || !text)) return;
    notice = text;
    if (noticeSlip) { noticeSlip.tear(); noticeSlip = null; }
    if (!text) return;
    const s = new Slip({ tag: 'button', paper: 'white', tilt: rand(-2, -0.8), cls: 'menu-notice', cut: 7,
      attrs: { 'aria-label': `${text} (${T().dismiss})` } });
    s.face.append(h('span', 'notice-text', null, text), h('span', 'notice-x', { 'aria-hidden': 'true' }));
    s.root.addEventListener('click', () => { if (noticeSlip === s) { noticeSlip = null; notice = undefined; s.tear(); } });
    noticeSpot.append(s.root);
    noticeSlip = s;
    if (animate) s.slap(120);
  }

  let first = true;
  let grand = false;
  return {
    kind: 'menu',
    el,
    update(o) {
      if (document.activeElement !== nameInput && (first || o.name !== name)) { name = o.name.slice(0, NAME_MAX); nameInput.value = name; }
      if (first || o.color !== color || o.skin !== skin) setLook(o.color, o.skin);
      const jc = o.joinCode ? cleanCode(o.joinCode) : undefined;
      if (first || jc !== joinCode) setJoinCode(jc);
      setNotice(o.notice || undefined, !first);
      grand = !!o.grand;
      const b = o.best;
      bestSlip.root.hidden = !b;
      if (b) { bestTier.textContent = String(b.tier); bestTime.textContent = T().bestTime(fmtTime(b.time)); }
      first = false;
    },
    enter() {
      const late = grand ? GRAND_MS : 0;
      if (grand) {
        logo.slips.forEach((s, i) => s.slap(INTRO.words[i] * 1000, { sound: false })); // the intro brings its own sounds
        const last = INTRO.words[INTRO.words.length - 1]; // the tail comes with the last word
        tail.animate([{ opacity: 1, transform: 'scaleX(0)' }, { opacity: 1, transform: 'none', offset: 0.1 }, { opacity: 1, transform: 'none', offset: 0.92 }, { opacity: 1, transform: 'scaleX(0)' }], { duration: (INTRO.chase - INTRO.logo - last) * 1000 - 130, delay: last * 1000 + 130 });
      } else logo.slips.forEach((s, i) => s.slap(i * 80, { sound: i === 0 || i === 3 }));
      board.animate([{ transform: 'translateX(-112%)' }, { transform: 'none' }], { duration: reduced() ? 0 : 420, delay: grand ? late + 60 : 0, easing: EASE_OUT, fill: 'backwards' });
      noticeSlip?.slap(late + 300);
      nameSlip.slap(late + 300, { sound: false });
      colorSlip.slap(late + 370, { sound: false });
      skinSlip.slap(late + 520, { sound: false });
      replay.slap(late + 560, { sound: false, from: 1.3 });
      guideBtn.slap(late + 520, { sound: false, from: 1.3 });
      [soloBtn, hostBtn, joinBox].forEach((s, i) => s.slap(late + 460 + i * 80, { sound: i === 0 && !grand }));
      if (!bestSlip.root.hidden) bestSlip.slap(late + 700, { sound: false, from: 1.3 });
    },
    destroy() { if (profileTimer) flush(); guide?.close(false); },
  };
}
