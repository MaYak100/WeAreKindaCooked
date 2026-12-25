import { INTRO } from '../config/intro';
import { BOSS_SIZE, VIRUS_SIZE } from '../render/paper/api';
import { BOSS_ART } from '../render/paper/bosses';
import { TAU, poly, rng, type Pt } from '../render/paper/util';
import { M, MID, ROW, SHADE, eyes, masks, type Crew } from './crew';
import { card, coin, folder, hardHat, headphones, pickaxe } from './props';
import { canvas, clamp01, lerp, mix, sheet, type Ctx } from './util';

/**
 * The other side of the folder scene: the viruses run at us, and behind them stand the owners of the shadows, with the light at their back.
 * It lasts a few frames, slows down and stops; the frame it stops on is the background of the menu.
 * Design pixels, 1920 x 1080. The left part stays under the menu.
 */
/** Scene seconds after `u` real seconds: full speed, then a brake to a standstill. */
const LONG = INTRO.end - INTRO.chase, FULL = LONG * 0.3, BRAKE = LONG - FULL;
export const chaseTime = (u: number) => Math.min(u, FULL) + (BRAKE * (1 - (1 - clamp01((u - FULL) / BRAKE)) ** 3)) / 3;
export const CHASE_END = chaseTime(FULL + BRAKE);

const PACE = 0.434; // scene seconds from the first poses below to the last; a longer scene only starts from further away

const LIGHT = { x: 1450, y: 400 }, HZ = 590; // the lamp and the horizon
/** The bosses change sides, because we look from the other end. Everybody further from the middle is further away. */
const BOSSES = [...ROW].reverse().map((id, i) => {
  const d = i - MID, n = Math.abs(d), size = [520, 420, 345, 290][n];
  return { id, n, size, x: LIGHT.x + Math.sign(d) * [0, 435, 790, 1080][n], base: 690 - n * 28, mask: ROW.length - 1 - i };
});
const ORDER = [...BOSSES].sort((a, b) => b.n - a.n);

/** What can move after the scene has stopped: the player's virus blinks, and jumps when it gets another look. */
export interface ChaseLife { shut?: boolean; /** 1 right after a new look, then down to 0. */ pop?: number }

export class Chase {
  private back = canvas(2, 2);
  private ready = false;
  private art = new Map<string, HTMLCanvasElement>();

  /** Light, floor, shadows: they do not move, so they are painted once. The sheet is wider and taller than the picture for other screens. */
  private build() {
    const W = 3000, H = 2100, ox = (W - 1920) / 2, oy = (H - 1080) / 2;
    this.back = canvas(W, H);
    const c = this.back[1];
    c.translate(ox, oy);
    c.fillStyle = '#2a1c86'; c.fillRect(-ox, -oy, W, H);
    const { x, y } = LIGHT;
    // paper rays and rings around the lamp
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + 0.06, b = a + TAU / 36; c.fillStyle = '#3424a4'; poly(c, [[x, y], [x + Math.cos(a) * 2600, y + Math.sin(a) * 2600], [x + Math.cos(b) * 2600, y + Math.sin(b) * 2600]]); c.fill(); }
    ([[1010, '#4330c0'], [730, '#6a4cf0'], [520, '#9c86ff'], [385, '#d3c9ff']] as const).forEach(([r, col]) => sheet(c, () => { c.beginPath(); c.arc(x, y, r, 0, TAU); }, col, 0, 10, 'rgba(8,4,30,0.22)'));
    // the floor: the light lies on it in a wide wedge
    c.fillStyle = '#6f58de'; c.fillRect(-ox, HZ, W, H);
    c.fillStyle = '#927dfa'; poly(c, [[x - 800, HZ], [x + 800, HZ], [x + 2300, oy + 1080], [x - 2300, oy + 1080]]); c.fill();
    c.fillStyle = '#b3a2ff'; poly(c, [[x - 430, HZ], [x + 430, HZ], [x + 1100, oy + 1080], [x - 1100, oy + 1080]]); c.fill();
    // the same shadows, now from the front: from the feet towards us, wider and wider
    const ms = masks(), len = 640;
    c.globalAlpha = 0.86;
    for (const b of ORDER) {
      const m = ms[b.mask].cv;
      for (let i = 0; i < len; i++) {
        const q = i / len, w = b.size * (1 + q * 1.05), cx = x + (b.x - x) * (1 + q * 0.95);
        c.save(); c.translate(cx, 0); c.scale(-1, 1); c.drawImage(m, 0, Math.max(0, M - 1 - (q ** 0.8) * M), M, 1, -w / 2, b.base - b.size * 0.06 + i, w, 1.5); c.restore();
      }
    }
    c.globalAlpha = 1;
    // the bosses are lit from behind, so the side we see is darker
    for (const b of BOSSES) {
      const a = BOSS_ART[b.id], [cv, g] = canvas(b.size * 1.3, b.size * 1.3), k = (b.size * 1.3) / (BOSS_SIZE + 3);
      g.translate(cv.width / 2, cv.height / 2); g.scale(k, k); a.body.draw(g); a.glyph?.draw(g);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.2 + b.n * 0.11; g.fillStyle = SHADE; g.fillRect(0, 0, cv.width, cv.height);
      this.art.set(b.id, cv);
    }
    this.ready = true;
  }

  draw(c: Ctx, crew: Crew, tau: number, life: ChaseLife = {}) {
    if (!this.ready) this.build();
    const e = 1 - (CHASE_END - tau) / PACE, back = this.back[0], z = lerp(1.16, 1, e), jolt = Math.sin(tau * 60) * 10 * (1 - e);
    c.save();
    c.translate(LIGHT.x, 620 + jolt); c.rotate((1 - e) * 0.02); c.scale(z, z); c.translate(-LIGHT.x, -620);
    c.drawImage(back, (1920 - back.width) / 2, (1080 - back.height) / 2);
    // the row marches: each one hangs in the air at its own moment
    for (const b of ORDER) {
      const im = this.art.get(b.id)!, p = e * 1.2 + b.n * 0.21 + 0.1, up = Math.abs(Math.sin(p * Math.PI)) * b.size * 0.07, s = b.size * lerp(0.94, 1, e);
      c.save(); c.translate(b.x, b.base - s / 2 - up); c.rotate((b.x < LIGHT.x ? 1 : -1) * 0.05 * (b.n ? 1 : 0) + Math.sin(p * 3) * 0.02); c.drawImage(im, -s / 2, -s / 2, s, s); c.restore();
    }
    this.litter(c, e);
    // ---- what they left behind
    c.save(); c.translate(1080, 640); c.scale(0.5, 0.5); c.rotate(-0.05); folder(c, 262, -0.012); c.restore();
    c.save(); c.translate(1715, 716); c.scale(0.5, 0.5); card(c, 2, 0, 0, 0.2); c.restore();

    // ---- the runners: hops of one run, stopped at different moments
    const run = (x0: number, x1: number, y0: number, y1: number, r: number, phase: number, lean: number) => {
      const x = lerp(x0, x1, e), ground = lerp(y0, y1, e), R = lerp(r * 0.62, r, e), p = phase - (1 - e) * 1.15, h = Math.abs(Math.sin(p * Math.PI)), up = h * R * 0.42;
      const sy = lerp(0.88, 1.05, h), sx = lerp(1.09, 0.97, h);
      c.save(); c.translate(x - (LIGHT.x - x) * -0.04, ground + 8); c.scale(1, 0.2); c.fillStyle = 'rgba(8,4,30,0.42)'; c.beginPath(); c.arc(0, 0, R * lerp(0.95, 0.68, h), 0, TAU); c.fill(); c.restore();
      // dust behind every push
      for (let i = 0; i < 3; i++) { const q = (i + 1) / 3, s = R * 0.2 * (1 - q * 0.35); sheet(c, () => { c.beginPath(); c.arc(x - Math.sign(lean) * R * (0.55 + q * 0.6), ground - s * (0.6 + q), s, 0, TAU); }, i % 2 ? '#d3c9ff' : '#efe9ff', 3, 5, 'rgba(8,4,30,0.25)'); }
      return { x, y: ground - R * sy - up, r: R, turn: lean + Math.sin(p * TAU) * 0.08, sx, sy };
    };
    const drops = (x: number, y: number, r: number, side: number) => {
      c.fillStyle = '#bfe6ff';
      for (const [a, d, s] of [[-0.95, 1.28, 0.1], [-0.6, 1.42, 0.075], [-1.3, 1.4, 0.07]]) {
        c.save(); c.translate(x + Math.cos(a) * r * d * side, y + Math.sin(a) * r * d); c.rotate((Math.PI / 2 + a) * side); c.beginPath(); c.moveTo(0, -r * s * 1.9); c.quadraticCurveTo(r * s * 1.2, 0, 0, r * s); c.quadraticCurveTo(-r * s * 1.2, 0, 0, -r * s * 1.9); c.fill(); c.restore();
      }
    };

    const H = run(1290, 1178, 700, 850, 122, 0.86, -0.16);
    crew.hacker.draw(c, H.x, H.y, H.r, H.turn, H.sx, H.sy);
    c.save(); c.translate(H.x + 4, H.y - H.r * 0.1); c.rotate(H.turn - 0.2); headphones(c, H.r); c.restore();
    drops(H.x, H.y, H.r, -1);
    eyes(c, { x: H.x, y: H.y, r: H.r, look: [-0.6, -0.3], fear: 1, shut: false, yaw: 0.42 }); // looks back over the shoulder

    const N = run(1610, 1785, 705, 880, 132, 1.3, 0.17);
    c.save(); c.translate(lerp(1680, 1745, e), lerp(690, 540, e)); c.rotate(0.5 + e); c.scale(N.r / 106, N.r / 106); pickaxe(c); c.restore();
    crew.miner.draw(c, N.x, N.y, N.r, N.turn, N.sx, N.sy);
    c.save(); c.translate(N.x - N.r * 0.1, N.y - N.r * lerp(0.05, 0.42, e)); c.rotate(N.turn - 0.3 * e); hardHat(c, N.r); c.restore();
    drops(N.x, N.y, N.r, 1);
    eyes(c, { x: N.x, y: N.y, r: N.r, look: [0.7, 0.5], fear: 1, shut: false, yaw: -0.12 });

    const S = run(1435, LIGHT.x, 720, 960, 196, 1.42, 0.06), pop = life.pop ?? 0, hop = Math.sin(pop * Math.PI) * 46, big = 1 + Math.sin(pop * Math.PI) * 0.07;
    crew.sawyer.draw(c, S.x, S.y - hop, S.r * big, S.turn - pop * pop * 1.1, S.sx, S.sy);
    drops(S.x, S.y - hop, S.r, -1); drops(S.x, S.y - hop, S.r, 1);
    if (crew.own) { const u = (S.r * big * 2) / VIRUS_SIZE; c.save(); c.translate(S.x, S.y - hop); c.scale(u, u); c.translate(0, 0.45); crew.own(c, !!life.shut); c.restore(); }
    else eyes(c, { x: S.x, y: S.y - hop, r: S.r * big, look: [0, 0.45], fear: 1, shut: !!life.shut, yaw: 0 });
    c.restore();
  }

  /** Sheets and coins in the air. */
  private litter(c: Ctx, e: number) {
    const r = rng(77);
    for (let i = 0; i < 15; i++) {
      const a = r() * TAU, d = 330 + r() * 560, k = lerp(0.72, 1, e), x = LIGHT.x + Math.cos(a) * d * k, y = 560 + Math.sin(a) * d * 0.62 * k, s = 0.5 + r() * 0.55, turn = r() * 6 + e * (r() - 0.5) * 3;
      c.save(); c.translate(x, y); c.rotate(turn); c.scale(s, s * (0.45 + r() * 0.5));
      if (i % 3 === 0) coin(c, 27, 0.8);
      else {
        const p: Pt[] = [[-40, -52], [20, -52], [42, -30], [42, 52], [-40, 52]];
        sheet(c, () => poly(c, p), mix('#f4f1ff', '#b9b2dc', i % 2 ? 0.1 : 0.5), 6, 9); c.fillStyle = '#8e88b3'; for (let j = 0; j < 4; j++) c.fillRect(-26, -22 + j * 17, j === 3 ? 30 : 52, 6);
      }
      c.restore();
    }
  }
}
let one: Chase | null = null;
/** The intro and the menu draw the same scene. */
export const chase = () => (one ??= new Chase());
