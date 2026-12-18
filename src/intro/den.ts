import { INTRO } from '../config/intro';
import type { SkinId } from '../config/skins';
import { TAU, poly, rng, type Pt } from '../render/paper/util';
import { M, MID, ROW, SHADE, crewOf, eyes, masks, type Crew, type Face } from './crew';
import { CARD, FOLDER, TASK, TaskManager, Terminals, WALL, card, chips, coin, explorer, folder, hardHat, headphones, pickaxe, saw } from './props';
import { canvas, clamp01, easeIn, easeInOut, easeOut, lerp, mix, ring, seg, sheet, smooth, type Ctx } from './util';

/**
 * Inside the System32 folder. Three viruses are busy in front of an Explorer window: one at the terminals with its back to us,
 * one saws the folder, one mines on the graphics card. The shadows of the bosses march in; we see it coming, they do not, until it is too late.
 * The bosses and the light stand behind the camera: the shadows enter at the near edge, run away from us over the floor, with the signs
 * cut through. Where somebody stands in the way, the same shadow goes on up over it as plain shade, without any sign.
 * Design pixels, 1920 x 1080. The bosses themselves are seen only from the other side, in chase.ts.
 */
const HZ = 430; // horizon: the Explorer window stands here
/**
 * The shadows on the floor: from the near edge to their far tips; width of one at both ends, distance between them in widths.
 * The lamp is close behind the bosses, so the shadows fan out and get wider away from us (sunlight would make them narrower).
 */
const SH = { near: 1250, far: 522, wNear: 300, wFar: 385, gap: 1.05, x: 900, /** How high the longest shadow would climb a wall at BASE. */ up: 430 };
const BASE = 745; // where everybody stands
const FOLDER_AT = { x: 610, y: BASE - FOLDER.h };
const SAWYER = { x: 1230, r: 124 }, HACKER = { x: 262, r: 108 }, MINER = { x: 1790, r: 106 };
const CARD_AT = { x: 1398, y: BASE - 2 };
const STEP = 0.5; // part of a step in which the shadow moves; the rest of it stands
/** Width of a shadow on the floor at y, and where along it (0 near edge, 1 tips) it is that wide: the projection of a close lamp. */
const widthAt = (y: number) => lerp(SH.wFar, SH.wNear, (y - SH.far) / (SH.near - SH.far));
const along = (w: number) => (1 / w - 1 / SH.wNear) / (1 / SH.wFar - 1 / SH.wNear);
const WIDTH = widthAt(BASE), ALONG = along(WIDTH);

const DIG = INTRO.stroke * 2; // one swing of the pickaxe
/** Swings since the start; a whole number is a hit. */
const swings = (t: number) => (Math.min(t, INTRO.idle) - INTRO.dive[0]) / DIG;
const bumpy = Array.from({ length: 97 }, rng(21));
/** Use of the stolen card: full while the pickaxe works, then nothing. */
function load(t: number) {
  const i = Math.floor(t * 9), q = t * 9 - i, at = (j: number) => bumpy[((j % 97) + 97) % 97];
  const busy = 0.9 + 0.1 * lerp(at(i), at(i + 1), q), rest = 0.02 + 0.02 * at(i);
  return lerp(busy, rest, easeOut(seg(t, INTRO.idle, INTRO.idle + 0.7)));
}

/** At the very end everybody jumps, turns its back to us and is gone. */
const flee = (t: number, late: number) => ({ yaw: Math.PI * easeInOut(seg(t, INTRO.flee + late, INTRO.flee + late + 0.16)), up: Math.sin(Math.PI * seg(t, INTRO.flee + late, INTRO.flee + late + 0.3)) });

export class Den {
  private crew!: Crew;
  private wall = explorer();
  private terms = new Terminals();
  private task = new TaskManager();
  private layer = canvas(2, 2);
  private floor = canvas(3000, SH.near - HZ + 260); // reaches past the near edge: tall screens see more floor
  private slid = '';
  constructor() { this.setLook(0); }
  setLook(color: number, skin?: SkinId) { this.crew = crewOf(color, skin); }

  /** From the saw to the terminals, to the miner, and back until everybody is in the picture. */
  private camera(t: number) {
    const I = INTRO, t0 = (I.dive[0] + I.dive[1]) / 2, rush = 1 - easeOut(seg(t, t0, I.dive[1] + 0.3));
    // the last one puts the sawyer where the chase and the menu have it too, to the right of the logo
    const shots = [[1.55, 985, 600], [1.42, 330, 470], [1.4, 1600, 490], [0.87, 950, 612], [1.5, SAWYER.x + 26 - (1450 - 960) / 1.5, 520]], go = [I.toTerm, I.toMiner, I.toAll, I.focus];
    let [z, x, y] = shots[0];
    go.forEach(([a, b], i) => { const k = easeInOut(seg(t, a, b)), s = shots[i + 1]; z = lerp(z, s[0], k) * (1 - (i < 2 ? 0.16 : 0) * Math.sin(Math.PI * k)); x = lerp(x, s[1], k); y = lerp(y, s[2], k); });
    // it never stands quite still
    z *= 1 + 0.03 * smooth(seg(t, I.dive[1], I.toTerm[0])) * (1 - seg(t, I.toTerm[0], I.toTerm[1])) + 0.04 * smooth(seg(t, I.shadows.at, I.freeze)) + 0.04 * seg(t, I.focus[1], I.chase);
    // every step of the shadows is felt, more and more
    const n = Math.floor((t - I.shadows.at) / I.shadows.every), step = n >= 0 && n < I.shadows.n ? ring(t, I.shadows.at + (n + STEP) * I.shadows.every, 46, 16) * (2.5 + n * 1.3) : 0;
    return { z: z + rush * 3, x: lerp(x, 790, rush), y: lerp(y, 640, rush) + ring(t, I.clang, 46, 9) * -9 - step };
  }

  draw(c: Ctx, t: number) {
    const I = INTRO, k = this.camera(t), rise = smooth(seg(t, I.shadows.at - 0.5, I.shadows.at + 2));
    c.save();
    c.translate(960, 540); c.scale(k.z, k.z); c.translate(-k.x, -k.y);
    this.world(c, rise);
    this.terms.draw(c, t, I.windows);
    this.task.draw(c, t, load);
    this.shadows(c, t);
    this.contact(c);
    const fronts = ROW.map((_, i) => this.front(t, Math.abs(i - MID)));
    if (Math.max(...fronts) <= ALONG) this.actors(c, t);
    else {
      const [cv, g] = this.layer, m = c.getTransform();
      if (cv.width !== c.canvas.width || cv.height !== c.canvas.height) { cv.width = c.canvas.width; cv.height = c.canvas.height; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(m);
      this.actors(g, t);
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.6; g.fillStyle = SHADE;
      g.beginPath(); fronts.forEach((p, i) => this.over(g, p, i));
      // the sawyer is covered from side to side, and after the last step the shade goes on up, so that it cannot jump out of it
      const hero = fronts[ROW.indexOf('defender')], last = I.shadows.at + (I.shadows.n - 1 + STEP) * I.shadows.every;
      if (hero > ALONG) { const top = ((hero - ALONG) / (1 - ALONG)) * SH.up + 320 * easeInOut(seg(t, last, last + 0.3)); g.rect(SAWYER.x + 166, BASE - top, -336, top + 8); } // same winding as the outlines, or they would cancel out
      g.fill(); g.globalAlpha = 1;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cv, 0, 0); c.restore();
    }
    // everything around the one with the saw goes dark, softly
    const f = easeInOut(seg(t, I.focus[0], I.focus[1]));
    if (f > 0) {
      const v = c.createRadialGradient(SAWYER.x + 26, BASE - 110, 120, SAWYER.x + 26, BASE - 110, 760);
      [0, 0.1, 0.34, 0.62, 0.84, 1].forEach((a, i) => v.addColorStop(i / 5, `rgba(13,8,48,${0.82 * a * f})`));
      c.fillStyle = v; c.fillRect(-2400, -2400, 7000, 6000);
    }
    for (const f of this.faces(t)) eyes(c, f);
    c.restore();
  }

  private world(c: Ctx, rise: number) {
    const L = -2200, W = 6400;
    c.fillStyle = mix('#1b1266', '#150f45', rise); c.fillRect(L, -2400, W, 2400 + HZ);
    // far away: a few calm sheets
    const hill = (x: number, y: number, r: number, col: string) => sheet(c, () => { c.beginPath(); c.arc(x, y, r, 0, TAU); }, col, 10, 16, 'rgba(8,4,30,0.35)');
    c.save(); c.beginPath(); c.rect(L, -2400, W, 2400 + HZ); c.clip();
    hill(1500, HZ + 760, 1080, mix('#2a1c86', '#211878', rise)); hill(330, HZ + 620, 820, mix('#3524b0', '#2a1c86', rise)); hill(1720, HZ + 420, 560, mix('#3d2bbd', '#3020a0', rise));
    c.restore();
    // the floor is lit from behind us
    c.fillStyle = mix('#4b34c4', '#b3a2ff', rise); c.fillRect(L, HZ, W, 2600);
    this.wall.put(c, WALL.x, WALL.y);
    c.fillStyle = 'rgba(8,4,30,0.4)'; poly(c, [[WALL.x, HZ + 2], [WALL.x + WALL.w, HZ + 2], [WALL.x + WALL.w + 26, HZ + 20], [WALL.x + 26, HZ + 20]]); c.fill();
    if (rise > 0) { c.fillStyle = `rgba(179,162,255,${0.1 * rise})`; c.fillRect(WALL.x, WALL.y, WALL.w, WALL.h); }
    // files that fell out of the window
    const doc = (x: number, y: number, k: number, r: number) => {
      c.save(); c.translate(x, y); c.scale(k, k * 0.52); c.rotate(r);
      sheet(c, () => poly(c, [[-40, -52], [20, -52], [42, -30], [42, 52], [-40, 52]]), mix('#b9b2dc', '#f4f1ff', rise), 5, 10);
      c.fillStyle = '#8e88b3'; for (let i = 0; i < 4; i++) c.fillRect(-26, -22 + i * 17, i === 3 ? 30 : 52, 6);
      c.restore();
    };
    doc(500, 705, 0.85, -0.6); doc(1080, 560, 0.6, -0.3); doc(1300, 880, 1, 0.5); doc(90, 830, 0.95, 0.4); doc(560, 860, 0.9, 1.9); doc(1930, 610, 0.7, 0.8);
    c.fillStyle = 'rgba(8,4,30,0.3)'; // where the windows stand
    const { x, w } = TASK; poly(c, [[x, 500], [x + w, 500], [x + w + 24, 520], [x + 24, 520]]); c.fill();
  }

  /** How far the front of a shadow has come, 0 the near edge, 1 the tips; `rank` counts from the middle. Steps: a quick move, then it stands. */
  private front(t: number, rank: number) {
    const { at, every, n } = INTRO.shadows, x = (t - at - rank * 0.02) / every, i = Math.floor(x);
    return Math.max(0, Math.min(n, i + easeInOut(seg(x - i, 0, STEP))) - rank) / (n - 0.5); // the last step of the leader goes past the tips, up to the window
  }
  /** The shadows on the floor, row by row on whole pixels of their own sheet (clean edges), and only while something moves. */
  private shadows(c: Ctx, t: number) {
    const [cv, g] = this.floor, fronts = ROW.map((_, i) => this.front(t, Math.abs(i - MID))), key = fronts.join();
    if (fronts[MID] <= 0) return;
    if (key !== this.slid) {
      this.slid = key;
      g.clearRect(0, 0, cv.width, cv.height);
      const ms = masks();
      for (let y = 0; y < cv.height; y++) {
        // one row of the floor: the width of an icon there, and which row of it lies there
        const w = widthAt(HZ + 2 + y), a = along(w);
        for (let i = 0; i < ROW.length; i++) { const row = (fronts[i] - a) * M; if (row > 0 && row < M - 1) g.drawImage(ms[i].cv, 0, row, M, 1, cv.width / 2 + (i - MID) * SH.gap * w - w / 2, y, w, 1); }
      }
    }
    c.globalAlpha = 0.93; c.drawImage(cv, SH.x - cv.width / 2, HZ + 2); c.globalAlpha = 1;
  }
  /** Adds the outline of one shadow as it lies on things: along the floor up to BASE, and from there straight up. It starts up when the floor shadow gets to BASE. */
  private over(g: Ctx, p: number, i: number) {
    if (p <= ALONG) return;
    const { l, r } = masks()[i], L: Pt[] = [], R: Pt[] = [], top = ((p - ALONG) / (1 - ALONG)) * SH.up;
    for (let y = BASE - top; y < 1000; y += y < BASE ? top / 24 : 8) {
      const w = y < BASE ? WIDTH : widthAt(y), m = Math.round((y < BASE ? Math.min(p - ALONG, (y - BASE + top) / WIDTH) : p - along(w)) * M);
      if (m < 0 || m >= M || Number.isNaN(l[m])) continue;
      const x = SH.x + (i - MID) * SH.gap * w - w / 2;
      L.push([x + l[m] * w, y]); R.push([x + r[m] * w, y]);
    }
    const pts = [...L, ...R.reverse()];
    pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  }

  /** Soft spots under everything that stands on the floor. */
  private contact(c: Ctx) {
    c.fillStyle = 'rgba(8,4,30,0.4)';
    for (const [x, r] of [[FOLDER_AT.x + FOLDER.w / 2 + 14, 193], [SAWYER.x + 12, 107], [HACKER.x + 12, 93], [MINER.x + 12, 91], [CARD_AT.x + CARD.w / 2 + 8, 160]]) { c.save(); c.translate(x, BASE + 7); c.scale(1, 0.16); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.restore(); }
  }

  // ------------------------------------------------------------------ poses, all from the time alone
  private poseSaw(t: number) {
    const I = INTRO, work = t < I.freeze, w = Math.min(t, I.freeze) - I.dive[0], ph = (w / I.stroke) * TAU, str = Math.sin(ph) * (work ? 1 : 1 - seg(t, I.freeze, I.freeze + 0.1));
    const stare = easeOut(seg(t, I.freeze, I.freeze + 0.16)), hop = Math.sin(Math.PI * seg(t, I.freeze, I.freeze + 0.26)) * 24, sag = easeInOut(seg(t, I.drop - 0.1, I.drop + 0.35)), run = flee(t, 0.04);
    const sx = 1 + sag * 0.05 - run.up * 0.06, sy = 1 - sag * 0.08 + run.up * 0.09;
    return { work, w, ph, str, stare, sag, sx, sy, x: SAWYER.x + str * 30 + stare * 26, y: BASE - SAWYER.r * sy + 4 - hop - run.up * 90, yaw: run.yaw, turn: Math.PI / 2 + str * 0.05 + sag * 0.12 };
  }
  private poseHacker(t: number) {
    const I = INTRO, q = seg(t, I.turn[0], I.turn[1]);
    // types, hops when a window opens, turns round, runs
    let hop = 0; for (const a of I.windows) hop = Math.max(hop, Math.sin(Math.PI * seg(t, a - 0.08, a + 0.16)) * 22);
    const type = t < I.turn[0] ? Math.sin(t * 24) * 2.2 * (Math.sin(t * 3.1) > -0.5 ? 1 : 0) : 0;
    const run = flee(t, 0), yaw = lerp(Math.PI, 0, smooth(q)) + run.yaw;
    const end = easeOut(seg(t, I.turn[1] - 0.2, I.turn[1])), sway = Math.sin(t * 2.4) * 0.03 * (1 - seg(q, 0, 0.1));
    return { x: HACKER.x + Math.sin(yaw) * -5, y: BASE - HACKER.r + 4 - hop - Math.abs(type) - Math.sin(Math.PI * seg(t, I.turn[1] - 0.1, I.turn[1] + 0.14)) * 14 - run.up * 80, yaw, end, turn: sway, sx: 1 - 0.05 * Math.sin(yaw) };
  }
  private poseMiner(t: number) {
    const I = INTRO, s = swings(t), q = s - Math.floor(s);
    // a hit at q = 0: rest, wind up, strike
    const up = easeInOut(seg(q, 0.12, 0.66)) * (1 - easeIn(seg(q, 0.78, 1))), scared = easeOut(seg(t, I.idle, I.idle + 0.16)), run = flee(t, 0.02);
    return { up: lerp(up, 1, scared), s, scared, x: MINER.x + up * 12 + scared * 8, y: BASE - MINER.r + 4 - Math.sin(Math.PI * seg(t, I.idle, I.idle + 0.26)) * 20 - up * 5 - run.up * 80, yaw: run.yaw, lean: lerp(-0.1, 0.09, lerp(up, 1, scared)) };
  }

  private faces(t: number): Face[] {
    const I = INTRO, S = this.poseSaw(t), H = this.poseHacker(t), N = this.poseMiner(t), blink = (a: number) => t > a && t < a + 0.09;
    const shake = (k: number, seed: number) => Math.sin(t * 43 + seed) * 0.09 * k;
    // the saw: on the work, then wide, a look to the side, and straight at us
    const T = t - I.freeze, us = smooth(seg(T, 0.24, 0.34)), sl: Pt = T < 0 ? [-1.7 + S.str * 0.2, 0.35] : [lerp(lerp(-1.7, -2.1, S.stare), 0, us), lerp(-0.2, 0.1, us)];
    const ml: Pt = [lerp(-1.9, -0.5, N.scared) + (1 - N.scared) * N.up * 0.3, lerp(0.9, -0.2, N.scared) - (1 - N.scared) * N.up * 0.8];
    return [
      { x: S.x, y: S.y, r: SAWYER.r, look: [sl[0] + shake(S.stare * 0.5, 0), sl[1]], fear: S.stare * 0.95, shut: blink(11) || blink(I.freeze + 0.22) || blink(I.logo + I.words[3] + 0.33), yaw: S.yaw },
      { x: H.x, y: H.y, r: HACKER.r, look: [shake(H.end, 2), -0.4 - H.end * 0.4], fear: H.end, shut: false, yaw: H.yaw },
      { x: N.x, y: N.y, r: MINER.r, look: [ml[0] + shake(N.scared, 4), ml[1]], fear: N.scared * 0.95, shut: blink(14.9) || blink(17.9), yaw: N.yaw },
    ];
  }

  // ------------------------------------------------------------------ everybody at work
  private actors(c: Ctx, t: number) {
    const I = INTRO, S = this.poseSaw(t), H = this.poseHacker(t), N = this.poseMiner(t), { str, w, work } = S;
    // ---- the one at the terminals
    this.crew.hacker.draw(c, H.x, H.y, HACKER.r, H.turn, H.sx, 1);
    c.save(); c.translate(H.x, H.y); c.scale(H.sx, 1); c.rotate(H.turn); headphones(c, HACKER.r); c.restore();

    // ---- the folder; the cut gets longer with the work
    const F = FOLDER_AT, cutY = F.y + FOLDER.cut, depth = lerp(286, 326, seg(t, I.dive[0], I.freeze)), shiver = work ? Math.cos(S.ph) * 1.6 : 0;
    c.save(); c.translate(F.x + shiver, F.y); folder(c, depth, -0.012 * seg(t, I.dive[0], I.freeze) * (1 + 0.4 * str)); c.restore();

    // ---- the saw: the whole blade is seen, only the teeth are inside the folder; the handle is in front of the virus
    const drop = t - I.drop, edge = F.x + FOLDER.w + 3 + shiver, grip = { x: SAWYER.x - 146 + str * 44, y: cutY - 12 };
    const held = (clip: () => void) => { c.save(); c.beginPath(); clip(); c.clip(); c.translate(grip.x, grip.y); c.rotate(-0.015 + str * 0.008); saw(c); c.restore(); };
    if (drop < 0) held(() => { c.rect(edge, 0, 3000, 2000); c.rect(0, 0, edge, cutY + 1); });
    const n = Math.floor(w / I.stroke);
    for (let i = Math.max(0, n - 3); i <= n; i++) if (i * I.stroke + I.dive[0] < I.freeze - 0.1) chips(c, 50 + i, t - I.dive[0] - i * I.stroke - 0.06, F.x + FOLDER.w + 8, cutY + 10, BASE + 12, 1, ['#ffd23c', '#e0a310']);
    this.crew.sawyer.draw(c, S.x, S.y, SAWYER.r, S.turn, S.sx, S.sy);
    if (drop < 0) held(() => c.rect(grip.x - 54, 0, 2000, 2000));

    // ---- the miner: card, coins that fly out on every hit, pickaxe
    const hits = Math.floor(N.s), since = (N.s - hits) * DIG + Math.max(0, t - I.idle), run = Math.min(t, I.idle), a = Math.max(0, t - I.idle);
    const jolt = t < I.idle ? ring(since, 0, 60, 16) : 0;
    c.save(); c.translate(CARD_AT.x, CARD_AT.y + jolt * 3); c.rotate(jolt * 0.008); card(c, run * 19 + (19 * (1 - Math.exp(-a * 1.4))) / 1.4, 19 * Math.exp(-a * 1.4), t, lerp(1, 0.15, seg(a, 0.2, 0.9))); c.restore();
    for (let i = 0; i <= Math.min(hits, 14); i++) {
      const age = t - I.dive[0] - i * DIG; if (age < 0) continue;
      const r = rng(300 + i), f = clamp01(age / 0.62), tx = CARD_AT.x - 22 + r() * 262, ty = BASE + 26 + (i % 3) * 15, hy = CARD_AT.y - CARD.h;
      const x = lerp(CARD_AT.x + 170, tx, f), y = lerp(hy, ty, f) - Math.sin(Math.PI * f) * (150 + r() * 50), flat = f >= 1;
      c.save(); c.translate(x, y); if (flat) c.scale(1, 0.5); coin(c, 21, flat ? 1 : Math.cos(age * 17) * 0.85 + 0.15 || 0.1); c.restore();
    }
    if (t < I.idle) chips(c, 80 + hits, since, CARD_AT.x + 172, CARD_AT.y - CARD.h + 4, BASE + 12, -1, ['#b49bff', '#4a4480']);
    this.crew.miner.draw(c, N.x, N.y, MINER.r, N.lean);
    c.save(); c.translate(N.x, N.y); c.rotate(N.lean); hardHat(c, MINER.r); c.restore();
    c.save(); c.translate(N.x - 88, N.y + 28); c.rotate(lerp(-0.86, 0.3, N.up) + (N.scared ? Math.sin(t * 41) * 0.012 : 0)); pickaxe(c); c.restore();

    // ---- the saw on its own, on the floor in front
    if (drop >= 0) {
      const fall = easeIn(seg(t, I.drop, I.clang)) * 0.6 + seg(t, I.drop, I.clang) ** 2 * 0.4, after = Math.max(0, t - I.clang), b = Math.abs(Math.sin(after * 15)) * Math.exp(-after * 9) * 34;
      c.save(); c.translate(grip.x + fall * 6, lerp(grip.y, BASE + 46, fall) - b); c.rotate(fall * -0.06 + ring(t, I.clang, 30, 9) * 0.05); saw(c); c.restore();
    }
  }
}
