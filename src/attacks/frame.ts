import { ARENA, GRAVITY, PLAYER } from '../config/game';
import { TAU, clamp01, hypot, posAngle } from '../core/math';

/** Hazard state. Only Live ones hurt. */
export const Tele = 0, Live = 1, Fade = 2;

export interface SafeCircle { x: number; y: number; r: number }

/**
 * One dangerous shape at one moment. The renderer draws it and the hit test reads it,
 * so what you see is exactly what hits you.
 *
 *  circle : centre x,y radius r
 *  arc    : centre x,y, middle radius r, half thickness w, from angle a0 spanning a1 (>= TAU: full ring)
 *  beam   : segment x,y -> x2,y2, half width r; with w > 0 it flares: half width r at the start, w at the end
 *  rect   : centre x,y half sizes x2,y2 rotated by a0
 *  sector : centre x,y radius r, from angle a0 spanning a1
 *  outside: everything except the `safe` circles
 */
export interface Haz {
  k: 'circle' | 'arc' | 'beam' | 'rect' | 'sector' | 'outside';
  x: number; y: number; x2: number; y2: number;
  r: number; w: number; a0: number; a1: number;
  /** Tele | Live | Fade */
  s: number;
  /** Tele, Fade: 0..1 progress. Live: seconds since the strike (big for things that are simply always live). */
  p: number;
  /** Look. */
  st: string;
  dmg: number;
  /** Damage per second instead of a hit. */
  drain: boolean;
  /** That damage per second, if not PLAYER.drain. */
  rate?: number;
  /** Attack id. */
  src: number;
  /** Text / variant / angle for the renderer. */
  v?: string | number;
  safe?: SafeCircle[];
}

/** Harmless visuals: guides, reticles, arrows. */
export interface Deco {
  k: 'dots' | 'line' | 'reticle' | 'flow' | 'swirl' | 'pull' | 'window' | 'marquee' | 'label' | 'port' | 'lob' | 'ctx';
  x: number; y: number; x2: number; y2: number; r: number; p: number;
  pts?: number[];
  /** Player id for "who is targeted". */
  pid?: string;
  v?: string | number;
}

export interface Solid { x: number; y: number; hw: number; hh: number }
export interface Force { k: 'radial' | 'swirl' | 'strip' | 'flat'; x: number; y: number; r: number; g: number; hw: number; hh: number; fx: number; fy: number }
/** The speed of a gravity at one moment: `v` px/s, how fast it changes (`dv`, px/s2), and how far it has travelled so far (`x`, px). See `surge` in util.ts. */
export interface Surge { v: number; dv: number; x: number }
/** What a car must be given for its drift to be exactly the speed of the gravity: it gathers drift as du = (a - drag * u) dt (sim/car.ts). */
const accelOf = (c: Surge) => c.dv + c.v * GRAVITY.drag;
/**
 * How much faster a gravity with a source is at `d` px from it, in a field of radius `r`: a little stronger towards the middle, with a
 * soft outer edge and a soft centre (no slingshots). The cars and the rings that show the field read the same number.
 */
export const fieldGain = (d: number, r: number) => (1 + GRAVITY.near * (1 - d / r)) * clamp01((r - d) / (r * GRAVITY.edge)) * clamp01(d / GRAVITY.soft);
/** Where the arrows of a gravity without a source stand before it has moved them. */
const ARROWS = { nx: 5, ny: 3, edge: 14 };
/** What a place does to a car: `x`, `y` carry it at that speed (belts), `ax`, `ay` accelerate it (gravity, see GRAVITY). */
export interface Push { x: number; y: number; ax?: number; ay?: number }
/** Half width of a beam at `t` px from its start (`l` = its length). */
export const beamHalf = (h: { r: number; w: number }, t: number, l: number) => (h.w > 0 ? h.r + (h.w - h.r) * clamp01(t / l) : h.r);

export class Frame {
  haz: Haz[] = [];
  deco: Deco[] = [];
  solids: Solid[] = [];
  forces: Force[] = [];
  /** How far each arena wall has moved in: l, t, r, b. */
  inset = [0, 0, 0, 0];
  dark = 0;
  /** In the dark: how big the light around a car is, times its usual radius. */
  light = 1;
  /** Set by the engine before each attack is sampled. */
  src = 0;
  dmg = PLAYER.hit;

  reset() {
    this.haz.length = this.deco.length = this.solids.length = this.forces.length = 0;
    this.inset[0] = this.inset[1] = this.inset[2] = this.inset[3] = 0;
    this.dark = 0;
    this.light = 1;
  }

  private push(k: Haz['k'], x: number, y: number, x2: number, y2: number, r: number, w: number, a0: number, a1: number,
    s: number, p: number, st: string, v?: string | number): Haz {
    const h: Haz = { k, x, y, x2, y2, r, w, a0, a1, s, p, st, dmg: this.dmg, drain: false, src: this.src, v };
    this.haz.push(h);
    return h;
  }
  circle(x: number, y: number, r: number, s: number, p: number, st = 'zone', v?: string | number) {
    return this.push('circle', x, y, 0, 0, r, 0, 0, 0, s, p, st, v);
  }
  arc(x: number, y: number, r: number, w: number, a0: number, a1: number, s: number, p: number, st = 'ring') {
    return this.push('arc', x, y, 0, 0, r, w, a0, a1, s, p, st);
  }
  /** `r2`: half width at the far end, when the beam flares. */
  beam(x: number, y: number, x2: number, y2: number, r: number, s: number, p: number, st = 'beam', r2 = 0) {
    return this.push('beam', x, y, x2, y2, r, r2, 0, 0, s, p, st);
  }
  /** Beam from a point along an angle. */
  ray(x: number, y: number, a: number, from: number, len: number, r: number, s: number, p: number, st = 'beam', r2 = 0) {
    const c = Math.cos(a), n = Math.sin(a);
    return this.beam(x + c * from, y + n * from, x + c * len, y + n * len, r, s, p, st, r2);
  }
  rect(x: number, y: number, hw: number, hh: number, a: number, s: number, p: number, st = 'zone', v?: string | number) {
    return this.push('rect', x, y, hw, hh, 0, 0, a, 0, s, p, st, v);
  }
  sector(x: number, y: number, r: number, a0: number, a1: number, s: number, p: number, st = 'zone') {
    return this.push('sector', x, y, 0, 0, r, 0, a0, a1, s, p, st);
  }
  outside(safe: SafeCircle[], s: number, p: number) {
    const h = this.push('outside', 0, 0, 0, 0, 0, 0, 0, 0, s, p, 'zone');
    h.safe = safe;
    return h;
  }
  /** A projectile. Harmless right after spawning; skipped when it is out of the arena. */
  bullet(x: number, y: number, r: number, age: number, st = 'bullet', v?: string | number) {
    if (age < 0 || x < -20 || y < -20 || x > ARENA.w + 20 || y > ARENA.h + 20) return null;
    return age < 0.14
      ? this.circle(x, y, r, Tele, clamp01(age / 0.14), st, v)
      : this.circle(x, y, r, Live, 9, st, v);
  }
  mark(k: Deco['k'], o: Partial<Deco>) {
    this.deco.push({ k, x: 0, y: 0, x2: 0, y2: 0, r: 0, p: 0, ...o });
  }
  solid(x: number, y: number, hw: number, hh: number) { this.solids.push({ x, y, hw, hh }); }
  /** The bare force of a gravity: `g` is an acceleration, px/s2, negative pulls in. `swirl` turns it sideways. Attacks use pull, whirl and wind, which also show it. */
  radial(x: number, y: number, g: number, r: number, swirl = false) {
    this.forces.push({ k: swirl ? 'swirl' : 'radial', x, y, r, g, hw: 0, hh: 0, fx: 0, fy: 0 });
  }
  /**
   * Gravity with a source. `c` is its speed along the radius (negative pulls in), nearer the source it is faster (fieldGain).
   * `spin`: it also turns, that many px sideways for every px along the radius. The rings that show it ride on it; `show` 0..1 is how visible they are.
   */
  pull(x: number, y: number, r: number, c: Surge, spin = 0, show = 1) {
    const a = accelOf(c);
    if (a) this.radial(x, y, a, r);
    if (a && spin) this.radial(x, y, a * spin, r, true);
    if (show > 0) this.mark('pull', { x, y, r, x2: c.x, y2: spin, p: show });
  }
  /** Gravity that only turns around its source, `c` is its speed sideways. */
  whirl(x: number, y: number, r: number, c: Surge, show = 1) {
    const a = accelOf(c);
    if (a) this.radial(x, y, a, r, true);
    if (show > 0) this.mark('pull', { x, y, r, v: c.x, p: show });
  }
  /** Gravity without a source: the same all over the arena, along the unit vector (dx, dy). Its arrows ride on it. */
  wind(dx: number, dy: number, c: Surge, show = 1) {
    const a = accelOf(c);
    if (a) this.forces.push({ k: 'flat', x: 0, y: 0, r: 0, g: 0, hw: 0, hh: 0, fx: dx * a, fy: dy * a });
    if (show <= 0) return;
    const W = ARENA.w, H = ARENA.h, wrap = (v: number, m: number) => ((v % m) + m) % m;
    for (let i = 0; i < ARROWS.nx; i++) for (let j = 0; j < ARROWS.ny; j++) {
      const x = wrap((W * (i + 0.5)) / ARROWS.nx + dx * c.x, W), y = wrap((H * (j + 0.5)) / ARROWS.ny + dy * c.x, H);
      // An arrow that leaves through one wall comes back through the opposite one: it fades there instead of jumping.
      const near = clamp01(Math.min(x, W - x) / ARROWS.edge) * clamp01(Math.min(y, H - y) / ARROWS.edge);
      this.mark('flow', { x, y, x2: dx, y2: dy, p: show * near, r: 2, v: 'carried' });
    }
  }
  strip(x: number, y: number, hw: number, hh: number, fx: number, fy: number) {
    this.forces.push({ k: 'strip', x, y, r: 0, g: 0, hw, hh, fx, fy });
  }

  /** What this moment does to a car at a point: carry velocities of the strips and accelerations of the gravity fields. */
  pushAt(x: number, y: number, out: Push) {
    out.x = out.y = out.ax = out.ay = 0;
    for (const f of this.forces) {
      const dx = x - f.x, dy = y - f.y;
      if (f.k === 'strip') {
        if (Math.abs(dx) <= f.hw && Math.abs(dy) <= f.hh) { out.x += f.fx; out.y += f.fy; }
        continue;
      }
      if (f.k === 'flat') { out.ax += f.fx; out.ay += f.fy; continue; }
      const d = hypot(dx, dy);
      if (d > f.r || d < 1) continue;
      const k = f.g * fieldGain(d, f.r);
      if (f.k === 'radial') { out.ax += (dx / d) * k; out.ay += (dy / d) * k; }
      else { out.ax += (-dy / d) * k; out.ay += (dx / d) * k; }
    }
  }
}

/** Signed clearance from a point to the hazard: <= 0 means inside. */
export function hazDist(h: Haz, x: number, y: number): number {
  const dx = x - h.x, dy = y - h.y;
  switch (h.k) {
    case 'circle': return hypot(dx, dy) - h.r;
    case 'arc': {
      const d = hypot(dx, dy);
      const radial = Math.abs(d - h.r) - h.w;
      if (h.a1 >= TAU) return radial;
      const a = posAngle(Math.atan2(dy, dx) - h.a0);
      if (a <= h.a1) return radial;
      const off = Math.min(a - h.a1, TAU - a) * d;
      return Math.max(radial, off);
    }
    case 'beam': {
      const bx = h.x2 - h.x, by = h.y2 - h.y;
      const l = hypot(bx, by);
      if (l < 0.01) return hypot(dx, dy) - h.r; // a worm resting in a corner leaves zero-length trail pieces
      const t = (dx * bx + dy * by) / l;
      const n = Math.abs(dx * by - dy * bx) / l;
      return Math.max(n - beamHalf(h, t, l), -t, t - l);
    }
    case 'rect': {
      const c = Math.cos(h.a0), s = Math.sin(h.a0);
      const lx = Math.abs(dx * c + dy * s) - h.x2, ly = Math.abs(-dx * s + dy * c) - h.y2;
      return lx > 0 && ly > 0 ? hypot(lx, ly) : Math.max(lx, ly);
    }
    case 'sector': {
      const d = hypot(dx, dy);
      const a = posAngle(Math.atan2(dy, dx) - h.a0);
      if (a <= h.a1) return Math.max(d - h.r, -Math.min(a, h.a1 - a) * d);
      return Math.max(d - h.r, Math.min(a - h.a1, TAU - a) * d);
    }
    case 'outside': {
      let best = -999;
      for (const s of h.safe!) best = Math.max(best, s.r - hypot(x - s.x, y - s.y));
      return best;
    }
  }
}

const mirrorHaz = (h: Haz): Haz => {
  const m: Haz = { ...h, x: ARENA.w - h.x, y: ARENA.h - h.y };
  if (h.k === 'beam') { m.x2 = ARENA.w - h.x2; m.y2 = ARENA.h - h.y2; }
  else if (h.k === 'arc' || h.k === 'sector' || h.k === 'rect') m.a0 = h.a0 + Math.PI;
  return m;
};

/** Duplicate everything added since the given indices, point-mirrored across the arena centre. */
export function mirrorSince(f: Frame, hi: number, di: number) {
  for (let i = hi, n = f.haz.length; i < n; i++) if (f.haz[i].k !== 'outside') f.haz.push(mirrorHaz(f.haz[i]));
  for (let i = di, n = f.deco.length; i < n; i++) {
    const d = f.deco[i];
    if (d.k === 'dots') {
      const pts = d.pts!.map((v, j) => (j % 2 ? ARENA.h - v : ARENA.w - v));
      f.deco.push({ ...d, pts });
    } else if (d.k === 'line') {
      f.deco.push({ ...d, x: ARENA.w - d.x, y: ARENA.h - d.y, x2: ARENA.w - d.x2, y2: ARENA.h - d.y2 });
    }
  }
}
