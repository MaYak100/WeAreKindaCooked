import { ARENA, DIFFICULTY, type Size } from '../config/game';
import { PAL, css } from '../config/palette';
import { sizesOf } from '../config/modules';
import type { Unique } from '../config/bosses';
import { TAU, hypot } from '../core/math';
import type { BossId } from '../core/types';
import { Fade, Live, Tele, type Haz, type Solid } from '../attacks';
import { Client } from '../sim/client';
import { Host } from '../sim/host';

/**
 * Pictures for the catalogue of the lab. Nothing is stored: the attack is played off the screen by the real host and client,
 * the fullest moment is kept and drawn in plain shapes. So a picture can never be older than the attack.
 */
const W = ARENA.w, H = ARENA.h;
/** Canvas pixels per game unit: a card shows it at about half of that. */
const K = 0.9;
/** The tier whose strength the pictures show, how long an attack is watched and how often. */
const TIER = 4, SECONDS = 13, DT = 1 / 20;

interface Shot { haz: Haz[]; solids: Solid[]; inset: number[]; dark: number; boss: { x: number; y: number }[] }

const inArena = (x: number, y: number, m: number) => x > -m && y > -m && x < W + m && y < H + m;
/** How much of the screen a shape takes, roughly. Enough to tell a full moment from an empty one. */
function weight(h: Haz): number {
  if (h.s === Fade) return 0;
  let a = 0;
  switch (h.k) {
    case 'circle': if (!inArena(h.x, h.y, h.r)) return 0; a = Math.PI * h.r * h.r; break;
    case 'arc': a = Math.min(h.a1, TAU) * h.r * h.w * 2; break;
    case 'beam': if (!inArena(h.x, h.y, 0) && !inArena(h.x2, h.y2, 0) && !inArena((h.x + h.x2) / 2, (h.y + h.y2) / 2, 0)) return 0; a = hypot(h.x2 - h.x, h.y2 - h.y) * (h.r + (h.w > 0 ? h.w : h.r)); break;
    case 'rect': if (!inArena(h.x, h.y, Math.max(h.x2, h.y2))) return 0; a = 4 * h.x2 * h.y2; break;
    case 'sector': a = 0.5 * h.a1 * h.r * h.r; break;
    case 'outside': a = W * H * 0.5; break;
  }
  // Many small things are worth showing too. A warning counts for less than the strike: it is the picture only of what strikes for a moment.
  return (Math.min(a, W * H * 0.4) + 90) * (h.s === Live ? 1 : 0.12 + 0.3 * Math.min(1, h.p));
}

function shoot(boss: BossId, move: Unique, phase: number): Shot | null {
  let client!: Client;
  const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 7);
  client = new Client('h', (m) => host.receive('h', m), () => {});
  client.immortal = true;
  host.addPlayer('h', 'thumb', 0, true);
  host.tier = TIER;
  const all = 'meta' in move ? [] : sizesOf(move), size: Size = !all.length || all.includes('normal') ? 'normal' : all[0];
  host.labPlay({ id: boss, move, size, intensity: DIFFICULTY.intensity(TIER, phase), fight: false }, 1);
  let best: Shot | null = null, top = 0;
  for (let now = 1; now < 1 + SECONDS; now += DT) {
    host.update(now, DT);
    client.update(now, DT, { steer: 0.45, drift: false, ability: false });
    const f = client.frame;
    let s = 0;
    for (const h of f.haz) s += weight(h);
    if (s <= top * 1.03) continue; // of two moments alike the earlier one
    top = s;
    best = { haz: structuredClone(f.haz), solids: structuredClone(f.solids), inset: [...f.inset], dark: f.dark, boss: Array.from({ length: client.bodies }, (_, i) => ({ ...client.bossAt(i, now) })) };
  }
  return best;
}

function trace(h: Haz): Path2D {
  const p = new Path2D();
  switch (h.k) {
    case 'circle': p.arc(h.x, h.y, Math.max(0.5, h.r), 0, TAU); break;
    case 'arc': {
      const full = h.a1 >= TAU - 0.01, a = h.a0, b = h.a0 + (full ? TAU : h.a1), r0 = Math.max(0.1, h.r - h.w), r1 = h.r + h.w;
      p.arc(h.x, h.y, r1, a, b);
      if (full) { p.closePath(); p.moveTo(h.x + r0, h.y); p.arc(h.x, h.y, r0, 0, TAU); } else { p.arc(h.x, h.y, r0, b, a, true); p.closePath(); }
      break;
    }
    case 'beam': {
      const l = hypot(h.x2 - h.x, h.y2 - h.y);
      if (l < 0.5) { p.arc(h.x, h.y, Math.max(0.5, h.r), 0, TAU); break; }
      const nx = -(h.y2 - h.y) / l, ny = (h.x2 - h.x) / l, a = h.r, b = h.w > 0 ? h.w : h.r;
      p.moveTo(h.x + nx * a, h.y + ny * a); p.lineTo(h.x2 + nx * b, h.y2 + ny * b); p.lineTo(h.x2 - nx * b, h.y2 - ny * b); p.lineTo(h.x - nx * a, h.y - ny * a); p.closePath();
      break;
    }
    case 'rect': {
      const c = Math.cos(h.a0), s = Math.sin(h.a0);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i) => { const px = h.x + x * h.x2 * c - y * h.y2 * s, py = h.y + x * h.x2 * s + y * h.y2 * c; if (i) p.lineTo(px, py); else p.moveTo(px, py); });
      p.closePath();
      break;
    }
    case 'sector': p.moveTo(h.x, h.y); p.arc(h.x, h.y, h.r, h.a0, h.a0 + h.a1); p.closePath(); break;
    case 'outside': p.rect(0, 0, W, H); for (const q of h.safe ?? []) { p.moveTo(q.x + q.r, q.y); p.arc(q.x, q.y, q.r, 0, TAU); } break;
  }
  return p;
}

function draw(c: HTMLCanvasElement, s: Shot | null) {
  const g = c.getContext('2d')!;
  g.setTransform(K, 0, 0, K, 0, 0);
  g.fillStyle = css(PAL.ink1);
  g.fillRect(0, 0, W, H);
  if (!s) return;
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.fillStyle = css(PAL.ink3);
  for (const q of s.solids) g.fillRect(q.x - q.hw, q.y - q.hh, q.hw * 2, q.hh * 2);
  // Warnings under the live sheets, as in the game.
  for (const h of s.haz) if (h.s === Tele) {
    const p = trace(h);
    g.fillStyle = css(PAL.hazDim) + '66'; g.fill(p, 'evenodd');
    g.setLineDash([5, 3.4]); g.lineWidth = 1.3; g.strokeStyle = css(PAL.hazHi); g.stroke(p); g.setLineDash([]);
  }
  for (const h of s.haz) if (h.s === Live) {
    const p = trace(h);
    g.fillStyle = css(h.drain ? PAL.hazDim : PAL.haz); g.fill(p, 'evenodd');
    g.lineWidth = 1.4; g.strokeStyle = css(PAL.hazHot); g.stroke(p);
  }
  // Walls that have moved in, and the dark.
  const [l, t, r, b] = s.inset;
  g.fillStyle = css(PAL.ink0);
  g.fillRect(0, 0, l, H); g.fillRect(W - r, 0, r, H); g.fillRect(0, 0, W, t); g.fillRect(0, H - b, W, b);
  if (s.dark > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(0.6, s.dark * 0.6)})`; g.fillRect(0, 0, W, H); }
  for (const q of s.boss) {
    g.beginPath(); g.arc(q.x, q.y, 11, 0, TAU);
    g.fillStyle = css(PAL.frame); g.fill();
    g.lineWidth = 2.5; g.strokeStyle = css(PAL.ink0); g.stroke();
  }
  g.restore();
}

interface Job { c: HTMLCanvasElement; boss: BossId; move: Unique; phase: number; batch: number; n: number }
const cache = new Map<string, HTMLCanvasElement>();
let jobs: Job[] = [], batch = 0, n = 0, timer = 0, held = true;

/** The picture of an attack. It comes empty and is filled a moment later; asked for again, it is the same canvas. */
export function thumb(key: string, boss: BossId, move: Unique, phase: number): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.round(W * K); c.height = Math.round(H * K);
  c.className = 'cat-thumb is-wait';
  draw(c, null);
  cache.set(key, c);
  jobs.push({ c, boss, move, phase, batch, n: n++ });
  pump();
  return c;
}
/** A new page of the catalogue: its pictures are made before the ones that were asked for earlier. */
export function thumbBatch() { batch++; }
/** Pictures are made only while the catalogue is open: playing an attack off the screen would make the game stutter. */
export function thumbHold(on: boolean) { held = on; if (!on) pump(); }

function pump() {
  if (timer || held || !jobs.length) return;
  timer = window.setTimeout(() => {
    timer = 0;
    if (held) return;
    jobs.sort((a, b) => b.batch - a.batch || a.n - b.n);
    const j = jobs.shift();
    if (j) {
      try { draw(j.c, shoot(j.boss, j.move, j.phase)); } catch (e) { console.warn('[lab] no picture', j.move, e); }
      j.c.classList.remove('is-wait');
    }
    pump();
  }, 0);
}
