import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/900-italic.css';
import './ui.css';
import './cursor.css';

import type { Wallet } from '../app/wallet';
import type { Look } from '../config/skins';
import type { LayoutInfo, Ui, UiCallbacks } from './api';
import { onLang } from '../text';
import { createConnecting } from './connecting';
import { h, paletteVars } from './dom';
import { createHud } from './hud';
import { createIntro, type IntroOpts } from './intro';
import { createLobby, type LobbyOpts } from './lobby';
import { GRAND_MS, createMenu, type MenuOpts } from './menu';
import { createMoments } from './moments';
import { SPRING_SNAPPY } from './motion';
import type { Screen } from './screen';
import { createSettings } from './settings';
import { clearAway, setSoundHook } from './slip';
import { createSummary, type SummaryOpts } from './summary';
import { createUpgrades } from './upgrades';
import { openWardrobe, type Wardrobe } from './wardrobe';

export type { Ui, UiCallbacks, LayoutInfo } from './api';

/** Builds the DOM UI layer inside `root` (usually a full-page container above the canvas). */
export function createUi(root: HTMLElement, cb: UiCallbacks, wallet: Wallet): Ui {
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

  // language and sound: one button with a cog (menu + lobby)
  const settings = createSettings(ui, cb);

  // --- screens ---
  let cur: Screen<any> | null = null;
  /** How the current screen was made and its last options: a change of language makes it again. */
  let remake: { make: () => Screen<any>; o: unknown } | null = null;
  /** The wardrobe lies over the menu or the lobby and goes with it, for example when the host starts the run. */
  let ward: Wardrobe | null = null;
  const wardrobe = (look: Look, taken?: () => number[]) => {
    const under = cur?.el;
    if (ward || !under) return;
    ward = openWardrobe(ui, { look, wallet, taken, onWear: (l) => cb.onProfile(l), onClose: () => { ward = null; under.inert = false; } });
    under.inert = true;
  };
  const withSettings = (kind: string) => kind === 'menu' || kind === 'lobby';
  function show<T>(kind: string, make: () => Screen<T>, o: T, setDelay?: number) {
    if (cur && cur.kind === kind) { cur.update(o); remake = { make, o }; return; }
    leaveScreen();
    remake = { make, o };
    const s = make();
    s.update(o);
    screenLayer.append(s.el);
    s.enter();
    cur = s;
    settings.show(withSettings(kind), setDelay);
  }
  function leaveScreen(keep = false) {
    ward?.close(false); ward = null;
    if (!cur) return;
    cur.destroy?.();
    void clearAway(cur.el);
    cur = null;
    if (!keep) { remake = null; settings.show(false); }
  }
  // A new language: the screen is slapped down again in it (the old one is flicked away), the HUD gets its words.
  onLang(() => {
    hud.relabel();
    if (!cur || !remake || !withSettings(cur.kind)) return;
    const { make, o } = remake, kind = cur.kind;
    leaveScreen(true);
    const s = make();
    s.update(kind === 'menu' ? { ...(o as MenuOpts), grand: false } : o);
    screenLayer.append(s.el);
    s.enter();
    cur = s;
  });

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
    showMenu(o: MenuOpts) { show('menu', () => createMenu(cb, wardrobe), o, o.grand ? GRAND_MS + 500 : undefined); },
    showIntro(o: IntroOpts) { show('intro', () => createIntro(cb), o); },
    showConnecting(text: string) { show('connecting', () => createConnecting(cb), text); },
    showLobby(o: LobbyOpts) { show('lobby', () => createLobby(cb, wardrobe), o); },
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
    toast(text, kind, scripts) { moments.toast(text, kind, scripts); },
    setDeadNote(text) { moments.setDeadNote(text); },
  };
}
