import type { EyesId } from '../../config/skins';
import { INK, TAU, poly } from './util';

/**
 * Eyes: one layer over any shape. Each is drawn as a face seen from the front, then turned upside down: from above the lid is nearer the back
 * of the head and the pupils look where the virus goes. So a virus drawn nose down (the wardrobe, the lobby) has its face the right way up.
 */
type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx) => void;
export interface EyeArt { open: Draw; blink: Draw; hurt: Draw }
export const EYE_BOX = { w: 11, h: 6 };

const EX = 1.85; // eye spacing (half)
const flip = (draw: Draw): Draw => (c) => { c.save(); c.scale(1, -1); draw(c); c.restore(); };
const pair = (f: (c: Ctx, s: 1 | -1) => void): Draw => (c) => { for (const s of [-1, 1] as const) { c.save(); c.translate(s * EX, 0); f(c, s); c.restore(); } };
const ov = (c: Ctx, x: number, y: number, rx: number, ry: number, col: string) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); };
const line = (c: Ctx, col: string, w: number, d: string) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(new Path2D(d)); };

/** A closed lid, `r` half as wide. */
const lid = (c: Ctx, x: number, y: number, r = 1, col = INK) => line(c, col, 0.62, `M${x - r} ${y + 0.2}Q${x} ${y + 0.2 + r * 0.55} ${x + r} ${y + 0.2}`);
/** > <: `s` is the side of the face. */
const wince = (c: Ctx, x: number, y: number, s: number, k = 1, col = INK) => line(c, col, 0.66, `M${x + s * 0.85 * k} ${y - 1.1 * k}L${x - s * 0.75 * k} ${y}L${x + s * 0.85 * k} ${y + 1.1 * k}`);
const cross = (c: Ctx, x: number, y: number, r: number) => line(c, INK, 0.72, `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`);

const BLINK: Draw = (c) => { for (const s of [-1, 1]) lid(c, s * EX, 0); };
const HURT: Draw = (c) => { for (const s of [-1, 1]) wince(c, s * EX, 0, s); };
const TRIO = [[-2.5, 0.5, 0.95], [0, -0.7, 1.15], [2.5, 0.5, 0.95]] as const;
const visor = (c: Ctx) => { c.fillStyle = INK; c.beginPath(); c.roundRect(-4, -1.35, 8, 2.7, 1.3); c.fill(); };
const GLINT = '#c9f6ff';
const glasses = (c: Ctx) => { for (const s of [-1, 1]) { ov(c, s * 2.1, 0, 1.75, 1.75, '#fff'); c.strokeStyle = INK; c.lineWidth = 0.6; c.beginPath(); c.arc(s * 2.1, 0, 1.75, 0, TAU); c.stroke(); } line(c, INK, 0.6, 'M-.4 -.2H.4'); };

const eye = (open: Draw, blink = BLINK, hurt = HURT): EyeArt => ({ open: flip(open), blink: flip(blink), hurt: flip(hurt) });
export const EYE_ART: Record<EyesId, EyeArt> = {
  ink: eye(pair((c) => ov(c, 0, 0, 1.05, 1.52, INK))),
  white: eye(pair((c) => { ov(c, 0, 0, 1.35, 1.65, '#fff'); ov(c, 0, 0.25, 0.85, 1.1, INK); })),
  sparkle: eye(pair((c) => { ov(c, 0, 0, 1.45, 1.75, INK); ov(c, 0.45, -0.65, 0.55, 0.55, '#fff'); ov(c, -0.4, 0.7, 0.28, 0.28, '#fff'); })),
  sleepy: eye(pair((c) => { c.save(); c.beginPath(); c.rect(-2, -0.3, 4, 3); c.clip(); ov(c, 0, 0, 1.55, 1.75, '#fff'); ov(c, 0, 0.35, 0.95, 1.1, INK); c.restore(); line(c, INK, 0.55, 'M-1.5 -.3H1.5'); })),
  sly: eye(pair((c, s) => { poly(c, [[-s * 2, -1.0], [s * 2, -1.9], [s * 2, 2], [-s * 2, 2]]); c.clip(); poly(c, [[-s * 1.7, -0.1], [s * 1.7, -1.4], [s * 1.7, 2], [-s * 1.7, 2]]); c.clip(); ov(c, 0, 0, 1.4, 1.65, '#fff'); ov(c, -s * 0.2, 0.3, 0.75, 0.95, INK); })),
  derp: eye(pair((c, s) => { const r = s < 0 ? 1.75 : 1.15; ov(c, 0, 0, r, r, '#fff'); ov(c, s * r * 0.35, s * r * 0.3, r * 0.45, r * 0.45, INK); })),
  cyclops: eye((c) => { ov(c, 0, 0, 2.3, 2.1, '#fff'); ov(c, 0, 0.15, 1.2, 1.35, INK); ov(c, 0.45, -0.4, 0.4, 0.4, '#fff'); },
    (c) => lid(c, 0, -0.1, 1.9), (c) => cross(c, 0, 0, 1.25)),
  // the odd eye is the one at the nose, so this one is not turned over
  trio: { open: (c) => { for (const [x, y, r] of TRIO) { ov(c, x, y, r + 0.3, r + 0.3, '#fff'); ov(c, x, y, r * 0.72, r * 0.72, INK); } },
    blink: flip((c) => { for (const [x, y, r] of TRIO) lid(c, x, -y, r * 0.95); }), hurt: flip((c) => { wince(c, -2.6, -0.5, -1, 0.8); cross(c, 0, 0.7, 0.8); wince(c, 2.6, -0.5, 1, 0.8); }) },
  pixel: eye(pair((c) => { c.fillStyle = '#fff'; c.fillRect(-1.3, -1.5, 2.6, 3); c.fillStyle = INK; c.fillRect(-0.3, -0.3, 1.3, 1.5); })),
  dizzy: eye(pair((c) => { ov(c, 0, 0, 1.6, 1.6, '#fff'); c.strokeStyle = INK; c.lineWidth = 0.42; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i * 0.31, r = 0.1 + i * 0.029; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); })),
  visor: eye((c) => { visor(c); c.fillStyle = GLINT; c.beginPath(); c.roundRect(-3.1, -0.6, 3.6, 1, 0.5); c.fill(); },
    (c) => { visor(c); line(c, GLINT, 0.4, 'M-2.9 0H2.9'); }, (c) => { visor(c); for (const s of [-1, 1]) wince(c, s * EX, 0, s, 0.7, GLINT); }),
  glasses: eye((c) => { glasses(c); for (const s of [-1, 1]) ov(c, s * 2, 0.2, 0.7, 0.85, INK); },
    (c) => { glasses(c); for (const s of [-1, 1]) lid(c, s * 2.1, -0.1, 0.85); }, (c) => { glasses(c); for (const s of [-1, 1]) wince(c, s * 2.1, 0, s, 0.7); }),
};
