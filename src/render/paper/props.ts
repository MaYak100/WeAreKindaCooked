import type { Piece } from './api';
import { C, TAU, drawLines, fitText, font, piece, poly, rng, type Pt } from './util';

/**
 * Attack props: the hazard family only (red paper). Pale edge, flat sheets, one darker sheet at most.
 * All in game units, origin at the centre.
 */

const EDGE = 0.55; // pale outer edge of every hazard sheet

/** Rounded-rect hazard sheet: pale edge, then the red sheet. */
function hazSheet(c: CanvasRenderingContext2D, w: number, h: number, r: number, fill = C.haz) {
  c.fillStyle = C.hazHot; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, r); c.fill();
  c.fillStyle = fill; c.beginPath(); c.roundRect(-w / 2 + EDGE, -h / 2 + EDGE, w - 2 * EDGE, h - 2 * EDGE, Math.max(0, r - EDGE)); c.fill();
}
/** Polygon hazard sheet: pale edge as an even stroke around it. */
function hazPoly(c: CanvasRenderingContext2D, pts: Pt[], fill = C.haz, edge = EDGE) {
  c.lineJoin = 'round';
  poly(c, pts); c.lineWidth = edge * 2; c.strokeStyle = C.hazHot; c.stroke();
  c.fillStyle = fill; c.fill();
}
function cross(c: CanvasRenderingContext2D, x: number, y: number, s: number, lw: number, col: string) {
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x - s, y - s); c.lineTo(x + s, y + s); c.moveTo(x + s, y - s); c.lineTo(x - s, y + s); c.stroke();
}

// ------------------------------------------------------------------ popups
const POPUPS: { file: string; big: string; small: string; short: string }[] = [
  { file: 'chatgpt.exe', big: 'REGENERATE?', small: 'are you sure? (yes)', short: 'REGEN?' },
  { file: 'defender.exe', big: 'THREAT FOUND', small: "it's you. it's always you", short: 'THREAT' },
  { file: 'wuauclt.exe', big: 'RESTART NOW?', small: 'later is not an option', short: 'REBOOT' },
  { file: 'mcafee.exe', big: 'TRIAL EXPIRED', small: 'and so have you', short: 'EXPIRED' },
  { file: 'ccleaner.exe', big: '4.2 GB OF YOU', small: 'can be removed', short: '-4.2 GB' },
  { file: 'avp.exe', big: 'QUARANTINED', small: 'please hold still', short: 'HOLD' },
  { file: 'claude.exe', big: 'ABSOLUTELY RIGHT!', small: 'deleting you now', short: 'RIGHT!' },
  { file: 'taskmgr.exe', big: 'END TASK?', small: 'you are not responding', short: 'END?' },
];
export const POPUP_TEXTS = POPUPS;

/**
 * The red paper mini-window: title strip with file name and x, a big bold italic line, a small second line.
 * Any size from 30 x 26 to 110 x 50 and tall ones like 34 x 60: the text wraps or falls back to a short version.
 */
export function popup(w: number, h: number, variant: number): Piece {
  const t = POPUPS[((variant % 8) + 8) % 8];
  return piece(w, h, (c) => {
    const fr = Math.max(1.4, Math.min(2.4, Math.min(w, h) * 0.06)); // red frame
    const th = Math.max(5, Math.min(8, h * 0.17)); // title strip
    hazSheet(c, w, h, Math.min(3, Math.min(w, h) * 0.1));
    // dark inner sheet
    const ix = -w / 2 + fr, iy = -h / 2 + th, iw = w - 2 * fr, ih = h - th - fr;
    c.fillStyle = C.hazDeep; c.beginPath(); c.roundRect(ix, iy, iw, ih, 1); c.fill();
    // title strip: file name + x
    const xs = th * 0.2;
    cross(c, w / 2 - fr - xs - 0.6, -h / 2 + th / 2 + 0.1, xs, Math.max(0.5, th * 0.11), C.hazHot);
    const nameW = w - 2 * fr - xs * 2 - 3;
    c.fillStyle = C.hazHot;
    const nf = fitText(c, t.file, nameW, th * 0.7, { weight: 700, maxSize: th * 0.52, minSize: 2.2, maxLines: 1 });
    if (nf) { c.font = font(nf.size, 700); drawLines(c, nf.lines, -w / 2 + fr + 0.4, -h / 2 + th / 2 + 0.25, nf.size, 1, 'left'); }
    // body text
    const pad = Math.max(1.2, iw * 0.06), bw = iw - pad * 2, bh = ih - pad * 1.4;
    const tryBig = (txt: string, frac: number) => fitText(c, txt, bw, bh * frac, { weight: 900, italic: true, maxSize: Math.min(11, bh * 0.5), minSize: 3.6, maxLines: 3, lh: 0.95 });
    let big = tryBig(t.big, 0.66), small = big ? fitText(c, t.small, bw, bh * 0.3, { weight: 500, maxSize: Math.min(5, big.size * 0.5), minSize: 2.6, maxLines: 2, lh: 1.05 }) : null;
    if (!big || !small || big.size * 0.5 < 2.6) { small = null; big = tryBig(t.big, 1) ?? tryBig(t.short, 1) ?? fitText(c, t.short, bw, bh, { weight: 900, italic: true, maxSize: 8, minSize: 1.5, maxLines: 1 }); }
    if (!big) return;
    const bigH = big.lines.length * big.size * 0.95, smallH = small ? small.lines.length * small.size * 1.05 + big.size * 0.25 : 0;
    const top = iy + ih / 2 - (bigH + smallH) / 2;
    c.fillStyle = '#ffffff'; c.font = font(big.size, 900, true);
    drawLines(c, big.lines, 0, top + bigH / 2, big.size, 0.95);
    if (small) { c.fillStyle = C.hazHi; c.font = font(small.size, 500); drawLines(c, small.lines, 0, top + bigH + big.size * 0.25 + (smallH - big.size * 0.25) / 2, small.size, 1.05); }
  });
}

// ------------------------------------------------------------------ banner
const BANNERS = ['DOWNLOAD MORE RAM', 'UPGRADE TO PLUS', 'PC 87% SLOW', 'HOT VIRUS NEAR YOU'];
/** A one-line ad strip in the popup material: bold text in one or two lines, an x. */
export function banner(w: number, h: number, variant: number): Piece {
  const text = BANNERS[((variant % 4) + 4) % 4];
  return piece(w, h, (c) => {
    hazSheet(c, w, h, Math.min(2, h * 0.2));
    const fr = Math.max(1, Math.min(2, h * 0.14));
    c.fillStyle = C.hazDeep; c.beginPath(); c.roundRect(-w / 2 + fr, -h / 2 + fr, w - fr * 2, h - fr * 2, 0.8); c.fill();
    const xs = (h - fr * 2) * 0.15, right = w / 2 - fr * 2 - xs;
    cross(c, right, 0, xs, Math.max(0.45, h * 0.06), C.hazHot);
    const x0 = -w / 2 + fr * 2 + 1, x1 = right - xs - 2;
    const f = fitText(c, text, x1 - x0, h - fr * 3, { weight: 900, italic: true, maxSize: h * 0.42, minSize: 1.5, maxLines: 2 });
    if (f) { c.fillStyle = '#fff'; c.font = font(f.size, 900, true); drawLines(c, f.lines, (x0 + x1) / 2, 0, f.size); }
  });
}

// ------------------------------------------------------------------ word
/** A bold word on a red paper strip, exactly w wide; the letters are scaled to fit. */
export function word(text: string, w: number, h: number): Piece {
  return piece(w, h, (c) => {
    hazSheet(c, w, h, Math.min(1.2, h * 0.12));
    c.fillStyle = C.hazHot; c.font = font(h * 0.78, 900, true); c.textAlign = 'center'; c.textBaseline = 'middle';
    const pad = Math.max(1.2, h * 0.2), mw = c.measureText(text).width, k = Math.min(1, (w - pad * 2) / Math.max(1, mw));
    c.save(); c.scale(k, 1); c.fillText(text, 0, h * 0.04); c.restore();
  });
}

// ------------------------------------------------------------------ piston
/** Head of a paper press, about 22 tall, the flat face at the bottom punching down. Width w. */
export function piston(w: number): Piece {
  const h = 22;
  return piece(w, h, (c) => {
    const rw = Math.min(w * 0.3, 10), top = -h / 2;
    // rod
    hazPoly(c, [[-rw / 2, top], [rw / 2, top], [rw / 2, top + 9], [-rw / 2, top + 9]], C.hazDim);
    c.fillStyle = C.hazDeep; c.fillRect(-rw / 2 + EDGE, top + 2.5, rw - EDGE * 2, 1); c.fillRect(-rw / 2 + EDGE, top + 5.5, rw - EDGE * 2, 1);
    // collar
    hazPoly(c, [[-rw * 0.9, top + 8], [rw * 0.9, top + 8], [rw * 1.05, top + 11], [-rw * 1.05, top + 11]], C.hazDim);
    // head: a wide plate, its lower face lighter (the striking face)
    const y0 = top + 11, y1 = h / 2 - EDGE;
    hazPoly(c, [[-w / 2 + 2.5 + EDGE, y0], [w / 2 - 2.5 - EDGE, y0], [w / 2 - EDGE, y0 + 3], [w / 2 - EDGE, y1], [-w / 2 + EDGE, y1], [-w / 2 + EDGE, y0 + 3]]);
    c.fillStyle = C.hazDim; c.fillRect(-w / 2 + EDGE, y1 - 2.4, w - EDGE * 2, 2.4);
    // bolts
    c.fillStyle = C.hazHot;
    for (const x of [-w / 2 + 4, w / 2 - 4]) { c.beginPath(); c.arc(x, y0 + 3.6, 0.8, 0, TAU); c.fill(); }
  });
}

// ------------------------------------------------------------------ plane
/** Folded red paper plane pointing to +x (the homing missile), about 18 long. */
export function plane(): Piece {
  return piece(19, 13, (c) => {
    const nose: Pt = [9, 0];
    // far wing (darker fold), body keel, near wing
    hazPoly(c, [nose, [-8.5, -5.6], [-5.5, 0.2]], C.hazDim);
    hazPoly(c, [nose, [-6.5, 1.1], [-8, 3.2]], C.hazDeep);
    hazPoly(c, [nose, [-5.5, 0.2], [-9, 5.6]], C.haz);
    c.strokeStyle = C.hazHot; c.lineWidth = 0.4; c.beginPath(); c.moveTo(nose[0] - 1, 0.05); c.lineTo(-5.5, 0.2); c.stroke();
  });
}

// ------------------------------------------------------------------ shuriken
/** Four-point cut star of radius r, every other half-point a darker fold. */
export function shuriken(r: number): Piece {
  return piece(r * 2 + 2, r * 2 + 2, (c) => {
    const pts: Pt[] = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - Math.PI / 2, d = i % 2 ? r * 0.36 : r; pts.push([Math.cos(a) * d, Math.sin(a) * d]); }
    hazPoly(c, pts);
    c.fillStyle = C.hazDim;
    for (let i = 0; i < 4; i++) { const p0 = pts[i * 2], p1 = pts[i * 2 + 1]; poly(c, [[0, 0], p0, p1]); c.fill(); }
    c.fillStyle = C.hazDeep; c.beginPath(); c.arc(0, 0, r * 0.16, 0, TAU); c.fill();
    c.strokeStyle = C.hazHot; c.lineWidth = EDGE; c.stroke();
  });
}

// ------------------------------------------------------------------ cursor
/** The classic arrow cursor as a red cut-out, tip pointing to -x -y, about 13 tall. Tip at (-4.5, -6.5). */
export function cursor(): Piece {
  return piece(10, 14, (c) => {
    const k = 0.62, ox = -4.5, oy = -6.5;
    const raw: Pt[] = [[0, 0], [0, 17], [4, 13], [6.6, 19.2], [9.3, 18], [6.8, 12], [12, 12]];
    const pts = raw.map(([x, y]): Pt => [ox + x * k, oy + y * k]);
    hazPoly(c, pts, C.haz, 0.7);
    c.fillStyle = C.hazDim; poly(c, [pts[0], pts[6], pts[5], pts[2]]); c.fill();
  });
}

// ------------------------------------------------------------------ logos
/** Small toolbar badges: red paper, a simple pale sign. 0 = round "!", 1 = square "$", 2 = round search, 3 = square star. */
export function logo(variant: number, r: number): Piece {
  const v = ((variant % 4) + 4) % 4;
  return piece(r * 2 + 1.5, r * 2 + 1.5, (c) => {
    c.fillStyle = C.hazHot;
    if (v % 2 === 0) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.fillStyle = C.haz; c.beginPath(); c.arc(0, 0, r - EDGE, 0, TAU); c.fill(); }
    else hazSheet(c, r * 1.8, r * 1.8, r * 0.35);
    // darker lower sheet
    c.save(); c.beginPath(); if (v % 2 === 0) c.arc(0, 0, r - EDGE, 0, TAU); else c.roundRect(-r * 0.9 + EDGE, -r * 0.9 + EDGE, r * 1.8 - EDGE * 2, r * 1.8 - EDGE * 2, r * 0.3); c.clip();
    c.fillStyle = C.hazDim; poly(c, [[-r * 2, r * 0.9], [r * 2, -r * 0.2], [r * 2, r * 2], [-r * 2, r * 2]]); c.fill(); c.restore();
    c.fillStyle = C.hazHot; c.strokeStyle = C.hazHot; c.lineCap = 'round'; c.lineJoin = 'round';
    if (v === 0) { c.fillRect(-r * 0.13, -r * 0.55, r * 0.26, r * 0.7); c.beginPath(); c.arc(0, r * 0.45, r * 0.15, 0, TAU); c.fill(); }
    else if (v === 1) { c.font = font(r * 1.35, 900, true); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 0, r * 0.06); }
    else if (v === 2) { c.lineWidth = r * 0.2; c.beginPath(); c.arc(-r * 0.12, -r * 0.12, r * 0.36, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(r * 0.16, r * 0.16); c.lineTo(r * 0.5, r * 0.5); c.stroke(); }
    else { const p: Pt[] = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, d = i % 2 ? r * 0.26 : r * 0.6; p.push([Math.cos(a) * d, Math.sin(a) * d + r * 0.04]); } poly(c, p); c.fill(); }
  });
}

// ------------------------------------------------------------------ blocks
/** A disk cluster: a red sheet with a grid of small muted cells. */
export function blocks(w: number, h: number, variant: number): Piece {
  return piece(w, h, (c) => {
    hazSheet(c, w, h, Math.min(1.5, Math.min(w, h) * 0.12), C.hazDim);
    const r = rng(variant * 977 + 13), pad = Math.max(1, Math.min(w, h) * 0.1), cell = Math.max(2.2, Math.min(w, h) / 4);
    const nx = Math.max(1, Math.floor((w - pad * 2) / cell)), ny = Math.max(1, Math.floor((h - pad * 2) / cell));
    const cw = (w - pad * 2) / nx, ch = (h - pad * 2) / ny, gap = Math.min(cw, ch) * 0.16;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const v = r();
      c.fillStyle = v < 0.5 ? C.haz : v < 0.8 ? C.hazDeep : C.hazHi;
      c.fillRect(-w / 2 + pad + i * cw + gap / 2, -h / 2 + pad + j * ch + gap / 2, cw - gap, ch - gap);
    }
  });
}
