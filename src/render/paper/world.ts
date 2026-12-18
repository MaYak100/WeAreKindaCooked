import type { Piece } from './api';
import { C, FONT, INK, TAU, offscreen, piece, poly, rng, type Pt } from './util';

/**
 * The world around the arena: desktop wallpaper, the OS window and the arena floor.
 * Everything in game units; the caller has already scaled the context.
 */

export interface Rect { x: number; y: number; w: number; h: number }
const SHADOW = 'rgba(8,4,30,0.5)';

// ------------------------------------------------------------------ wallpaper
function petal(c: CanvasRenderingContext2D, L: number, w: number, sw: number) {
  c.beginPath(); c.moveTo(0, 0);
  c.bezierCurveTo(w * 1.1 + sw, -L * 0.3, w * 0.7 + sw, -L * 0.8, sw * 1.6, -L);
  c.bezierCurveTo(-w * 0.3 + sw, -L * 0.78, -w * 0.8, -L * 0.32, 0, 0); c.closePath();
}
/** One paper sheet with its hard offset shadow (dx, dy in the current units). */
function sheet(c: CanvasRenderingContext2D, path: () => void, col: string, dx: number, dy: number, sh = SHADOW) {
  if (dx === 0 && dy === 0) { path(); c.fillStyle = col; c.fill(); return; }
  c.save(); c.translate(dx, dy); path(); c.fillStyle = sh; c.fill(); c.restore();
  path(); c.fillStyle = col; c.fill();
}

/** The approved layered bloom, drawn in mockup pixels (1920 x 1080). */
function bloom(c: CanvasRenderingContext2D) {
  const W = 1920, H = 1080;
  c.fillStyle = C.desk1; c.fillRect(-400, -400, W + 800, H + 800);
  // a darker sheet over the lower right instead of the gradient
  sheet(c, () => poly(c, [[W * 0.15, H + 400], [W + 400, -200], [W + 400, H + 400]]), '#1d1462', 0, 0);
  const L = (fn: () => void, col: string) => sheet(c, fn, col, 5, 12);
  L(() => { c.beginPath(); c.arc(1700, 150, 420, 0, TAU); }, '#3524B0');
  L(() => { c.beginPath(); c.arc(150, 980, 360, 0, TAU); }, '#2D3BD8');
  L(() => { c.beginPath(); c.arc(1780, 1010, 250, 0, TAU); }, '#5B36E8');
  const cx = 960, cy = 600;
  const rings = [
    { n: 9, L: 1250, w: 330, sw: 120, rot: 0.1, cols: ['#3B2AC4', '#4A30D6', '#2F4DEB', '#5535E0'] },
    { n: 9, L: 980, w: 270, sw: 95, rot: 0.45, cols: ['#6A46FF', '#3F63FF', '#7B55FF'] },
    { n: 9, L: 720, w: 210, sw: 70, rot: 0.8, cols: ['#9C7DFF', '#6F7CFF', '#B49BFF'] },
    { n: 9, L: 460, w: 150, sw: 50, rot: 1.1, cols: ['#CDBDFF', '#A9B4FF', '#E2D8FF'] },
  ];
  for (const R of rings) for (let i = 0; i < R.n; i++) {
    c.save(); c.translate(cx, cy); c.rotate((i / R.n) * TAU + R.rot);
    L(() => petal(c, R.L, R.w, R.sw), R.cols[i % R.cols.length]);
    c.restore();
  }
  L(() => { c.beginPath(); c.arc(cx, cy, 120, 0, TAU); }, '#F1ECFF');
}

// desktop icons, ~16 units tall, flat paper with a hard shadow (no sticker border: they are not alive)
export type IconKind = 'bin' | 'doc' | 'zip';
const ICON_S = 0.25; // mockup px -> units
// The Recycle Bin in mockup px around the icon origin: the can and its lid. Also a sprite of its own (binPieces).
const binCan = (c: CanvasRenderingContext2D, ink: (fn: () => void, col: string) => void) => {
  ink(() => poly(c, [[-24, -20], [24, -20], [19, 32], [-19, 32]]), '#DCE6F4');
  c.fillStyle = '#C3D2EA'; poly(c, [[4, -20], [24, -20], [19, 32], [4, 32]]); c.fill();
};
const binLid = (c: CanvasRenderingContext2D, ink: (fn: () => void, col: string) => void, dy = -32) => ink(() => { c.beginPath(); c.roundRect(-29, dy, 58, 10, 4); }, '#EEF3FB');
function icon(c: CanvasRenderingContext2D, x: number, y: number, kind: IconKind, text: string, seed: number, labelOnly = false) {
  const s = ICON_S;
  c.save(); c.translate(x, y); c.scale(s, s);
  const ink = (fn: () => void, col: string) => sheet(c, fn, col, 5, 7);
  if (labelOnly) { /* the picture is a sprite of its own */ } else if (kind === 'doc') {
    ink(() => poly(c, [[-26, -34], [12, -34], [28, -18], [28, 34], [-26, 34]]), '#fff');
    c.fillStyle = C.frameLo; poly(c, [[12, -34], [28, -18], [12, -18]]); c.fill();
    c.fillStyle = '#2F46E6'; c.fillRect(-16, -8, 34, 5); c.fillRect(-16, 4, 28, 5); c.fillRect(-16, 16, 32, 5);
  } else if (kind === 'zip') {
    ink(() => { c.beginPath(); c.roundRect(-32, -24, 64, 54, 5); }, '#E0A310');
    c.fillStyle = '#FFD23C'; c.beginPath(); c.roundRect(-32, -14, 64, 44, 5); c.fill();
    c.fillStyle = '#E0A310'; c.beginPath(); c.roundRect(-32, -30, 26, 10, 3); c.fill();
    c.fillStyle = INK; for (let i = 0; i < 4; i++) c.fillRect(-4, -12 + i * 10, 8, 5);
  } else {
    binCan(c, ink); binLid(c, ink);
  }
  c.restore();
  // label: a dark slip, Rubik
  c.font = `500 3.6px ${FONT}`;
  const tw = c.measureText(text).width + 4, r = rng(seed), rot = (r() - 0.5) * 0.06;
  c.save(); c.translate(x, y + 13.2); c.rotate(rot);
  c.fillStyle = 'rgba(18,14,44,0.82)'; c.fillRect(-tw / 2, -3, tw, 6);
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 0.2);
  c.restore();
}

/** Calm desktop for the menu: a few big sheets, quiet space on the left. Drawn in mockup pixels. */
function menuSheets(c: CanvasRenderingContext2D) {
  const W = 1920, H = 1080;
  // bottom: violet paper on the right
  c.fillStyle = '#3524B0'; c.fillRect(-400, -400, W + 800, H + 800);
  const MS = 'rgba(6,2,24,0.6)';
  // a brighter round sheet on it, lower right, and a lilac sliver on top of that
  sheet(c, () => { c.beginPath(); c.arc(1760, 900, 330, 0, TAU); }, '#5B36E8', 14, 22, MS);
  sheet(c, () => poly(c, [[1380, H + 200], [W + 200, 600], [W + 200, H + 200]]), '#8C6BFF', 14, 22, MS);
  // middle: night-blue sheet with a hard straight cut
  sheet(c, () => poly(c, [[-400, -400], [1420, -400], [1260, H + 400], [-400, H + 400]]), '#211878', 14, 22, MS);
  // top: the darkest sheet with a soft curved edge; the quiet space for title and buttons
  sheet(c, () => { c.beginPath(); c.moveTo(-400, -400); c.lineTo(1010, -400); c.bezierCurveTo(1150, 260, 900, 700, 1040, H + 400); c.lineTo(-400, H + 400); c.closePath(); }, C.desk0, 14, 22, MS);
}

/**
 * Desktop wallpaper of w x h units. 'game': the approved petals plus a few desktop icons in the margins
 * left and right of `avoid` (the window), keeping the bottom 36 units free. 'menu': calm sheets only.
 */
export interface DeskIcon { kind: IconKind; text: string; x: number; y: number; seed: number }
/** Where the desktop icons go in the margins left and right of `avoid`; a margin narrower than 26 units gets none. */
export function deskIcons(w: number, h: number, avoid?: Rect): DeskIcon[] {
  const top = 8, bottom = h - 36, out: DeskIcon[] = [];
  const left = avoid ? avoid.x : 0, right = avoid ? w - (avoid.x + avoid.w) : 0;
  const col = (m: number, side: -1 | 1, items: [IconKind, string][]) => {
    if (m < 26) return;
    const x = side < 0 ? Math.min(m / 2, 22) : w - Math.min(m / 2, 22);
    items.forEach(([kind, text], i) => { const y = top + 12 + i * 36; if (y + 18 < bottom) out.push({ kind, text, x, y, seed: i * 7 + (side + 2) }); });
  };
  col(left, -1, [['bin', 'Recycle Bin'], ['doc', 'hw_FINAL_v7']]);
  col(right, 1, [['zip', 'free_ram.zip']]);
  return out;
}

/**
 * Desktop wallpaper of w x h units. 'game': the approved petals plus a few desktop icons in the margins
 * left and right of `avoid` (the window), keeping the bottom 36 units free. 'menu': calm sheets only.
 * Icons named in `sprites` get only their label: the scene draws the picture itself (the Recycle Bin fills up).
 */
export function drawWallpaper(c: CanvasRenderingContext2D, w: number, h: number, mode: 'game' | 'menu', avoid?: Rect, sprites: IconKind[] = []) {
  const s = Math.max(w / 1920, h / 1080);
  c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip();
  c.save(); c.translate((w - 1920 * s) / 2, (h - 1080 * s) / 2); c.scale(s, s);
  if (mode === 'menu') menuSheets(c); else bloom(c);
  c.restore();
  if (mode === 'game') for (const q of deskIcons(w, h, avoid)) icon(c, q.x, q.y, q.kind, q.text, q.seed, sprites.includes(q.kind));
  c.restore();
}

// ------------------------------------------------------------------ recycle bin sprite
export interface BinPieces {
  /** The can, origin = the icon origin. */ can: Piece;
  /** The lid, origin = its own centre, which sits at `lidAt` from the icon origin when closed. */ lid: Piece; lidAt: { x: number; y: number };
  /** Top edge of the can (units from the icon origin): what goes in disappears behind it. */ rim: number;
}
/** The desktop Recycle Bin as pieces, exactly the wallpaper icon (no shadow: the renderer adds it). */
export function binPieces(): BinPieces {
  const s = ICON_S, flat = (c: CanvasRenderingContext2D) => (fn: () => void, col: string) => { fn(); c.fillStyle = col; c.fill(); };
  return {
    can: piece(16, 18, (c) => { c.save(); c.scale(s, s); binCan(c, flat(c)); c.restore(); }),
    lid: piece(16, 4, (c) => { c.save(); c.scale(s, s); binLid(c, flat(c), -5); c.restore(); }),
    lidAt: { x: 0, y: -27 * s },
    rim: -20 * s,
  };
}
/** A torn scrap of a deleted boss's sticker sticking out of the bin: its colour with a strip of the white border. */
export function binScrap(color: string, seed: number): Piece {
  const r = rng(seed * 13 + 5), w = 3.6 + r() * 1.4, h = 5.6 + r() * 1.6, j = () => (r() - 0.5) * 1.2;
  const pts: Pt[] = [[-w / 2 + j(), -h / 2], [w / 2 + j(), -h / 2 + j()], [w / 2, h / 2], [-w / 2, h / 2]];
  return piece(w + 3, h + 3, (c) => {
    c.save(); poly(c, pts); c.fillStyle = color; c.fill(); c.clip();
    // the sticker's white border along the top edge: it was cut out of the boss
    c.fillStyle = '#fff'; poly(c, [[-w, -h / 2 - 2], [w, -h / 2 - 2], [w, -h / 2 + 1.1 + j() * 0.3], [-w, -h / 2 + 0.9 + j() * 0.3]]); c.fill();
    c.restore();
  });
}

// ------------------------------------------------------------------ window
/**
 * The off-white OS window around an arena of w x h. Canvas size (w + 8) x (h + titleH + 8), arena at (4, titleH + 2).
 * The arena area stays transparent. The window's own hard shadow is included.
 */
export function drawWindow(c: CanvasRenderingContext2D, w: number, h: number, titleH: number) {
  const x0 = 1, y0 = 0.4, x1 = w + 7, y1 = h + titleH + 5, r = Math.min(4, titleH * 0.35);
  const ax = 4, ay = titleH + 2;
  const outline = () => { c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, [r, r, 1.2, 1.2]); };
  const frame = () => { outline(); c.rect(ax, ay, w, h); };
  // shadow: the frame ring shifted down-right (it also falls a little onto the arena floor)
  c.save(); c.translate(1, 1.8); frame(); c.fillStyle = SHADOW; c.fill('evenodd'); c.restore();
  frame(); c.fillStyle = C.frame; c.fill('evenodd');
  // a darker sheet: the thin inner lip around the arena
  c.save(); frame(); c.clip('evenodd');
  c.strokeStyle = C.frameLo; c.lineWidth = 1.2; c.strokeRect(ax, ay, w, h);
  c.fillStyle = 'rgba(18,14,44,0.10)'; c.fillRect(x0, titleH - 0.15, x1 - x0, 0.3);
  // window buttons on the right: minimise, maximise, close
  const bw = titleH * 1.25, cy = titleH / 2 + y0 / 2, g = titleH * 0.17;
  const bx = windowClose(w, titleH).x - bw * 2;
  c.fillStyle = 'rgba(18,14,44,0.07)'; c.fillRect(bx + bw * 2, y0, bw, titleH - y0);
  c.strokeStyle = INK; c.lineWidth = Math.max(0.35, titleH * 0.045); c.lineCap = 'square';
  c.beginPath(); c.moveTo(bx + bw / 2 - g, cy); c.lineTo(bx + bw / 2 + g, cy); c.stroke();
  c.strokeRect(bx + bw * 1.5 - g, cy - g, g * 2, g * 2);
  c.beginPath(); c.moveTo(bx + bw * 2.5 - g, cy - g); c.lineTo(bx + bw * 2.5 + g, cy + g); c.moveTo(bx + bw * 2.5 + g, cy - g); c.lineTo(bx + bw * 2.5 - g, cy + g); c.stroke();
  c.restore();
}

/** The close button X of the window drawn by drawWindow, in the same canvas units. */
export function windowClose(w: number, titleH: number): Rect {
  const x1 = w + 7, y0 = 0.4, bw = titleH * 1.25;
  return { x: x1 - bw, y: y0, w: bw, h: titleH - y0 };
}

// ------------------------------------------------------------------ floor
/** The motif under a fight: the boss's own silhouette, very large, with its inner sign cut out of it. */
export interface FloorMotif { body: Piece; glyph?: Piece }
/**
 * The arena sheet: quiet dark matte paper with one very faint large shape and a sparse dot grid.
 * With a motif the shape is the current boss; without one, plain rings.
 */
export function drawFloor(c: CanvasRenderingContext2D, w: number, h: number, motif?: FloorMotif) {
  c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip();
  c.fillStyle = C.ink1; c.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h);
  c.fillStyle = 'rgba(255,255,255,0.018)';
  if (motif) {
    // Flat white at 2 %: the same strength as the rings it replaces, so it never competes with red paper or a telegraph.
    const k = (R * 0.86) / Math.max(motif.body.w, motif.body.h), bw = motif.body.w * k * 1.1, bh = motif.body.h * k * 1.1;
    c.save(); c.translate(cx, cy); c.globalAlpha = 0.018;
    offscreen(c, bw, bh, (g) => {
      g.scale(k, k); motif.body.draw(g);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(-bw, -bh, bw * 2, bh * 2);
      if (motif.glyph) { g.globalCompositeOperation = 'destination-out'; motif.glyph.draw(g); }
    });
    c.restore();
  } else {
    c.beginPath(); c.arc(cx, cy, R * 0.32, 0, TAU); c.fill();
    c.beginPath(); c.arc(cx, cy, R * 0.6, 0, TAU); c.arc(cx, cy, R * 0.5, 0, TAU, true); c.fill();
  }
  const step = 16;
  c.fillStyle = 'rgba(200,188,255,0.09)';
  for (let x = (w % step) / 2 + step / 2; x < w; x += step) for (let y = (h % step) / 2 + step / 2; y < h; y += step) {
    c.beginPath(); c.arc(x, y, 0.42, 0, TAU); c.fill();
  }
  c.restore();
}
