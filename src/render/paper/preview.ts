import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/900-italic.css';
import { PAL, PLAYER_COLORS, css } from '../../config/palette';
import type { Piece } from './api';
import { FONT, cutGlyph } from './util';
import { CAR } from '../../config/game';
import { EYES, SKINS, type EyesId, type SkinId } from '../../config/skins';
import * as P from './index';
import { DRAFT_HATS } from './hatDrafts';

const W = 1920, H = 1080;
const sect = new URLSearchParams(location.search).get('s') ?? 'virus';
const SECTIONS = ['virus', 'bosses', 'states', 'cuts', 'world', 'menu', 'props', 'scene', 'colours', 'shapes', 'eyes', 'hats'];
document.getElementById('nav')!.innerHTML = SECTIONS.map((s) => `<a href="?s=${s}" class="${s === sect ? 'on' : ''}">${s}</a>`).join('');

const cv = document.createElement('canvas');
cv.width = W; cv.height = H; cv.style.width = W + 'px'; cv.style.height = H + 'px';
document.getElementById('root')!.appendChild(cv);
const g = cv.getContext('2d')!;

// ------------------------------------------------------------------ helpers
const SH = { x: 1.2, y: 1.8, col: 'rgba(8,4,30,0.55)' };
/** Draws a piece at (x, y) px with `k` px per unit, rotated, with the hard offset shadow (as the renderer would). */
function put(p: Piece, x: number, y: number, k: number, o: { rot?: number; shadow?: boolean; alpha?: number; only?: boolean } = {}) {
  const rot = o.rot ?? 0;
  if (o.shadow !== false) {
    const D = Math.ceil(Math.hypot(p.w, p.h) * k + 8);
    const s = document.createElement('canvas'); s.width = s.height = D;
    const sg = s.getContext('2d')!;
    sg.translate(D / 2, D / 2); sg.rotate(rot); sg.scale(k, k); p.draw(sg);
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = SH.col; sg.fillRect(0, 0, D, D);
    g.drawImage(s, x + SH.x * k - D / 2, y + SH.y * k - D / 2);
  }
  if (o.only) return;
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(k, k); if (o.alpha !== undefined) g.globalAlpha = o.alpha; p.draw(g); g.restore();
}
function label(t: string, x: number, y: number, size = 15, col = '#eeebf8', align: CanvasTextAlign = 'center', weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y);
}
function bg(col = css(PAL.ink1)) { g.fillStyle = col; g.fillRect(0, 0, W, H); }

// a virus as the renderer would show it: body rolled, eyes upright and shifted towards the motion
function virus(v: P.VirusPieces, x: number, y: number, k: number, roll: number, dir: [number, number] | null, eyes: 'eyes' | 'blink' | 'hurt' = 'eyes') {
  put(v.body, x, y, k, { rot: roll });
  const [dx, dy] = dir ?? [0, 0];
  put(v[eyes], x + dx * 1.9 * k, y + (dy * 1.6 - 0.5) * k, k, { shadow: false });
}

// a virus exactly as the scene turns it: body, fold and eyes together, eyes 3 units towards the front (heading `a`, 0 = up)
function turned(v: P.VirusPieces, x: number, y: number, k: number, a: number, low: boolean) {
  put(low ? v.worn : v.body, x, y, k, { rot: a });
  if (low) put(v.fold, x, y, k, { rot: a });
  put(v.eyes, x + Math.sin(a) * 3 * k, y - Math.cos(a) * 3 * k, k, { rot: a, shadow: false });
}

// ------------------------------------------------------------------ sections
const DIRS: [number, number][] = [[1, 0], [0, -1], [-1, 0], [0, 1]];

const vp = (color: number, skin: SkinId = 'mace', eyes: EyesId = 'ink') => P.virusPieces({ color, skin, eyes });
function drawVirus() {
  bg();
  const list = SKINS.slice(Math.max(0, Number(new URLSearchParams(location.search).get('from')) || 0)), n = Math.min(5, list.length); // five at a time: &from=5
  for (let i = 0; i < n; i++) {
    const cx = 190 + i * 385;
    const { id, name } = list[i];
    label(`${name} · ${id}`, cx, 40, 20, '#eeebf8');
    // big
    virus(vp(i % 6, id), cx, 210, 15, 0.3, [0.6, 0.4]);
    // real size: 2.3 and 3.2 px per unit, 4 directions
    for (let s = 0; s < 2; s++) {
      const k = s ? 3.2 : 2.3;
      for (let d = 0; d < 4; d++) {
        const ci = (d + s * 2) % 6;
        virus(vp(ci, id), cx - 120 + d * 80, 430 + s * 90, k, d * 1.1 + s, DIRS[d]);
      }
    }
    // blink + hurt + all six colours
    virus(vp(4, id), cx - 60, 640, 4, 0.5, null, 'blink');
    virus(vp(5, id), cx + 60, 640, 4, 1.5, [0, 0], 'hurt');
    // low HP: the folded corner, big and in all six colours at real size (front up, as the renderer turns it)
    turned(vp(i % 6, id), cx + 150, 640, 4, 0, true);
    for (let c = 0; c < 6; c++) virus(vp(c, id), cx - 150 + c * 60, 740, 2.8, c, DIRS[c % 4]);
    for (let c = 0; c < 6; c++) turned(vp(c, id), cx - 150 + c * 60, 810, 2.3, (c - 2) * 0.9, true);
    // scraps, exploded
    const v = vp(i % 6, id);
    for (const sc of v.scraps) put(sc.piece, cx - 80 + sc.x * 6, 940 + sc.y * 6, 6, { shadow: false });
    for (const pass of [0, 1]) for (const sc of v.scraps) {
      put(sc.piece, cx + 95 + sc.x * 6 * 1.6, 940 + sc.y * 6 * 1.6, 6, { rot: (sc.x - sc.y) * 0.04, shadow: pass === 0, only: pass === 0 });
    }
  }
  // the default on the window frame paper too
  label('real size, all colours (3 px / unit)', 1700, 1030, 13, '#8e88b3');
}

function boss(b: P.BossPieces, x: number, y: number, k: number, o: { rot?: number; spin?: number; state?: 'idle' | 'worn' | 'torn'; sep?: number } = {}) {
  const st = o.state ?? 'idle', rot = o.rot ?? 0;
  if (st === 'torn') {
    const sep = (o.sep ?? 3) * k;
    for (const side of [0, 1]) { const d = (side ? 1 : -1); put(b.torn[side], x + b.apart.x * d * sep, y + b.apart.y * d * sep, k, { rot: rot + d * 0.06 }); }
    return;
  }
  put(st === 'worn' ? b.worn : b.body, x, y, k, { rot });
  // Worn: the sign is cut like the body, as the scene does it.
  if (b.glyph && st === 'worn') put(cutGlyph(b.body, b.glyph, b.spin ? o.spin ?? 0 : 0), x, y, k, { rot, shadow: false });
  else if (b.glyph) put(b.glyph, x, y, k, { rot: rot + (b.spin ? o.spin ?? 0 : 0), shadow: false });
  if (st === 'worn') put(b.fold, x, y, k, { rot });
}
const NAMES: Record<string, string> = { chatgpt: 'ChatGPT', defender: 'Windows Defender', claude: 'Claude', kaspersky: 'Kaspersky', gemini: 'Gemini', update: 'Windows Update', gc: 'Recycle Bin (gc)', taskmgr: 'Task Manager', firewall: 'Windows Firewall', defrag: 'Disk Defragmenter', mcafee: 'McAfee', ccleaner: 'CCleaner' };

function drawBosses() {
  bg();
  const ids = P.BOSS_ORDER;
  ids.forEach((id, i) => {
    const col = i % 6, row = Math.floor(i / 6), cx = 165 + col * 300, cy = 150 + row * 470;
    boss(P.BOSS_ART[id], cx, cy, 3.8, { spin: 0.4 });
    label(NAMES[id], cx, cy + 125, 18);
    // real size
    boss(P.BOSS_ART[id], cx - 65, cy + 220, 2.3);
    boss(P.BOSS_ART[id], cx + 65, cy + 220, 3.2, { rot: 0.08 });
  });
  boss(P.GEMINI_ALT, 1830, 1000, 2.6);
  label('GEMINI_ALT', 1700, 1000, 13, '#8e88b3');
}

function drawStates() {
  bg();
  const ids = P.BOSS_ORDER;
  ids.forEach((id, i) => {
    const col = i % 4, row = Math.floor(i / 4), cx = 245 + col * 476, cy = 150 + row * 340;
    const b = P.BOSS_ART[id];
    boss(b, cx - 160, cy, 2.7);
    boss(b, cx, cy, 2.7, { state: 'worn', spin: 0.5 });
    boss(b, cx + 160, cy, 2.7, { state: 'torn', sep: 2.6 });
    label(NAMES[id], cx, cy + 105, 15);
    label('idle · worn · torn', cx, cy + 125, 12, '#8e88b3', 'center', 500);
  });
}

/** Every damaged boss big, on the floor colour: the places where a cut meets the rim. */
function drawCuts() {
  bg();
  P.BOSS_ORDER.forEach((id, i) => {
    const cx = 165 + (i % 6) * 318, cy = 140 + Math.floor(i / 6) * 540;
    boss(P.BOSS_ART[id], cx, cy, 4.9, { state: 'worn' });
    boss(P.BOSS_ART[id], cx, cy + 265, 4.9, { state: 'torn', sep: 2.2 });
  });
}

// the game layout in units: arena 448 x 252 inside a window, on a 1920 x 1080 screen
const AW = 448, AH = 252, TH = 12;
function layout(k: number) {
  const sw = W / k, sh = H / k, ww = AW + 8, wh = AH + TH + 8;
  const wx = (sw - ww) / 2, wy = Math.max(4, sh - 36 - wh);
  return { sw, sh, wx, wy, ax: wx + 4, ay: wy + TH + 2 };
}
function world(k: number, floor = true) {
  const L = layout(k);
  g.save(); g.scale(k, k);
  P.drawWallpaper(g, L.sw, L.sh, 'game', { x: L.wx, y: L.wy, w: AW + 8, h: AH + TH + 8 });
  if (floor) { g.save(); g.translate(L.ax, L.ay); P.drawFloor(g, AW, AH); g.restore(); }
  g.save(); g.translate(L.wx, L.wy); P.drawWindow(g, AW, AH, TH); g.restore();
  // title text as the UI would put it
  g.fillStyle = '#120e2c'; g.font = `700 5px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('ChatGPT', L.wx + 14, L.wy + TH / 2 + 0.6);
  g.restore();
  return L;
}

function drawWorld() {
  bg('#000');
  world(3.4);
}
function drawMenu() {
  const k = 3.4;
  g.save(); g.scale(k, k); P.drawWallpaper(g, W / k, H / k, 'menu'); g.restore();
  label('WE ARE KINDA COOKED', 130, 300, 84, '#fff', 'left', 900);
  label('(title and buttons go here: the left stays quiet)', 134, 370, 20, '#8e88b3', 'left', 500);
}

function drawProps() {
  bg();
  const k = 3.2;
  label('popup(w, h, v): 110x50, 80x40, 60x34, 34x60, 30x26', 30, 30, 15, '#8e88b3', 'left');
  const sizes: [number, number][] = [[110, 50], [80, 40], [60, 34], [34, 60], [30, 26]];
  let x = 30;
  sizes.forEach(([w, h], i) => { put(P.popup(w, h, i), x + (w * k) / 2, 70 + (h * k) / 2, k); x += w * k + 24; });
  x = 30;
  for (let v = 5; v < 8; v++) { const w = [96, 70, 44][v - 5], h = [44, 34, 30][v - 5]; put(P.popup(w, h, v), x + (w * k) / 2, 290 + (h * k) / 2, k); x += w * k + 24; }
  label('banner', 1240, 270, 15, '#8e88b3', 'left');
  for (let v = 0; v < 4; v++) put(P.banner(120, 12, v), 1240 + 60 * 2.5, 310 + v * 46, 2.5);
  label('word', 30, 470, 15, '#8e88b3', 'left');
  put(P.word('DELETE', 70, 14), 30 + 35 * 3.2, 520, 3.2);
  put(P.word('YOU', 40, 14), 300 + 20 * 3.2, 520, 3.2);
  put(P.word('ARE NOT RESPONDING', 140, 14), 470 + 70 * 3.2, 520, 3.2);
  label('piston · plane · shuriken · cursor · logo ×4 · blocks', 30, 610, 15, '#8e88b3', 'left');
  put(P.piston(60), 150, 700, 3.4);
  put(P.piston(32), 330, 700, 3.4);
  put(P.plane(), 470, 700, 4); put(P.plane(), 600, 700, 2.6, { rot: -0.6 });
  put(P.shuriken(8), 730, 700, 4); put(P.shuriken(6), 820, 700, 4, { rot: 0.4 });
  put(P.cursor(), 920, 700, 5); put(P.cursor(), 990, 700, 3);
  for (let v = 0; v < 4; v++) put(P.logo(v, 6), 1080 + v * 70, 700, 4.4);
  put(P.blocks(40, 24, 1), 1470, 700, 3.4); put(P.blocks(20, 30, 2), 1680, 700, 3.4);
  // on a light sheet too, and at real size
  label('real size (2.4 px / unit)', 30, 830, 15, '#8e88b3', 'left');
  put(P.popup(80, 40, 0), 140, 920, 2.4); put(P.popup(34, 60, 3), 300, 920, 2.4); put(P.popup(30, 26, 6), 400, 920, 2.4);
  put(P.word('DELETE', 60, 12), 560, 920, 2.4); put(P.piston(40), 720, 920, 2.4); put(P.plane(), 820, 920, 2.4);
  put(P.shuriken(7), 880, 920, 2.4); put(P.cursor(), 930, 920, 2.4); put(P.logo(2, 5), 980, 920, 2.4); put(P.blocks(30, 20, 3), 1060, 920, 2.4);
  put(P.banner(110, 11, 1), 1290, 920, 2.4);
}

function drawScene() {
  const k = 3.4, L = world(k);
  const ax = L.ax * k, ay = L.ay * k, u = (x: number, y: number): [number, number] => [ax + x * k, ay + y * k];
  g.save(); g.beginPath(); g.rect(ax, ay, AW * k, AH * k); g.clip();
  // the boss, worn, glyph turned a bit
  const [bx, by] = u(224, 110);
  boss(P.BOSS_ART.chatgpt, bx, by, k * 1.25, { state: 'worn', spin: 0.5, rot: -0.05 });
  // popups drifting along the bottom
  put(P.popup(80, 40, 0), ...u(70, 215), k, { rot: -0.02 });
  put(P.popup(80, 40, 6), ...u(330, 205), k, { rot: 0.03 });
  g.restore();
  // viruses
  virus(vp(0), ...u(120, 120), k, 0.7, [0.9, -0.3]);
  virus(vp(1), ...u(300, 60), k, 2.1, [-0.7, 0.6]);
  virus(vp(2), ...u(390, 140), k, 4.0, [0, 1]);
}

// ------------------------------------------------------------------ what the wardrobe holds
const col = (name: string) => PLAYER_COLORS.findIndex((c) => c.name === name);
/** A whole look turned to heading `a` (0 = up) as the scene does it. */
function look(skin: SkinId, color: number, eyes: EyesId, x: number, y: number, k: number, a = 0, mood: 'eyes' | 'blink' | 'hurt' = 'eyes') {
  const v = vp(color, skin, eyes);
  put(v.body, x, y, k, { rot: a });
  put(v[mood], x + Math.sin(a) * 3 * k, y - Math.cos(a) * 3 * k, k, { rot: a, shadow: false });
}
function drawColours() {
  bg();
  PLAYER_COLORS.forEach((c, i) => { const x = 120 + (i % 8) * 240, y = 92 + Math.floor(i / 8) * 214; look('mace', i, 'ink', x - 24, y, 7); look('mace', i, 'ink', x + 72, y + 34, 2.4, 0.7); label(c.name, x - 24, y + 90, 19); });
}
function drawShapes() {
  bg();
  SKINS.forEach((s, i) => {
    const x = 130 + (i % 7) * 272, y = 120 + Math.floor(i / 7) * 350;
    look(s.id, (i * 3) % 40, 'ink', x, y, 8); look(s.id, (i * 3 + 4) % 40, 'white', x - 74, y + 128, 2.6, 0.7); look(s.id, (i * 3 + 9) % 40, 'ink', x - 14, y + 128, 2.6, 3.9);
    // The one collider of everybody: hits (solid) and walls, cars (dashed).
    look(s.id, col('silver'), 'ink', x + 66, y + 128, 4);
    g.strokeStyle = '#ffd23c'; g.lineWidth = 2; g.beginPath(); g.arc(x + 66, y + 128, CAR.hitRadius * 4, 0, 7); g.stroke();
    g.setLineDash([5, 4]); g.beginPath(); g.arc(x + 66, y + 128, CAR.radius * 4, 0, 7); g.stroke(); g.setLineDash([]);
    label(s.name, x, y + 188, 20);
  });
}
/** All eyes: open, blinking, hurt; at the size of the game, heading aside and down. */
function drawEyes() {
  bg();
  EYES.forEach((e, i) => {
    const x = 170 + (i % 6) * 316, y = 200 + Math.floor(i / 6) * 480;
    look('mace', col('sky'), e.id, x - 40, y, 9.4); look('mace', col('yolk'), e.id, x + 78, y - 34, 3, 0.6); look('mace', col('mint'), e.id, x + 78, y + 40, 3, Math.PI);
    look('mace', col('snow'), e.id, x - 70, y + 180, 6, 0, 'blink'); look('mace', col('cobalt'), e.id, x + 60, y + 180, 6, 0, 'hurt');
    label(e.name, x, y - 120, 19);
  });
}
/** Drawings only, not for the game. */
function drawHats() {
  bg();
  label('Шапки: только рисунки, в игру не идут', 30, 34, 24, '#eeebf8', 'left');
  DRAFT_HATS.forEach((e, i) => { const x = 170 + (i % 6) * 316, y = 210 + Math.floor(i / 6) * 440; look('mace', col('snow'), 'ink', x, y, 11); put(e.p, x, y, 11, { shadow: false }); look('mace', col('mint'), 'ink', x + 110, y + 100, 2.6, 0.6); put(e.p, x + 110, y + 100, 2.6, { rot: 0.6, shadow: false }); label(e.name, x, y + 160, 20); });
}

const SECTION: Record<string, () => void> = { virus: drawVirus, bosses: drawBosses, states: drawStates, cuts: drawCuts, world: drawWorld, menu: drawMenu, props: drawProps, scene: drawScene, colours: drawColours, shapes: drawShapes, eyes: drawEyes, hats: drawHats };

async function main() {
  await Promise.all([document.fonts.load(`500 10px Rubik`), document.fonts.load(`700 10px Rubik`), document.fonts.load(`italic 900 10px Rubik`)]);
  (SECTION[sect] ?? drawVirus)();
}
main();
