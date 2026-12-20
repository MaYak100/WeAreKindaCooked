import Phaser from 'phaser';
import { ARENA, GRAVITY } from '../config/game';
import { PAL, PLAYER_COLORS, css } from '../config/palette';
import { TAU, clamp, clamp01, hypot } from '../core/math';
import { Fade, Live, Tele, fieldGain, type Deco, type Frame, type Haz } from '../attacks';
import { BOSS_ART, banner, blocks, cursor, logo, piston, plane, popup, shuriken, word } from './paper';
import { SHADOW, pieceTex, res, type SpritePool } from './raster';

type G = Phaser.GameObjects.Graphics;
const W = ARENA.w, H = ARENA.h;
/** Seconds of the pale first frame of a strike. */
const FLASH = 0.05;
/** Width of the pale paper edge, game units. */
const EDGE = 1;
/** Rings of a gravity with a source: one for every `step` px of its ruler (see pullMap), `min` to `max` of them; `fade` = the share of the ruler at each end where a ring appears and goes. */
const RINGS = { step: 35, min: 3, max: 5, fade: 0.12 };
/**
 * Where the rings of a field of radius `r` may be, and the ruler they move along. A ring moves along the radius as fast as the gravity
 * moves a car there: v * fieldGain(R). Measured in `q`, the px it would have travelled where the gain is 1, every ring moves at
 * plain v, so its place is its starting `q` plus the distance the gravity has travelled, and `at` turns that back into a radius.
 */
interface PullMap { in: number; out: number; len: number; n: number; at(q: number): number }
const PULLS = new Map<number, PullMap>();
function pullMap(radius: number): PullMap {
  const r = Math.round(radius);
  let m = PULLS.get(r);
  if (m) return m;
  // From the soft centre to where the outer edge has taken a quarter of the strength: further out a ring would slow down to a stop.
  const N = 48, lo = GRAVITY.soft, hi = Math.max(lo + 1, r * (1 - GRAVITY.edge * 0.75)), step = (hi - lo) / N, q = [0];
  for (let i = 0; i < N; i++) q.push(q[i] + step / fieldGain(lo + (i + 0.5) * step, r));
  const len = q[N];
  m = {
    in: lo, out: hi, len, n: clamp(Math.round(len / RINGS.step), RINGS.min, RINGS.max),
    at(v) { let i = 0; while (i < N - 1 && q[i + 1] < v) i++; return lo + (i + (v - q[i]) / (q[i + 1] - q[i])) * step; },
  };
  if (PULLS.size > 200) PULLS.clear();
  PULLS.set(r, m);
  return m;
}
/** Looks drawn as whole stickers instead of plain sheets. */
const SPRITE = new Set(['missile', 'cursor', 'blade', 'logo', 'word', 'banner', 'popup', 'block']);

/**
 * Danger is red paper (styles/STYLE.md):
 *  - Tele: the exact area in a dark tint with a dashed cut line; a darker sheet grows inside. Full = strike.
 *  - Live: a solid red sheet with a pale edge and a hard shadow. All live sheets of a frame are drawn in passes
 *    (shadow, edge, fill, detail), so overlapping shapes read as one cut-out.
 *  - Fade: the sheet shrinks away.
 *  - Drain zones are hatched.
 */
export class HazardPainter {
  /** Areas with holes (outside, radar) are cut on a canvas. */
  private areas: Phaser.Textures.CanvasTexture;
  readonly areaImage: Phaser.GameObjects.Image;
  private hatch: CanvasPattern;
  private k = Math.min(3, res);

  constructor(private s: Phaser.Scene, readonly tele: G, readonly shadow: G, readonly edge: G, readonly fill: G, readonly detail: G, private sprites: SpritePool) {
    this.areas = s.textures.createCanvas('areas', W * this.k, H * this.k)!;
    this.areaImage = s.make.image({ key: 'areas', add: false }).setOrigin(0).setScale(1 / this.k).setVisible(false);
    const p = document.createElement('canvas');
    p.width = p.height = 14 * this.k;
    const c = p.getContext('2d')!;
    c.scale(this.k, this.k);
    c.fillStyle = css(PAL.hazDim); c.fillRect(0, 0, 14, 14);
    c.strokeStyle = css(PAL.hazDeep); c.lineWidth = 4.2;
    c.beginPath();
    for (const o of [-14, 0, 14]) { c.moveTo(o - 4, 18); c.lineTo(o + 18, -4); }
    c.stroke();
    this.hatch = this.areas.getContext().createPattern(p, 'repeat')!;
    shadow.setPosition(SHADOW.x * 1.2, SHADOW.y * 1.2);
  }

  paint(f: Frame, time: number, colorOf: (pid: string) => number) {
    const big = f.haz.filter((h) => h.k === 'outside' || (h.k === 'sector' && h.drain));
    this.areaImage.setVisible(big.length > 0);
    if (big.length) this.paintAreas(big, time);
    for (const d of f.deco) this.deco(d, time, colorOf);
    for (const h of f.haz) {
      if (h.k === 'outside' || (h.k === 'sector' && h.drain)) continue;
      if (SPRITE.has(h.st) && this.sticker(h)) continue;
      if (h.s === Tele) this.telegraph(h);
      else this.sheet(h, time);
    }
  }

  // ---------------------------------------------------------------- geometry
  /** The shape of a hazard grown by `o` units on every side. */
  private shape(g: G, h: Haz, o: number, color: number, alpha = 1) {
    if (h.k === 'circle') { g.fillStyle(color, alpha); g.fillCircle(h.x, h.y, Math.max(0, h.r + o)); return; }
    if (h.k === 'arc') {
      const w = (h.w + o) * 2;
      if (w <= 0 || (h.a1 < TAU - 0.01 && h.a1 <= 0)) return;
      g.lineStyle(w, color, alpha);
      if (h.a1 >= TAU - 0.01) { g.strokeCircle(h.x, h.y, h.r); return; }
      const e = o / Math.max(6, h.r);
      g.beginPath(); g.arc(h.x, h.y, h.r, h.a0 - e, h.a0 + h.a1 + e); g.strokePath();
      return;
    }
    if (h.k === 'beam') {
      const l = hypot(h.x2 - h.x, h.y2 - h.y), w = (h.r + o) * 2;
      if (w <= 0) return;
      if (l < 0.5) { g.fillStyle(color, alpha); g.fillCircle(h.x, h.y, w / 2); return; }
      const c = ((h.x2 - h.x) / l) * o, s = ((h.y2 - h.y) / l) * o;
      if (h.w > 0) { // a flaring beam is a trapezium
        const nx = -(h.y2 - h.y) / l, ny = (h.x2 - h.x) / l, a = h.r + o, b = h.w + o;
        if (b <= 0) return;
        g.fillStyle(color, alpha);
        g.fillPoints([[h.x - c + nx * a, h.y - s + ny * a], [h.x2 + c + nx * b, h.y2 + s + ny * b], [h.x2 + c - nx * b, h.y2 + s - ny * b], [h.x - c - nx * a, h.y - s - ny * a]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
        return;
      }
      g.lineStyle(w, color, alpha); g.lineBetween(h.x - c, h.y - s, h.x2 + c, h.y2 + s);
      // Pieces of a trail are short: round joints keep it one ribbon.
      if (h.st === 'trail') { g.fillStyle(color, alpha); g.fillCircle(h.x2, h.y2, w / 2); g.fillCircle(h.x, h.y, w / 2); }
      return;
    }
    if (h.k === 'sector') {
      g.fillStyle(color, alpha);
      const r = h.r + o;
      if (r <= 0) return;
      g.slice(h.x, h.y, r, h.a0 - o / 60, h.a0 + h.a1 + o / 60, false); g.fillPath();
      return;
    }
    const hw = h.x2 + o, hh = h.y2 + o;
    if (hw <= 0 || hh <= 0) return;
    g.fillStyle(color, alpha);
    const c = Math.cos(h.a0), s = Math.sin(h.a0);
    if (Math.abs(s) < 0.01) { g.fillRect(h.x - hw, h.y - hh, hw * 2, hh * 2); return; }
    g.fillPoints([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => new Phaser.Math.Vector2(h.x + x * c - y * s, h.y + x * s + y * c)), true);
  }

  private dash(g: G, x1: number, y1: number, x2: number, y2: number, on = 5, off = 3.4) {
    const l = hypot(x2 - x1, y2 - y1), c = (x2 - x1) / (l || 1), s = (y2 - y1) / (l || 1);
    for (let d = 0; d < l; d += on + off) { const e = Math.min(l, d + on); g.lineBetween(x1 + c * d, y1 + s * d, x1 + c * e, y1 + s * e); }
  }
  private dashArc(g: G, x: number, y: number, r: number, a0: number, span: number, on = 5, off = 3.4) {
    if (r < 1) return;
    const n = Math.max(3, Math.round((span * r) / (on + off))), st = span / n, w = st * (on / (on + off));
    // A dash is a straight piece, never `g.arc`: Phaser draws every arc as a quad the size of the whole circle,
    // so the dashes of one big ring were hundreds of full-screen fills a frame. Dashes off the arena are skipped.
    const m = Math.max(1, Math.ceil((w * r) / 6));
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const a = a0 + i * st + (w * j) / m, b = a + w / m;
      const x1 = x + Math.cos(a) * r, y1 = y + Math.sin(a) * r, x2 = x + Math.cos(b) * r, y2 = y + Math.sin(b) * r;
      if ((x1 < -2 && x2 < -2) || (y1 < -2 && y2 < -2) || (x1 > W + 2 && x2 > W + 2) || (y1 > H + 2 && y2 > H + 2)) continue;
      g.lineBetween(x1, y1, x2, y2);
    }
  }
  /** The dashed "cut here" line around the exact area. */
  private cutLine(g: G, h: Haz) {
    if (h.k === 'circle') { this.dashArc(g, h.x, h.y, h.r, 0, TAU); return; }
    if (h.k === 'arc') {
      const full = h.a1 >= TAU - 0.01, a0 = h.a0, sp = full ? TAU : h.a1;
      if (sp <= 0) return;
      this.dashArc(g, h.x, h.y, h.r + h.w, a0, sp); this.dashArc(g, h.x, h.y, Math.max(1, h.r - h.w), a0, sp);
      if (!full) for (const a of [a0, a0 + sp]) { const c = Math.cos(a), s = Math.sin(a); g.lineBetween(h.x + c * (h.r - h.w), h.y + s * (h.r - h.w), h.x + c * (h.r + h.w), h.y + s * (h.r + h.w)); }
      return;
    }
    if (h.k === 'sector') {
      for (const a of [h.a0, h.a0 + h.a1]) this.dash(g, h.x, h.y, h.x + Math.cos(a) * h.r, h.y + Math.sin(a) * h.r);
      this.dashArc(g, h.x, h.y, h.r, h.a0, h.a1);
      return;
    }
    let pts: number[][];
    if (h.k === 'beam') {
      const l = hypot(h.x2 - h.x, h.y2 - h.y) || 1, nx = -(h.y2 - h.y) / l, ny = (h.x2 - h.x) / l, a = h.r, b = h.w > 0 ? h.w : h.r;
      this.dash(g, h.x + nx * a, h.y + ny * a, h.x2 + nx * b, h.y2 + ny * b); this.dash(g, h.x - nx * a, h.y - ny * a, h.x2 - nx * b, h.y2 - ny * b);
      return;
    }
    const c = Math.cos(h.a0), s = Math.sin(h.a0);
    pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [h.x + x * h.x2 * c - y * h.y2 * s, h.y + x * h.x2 * s + y * h.y2 * c]);
    pts.forEach((p, i) => { const q = pts[(i + 1) % 4]; this.dash(g, p[0], p[1], q[0], q[1]); });
  }

  /** The same hazard with its "thickness" scaled: the sheet that grows in a telegraph and shrinks at the end. */
  private scaled(h: Haz, k: number): Haz {
    if (h.k === 'beam') return { ...h, r: h.r * k, w: h.w * k };
    if (h.k === 'circle' || h.k === 'sector') return { ...h, r: h.r * k };
    if (h.k === 'arc') return { ...h, w: h.w * k };
    const long = Math.max(h.x2, h.y2) / Math.max(1, Math.min(h.x2, h.y2)) > 3.2;
    return { ...h, x2: long && h.x2 > h.y2 ? h.x2 : h.x2 * k, y2: long && h.y2 >= h.x2 ? h.y2 : h.y2 * k };
  }

  // ---------------------------------------------------------------- states
  private telegraph(h: Haz) {
    const g = this.tele, p = clamp01(h.p);
    if (h.st === 'bullet' || h.st === 'frag' || h.st === 'frozen') { this.shape(g, { ...h, r: h.r * p }, 0, PAL.hazDim); return; }
    if (h.st === 'path') { this.shape(g, h, 0, PAL.hazDim, 0.22 + 0.3 * p); return; }
    this.shape(g, h, 0, PAL.hazDeep, 0.5);
    this.shape(g, this.scaled(h, p), 0, PAL.hazDim, 0.45 + 0.35 * p);
    g.lineStyle(1, p > 0.88 ? PAL.hazHot : PAL.hazHi, 0.55 + 0.45 * p);
    this.cutLine(g, h);
    if (h.st === 'lane') this.chevrons(h, p);
  }
  private chevrons(h: Haz, p: number) {
    const l = hypot(h.x2 - h.x, h.y2 - h.y) || 1, c = (h.x2 - h.x) / l, s = (h.y2 - h.y) / l, g = this.tele, q = h.r * 0.42;
    g.lineStyle(2.4, PAL.hazHi, 0.4 + 0.6 * p);
    for (let d = 26; d < l - 8; d += 26) {
      const x = h.x + c * d, y = h.y + s * d;
      g.lineBetween(x - c * q - s * q, y - s * q + c * q, x, y); g.lineBetween(x - c * q + s * q, y - s * q - c * q, x, y);
    }
  }

  private sheet(h0: Haz, t: number) {
    // Gone before it turns into a hairline: danger is never a thin line.
    if (h0.s === Fade && h0.p > 0.7) return;
    const h = h0.s === Fade ? this.scaled(h0, 1 - h0.p) : h0, flash = h0.s === Live && h0.p < FLASH;
    if (h.st === 'piston') { this.piston(h0); return; }
    this.shape(this.shadow, h, EDGE * 0.6, SHADOW.color);
    this.shape(this.edge, h, EDGE, PAL.hazHot);
    const drain = h.drain;
    this.shape(this.fill, h, 0, flash ? PAL.hazHot : drain ? PAL.hazDim : PAL.haz);
    if (flash) return;
    if (drain && h.k === 'circle') { this.hatchCircle(h, t); }
    this.trim(h, t);
    if (h.st === 'collector') { const b = BOSS_ART.gc; this.sprites.put(pieceTex(this.s, 'boss-gc-body', () => b.body), h.x, h.y, Math.sin(t * 5) * 0.12, h.r / 28); }
  }

  private hatchCircle(h: Haz, t: number) {
    const g = this.detail, r = h.r - 1, st = 8;
    g.lineStyle(3, PAL.hazDeep, 0.85);
    for (let d = -r + ((t * 6) % st); d < r; d += st) {
      const q = Math.sqrt(Math.max(0, r * r - d * d)) - 1.2, k = Math.SQRT1_2;
      if (q > 1) g.lineBetween(h.x + d * k - q * k, h.y + d * k + q * k, h.x + d * k + q * k, h.y + d * k - q * k);
    }
  }

  /** The second tone: one lighter (or darker) sheet on top. Nothing more. */
  private trim(h: Haz, t: number) {
    const g = this.detail;
    switch (h.st) {
      case 'frozen': g.fillStyle(PAL.hazHot, 1); g.fillRect(h.x - 2, h.y - 2.2, 1.4, 4.4); g.fillRect(h.x + 0.6, h.y - 2.2, 1.4, 4.4); return;
      case 'bullet': case 'frag': case 'tail': case 'trail': case 'bar': case 'stalker': case 'collector': case 'core': return;
      case 'worm': { const a = Number(h.v); g.fillStyle(PAL.hazHot, 1); g.fillTriangle(h.x + Math.cos(a) * h.r * 0.75, h.y + Math.sin(a) * h.r * 0.75, h.x + Math.cos(a + 2.3) * h.r * 0.5, h.y + Math.sin(a + 2.3) * h.r * 0.5, h.x + Math.cos(a - 2.3) * h.r * 0.5, h.y + Math.sin(a - 2.3) * h.r * 0.5); return; }
      case 'node': this.shape(g, { ...h, r: h.r * 0.45 }, 0, PAL.hazHot); return;
      case 'fire': { // brick wall
        g.lineStyle(1.1, PAL.hazDeep, 0.75);
        const vert = h.x2 < h.y2;
        if (vert) { g.lineBetween(h.x, h.y - h.y2, h.x, h.y + h.y2); for (let q = -h.y2 + 7, i = 0; q < h.y2; q += 7, i++) g.lineBetween(i % 2 ? h.x - h.x2 : h.x, h.y + q, i % 2 ? h.x : h.x + h.x2, h.y + q); }
        else { g.lineBetween(h.x - h.x2, h.y, h.x + h.x2, h.y); for (let q = -h.x2 + 7, i = 0; q < h.x2; q += 7, i++) g.lineBetween(h.x + q, i % 2 ? h.y - h.y2 : h.y, h.x + q, i % 2 ? h.y : h.y + h.y2); }
        return;
      }
      case 'brush': { // a fringe, like a broom
        g.lineStyle(1.6, PAL.hazDeep, 0.6);
        // The bristles stand on the arena, not on the piece: an opening that sways uncovers them, it does not drag them along.
        const vert = h.x2 < h.y2, n = vert ? h.y2 : h.x2, w = vert ? h.x2 : h.y2, c = vert ? h.y : h.x;
        for (let q = Math.ceil((c - n - 2) / 5) * 5 + 3; q < c + n - 1; q += 5) vert ? g.lineBetween(h.x - w, q, h.x + w * 0.3, q) : g.lineBetween(q, h.y - w, q, h.y + w * 0.3);
        return;
      }
      case 'spike': {
        const vert = h.x2 < h.y2, n = vert ? h.y2 : h.x2, d = h.v === 0 || h.v === 1 ? 1 : -1;
        g.fillStyle(PAL.haz, 1);
        for (let q = -n + 6; q < n - 4; q += 12) vert ? g.fillTriangle(h.x + h.x2 * d, h.y + q - 6, h.x + h.x2 * d, h.y + q + 6, h.x + (h.x2 + 6) * d, h.y + q) : g.fillTriangle(h.x + q - 6, h.y + h.y2 * d, h.x + q + 6, h.y + h.y2 * d, h.x + q, h.y + (h.y2 + 6) * d);
        return;
      }
    }
    if (h.drain || h.k === 'circle' || h.k === 'sector') return;
    // Thickness of the sheet: a darker strip along the lower right side. Light always comes from the top left.
    if (h.k === 'arc') { if (h.w > 4) this.shape(g, { ...h, r: h.r - h.w * 0.62, w: h.w * 0.38 }, 0, PAL.hazDim); return; }
    if (h.k === 'beam') {
      const l = hypot(h.x2 - h.x, h.y2 - h.y) || 1;
      let nx = -(h.y2 - h.y) / l, ny = (h.x2 - h.x) / l;
      if (nx * 0.55 + ny < 0) { nx = -nx; ny = -ny; }
      const o = h.r * 0.68, o2 = (h.w > 0 ? h.w : h.r) * 0.68;
      this.shape(g, { ...h, x: h.x + nx * o, y: h.y + ny * o, x2: h.x2 + nx * o2, y2: h.y2 + ny * o2, r: h.r * 0.32, w: h.w * 0.32 }, 0, PAL.hazDim);
      return;
    }
    if (Math.abs(Math.sin(h.a0)) > 0.01) return;
    const d = Math.min(5, Math.min(h.x2, h.y2) * 0.36);
    g.fillStyle(PAL.hazDim, 1);
    if (h.y2 >= h.x2) g.fillRect(h.x + h.x2 - d, h.y - h.y2, d, h.y2 * 2); else g.fillRect(h.x - h.x2, h.y + h.y2 - d, h.x2 * 2, d);
    void t;
  }

  private piston(h: Haz) {
    const side = Number(h.v), vert = side === 1 || side === 3, k = h.s === Fade ? 1 - h.p : 1;
    const w = Math.round((vert ? h.x2 : h.y2) * 2), d = (vert ? h.y2 : h.x2) * 2;
    if (d < 4) return;
    const shaft: Haz = { ...h, x2: vert ? h.x2 * 0.5 : h.x2, y2: vert ? h.y2 : h.y2 * 0.5, st: 'bar' };
    this.shape(this.shadow, shaft, 0, SHADOW.color); this.shape(this.edge, shaft, EDGE, PAL.hazHot); this.shape(this.fill, shaft, 0, PAL.hazDim);
    const off = d / 2 - 11;
    const [dx, dy, a] = side === 1 ? [0, off, 0] : side === 3 ? [0, -off, Math.PI] : side === 0 ? [off, 0, -Math.PI / 2] : [-off, 0, Math.PI / 2];
    this.sprites.put(pieceTex(this.s, 'piston-' + w, () => piston(w)), h.x + dx, h.y + dy, a, 1, k < 0.15 ? 0 : 1);
  }

  /** Hazards that are whole stickers. Returns false when the generic look should be used. */
  private sticker(h: Haz): boolean {
    // Not live yet: a smaller, darker piece lying flat. Paper is never transparent.
    const tele = h.s === Tele, k = h.s === Fade ? Math.max(0.01, 1 - h.p) : tele ? 0.45 + 0.5 * h.p : 1, lift = tele ? 0 : 1, v = Number(h.v || 0), s = this.s;
    switch (h.st) {
      case 'missile': this.sprites.put(pieceTex(s, 'plane', plane), h.x, h.y, v, (h.r / 5.6) * k, 1, lift).setTint(tele ? 0x8c5f74 : 0xffffff); return true;
      case 'cursor': this.sprites.put(pieceTex(s, 'cursor', cursor), h.x, h.y, v + Math.PI * 0.75, k, 1, lift).setTint(tele ? 0x8c5f74 : 0xffffff); return true;
      case 'blade': { const r = Math.round(h.r); this.sprites.put(pieceTex(s, 'star-' + r, () => shuriken(r + 2)), h.x, h.y, v, k, 1, lift).setTint(tele ? 0x8c5f74 : 0xffffff); return true; }
      case 'logo': { const r = Math.round(h.r); this.sprites.put(pieceTex(s, `logo-${v % 4}-${r}`, () => logo(v % 4, r)), h.x, h.y, 0, k, 1, lift).setTint(tele ? 0x8c5f74 : 0xffffff); return true; }
    }
    if (h.s === Tele) return false;
    const w = Math.round(h.x2 * 2), q = Math.round(h.y2 * 2);
    if (h.k === 'circle') { const r = Math.round(h.r * 1.8); this.sprites.put(pieceTex(s, `blocks-${r}x${r}-${v % 4}`, () => blocks(r, r, v % 4)), h.x, h.y, 0, k); return true; }
    if (h.st === 'word') this.sprites.put(pieceTex(s, 'word-' + h.v, () => word(String(h.v), w, q)), h.x, h.y, 0, k);
    else if (h.st === 'banner') this.sprites.put(pieceTex(s, `banner-${w}x${q}-${v % 4}`, () => banner(w, q, v % 4)), h.x, h.y, 0, k);
    else if (h.st === 'popup') this.sprites.put(pieceTex(s, `popup-${w}x${q}-${v % 8}`, () => popup(w, q, v % 8)), h.x, h.y, 0, k);
    else this.sprites.put(pieceTex(s, `blocks-${w}x${q}-${v % 4}`, () => blocks(w, q, v % 4)), h.x, h.y, 0, k);
    return true;
  }

  // ---------------------------------------------------------------- areas with holes
  private paintAreas(list: Haz[], t: number) {
    const c = this.areas.getContext(), k = this.k;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W * k, H * k);
    for (const h of list) {
      const sheet = this.scratch();
      sheet.setTransform(1, 0, 0, 1, 0, 0);
      sheet.clearRect(0, 0, W * k, H * k);
      sheet.setTransform(k, 0, 0, k, 0, 0);
      const pie = (r: number) => { sheet.beginPath(); sheet.moveTo(h.x, h.y); sheet.arc(h.x, h.y, r, h.a0, h.a0 + h.a1); sheet.closePath(); };
      const holes = (grow: number) => { sheet.globalCompositeOperation = 'destination-out'; sheet.fillStyle = '#000'; for (const q of h.safe!) { sheet.beginPath(); sheet.arc(q.x, q.y, q.r + grow, 0, TAU); sheet.fill(); } sheet.globalCompositeOperation = 'source-over'; };
      const p = clamp01(h.p), out = h.k === 'outside';
      if (h.s === Tele) {
        sheet.fillStyle = css(PAL.hazDim) + '88';
        if (out) { sheet.fillRect(0, 0, W, H); holes((1 - p) * 190); } else { pie(p * 420); sheet.fill(); }
        sheet.globalCompositeOperation = 'destination-over';
        sheet.fillStyle = css(PAL.hazDeep) + '80';
        if (out) sheet.fillRect(0, 0, W, H); else { pie(600); sheet.fill(); }
        sheet.globalCompositeOperation = 'source-over';
        if (out) holes(0);
      } else {
        const hard = !h.drain, a = h.s === Fade ? 1 - p : 1;
        sheet.globalAlpha = a;
        if (hard) sheet.fillStyle = h.s === Live && h.p < FLASH ? css(PAL.hazHot) : css(PAL.haz);
        else { this.hatch.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, (t * 5) % 14, 0])); sheet.fillStyle = this.hatch; }
        if (out) { sheet.fillRect(0, 0, W, H); holes(0); } else { pie(600); sheet.fill(); }
        sheet.globalAlpha = 1;
      }
      // Safe ground is bordered by a white cut line; the dangerous sheet throws a shadow into the hole.
      sheet.setLineDash([7, 5]); sheet.lineDashOffset = -t * 6; sheet.lineWidth = 1.8; sheet.strokeStyle = h.s === Fade ? 'transparent' : '#fff';
      if (out) for (const q of h.safe!) { sheet.beginPath(); sheet.arc(q.x, q.y, q.r, 0, TAU); sheet.stroke(); }
      else { sheet.beginPath(); for (const a of [h.a0, h.a0 + h.a1]) { sheet.moveTo(h.x, h.y); sheet.lineTo(h.x + Math.cos(a) * 600, h.y + Math.sin(a) * 600); } sheet.stroke(); }
      sheet.setLineDash([]);
      c.drawImage(sheet.canvas, 0, 0);
    }
    this.areas.refresh();
  }
  private scr: CanvasRenderingContext2D | null = null;
  private scratch() {
    if (!this.scr) { const q = document.createElement('canvas'); q.width = W * this.k; q.height = H * this.k; this.scr = q.getContext('2d')!; }
    return this.scr;
  }

  // ---------------------------------------------------------------- harmless marks
  private deco(d: Deco, t: number, colorOf: (pid: string) => number) {
    const g = this.tele;
    switch (d.k) {
      case 'dots':
        g.fillStyle(PAL.white, 0.2 + 0.4 * d.p);
        for (let i = 0; i < d.pts!.length; i += 2) g.fillCircle(d.pts![i], d.pts![i + 1], 1.1);
        return;
      case 'line': g.lineStyle(1.4, PAL.hazHi, 0.4 + 0.5 * d.p); this.dash(g, d.x, d.y, d.x2, d.y2, 6, 5); return;
      case 'reticle': {
        // Corner marks in the target's own colour: "this one is for you".
        const q = this.detail, r = d.r, e = Math.max(4, r * 0.45);
        q.lineStyle(1.8, d.pid ? PLAYER_COLORS[colorOf(d.pid)].main : PAL.hazHot, 1);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = d.x + sx * r, y = d.y + sy * r; q.lineBetween(x - sx * e, y, x + sx * 0.9, y); q.lineBetween(x, y, x, y - sy * e); }
        return;
      }
      case 'flow': {
        // An arrow of a force is carried by it and has no motion of its own; the others ("it comes from here") tick in place.
        const a = Math.atan2(d.y2, d.x2), c = Math.cos(a), s = Math.sin(a), q = 5, m = d.v === 'carried' ? 0 : ((t * 1.4) % 1) * 8;
        g.lineStyle(2.4, d.r >= 2 ? PAL.grey : PAL.hazDim, 0.3 + 0.5 * d.p);
        for (const o of d.r >= 2 ? [0, 8] : [0]) { const x = d.x + c * (m + o), y = d.y + s * (m + o); g.lineBetween(x - c * q - s * q, y - s * q + c * q, x, y); g.lineBetween(x - c * q + s * q, y - s * q - c * q, x, y); }
        return;
      }
      case 'pull': {
        // Gravity with a source: its rings ride on it. x2 = how far it has travelled along the radius, y2 = px it turns for every such px,
        // v = how far it has turned when it only turns. A field that turns shows arcs instead of whole rings.
        const m = pullMap(d.r), turned = Number(d.v || 0), spin = d.y2;
        for (let j = 0; j < m.n; j++) {
          const q0 = ((j + 0.5) / m.n) * m.len, lap = Math.floor((q0 + d.x2) / m.len), q = q0 + d.x2 - lap * m.len, R = m.at(q);
          const a = d.p * clamp01(Math.min(q, m.len - q) / (m.len * RINGS.fade));
          if (a < 0.02) continue;
          g.lineStyle(2, PAL.ink3, a * 0.9);
          if (!spin && !turned) { g.strokeCircle(d.x, d.y, R); continue; }
          // Turning: as fast as a car there is turned. A ring that also moves in has turned by spin * ln(R / where it started this lap).
          const from = lap === 0 ? m.at(q0) : d.x2 < 0 ? m.out : m.in;
          const th = j * 2.4 + lap * 1.9 + (turned ? (turned * fieldGain(R, d.r)) / R : spin * Math.log(R / from));
          for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(d.x, d.y, R, th + (i * TAU) / 3, th + (i * TAU) / 3 + 1.1); g.strokePath(); }
        }
        return;
      }
      case 'swirl': { // which way something is about to turn (beams, the radar): v = the direction
        const dir = Number(d.v || 0);
        g.lineStyle(2, d.x2 < 0 ? PAL.ink3 : PAL.hazHi, 0.9);
        for (let i = 0; i < 3; i++) { const a = t * 2 * dir + (i * TAU) / 3; g.beginPath(); g.arc(d.x, d.y, d.r * (d.x2 < 0 ? 0.35 + i * 0.28 : 1), a, a + 1.1); g.strokePath(); }
        return;
      }
      case 'window': { const w = Math.round(d.x2), h = Math.round(d.y2), v = Number(d.v) % 8; this.sprites.put(pieceTex(this.s, `popup-${w}x${h}-${v}`, () => popup(w, h, v)), d.x, d.y, 0, Math.max(0.01, 0.85 + 0.15 * d.p) * (d.p < 0.05 ? 0.01 : 1), 1, 1.4); return; }
      case 'marquee': // only the moving disk block needs a mark: selections already have their cut line
        if (d.v === 'block') { g.lineStyle(1.2, PAL.hazHi, 0.7); const x = d.x, y = d.y, w = d.x2, h = d.y2; this.dash(g, x, y, x + w, y); this.dash(g, x + w, y, x + w, y + h); this.dash(g, x + w, y + h, x, y + h); this.dash(g, x, y + h, x, y); }
        return;
      case 'port': { // p: 1 open, 0.5 closing soon, 0 opening soon
        const q = this.detail, blink = d.p === 1 ? 1 : Math.floor(t * 8) % 2 ? 1 : 0.25;
        q.lineStyle(1.8, PAL.white, blink);
        const x = d.x - d.x2 - 2, y = d.y - d.y2, w = d.x2 * 2 + 4, h = d.y2 * 2;
        this.dash(q, x, y, x + w, y); this.dash(q, x, y + h, x + w, y + h); this.dash(q, x, y, x, y + h); this.dash(q, x + w, y, x + w, y + h);
        return;
      }
      case 'lob': {
        const z = Math.sin(d.p * Math.PI);
        this.shadow.fillStyle(SHADOW.color, 1); this.shadow.fillCircle(d.x, d.y + 4 + z * 18, 5);
        const h = { k: 'circle', x: d.x, y: d.y, r: 6 + z * 3, st: 'bullet' } as Haz;
        this.shape(this.edge, h, EDGE, PAL.hazHot); this.shape(this.fill, h, 0, PAL.haz);
        return;
      }
      case 'ctx': {
        // The window fills with lines of text from the outside.
        if (d.x < 2) return;
        g.fillStyle(PAL.hazDeep, 0.9);
        g.fillRect(0, 0, W, d.y); g.fillRect(0, H - d.y, W, d.y); g.fillRect(0, d.y, d.x, H - d.y * 2); g.fillRect(W - d.x, d.y, d.x, H - d.y * 2);
        for (let y = 5; y < H - 4; y += 9) {
          const inside = y > d.y - 5 && y < H - d.y + 1;
          let x = 5 + ((y * 13) % 9);
          while (x < W - 8) {
            const w = 12 + ((x * 7 + y * 31) % 34), e = Math.min(x + w, W - 5);
            g.fillStyle(PAL.hazDim, 0.8);
            if (!inside || e < d.x - 4 || x > W - d.x + 4) g.fillRect(x, y, e - x, 3.4);
            x += w + 6;
          }
        }
        g.lineStyle(2, PAL.hazHot, 1); g.strokeRect(d.x, d.y, W - d.x * 2, H - d.y * 2);
        return;
      }
    }
  }
}
