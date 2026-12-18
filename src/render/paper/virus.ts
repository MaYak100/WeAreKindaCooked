import { PLAYER_COLORS, css } from '../../config/palette';
import { SKIN_DEFAULT, type SkinId } from '../../config/skins';
import { VIRUS_SIZE, type Piece, type VirusPieces } from './api';
import { INK, TAU, cutCorner, flap, piece, poly, rng, type Pt } from './util';

/**
 * Viruses: flat paper discs with a ring of blunt receptors, one second tone, an even white sticker border
 * and two bold eyes. All sizes in game units; the whole sticker fits VIRUS_SIZE (19).
 */

const B = 1.45; // white border
const HAIR = 0.3; // ink hairline outside the border (only shows on light paper)
const OUT = VIRUS_SIZE / 2 - B - HAIR; // outer radius of the coloured shape (7.75)
/** Low HP: how deep the back-right corner is cut and folded over, part of the sticker size. The bosses use 0.24 of a square;
 * a round virus has no corner, and deeper than this the fold covers half of it. The eyes sit at the front (up), far from it. */
const WORN_DEPTH = 0.17;

type Shape = Path2D[];
interface Design {
  /** Silhouette parts (filled one by one, so overlaps never cancel). */
  shape(): Shape;
  /** Paints the face inside the silhouette (already clipped): main colour first, then the second tone. */
  face(c: CanvasRenderingContext2D, main: string, dark: string, light: string): void;
  eyes: 'ink' | 'white';
}

// ------------------------------------------------------------------ path builders
const circle = (p: Path2D, x: number, y: number, r: number) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };
const rot = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** Polygon given in a frame where +x points outwards along angle a. */
function radial(a: number, pts: Pt[]) {
  const p = new Path2D();
  pts.map((q) => rot(q, a)).forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
const disc = (r: number, x = 0, y = 0) => { const p = new Path2D(); circle(p, x, y, r); return p; };
const fillAll = (c: CanvasRenderingContext2D, s: Shape) => s.forEach((p) => c.fill(p));

// ------------------------------------------------------------------ the designs, one per skin (config/skins.ts)
const DESIGNS: Record<SkinId, Design> = {
  // club: 8 receptors with round heads in the darker tone
  club: {
    eyes: 'ink',
    shape() {
      const s: Shape = [disc(5.4)], n = 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + TAU / 16;
        s.push(radial(a, [[4.4, -0.7], [6.5, -0.7], [6.5, 0.7], [4.4, 0.7]]));
        const [x, y] = rot([OUT - 1.45, 0], a); s.push(disc(1.45, x, y));
      }
      return s;
    },
    face(c, main, dark) {
      c.fillStyle = main; c.fillRect(-10, -10, 20, 20);
      c.fillStyle = dark;
      for (let i = 0; i < 8; i++) { const [x, y] = rot([OUT - 1.45, 0], (i / 8) * TAU + TAU / 16); c.beginPath(); c.arc(x, y, 1.45, 0, TAU); c.fill(); }
    },
  },
  // cog: 10 short blunt nubs, three darker spots that show the roll
  cog: {
    eyes: 'ink',
    shape() {
      const s: Shape = [disc(6.1)], n = 10;
      for (let i = 0; i < n; i++) s.push(radial((i / n) * TAU, [[5.4, -1.45], [OUT, -1.0], [OUT, 1.0], [5.4, 1.45]]));
      return s;
    },
    face(c, main, dark) {
      c.fillStyle = main; c.fillRect(-10, -10, 20, 20);
      c.fillStyle = dark;
      for (const [x, y, r] of [[3.3, -2.6, 1.25], [-3.7, 2.0, 1.0], [1.2, 4.1, 0.75]] as const) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    },
  },
  // scallop: a ring of fused bumps, the lower part a darker sheet with a straight cut
  scallop: {
    eyes: 'ink',
    shape() {
      const s: Shape = [disc(6.3)], n = 11;
      for (let i = 0; i < n; i++) { const [x, y] = rot([OUT - 1.65, 0], (i / n) * TAU); s.push(disc(1.65, x, y)); }
      return s;
    },
    face(c, main, dark) {
      c.fillStyle = main; c.fillRect(-10, -10, 20, 20);
      c.fillStyle = dark; poly(c, [[-10, 2.2], [10, 3.6], [10, 10], [-10, 10]]); c.fill();
    },
  },
  // mace: six T-shaped receptors in the darker tone around a bright disc
  mace: {
    eyes: 'ink',
    shape() {
      const s: Shape = [disc(5.5)], n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + TAU / 12;
        s.push(radial(a, [[4.6, -0.75], [6.5, -0.75], [6.5, 0.75], [4.6, 0.75]]));
        s.push(radial(a, [[6.2, -1.95], [OUT, -1.95], [OUT, 1.95], [6.2, 1.95]]));
      }
      return s;
    },
    face(c, main, dark) {
      c.fillStyle = dark; c.fillRect(-10, -10, 20, 20);
      c.fillStyle = main; c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fill();
    },
  },
  // sun: seven wide blunt spikes, a ring of darker sockets near the rim
  sun: {
    eyes: 'white',
    shape() {
      const s: Shape = [disc(5.9)], n = 7;
      for (let i = 0; i < n; i++) s.push(radial((i / n) * TAU, [[4.9, -2.1], [OUT - 0.2, -0.75], [OUT, 0], [OUT - 0.2, 0.75], [4.9, 2.1]]));
      return s;
    },
    face(c, main, dark) {
      c.fillStyle = main; c.fillRect(-10, -10, 20, 20);
      c.fillStyle = dark;
      for (let i = 0; i < 7; i++) { const [x, y] = rot([5.6, 0], (i / 7) * TAU); c.beginPath(); c.arc(x, y, 0.95, 0, TAU); c.fill(); }
    },
  },
};

// ------------------------------------------------------------------ pieces
function bodyDraw(d: Design, col: (typeof PLAYER_COLORS)[number]) {
  const shape = d.shape(), main = css(col.main), dark = css(col.dark), light = css(col.light);
  return (c: CanvasRenderingContext2D) => {
    c.save();
    c.lineJoin = 'round';
    c.strokeStyle = INK; c.lineWidth = 2 * (B + HAIR); shape.forEach((p) => c.stroke(p));
    c.strokeStyle = '#fff'; c.lineWidth = 2 * B; shape.forEach((p) => c.stroke(p));
    c.fillStyle = '#fff'; fillAll(c, shape);
    // face clipped to the union of the parts
    const u = new Path2D(); shape.forEach((p) => u.addPath(p));
    c.save(); c.clip(u, 'nonzero'); d.face(c, main, dark, light); c.restore();
    c.restore();
  };
}

const EX = 1.85; // eye spacing (half)
function eyesDraw(kind: Design['eyes']) {
  return (c: CanvasRenderingContext2D) => {
    for (const s of [-1, 1]) {
      if (kind === 'white') {
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(s * EX, 0, 1.35, 1.65, 0, 0, TAU); c.fill();
        c.fillStyle = INK; c.beginPath(); c.ellipse(s * EX, 0.25, 0.85, 1.1, 0, 0, TAU); c.fill();
      } else {
        c.fillStyle = INK; c.beginPath(); c.ellipse(s * EX, 0, 1.05, 1.52, 0, 0, TAU); c.fill();
      }
    }
  };
}
function blinkDraw(c: CanvasRenderingContext2D) {
  c.strokeStyle = INK; c.lineWidth = 0.62; c.lineCap = 'round';
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * EX - 1.0, 0.2); c.quadraticCurveTo(s * EX, 0.75, s * EX + 1.0, 0.2); c.stroke(); }
}
function hurtDraw(c: CanvasRenderingContext2D) {
  c.strokeStyle = INK; c.lineWidth = 0.66; c.lineCap = 'round'; c.lineJoin = 'round';
  for (const s of [-1, 1]) {
    // > <  (pointing at each other)
    c.beginPath(); c.moveTo(s * EX + s * 0.85, -1.1); c.lineTo(s * EX - s * 0.75, 0); c.lineTo(s * EX + s * 0.85, 1.1); c.stroke();
  }
}

// ------------------------------------------------------------------ scraps
/** 13 angular pieces: a centre cut in two and 11 wedges with a kink. Together they cover the whole sticker. */
function scrapPolys(seed: number): Pt[][] {
  const r = rng(seed), n = 11, polys: Pt[][] = [];
  const th = Array.from({ length: n }, (_, j) => (j / n) * TAU + (r() - 0.5) * 0.28);
  const S = th.map((a) => rot([2.5 + r() * 1.6, 0], a));
  const M = th.map((a) => rot([5.6 + r() * 1.0, 0], a + (r() - 0.5) * 0.42));
  const E = th.map((a) => rot([15, 0], a + (r() - 0.5) * 0.3));
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; polys.push([S[j], M[j], E[j], E[k], M[k], S[k]]); }
  const cut = 5;
  polys.push(S.slice(0, cut + 1));
  polys.push([...S.slice(cut), S[0]]);
  return polys;
}
function scraps(full: (c: CanvasRenderingContext2D) => void, seed = 11) {
  const R = VIRUS_SIZE / 2;
  return scrapPolys(seed).map((pts) => {
    const cl = pts.map(([x, y]): Pt => { const d = Math.hypot(x, y), k = d > R ? R / d : 1; return [x * k, y * k]; });
    const cx = cl.reduce((s, p) => s + p[0], 0) / cl.length, cy = cl.reduce((s, p) => s + p[1], 0) / cl.length;
    const ext = Math.max(...cl.map(([x, y]) => Math.hypot(x - cx, y - cy))) + 0.6;
    const p: Piece = piece(ext * 2, ext * 2, (c) => {
      c.save(); c.translate(-cx, -cy); poly(c, pts); c.clip(); full(c); c.restore();
    });
    return { piece: p, x: cx, y: cy };
  });
}

/** One skin in one player colour. */
export function virusPieces(colorIndex: number, skin: SkinId = SKIN_DEFAULT): VirusPieces {
  const d = DESIGNS[skin];
  const col = PLAYER_COLORS[((colorIndex % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length];
  const body = bodyDraw(d, col), eyes = eyesDraw(d.eyes);
  const S = VIRUS_SIZE, whole = piece(S, S, body);
  return {
    body: whole,
    worn: cutCorner(whole, S * WORN_DEPTH),
    fold: flap(whole, S * WORN_DEPTH),
    eyes: piece(8.2, 4.6, eyes),
    blink: piece(8.2, 4.6, blinkDraw),
    hurt: piece(8.2, 4.6, hurtDraw),
    scraps: scraps((c) => { body(c); c.save(); c.translate(0, -0.6); eyes(c); c.restore(); }),
  };
}
