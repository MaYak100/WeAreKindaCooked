import { INTRO } from '../config/intro';
import { TAU, poly, rng, type Pt } from '../render/paper/util';
import { bin, can, cat, catPoster, clock, duck, garland, guitar, note, paperBall, speaker, steam, tower, trackPoster } from './decor';
import { DH, DW, Desktop, FOLDER_AT } from './desktop';
import { fist, person, walker } from './person';
import { backOut, easeIn, easeInOut, lerp, mix, ring, seg, sheet, smooth, type Ctx } from './util';

/**
 * The room: flat paper sheets placed in a real 3D space (metres; x right, y up, z away from us) and projected, so the camera can
 * fly to the monitor while still looking at it slightly from the right. Output is in design pixels, 1920 x 1080.
 */
type V3 = [number, number, number];
interface Cam { x: number; y: number; z: number; px: number; py: number }
const F = 1484, YAW = (15 * Math.PI) / 180, SIN = Math.sin(YAW), COS = Math.cos(YAW), NEAR = 0.05;

// the monitor
const MW = 1, MH = MW * (DH / DW), BZ = 0.02, MY = 1.14, MZ = 3;
const FOLDER: V3 = [(FOLDER_AT.x / DW - 0.5) * MW, MY + (0.5 - FOLDER_AT.y / DH) * MH, MZ];

/** A camera `dist` metres from `t`, always under the same angle. */
const camAt = (t: V3, dist: number, y: number, px: number, py: number): Cam => ({ x: t[0] + dist * SIN, y, z: t[2] - dist * COS, px, py });
const view = (k: Cam, [x, y, z]: V3): V3 => { const dx = x - k.x, dz = z - k.z; return [dx * COS + dz * SIN, y - k.y, -dx * SIN + dz * COS]; };
const flat = (k: Cam, [x, y, z]: V3): Pt => [k.px + (F * x) / z, k.py - (F * y) / z];

/** Projects a polygon, cutting off whatever is behind the camera. */
function project(k: Cam, pts: V3[]): Pt[] {
  const v = pts.map((p) => view(k, p)), out: Pt[] = [];
  v.forEach((a, i) => {
    const b = v[(i + 1) % v.length];
    if (a[2] >= NEAR) out.push(flat(k, a));
    if (a[2] >= NEAR !== b[2] >= NEAR) { const q = (NEAR - a[2]) / (b[2] - a[2]); out.push(flat(k, [lerp(a[0], b[0], q), lerp(a[1], b[1], q), NEAR])); }
  });
  return out;
}
function face(c: Ctx, k: Cam, pts: V3[], col: string) { const p = project(k, pts); if (p.length > 2) { poly(c, p); c.fillStyle = col; c.fill(); } }
/** Standing rectangle facing us at depth z. */
const wall = (x0: number, x1: number, y0: number, y1: number, z: number): V3[] => [[x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]];
/** Lying rectangle at height y. */
const slab = (x0: number, x1: number, z0: number, z1: number, y: number): V3[] => [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
function box(c: Ctx, k: Cam, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, front: string, side: string, top: string) {
  if (k.x > x1) face(c, k, [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]], side);
  if (k.x < x0) face(c, k, [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]], side);
  if (k.y > y1) face(c, k, slab(x0, x1, z0, z1, y1), top);
  face(c, k, wall(x0, x1, y0, y1, z0), front);
}
/** Draws something flat that always faces us; inside, the unit is a metre, the origin stands on the floor, y goes down. */
function stand(c: Ctx, k: Cam, at: V3, fn: () => void) {
  const v = view(k, at);
  if (v[2] < 0.2) return;
  const [x, y] = flat(k, v), s = F / v[2];
  c.save(); c.translate(x, y); c.scale(s, s); fn(); c.restore();
}

/** Something flat in the plane of a wall at `at`; inside, the unit is a millimetre, y goes down. */
function pinned(c: Ctx, k: Cam, at: V3, fn: () => void) {
  const v = view(k, at); if (v[2] < 0.2) return;
  const p = flat(k, v), x = flat(k, view(k, [at[0] + 0.1, at[1], at[2]])), y = flat(k, view(k, [at[0], at[1] - 0.1, at[2]]));
  c.save(); c.transform((x[0] - p[0]) / 100, (x[1] - p[1]) / 100, (y[0] - p[0]) / 100, (y[1] - p[1]) / 100, p[0], p[1]); fn(); c.restore();
}
/** Like `stand`, in millimetres. */
const stood = (c: Ctx, k: Cam, at: V3, fn: () => void) => stand(c, k, at, () => { c.scale(0.001, 0.001); fn(); });

const SX = 0.014, SY = 0.02; // paper shadow of things that stand, metres

function chair(c: Ctx, lit: number) {
  const A = mix('#2b2658', '#453c8a', lit), B = mix('#1f1b45', '#2f2966', lit);
  sheet(c, () => { c.beginPath(); c.roundRect(-0.035, -0.5, 0.07, 0.36, 0.01); }, '#14112e', SX, SY);
  sheet(c, () => poly(c, [[-0.3, -0.03], [-0.04, -0.17], [0.04, -0.17], [0.3, -0.03], [0.22, -0.03], [0, -0.1], [-0.22, -0.03]]), '#14112e', SX, SY);
  for (const s of [-1, 1]) sheet(c, () => { c.beginPath(); c.roundRect(s * 0.31 - 0.035, -0.74, 0.07, 0.24, 0.025); }, B, SX, SY);
  sheet(c, () => { c.beginPath(); c.roundRect(-0.27, -0.56, 0.54, 0.11, 0.04); }, B, SX, SY);
  sheet(c, () => { c.beginPath(); c.moveTo(-0.2, -0.58); c.lineTo(-0.25, -1.08); c.quadraticCurveTo(-0.24, -1.2, -0.12, -1.21); c.lineTo(0.12, -1.21); c.quadraticCurveTo(0.24, -1.2, 0.25, -1.08); c.lineTo(0.2, -0.58); c.closePath(); }, A, SX, SY);
  c.strokeStyle = mix('#4cb4ff', '#8577ff', lit); c.globalAlpha = 0.35 + lit * 0.5; c.lineWidth = 0.01;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 0.165, -0.6); c.lineTo(s * 0.205, -1.06); c.quadraticCurveTo(s * 0.2, -1.16, s * 0.11, -1.175); c.stroke(); }
  c.globalAlpha = 1;
  sheet(c, () => { c.beginPath(); c.roundRect(-0.13, -1.1, 0.26, 0.17, 0.04); }, B);
  sheet(c, () => { c.beginPath(); c.roundRect(-0.14, -0.84, 0.28, 0.2, 0.04); }, B);
}

const KEYS = { x0: -0.24, x1: 0.24, z0: 2.73, z1: 2.9, y: 0.776 };
function keyboard(c: Ctx, k: Cam, press: number) {
  const { x0, x1, z0, z1, y } = KEYS, lift = -press * 0.006;
  face(c, k, slab(x0 - 0.02, x1 + 0.045, z0 - 0.03, z1 + 0.005, 0.752), 'rgba(8,4,30,0.5)');
  box(c, k, x0 - 0.014, x1 + 0.014, 0.752, y + lift, z0 - 0.014, z1 + 0.014, '#14112e', '#14112e', '#2b2658');
  const rows = 5, r = rng(4);
  for (let i = 0; i < rows; i++) {
    const a = z1 - ((z1 - z0) * i) / rows, b = z1 - ((z1 - z0) * (i + 0.84)) / rows;
    let x = x0;
    while (x < x1 - 0.004) {
      const wide = i === rows - 1 && x > x0 + 0.1 && x < x0 + 0.14 ? 0.18 : i && (x === x0 || x > x1 - 0.06) ? 0.03 + i * 0.005 : 0.0285, e = Math.min(x1, x + wide);
      face(c, k, slab(x, e - 0.004, b, a, y + 0.005 + lift), r() < 0.07 ? '#b49bff' : '#eeebf8');
      face(c, k, wall(x, e - 0.004, y + lift, y + 0.005 + lift, b), '#a9a2cc');
      x = e;
    }
  }
}

const A0 = MZ - 0.02; // front of the monitor
function monitor(c: Ctx, k: Cam, lit: number, screen: HTMLCanvasElement | null) {
  const x0 = -MW / 2, x1 = MW / 2, y0 = MY - MH / 2, y1 = MY + MH / 2;
  box(c, k, x0 - BZ, x1 + BZ, y0 - BZ * 1.6, y1 + BZ, A0, MZ + 0.035, '#1b1836', mix('#2b2658', '#3f3780', lit), '#3a3568');
  if (!screen || lit <= 0) { face(c, k, wall(x0, x1, y0, y1, A0), '#07060f'); face(c, k, [[x0 + 0.1, y1, A0], [x0 + 0.34, y1, A0], [x0 + 0.06, y0, A0], [x0, y0, A0], [x0, y0 + 0.2, A0]], '#100e20'); }
  else {
    const a = view(k, [x0, y0, A0]), b = view(k, [x1, y0, A0]);
    if (a[2] < NEAR || b[2] < NEAR) return;
    // perspective in vertical strips: 1 / depth is linear across the picture
    const [ax, ab] = flat(k, a), [bx, bb] = flat(k, b), at = flat(k, [a[0], y1 - k.y, a[2]])[1], bt = flat(k, [b[0], y1 - k.y, b[2]])[1];
    const W = screen.width, H = screen.height, from = Math.max(ax, -1400), to = Math.min(bx, 3300);
    const u = (x: number) => { const s = (x - ax) / (bx - ax); return (s / b[2]) / lerp(1 / a[2], 1 / b[2], s); };
    const step = Math.max(2, (to - from) / 520);
    for (let x = from; x < to; x += step) {
      const e = Math.min(to, x + step), s = ((x + e) / 2 - ax) / (bx - ax), u0 = u(x), u1 = u(e), y = lerp(at, bt, s);
      // each strip reaches under the next one, otherwise a tilted picture shows seams
      const more = e + step < to ? 1.6 : 1, sw = Math.min((u1 - u0) * W * more, W - u0 * W);
      c.drawImage(screen, u0 * W, 0, Math.max(0.5, sw), H, x, y, (e - x) * more, lerp(ab, bb, s) - y);
    }
  }
  face(c, k, wall(0.43, 0.448, y0 - 0.02, y0 - 0.013, A0 - 0.001), lit > 0 ? '#3cf0b2' : '#ffd23c');
}

export class Room {
  readonly desktop = new Desktop();

  camera(t: number): Cam {
    const I = INTRO, walk = smooth(seg(t, 0, I.zoom[0])), z = easeInOut(seg(t, I.zoom[0], I.zoom[1])), d = easeIn(seg(t, I.dive[0], (I.dive[0] + I.dive[1]) / 2 + 0.02));
    const T: V3 = [lerp(0, FOLDER[0], d), MY, MZ], dist = lerp(lerp(3.2, 3.0, walk), lerp(1.12, 1.07, seg(t, I.zoom[1], I.dive[0])), z);
    const k = camAt(T, lerp(dist, 0.07, d), lerp(lerp(1.36, 1.18, z), FOLDER[1], d), 960, lerp(lerp(450, 398, z) - 66 * smooth(seg(t, I.raise - 0.25, I.raise + 0.35)), 540, d)); // looks down at the keyboard before the blow
    // the desk shakes after the blow
    k.py += ring(t, I.slam, 48, 8) * 16; k.px += ring(t, I.slam, 37, 8) * 9;
    return k;
  }

  draw(c: Ctx, t: number) {
    const I = INTRO, k = this.camera(t), lit = seg(t, I.on, I.on + 0.12);
    const on = lit > 0, C = (a: string, b: string) => mix(a, b, lit);
    // wall
    c.fillStyle = C('#120d38', '#1c1560'); c.fillRect(-2400, -2400, 6700, 6000);
    face(c, k, wall(-9, 9, 0, 0.98, 3.6), C('#0f0b30', '#171150'));
    // light of the screen on the wall: hard-edged sheets
    if (on) {
      face(c, k, [[-1.35, 2.2, 3.599], [1.25, 2.34, 3.599], [1.62, 0.98, 3.599], [1.3, 0.4, 3.599], [-1.5, 0.4, 3.599], [-1.7, 1.2, 3.599]], mix('#1c1560', '#2a1f86', lit));
      face(c, k, [[-0.92, 1.86, 3.598], [0.86, 1.95, 3.598], [1.1, 1.0, 3.598], [0.9, 0.5, 3.598], [-1.0, 0.5, 3.598], [-1.14, 1.15, 3.598]], mix('#1c1560', '#3a2bb0', lit));
    }
    // window with the night in it
    const wx0 = -2.55, wx1 = -1.45, wy0 = 1.2, wy1 = 2.35, wz = 3.59;
    face(c, k, wall(wx0 - 0.02, wx1 + 0.12, wy0 - 0.14, wy1 + 0.02, wz), 'rgba(8,4,30,0.5)');
    face(c, k, wall(wx0 - 0.06, wx1 + 0.06, wy0 - 0.06, wy1 + 0.06, wz), C('#4a4480', '#6a62a8'));
    face(c, k, wall(wx0, wx1, wy0, wy1, wz), '#0d1440');
    const r = rng(31);
    for (let i = 0; i < 26; i++) { const x = wx0 + r() * 1.1, y = 1.8 + r() * 0.55, q = 0.004 + r() * 0.005; face(c, k, wall(x - q, x + q, y - q, y + q, wz), Math.sin(t * 2 + i * 2.4) > -0.6 ? '#9d94e0' : '#4a4490'); }
    const moon = Array.from({ length: 28 }, (_, i): V3 => [-1.78 + Math.cos((i / 28) * TAU) * 0.12, 2.1 + Math.sin((i / 28) * TAU) * 0.12, wz]);
    face(c, k, moon, '#e2d8ff');
    for (const [a, b, h, q] of [[-2.55, -2.3, 1.75, 0], [-2.3, -2.08, 1.55, 1], [-2.08, -1.84, 1.86, 0], [-1.84, -1.64, 1.62, 1], [-1.64, -1.45, 1.78, 0]] as const) {
      face(c, k, wall(a, b, wy0, h, wz), q ? '#241a72' : '#1a1358');
      for (let i = 0; i < 3; i++) if ((i + Math.round(a * 7)) % 2) face(c, k, wall(a + 0.05, a + 0.09, h - 0.1 - i * 0.12, h - 0.05 - i * 0.12, wz), '#ffd23c');
    }
    face(c, k, wall(-2.025, -1.975, wy0, wy1, wz), C('#4a4480', '#6a62a8'));
    // curtains, and somebody on the sill
    for (const [a, b, d] of [[wx0 - 0.22, wx0 + 0.15, 1], [wx1 - 0.12, wx1 + 0.22, -1]] as const) {
      const hem = (f: number): V3 => [lerp(a, b, f) + d * 0.02 * Math.sin(t * 0.9), 0.98, 3.57];
      face(c, k, [[a + 0.03, 2.47, 3.57], [b + 0.03, 2.47, 3.57], [b + 0.05, 0.96, 3.57], [a + 0.05, 0.96, 3.57]], 'rgba(8,4,30,0.4)');
      face(c, k, [[a, 2.5, 3.57], [b, 2.5, 3.57], hem(1), hem(0)], C('#3a2f86', '#5646b8'));
      for (let i = 0; i < 3; i++) face(c, k, [[lerp(a, b, 0.1 + i * 0.32), 2.5, 3.569], [lerp(a, b, 0.22 + i * 0.32), 2.5, 3.569], hem(0.26 + i * 0.32), hem(0.08 + i * 0.32)], C('#30266f', '#463796'));
    }
    face(c, k, wall(wx0 - 0.32, wx1 + 0.32, 2.49, 2.525, 3.56), C('#6a62a8', '#8a80c9'));
    box(c, k, wx0 - 0.08, wx1 + 0.08, wy0 - 0.09, wy0 - 0.05, 3.46, 3.59, C('#5a5296', '#7a70bc'), '#3a3372', C('#6a62a8', '#8f86d0'));
    stood(c, k, [-1.74, wy0 - 0.05, 3.5], () => cat(c, t + 0.5));
    // on the wall
    pinned(c, k, [-0.93, 2.28, 3.595], () => catPoster(c, lit));
    pinned(c, k, [0.5, 2.2, 3.595], () => trackPoster(c, lit));
    pinned(c, k, [-0.24, 2.06, 3.595], () => clock(c, lit, t));
    pinned(c, k, [0, 0, 3.58], () => { garland(c, [-1100, -2500], [950, -2500], 60, 12, t, lit); garland(c, [950, -2500], [2500, -2460], 60, 9, t + 2, lit); });
    stood(c, k, [1.8, 0.03, 3.42], () => guitar(c, lit));
    // shelf on the right
    face(c, k, wall(1.02, 2.02, 1.66, 1.72, 3.45), 'rgba(8,4,30,0.45)');
    ([[1.06, 0.07, 0.3, '#4cb4ff'], [1.14, 0.06, 0.26, '#eeebf8'], [1.21, 0.09, 0.33, '#6a46ff'], [1.31, 0.06, 0.28, '#ffd23c'], [1.38, 0.07, 0.31, '#2f4deb']] as const).forEach(([x, w, h, col]) => box(c, k, x, x + w, 1.76, 1.76 + h, 3.38, 3.55, mix(col, '#1c1560', 0.5 - lit * 0.18), mix(col, '#0d0a2c', 0.7), col));
    stand(c, k, [1.8, 1.76, 3.45], () => {
      for (const [a, l] of [[-0.7, 0.26], [-0.25, 0.33], [0.2, 0.3], [0.65, 0.25]] as const) sheet(c, () => { c.save(); c.rotate(a); c.beginPath(); c.moveTo(0, -0.12); c.quadraticCurveTo(0.07, -0.12 - l * 0.5, 0, -0.12 - l); c.quadraticCurveTo(-0.07, -0.12 - l * 0.5, 0, -0.12); c.closePath(); c.restore(); }, a < 0 ? '#14775c' : '#1a9672', SX, SY);
      sheet(c, () => poly(c, [[-0.09, -0.16], [0.09, -0.16], [0.07, 0], [-0.07, 0]]), '#c9bcff', SX, SY);
    });
    stood(c, k, [1.55, 1.76, 3.42], () => duck(c, lit));
    face(c, k, wall(1.02, 1.98, 1.705, 1.72, 3.37), on ? '#b49bff' : '#2b2658');
    box(c, k, 1.0, 2.0, 1.72, 1.76, 3.36, 3.6, C('#3a3568', '#564ca0'), '#252148', '#4a4480');
    // floor
    face(c, k, slab(-9, 9, -3, 3.6, 0), C('#0c0928', '#130e40'));
    face(c, k, wall(-9, 9, 0, 0.07, 3.58), C('#2a2458', '#3a3180'));
    if (on) face(c, k, [[-1.2, 0.002, 2.3], [1.0, 0.002, 2.3], [0.9, 0.002, 0.6], [-1.7, 0.002, 0.8]], '#1d1660');
    // a rug, a bin and everything that missed it
    face(c, k, slab(-1.6, 1.5, 1.15, 2.35, 0.003), C('#1f1856', '#33289a')); face(c, k, slab(-1.5, 1.4, 1.25, 2.25, 0.004), C('#251d64', '#3d30b0'));
    stood(c, k, [1.42, 0, 3.2], () => bin(c, lit));
    stood(c, k, [1.2, 0, 2.9], () => paperBall(c, lit)); stood(c, k, [1.62, 0, 2.86], () => paperBall(c, lit, 40));
    // desk
    const dx0 = -1.12, dx1 = 1.12, dz0 = 2.5, dz1 = 3.42;
    face(c, k, wall(dx0 + 0.05, dx1 - 0.05, 0.35, 0.7, 3.38), C('#151038', '#1d1754'));
    for (const x of [dx0 + 0.04, dx1 - 0.1]) box(c, k, x, x + 0.06, 0, 0.71, dz0 + 0.04, dz0 + 0.1, C('#2a2458', '#3a3180'), '#1b1640', '#2a2458');
    box(c, k, 0.5, 0.98, 0.2, 0.7, dz0 + 0.05, dz1 - 0.1, C('#3a3568', '#4c438c'), C('#1f1b45', '#2c2660'), '#3a3568');
    for (const y of [0.24, 0.47]) { face(c, k, wall(0.53, 0.95, y, y + 0.2, dz0 + 0.049), C('#2f2a5c', '#5a50a4')); face(c, k, wall(0.69, 0.79, y + 0.12, y + 0.14, dz0 + 0.048), '#c9bcff'); }
    box(c, k, dx0, dx1, 0.7, 0.75, dz0, dz1, C('#4a4480', '#7a6fc4'), '#332d66', C('#3a3568', '#564ca0'));
    if (on) face(c, k, [[-0.62, 0.751, 2.96], [0.6, 0.751, 2.96], [0.86, 0.751, dz0], [-0.9, 0.751, dz0]], mix('#564ca0', '#8f84e0', lit));

    // everything on the desk hops when it is hit
    const hop = Math.max(0, ring(t, I.slam, 30, 9)) * 0.02;
    // computer
    box(c, k, 0.74, 0.95, 0.751, 1.22, 2.78, 3.2, '#252148', '#15122e', '#3a3568');
    pinned(c, k, [0.845, 0.755, 2.779], () => tower(c, t, on));
    // speakers, cans, mouse pad
    const beat = on ? Math.max(0, Math.sin(t * 11)) : 0;
    for (const x of [-0.66, 0.64]) stood(c, k, [x, 0.751 + hop, 3.08], () => speaker(c, lit, beat));
    stood(c, k, [-0.92, 0.751 + hop, 3.0], () => can(c, lit, '#3cf0b2')); stood(c, k, [-0.83, 0.751 + hop, 2.93], () => can(c, lit, '#4cb4ff'));
    face(c, k, slab(0.29, 0.53, 2.66, 2.92, 0.753), C('#1f1b45', '#2c2660'));
    // monitor: shadow, stand, screen; it rocks after the blow
    face(c, k, slab(-0.2, 0.26, 2.84, 3.04, 0.752), 'rgba(8,4,30,0.5)');
    box(c, k, -0.17, 0.17, 0.75, 0.765, 2.9, 3.1, '#3a3568', '#252148', '#4a4480');
    box(c, k, -0.04, 0.04, 0.76, 0.95, 3.02, 3.05, '#2b2658', '#1b1836', '#2b2658');
    const [bx, by] = flat(k, view(k, [0, 0.76, MZ]));
    c.save(); c.translate(bx, by); c.rotate(ring(t, I.slam, 33, 7) * 0.02); c.translate(-bx, -by - hop * 260);
    monitor(c, k, lit, on ? this.desktop.draw(t) : null);
    pinned(c, k, [MW / 2 + 0.012, MY + 0.1, A0 - 0.003], () => note(c, lit, '#ffd23c', ['pass:', '1234'], 0.05, 24));
    c.restore();
    // mug and mouse
    stood(c, k, [-0.66, 0.875 + hop, 2.78], () => steam(c, t));
    stand(c, k, [-0.66, 0.751 + hop, 2.78], () => {
      c.save(); c.strokeStyle = '#c9a01e'; c.lineWidth = 0.016; c.beginPath(); c.arc(0.05, -0.055, 0.026, -1.4, 1.4); c.stroke(); c.restore();
      sheet(c, () => { c.beginPath(); c.roundRect(-0.045, -0.11, 0.09, 0.11, 0.008); }, '#ffd23c', 0.008, 0.01); c.fillStyle = '#e0a310'; c.fillRect(-0.045, -0.11, 0.03, 0.11);
    });
    stand(c, k, [0.4, 0.752 + hop, 2.82], () => { sheet(c, () => { c.beginPath(); c.ellipse(0, -0.012, 0.035, 0.022, 0, 0, TAU); }, '#eeebf8', 0.006, 0.008); c.fillStyle = '#6a46ff'; c.beginPath(); c.roundRect(-0.004, -0.032, 0.008, 0.013, 0.004); c.fill(); });
    const press = seg(t, I.slam - 0.02, I.slam) * (1 - seg(t, I.slam + 0.05, I.slam + 0.16));
    keyboard(c, k, press);

    if (t < I.zoom[1]) {
      stand(c, k, [-0.78, 0, 2.12], () => { c.rotate(0.01); chair(c, lit); });
      const { x, z, step, go, lean } = walker(t);
      if (t > I.walk[0] - 0.2) stand(c, k, [x, 0, z], () => person(c, step, go, lit, lean));
    }
    if (t > I.raise - 0.1) this.arm(c, k, t);
  }

  private arm(c: Ctx, k: Cam, t: number) {
    const I = INTRO, up = backOut(seg(t, I.raise, I.raise + 0.34)), down = easeIn(seg(t, I.slam - 0.12, I.slam));
    const v = view(k, [0.02, KEYS.y, 2.79]), [x, y] = flat(k, v), s = F / v[2];
    // up from below, a tense moment, down; then it bounces once and stays
    const after = Math.max(0, t - I.slam), tense = seg(t, I.raise + 0.3, I.slam - 0.12) * (1 - down), q = lerp(lerp(0.5, -0.3, up) - tense * 0.035, 0.004, down) - Math.abs(Math.sin(after * 16)) * Math.exp(-after * 9) * 0.04;
    c.save(); c.translate(x + ((1 - down) * 0.1 + Math.sin(t * 70) * 0.0018 * tense) * s, y + q * s); c.scale(s, s);
    fist(c, lerp(1.0, 0.46, down), ring(t, I.slam, 26, 11));
    c.restore();
    // a few keys fly off
    const a = t - I.slam;
    if (a > 0 && a < 1.4) {
      const r = rng(9);
      for (let i = 0; i < 7; i++) {
        const dx = (r() - 0.5) * 1900, vy = 1150 + r() * 750, spin = (r() - 0.5) * 22, size = 34 + r() * 16;
        c.save(); c.translate(x + (r() - 0.5) * 260 + dx * a, y - vy * a + 2900 * a * a); c.rotate(spin * a);
        sheet(c, () => { c.beginPath(); c.roundRect(-size / 2, -size / 2, size, size, 6); }, i % 3 ? '#eeebf8' : '#b49bff', 5, 8);
        c.fillStyle = 'rgba(58,53,104,0.35)'; c.fillRect(-size * 0.16, -size * 0.2, size * 0.32, size * 0.12); c.restore();
      }
    }
  }
}
