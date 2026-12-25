/**
 * Hats seen from above, behind the eyes. Kept as drawings only: the author decided that hats do not go into the game (24.12.2026).
 * To look at them: /paper-preview.html?s=hats. The game does not import this file.
 */
import type { Piece } from './api';
import { disc, rot } from './design';
import { INK, TAU, piece, type Pt } from './util';

type Ctx = CanvasRenderingContext2D;
const P = (d: string) => new Path2D(d);
const pts = (q: Pt[]) => { const p = new Path2D(); q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
const oval = (x: number, y: number, rx: number, ry: number, a = 0) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, a, 0, TAU); return p; };
const fill = (c: Ctx, col: string, ...ps: Path2D[]) => { c.fillStyle = col; ps.forEach((p) => c.fill(p)); };
const line = (c: Ctx, col: string, w: number, d: string) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(P(d)); };

const Y = 2.5; // where a hat sits
const hat = (draw: (c: Ctx) => void): Piece => piece(21, 21, draw);
const cut = (c: Ctx, p: Path2D, col: string, w = 0.7) => { c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = w; c.stroke(p); c.fillStyle = col; c.fill(p); };
const star = (n: number, R: number, r: number, y = Y) => pts(Array.from({ length: n * 2 }, (_, i): Pt => { const [a, b] = rot([i % 2 ? r : R, 0], (i / n) * Math.PI - Math.PI / 2); return [a, b + y]; }));
export const DRAFT_HATS: { name: string; p: Piece }[] = [
  { name: 'Cap', p: hat((c) => { cut(c, P(`M-3.3 ${Y + 1}Q-3.9 9.2 0 9.2Q3.9 9.2 3.3 ${Y + 1}Z`), '#1f63bc'); cut(c, disc(3.7, 0, Y - 0.2), '#4cb4ff'); for (const a of [-90, 30, 150]) { const [x, y] = rot([3.5, 0], (a * Math.PI) / 180); line(c, '#1f7fd6', 0.45, `M0 ${Y - 0.2}L${x} ${y + Y - 0.2}`); } fill(c, '#fff', disc(0.65, 0, Y - 0.2)); }) },
  { name: 'Crown', p: hat((c) => { cut(c, star(7, 5, 3.5), '#ffd23c'); fill(c, '#e0a310', disc(2.7, 0, Y)); fill(c, '#6a46ff', disc(2, 0, Y)); for (let i = 0; i < 7; i++) { const [x, y] = rot([3.95, 0], (i / 7) * TAU - Math.PI / 2); fill(c, '#fff', disc(0.5, x, y + Y)); } }) },
  { name: 'Propeller', p: hat((c) => { cut(c, disc(3.7, 0, Y), '#ffd23c'); c.fillStyle = '#10a37f'; for (const a of [0, Math.PI]) { c.beginPath(); c.moveTo(0, Y); c.arc(0, Y, 3.7, a, a + Math.PI / 2); c.closePath(); c.fill(); } cut(c, oval(-2.9, Y - 1, 2.9, 0.95, 0.35), '#fff', 0.6); cut(c, oval(2.9, Y + 1, 2.9, 0.95, 0.35), '#fff', 0.6); cut(c, disc(0.8, 0, Y), '#6a46ff', 0.5); }) },
  { name: 'Headphones', p: hat((c) => { const d = 'M-6.6 .6Q0 3.4 6.6 .6'; line(c, INK, 2.3, d); line(c, '#6a46ff', 1.5, d); for (const s of [-1, 1]) { const p = new Path2D(); p.roundRect(s * 6.9 - 1.5, -2.4, 3, 5.6, 1.4); cut(c, p, '#3cf0b2'); } }) },
  { name: 'Hard hat', p: hat((c) => { cut(c, oval(0, Y - 0.3, 4.9, 4.4), '#e0a310'); cut(c, oval(0, Y + 0.3, 3.8, 3.8), '#ffd23c', 0.4); line(c, '#e0a310', 0.9, `M0 ${Y - 2.6}V${Y + 3.6}`); cut(c, disc(1.1, 0, Y - 2.6), '#fff', 0.5); }) },
  { name: 'Top hat', p: hat((c) => { cut(c, disc(4.7, 0, Y), '#3a3568'); fill(c, '#6a46ff', disc(3.2, 0, Y)); fill(c, '#252148', disc(2.6, 0, Y)); }) },
  { name: 'Wizard', p: hat((c) => { cut(c, oval(0, Y - 0.2, 5.1, 3.4), '#4a2fc0'); cut(c, P(`M-3 ${Y - 0.6}Q0 ${Y - 2.6} 3 ${Y - 0.6}Q2.6 5 -1.2 9.3Q-3 5.4 -3 ${Y - 0.6}Z`), '#6a46ff', 0.5); fill(c, '#ffd23c', star(5, 1.2, 0.5, Y + 0.7)); fill(c, '#ffd23c', disc(0.4, -0.9, 6.2)); }) },
  { name: 'Santa', p: hat((c) => { cut(c, P(`M-3.2 ${Y - 0.6}Q0 ${Y - 3} 3.2 ${Y - 0.6}Q3.6 4.8 5.2 7.4Q-1.6 8 -3.2 ${Y - 0.6}Z`), '#2f4deb'); const p = new Path2D(); p.roundRect(-4, Y - 2.6, 8, 2.1, 1); cut(c, p, '#fff', 0.5); cut(c, disc(1.4, 5.2, 7.2), '#fff', 0.5); }) },
  { name: 'Bow', p: hat((c) => { cut(c, P(`M0 ${Y}L-4.6 ${Y - 2.6}Q-5.4 ${Y} -4.6 ${Y + 2.6}Z`), '#b79cff'); cut(c, P(`M0 ${Y}L4.6 ${Y - 2.6}Q5.4 ${Y} 4.6 ${Y + 2.6}Z`), '#b79cff'); cut(c, disc(1.35, 0, Y), '#8561e6', 0.5); }) },
  { name: 'Sprout', p: hat((c) => { cut(c, P(`M0 ${Y}Q-1.6 ${Y - 3.4} -5 ${Y - 1.4}Q-3.4 ${Y + 1.9} 0 ${Y}Z`), '#b6ea3e'); cut(c, P(`M0 ${Y}Q1 ${Y + 3.6} 4.8 ${Y + 2.2}Q4 ${Y - 1.2} 0 ${Y}Z`), '#82b316'); cut(c, disc(0.75, 0, Y), '#5b7d10', 0.4); }) },
  { name: 'Halo', p: hat((c) => { c.beginPath(); c.arc(0, Y, 3.7, 0, TAU); c.strokeStyle = INK; c.lineWidth = 2.1; c.stroke(); c.strokeStyle = '#ffd23c'; c.lineWidth = 1.4; c.stroke(); }) },
  { name: 'Antenna', p: hat((c) => { for (const s of [-1, 1]) { const d = `M${s * 1.4} 0.6Q${s * 5.6} -1.6 ${s * 5.6} -6.6`; line(c, INK, 1.5, d); line(c, '#3cf0b2', 0.8, d); cut(c, disc(1.35, s * 5.6, -7.2), '#ffd23c', 0.6); } cut(c, oval(0, 1.6, 2.4, 1.6), '#14b886', 0.6); }) },
];
