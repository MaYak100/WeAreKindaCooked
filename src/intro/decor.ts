import { FONT, INK, TAU, poly, type Pt } from '../render/paper/util';
import { mix, sheet, type Ctx } from './util';

/** Small things of the room. Everything is drawn in millimetres: the origin is where it hangs or stands, y goes down. `lit` 0..1 is the light of the screen. */
const dim = (col: string, lit: number, k = 0.42) => mix(col, '#120d38', k * (1 - lit * 0.75));

/** A fan that turns fast: the blades leave a trail. `speed` in rad/s. */
export function fan(c: Ctx, r: number, angle: number, speed: number, n: number, col: string, hub: string) {
  const trail = Math.min(1, speed / 20) * (TAU / n) * 0.16;
  c.fillStyle = col;
  for (let k = 0; k < 5; k++) {
    c.globalAlpha = speed > 2 ? [0.6, 0.4, 0.28, 0.18, 0.1][k] : k ? 0 : 1;
    c.save(); c.rotate(angle - k * trail);
    for (let j = 0; j < n; j++) { c.rotate(TAU / n); poly(c, [[r * 0.18, -r * 0.09], [r * 0.9, -r * 0.32], [r * 0.96, r * 0.06], [r * 0.26, r * 0.17]]); c.fill(); }
    c.restore();
  }
  c.globalAlpha = 1; c.fillStyle = hub; c.beginPath(); c.arc(0, 0, r * 0.26, 0, TAU); c.fill();
}

/** A cat on a rope. 460 x 600, the origin is the top centre. */
export function catPoster(c: Ctx, lit: number) {
  const C = (s: string) => dim(s, lit);
  c.rotate(-0.02);
  sheet(c, () => poly(c, [[-230, 0], [230, 4], [226, 600], [-226, 596]]), C('#ffd23c'), 14, 20);
  c.fillStyle = C('#e0a310'); poly(c, [[-230, 470], [228, 440], [226, 600], [-226, 596]]); c.fill();
  c.strokeStyle = C('#8a5a00'); c.lineWidth = 13; c.beginPath(); c.moveTo(-230, 96); c.quadraticCurveTo(0, 142, 230, 88); c.stroke();
  const f = C('#4a4480'), e = C('#eeebf8');
  c.strokeStyle = f; c.lineWidth = 20; c.lineCap = 'round'; c.beginPath(); c.moveTo(42, 380); c.quadraticCurveTo(120, 400, 104, 320); c.stroke();
  for (const s of [-1, 1]) sheet(c, () => { c.beginPath(); c.roundRect(s * 92 - 17, 102, 34, 130, 17); }, f);
  c.lineWidth = 34; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 92, 215); c.quadraticCurveTo(s * 88, 290, s * 30, 300); c.stroke(); }
  sheet(c, () => { c.beginPath(); c.ellipse(0, 312, 62, 104, 0, 0, TAU); }, f, 7, 9);
  for (const s of [-1, 1]) sheet(c, () => { c.beginPath(); c.roundRect(s * 34 - 15, 370, 30, 84, 15); }, f);
  sheet(c, () => { c.beginPath(); c.ellipse(0, 222, 76, 62, 0, 0, TAU); }, f, 5, 7);
  for (const s of [-1, 1]) { c.fillStyle = f; poly(c, [[s * 72, 206], [s * 66, 140], [s * 22, 168]]); c.fill(); c.fillStyle = e; c.beginPath(); c.arc(s * 30, 216, 17, 0, TAU); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(s * 28, 220, 8, 0, TAU); c.fill(); }
  c.fillStyle = C('#ffb3a0'); poly(c, [[-8, 240], [8, 240], [0, 250]]); c.fill();
  c.fillStyle = C('#120e2c'); c.font = `900 italic 66px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('HANG ON', 0, 536);
}

/** A race track with two dots. 520 x 400, the origin is the top centre. */
export function trackPoster(c: Ctx, lit: number) {
  const C = (s: string) => dim(s, lit);
  c.rotate(0.015);
  sheet(c, () => poly(c, [[-260, 4], [260, 0], [256, 400], [-258, 396]]), C('#eeebf8'), 14, 20);
  const track = () => { c.beginPath(); c.moveTo(-170, 250); c.bezierCurveTo(-240, 60, -60, 40, -20, 130); c.bezierCurveTo(20, 220, 60, 40, 150, 80); c.bezierCurveTo(250, 130, 200, 300, 60, 290); c.bezierCurveTo(-40, 284, -130, 350, -170, 250); c.closePath(); };
  c.lineJoin = 'round'; c.strokeStyle = C('#2a1f86'); c.lineWidth = 58; track(); c.stroke(); c.strokeStyle = C('#8577ff'); c.lineWidth = 5; c.setLineDash([22, 18]); track(); c.stroke(); c.setLineDash([]);
  c.fillStyle = C('#ffd23c'); c.beginPath(); c.arc(152, 82, 25, 0, TAU); c.fill(); c.fillStyle = C('#3cf0b2'); c.beginPath(); c.arc(-30, 120, 20, 0, TAU); c.fill();
  c.fillStyle = C('#120e2c'); c.font = `900 italic 44px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DRIFT CLUB', 0, 358);
}

/** It is 3:07, like on the screen. */
export function clock(c: Ctx, lit: number, t: number) {
  sheet(c, () => { c.beginPath(); c.arc(0, 0, 130, 0, TAU); }, dim('#6a62a8', lit), 14, 20);
  c.fillStyle = dim('#eeebf8', lit); c.beginPath(); c.arc(0, 0, 108, 0, TAU); c.fill();
  c.fillStyle = '#4a4480'; for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * TAU); c.fillRect(-4, -100, 8, i % 3 ? 12 : 22); c.restore(); }
  for (const [a, l, w, col] of [[(3 + 7 / 60) / 12, 54, 15, INK], [7 / 60, 84, 10, INK], [Math.floor(t) / 60 + 0.4, 90, 5, '#8561e6']] as const) { c.save(); c.rotate(a * TAU); c.fillStyle = col; c.beginPath(); c.roundRect(-w / 2, -l, w, l + 14, w / 2); c.fill(); c.restore(); }
}

/** Bulbs on a wire between two points. */
export function garland(c: Ctx, from: Pt, to: Pt, sag: number, n: number, t: number, lit: number) {
  const mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2 + sag * 2, at = (q: number): Pt => [(1 - q) ** 2 * from[0] + 2 * q * (1 - q) * mx + q * q * to[0], (1 - q) ** 2 * from[1] + 2 * q * (1 - q) * my + q * q * to[1]];
  c.strokeStyle = '#0d0a2c'; c.lineWidth = 8; c.beginPath(); c.moveTo(...from); c.quadraticCurveTo(mx, my, ...to); c.stroke();
  const cols = ['#ffd23c', '#3cf0b2', '#b49bff', '#4cb4ff'];
  for (let i = 0; i < n; i++) {
    const [x, y] = at((i + 0.5) / n), on = 0.62 + 0.38 * Math.sin(t * 2.2 + i * 1.9), col = cols[i % 4];
    c.fillStyle = '#0d0a2c'; c.fillRect(x - 8, y - 2, 16, 16);
    c.globalAlpha = 0.13 * on; c.fillStyle = col; c.beginPath(); c.arc(x, y + 34, 74, 0, TAU); c.fill(); c.globalAlpha = 1;
    c.fillStyle = mix('#2a2070', col, 0.35 + on * (0.45 + lit * 0.2)); c.beginPath(); c.ellipse(x, y + 33, 17, 23, 0, 0, TAU); c.fill();
  }
}

/** The cat on the window sill. Its tail swings; it watches. */
export function cat(c: Ctx, t: number) {
  const col = '#0b0824', w = Math.sin(t * 1.7);
  c.strokeStyle = col; c.lineWidth = 34; c.lineCap = 'round'; c.beginPath(); c.moveTo(70, -24); c.quadraticCurveTo(170, -20, 168 + w * 16, 70); c.quadraticCurveTo(166 + w * 24, 130, 196 + w * 46, 140); c.stroke();
  c.fillStyle = col; c.beginPath(); c.moveTo(-84, 0); c.quadraticCurveTo(-92, -150, -34, -205); c.lineTo(34, -205); c.quadraticCurveTo(96, -140, 92, 0); c.closePath(); c.fill();
  c.save(); c.translate(0, -238); c.rotate(w * 0.03);
  c.beginPath(); c.ellipse(0, 0, 72, 58, 0, 0, TAU); c.fill(); for (const s of [-1, 1]) { poly(c, [[s * 68, -14], [s * 60, -88], [s * 14, -50]]); c.fill(); }
  if (t % 2.6 > 0.14) for (const s of [-1, 1]) { c.fillStyle = '#ffd23c'; c.beginPath(); c.ellipse(s * 28, -2, 14, 13, 0, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.ellipse(s * 28 + 4, -1, 5, 11, 0, 0, TAU); c.fill(); }
  c.restore();
}

export function guitar(c: Ctx, lit: number) {
  const C = (s: string) => dim(s, lit, 0.5);
  c.rotate(0.13);
  sheet(c, () => poly(c, [[-20, -1000], [20, -1000], [23, -420], [-23, -420]]), C('#5b3a22'), 14, 18);
  sheet(c, () => poly(c, [[-34, -1120], [30, -1130], [26, -990], [-26, -990]]), C('#a06a34'), 14, 18);
  c.fillStyle = C('#c9bcff'); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(s * 40, -1100 + i * 42, 10, 0, TAU); c.fill(); }
  const body = () => { c.beginPath(); c.moveTo(0, -500); c.bezierCurveTo(150, -520, 165, -370, 118, -300); c.bezierCurveTo(230, -230, 210, 0, 0, 0); c.bezierCurveTo(-210, 0, -230, -230, -118, -300); c.bezierCurveTo(-165, -370, -150, -520, 0, -500); c.closePath(); };
  sheet(c, body, C('#e0a310'), 18, 22);
  c.save(); body(); c.clip(); c.fillStyle = C('#b87708'); c.fillRect(-240, -520, 170, 540); c.restore();
  c.fillStyle = '#2a1440'; c.beginPath(); c.arc(0, -262, 52, 0, TAU); c.fill(); c.fillStyle = C('#5b3a22'); c.fillRect(-62, -120, 124, 26);
  c.strokeStyle = C('#eeebf8'); c.lineWidth = 3; for (const x of [-12, -4, 4, 12]) { c.beginPath(); c.moveTo(x, -1060); c.lineTo(x, -108); c.stroke(); }
}

/** A crumpled sheet: a star with blunt, uneven corners. */
const crumple = (c: Ctx, x: number, y: number, r: number, col: string) => {
  sheet(c, () => poly(c, Array.from({ length: 9 }, (_, i): Pt => { const a = (i / 9) * TAU + r, q = r * (i % 2 ? 0.83 : 1.05); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.9]; })), col, 8, 11);
  c.fillStyle = 'rgba(58,53,104,0.3)'; poly(c, [[x - r * 0.5, y - r * 0.3], [x + r * 0.2, y - r * 0.1], [x - r * 0.2, y + r * 0.5]]); c.fill();
};
export const paperBall = (c: Ctx, lit: number, r = 48) => crumple(c, 0, -r * 0.85, r, dim('#d9d3ee', lit));
export function bin(c: Ctx, lit: number) {
  const C = (s: string) => dim(s, lit);
  for (const [x, y, r] of [[-60, -330, 50], [30, -350, 58], [78, -318, 40]]) crumple(c, x, y, r, C('#eeebf8'));
  sheet(c, () => poly(c, [[-140, -310], [140, -310], [108, 0], [-108, 0]]), C('#4a4480'), 14, 18);
  c.fillStyle = C('#34305f'); for (let i = 0; i < 5; i++) { poly(c, [[-112 + i * 48, -280], [-92 + i * 48, -280], [-78 + i * 39, -24], [-94 + i * 39, -24]]); c.fill(); }
  c.fillStyle = C('#6a62a8'); c.fillRect(-146, -318, 292, 24);
}

/** A can, 66 wide, 130 high. */
export function can(c: Ctx, lit: number, col: string) {
  sheet(c, () => { c.beginPath(); c.roundRect(-33, -130, 66, 130, 10); }, dim(col, lit), 8, 10);
  c.fillStyle = 'rgba(13,10,44,0.3)'; c.beginPath(); c.roundRect(-33, -130, 20, 130, [10, 0, 0, 10]); c.fill();
  c.fillStyle = dim('#eeebf8', lit); c.fillRect(-27, -130, 54, 8); poly(c, [[10, -104], [-14, -62], [2, -62], [-8, -26], [20, -74], [4, -74]]); c.fill();
}
/** `kick` 0..1 pushes the cones. */
export function speaker(c: Ctx, lit: number, kick: number) {
  sheet(c, () => { c.beginPath(); c.roundRect(-55, -215, 110, 215, 8); }, dim('#3a3568', lit), 8, 12);
  for (const [y, r] of [[-160, 22], [-74, 42]]) { c.fillStyle = '#14112e'; c.beginPath(); c.arc(0, y, r, 0, TAU); c.fill(); c.fillStyle = dim('#6a62a8', lit); c.beginPath(); c.arc(0, y, r * (0.62 + kick * 0.12), 0, TAU); c.fill(); c.fillStyle = '#252148'; c.beginPath(); c.arc(0, y, r * 0.26, 0, TAU); c.fill(); }
}
/** A rubber duck that gives advice. */
export function duck(c: Ctx, lit: number) {
  const C = (s: string) => dim(s, lit, 0.3);
  sheet(c, () => { c.beginPath(); c.moveTo(-52, -40); c.quadraticCurveTo(-60, -2, -20, 0); c.lineTo(28, 0); c.quadraticCurveTo(62, -8, 64, -58); c.quadraticCurveTo(34, -38, 2, -50); c.closePath(); }, C('#ffd23c'), 6, 8);
  sheet(c, () => { c.beginPath(); c.arc(-20, -66, 32, 0, TAU); }, C('#ffd23c'));
  c.fillStyle = C('#ff9a3c'); poly(c, [[-46, -70], [-74, -60], [-46, -52]]); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(-30, -74, 5.5, 0, TAU); c.fill();
  c.fillStyle = C('#e0a310'); c.beginPath(); c.ellipse(20, -26, 24, 13, -0.3, 0, TAU); c.fill();
}
/** A sticky note with its top edge at the origin. */
export function note(c: Ctx, lit: number, col: string, lines: string[], turn: number, size = 22) {
  c.rotate(turn); sheet(c, () => poly(c, [[-42, 0], [42, 0], [42, 70], [28, 84], [-42, 84]]), dim(col, lit), 4, 6);
  c.fillStyle = 'rgba(13,10,44,0.25)'; poly(c, [[42, 70], [28, 84], [28, 70]]); c.fill();
  c.fillStyle = '#1a1440'; c.font = `900 italic ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((l, i) => c.fillText(l, 0, 42 + (i - (lines.length - 1) / 2) * size * 1.05));
}
/** Steam over the mug: two curls. */
export function steam(c: Ctx, t: number) {
  c.lineCap = 'round'; c.strokeStyle = '#c9bcff';
  for (const [x, p] of [[-14, 0], [14, 1.3]]) {
    c.globalAlpha = 0.3 + 0.12 * Math.sin(t * 1.5 + p); c.lineWidth = 9; c.beginPath();
    for (let i = 0; i <= 10; i++) { const y = -i * 11, X = x + Math.sin(i * 0.75 - t * 2.6 + p) * (3 + i * 0.9); if (i) c.lineTo(X, y); else c.moveTo(X, y); }
    c.stroke();
  }
  c.globalAlpha = 1;
}
/** The front of the computer, 190 x 450: glass, two fast fans, each in a ring of running light. */
export function tower(c: Ctx, t: number, on: boolean) {
  c.fillStyle = '#14112e'; c.beginPath(); c.roundRect(-88, -440, 176, 420, 8); c.fill();
  const cols = ['#6a46ff', '#4cb4ff', '#3cf0b2', '#b49bff'];
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(0, -344 + i * 172);
    c.fillStyle = '#0a0818'; c.beginPath(); c.arc(0, 0, 76, 0, TAU); c.fill();
    fan(c, 64, on ? t * 25 + i : 0.4 + i, on ? 25 : 0, 5, on ? '#c9bcff' : '#2b2658', on ? '#14112e' : '#1b1836');
    c.lineWidth = 11;
    for (let j = 0; j < 12; j++) { const a = ((j / 12 + t * 0.35 + i * 0.3) % 1) * 4, n = Math.floor(a); c.strokeStyle = on ? mix(cols[n % 4], cols[(n + 1) % 4], a - n) : '#2b2658'; c.beginPath(); c.arc(0, 0, 76, (j / 12) * TAU, ((j + 1.06) / 12) * TAU); c.stroke(); }
    c.restore();
  }
  c.fillStyle = on ? '#3cf0b2' : '#3a3568'; c.beginPath(); c.arc(-60, -56, 8, 0, TAU); c.fill();
  c.fillStyle = '#3a3568'; c.fillRect(-34, -62, 40, 12); c.fillRect(20, -62, 40, 12);
  c.fillStyle = 'rgba(255,255,255,0.06)'; poly(c, [[-88, -440], [-10, -440], [-88, -250]]); c.fill();
}
