import { clamp01, invLerp, lerp } from '../core/math';
export { clamp01, lerp, smooth } from '../core/math';

/** Progress 0..1 of time `t` between a and b. */
export const seg = (t: number, a: number, b: number) => invLerp(a, b, t);
export const easeIn = (x: number) => x * x * x;
export const easeOut = (x: number) => 1 - (1 - x) ** 3;
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
export const backOut = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
/** A knock that starts at 1 and rings out; 0 before it happens. */
export const ring = (t: number, at: number, freq: number, decay: number) => (t < at ? 0 : Math.exp(-(t - at) * decay) * Math.cos((t - at) * freq));

export type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
  return [cv, cv.getContext('2d')!];
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Between two #rrggbb colours. */
export function mix(a: string, b: string, k: number) {
  const A = rgb(a), B = rgb(b), q = clamp01(k);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], q))).join(',')})`;
}

export const SHADOW = 'rgba(8,4,30,0.5)';
/** One flat paper sheet with its hard offset shadow. */
export function sheet(c: Ctx, path: () => void, col: string | CanvasGradient, dx = 0, dy = 0, sh = SHADOW) {
  if (dx || dy) { c.save(); c.translate(dx, dy); path(); c.fillStyle = sh; c.fill(); c.restore(); }
  path(); c.fillStyle = col; c.fill();
}

/** Size of a full-screen canvas in device pixels, not more than it is worth. */
export function fitScreen(cv: HTMLCanvasElement, w: number, h: number, dpr: number) {
  const k = Math.min(dpr, 2560 / w, 2);
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
}
/** Draws in design pixels, 1920 x 1080, centred; other proportions see more around it. */
export function onScreen(c: Ctx, w: number, h: number, fn: () => void) {
  const s = Math.min(w / 1920, h / 1080);
  c.setTransform(s, 0, 0, s, (w - 1920 * s) / 2, (h - 1080 * s) / 2);
  fn();
  c.setTransform(1, 0, 0, 1, 0, 0);
}
