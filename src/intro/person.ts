import { INTRO } from '../config/intro';
import { TAU, poly } from '../render/paper/util';
import { easeInOut, lerp, mix, seg, sheet, smooth, type Ctx } from './util';

/** The owner of the computer: from behind, and later only a fist. Metres, the origin stands on the floor, y goes down. */
const SX = 0.014, SY = 0.02; // paper shadow
const SKIN = '#e3b08f', SKIN2 = '#c48a6c', HAIR = '#17132f';

const STEPS = 4, SLOW = 1.3;
/** When step `n` (1..STEPS) lands. */
export const stepAt = (n: number) => { const [a, b] = INTRO.walk; return lerp(a, b, 1 - (1 - n / STEPS) ** (1 / SLOW)); };
/** Where the person is: the steps go with the way covered, so the feet do not slide. */
export function walker(t: number) {
  const w = seg(t, INTRO.walk[0], INTRO.walk[1]), p = 1 - (1 - w) ** SLOW;
  return { x: lerp(-0.56, -0.36, p), z: lerp(0.35, 2.16, p), step: p * STEPS, go: 1 - smooth(seg(p, 0.86, 1)), lean: easeInOut(seg(w, 0.72, 1)) };
}

/**
 * `step` counts steps (whole: both feet on the floor; half: one passes the other), `go` 0..1 is how much of a walk it is,
 * `lean` 0..1 bends towards the screen at the end.
 */
export function person(c: Ctx, step: number, go: number, lit: number, lean: number) {
  const A = mix('#4f478f', '#6f63c9', lit), B = mix('#3a3372', '#52479f', lit), RIM = mix('#4f478f', '#a99cf5', lit);
  // s: which leg carries (-1 left, 1 right), fullest in the middle of a step; w: which leg is in front, fullest when both feet are down
  const s = Math.sin(step * Math.PI) * go, w = Math.cos(step * Math.PI) * go;
  // the body rises over the straight leg and drops when the feet are apart; the weight goes over the leg that carries
  const bob = (go - Math.abs(s)) * 0.036, sway = s * 0.036, hip = s * 0.045, tilt = s * 0.045, turn = w * 0.02;
  c.save(); c.translate(sway, 0);
  // legs: the foot that swings is off the floor, its sole towards us
  for (const q of [-1, 1]) {
    const up = Math.max(0, -s * q), ahead = Math.max(0, w * q), foot = -0.05 - up * 0.12 - ahead * 0.05, fx = q * 0.105 - sway * (1 - up), kx = q * (0.112 + up * 0.02), ky = -0.5 - up * 0.04, hy = -0.92 + bob - hip * q * 0.5;
    sheet(c, () => poly(c, [[q * 0.1 - 0.1, hy], [q * 0.1 + 0.1, hy], [kx + 0.078, ky], [fx + 0.062, foot], [fx - 0.062, foot], [kx - 0.078, ky]]), q < 0 ? '#1d1942' : '#262155', SX, SY);
    c.fillStyle = 'rgba(8,4,30,0.35)'; poly(c, [[kx - 0.07, ky + 0.01], [kx + 0.07, ky - 0.015], [kx + 0.066, ky + 0.012]]); c.fill();
    sheet(c, () => { c.beginPath(); c.roundRect(fx - 0.07, foot - 0.035, 0.14, 0.085 + up * 0.05, 0.03); }, '#eeebf8', SX, SY);
    c.fillStyle = up > 0.15 ? '#8577ff' : '#c9bcff'; c.beginPath(); c.roundRect(fx - 0.058, foot + 0.02, 0.116, 0.022 + up * 0.06, 0.012); c.fill();
  }
  c.translate(0, bob);
  c.save(); c.translate(0, -0.85); c.rotate(tilt); c.translate(0, 0.85 + lean * 0.02);
  // arms: against the legs. The one in front of the body is bent and looks shorter, the one behind hangs lower and wider
  for (const q of [-1, 1]) {
    const front = Math.max(0, -w * q), behind = Math.max(0, w * q), y = -0.83 - front * 0.12 + behind * 0.025 - lean * 0.05, x = q * (0.29 - front * 0.045 + behind * 0.02), ex = q * (0.315 + (front + behind) * 0.02 + lean * 0.03), ey = -1.1 - front * 0.02;
    sheet(c, () => { c.beginPath(); c.ellipse(x + q * 0.008, y + 0.045, 0.046, 0.056, q * -0.2, 0, TAU); }, SKIN, SX, SY);
    c.fillStyle = SKIN2; c.beginPath(); c.ellipse(x - q * 0.026, y + 0.052, 0.015, 0.032, q * 0.2, 0, TAU); c.fill();
    sheet(c, () => { c.beginPath(); c.moveTo(q * 0.12, -1.45); c.quadraticCurveTo(q * 0.26, -1.45, q * 0.285, -1.3); c.quadraticCurveTo(ex + q * 0.025, ey, x + q * 0.062, y); c.lineTo(x - q * 0.056, y + 0.012); c.quadraticCurveTo(ex - q * 0.1, ey, q * 0.16, -1.2); c.closePath(); }, q < 0 ? B : A, SX, SY);
    c.fillStyle = 'rgba(8,4,30,0.17)'; poly(c, [[ex - q * 0.075, ey - 0.02], [ex + q * 0.004, ey + 0.006], [ex - q * 0.07, ey + 0.022]]); c.fill();
    sheet(c, () => poly(c, [[x + q * 0.069, y - 0.045], [x + q * 0.065, y + 0.004], [x - q * 0.058, y + 0.016], [x - q * 0.062, y - 0.033]]), q < 0 ? '#3f377f' : B);
  }
  // hoodie
  const torso = () => { c.beginPath(); c.moveTo(-0.09, -1.5); c.lineTo(0.09, -1.5); c.quadraticCurveTo(0.22, -1.47, 0.235, -1.36); c.quadraticCurveTo(0.238, -1.05, 0.215 + hip * 0.2, -0.8); c.lineTo(-0.215 + hip * 0.2, -0.8); c.quadraticCurveTo(-0.238, -1.05, -0.235, -1.36); c.quadraticCurveTo(-0.22, -1.47, -0.09, -1.5); c.closePath(); };
  sheet(c, torso, A, SX, SY);
  c.save(); torso(); c.clip();
  c.fillStyle = B; poly(c, [[-0.3, -1.6], [-0.07 + turn, -1.6], [-0.12 + turn, -0.7], [-0.3, -0.7]]); c.fill();
  c.fillStyle = RIM; poly(c, [[0.205 + turn, -1.6], [0.3, -1.6], [0.3, -0.7], [0.185 + turn, -0.7]]); c.fill();
  // folds that change with the weight, the hem
  c.fillStyle = 'rgba(8,4,30,0.2)'; poly(c, [[0.21, -1.0 - s * 0.03], [0.02, -0.93 + s * 0.02], [0.21, -0.955]]); c.fill(); poly(c, [[-0.22, -1.04 + s * 0.03], [-0.05, -0.95 - s * 0.02], [-0.22, -0.98]]); c.fill();
  c.fillStyle = B; c.fillRect(-0.3, -0.865, 0.6, 0.1); c.fillStyle = 'rgba(8,4,30,0.18)'; for (let i = 0; i < 12; i++) c.fillRect(-0.21 + i * 0.037, -0.862, 0.008, 0.07);
  c.restore();
  // neck and head: the head stays level while the shoulders rock, and bends to the screen at the end
  sheet(c, () => { c.beginPath(); c.roundRect(-0.055, -1.58, 0.11, 0.12, 0.02); }, SKIN2);
  c.save(); c.translate(turn * 0.6, -1.55 + lean * 0.035); c.rotate(-tilt * 0.9 + lean * 0.05); c.translate(0, 1.55);
  for (const q of [-1, 1]) sheet(c, () => { c.beginPath(); c.ellipse(q * 0.108, -1.645, 0.022, 0.034, 0, 0, TAU); }, q < 0 ? SKIN2 : SKIN, SX, SY);
  sheet(c, () => { c.beginPath(); c.ellipse(0, -1.65, 0.104, 0.125, 0, 0, TAU); }, SKIN, SX, SY);
  const j = bob * 0.35; // the tufts lag behind
  sheet(c, () => poly(c, [[-0.112, -1.6], [-0.128, -1.7], [-0.1, -1.79], [-0.065, -1.8], [-0.05, -1.845 - j], [0.005, -1.81], [0.05, -1.835 - j], [0.07, -1.795], [0.112, -1.765 - j], [0.126, -1.69], [0.11, -1.6], [0.07, -1.572], [0.045, -1.59], [0.01, -1.56], [-0.03, -1.585], [-0.075, -1.566]]), HAIR, SX, SY);
  c.fillStyle = mix('#17132f', '#3a3272', lit); poly(c, [[0.05, -1.835 - j], [0.07, -1.795], [0.112, -1.765 - j], [0.126, -1.69], [0.11, -1.6], [0.088, -1.585], [0.09, -1.7], [0.03, -1.78]]); c.fill();
  c.fillStyle = mix('#1f1a3e', '#2a2358', lit); poly(c, [[-0.05, -1.78], [-0.02, -1.79], [-0.05, -1.64]]); c.fill(); poly(c, [[-0.09, -1.74], [-0.075, -1.76], [-0.085, -1.64]]); c.fill();
  c.restore();
  // hood
  const low = -1.32 - bob * 0.3;
  sheet(c, () => { c.beginPath(); c.moveTo(-0.15, -1.475); c.quadraticCurveTo(-0.13, -1.545, -0.06, -1.54); c.quadraticCurveTo(0, -1.5, 0.06, -1.54); c.quadraticCurveTo(0.13, -1.545, 0.15, -1.475); c.quadraticCurveTo(0.09, low, 0, low + 0.02); c.quadraticCurveTo(-0.09, low, -0.15, -1.475); c.closePath(); }, B, SX, SY);
  c.strokeStyle = 'rgba(8,4,30,0.25)'; c.lineWidth = 0.007; c.beginPath(); c.moveTo(0, -1.49); c.quadraticCurveTo(0.012, -1.4, 0, -1.315); c.stroke();
  c.restore(); c.restore();
}

/**
 * A fist held upright, thumb on top: it lands on the side of the little finger. The right hand seen from the palm, so the four
 * fingers lie curled one under another. The origin is the bottom of the fist, the forearm goes off to the right and down by `a`.
 */
export function fist(c: Ctx, a: number, squash: number) {
  c.save(); c.scale(1.5, 1.5);
  c.save(); c.translate(0.02, -0.045); c.rotate(a);
  sheet(c, () => poly(c, [[0.07, -0.04], [1.1, -0.125], [1.1, 0.125], [0.07, 0.038]]), '#6f63c9', 0.01, 0.014);
  c.fillStyle = '#52479f'; poly(c, [[0.07, 0.01], [1.1, 0.03], [1.1, 0.125], [0.07, 0.038]]); c.fill();
  c.fillStyle = 'rgba(8,4,30,0.22)'; for (const x of [0.2, 0.34, 0.52]) { poly(c, [[x, -0.033 - x * 0.08], [x + 0.03, 0.01], [x + 0.014, -0.034 - x * 0.08]]); c.fill(); }
  sheet(c, () => poly(c, [[-0.01, -0.032], [0.08, -0.034], [0.08, 0.034], [-0.01, 0.034]]), SKIN2);
  sheet(c, () => { c.beginPath(); c.roundRect(0.056, -0.05, 0.05, 0.098, 0.01); }, '#8a7ee0', 0.005, 0.007);
  c.strokeStyle = 'rgba(8,4,30,0.2)'; c.lineWidth = 0.003; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(0.062, -0.034 + i * 0.017); c.lineTo(0.1, -0.034 + i * 0.017); c.stroke(); }
  c.restore();
  c.rotate(a * 0.3); c.scale(1 + squash * 0.1, 1 - squash * 0.16);
  const line = 'rgba(90,40,30,0.5)', H = 0.0235;
  // the back of the hand and the heel of the palm
  sheet(c, () => { c.beginPath(); c.moveTo(-0.034, -0.098); c.quadraticCurveTo(0.03, -0.108, 0.05, -0.08); c.lineTo(0.054, -0.026); c.quadraticCurveTo(0.046, 0, 0.018, 0); c.lineTo(-0.034, 0); c.closePath(); }, SKIN, 0.01, 0.014);
  c.fillStyle = SKIN2; c.beginPath(); c.moveTo(0.012, -0.066); c.quadraticCurveTo(0.044, -0.05, 0.054, -0.028); c.quadraticCurveTo(0.046, 0, 0.018, 0); c.lineTo(0.004, 0); c.closePath(); c.fill();
  // four fingers, the index on top; the tips are pressed into the palm
  for (let i = 3; i >= 0; i--) {
    const y = -0.094 + i * H, out = [0.004, 0.008, 0.005, -0.003][i], tip = [0.02, 0.023, 0.02, 0.013][i];
    sheet(c, () => { c.beginPath(); c.roundRect(-0.056 - out, y, 0.056 + out + tip, H + 0.001, 0.0108); }, i % 2 ? '#dda888' : SKIN, 0.0015, 0.003, line);
    c.fillStyle = 'rgba(255,225,205,0.45)'; c.beginPath(); c.roundRect(-0.05 - out, y + 0.0035, 0.034, 0.004, 0.002); c.fill();
    c.strokeStyle = line; c.lineWidth = 0.0014; c.beginPath(); c.moveTo(-0.02 - out * 0.5, y + 0.004); c.quadraticCurveTo(-0.017 - out * 0.5, y + H / 2, -0.02 - out * 0.5, y + H - 0.003); c.stroke();
  }
  // the thumb lies over the first two
  sheet(c, () => { c.beginPath(); c.moveTo(0.05, -0.078); c.quadraticCurveTo(0.04, -0.112, 0.006, -0.112); c.lineTo(-0.02, -0.104); c.quadraticCurveTo(-0.046, -0.092, -0.044, -0.077); c.quadraticCurveTo(-0.038, -0.064, -0.02, -0.07); c.lineTo(0.004, -0.078); c.quadraticCurveTo(0.024, -0.076, 0.034, -0.056); c.closePath(); }, '#efc3a4', 0.003, 0.005, line);
  c.fillStyle = '#ffe3d1'; c.beginPath(); c.ellipse(-0.032, -0.083, 0.009, 0.0062, -0.45, 0, TAU); c.fill();
  c.strokeStyle = line; c.lineWidth = 0.0014; c.beginPath(); c.moveTo(-0.004, -0.104); c.quadraticCurveTo(-0.001, -0.096, -0.004, -0.088); c.stroke();
  c.restore();
}
