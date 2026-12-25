import { EYES_DEFAULT, SKIN_DEFAULT, type Look } from '../config/skins';
import type { BossId } from '../core/types';
import { BOSS_SIZE, VIRUS_SIZE } from '../render/paper/api';
import { BOSS_ART } from '../render/paper/bosses';
import { INK, TAU, type Pt } from '../render/paper/util';
import { eyeArt, eyeSize, lookKey, virusPieces } from '../render/paper/virus';
import { canvas, lerp, type Ctx } from './util';

/** Who is in the picture: three viruses and the row of bosses. Shared by the scene in the folder and by the chase. */

/** The bosses left to right, as they stand behind the camera of the folder scene; the one in the middle leads. */
export const ROW: BossId[] = ['gc', 'kaspersky', 'gemini', 'chatgpt', 'defender', 'claude', 'mcafee'];
export const MID = (ROW.length - 1) / 2;
export const SHADE = '#170f4a';
export const M = 480; // px of a shadow mask

export interface Mask {
  /** The shadow of an icon: its silhouette with the sign cut out, so light falls through it. */
  cv: HTMLCanvasElement;
  /** The plain outline without any sign: left and right edge of every row, 0..1; NaN where the row is empty. */
  l: Float32Array; r: Float32Array;
}
function mask(id: BossId): Mask {
  const a = BOSS_ART[id], [cv, c] = canvas(M, M), k = M / (BOSS_SIZE + 3);
  c.translate(M / 2, M / 2); c.scale(k, k);
  a.body.draw(c);
  const im = c.getImageData(0, 0, M, M), d = im.data;
  if (id === 'claude') {
    // without the white border: it fills the gaps between the thin rays. Orange stays, white and ink go.
    for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.max(0, Math.min(255, ((d[i] - d[i + 2]) / 130) * 255));
    c.putImageData(im, 0, 0);
  }
  const l = new Float32Array(M).fill(NaN), r = new Float32Array(M).fill(NaN);
  for (let y = 0; y < M; y++) {
    let a0 = -1, b0 = -1;
    for (let x = 0; x < M; x++) if (d[(y * M + x) * 4 + 3] > 120) { if (a0 < 0) a0 = x; b0 = x; }
    if (a0 >= 0) { l[y] = a0 / M; r[y] = (b0 + 1) / M; }
  }
  if (id === 'claude') { // one blob instead of a comb of rays
    const L = l.slice(), R = r.slice(), n = 34;
    for (let y = 0; y < M; y++) if (!Number.isNaN(L[y])) for (let j = Math.max(0, y - n); j < Math.min(M, y + n); j++) if (!Number.isNaN(L[j])) { l[y] = Math.min(l[y], L[j]); r[y] = Math.max(r[y], R[j]); }
  }
  c.globalCompositeOperation = 'source-in'; c.fillStyle = SHADE; c.fillRect(-60, -60, 120, 120);
  c.globalCompositeOperation = 'destination-out';
  a.glyph?.draw(c);
  return { cv, l, r };
}
let made: Mask[] | null = null;
export const masks = () => (made ??= ROW.map(mask));

/** A virus painted once: the body and its paper shadow. */
export class Body {
  private img: HTMLCanvasElement;
  private dark: HTMLCanvasElement;
  /** `front`: nose down, the way the player sees it in the wardrobe. */
  constructor(look: Look, front = false) {
    const k = 28, v = virusPieces(look).body, make = (ink: boolean) => {
      const [cv, c] = canvas(v.w * k, v.h * k);
      c.translate(cv.width / 2, cv.height / 2); c.scale(k, k); if (front) c.rotate(Math.PI); v.draw(c);
      if (ink) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = 'rgba(8,4,30,0.5)'; c.fillRect(0, 0, cv.width, cv.height); }
      return cv;
    };
    this.img = make(false); this.dark = make(true);
  }
  draw(c: Ctx, x: number, y: number, r: number, turn: number, sx = 1, sy = 1) {
    for (const [im, dx, dy] of [[this.dark, 0.075, 0.115], [this.img, 0, 0]] as const) { c.save(); c.translate(x + dx * r, y + dy * r); c.scale(sx, sy); c.rotate(turn); c.drawImage(im, -r, -r, r * 2, r * 2); c.restore(); }
  }
}

export interface Crew {
  sawyer: Body; hacker: Body; miner: Body;
  /** The player's own eyes, when they are more than the plain ones: those play their part, wide with fear, like everybody's. `u` = 1 game unit. */
  own: ((c: Ctx, shut: boolean) => void) | null;
}
export const LOOK0: Look = { color: 0, skin: SKIN_DEFAULT, eyes: EYES_DEFAULT };
let crew: { key: string; crew: Crew } | null = null;
/** The sawyer is the player; the other two take colours that differ from it, and the miner never matches its yellow hat. */
export function crewOf(look: Look): Crew {
  const key = lookKey(look);
  if (crew?.key !== key) {
    const [a, b] = [1, 3, 2].filter((x) => x !== look.color), art = eyeArt(look), k = eyeSize(look.skin) * 1.25;
    const own = look.eyes === 'ink' || look.eyes === 'white' ? null : (c: Ctx, shut: boolean) => { c.save(); c.rotate(Math.PI); c.scale(k, k); (shut ? art.blink : art.open)(c); c.restore(); };
    crew = { key, crew: { sawyer: new Body(look, true), hacker: new Body({ ...LOOK0, color: a, skin: 'scallop' }), miner: new Body({ ...LOOK0, color: b, skin: 'cog' }), own } };
  }
  return crew.crew;
}

export interface Face { x: number; y: number; r: number; look: Pt; fear: number; shut: boolean; /** 0 looks at us, PI shows its back. */ yaw: number }
/** Eyes sit on a ball, so a virus can turn round: they come out from behind the edge. Frightened eyes are white, with a small pupil. */
export function eyes(c: Ctx, f: Face) {
  const u = (f.r * 2) / VIRUS_SIZE;
  c.save(); c.translate(f.x, f.y); c.scale(u, u);
  for (const s of [-1, 1]) {
    const a = f.yaw + s * 0.33, sq = Math.cos(a);
    if (sq <= 0.05) continue;
    c.save(); c.translate(Math.sin(a) * 5.7 + f.look[0] * sq, f.look[1]); c.scale(sq / Math.cos(0.33), 1);
    if (f.shut) { c.strokeStyle = INK; c.lineWidth = 0.75; c.lineCap = 'round'; c.beginPath(); c.moveTo(-1.15, 0.1); c.quadraticCurveTo(0, 0.85, 1.15, 0.1); c.stroke(); }
    else {
      const k = f.fear;
      c.fillStyle = INK; c.beginPath(); c.ellipse(0, 0, lerp(1.05, 1.78, k), lerp(1.52, 2.15, k), 0, 0, TAU); c.fill();
      if (k > 0.05) {
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, 1.45 * k, 1.82 * k, 0, 0, TAU); c.fill();
        c.fillStyle = INK; c.beginPath(); c.arc(Math.max(-0.7, Math.min(0.7, f.look[0] * 0.35)), Math.max(-0.95, Math.min(0.95, f.look[1] * 0.5)), lerp(1.2, 0.62, k), 0, TAU); c.fill();
      }
    }
    c.restore();
  }
  c.restore();
}
