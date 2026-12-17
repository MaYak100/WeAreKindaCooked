import { PLAYER_COLORS } from '../config/palette';
import { SKINS, SKIN_DEFAULT, type SkinId } from '../config/skins';
import type { UiCallbacks } from './api';
import { virusAvatar, type Avatar } from './avatar';
import { h } from './dom';
import { SPRING_WOBBLY, animAdd, rand, reduced } from './motion';
import type { Screen } from './screen';
import { Slip, slip, slipButton } from './slip';

export interface MenuOpts { name: string; color: number; skin: SkinId; joinCode?: string; notice?: string }

const NAME_MAX = 16;

/** The title: three big slips, display weight. */
function buildLogo(): { el: HTMLElement; slips: Slip[] } {
  const we = slip({ paper: 'white', tilt: -3, cls: 'logo-word logo-we', cut: 9 });
  we.face.textContent = 'We are';
  const kinda = slip({ paper: 'lilac', tilt: 2, cls: 'logo-word logo-kinda', cut: 9 });
  kinda.face.textContent = 'kinda';
  const cooked = slip({ paper: 'yellow', tilt: -1.5, cls: 'logo-word logo-cooked', cut: 16 });
  cooked.face.textContent = 'cooked';
  const el = h('div', 'logo', { role: 'heading', 'aria-level': '1', 'aria-label': 'We Are Kinda Cooked' },
    h('div', 'logo-row', null, we.root, kinda.root), h('div', 'logo-row', null, cooked.root));
  return { el, slips: [we, kinda, cooked] };
}

export function createMenu(cb: UiCallbacks): Screen<MenuOpts> {
  let name = '';
  let color = -1;
  let skin: SkinId = SKIN_DEFAULT;
  let joinCode: string | undefined;
  let notice: string | undefined;
  let noticeSlip: Slip | null = null;
  let profileTimer = 0;
  let blinkTimer = 0;

  const el = h('div', 'screen screen-menu');
  const logo = buildLogo();

  // --- name ---
  const nameSlip = slip({ paper: 'white', tilt: -1.2, cls: 'menu-name', cut: 7 });
  const nameInput = h('input', 'field-input name-input', {
    type: 'text', maxlength: NAME_MAX, spellcheck: 'false', autocomplete: 'off', placeholder: 'your name', id: 'wakc-name',
  });
  const nameLabel = h('label', 'field-label', { for: 'wakc-name' }, 'Name');
  nameSlip.face.append(nameLabel, nameInput);

  // --- colour ---
  const colorSlip = slip({ paper: 'lilac', tilt: 1.4, cls: 'menu-colors', cut: 7 });
  const swatches = h('div', 'swatches', { role: 'radiogroup', 'aria-label': 'Virus colour' });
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
  const soloBtn = slipButton('Solo', { paper: 'yellow', size: 'big', tilt: -2 });
  const hostBtn = slipButton('Host', { paper: 'mint', size: 'big', tilt: 1.5 });
  const joinBox = slip({ paper: 'sky', tilt: -1, cls: 'join-box', cut: 8, sticker: true });
  const codeInput = h('input', 'field-input code-input', {
    type: 'text', maxlength: 4, spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Room code', placeholder: 'CODE',
    autocapitalize: 'characters',
  });
  const joinBtn = slipButton('Join', { paper: 'ink', size: 'mid', tilt: 2, sticker: false, cls: 'join-btn' });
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
    cb.onJoin(c);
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
  soloBtn.root.addEventListener('click', () => { flush(); cb.onSolo(); });
  hostBtn.root.addEventListener('click', () => { flush(); cb.onHost(); });

  // --- one quiet line of controls ---
  const key = (k: string) => h('kbd', 'key', null, k);
  const keys = h('p', 'menu-keys', null,
    h('span', null, null, key('A'), key('D'), ' steer'),
    h('span', null, null, key('Space'), ' drift'),
    h('span', null, null, key('E'), ' ability'));

  // --- the player's virus, big on the right ---
  const hero = virusAvatar(0, skin, 420, 'menu-virus');

  // --- skins, under it ---
  const skinSlip = slip({ paper: 'lilac', tilt: -1.2, cls: 'menu-skins', cut: 7 });
  const skinRow = h('div', 'swatches', { role: 'radiogroup', 'aria-label': 'Virus skin' });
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
  const heroWrap = h('div', 'menu-hero', null, hero.el, skinSlip.root);

  const noticeSpot = h('div', 'menu-notice-spot');
  const profileRow = h('div', 'menu-row', null, nameSlip.root, colorSlip.root);
  const col = h('div', 'menu-col', null, logo.el, noticeSpot, profileRow, actions, keys);
  el.append(col, heroWrap);

  const blink = () => {
    blinkTimer = window.setTimeout(() => {
      hero.setMood('blink');
      blinkTimer = window.setTimeout(() => { hero.setMood('ok'); blink(); }, 130);
    }, rand(2200, 5200));
  };
  if (!reduced()) blink();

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
    const changed = color >= 0 && (n !== color || wear !== skin);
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
    hero.setLook(n, skin);
    if (changed && !reduced()) {
      animAdd(hero.el, [{ transform: 'translateY(-6%) rotate(-10deg) scale(1.08)' }, { transform: 'translateY(0) rotate(0) scale(1)' }],
        { duration: SPRING_WOBBLY.ms, easing: SPRING_WOBBLY.easing });
    }
  }

  function setNotice(text: string | undefined, animate: boolean) {
    if (text === notice && (noticeSlip || !text)) return;
    notice = text;
    if (noticeSlip) { noticeSlip.tear(); noticeSlip = null; }
    if (!text) return;
    const s = new Slip({ tag: 'button', paper: 'white', tilt: rand(-2, -0.8), cls: 'menu-notice', cut: 7,
      attrs: { 'aria-label': text + ' (dismiss)' } });
    s.face.append(h('span', 'notice-text', null, text), h('span', 'notice-x', { 'aria-hidden': 'true' }));
    s.root.addEventListener('click', () => { if (noticeSlip === s) { noticeSlip = null; notice = undefined; s.tear(); } });
    noticeSpot.append(s.root);
    noticeSlip = s;
    if (animate) s.slap(120);
  }

  let first = true;
  return {
    kind: 'menu',
    el,
    update(o) {
      if (document.activeElement !== nameInput && (first || o.name !== name)) { name = o.name.slice(0, NAME_MAX); nameInput.value = name; }
      if (first || o.color !== color || o.skin !== skin) setLook(o.color, o.skin);
      const jc = o.joinCode ? cleanCode(o.joinCode) : undefined;
      if (first || jc !== joinCode) setJoinCode(jc);
      setNotice(o.notice || undefined, !first);
      first = false;
    },
    enter() {
      logo.slips.forEach((s, i) => s.slap(i * 90, { sound: i !== 1 }));
      noticeSlip?.slap(300);
      nameSlip.slap(300, { sound: false });
      colorSlip.slap(370, { sound: false });
      skinSlip.slap(520, { sound: false });
      [soloBtn, hostBtn, joinBox].forEach((s, i) => s.slap(460 + i * 80, { sound: i === 0 }));
      keys.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 700, fill: 'backwards' });
      if (!reduced()) {
        hero.el.animate([
          { transform: 'translate(30%, 8%) rotate(40deg) scale(0.6)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ], { duration: SPRING_WOBBLY.ms, easing: SPRING_WOBBLY.easing, delay: 250, fill: 'backwards' });
      }
    },
    destroy() { clearTimeout(profileTimer); clearTimeout(blinkTimer); },
  };
}
