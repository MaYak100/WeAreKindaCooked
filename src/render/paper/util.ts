import { PAL, css } from '../../config/palette';
import type { Piece } from './api';

/** Shared helpers for the paper cut-outs. Everything is in game units unless said otherwise. */

export const TAU = Math.PI * 2;
export const FONT = "Rubik, 'Segoe UI', sans-serif";
export const INK = css(PAL.text);
export const C = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, css(v)])) as Record<keyof typeof PAL, string>;

export const piece = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Piece => ({ w, h, draw });

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Pt = [number, number];
export function poly(c: CanvasRenderingContext2D, pts: Pt[]) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

/** Pixels per game unit of the context's current transform. */
export function pxPerUnit(c: CanvasRenderingContext2D) {
  const m = c.getTransform();
  return Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
}

function mk(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h));
  return cv;
}

/**
 * Draws `fn` (in unit coords, origin at the centre of a w x h box) into an offscreen canvas at the
 * resolution of `c`, then copies it onto `c`. Lets pieces use composite operations safely.
 */
export function offscreen(c: CanvasRenderingContext2D, w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) {
  const k = Math.min(48, Math.max(4, pxPerUnit(c) * 1.05));
  const cv = mk(w * k, h * k), g = cv.getContext('2d')!;
  g.scale(cv.width / w, cv.height / h); g.translate(w / 2, h / 2);
  fn(g);
  c.drawImage(cv, -w / 2, -h / 2, w, h);
}

/** Piece silhouette in one flat colour, drawn at the piece origin. */
export function silhouette(g: CanvasRenderingContext2D, p: Piece, col: string) {
  g.save(); p.draw(g); g.restore();
  g.save(); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(-p.w, -p.h, p.w * 2, p.h * 2); g.restore();
}

/** Furthest extent of a piece's opaque pixels along direction (dx, dy) (unit vector), in units. */
const extCache = new WeakMap<Piece, Map<string, number>>();
export function extentAlong(p: Piece, dx: number, dy: number): number {
  let m = extCache.get(p); if (!m) extCache.set(p, (m = new Map()));
  const key = dx.toFixed(3) + ',' + dy.toFixed(3);
  const hit = m.get(key); if (hit !== undefined) return hit;
  const k = 6, W = p.w * 1.6, H = p.h * 1.6;
  const cv = mk(W * k, H * k), g = cv.getContext('2d', { willReadFrequently: true })!;
  g.scale(k, k); g.translate(W / 2, H / 2); p.draw(g);
  const d = g.getImageData(0, 0, cv.width, cv.height).data;
  let best = -1e9;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    if (d[(y * cv.width + x) * 4 + 3] < 100) continue;
    const ux = (x + 0.5) / k - W / 2, uy = (y + 0.5) / k - H / 2, v = ux * dx + uy * dy;
    if (v > best) best = v;
  }
  m.set(key, best);
  return best;
}

// ------------------------------------------------------------------ damage helpers

/** Distance of the corner cut from the centre along the down-right diagonal. */
function cutDist(body: Piece, depth: number) {
  const n = Math.SQRT1_2;
  return extentAlong(body, n, n) - depth;
}
/** Clip to the half plane x + y < d*sqrt2 (everything except the bottom-right corner). */
function clipKeep(c: CanvasRenderingContext2D, d: number, R: number) {
  const s = d * Math.SQRT2;
  poly(c, [[-R, -R], [R, -R], [R, s - R], [s - R, R], [-R, R]]); c.clip();
}
function clipAway(c: CanvasRenderingContext2D, d: number, R: number) {
  const s = d * Math.SQRT2;
  poly(c, [[R, s - R], [R, R], [s - R, R]]); c.clip();
}

/** The body with its bottom-right corner cut away. */
export function cutCorner(body: Piece, depth = Math.max(body.w, body.h) * 0.24): Piece {
  return piece(body.w, body.h, (c) => {
    const d = cutDist(body, depth), R = Math.max(body.w, body.h) * 2;
    c.save(); clipKeep(c, d, R); body.draw(c); c.restore();
  });
}

/**
 * A glyph turned by `angle` and cut like the worn body under it, so a turning sign never shows over the corner that is gone. The scene
 * keeps one per step of the turn.
 */
export function cutGlyph(body: Piece, glyph: Piece, angle: number, depth = Math.max(body.w, body.h) * 0.24): Piece {
  return piece(body.w, body.h, (c) => {
    const d = cutDist(body, depth), R = Math.max(body.w, body.h) * 2;
    c.save(); clipKeep(c, d, R); c.rotate(angle); glyph.draw(c); c.restore();
  });
}

/** The cut-away corner folded over the cut line: the back of the sticker, flat pale paper. */
export function flap(body: Piece, depth = Math.max(body.w, body.h) * 0.24, back = C.frame, crease = C.frameLo): Piece {
  return piece(body.w, body.h, (c) => {
    const d = cutDist(body, depth), R = Math.max(body.w, body.h) * 2, s = d * Math.SQRT2;
    offscreen(c, body.w, body.h, (g) => {
      g.save();
      g.transform(0, -1, -1, 0, s, s); // mirror over the line x + y = s
      clipAway(g, d, R); body.draw(g);
      g.restore();
      g.save(); g.globalCompositeOperation = 'source-in'; g.fillStyle = back; g.fillRect(-R, -R, 2 * R, 2 * R); g.restore();
      // one darker sheet along the crease
      g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = crease;
      const t = depth * 0.28; poly(g, [[-R, s + R], [s + R, -R], [s + R - t * 1.414, -R], [-R, s + R - t * 1.414]]); g.fill();
      g.restore();
    });
  });
}

/** A ragged tear line from top to bottom, roughly through the centre. */
export function tearLine(h: number, seed: number, amp: number, n = 9): Pt[] {
  const r = rng(seed), pts: Pt[] = [], tilt = (r() - 0.5) * amp * 1.6;
  for (let i = 0; i <= n; i++) {
    const k = i / n, y = -h / 2 - 2 + k * (h + 4);
    pts.push([(i % 2 ? 1 : -1) * amp * (0.35 + r() * 0.65) + (k - 0.5) * tilt, y]);
  }
  return pts;
}

/** Splits any drawing into two halves along a ragged line, with a white torn fringe on each edge. */
export function tornHalves(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, seed = 5, fringe = 0, edge = '#ffffff'): [Piece, Piece] {
  const line = tearLine(h, seed, Math.min(w, h) * 0.06);
  const fr = fringe || Math.min(w, h) * 0.035;
  const half = (side: -1 | 1) => piece(w, h, (c) => {
    offscreen(c, w, h, (g) => {
      const R = Math.max(w, h) * 2;
      g.save(); poly(g, [[side * R, -R], ...line, [side * R, R]]); g.clip(); draw(g); g.restore();
      g.save(); g.globalCompositeOperation = 'source-atop'; g.strokeStyle = edge; g.lineWidth = fr * 2; g.lineJoin = 'round';
      g.beginPath(); line.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore();
    });
  });
  return [half(-1), half(1)];
}

/** Sticker: ink hairline, even white border, then the face. `path` builds the shape. */
export function sticker(c: CanvasRenderingContext2D, path: (c: CanvasRenderingContext2D) => void, fill: string | CanvasGradient, b: number, hair = b * 0.2) {
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (hair > 0) { path(c); c.lineWidth = 2 * b + 2 * hair; c.strokeStyle = INK; c.stroke(); }
  path(c); c.lineWidth = 2 * b; c.strokeStyle = '#fff'; c.stroke();
  path(c); c.fillStyle = '#fff'; c.fill();
  path(c); c.fillStyle = fill; c.fill();
}

// ------------------------------------------------------------------ text

export function font(size: number, weight = 700, italic = false) {
  return `${italic ? 'italic ' : ''}${weight} ${size.toFixed(2)}px ${FONT}`;
}

/** Greedy word wrap at a given font; returns lines. */
function wrap(c: CanvasRenderingContext2D, words: string[], maxW: number) {
  const lines: string[] = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || c.measureText(t).width <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Finds the largest font size (<= maxSize) at which `text` fits a box, wrapping onto up to `maxLines` lines.
 * Returns null if even minSize does not fit.
 */
export function fitText(c: CanvasRenderingContext2D, text: string, boxW: number, boxH: number,
  o: { weight?: number; italic?: boolean; maxSize: number; minSize?: number; maxLines?: number; lh?: number }) {
  const words = text.split(' '), lh = o.lh ?? 1.0, min = o.minSize ?? 1.5;
  for (let size = o.maxSize; size >= min; size *= 0.94) {
    c.font = font(size, o.weight, o.italic);
    const lines = wrap(c, words, boxW);
    if (lines.length > (o.maxLines ?? 3)) continue;
    if (lines.some((l) => c.measureText(l).width > boxW)) continue;
    if (lines.length * size * lh > boxH) continue;
    return { size, lines };
  }
  return null;
}

export function drawLines(c: CanvasRenderingContext2D, lines: string[], x: number, y: number, size: number, lh = 1.0, align: CanvasTextAlign = 'center') {
  c.textAlign = align; c.textBaseline = 'middle';
  const top = y - ((lines.length - 1) * size * lh) / 2;
  lines.forEach((l, i) => c.fillText(l, x, top + i * size * lh + size * 0.04));
}
