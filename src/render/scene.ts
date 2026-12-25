import Phaser from 'phaser';
import { ARENA, BOSS, CLOUD, OVER, PLAYER } from '../config/game';
import { PAL, PLAYER_COLORS, css } from '../config/palette';
import type { ArrowMode } from '../config/arrow';
import { EYES_DEFAULT, SKIN_DEFAULT, type Look } from '../config/skins';
import { TAU, clamp, clamp01, hypot, lerp } from '../core/math';
import type { BossId } from '../core/types';
import type { Client, GameEvent } from '../sim/client';
import { buildStats } from '../sim/car';
import { FLAG } from '../net/messages';
import { Fx } from './fx';
import { HazardPainter } from './hazards';
import { BOSS_ART, BOSS_SIZE, GEMINI_ALT, abilitySheet, binPieces, binScrap, deskIcons, drawFloor, drawWallpaper, drawWindow, lookKey, virusPieces, windowClose, type BossPieces, type VirusPieces } from './paper';
import { SHADOW, SpritePool, pieceTex, res } from './raster';
import { cutGlyph } from './paper/util';

/** All layout values are game units; `px` = CSS pixels per unit. */
export interface Layout { px: number; w: number; h: number; ax: number; ay: number; title: number }
export const TITLE_H = 18;
/** What must fit on the screen: the window, the desktop strip around it (viruses slide out there) and the player cards below. */
const TOP = 9, BOTTOM = 36, SIDE = 34;
const MIN_W = ARENA.w + SIDE * 2, MIN_H = TOP + TITLE_H + ARENA.h + BOTTOM;
/** How far the eyes sit from the centre towards the front, game units. */
const EYES_FORWARD = 3;
/** Steps of a turn baked for the sign of a worn boss: 3.75 degrees each. */
const GLYPH_STEPS = 96;
/** CSS pixels on the right that belong to the attack lab panel. */
export const reserved = { right: 0 };

export function computeLayout(): Layout {
  const room = window.innerWidth - reserved.right, px = Math.max(1, Math.min(room / MIN_W, window.innerHeight / MIN_H));
  const h = window.innerHeight / px, w = window.innerWidth / px, dpr = window.devicePixelRatio || 1;
  // The arena starts on a whole device pixel: crisp window edges.
  const snap = (v: number) => Math.round(v * px * dpr) / (px * dpr);
  return { px, w, h, ax: snap((room / px - ARENA.w) / 2), ay: snap(TOP + TITLE_H + (h - MIN_H) * 0.35), title: TITLE_H };
}

interface Ghost { x: number; y: number; born: number; look: Look; bits: { x: number; y: number; ox: number; oy: number; a: number; k: number }[] }
/** A defeated boss body. `bin`: the halves fly to the Recycle Bin (x, y in desktop units then), otherwise they fall off the arena. */
interface Torn { x: number; y: number; /** BossPieces.apart. */ n: { x: number; y: number }; key: [string, string]; t: number; tilt: number; bin: boolean; delay: number; color: string }
interface Anim { blink: number; pop: number; hurt: number; trail: { x: number; y: number }[] }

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
  private looks = new Map<string, Anim>();
  private torn: Torn[] = [];
  private windup = 0;
  private bossSeen = 0;
  private bossDead = false;
  private jolt = 0;
  /** The boss swells for a moment when it pushes somebody away. */
  private shoved = { body: 0, t: 0 };
  private rings: { body: number; color: number; t: number }[] = [];
  /** Rings of a player's colour where an ability acted (GameEvent 'pulse'). */
  private pulses: { x: number; y: number; r: number; color: number; t: number }[] = [];
  /** How big each virus is drawn: its hitbox, from the upgrades the host last sent (Archived makes it smaller). */
  private sizes = new Map<string, { key: string; k: number }>();
  private viruses = new Map<string, VirusPieces>();
  /** Desktop units over everything, last camera: the Recycle Bin and the boss halves flying to it (no window clips them). */
  private fly!: Phaser.Cameras.Scene2D.Camera;
  private deskTop!: Phaser.GameObjects.Layer;
  private binSprites!: SpritePool;
  /** Where the bin stands (desktop units), or null when the margin is too narrow for desktop icons. */
  private bin: { x: number; y: number } | null = null;
  private bin$ = binPieces();
  /** One css colour per deleted boss of this run. */
  private binScraps: string[] = [];
  private binHop = 0;
  private binLid = 0;
  /** The client the bin and the closing window belong to, and the last run phase it saw. */
  private runOf: Client | null = null;
  private lastPhase = '';
  /** The floor is one texture, repainted with the motif of each new boss. */
  private floorTex!: Phaser.Textures.CanvasTexture;
  private floorFor = '';
  /** Game over: when the X was pressed (scene seconds), the window image and its press tint, what was applied last. */
  private closing: number | null = null;
  private winImage: Phaser.GameObjects.Image | null = null;
  private winPress: Phaser.GameObjects.Graphics | null = null;
  private winAt = { x: 0, y: 0 };
  private vp = { world: [0, 0, 0, 0], over: [0, 0, 0, 0] };
  private winApplied = '';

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
    this.deskTop = this.add.layer();
    this.fly = this.cameras.add(0, 0, 10, 10, false, 'fly').setOrigin(0);
    this.fly.ignore([this.desk, this.arena, this.outer]);
    this.world.ignore(this.deskTop); this.over.ignore(this.deskTop);
    this.cameras.main.setOrigin(0).ignore([this.arena, this.outer, this.deskTop]);
    this.binSprites = new SpritePool(this, this.deskTop);

    this.floorTex = this.textures.createCanvas('floor', ARENA.w * res, ARENA.h * res)!;
    this.paintFloor('');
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

  /** Stacking of the arena. In the dark a black sheet covers all of it, the boss and every danger: only the lights around the cars show. */
  private order() {
    const p = this.painter, haz = [p.areaImage, p.tele, p.shadow, p.edge, p.fill, p.detail];
    const list = [...haz, this.bossLayer, this.hazSpriteLayer, this.nightImage];
    for (const o of list) { this.arena.remove(o); this.arena.add(o); }
  }

  relayout() {
    if (!this.painter) return; // not created yet: create() does the first layout itself
    const l = (this.layout = computeLayout()), dpr = window.devicePixelRatio || 1, z = l.px * dpr;
    const cw = Math.ceil(window.innerWidth * dpr), ch = Math.ceil(window.innerHeight * dpr);
    this.scale.setZoom(1 / dpr);
    this.scale.resize(cw, ch);
    this.cameras.main.setViewport(0, 0, cw, ch);
    this.vp.world = [Math.round(l.ax * z), Math.round(l.ay * z), Math.round(ARENA.w * z), Math.round(ARENA.h * z)];
    this.world.setViewport(...(this.vp.world as [number, number, number, number])).setZoom(z);
    const o = ARENA.out + 14, x0 = Math.max(0, l.ax - o), y0 = Math.max(0, l.ay - o);
    this.overAt = { x: x0 - l.ax, y: y0 - l.ay };
    this.vp.over = [x0 * z, y0 * z, (Math.min(l.w, l.ax + ARENA.w + o) - x0) * z, (Math.min(l.h, l.ay + ARENA.h + o) - y0) * z];
    this.over.setViewport(...(this.vp.over as [number, number, number, number])).setZoom(z);
    this.fly.setViewport(0, 0, cw, ch).setZoom(z);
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
    this.winImage = this.winPress = null;
    this.winApplied = '';
    for (const k of ['wall', 'win']) if (this.textures.exists(k)) this.textures.remove(k);
    const wall = this.textures.createCanvas('wall', cw, ch)!, c = wall.getContext();
    c.scale(z, z);
    const avoid = { x: l.ax - 6, y: l.ay - l.title - 6, w: ARENA.w + 12, h: ARENA.h + l.title + 12 };
    // The Recycle Bin fills up during a run, so in the game it is a sprite of its own; the wallpaper keeps only its label.
    const bin = m === 'game' ? deskIcons(l.w, l.h, avoid).find((q) => q.kind === 'bin') : undefined;
    this.bin = bin ? { x: bin.x, y: bin.y } : null;
    drawWallpaper(c, l.w, l.h, m, avoid, ['bin']);
    wall.refresh();
    this.desk.add(this.make.image({ key: 'wall', add: false }).setOrigin(0));
    this.world.setVisible(m === 'game');
    this.over.setVisible(m === 'game');
    if (m === 'menu') return;
    const win = this.textures.createCanvas('win', Math.ceil((ARENA.w + 8) * z), Math.ceil((ARENA.h + l.title + 8) * z))!, w = win.getContext();
    w.scale(z, z);
    drawWindow(w, ARENA.w, ARENA.h, l.title); win.refresh();
    this.winAt = { x: Math.round((l.ax - 4) * z), y: Math.round((l.ay - l.title - 2) * z) };
    this.winImage = this.make.image({ key: 'win', add: false }).setOrigin(0).setPosition(this.winAt.x, this.winAt.y);
    this.desk.add(this.winImage);
    // The pressed X: a dark ink tint over the close button, in the window texture's own units.
    const x = windowClose(ARENA.w, l.title);
    this.winPress = this.make.graphics({}, false).fillStyle(PAL.text, 0.32).fillRect(x.x * z, x.y * z, x.w * z, x.h * z).setPosition(this.winAt.x, this.winAt.y).setVisible(false);
    this.desk.add(this.winPress);
  }

  /**
   * Game over: the X is pressed, then the window with the arena drops off the desktop with acceleration. Cameras cannot move
   * their content off the canvas, so their viewports slide down and are cut at the bottom edge. Applied every frame from the
   * state, so a relayout in the middle (which rebuilds the window) picks it up at the same point.
   */
  private applyWindow() {
    if (this.mode !== 'game' || !this.winImage) return;
    const l = this.layout, z = l.px * (window.devicePixelRatio || 1), ch = this.scale.height;
    let off = 0, press = false, gone = false;
    if (this.closing !== null) {
      const u = this.time.now / 1000 - this.closing, k = clamp01((u - OVER.press) / OVER.drop);
      press = u < OVER.press;
      gone = k >= 1;
      off = Math.round(k * k * (l.h - (l.ay - l.title - 2) + 4) * z);
    }
    const key = `${off}|${press}|${gone}`;
    if (key === this.winApplied) return;
    this.winApplied = key;
    this.winImage.setY(this.winAt.y + off).setVisible(!gone);
    this.winPress!.setY(this.winAt.y + off).setVisible(press);
    for (const [cam, [x, y, w, h]] of [[this.world, this.vp.world], [this.over, this.vp.over]] as const) {
      const vh = Math.min(h, ch - (y + off));
      cam.setVisible(!gone && vh > 1);
      if (vh > 1) cam.setViewport(x, y + off, w, vh);
    }
  }

  override update(_t: number, delta: number) {
    this.onTick(delta / 1000);
    this.draw(Math.min(0.1, delta / 1000));
  }

  // ---------------------------------------------------------------- events
  private colorOf = (id: string) => this.client?.roster.find((p) => p.id === id)?.color ?? 0;
  private look(id: string): Anim {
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
      case 'pulse': this.pulses.push({ x: e.x, y: e.y, r: e.r, color: PLAYER_COLORS[this.colorOf(e.id)].main, t: 0 }); break;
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
        this.runPhase(e.phase, e.tier);
        if (e.phase === 'intro') { this.bossSeen = now; this.bossDead = false; this.torn = this.torn.filter((q) => q.bin); this.ghosts.clear(); }
        if (e.phase === 'outro') this.tearBoss();
        if (e.phase === 'over') this.bossDead = false;
        if (e.phase === 'lobby') this.ghosts.clear();
        break;
      case 'dead': this.crumble(e.id, e.x, e.y, now); fx.shake(0.75); break;
      case 'alive': this.ghosts.delete(e.id); this.look(e.id).pop = 1; break;
      case 'out': this.ghosts.delete(e.id); break;
    }
  }

  /** The Recycle Bin and the closing window follow the run: the bin empties when a run starts, the window closes at its end. */
  private runPhase(phase: string, tier: number) {
    if (this.runOf !== this.client) { this.runOf = this.client; this.lastPhase = ''; this.binScraps = []; this.closing = null; }
    const first = this.lastPhase === '', prev = this.lastPhase;
    this.lastPhase = phase;
    if (phase === 'lobby' || (phase === 'intro' && (first || prev === 'over' || prev === 'lobby'))) { this.binScraps = []; this.torn = this.torn.filter((q) => !q.bin); }
    else if (first) {
      // Joined in the middle of a run: the bosses deleted before we came, in plain paper (their colours never reached us).
      // From the tier, which counts up by one per deleted boss; an outro adds its own boss when it is torn.
      const n = phase === 'upgrade' ? tier : tier - 1;
      this.binScraps = Array.from({ length: Math.max(0, n) }, () => css(PAL.frameLo));
    }
    // A repeated 'over' (a late joiner's copy of the run state) must not bring the window back to close it again.
    if (phase === 'over') { if (prev !== 'over' || this.closing === null) this.closing = this.reducedMotion ? -1e9 : this.time.now / 1000; }
    else this.closing = null;
  }
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private crumble(id: string, x: number, y: number, now: number) {
    const p = this.client?.roster.find((q) => q.id === id), look: Look = { color: p?.color ?? 0, skin: p?.skin ?? SKIN_DEFAULT, eyes: p?.eyes ?? EYES_DEFAULT }, bits = this.virus(look).scraps.map((s) => {
      const a = Math.atan2(s.y, s.x) + (Math.random() - 0.5) * 0.9, d = 9 + Math.random() * 12;
      return { x: s.x, y: s.y, ox: Math.cos(a) * d, oy: Math.sin(a) * d * 0.85, a: (Math.random() - 0.5) * 3, k: Math.random() };
    });
    this.ghosts.set(id, { x, y, born: now, look, bits });
  }
  private virus(look: Look) { const k = lookKey(look); let v = this.viruses.get(k); if (!v) { v = virusPieces(look); this.viruses.set(k, v); } return v; }

  // ---------------------------------------------------------------- boss
  private art(i: number): BossPieces { const id = this.client!.boss!.id; return id === 'gemini' && i === 1 ? GEMINI_ALT : BOSS_ART[id as BossId]; }
  private bossTex(i: number, part: 'body' | 'glyph' | 'worn' | 'fold' | 'torn0' | 'torn1') {
    const a = this.art(i), id = this.client!.boss!.id + (this.client!.boss!.id === 'gemini' && i === 1 ? '2' : '');
    return pieceTex(this, `boss-${id}-${part}`, () => (part === 'torn0' ? a.torn[0] : part === 'torn1' ? a.torn[1] : a[part]!));
  }
  private wornGlyph(i: number, k: number) {
    const a = this.art(i), id = this.client!.boss!.id + (this.client!.boss!.id === 'gemini' && i === 1 ? '2' : '');
    return pieceTex(this, `boss-${id}-glyph-worn-${k}`, () => cutGlyph(a.body, a.glyph!, (k * TAU) / GLYPH_STEPS));
  }
  /** Defeat: the sticker is torn and the halves fly into the Recycle Bin on the desktop (or fall off the screen when there is none). */
  private tearBoss() {
    const c = this.client!, l = this.layout, bin = !!this.bin && this.mode === 'game';
    this.bossDead = true;
    this.fx.shake(1);
    for (let i = 0; i < c.bodies; i++) {
      const b = c.bossAt(i, c.now);
      // Flying halves live on the desktop camera, so their start is in desktop units.
      this.torn.push({ x: b.x + (bin ? l.ax : 0), y: b.y + (bin ? l.ay : 0), n: this.art(i).apart, key: [this.bossTex(i, 'torn0'), this.bossTex(i, 'torn1')], t: 0, tilt: 0, bin, delay: i * 0.12, color: css(this.art(i).accent) });
      this.fx.tear(b.x, b.y, 12, 130, [this.art(i).accent, PAL.white, this.art(i).accent], 7);
    }
  }
  /**
   * The Recycle Bin on the desktop: the halves of a deleted boss pop apart, fly over in an arc shrinking to scrap size, drop in
   * behind the front of the can, and the bin hops once. Every deleted boss leaves a scrap of its colour sticking out (up to 6 shown).
   */
  private drawBin(dt: number) {
    const b = this.bin, s = this.binSprites, P = this.bin$;
    const SPLIT = 0.22, ARC = 0.85, DROP = 0.16, END = SPLIT + ARC + DROP, SMALL = 0.22;
    const flying = this.torn.filter((q) => q.bin);
    if (!b) { for (const q of flying) this.binScraps.push(q.color); this.torn = this.torn.filter((q) => !q.bin); return; }
    this.binHop = Math.max(0, this.binHop - dt);
    const hop = this.binHop > 0 ? -Math.sin((1 - this.binHop / 0.3) * Math.PI) * 2.4 : 0, pile = Math.min(6, this.binScraps.length);
    this.binLid += ((flying.length || pile ? 1 : 0) - this.binLid) * Math.min(1, dt * 8);
    const front: [string, number, number, number, number, number][] = [], behind: typeof front = [];
    for (const q of flying) {
      q.t += dt;
      const u = q.t - q.delay;
      for (const side of [0, 1]) {
        const d = side ? 1 : -1, key = q.key[side];
        const pop = (k: number) => [q.x + q.n.x * d * (3 + k * 40), q.y + q.n.y * d * (3 + k * 40) - k * 20] as const; // apart across the cut
        const [ax, ay] = pop(SPLIT);
        const ex = b.x + d * 1.4, ey = b.y + P.rim - 10; // just above the open can
        if (u < SPLIT) { const k = Math.max(0, u); front.push([key, ...pop(k), d * k * 1.5, 1, 1.4]); continue; }
        if (u < SPLIT + ARC) {
          const v = (u - SPLIT) / ARC, k = v * v * (3 - 2 * v), m = 1 - k;
          // A swoop that stays on the screen: up from the boss, then across to the bin. The bin sits near the top edge.
          const cx = ex + 40 + d * 12, cy = Math.max(ey + 10, ay - 60);
          front.push([key, m * m * ax + 2 * m * k * cx + k * k * ex, m * m * ay + 2 * m * k * cy + k * k * ey, d * (SPLIT * 1.5 + k * 2.4), lerp(1, SMALL, k), 1.4 + Math.sin(k * Math.PI) * 2]);
          continue;
        }
        const k = clamp01((u - SPLIT - ARC) / DROP);
        behind.push([key, ex, ey + k * k * 17 + hop, d * (SPLIT * 1.5 + 2.4), SMALL, 0.4]);
      }
      if (u >= END) { this.binScraps.push(q.color); this.binHop = 0.3; }
    }
    this.torn = this.torn.filter((q) => !q.bin || q.t - q.delay < END);
    const at = (x: number, y: number) => [b.x + x, b.y + y + hop] as const;
    // Scraps of the deleted bosses stick out of the can, the newest on top; drawn first, so the can hides their lower part.
    const SLOT = [[-2.6, 2.4, -0.35], [2.2, 2.8, 0.3], [-0.2, 3.5, -0.08], [3.8, 2.2, 0.55], [-4.2, 2.6, -0.6], [1.0, 4.1, 0.15]];
    this.binScraps.slice(-6).forEach((col, i) => {
      const [x, up, r] = SLOT[i];
      s.put(pieceTex(this, `bin-scrap-${col}-${i}`, () => binScrap(col, i)), ...at(x, P.rim + 1.6 - up), r, 1, 1, 0.6);
    });
    for (const h of behind) s.put(h[0], h[1], h[2], h[3], h[4], 1, h[5]);
    s.put(pieceTex(this, 'bin-can', () => P.can), ...at(0, 0), 0, 1, 1, 1);
    // The lid lifts when something is on its way and then rests ajar on the pile.
    const o = this.binLid;
    s.put(pieceTex(this, 'bin-lid', () => P.lid), ...at(P.lidAt.x + o * 3.2, P.lidAt.y - o * (1.6 + pile * 0.45)), o * 0.42, 1, 1, 1);
    for (const h of front) s.put(h[0], h[1], h[2], h[3], h[4], 1, h[5]);
  }

  private drawBoss(c: Client, t: number, dt: number) {
    const s = this.bossSprites, now = c.now;
    this.jolt = Math.max(0, this.jolt - dt * 2.5);
    this.windup = Math.max(0, this.windup - dt);
    this.shoved.t = Math.max(0, this.shoved.t - dt);
    for (const q of this.torn) {
      if (q.bin) continue; // drawBin
      q.t += dt;
      for (const side of [0, 1]) { const d = side ? 1 : -1, k = q.t; s.put(q.key[side], q.x + q.n.x * d * (3 + k * 46), q.y + q.n.y * d * (3 + k * 46) - 34 * k + 150 * k * k, d * k * 1.5, 1, 1, 1.4); }
    }
    this.torn = this.torn.filter((q) => q.bin || q.t < 1.6);
    if (!c.boss || this.bossDead || c.phase === 'over' || c.phase === 'upgrade' || c.phase === 'outro') return;
    for (let i = 0; i < c.bodies; i++) {
      const p = c.bossAt(i, now), a = this.art(i), rage = 1 - c.bossHp / c.boss.hpMax;
      const wind = this.windup > 0 ? Math.sin((1 - this.windup / 0.3) * Math.PI) : 0;
      let scale = 1 + wind * 0.13, tilt = Math.sin(t * 1.3 + i * 2) * 0.06 + wind * 0.1 + Math.sin(t * 40) * 0.12 * this.jolt, lift = 1.5 + Math.sin(t * 1.9 + i) * 0.5 + wind * 1.5, alpha = 1;
      // 0 = a flat sticker on its backing strip, 1 = alive: floats, tilts, casts a shadow.
      let live = 1;
      if (c.phase === 'intro') {
        // The intro strip (DOM, above the canvas) covers this spot and shows the same icon. When it is peeled off, the hole in it
        // is exactly here: the boss was under it all along, and only now lifts off the window.
        const u = now - this.bossSeen;
        if (u < BOSS.introCover) continue;
        const k = clamp01((u - BOSS.introPeel) / 0.35);
        live = k * k * (3 - 2 * k);
        scale = 1 + Math.sin(k * Math.PI) * 0.07; tilt *= live; lift *= live;
      }
      const y = p.y + Math.sin(t * 1.9 + i) * 0.8 * live;
      // The inner sign starts to turn when the boss comes alive, from the angle it has on the strip.
      const spinT = Math.max(0, now - this.bossSeen - BOSS.introPeel);
      if (this.shoved.t > 0 && this.shoved.body === i) scale += Math.sin((1 - this.shoved.t / 0.4) * Math.PI) * 0.08;
      if (c.phaseIdx >= 2) {
        // Snapped: the halves breathe apart across the cut, wider as the HP runs out.
        const gap = 1.9 + Math.sin(t * 5) * 0.5 + rage * 1.4;
        for (const side of [0, 1]) { const d = side ? 1 : -1; s.put(this.bossTex(i, side ? 'torn1' : 'torn0'), p.x + a.apart.x * d * gap, y + a.apart.y * d * gap, tilt + d * (0.05 + Math.sin(t * 5) * 0.02), scale, alpha, lift); }
        continue;
      }
      const worn = c.phaseIdx === 1;
      s.put(this.bossTex(i, worn ? 'worn' : 'body'), p.x, y, tilt, scale, alpha, lift);
      const turn = spinT * a.spin * (1 + rage), pulse = scale * (1 + Math.sin(t * 2.4) * 0.015 * live);
      if (a.glyph && !worn) s.put(this.bossTex(i, 'glyph'), p.x, y, tilt + turn, pulse, alpha, 0);
      // Worn: the sign is cut like the body, turned in one of GLYPH_STEPS baked steps.
      if (a.glyph && worn) s.put(this.wornGlyph(i, Math.round((((turn % TAU) + TAU) % TAU) / TAU * GLYPH_STEPS) % GLYPH_STEPS), p.x, y, tilt, pulse, alpha, 0);
      if (worn) s.put(this.bossTex(i, 'fold'), p.x, y, tilt, scale, alpha, 0.5);
    }
  }

  /**
   * The arena floor carries the current boss as a barely visible motif. One texture, repainted when a new boss arrives (intro,
   * a jump in the attack lab, a client that joins mid-fight): a full-size texture per boss would cost megabytes each.
   */
  private paintFloor(id: string) {
    this.floorFor = id;
    const g = this.floorTex.getContext(), a = id ? BOSS_ART[id as BossId] : null;
    g.setTransform(res, 0, 0, res, 0, 0);
    g.clearRect(0, 0, ARENA.w, ARENA.h);
    drawFloor(g, ARENA.w, ARENA.h, a ? { body: a.body, glyph: a.glyph } : undefined);
    this.floorTex.refresh();
  }

  // ---------------------------------------------------------------- frame
  private draw(dt: number) {
    const c = this.client, fx = this.fx, t = this.time.now / 1000, p = this.painter;
    for (const g of [this.ground, p.tele, p.shadow, p.edge, p.fill, p.detail, this.under, this.carFx, this.top]) g.clear();
    const pools = [this.hazSprites, this.bossSprites, this.virusSprites, this.binSprites];
    for (const q of pools) q.begin();
    fx.update(dt);
    this.setMode(this.playing ? 'game' : 'menu');
    if (this.playing) {
      if (c!.boss && c!.boss.id !== this.floorFor) this.paintFloor(c!.boss.id);
      if (this.runOf !== c) this.closing = null; // a new session before its first run event: the window stands
      this.applyWindow();
      this.drawBin(dt);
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
    this.pulses = this.pulses.filter((q) => (q.t += dt) < 0.4);
    for (const q of this.pulses) {
      const u = q.t / 0.4;
      g.lineStyle(3.2 * (1 - u), q.color, 1);
      g.strokeCircle(q.x, q.y, q.r * (1 - (1 - u) ** 3));
    }
    this.rings = this.rings.filter((q) => (q.t += dt) < 0.32);
    for (const q of this.rings) {
      const b = c.bossAt(q.body, c.now), u = q.t / 0.32, out = 1 - (1 - u) ** 2;
      g.lineStyle(3.2 * (1 - u), q.color, 1);
      g.strokeCircle(b.x, b.y, 28 + out * 10);
    }
  }

  private drawGhosts(c: Client, t: number) {
    // Scraps are there only while their virus is dead: a late snapshot must not bring them back after a revive.
    const dead = (id: string) => (id === c.selfId ? c.state : c.remotes.get(id)?.state) === 'dead';
    for (const v of c.clouds) if (!this.ghosts.has(v.id) && dead(v.id)) this.crumble(v.id, v.x, v.y, c.now - 1); // a cloud that existed before we joined
    for (const [id, gh] of this.ghosts) {
      if (!dead(id)) { this.ghosts.delete(id); continue; }
      const view = c.clouds.find((q) => q.id === id), age = c.now - gh.born, turn = view?.prog ?? 0, prog = Math.abs(turn), fade = view?.fade ?? 1, col = PLAYER_COLORS[gh.look.color], pieces = this.virus(gh.look).scraps, key = lookKey(gh.look);
      // The host moves scraps away from a wall.
      if (view) { gh.x = view.x; gh.y = view.y; }
      if (age > 0.4 && c.phase === 'fight') {
        const R = CLOUD.inner, n = 18, g = this.under, top = view?.from ?? -Math.PI / 2; // the lap is drawn from where the rescuer came in
        // The area where a lap counts: a faint dashed edge. Straight pieces: an arc of this size is a quad as big as the whole circle (docs/architecture.md).
        const N = 36, step = TAU / N;
        g.lineStyle(1.4, col.main, 0.45);
        for (let i = 0; i < N; i++) { const a = i * step + t * 0.12, b = a + step * 0.5; g.lineBetween(gh.x + Math.cos(a) * CLOUD.radius, gh.y + Math.sin(a) * CLOUD.radius, gh.x + Math.cos(b) * CLOUD.radius, gh.y + Math.sin(b) * CLOUD.radius); }
        // The progress: a dashed circle at the scraps and the lap so far on top of it, growing the way the rescuer drives.
        g.lineStyle(1.8, col.main, 0.75);
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.5; g.beginPath(); g.arc(gh.x, gh.y, R, a, a + 0.2); g.strokePath(); }
        if (prog > 0.01) {
          const a0 = Math.min(top, top + turn * TAU), a1 = Math.max(top, top + turn * TAU);
          g.lineStyle(5, PAL.white, 1); g.beginPath(); g.arc(gh.x, gh.y, R, a0 - 0.03, a1 + 0.03); g.strokePath();
          g.lineStyle(3, col.main, 1); g.beginPath(); g.arc(gh.x, gh.y, R, a0, a1); g.strokePath();
        }
      }
      const u = clamp01(age / 0.3), k = (1 - (1 - u) ** 3) * (1 - prog * 0.95);
      gh.bits.forEach((b, i) => {
        if (b.k > fade + 0.06) return; // the file is being deleted: scraps disappear one by one
        this.virusSprites.put(pieceTex(this, `scrap-${key}-${i}`, () => pieces[i].piece), gh.x + b.x + b.ox * k, gh.y + b.y + b.oy * k, b.a * k + Math.sin(t + i) * 0.06, 1, 1, 0.7);
      });
    }
  }

  private drawViruses(c: Client, t: number, dt: number) {
    const order = [...c.roster].sort((a, b) => Number(a.id === c.selfId) - Number(b.id === c.selfId));
    for (const p of order) {
      const self = p.id === c.selfId, r = self ? null : c.remotes.get(p.id), state = self ? c.state : r?.state;
      if (state !== 'alive' || (!self && !r?.buf.length)) { const q = this.looks.get(p.id); if (q) q.trail.length = 0; continue; }
      const q = self ? c.car : r!, col = PLAYER_COLORS[p.color], art = this.virus(p), tex = `virus-${p.skin}-${p.color}`, eyesTex = `eyes-${lookKey(p)}`, k = this.look(p.id), flags = self ? 0 : r!.flags;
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

      const size = this.sizeOf(c, p.id), scale = (1 + Math.sin(k.pop * Math.PI) * 0.22 - (drifting ? 0.05 : 0)) * size, alpha = ghost ? 0.4 : 1, hurt = inv && !ghost && c.phase === 'fight' && Math.floor(t * 12) % 2 === 0;
      const hp = self ? c.hp : r!.hp, max = self ? c.stats.maxHp : r!.maxHp;
      // One more hit kills: the sticker itself is damaged, like a boss in its second phase. A plain state swap.
      const low = hp <= PLAYER.lowHp;
      if (self && c.ability) this.drawAbility(c, x, y, t, dt, size); // under the body
      this.virusSprites.put(pieceTex(this, low ? `${tex}-worn` : tex, () => (low ? art.worn : art.body)), x, y, face, scale, hurt ? 0.45 : alpha, ghost ? 0 : 1);
      if (low) this.virusSprites.put(pieceTex(this, `${tex}-fold`, () => art.fold), x, y, face, scale, hurt ? 0.45 : alpha, ghost ? 0 : 0.5);
      const eyes = k.hurt > 0 && inv ? 'hurt' : k.blink < 0 ? 'blink' : 'eyes';
      this.virusSprites.put(pieceTex(this, `${eyesTex}-${eyes}`, () => art[eyes]), x + ex * scale, y + ey * scale, face, scale, alpha, 0);

      const f = this.carFx;
      if (shield) { f.lineStyle(2, PAL.white, 1); for (let i = 0; i < 6; i++) { const a = t * 2 + (i / 6) * TAU; f.beginPath(); f.arc(x, y, 13.5, a, a + 0.75); f.strokePath(); } }
      // The charge of a drift; outside the sheet or the ring of an ability.
      const cr = self && c.ability ? 17 : 13;
      if (drifting && charge > 0.12) { f.lineStyle(2.4, PAL.ink0, 0.8); f.beginPath(); f.arc(x, y, cr, Math.PI * 0.2, Math.PI * 0.8); f.strokePath(); f.lineStyle(2.4, charge > 0.97 ? PAL.white : col.main, 1); f.beginPath(); f.arc(x, y, cr, Math.PI * 0.8 - Math.PI * 0.6 * charge, Math.PI * 0.8); f.strokePath(); }
      // HP appears over a virus only when it is hurt.
      if (hp < max) { const w = 20; f.fillStyle(PAL.ink0, 1); f.fillRect(x - w / 2 - 1, y - 18, w + 2, 4.4); f.fillStyle(low && Math.floor(t * 5) % 2 ? PAL.white : col.main, 1); f.fillRect(x - w / 2, y - 17, (w * Math.max(0, hp)) / max, 2.4); }
      if (self) this.drawPointer(c, x, y, t, size);
    }
  }
  /** How big a virus is drawn: its hitbox, from the upgrades. */
  private sizeOf(c: Client, id: string): number {
    if (id === c.selfId) return c.stats.hitbox;
    const taken = c.takenBy[id] ?? [], key = taken.join(), got = this.sizes.get(id);
    if (got?.key === key) return got.k;
    const k = buildStats(taken).hitbox;
    this.sizes.set(id, { key, k });
    return k;
  }

  /** The arrow of the own virus (config/arrow.ts): only a direction, the ability has its own sheet around the virus. */
  arrow: ArrowMode = 'look';
  private drawPointer(c: Client, x: number, y: number, t: number, size: number) {
    const q = c.car, above = this.arrow === 'above', moving = this.arrow === 'move' && hypot(q.vx, q.vy) > 8;
    const a = above ? Math.PI / 2 : moving ? Math.atan2(q.vy, q.vx) : q.a, ux = Math.cos(a), uy = Math.sin(a), bob = Math.sin(t * 5);
    // The base of the arrow: over the HP bar, or just ahead of the virus and of the sheet of a ready ability.
    const d = above ? -(26 + bob) : (c.ability ? 16.4 : 16) * (0.4 + 0.6 * size) + bob * 0.6, len = 4.4, w = 4.4;
    const bx = x + ux * d, by = y + uy * d, f = this.carFx;
    const tri = (o: number) => f.fillTriangle(bx - uy * w + o, by + ux * w + o, bx + uy * w + o, by - ux * w + o, bx + ux * len + o, by + uy * len + o);
    f.fillStyle(PAL.ink0, 0.55); tri(1.2);
    f.fillStyle(PAL.white, 1); tri(0);
  }

  /** The ability of the own virus: `pop` runs 1..0 when it gets ready, `off` when it is used. */
  private ab = { ready: true, pop: 0, off: 0 };
  /**
   * The ability around the own virus, the same with every arrow. Ready: a yellow toothed sheet lies under the virus and turns, slapped
   * down with one ring. Used: the sheet flies off, and a thin ring closes clockwise until the next one.
   */
  private drawAbility(c: Client, x: number, y: number, t: number, dt: number, size: number) {
    const q = this.ab, ready = clamp01(c.abilityReady), full = ready >= 1;
    if (full !== q.ready) { q.ready = full; if (full) q.pop = 1; else q.off = 1; }
    q.pop = Math.max(0, q.pop - dt / 0.4); q.off = Math.max(0, q.off - dt / 0.22);
    const g = this.under, f = this.carFx, sheet = () => pieceTex(this, 'ability-ready', abilitySheet), rot = t * 0.9;
    if (q.off > 0) this.virusSprites.put(sheet(), x, y, rot, size * (1 + (1 - q.off) * 0.8), q.off, 0);
    if (full) {
      const u = 1 - q.pop;
      if (q.pop > 0) { g.lineStyle(4 * q.pop, PAL.yellow, 1); g.strokeCircle(x, y, (14 + 20 * (1 - (1 - u) ** 3)) * size); }
      this.virusSprites.put(sheet(), x, y, rot, size * (1 + Math.sin(u * Math.PI) * 0.35 * (q.pop > 0 ? 1 : 0) + Math.sin(t * 5) * 0.025), 1, 0.7);
      return;
    }
    if (c.abilityOn > 0) return; // it is working now: its own look is enough
    const r = 12.4 * size, a0 = -Math.PI / 2;
    f.lineStyle(3.4, PAL.ink0, 0.75); f.strokeCircle(x, y, r);
    if (ready > 0.01) { f.lineStyle(1.9, PAL.white, 1); f.beginPath(); f.arc(x, y, r, a0, a0 + ready * TAU); f.strokePath(); }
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
    const g = this.nightTex.getContext(), lights: { x: number; y: number; r: number }[] = [], L = c.frame.light;
    if (c.state === 'alive') lights.push({ x: c.car.x, y: c.car.y, r: 46 * L });
    for (const r of c.remotes.values()) if (r.state === 'alive') lights.push({ x: r.x, y: r.y, r: 34 * L });
    for (const k of c.clouds) lights.push({ x: k.x, y: k.y, r: 24 * L });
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
