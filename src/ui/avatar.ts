/**
 * Paper art for the DOM: the player's virus and the boss icon, rasterised once from the renderer's
 * cut-outs (src/render/paper, Canvas 2D in game units) into small high-dpi canvases.
 *
 * Every avatar is a stack of absolutely positioned canvases inside `span.av`:
 *   .av-shadow  the silhouette tinted dark, shifted by CSS (--av-sx / --av-sy, default 1.2 / 1.8 game units)
 *   .av-body    the sticker (white border included)
 *   .av-eyes    virus only: the eyes, kept upright while the body may roll
 * The sticker fills the element minus PAD units on each side, so the shadow never gets cut off.
 */
import type { BossId } from '../core/types';
import { BOSS_SIZE, VIRUS_SIZE, type BossArt, type BossPieces, type Piece } from '../render/paper/api';
import { lookKey, virusPieces } from '../render/paper/virus';
import { sameLook, type Look } from '../config/skins';
import { PAL, css } from '../config/palette';

/** Empty space around the sticker, in the sticker's own units (room for the shadow). */
const PAD = 2.5;
const SHADOW_TINT = 'rgba(10, 8, 34, 0.55)';

// The boss art may not exist yet: pick it up as soon as the file appears (Vite re-runs the glob).
const bossModules = import.meta.glob<{ BOSS_ART?: BossArt; GEMINI_ALT?: BossPieces }>('../render/paper/bosses.ts', { eager: true });
function bossArt(): BossArt | null {
  for (const m of Object.values(bossModules)) if (m && m.BOSS_ART) return m.BOSS_ART;
  return null;
}
/** The second twin of Gemini. */
function altArt(): BossPieces | null {
  for (const m of Object.values(bossModules)) if (m && m.GEMINI_ALT) return m.GEMINI_ALT;
  return null;
}

const dpr = () => Math.min(3, Math.max(1, window.devicePixelRatio || 1));
/** Canvas resolution buckets, so a handful of rasters serve every size. */
const bucket = (cssPx: number) => {
  const want = cssPx * dpr();
  for (const b of [48, 96, 160, 256, 384, 640]) if (want <= b) return b;
  return 768;
};

const cache = new Map<string, HTMLCanvasElement>();

/** Draws pieces (same origin) into a square canvas of `res` px covering `box + 2*PAD` units. */
function raster(key: string, pieces: Piece[], box: number, res: number, silhouette = false): HTMLCanvasElement {
  const k = `${key}|${res}|${silhouette ? 's' : 'f'}`;
  let c = cache.get(k);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = res;
    const g = c.getContext('2d')!;
    const s = res / (box + PAD * 2);
    g.save();
    g.translate(res / 2, res / 2);
    g.scale(s, s);
    for (const p of pieces) {
      try { g.save(); p.draw(g); } catch { /* broken art must not take the UI down */ } finally { g.restore(); }
    }
    g.restore();
    if (silhouette) {
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = SHADOW_TINT;
      g.fillRect(0, 0, res, res);
    }
    cache.set(k, c);
  }
  return c;
}

/** Copies a cached raster into the given (or a new) canvas. */
function paint(dst: HTMLCanvasElement, src: HTMLCanvasElement) {
  if (dst.width !== src.width) { dst.width = src.width; dst.height = src.height; }
  const g = dst.getContext('2d')!;
  g.clearRect(0, 0, dst.width, dst.height);
  g.drawImage(src, 0, 0);
}

const layer = (cls: string) => {
  const c = document.createElement('canvas');
  c.className = cls;
  c.setAttribute('aria-hidden', 'true');
  return c;
};

export type VirusMood = 'ok' | 'hurt' | 'blink';

export interface Avatar {
  el: HTMLElement;
  setLook(l: Look): void;
  setMood(m: VirusMood): void;
}

/**
 * The player's virus as a sticker. `size` = CSS px of the element (used only to pick the raster resolution;
 * the element is sized by CSS). `av--front` in `cls`: nose down, so its face looks at the player the right way up; without it the nose is up.
 */
export function virusAvatar(first: Look, size: number, cls = ''): Avatar {
  const el = document.createElement('span');
  el.className = 'av av--virus' + (cls ? ' ' + cls : '');
  el.setAttribute('aria-hidden', 'true');
  const shadow = layer('av-shadow');
  const body = layer('av-body');
  const eyes = layer('av-eyes');
  el.append(shadow, body, eyes);
  const res = bucket(size);
  let cur: Look | null = null;
  let mood: VirusMood = 'ok';
  const draw = () => {
    const v = virusPieces(cur!), k = `v${lookKey(cur!)}`;
    paint(shadow, raster(k, [v.body], VIRUS_SIZE, res, true));
    paint(body, raster(k, [v.body], VIRUS_SIZE, res));
    const e = mood === 'hurt' ? v.hurt : mood === 'blink' ? v.blink : v.eyes;
    paint(eyes, raster(`${k}e${mood}`, [e], VIRUS_SIZE, res));
  };
  const a: Avatar = {
    el,
    setLook({ color, skin, eyes }) {
      const next = { color, skin, eyes };
      if (cur && sameLook(cur, next)) return;
      cur = next;
      draw();
    },
    setMood(m) {
      if (m === mood) return;
      mood = m;
      if (cur) draw();
    },
  };
  a.setLook(first);
  return a;
}

/** Placeholder boss sticker until src/render/paper/bosses.ts lands: a coloured app tile with a white border. */
const FALLBACK: Record<BossId, number> = {
  defender: PAL.sky, kaspersky: PAL.mint, firewall: PAL.desk2, gc: PAL.lilac, taskmgr: PAL.sky, defrag: PAL.yellow,
  claude: PAL.yellow, chatgpt: PAL.good, gemini: PAL.desk3, mcafee: PAL.grey, ccleaner: PAL.mint, update: PAL.desk2,
};
function tile(col: number): Piece {
  const s = BOSS_SIZE * 0.86;
  const rr = (g: CanvasRenderingContext2D, w: number, r: number) => {
    g.beginPath();
    g.roundRect(-w / 2, -w / 2, w, w, r);
  };
  return {
    w: s, h: s,
    draw(g) {
      g.fillStyle = '#fff'; rr(g, s, 9); g.fill();
      g.fillStyle = css(col); rr(g, s - 7, 6.5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)'; rr(g, s * 0.32, 3); g.fill();
    },
  };
}

/** A boss avatar element covers this many game units: the sticker and the room for its shadow. At `--px` per unit it has the size of the boss in the arena. */
export const BOSS_AV_UNITS = BOSS_SIZE + PAD * 2;

/** The whole icon at rest (body + glyph). `alt`: the second twin. */
function bossWhole(id: BossId, alt: boolean): { key: string; pieces: Piece[] } {
  const art = alt ? altArt() ?? bossArt()?.[id] : bossArt()?.[id];
  return { key: `b${id}${alt ? '2' : ''}${art ? 'a' : 'f'}`, pieces: art ? [art.body, ...(art.glyph ? [art.glyph] : [])] : [tile(FALLBACK[id] ?? PAL.lilac)] };
}

/** A raster with `d` px taken off its rim all around (cached). */
function trimmed(key: string, src: HTMLCanvasElement, d: number): HTMLCanvasElement {
  const k = `${key}|${src.width}|trim${d.toFixed(1)}`;
  let c = cache.get(k);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = src.width;
    const g = c.getContext('2d')!;
    g.drawImage(src, 0, 0);
    // Kept only where the shape shifted in every direction still covers: the shape shrinks by d.
    g.globalCompositeOperation = 'destination-in';
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; g.drawImage(src, Math.cos(a) * d, Math.sin(a) * d); }
    cache.set(k, c);
  }
  return c;
}

/**
 * The boss icon sticker (body + glyph at rest), with its offset shadow.
 * `trim` (game units) cuts the rim off: without its dark outline the sticker's white border melts into white paper under it,
 * and the icon reads as a part of that sheet, not as a sticker on top of it (the intro strip).
 */
export function bossAvatar(id: BossId, size: number, cls = '', alt = false, trim = 0): HTMLElement {
  const el = document.createElement('span');
  el.className = 'av av--boss' + (cls ? ' ' + cls : '');
  el.setAttribute('aria-hidden', 'true');
  const shadow = layer('av-shadow');
  const body = layer('av-body');
  el.append(shadow, body);
  const res = bucket(size);
  const { key, pieces } = bossWhole(id, alt);
  paint(shadow, raster(key, pieces, BOSS_SIZE, res, true));
  const whole = raster(key, pieces, BOSS_SIZE, res);
  paint(body, trim > 0 ? trimmed(key, whole, (trim * res) / BOSS_AV_UNITS) : whole);
  return el;
}

const masks = new Map<string, string>();
/**
 * The silhouette of the boss sticker as an image URL, for cutting its shape out of a slip with a CSS mask.
 * It covers BOSS_AV_UNITS, like the avatar. `rot` (degrees) turns it, to undo the tilt of the slip it is cut from.
 */
export function bossMask(id: BossId, size: number, alt = false, rot = 0): string {
  const res = bucket(size), k = `${id}|${alt}|${res}|${rot.toFixed(2)}`;
  let url = masks.get(k);
  if (!url) {
    // The sticker itself, not the tinted shadow raster: a mask reads the alpha, and the sticker is fully opaque.
    const { key, pieces } = bossWhole(id, alt), src = raster(key, pieces, BOSS_SIZE, res);
    const c = document.createElement('canvas');
    c.width = c.height = res;
    const g = c.getContext('2d')!;
    g.translate(res / 2, res / 2); g.rotate((rot * Math.PI) / 180);
    g.drawImage(src, -res / 2, -res / 2);
    masks.set(k, (url = c.toDataURL()));
  }
  return url;
}

/** Room the torn halves need, in units of the whole sticker: they lie a little apart. */
const TORN_BOX = BOSS_SIZE * 1.3;
/**
 * A deleted boss: its icon torn in two, the halves a little apart and turned away from each other.
 * Same layers as bossAvatar; the element covers TORN_BOX + 2*PAD units.
 */
export function bossTornAvatar(id: BossId, size: number, cls = ''): HTMLElement {
  const el = document.createElement('span');
  el.className = 'av av--boss av--torn' + (cls ? ' ' + cls : '');
  el.setAttribute('aria-hidden', 'true');
  const shadow = layer('av-shadow');
  const body = layer('av-body');
  el.append(shadow, body);
  const res = bucket(size);
  const art = bossArt()?.[id];
  // Without the art: the placeholder tile cut straight down the middle.
  const halves: [Piece, Piece] = art?.torn ?? (() => {
    const t = tile(FALLBACK[id] ?? PAL.lilac);
    const cut = (side: -1 | 1): Piece => ({ w: t.w, h: t.h, draw(g) { g.beginPath(); g.rect(side < 0 ? -t.w : 0, -t.h, t.w, t.h * 2); g.clip(); t.draw(g); } });
    return [cut(-1), cut(1)];
  })();
  const n = art?.apart ?? { x: 1, y: 0.3 };
  const apart = (p: Piece, side: -1 | 1): Piece => ({
    w: p.w, h: p.h,
    draw(g) { g.translate(side * n.x * BOSS_SIZE * 0.08, side * n.y * BOSS_SIZE * 0.08); g.rotate(side * 0.1); p.draw(g); },
  });
  const pieces = [apart(halves[0], -1), apart(halves[1], 1)];
  const key = `t${id}${art ? 'a' : 'f'}`;
  paint(shadow, raster(key, pieces, TORN_BOX, res, true));
  paint(body, raster(key, pieces, TORN_BOX, res));
  return el;
}
