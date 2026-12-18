import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/900-italic.css';
import './ui.css';

import type { LayoutInfo, Ui, UiCallbacks } from './api';
import { createConnecting } from './connecting';
import { h, paletteVars } from './dom';
import { createHud } from './hud';
import { createIntro, type IntroOpts } from './intro';
import { createLobby, type LobbyOpts } from './lobby';
import { GRAND_MS, createMenu, type MenuOpts } from './menu';
import { createMoments } from './moments';
import { SPRING_SNAPPY } from './motion';
import type { Screen } from './screen';
import { clearAway, setSoundHook, slipButton } from './slip';
import { createSummary, type SummaryOpts } from './summary';
import { createUpgrades } from './upgrades';

export type { Ui, UiCallbacks, LayoutInfo } from './api';

/** Builds the DOM UI layer inside `root` (usually a full-page container above the canvas). */
export function createUi(root: HTMLElement, cb: UiCallbacks): Ui {
  setSoundHook((s) => cb.onSound(s));
  const ui = h('div', 'ui-root');
  paletteVars(ui);
  ui.style.setProperty('--spr', SPRING_SNAPPY.easing);
  ui.style.setProperty('--spr-ms', `${SPRING_SNAPPY.ms}ms`);

  const hudLayer = h('div', 'ui-layer ui-hud-layer');
  const momentLayer = h('div', 'ui-layer ui-moment-layer');
  const upgradeLayer = h('div', 'ui-layer ui-upgrade-layer');
  const screenLayer = h('div', 'ui-layer ui-screen-layer');
  const toastLayer = h('div', 'ui-toasts', { 'aria-live': 'polite' });
  ui.append(hudLayer, momentLayer, upgradeLayer, screenLayer, toastLayer);
  root.append(ui);

  const hud = createHud(hudLayer);
  const moments = createMoments(momentLayer, toastLayer);
  const upgrades = createUpgrades(upgradeLayer, cb);

  // global mute toggle (visible on menu + lobby); the game stores the choice in localStorage
  let muted = false;
  try { muted = localStorage.getItem('wakc-mute') === '1'; } catch { /* private mode */ }
  const mute = slipButton('', { paper: 'white', size: 'small', tilt: 2.5, cls: 'mute-btn', attrs: { 'aria-label': 'Mute sound' } });
  mute.face.querySelector('.btn-label')!.remove();
  mute.face.prepend(h('span', 'mute-icon', { 'aria-hidden': 'true' }));
  const syncMute = () => {
    mute.root.setAttribute('aria-pressed', String(muted));
    mute.root.classList.toggle('is-muted', muted);
    mute.root.title = muted ? 'Sound off' : 'Sound on';
  };
  syncMute();
  mute.root.addEventListener('click', () => {
    muted = !muted;
    syncMute();
    mute.bump(0.4);
    cb.onMute(muted);
  });
  const muteWrap = h('div', 'mute-wrap', null, mute.root);
  ui.append(muteWrap);
  let muteShown = false;
  const showMute = (v: boolean, delay = 500) => {
    if (v === muteShown) return;
    muteShown = v;
    muteWrap.classList.toggle('is-on', v);
    if (v) mute.slap(delay, { sound: false, from: 1.3 });
  };

  // --- screens ---
  let cur: Screen<any> | null = null;
  function show<T>(kind: string, make: () => Screen<T>, o: T, muteDelay?: number) {
    if (cur && cur.kind === kind) { cur.update(o); return; }
    leaveScreen();
    const s = make();
    s.update(o);
    screenLayer.append(s.el);
    s.enter();
    cur = s;
    showMute(kind === 'menu' || kind === 'lobby', muteDelay);
  }
  function leaveScreen() {
    if (!cur) return;
    cur.destroy?.();
    void clearAway(cur.el);
    cur = null;
    showMute(false);
  }

  const layout = (l: LayoutInfo) => {
    const s = ui.style;
    const px = Math.max(1, l.px || 1);
    s.setProperty('--px', `${px}px`);
    s.setProperty('--ax', `${l.arena.x}px`);
    s.setProperty('--ay', `${l.arena.y}px`);
    s.setProperty('--aw', `${l.arena.w}px`);
    s.setProperty('--ah', `${l.arena.h}px`);
    s.setProperty('--tb', `${l.titleBar}px`);
    s.setProperty('--vw', `${l.view.w}px`);
    s.setProperty('--vh', `${l.view.h}px`);
    const k = Math.min(1.5, Math.max(0.85, Math.min(l.view.w / 1280, l.view.h / 720)));
    s.setProperty('--k', k.toFixed(3));
    hud.layout({ ...l, px });
  };
  // sensible defaults until the game reports its layout
  const fallback = () => {
    const w = window.innerWidth, hgt = window.innerHeight;
    const px = Math.max(1, Math.floor(Math.min(w / 400, hgt / 225)));
    const aw = 320 * px, ah = 180 * px;
    layout({ px, view: { w, h: hgt }, titleBar: 12 * px, arena: { x: (w - aw) / 2, y: (hgt - ah) / 2 + 6 * px, w: aw, h: ah } });
  };
  let hasLayout = false;
  fallback();
  window.addEventListener('resize', () => { if (!hasLayout) fallback(); });

  return {
    setLayout(l) { hasLayout = true; layout(l); },
    showMenu(o: MenuOpts) { show('menu', () => createMenu(cb), o, o.grand ? GRAND_MS + 500 : undefined); },
    showIntro(o: IntroOpts) { show('intro', () => createIntro(cb), o); },
    showConnecting(text: string) { show('connecting', () => createConnecting(cb), text); },
    showLobby(o: LobbyOpts) { show('lobby', () => createLobby(cb), o); },
    hideScreens() { leaveScreen(); },
    showSummary(s: SummaryOpts) { show('summary', () => createSummary(cb), s); },

    showHud(on) { hud.show(on); if (!on) { moments.clearAll(); moments.setDeadNote(null); } },
    setBoss(b) { hud.setBoss(b); },
    setBossHp(frac, phase) { hud.setBossHp(frac, phase); },
    setTier(t, bump) { hud.setTier(t, bump); },
    setPlayers(p) { hud.setPlayers(p); },
    setAbility(a) { hud.setAbility(a); },

    bossIntro(o) { moments.bossIntro(o); },
    phaseCall(o) { moments.phaseCall(o); },
    bossDeleted(o) { moments.bossDeleted(o); },
    showUpgrades(cards, seconds) { upgrades.show(cards, seconds); },
    navUpgrade(dir) { upgrades.nav(dir); },
    setPickStatus(p, t) { upgrades.status(p, t); },
    hideUpgrades() { upgrades.hide(); },
    toast(text, kind) { moments.toast(text, kind); },
    setDeadNote(text) { moments.setDeadNote(text); },
  };
}
