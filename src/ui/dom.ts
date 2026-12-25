import { PAL, PLAYER_COLORS, css } from '../config/palette';

type Attrs = Record<string, string | number | boolean | undefined | null>;
type Child = Node | string | null | undefined | false;

/** Tiny element builder. Text is always set via text nodes (names are untrusted). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string | null, attrs?: Attrs | null, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export const txt = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };

export function playerColor(i: number) {
  const c = PLAYER_COLORS[((i % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length];
  return { main: css(c.main), dark: css(c.dark), light: css(c.light), name: c.name };
}

/** Sets --pc / --pc-dark / --pc-light on an element. */
export function setPlayerVars(el: HTMLElement, colorIdx: number) {
  const c = playerColor(colorIdx);
  el.style.setProperty('--pc', c.main);
  el.style.setProperty('--pc-dark', c.dark);
  el.style.setProperty('--pc-light', c.light);
}

/** Palette as CSS custom properties (--c-ink1, --c-haz ...). */
export function paletteVars(el: HTMLElement) {
  for (const [k, v] of Object.entries(PAL)) el.style.setProperty('--c-' + k, css(v));
}

/** A script and a number: `+` for what has just been earned. */
export const scriptsEl = (n: number, plus = true) => h('span', 'scripts', null, h('i', 'script-ic', { 'aria-hidden': 'true' }), `${plus ? '+' : ''}${n}`);

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function clamp01(x: number) { return x < 0 ? 0 : x > 1 ? 1 : Number.isFinite(x) ? x : 0; }
