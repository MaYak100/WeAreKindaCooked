import type { SkinId } from '../../config/skins';
import { disc, radial, rot, type Design, type Shape } from './design';
import { INK, TAU, type Pt } from './util';

/**
 * The skins that are found in the wardrobe; the first five are in virus.ts. Schematic shapes, each a thing one can name, with one drawing
 * inside: an empty square looked like a missing picture. Everybody has the same collider (CAR.hitRadius, CAR.radius), so a shape fills
 * the same round place and nothing reaches further than about 10 units.
 */
type Ctx = CanvasRenderingContext2D;
const P = (d: string) => new Path2D(d);
const pts = (q: Pt[]) => { const p = new Path2D(); q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
const oval = (x: number, y: number, rx: number, ry: number, a = 0) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, a, 0, TAU); return p; };
/** A part and its mirror twin, wound the same way: opposite windings would cut a hole where parts overlap. */
const both = (q: Pt[]): Shape => { const turn = q.reduce((n, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]; return n + x * v - u * y; }, 0), cw = turn > 0 ? q : [...q].reverse(); return [pts(cw), pts(cw.map(([x, y]): Pt => [-x, y]).reverse())]; };
const all = (c: Ctx, col: string) => { c.fillStyle = col; c.fillRect(-10, -10, 20, 20); };
const fill = (c: Ctx, col: string, ...ps: Path2D[]) => { c.fillStyle = col; ps.forEach((p) => c.fill(p)); };
const line = (c: Ctx, col: string, w: number, d: string) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(P(d)); };
/** A closed soft curve around the centre with these radii. */
function blob(rs: number[]) {
  const q = rs.map((r, i) => rot([r, 0], (i / rs.length) * TAU)), mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], p = new Path2D();
  p.moveTo(...mid(q[q.length - 1], q[0]));
  q.forEach((v, i) => p.quadraticCurveTo(...v, ...mid(v, q[(i + 1) % q.length])));
  p.closePath();
  return p;
}
const box = (r: number, round: number) => { const p = new Path2D(); p.roundRect(-r, -r, 2 * r, 2 * r, round); return p; };
const turned = (a: number, r: number) => pts([[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => rot([x, y], a)));
const ngon = (n: number, r: number) => pts(Array.from({ length: n }, (_, i) => rot([r, 0], -Math.PI / 2 + (i / n) * TAU)));
const ring6 = () => Array.from({ length: 6 }, (_, i) => rot([6.25, 0], -Math.PI / 2 + (i / 6) * TAU));
/** Star `n` points: `R` tips, `r` valleys, first tip at the nose. */
const tips = (n: number, R: number, r: number, from = 0) => Array.from({ length: n * 2 }, (_, i) => rot([i % 2 ? r : R, 0], from - Math.PI / 2 + (i / n) * Math.PI));
/** Each ray of a star folded down its middle: one half in the shade. The rays are never of the main tone, so the round middle stands out. */
const shade = (c: Ctx, n: number, R: number, r: number) => { const q = tips(n, R, r); for (let i = 0; i < n; i++) fill(c, 'rgba(18, 14, 44, 0.3)', pts([[0, 0], q[i * 2], q[i * 2 + 1]])); };
const arrow = (a: number, r0: number, r1: number, w: number) => radial(a, [[r0, -w], [r1, 0], [r0, w]]);
const Q = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);

export const FOUND_DESIGNS: Record<Exclude<SkinId, 'mace' | 'club' | 'cog' | 'scallop' | 'sun'>, Design> = {
  // crystal: a cut stone
  crystal: {
    shape: () => [pts([[0, -7.7], [4.9, -4.8], [6.4, 0.9], [3.1, 7.3], [-3.3, 7.5], [-6.4, 0.6], [-4.8, -4.9]])],
    face(c, m, d, l) { all(c, m); fill(c, d, pts([[0.4, 0.6], [6.4, 0.9], [3.1, 7.3], [-0.6, 3.6]]), pts([[-0.6, 3.6], [3.1, 7.3], [-3.3, 7.5]])); fill(c, l, pts([[-6.4, 0.6], [0.4, 0.6], [-0.6, 3.6]])); } },
  // amoeba: a soft uneven blob
  amoeba: {
    shape: () => [blob([8.6, 5.4, 8.8, 5.8, 8.3, 5.2, 8.4, 6.6, 8.2, 6])],
    face(c, m, d) { all(c, m); fill(c, d, disc(2.1, 1.3, 2.5), disc(0.8, -3.6, 1.6), disc(0.6, -2.4, 4.2)); fill(c, m, disc(0.7, 1.9, 2)); } },
  // ghost: a wavy hem behind
  ghost: {
    shape: () => [P('M-6 5.1V-1.7A6 6 0 0 1 6 -1.7V5.1Q5 7.5 4 5.7Q3 4 2 6Q1 8.2 0 6Q-1 4 -2 6Q-3 8.2 -4 5.7Q-5 4 -6 5.1Z')],
    face(c, m, d) { all(c, m); fill(c, d, pts([[-10, 2.4], [10, 3.8], [10, 10], [-10, 10]])); } },
  // manta: wide wings and a tail
  manta: {
    shape: () => [P('M0 -6.3C3.2 -6.3 4 -3.6 7.7 -.4C5.4 .6 3.4 2.4 1.3 4.6L.5 7.7H-.5L-1.3 4.6C-3.4 2.4 -5.4 .6 -7.7 -.4C-4 -3.6 -3.2 -6.3 0 -6.3Z'), ...both([[0.9, -5.6], [1.8, -7.7], [3, -7.5], [3.2, -4.6]])],
    face(c, m, d) { all(c, m); fill(c, d, pts([[4.3, -5], [9, -2], [9, 2], [3, 3]]), pts([[-4.3, -5], [-9, -2], [-9, 2], [-3, 3]]), P('M-2 3.6L0 2.2L2 3.6V9H-2Z')); fill(c, d, disc(0.6, -1.2, 0.8), disc(0.6, 1.2, 0.8)); } },
  // saw: slanted teeth
  saw: {
    shape: () => [disc(5.9), pts(Array.from({ length: 9 }, (_, i) => ([[5.6, 0], [7.75, 0.62], [7.75, 0.8], [5.7, 0.98]] as const).map(([r, k]): Pt => rot([r, 0], ((i + k) / 9) * TAU))).flat())],
    face(c, m, d) { all(c, d); fill(c, m, disc(5.2)); fill(c, d, disc(1.5, 0, 1.6)); fill(c, m, disc(0.6, 0, 1.6)); } },
  // floppy: a disk with its shutter and label
  floppy: {
    shape: () => [P('M-5.8 -5.1Q-5.8 -5.9 -5 -5.9H3.8L5.8 -3.9V5.1Q5.8 5.9 5 5.9H-5Q-5.8 5.9 -5.8 5.1Z')],
    face(c, m, d, l) { all(c, m); fill(c, d, P('M-3 -7H2.6V-5H-3Z'), P('M-4 .9H4V7H-4Z')); fill(c, l, P('M-3 2H3V2.8H-3Z'), P('M-3 3.8H1.4V4.6H-3Z')); } },
  // clover: four leaves
  clover: {
    shape: () => [disc(3.8), ...[0, 1, 2, 3].flatMap((i) => [-1, 1].map((s) => { const [x, y] = rot([4.5, s * 1.75], Math.PI / 4 + (i * Math.PI) / 2); return disc(2.75, x, y); }))],
    face(c, m, d) { all(c, d); fill(c, m, disc(3.6), ...[0, 1, 2, 3].flatMap((i) => [-1, 1].map((q) => { const [x, y] = rot([4.2, q * 1.6], Math.PI / 4 + (i * Math.PI) / 2); return disc(1.95, x, y); }))); fill(c, d, disc(0.9, 0, 0.8)); } },
  // donut: icing with sprinkles
  donut: {
    shape: () => [disc(7.6)],
    face(c, m, d, l) { all(c, d); c.save(); c.scale(0.92, 0.92); fill(c, m, blob([7.6, 6.7, 7.8, 6.6, 7.7, 6.9, 7.6, 6.5, 7.8, 6.8, 7.7])); c.restore(); fill(c, '#fff', disc(2.4, 0, 1.6)); fill(c, INK, disc(1.8, 0, 1.6)); ([[-4.6, 0.6, 0.6], [4.4, 1.6, -0.7], [-3.4, 4, -0.4], [3, 4.8, 0.9], [-0.4, 5.6, 0.1], [4.9, -1.8, 1.2], [-5, -2, -1]] as const).forEach(([x, y, a]) => { c.save(); c.translate(x, y); c.rotate(a); line(c, l, 0.75, 'M-.6 0H.6'); c.restore(); }); } },
  // nova: a star with folded rays
  nova: {
    shape: () => [pts(tips(5, 8.3, 5))],
    face(c, m, d) { all(c, d); shade(c, 5, 10, 5); fill(c, m, disc(4.3)); } },
  // compass: a compass rose
  compass: { eye: 0.8,
    shape: () => [pts(tips(4, 8.2, 3.6)), pts(tips(4, 6.7, 3.6, Math.PI / 4))],
    face(c, m, d, l) { all(c, d); fill(c, l, pts(tips(4, 6.7, 3.6, Math.PI / 4))); fill(c, d, pts(tips(4, 8.2, 3.6))); shade(c, 4, 8.2, 3.6); fill(c, m, disc(4.5)); fill(c, d, disc(1.2, 0, 1.4)); fill(c, l, disc(0.5, 0, 1.4)); } },
  // burst: a square in a square
  burst: {
    shape: () => [box(5.35, 0.5), turned(Math.PI / 4, 5.35)],
    face(c, m, d, l) { all(c, d); fill(c, m, box(5.35, 0.3)); fill(c, d, turned(Math.PI / 4, 3.75)); fill(c, m, box(3.75, 0), pts([[-4, -5.35], [4, -5.35], [4, -3], [-4, -3]])); fill(c, l, pts([[0, -0.2], [1.7, 1.5], [0, 3.2], [-1.7, 1.5]])); } },
  // pinwheel: four petals round a pin
  pinwheel: {
    // The same from every side and in the mirror: slanted vanes looked as if it was heading elsewhere. Four petals, the eyes sit on the front two.
    shape: () => [P('M-4.6 -5.85Q0 -4.5 4.6 -5.85Q6.4 -6.4 5.85 -4.6Q4.5 0 5.85 4.6Q6.4 6.4 4.6 5.85Q0 4.5 -4.6 5.85Q-6.4 6.4 -5.85 4.6Q-4.5 0 -5.85 -4.6Q-6.4 -6.4 -4.6 -5.85Z')],
    face(c, m, d, l) { all(c, d); for (const a of Q) { const [x, y] = rot([3.8, 0], a + Math.PI / 4); fill(c, m, oval(x, y, 3.9, 2.15, a + Math.PI / 4)); } fill(c, d, disc(1.3)); fill(c, l, disc(0.6)); } },
  // key: the Enter key
  key: {
    shape: () => [box(6.2, 1.5)],
    // Drawn to be read nose down, as the wardrobe shows it.
    face(c, m, d, l) { all(c, d); fill(c, l, pts([[-7, 7], [7, 7], [4, 4], [-4, 4]])); { const p = new Path2D(); p.roundRect(-4.6, -4.8, 9.2, 9.6, 1.2); fill(c, m, p); } line(c, d, 1, 'M-2.5 3.2V1.2H1.6'); fill(c, d, pts([[3, 1.2], [1.1, 2.6], [1.1, -0.2]])); } },
  // chip: a microchip
  chip: {
    shape: () => [box(5.1, 1), ...Q.flatMap((a) => [-3.1, 0, 3.1].map((y) => radial(a, [[4, y - 0.85], [7.3, y - 0.85], [7.3, y + 0.85], [4, y + 0.85]])))],
    face(c, m, d, l) { all(c, d); fill(c, m, box(5.1, 1)); { const p = new Path2D(); p.roundRect(-2.1, -0.3, 4.2, 4.2, 0.5); fill(c, d, p); } fill(c, l, disc(0.55, -1.1, 0.7)); } },
  // dpad: the cross of a gamepad
  dpad: {
    shape: () => [P('M-3.9 -6.2Q-3.9 -7.5 -2.6 -7.5H2.6Q3.9 -7.5 3.9 -6.2V-3.9H6.2Q7.5 -3.9 7.5 -2.6V2.6Q7.5 3.9 6.2 3.9H3.9V6.2Q3.9 7.5 2.6 7.5H-2.6Q-3.9 7.5 -3.9 6.2V3.9H-6.2Q-7.5 3.9 -7.5 2.6V-2.6Q-7.5 -3.9 -6.2 -3.9H-3.9Z')],
    face(c, m, d, l) { all(c, m); fill(c, d, ...Q.slice(0, 3).map((a) => arrow(a, 5, 6.8, 1.5))); fill(c, d, disc(2.3, 0, 1.2)); fill(c, l, disc(1.2, 0, 1.2)); } },
  // capsid: the shell of a virus
  capsid: {
    shape: () => [ngon(6, 7.1), ...ring6().map(([x, y]) => disc(1.5, x, y))],
    face(c, m, d, l) { all(c, m); const o = ring6(), t = [0, 1, 2].map((i): Pt => rot([4, 0], Math.PI / 2 + (i / 3) * TAU));
      // An icosahedron from above: a triangle in the middle, darker faces at the rim.
      t.forEach((p, i) => { const k = [3, 5, 1][i]; fill(c, d, pts([p, o[k], o[(k + 1) % 6]])); }); fill(c, l, pts(t)); fill(c, d, ...o.map(([x, y]) => disc(1.5, x, y))); } },
};
