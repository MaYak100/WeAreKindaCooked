import { BOSS, CAR, GRAVITY, PLAYER } from '../config/game';
import { upgradeDef } from '../config/upgrades';
import { clamp01, damp, hypot, wrapAngle } from '../core/math';

/** Per-player numbers after upgrades. */
export interface CarStats {
  maxHp: number; speed: number; grip: number; turn: number; boost: number; charge: number;
  iframes: number; abilityCd: number; hitbox: number; drift: number; gravity: number; regen: number;
}
export const baseStats = (maxHp: number, iframes: number): CarStats => ({
  maxHp, speed: 1, grip: 1, turn: 1, boost: 1, charge: 1, iframes, abilityCd: 1, hitbox: 1, drift: 1, gravity: 1, regen: 0,
});
/** Additions, the rest multiply. */
const ADDED = new Set<keyof CarStats>(['maxHp', 'iframes', 'regen']);
/** The stats of a run's list of upgrades. Every next copy of one with `fade` does that share of what the one before did. */
export function buildStats(taken: readonly string[]): CarStats {
  const s = baseStats(PLAYER.maxHp, PLAYER.iframes), seen = new Map<string, number>();
  for (const id of taken) {
    const u = upgradeDef(id);
    if (!u?.mod) continue;
    const n = seen.get(id) ?? 0, k = (u.fade ?? 1) ** n;
    seen.set(id, n + 1);
    for (const key of Object.keys(u.mod) as (keyof CarStats)[]) {
      const m = u.mod[key as keyof typeof u.mod]!;
      if (ADDED.has(key)) s[key] += m * k; else s[key] *= 1 + (m - 1) * k;
    }
  }
  return s;
}

/** `aim`: a stick held in some direction, the heading wanted (rad, screen). The client turns it into `steer`. */
export interface CarInput { steer: number; drift: boolean; ability: boolean; aim?: number }

export interface Bounds { l: number; t: number; r: number; b: number }
export interface Solid { x: number; y: number; hw: number; hh: number }

export interface Car {
  x: number; y: number; vx: number; vy: number;
  /** Heading. */ a: number;
  /** Smoothed steering -1..1. */ steer: number;
  drifting: boolean;
  /** 0..1 drift charge. */ charge: number;
  /** Current extra speed from a boost. */ boost: number;
  /** Drift gathered from gravity, px/s. */ ux: number; uy: number;
}

export const newCar = (x: number, y: number, a: number): Car => ({
  x, y, a, vx: Math.cos(a) * CAR.speed, vy: Math.sin(a) * CAR.speed, steer: 0, drifting: false, charge: 0, boost: 0, ux: 0, uy: 0,
});

export interface CarStepEvents { boosted: number; wall: number }

/** One physics step. `push` is what the place does to the car: a carry velocity (conveyor belts) and an acceleration (gravity). Returns the distance driven. */
export function stepCar(
  c: Car, input: CarInput, s: CarStats, dt: number, b: Bounds, solids: readonly Solid[],
  push: { x: number; y: number; ax?: number; ay?: number }, ev?: CarStepEvents,
): number {
  c.steer += (input.steer - c.steer) * damp(CAR.steerLag, dt);

  if (input.drift) {
    c.drifting = true;
    c.charge = clamp01(c.charge + (dt * s.charge) / CAR.chargeFull);
  } else if (c.drifting) {
    c.drifting = false;
    if (c.charge * CAR.chargeFull >= CAR.chargeMin) {
      const power = CAR.boost * s.boost * (0.35 + 0.65 * c.charge);
      c.boost = Math.max(c.boost, power);
      // A boost also straightens the car out: part of the slide becomes forward speed.
      const sp = hypot(c.vx, c.vy);
      c.vx = c.vx * 0.35 + Math.cos(c.a) * (sp * 0.65 + power * 0.55);
      c.vy = c.vy * 0.35 + Math.sin(c.a) * (sp * 0.65 + power * 0.55);
      if (ev) ev.boosted = c.charge;
    }
    c.charge = 0;
  }

  const turn = (c.drifting ? CAR.driftTurn : CAR.turn) * s.turn;
  c.a = wrapAngle(c.a + c.steer * turn * dt);

  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  let along = c.vx * fx + c.vy * fy;
  let lat = -c.vx * fy + c.vy * fx;
  const grip = (c.drifting ? CAR.driftGrip : CAR.grip) * s.grip;
  const lost = Math.abs(lat) * damp(grip, dt);
  lat *= Math.exp(-grip * dt);
  const target = CAR.speed * s.speed * (c.drifting ? CAR.driftSpeed * s.drift : 1) + c.boost;
  along += lost * CAR.slideKeep;
  along += (target - along) * damp(CAR.accel, dt);
  c.boost *= Math.exp(-CAR.boostDecay * dt);
  c.vx = along * fx - lat * fy;
  c.vy = along * fy + lat * fx;

  const driven = hypot(c.vx, c.vy) * dt;
  // Gravity speeds the car up little by little and lets go just as slowly.
  c.ux += ((push.ax ?? 0) * s.gravity - c.ux * GRAVITY.drag) * dt;
  c.uy += ((push.ay ?? 0) * s.gravity - c.uy * GRAVITY.drag) * dt;
  c.x += (c.vx + push.x + c.ux) * dt;
  c.y += (c.vy + push.y + c.uy) * dt;

  const r = CAR.radius;
  const a0 = c.a;
  // Near a corner the nose always turns towards the open side, otherwise two walls would keep passing the car to each other.
  const nearX = Math.min(c.x - b.l, b.r - c.x) < 22, nearY = Math.min(c.y - b.t, b.b - c.y) < 22;
  const inX = Math.sign((b.l + b.r) / 2 - c.x), inY = Math.sign((b.t + b.b) / 2 - c.y);
  if (c.x < b.l + r) wall(c, 1, 0, b.l + r - c.x, dt, ev, nearY ? inY : 0);
  else if (c.x > b.r - r) wall(c, -1, 0, c.x - b.r + r, dt, ev, nearY ? inY : 0);
  if (c.y < b.t + r) wall(c, 0, 1, b.t + r - c.y, dt, ev, nearX ? inX : 0);
  else if (c.y > b.b - r) wall(c, 0, -1, c.y - b.b + r, dt, ev, nearX ? inX : 0);

  // Nose into the corner itself: the two walls would cancel each other out, so turn one way until it points inside.
  if (nearX && nearY && Math.cos(a0) * inX < 0.1 && Math.sin(a0) * inY < 0.1) c.a = wrapAngle(a0 + (c.steer < -0.1 ? -1 : 1) * CAR.wallAlign * dt);

  for (const o of solids) {
    const dx = c.x - o.x, dy = c.y - o.y;
    const px = o.hw + r - Math.abs(dx), py = o.hh + r - Math.abs(dy);
    if (px <= 0 || py <= 0) continue;
    if (px < py) wall(c, dx < 0 ? -1 : 1, 0, px, dt, ev);
    else wall(c, 0, dy < 0 ? -1 : 1, py, dt, ev);
  }
  return driven;
}

/** Push out along (nx, ny), bounce, and turn the nose along the wall so the car never gets stuck. */
function wall(c: Car, nx: number, ny: number, depth: number, dt: number, ev?: CarStepEvents, open = 0) {
  c.x += nx * depth;
  c.y += ny * depth;
  const un = c.ux * nx + c.uy * ny;
  if (un < 0) { c.ux -= un * nx; c.uy -= un * ny; }
  const vn = c.vx * nx + c.vy * ny;
  if (vn < 0) {
    c.vx -= (1 + CAR.wallBounce) * vn * nx;
    c.vy -= (1 + CAR.wallBounce) * vn * ny;
    if (ev) ev.wall = Math.max(ev.wall, -vn);
  }
  const fn = Math.cos(c.a) * nx + Math.sin(c.a) * ny;
  if (fn < 0.05) {
    // The tangent closest to the current heading; a head-on hit follows the steering wheel.
    let tx = -ny, ty = nx;
    const along = Math.cos(c.a) * tx + Math.sin(c.a) * ty;
    if (open) { if (nx ? ty * open < 0 : tx * open < 0) { tx = -tx; ty = -ty; } }
    else if (Math.abs(along) < 0.12 ? c.steer * (Math.cos(c.a) * ty - Math.sin(c.a) * tx) < 0 : along < 0) { tx = -tx; ty = -ty; }
    const want = Math.atan2(ty + ny * 0.12, tx + nx * 0.12);
    c.a = wrapAngle(c.a + wrapAngle(want - c.a) * damp(CAR.wallAlign, dt));
  }
}

/** The boss eases a virus out with a force that grows with depth. Returns how deep it is, 0..1. */
export function repel(c: Car, b: { x: number; y: number }, dt: number): number {
  const P = BOSS.push;
  let dx = c.x - b.x, dy = c.y - b.y, d = hypot(dx, dy);
  if (d >= P.reach) return 0;
  if (d < 0.5) { dx = Math.cos(c.a); dy = Math.sin(c.a); d = 1; }
  const nx = dx / d, ny = dy / d, deep = 1 - d / P.reach, k = Math.min(1, deep * 2), out = c.vx * nx + c.vy * ny;
  const f = P.force * k * clamp01(1 - out / P.speed) * dt;
  c.vx += nx * f;
  c.vy += ny * f;
  // Once it is on the way out the nose turns away from the boss too, keeping to the side it was already passing on.
  const facing = Math.cos(c.a) * nx + Math.sin(c.a) * ny;
  if (out > -20 && facing < 0.5) {
    const side = Math.cos(c.a) * -ny + Math.sin(c.a) * nx, s = Math.abs(side) < 0.1 && c.steer ? Math.sign(c.steer) : Math.sign(side) || 1;
    c.a = wrapAngle(c.a + wrapAngle(Math.atan2(nx * s + ny * 0.6, -ny * s + nx * 0.6) - c.a) * damp(P.turn * (0.4 + k), dt));
  }
  return deep;
}

/**
 * Bump against another car (equal masses). Only `c` is changed: the other car is resolved on its owner's machine.
 * Returns the velocity change the OTHER car should receive, or null when there is no contact.
 */
export function bumpCars(c: Car, o: { x: number; y: number; vx: number; vy: number }): { x: number; y: number } | null {
  let dx = c.x - o.x, dy = c.y - o.y;
  let d = hypot(dx, dy);
  const min = CAR.radius * 2;
  if (d >= min) return null;
  if (d < 0.01) { dx = 1; dy = 0; d = 1; }
  const nx = dx / d, ny = dy / d;
  c.x += nx * (min - d) * 0.5;
  c.y += ny * (min - d) * 0.5;
  const rel = (c.vx - o.vx) * nx + (c.vy - o.vy) * ny;
  if (rel >= 0) return null;
  const j = -rel * (1 + CAR.carRestitution) * 0.5;
  c.vx += nx * j;
  c.vy += ny * j;
  return { x: -nx * j, y: -ny * j };
}
