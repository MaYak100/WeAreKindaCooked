/**
 * Settings: one small paper button with a cog in the top right corner (menu and lobby). It opens a slip with the language
 * the sound (volume and mute) and the arrow of the own virus. All are kept by the game in localStorage; the language in src/text.
 */
import { ARROWS, ARROW_KEY, savedArrow } from '../config/arrow';
import { savedVolume } from '../config/audio';
import { LANGS, T, lang, onLang, setLang } from '../text';
import type { UiCallbacks } from './api';
import { h } from './dom';
import { Slip, slip, slipButton } from './slip';

const NS = 'http://www.w3.org/2000/svg';
/** A paper cog: eight blunt teeth and a round hole, 24 x 24. */
function cog(): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-12 -12 24 24');
  svg.setAttribute('class', 'set-cog');
  svg.setAttribute('aria-hidden', 'true');
  const pts: string[] = [];
  const n = 8, R = 11, r = 8.2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = (Math.PI * 2) / n;
    for (const [k, rad] of [[-0.42, r], [-0.24, R], [0.24, R], [0.42, r]] as const) {
      const b = a + k * w;
      pts.push(`${(Math.cos(b) * rad).toFixed(2)} ${(Math.sin(b) * rad).toFixed(2)}`);
    }
  }
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', `M${pts.join(' L')} Z M3.6 0 A3.6 3.6 0 1 0 -3.6 0 A3.6 3.6 0 1 0 3.6 0 Z`);
  p.setAttribute('fill-rule', 'evenodd');
  svg.append(p);
  return svg;
}

export function createSettings(host: HTMLElement, cb: UiCallbacks) {
  let muted = false, volume = savedVolume(null), arrow = savedArrow(null);
  try { muted = localStorage.getItem('wakc-mute') === '1'; volume = savedVolume(localStorage.getItem('wakc-volume')); arrow = savedArrow(localStorage.getItem(ARROW_KEY)); } catch { /* private mode */ }

  const btn = slipButton('', { paper: 'white', size: 'small', tilt: 2.5, cls: 'set-btn', attrs: { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' } });
  btn.face.querySelector('.btn-label')!.remove();
  btn.face.append(cog());
  const wrap = h('div', 'set-wrap', null, btn.root);
  host.append(wrap);

  let panel: Slip | null = null;
  /** The texts of the open panel, for a change of language while it is open. */
  let relabel: (() => void) | null = null;

  const syncBtn = () => {
    btn.root.title = T().settings;
    btn.root.setAttribute('aria-label', T().settings);
    btn.root.setAttribute('aria-expanded', String(!!panel));
    // Muted shows on the closed button too: otherwise nobody knows why it is quiet.
    btn.root.classList.toggle('is-muted', muted);
  };
  syncBtn();

  function build(): Slip {
    const p = slip({ paper: 'white', sticker: true, tilt: -1.2, cls: 'set-panel', cut: 8, attrs: { role: 'dialog' } });

    // --- language: one slip per language, the chosen one is yellow ---
    const langLabel = h('span', 'field-label');
    const langs = h('div', 'set-langs', { role: 'radiogroup' });
    const opts = LANGS.map((l) => {
      const b = slipButton(l.name, { paper: 'white', size: 'small', sticker: false, maxTilt: 2, attrs: { role: 'radio', lang: l.id } });
      b.root.addEventListener('click', () => {
        if (lang() === l.id) return;
        setLang(l.id); // the listeners redraw the screen and this panel
        b.bump(0.4);
      });
      langs.append(b.root);
      return { id: l.id, b };
    });
    const syncLangs = () => opts.forEach(({ id, b }) => {
      const on = id === lang();
      b.setPaper(on ? 'yellow' : 'white');
      b.root.setAttribute('aria-checked', String(on));
    });

    // --- sound: the slider (a strip of dark paper and a violet sheet to hold) and the mute toggle ---
    const soundLabel = h('span', 'field-label');
    const range = h('input', 'vol-range', { type: 'range', min: 0, max: 1, step: 0.01 });
    range.value = String(volume);
    const syncVolume = () => range.style.setProperty('--fill', `${volume * 100}%`);
    syncVolume();
    const mute = slipButton('', { paper: 'white', size: 'small', tilt: 2, sticker: false, cls: 'mute-btn' });
    mute.face.querySelector('.btn-label')!.remove();
    mute.face.prepend(h('span', 'mute-icon', { 'aria-hidden': 'true' }));
    const syncMute = () => {
      mute.root.setAttribute('aria-pressed', String(muted));
      mute.root.classList.toggle('is-muted', muted);
      mute.root.title = muted ? T().soundOff : T().soundOn;
      sound.classList.toggle('is-muted', muted);
      syncBtn();
    };
    mute.root.addEventListener('click', () => { muted = !muted; syncMute(); mute.bump(0.4); cb.onMute(muted); });
    let ticked = 0;
    range.addEventListener('input', () => {
      volume = Number(range.value);
      syncVolume();
      // moving the slider is asking for sound
      if (muted) { muted = false; syncMute(); cb.onMute(false); }
      cb.onVolume(volume);
      // a tick now and then, to hear how loud it is: there is no music in the menu
      const now = performance.now();
      if (now - ticked > 110) { ticked = now; cb.onSound('press'); }
    });
    const sound = h('div', 'set-sound', null, range, mute.root);

    // --- the arrow of the own virus: one slip per place, the chosen one is yellow ---
    const arrowLabel = h('span', 'field-label');
    const arrows = h('div', 'set-arrows', { role: 'radiogroup' });
    const places = ARROWS.map((id) => {
      const b = slipButton('', { paper: 'white', size: 'small', sticker: false, maxTilt: 1.5, attrs: { role: 'radio' } });
      b.root.addEventListener('click', () => { if (arrow === id) return; arrow = id; syncArrows(); b.bump(0.4); cb.onArrow(id); });
      arrows.append(b.root);
      return { id, b };
    });
    const syncArrows = () => places.forEach(({ id, b }) => {
      b.setPaper(id === arrow ? 'yellow' : 'white');
      b.root.setAttribute('aria-checked', String(id === arrow));
    });

    p.face.append(h('div', 'set-row', null, langLabel, langs), h('div', 'set-row', null, soundLabel, sound), h('div', 'set-row', null, arrowLabel, arrows));
    relabel = () => {
      const t = T();
      langLabel.textContent = t.language;
      soundLabel.textContent = t.sound;
      arrowLabel.textContent = t.arrow;
      arrows.setAttribute('aria-label', t.arrow);
      places.forEach(({ id, b }) => { b.face.querySelector('.btn-label')!.textContent = t.arrows[id]; });
      p.root.setAttribute('aria-label', t.settings);
      langs.setAttribute('aria-label', t.language);
      range.setAttribute('aria-label', t.volume);
      mute.root.setAttribute('aria-label', t.mute);
      syncLangs();
      syncArrows();
      syncMute();
    };
    relabel();
    return p;
  }

  const onDown = (e: PointerEvent) => { if (!wrap.contains(e.target as Node)) close(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); btn.root.focus({ preventScroll: true }); } };

  function open() {
    if (panel) return;
    panel = build();
    wrap.append(panel.root);
    panel.slap(0, { from: 1.25 });
    syncBtn();
    addEventListener('pointerdown', onDown, true);
    addEventListener('keydown', onKey, true);
  }
  function close() {
    if (!panel) return;
    void panel.flick({ x: 60, y: -140 });
    panel = null; relabel = null;
    syncBtn();
    removeEventListener('pointerdown', onDown, true);
    removeEventListener('keydown', onKey, true);
  }
  btn.root.addEventListener('click', () => { if (panel) close(); else open(); btn.bump(0.3); });
  onLang(() => { syncBtn(); relabel?.(); });

  let shown = false;
  return {
    /** Shown on the menu and in the lobby; `delay` lets the screen land first. */
    show(v: boolean, delay = 500) {
      if (v === shown) return;
      shown = v;
      wrap.classList.toggle('is-on', v);
      if (v) btn.slap(delay, { sound: false, from: 1.3 }); else close();
    },
  };
}
