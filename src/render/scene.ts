import Phaser from 'phaser';
import { ARENA } from '../config/game';
import { PAL, PLAYER_COLORS } from '../config/palette';
import { SKIN_DEFAULT, type SkinId } from '../config/skins';
import { TAU, clamp, clamp01, hypot, lerp } from '../core/math';
import type { BossId } from '../core/types';
import type { Client, GameEvent } from '../sim/client';
import { FLAG } from '../net/messages';
import { Fx } from './fx';
import { HazardPainter } from './hazards';
import { BOSS_ART, BOSS_SIZE, GEMINI_ALT, drawFloor, drawWallpaper, drawWindow, virusPieces, type BossPieces, type VirusPieces } from './paper';
import { SHADOW, SpritePool, pieceTex, res } from './raster';

/** All layout values are game units; `px` = CSS pixels per unit. */
export interface Layout { px: number; w: number; h: number; ax: number; ay: number; title: number }
export const TITLE_H = 18;
/** What must fit on the screen: the window, the desktop strip around it (viruses slide out there) and the player cards below. */
const TOP = 9, BOTTOM = 36, SIDE = 34;
const MIN_W = ARENA.w + SIDE * 2, MIN_H = TOP + TITLE_H + ARENA.h + BOTTOM;
/** How far the eyes sit from the centre towards the front, game units. */
const EYES_FORWARD = 3;
/** CSS pixels on the right that belong to the attack lab panel. */
export const reserved = { right: 0 };

export function computeLayout(): Layout {
  const room = window.innerWidth - reserved.right, px = Math.max(1, Math.min(room / MIN_W, window.innerHeight / MIN_H));
  const h = window.innerHeight / px, w = window.innerWidth / px, dpr = window.devicePixelRatio || 1;
  // The arena starts on a whole device pixel: crisp window edges.
  const snap = (v: number) => Math.round(v * px * dpr) / (px * dpr);
  return { px, w, h, ax: snap((room / px - ARENA.w) / 2), ay: snap(TOP + TITLE_H + (h - MIN_H) * 0.35), title: TITLE_H };
}

interface Ghost { x: number; y: number; born: number; color: number; skin: SkinId; bits: { x: number; y: number; ox: number; oy: number; a: number; k: number }[] }
interface Torn { x: number; y: number; key: [string, string]; t: number; tilt: number }
interface Look { blink: number; pop: number; hurt: number; trail: { x: number; y: number }[] }

export class GameScene extends Phaser.Scene {
  client: Client | null = null;
  fx = new Fx();
  layout!: Layout;
  onTick: (dt: number) => void = () => {};
  onLayout: (l: Layout) => void = () => {};

  private world!: Phaser.Cameras.Scene2D.Camera;
  /** Draws viruses and scraps; reaches past the window edge onto the desktop. */
  private over!: Phaser.Cameras.Scene2D.Camera;
  private desk!: Phaser.GameObjects.Layer;
  private arena!: Phaser.GameObjects.Layer;
  private outer!: Phaser.GameObjects.Layer;
  private ground!: Phaser.GameObjects.Graphics;
  private under!: Phaser.GameObjects.Graphics;
  private carFx!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private painter!: HazardPainter;
  private hazSprites!: SpritePool;
  private bossSprites!: SpritePool;
  private virusSprites!: SpritePool;
  private nightTex!: Phaser.Textures.CanvasTexture;
  private nightImage!: Phaser.GameObjects.Image;
  private bossLayer!: Phaser.GameObjects.Layer;
  private hazSpriteLayer!: Phaser.GameObjects.Layer;
  private night = false;
  private mode: 'menu' | 'game' | '' = '';
  private ghosts = new Map<string, Ghost>();
  private looks = new Map<string, Look>();
  private torn: Torn[] = [];
  private windup = 0;
  private bossSeen = 0;
  private bossDead = false;
  private jolt = 0;
  /** The boss swells for a moment when it pushes somebody away. */
  private shoved = { body: 0, t: 0 };
  private rings: { body: number; color: number; t: number }[] = [];
  private viruses = new Map<string, VirusPieces>();

  constructor() { super('game'); }

  create() {
    this.desk = this.add.layer();
    this.arena = this.add.layer();
    this.outer = this.add.layer();
    const mk = (l: Phaser.GameObjects.Layer) => { const g = this.make.graphics({}, false); l.add(g); return g; };
    const sub = (l: Phaser.GameObjects.Layer) => { const q = this.add.layer(); l.add(q); return q; };
    this.world = this.cameras.add(0, 0, 10, 10, false, 'world').setOrigin(0);
    this.over = this.cameras.add(0, 0, 10, 10, false, 'over').setOrigin(0);
    this.world.ignore([this.desk, this.outer]);
    this.over.ignore([this.desk, this.arena]);
    this.cameras.main.setOrigin(0).ignore([this.arena, this.outer]);

    const floor = this.textures.createCanvas('floor', ARENA.w * res, ARENA.h * res)!;
    floor.getContext().scale(res, res);
    drawFloor(floor.getContext(), ARENA.w, ARENA.h); floor.refresh();
    this.arena.add(this.make.image({ key: 'floor', add: false }).setOrigin(0).setScale(1 / res));

    this.ground = mk(this.arena);
    const tele = this.make.graphics({}, false), shadow = this.make.graphics({ cleanAlpha: true } as any, false).setAlpha(SHADOW.alpha);
    const edge = this.make.graphics({}, false), fill = this.make.graphics({}, false), detail = this.make.graphics({}, false);
    this.hazSpriteLayer = this.add.layer();
    this.hazSprites = new SpritePool(this, this.hazSpriteLayer);
    this.painter = new HazardPainter(this, tele, shadow, edge, fill, detail, this.hazSprites);
    this.bossLayer = this.add.layer();
    this.bossSprites = new SpritePool(this, this.bossLayer);
    this.nightTex = this.textures.createCanvas('night', ARENA.w * 2, ARENA.h * 2)!;
    this.nightImage = this.make.image({ key: 'night', add: false }).setOrigin(0).setScale(0.5).setVisible(false);
    this.order();

    this.under = mk(this.outer);
    this.virusSprites = new SpritePool(this, sub(this.outer));
    this.carFx = mk(this.outer);
    this.top = mk(this.outer);

    this.relayout();
    let pending = 0;
    addEventListener('resize', () => { clearTimeout(pending); pending = window.setTimeout(() => this.relayout(), 60); });
  }

  /** Stacking of the arena. In the dark a black sheet covers floor and boss, while everything dangerous lies on top of it. */
  private order() {
    const p = this.painter, haz = [p.areaImage, p.tele, p.shadow, p.edge, p.fill, p.detail];
    const list = this.night ? [this.bossLayer, this.nightImage, ...haz, this.hazSpriteLayer] : [...haz, this.bossLayer, this.nightImage, this.hazSpriteLayer];
    for (const o of list) { this.arena.remove(o); this.arena.add(o); }
  }

  relayout() {
    if (!this.painter) return; // not created yet: create() does the first layout itself
    const l = (this.layout = computeLayout()), dpr = window.devicePixelRatio || 1, z = l.px * dpr;
    const cw = Math.ceil(window.innerWidth * dpr), ch = Math.ceil(window.innerHeight * dpr);
    this.scale.setZoom(1 / dpr);
    this.scale.resize(cw, ch);
    this.cameras.main.setViewport(0, 0, cw, ch);
    this.world.setViewport(Math.round(l.ax * z), Math.round(l.ay * z), Math.round(ARENA.w * z), Math.round(ARENA.h * z)).setZoom(z);
    const o = ARENA.out + 14, x0 = Math.max(0, l.ax - o), y0 = Math.max(0, l.ay - o);
    this.overAt = { x: x0 - l.ax, y: y0 - l.ay };
    this.over.setViewport(x0 * z, y0 * z, (Math.min(l.w, l.ax + ARENA.w + o) - x0) * z, (Math.min(l.h, l.ay + ARENA.h + o) - y0) * z).setZoom(z);
    this.mode = '';
    this.setMode(this.playing ? 'game' : 'menu');
    this.onLayout(l);
  }
  private overAt = { x: 0, y: 0 };
  private get playing() { const c = this.client; return !!c && c.phase !== 'lobby' && c.roster.length > 0; }

  /** The desktop: a calm one behind menus, the full one with the window during a run. */
  private setMode(m: 'menu' | 'game') {
    if (m === this.mode) return;
    this.mode = m;
    const l = this.layout, dpr = window.devicePixelRatio || 1, z = l.px * dpr, cw = this.scale.width, ch = this.scale.height;
    this.desk.removeAll(true);
    for (const k of ['wall', 'win']) if (this.textures.exists(k)) this.textures.remove(k);
    const wall = this.textures.createCanvas('wall', cw, ch)!, c = wall.getContext();
    c.scale(z, z);
    drawWallpaper(c, l.w, l.h, m, { x: l.ax - 6, y: l.ay - l.title - 6, w: ARENA.w + 12, h: ARENA.h + l.title + 12 });
    wall.refresh();
    this.desk.add(this.make.image({ key: 'wall', add: false }).setOrigin(0));
    this.world.setVisible(m === 'game');
    this.over.setVisible(m === 'game');
    if (m === 'menu') return;
    const win = this.textures.createCanvas('win', Math.ceil((ARENA.w + 8) * z), Math.ceil((ARENA.h + l.title + 8) * z))!, w = win.getContext();
    w.scale(z, z);
    drawWindow(w, ARENA.w, ARENA.h, l.title); win.refresh();
    this.desk.add(this.make.image({ key: 'win', add: false }).setOrigin(0).setPosition(Math.round((l.ax - 4) * z), Math.round((l.ay - l.title - 2) * z)));
  }

  override update(_t: number, delta: number) {
    this.onTick(delta / 1000);
    this.draw(Math.min(0.1, delta / 1000));
  }

  // ---------------------------------------------------------------- events
  private colorOf = (id: string) => this.client?.roster.find((p) => p.id === id)?.color ?? 0;
  private look(id: string): Look {
    let q = this.looks.get(id);
    if (!q) { q = { blink: 2 + Math.random() * 3, pop: 0, hurt: 0, trail: [] }; this.looks.set(id, q); }
    return q;
  }

  event(e: GameEvent) {
    const fx = this.fx, now = this.client?.now ?? 0, me = this.client?.selfId ?? '';
    switch (e.e) {
      case 'attack': this.windup = 0.3; break;
      case 'strike': fx.shake(e.big ? 0.45 : 0.28); break;
      case 'hit': fx.shake(0.75); if (!e.shield) fx.tear(e.x, e.y, 5, 90, [PLAYER_COLORS[this.colorOf(me)].main, PLAYER_COLORS[this.colorOf(me)].dark]); this.look(me).pop = 1; if (!e.shield) this.look(me).hurt = 1.2; break;
      case 'remoteHit': fx.tear(e.x, e.y, 4, 80, [PLAYER_COLORS[this.colorOf(e.id)].main]); this.look(e.id).pop = 1; this.look(e.id).hurt = 1.2; break;
      case 'bump': fx.shake(Math.min(0.35, e.power / 400)); this.look(me).pop = 0.7; break;
      case 'shove': this.shoved = { body: e.body, t: 0.4 }; break;
      case 'lap': this.rings.push({ body: e.body, color: PLAYER_COLORS[this.colorOf(e.id)].main, t: 0 }); break;
      case 'wall': fx.shake(Math.min(0.25, e.power / 600)); break;
      case 'boost': this.look(e.id).pop = 0.9; break;
      case 'ability': this.look(me).pop = 1; break;
      case 'clear': {
        // A wiped screen: the red sheets are torn where they were.
        if (!e.by) break;
        const red = this.client!.frame.haz, step = Math.max(1, Math.ceil(red.length / 14));
        fx.shake(0.6);
        for (let i = 0; i < red.length; i += step) { const h = red[i], beam = h.k === 'beam'; fx.tear(clamp(beam ? (h.x + h.x2) / 2 : h.x, 0, ARENA.w), clamp(beam ? (h.y + h.y2) / 2 : h.y, 0, ARENA.h), 5, 110, [PAL.haz, PAL.hazDeep], 5); }
        break;
      }
      case 'phase': fx.shake(0.7); this.jolt = 1; for (let i = 0; i < this.client!.bodies; i++) { const b = this.client!.bossAt(i, now); fx.tear(b.x + 12, b.y + 12, 6, 80, [this.art(i).accent, PAL.white], 5); } break;
      case 'run':
        if (e.phase === 'intro') { this.bossSeen = now; this.bossDead = false; this.torn = []; this.ghosts.clear(); }
        if (e.phase === 'outro') this.tearBoss();
        if (e.phase === 'over') this.bossDead = false;
        if (e.phase === 'lobby') this.ghosts.clear();
        break;
      case 'dead': this.crumble(e.id, e.x, e.y, now); fx.shake(0.75); break;
      case 'alive': this.ghosts.delete(e.id); this.look(e.id).pop = 1; break;
      case 'out': this.ghosts.delete(e.id); break;
    }
  }

  private crumble(id: string, x: number, y: number, now: number) {
    const color = this.colorOf(id), skin = this.client?.roster.find((p) => p.id === id)?.skin ?? SKIN_DEFAULT, bits = this.virus(color, skin).scraps.map((s) => {
      const a = Math.atan2(s.y, s.x) + (Math.random() - 0.5) * 0.9, d = 9 + Math.random() * 12;
      return { x: s.x, y: s.y, ox: Math.cos(a) * d, oy: Math.sin(a) * d * 0.85, a: (Math.random() - 0.5) * 3, k: Math.random() };
    });
    this.ghosts.set(id, { x, y, born: now, color, skin, bits });
  }
  private virus(color: number, skin: SkinId) { const k = color + skin; let v = this.viruses.get(k); if (!v) { v = virusPieces(color, skin); this.viruses.set(k, v); } return v; }

  // ---------------------------------------------------------------- boss
  private art(i: number): BossPieces { const id = this.client!.boss!.id; return id === 'gemini' && i === 1 ? GEMINI_ALT : BOSS_ART[id as BossId]; }
  private bossTex(i: number, part: 'body' | 'glyph' | 'worn' | 'fold' | 'torn0' | 'torn1') {
    const a = this.art(i), id = this.client!.boss!.id + (this.client!.boss!.id === 'gemini' && i === 1 ? '2' : '');
    return pieceTex(this, `boss-${id}-${part}`, () => (part === 'torn0' ? a.torn[0] : part === 'torn1' ? a.torn[1] : a[part]!));
  }
  /** Defeat: the sticker is torn and the halves fall off the screen. */
  private tearBoss() {
    const c = this.client!;
    this.bossDead = true;
    this.fx.shake(1);
    for (let i = 0; i < c.bodies; i++) {
      const b = c.bossAt(i, c.now);
      this.torn.push({ x: b.x, y: b.y, key: [this.bossTex(i, 'torn0'), this.bossTex(i, 'torn1')], t: 0, tilt: 0 });
      this.fx.tear(b.x, b.y, 12, 130, [this.art(i).accent, PAL.white, this.art(i).accent], 7);
    }
  }
  private drawBoss(c: Client, t: number, dt: number) {
    const s = this.bossSprites, now = c.now;
    this.jolt = Math.max(0, this.jolt - dt * 2.5);
    this.windup = Math.max(0, this.windup - dt);
    this.shoved.t = Math.max(0, this.shoved.t - dt);
    for (const q of this.torn) {
      q.t += dt;
      for (const side of [0, 1]) { const d = side ? 1 : -1, k = q.t; s.put(q.key[side], q.x + d * (3 + k * 46), q.y - 34 * k + 150 * k * k, d * k * 1.5, 1, 1, 1.4); }
    }
    this.torn = this.torn.filter((q) => q.t < 1.6);
    if (!c.boss || this.bossDead || c.phase === 'over' || c.phase === 'upgrade' || c.phase === 'outro') return;
    for (let i = 0; i < c.bodies; i++) {
      const p = c.bossAt(i, now), a = this.art(i), rage = 1 - c.bossHp / c.boss.hpMax;
      const wind = this.windup > 0 ? Math.sin((1 - this.windup / 0.3) * Math.PI) : 0;
      let scale = 1 + wind * 0.13, tilt = Math.sin(t * 1.3 + i * 2) * 0.06 + wind * 0.1 + Math.sin(t * 40) * 0.12 * this.jolt, lift = 1.5 + Math.sin(t * 1.9 + i) * 0.5 + wind * 1.5, alpha = 1;
      const y = p.y + Math.sin(t * 1.9 + i) * 0.8;
      if (c.phase === 'intro') {
        // Slapped onto the window like a sticker.
        const u = clamp01((now - this.bossSeen - 0.45 - i * 0.15) / 0.28);
        if (u <= 0) continue;
        const k = 1 - (1 - u) ** 3, settle = clamp01((now - this.bossSeen - 0.73 - i * 0.15) / 0.5);
        scale = lerp(2.1, 1, k) - Math.sin(settle * Math.PI) * 0.07; tilt += (1 - k) * -0.6; lift = lerp(9, 1.5, k); alpha = Math.min(1, u * 4);
      }
      if (this.shoved.t > 0 && this.shoved.body === i) scale += Math.sin((1 - this.shoved.t / 0.4) * Math.PI) * 0.08;
      if (c.phaseIdx >= 2) {
        const gap = 1.6 + Math.sin(t * 6) * 0.5 + rage * 1.2;
        for (const side of [0, 1]) { const d = side ? 1 : -1; s.put(this.bossTex(i, side ? 'torn1' : 'torn0'), p.x + d * gap, y + d * 0.8, tilt + d * (0.05 + Math.sin(t * 5) * 0.02), scale, alpha, lift); }
        continue;
      }
      const worn = c.phaseIdx === 1;
      s.put(this.bossTex(i, worn ? 'worn' : 'body'), p.x, y, tilt, scale, alpha, lift);
      if (a.glyph) s.put(this.bossTex(i, 'glyph'), p.x, y, tilt + t * a.spin * (1 + rage), scale * (1 + Math.sin(t * 2.4) * 0.015), alpha, 0);
      if (worn) s.put(this.bossTex(i, 'fold'), p.x, y, tilt, scale, alpha, 0.5);
    }
  }

  // ---------------------------------------------------------------- frame
  private draw(dt: number) {
    const c = this.client, fx = this.fx, t = this.time.now / 1000, p = this.painter;
    for (const g of [this.ground, p.tele, p.shadow, p.edge, p.fill, p.detail, this.under, this.carFx, this.top]) g.clear();
    const pools = [this.hazSprites, this.bossSprites, this.virusSprites];
    for (const q of pools) q.begin();
    fx.update(dt);
    this.setMode(this.playing ? 'game' : 'menu');
    if (this.playing) {
      this.world.setScroll(fx.shakeX, fx.shakeY);
      this.over.setScroll(this.overAt.x + fx.shakeX, this.overAt.y + fx.shakeY);
      const night = c!.frame.dark > 0;
      if (night !== this.night) { this.night = night; this.order(); this.nightImage.setVisible(night); }
      this.drawBounds(c!, t);
      p.paint(c!.frame, t, this.colorOf);
      this.drawBoss(c!, t, dt);
      this.drawLaps(c!, dt);
      this.drawGhosts(c!, t);
      this.drawViruses(c!, t, dt);
      if (night) this.drawNight(c!);
      fx.draw(this.top);
    }
    for (const q of pools) q.end();
  }

  /** The soft edge of the window. Shrunken areas are dangerous paper; leaving shows the way back. */
  private drawBounds(c: Client, t: number) {
    const b = c.bounds, g = this.ground, W = ARENA.w, H = ARENA.h;
    if (b.l >= 1 || b.t >= 1) {
      g.fillStyle(PAL.hazDeep, 1);
      g.fillRect(0, 0, W, b.t); g.fillRect(0, b.b, W, H - b.b); g.fillRect(0, b.t, b.l, b.b - b.t); g.fillRect(b.r, b.t, W - b.r, b.b - b.t);
    }
    if (c.state !== 'alive' || c.phase !== 'fight') return;
    const v = c.car, edge = Math.min(v.x - b.l, b.r - v.x, v.y - b.t, b.b - v.y), near = c.outside ? 1 : clamp01((28 - edge) / 28) * 0.6;
    if (near <= 0) return;
    const u = this.under, o = 2;
    u.lineStyle(c.outside ? 3.4 : 2.2, PAL.haz, c.outside ? 1 : near);
    const x1 = b.l - o, y1 = b.t - o, x2 = b.r + o, y2 = b.b + o, run = (t * 14) % 14;
    const dash = (ax: number, ay: number, bx: number, by: number) => { const l = hypot(bx - ax, by - ay), dx = (bx - ax) / l, dy = (by - ay) / l; for (let d = -run; d < l; d += 14) { const s = Math.max(0, d), e = Math.min(l, d + 8); if (e > s) u.lineBetween(ax + dx * s, ay + dy * s, ax + dx * e, ay + dy * e); } };
    dash(x1, y1, x2, y1); dash(x2, y1, x2, y2); dash(x2, y2, x1, y2); dash(x1, y2, x1, y1);
    if (!c.outside) return;
    // An arrow home.
    const tx = clamp(v.x, b.l + 16, b.r - 16), ty = clamp(v.y, b.t + 16, b.b - 16), a = Math.atan2(ty - v.y, tx - v.x), d = 15 + Math.sin(t * 9) * 2, x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d;
    this.carFx.fillStyle(PAL.white, 1);
    this.carFx.fillTriangle(x + Math.cos(a) * 6, y + Math.sin(a) * 6, x + Math.cos(a + 2.2) * 5, y + Math.sin(a + 2.2) * 5, x + Math.cos(a - 2.2) * 5, y + Math.sin(a - 2.2) * 5);
  }

  /** A finished lap: one small ring of the player's colour, once. Nothing while circling: three players may do it all the time. */
  private drawLaps(c: Client, dt: number) {
    const g = this.under;
    this.rings = this.rings.filter((q) => (q.t += dt) < 0.32);
    for (const q of this.rings) {
      const b = c.bossAt(q.body, c.now), u = q.t / 0.32, out = 1 - (1 - u) ** 2;
      g.lineStyle(3.2 * (1 - u), q.color, 1);
      g.strokeCircle(b.x, b.y, 28 + out * 10);
    }
  }

  private drawGhosts(c: Client, t: number) {
    for (const v of c.clouds) if (!this.ghosts.has(v.id)) this.crumble(v.id, v.x, v.y, c.now - 1); // a cloud that existed before we joined
    for (const [id, gh] of this.ghosts) {
      const view = c.clouds.find((q) => q.id === id), age = c.now - gh.born, prog = view?.prog ?? 0, fade = view?.fade ?? 1, col = PLAYER_COLORS[gh.color], pieces = this.virus(gh.color, gh.skin).scraps;
      if (age > 0.4 && c.phase === 'fight') {
        // The lap to drive: a dashed circle and the progress on top of it.
        const R = 31, n = 18, g = this.under;
        g.lineStyle(1.8, col.main, 0.75);
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.5; g.beginPath(); g.arc(gh.x, gh.y, R, a, a + 0.2); g.strokePath(); }
        if (prog > 0.01) { g.lineStyle(5, PAL.white, 1); g.beginPath(); g.arc(gh.x, gh.y, R, -Math.PI / 2 - 0.03, -Math.PI / 2 + prog * TAU + 0.03); g.strokePath(); g.lineStyle(3, col.main, 1); g.beginPath(); g.arc(gh.x, gh.y, R, -Math.PI / 2, -Math.PI / 2 + prog * TAU); g.strokePath(); }
      }
      const u = clamp01(age / 0.3), k = (1 - (1 - u) ** 3) * (1 - prog * 0.95);
      gh.bits.forEach((b, i) => {
        if (b.k > fade + 0.06) return; // the file is being deleted: scraps disappear one by one
        this.virusSprites.put(pieceTex(this, `scrap-${gh.skin}-${gh.color}-${i}`, () => pieces[i].piece), gh.x + b.x + b.ox * k, gh.y + b.y + b.oy * k, b.a * k + Math.sin(t + i) * 0.06, 1, 1, 0.7);
      });
    }
  }

  private drawViruses(c: Client, t: number, dt: number) {
    const order = [...c.roster].sort((a, b) => Number(a.id === c.selfId) - Number(b.id === c.selfId));
    for (const p of order) {
      const self = p.id === c.selfId, r = self ? null : c.remotes.get(p.id), state = self ? c.state : r?.state;
      if (state !== 'alive' || (!self && !r?.buf.length)) { const q = this.looks.get(p.id); if (q) q.trail.length = 0; continue; }
      const q = self ? c.car : r!, col = PLAYER_COLORS[p.color], art = this.virus(p.color, p.skin), tex = `virus-${p.skin}-${p.color}`, k = this.look(p.id), flags = self ? 0 : r!.flags;
      const drifting = self ? c.car.drifting : !!(flags & FLAG.drift), charge = self ? c.car.charge : r!.charge, inv = self ? c.invuln > 0 : !!(flags & FLAG.inv), boost = self ? c.car.boost > 25 : !!(flags & FLAG.boost);
      const shield = self ? c.abilityOn > 0 && c.ability === 'shield' : !!(flags & FLAG.shield), ghost = self ? c.abilityOn > 0 && c.ability === 'phase' : !!(flags & FLAG.phase);
      const { x, y } = q;

      // Seen from above: the whole virus faces its heading, both eyes sit at the front edge. Body and eyes never turn apart.
      const face = q.a + Math.PI / 2, ex = Math.cos(q.a) * EYES_FORWARD, ey = Math.sin(q.a) * EYES_FORWARD;
      k.pop = Math.max(0, k.pop - dt * 4);
      k.hurt = Math.max(0, k.hurt - dt);
      k.blink -= dt; if (k.blink < -0.12) k.blink = 2 + Math.random() * 4;

      // One flat ribbon behind a drifting or boosted virus.
      if (drifting || boost) { k.trail.unshift({ x, y }); if (k.trail.length > 16) k.trail.length = 16; } else if (k.trail.length) k.trail.length = Math.max(0, k.trail.length - 2);
      this.ribbon(k.trail, boost ? 12 : 8, col.dark);

      const scale = 1 + Math.sin(k.pop * Math.PI) * 0.22 - (drifting ? 0.05 : 0), alpha = ghost ? 0.4 : 1, hurt = inv && !ghost && c.phase === 'fight' && Math.floor(t * 12) % 2 === 0;
      this.virusSprites.put(pieceTex(this, tex, () => art.body), x, y, face, scale, hurt ? 0.45 : alpha, ghost ? 0 : 1);
      const eyes = k.hurt > 0 && inv ? 'hurt' : k.blink < 0 ? 'blink' : 'eyes';
      this.virusSprites.put(pieceTex(this, `${tex}-${eyes}`, () => art[eyes]), x + ex * scale, y + ey * scale, face, scale, alpha, 0);

      const f = this.carFx;
      if (shield) { f.lineStyle(2, PAL.white, 1); for (let i = 0; i < 6; i++) { const a = t * 2 + (i / 6) * TAU; f.beginPath(); f.arc(x, y, 13.5, a, a + 0.75); f.strokePath(); } }
      if (drifting && charge > 0.12) { f.lineStyle(2.4, PAL.ink0, 0.8); f.beginPath(); f.arc(x, y, 13, Math.PI * 0.2, Math.PI * 0.8); f.strokePath(); f.lineStyle(2.4, charge > 0.97 ? PAL.white : col.main, 1); f.beginPath(); f.arc(x, y, 13, Math.PI * 0.8 - Math.PI * 0.6 * charge, Math.PI * 0.8); f.strokePath(); }
      // HP appears over a virus only when it is hurt.
      const hp = self ? c.hp : r!.hp, max = self ? c.stats.maxHp : r!.maxHp;
      if (hp < max) { const w = 20; f.fillStyle(PAL.ink0, 1); f.fillRect(x - w / 2 - 1, y - 18, w + 2, 4.4); f.fillStyle(hp <= 34 && Math.floor(t * 5) % 2 ? PAL.white : col.main, 1); f.fillRect(x - w / 2, y - 17, (w * Math.max(0, hp)) / max, 2.4); }
      if (self && (c.phase === 'intro' || c.roster.length > 1)) { const o = y - 23 + Math.sin(t * 5); f.fillStyle(PAL.white, 1); f.fillTriangle(x - 3.4, o - 3, x + 3.4, o - 3, x, o + 1.4); }
    }
  }
  private ribbon(pts: { x: number; y: number }[], w: number, color: number) {
    const g = this.under, n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const a = w * (1 - i / n);
      if (hypot(pts[i].x - pts[i + 1].x, pts[i].y - pts[i + 1].y) > 60) return;
      g.lineStyle(a, color, 1); g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      g.fillStyle(color, 1); g.fillCircle(pts[i + 1].x, pts[i + 1].y, a / 2);
    }
  }

  /** Lights out: a dark sheet with stepped holes around viruses. */
  private drawNight(c: Client) {
    const g = this.nightTex.getContext(), lights: { x: number; y: number; r: number }[] = [];
    if (c.state === 'alive') lights.push({ x: c.car.x, y: c.car.y, r: 46 });
    for (const r of c.remotes.values()) if (r.state === 'alive') lights.push({ x: r.x, y: r.y, r: 34 });
    for (const k of c.clouds) lights.push({ x: k.x, y: k.y, r: 24 });
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, ARENA.w, ARENA.h);
    g.globalAlpha = c.frame.dark;
    g.fillStyle = '#07051a';
    g.fillRect(0, 0, ARENA.w, ARENA.h);
    g.globalCompositeOperation = 'destination-out';
    for (const [grow, al] of [[14, 0.45], [0, 1]] as const) { g.globalAlpha = al; g.beginPath(); for (const q of lights) { g.moveTo(q.x + q.r + grow, q.y); g.arc(q.x, q.y, q.r + grow, 0, TAU); } g.fill(); }
    g.globalAlpha = 1;
    this.nightTex.refresh();
  }
}
