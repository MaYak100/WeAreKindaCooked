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
import { BOSS_SIZE, VIRUS_SIZE, type BossArt, type Piece } from '../render/paper/api';
import { virusPieces } from '../render/paper/virus';
import { SKIN_DEFAULT, type SkinId } from '../config/skins';
import { PAL, PLAYER_COLORS, css } from '../config/palette';

/** Empty space around the sticker, in the sticker's own units (room for the shadow). */
const PAD = 2.5;
const SHADOW_TINT = 'rgba(10, 8, 34, 0.55)';

// The boss art may not exist yet: pick it up as soon as the file appears (Vite re-runs the glob).
const bossModules = import.meta.glob<{ BOSS_ART?: BossArt }>('../render/paper/bosses.ts', { eager: true });
function bossArt(): BossArt | null {
  for (const m of Object.values(bossModules)) if (m && m.BOSS_ART) return m.BOSS_ART;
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

const wrapColor = (i: number) => ((i % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length;

export type VirusMood = 'ok' | 'hurt' | 'blink';

export interface Avatar {
  el: HTMLElement;
  setLook(color: number, skin: SkinId): void;
  setMood(m: VirusMood): void;
}

/**
 * The player's virus as a sticker. `size` = CSS px of the element (used only to pick the raster resolution;
 * the element is sized by CSS).
 */
export function virusAvatar(color: number, skin: SkinId, size: number, cls = ''): Avatar {
  const el = document.createElement('span');
  el.className = 'av av--virus' + (cls ? ' ' + cls : '');
  el.setAttribute('aria-hidden', 'true');
  const shadow = layer('av-shadow');
  const body = layer('av-body');
  const eyes = layer('av-eyes');
  el.append(shadow, body, eyes);
  const res = bucket(size);
  let cur = -1, look = SKIN_DEFAULT;
  let mood: VirusMood = 'ok';
  const draw = () => {
    const v = virusPieces(cur, look), k = `v${look}${cur}`;
    paint(shadow, raster(k, [v.body], VIRUS_SIZE, res, true));
    paint(body, raster(k, [v.body], VIRUS_SIZE, res));
    const e = mood === 'hurt' ? v.hurt : mood === 'blink' ? v.blink : v.eyes;
    paint(eyes, raster(`${k}e${mood}`, [e], VIRUS_SIZE, res));
  };
  const a: Avatar = {
    el,
    setLook(i, skin) {
      const n = wrapColor(i);
      if (n === cur && skin === look) return;
      cur = n; look = skin;
      draw();
    },
    setMood(m) {
      if (m === mood) return;
      mood = m;
      if (cur >= 0) draw();
    },
  };
  a.setLook(color, skin);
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

/** The boss icon sticker (body + glyph at rest), with its offset shadow. */
export function bossAvatar(id: BossId, size: number, cls = ''): HTMLElement {
  const el = document.createElement('span');
  el.className = 'av av--boss' + (cls ? ' ' + cls : '');
  el.setAttribute('aria-hidden', 'true');
  const shadow = layer('av-shadow');
  const body = layer('av-body');
  el.append(shadow, body);
  const res = bucket(size);
  const art = bossArt()?.[id];
  const pieces = art ? [art.body, ...(art.glyph ? [art.glyph] : [])] : [tile(FALLBACK[id] ?? PAL.lilac)];
  const key = `b${id}${art ? 'a' : 'f'}`;
  paint(shadow, raster(key, pieces, BOSS_SIZE, res, true));
  paint(body, raster(key, pieces, BOSS_SIZE, res));
  return el;
}
