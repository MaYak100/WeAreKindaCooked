import { FONT, TAU, poly, rng, type Pt } from '../render/paper/util';
import { ROW } from './crew';
import { fan } from './decor';
import { MONO, TERM, UI_FONT, drawTerminal, winButtons, winFrame, type TermLine, type TermOpts } from './terminal';
import { canvas, clamp01, lerp, sheet, type Ctx } from './util';

/** Things that stand inside the System32 folder: the Explorer window, terminals, the Task Manager and the tools of the viruses. */
const PAD = 60, K = 1.6;
/** Painted once, soft shadow included; `put` places it so that (x, y) is the corner of the window itself. */
class Still {
  readonly cv: HTMLCanvasElement;
  constructor(private w: number, private h: number, paint: (c: Ctx) => void) {
    let c: Ctx;
    [this.cv, c] = canvas((w + PAD * 2) * K, (h + PAD * 2) * K);
    c.scale(K, K); c.translate(PAD, PAD); paint(c);
  }
  put(c: Ctx, x: number, y: number) { c.drawImage(this.cv, x - PAD, y - PAD, this.w + PAD * 2, this.h + PAD * 2); }
  /** Only a part of it, in its own coordinates. */
  part(c: Ctx, x: number, y: number, px: number, py: number, w: number, h: number) { if (w > 0 && h > 0) c.drawImage(this.cv, (px + PAD) * K, (py + PAD) * K, w * K, h * K, x + px, y + py, w, h); }
}

// ------------------------------------------------------------------ Explorer: the back wall
const FILES = ['kernel32.dll', 'ntdll.dll', 'user32.dll', '', 'shell32.dll', 'advapi32.dll', '', 'winmm.dll', 'hal.dll', 'cmd.exe', '', 'ole32.dll',
  'explorer.exe', '', 'svchost.exe', 'crypt32.dll', 'drivers', 'config', 'ws2_32.dll', '', 'msvcrt.dll', 'dwm.exe', 'lsass.exe', 'saw.exe'];
export const WALL = { x: 0, y: 8, w: 1900, h: 424 };
function fileIcon(c: Ctx, name: string) {
  if (!name) { c.strokeStyle = '#6a62a8'; c.lineWidth = 2.5; c.setLineDash([7, 6]); c.strokeRect(-25, -34, 50, 66); c.setLineDash([]); return; }
  if (!name.includes('.')) {
    c.fillStyle = '#d9980a'; c.beginPath(); c.roundRect(-36, -28, 32, 20, 4); c.fill(); c.beginPath(); c.roundRect(-36, -21, 72, 50, 4); c.fill();
    c.fillStyle = '#ffd05a'; c.beginPath(); c.roundRect(-36, -13, 72, 43, 4); c.fill(); return;
  }
  if (name.endsWith('.exe')) {
    c.fillStyle = '#eeebf8'; c.beginPath(); c.roundRect(-34, -27, 68, 56, 4); c.fill();
    c.fillStyle = '#4c8dff'; c.beginPath(); c.roundRect(-34, -27, 68, 15, [4, 4, 0, 0]); c.fill();
    c.fillStyle = '#c9c2e6'; c.fillRect(-26, -4, 22, 24); c.fillRect(2, -4, 24, 6); c.fillRect(2, 7, 24, 6); return;
  }
  c.fillStyle = '#eeebf8'; poly(c, [[-25, -34], [10, -34], [26, -18], [26, 32], [-25, 32]]); c.fill();
  c.fillStyle = '#b5addb'; poly(c, [[10, -34], [26, -18], [10, -18]]); c.fill();
  for (const [x, y, r, col] of [[-5, 2, 11, '#7d74b0'], [10, 17, 8, '#9d94cc']] as const) {
    c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    for (let i = 0; i < 8; i++) { c.save(); c.translate(x, y); c.rotate((i / 8) * TAU); c.fillRect(r - 2, -2.4, 5, 4.8); c.restore(); }
    c.fillStyle = '#eeebf8'; c.beginPath(); c.arc(x, y, r * 0.4, 0, TAU); c.fill();
  }
}
export const explorer = () => new Still(WALL.w, WALL.h, (c) => {
  const { w, h } = WALL, text = (s: string, x: number, y: number, size = 20, col = '#e9e6f7', weight = 400) => { c.fillStyle = col; c.font = `${weight} ${size}px ${UI_FONT}`; c.fillText(s, x, y); };
  const folder = (x: number, y: number) => { c.fillStyle = '#d9980a'; c.beginPath(); c.roundRect(x, y - 9, 12, 8, 2); c.fill(); c.fillStyle = '#ffd05a'; c.beginPath(); c.roundRect(x, y - 6, 24, 16, 2); c.fill(); };
  winFrame(c, 0, 0, w, h, '#1c1838', 12);
  c.save(); c.beginPath(); c.roundRect(0, 0, w, h, [12, 12, 0, 0]); c.clip();
  c.textBaseline = 'middle'; c.textAlign = 'left';
  // tab, buttons
  c.fillStyle = '#141029'; c.fillRect(0, 0, w, 48);
  c.fillStyle = '#2a2550'; c.beginPath(); c.roundRect(12, 8, 330, 48, [10, 10, 0, 0]); c.fill();
  folder(28, 28); text('System32', 64, 29); text('×', 312, 28, 24, '#b9b3d6'); text('+', 358, 28, 26, '#b9b3d6');
  winButtons(c, w - 8, 0, 48, '#e9e6f7');
  // address
  c.fillStyle = '#2a2550'; c.fillRect(0, 48, w, 54);
  c.strokeStyle = '#d8d3ee'; c.lineWidth = 2.4; c.lineCap = 'round'; c.lineJoin = 'round';
  const arrow = (x: number, dx: number, dy: number) => { c.beginPath(); c.moveTo(x - dx * 9, 75 - dy * 9); c.lineTo(x + dx * 9, 75 + dy * 9); c.moveTo(x + dx * 9 - (dx - dy) * 7, 75 + dy * 9 - (dy + dx) * 7); c.lineTo(x + dx * 9, 75 + dy * 9); c.lineTo(x + dx * 9 - (dx + dy) * 7, 75 + dy * 9 - (dy - dx) * 7); c.stroke(); };
  arrow(38, -1, 0); c.globalAlpha = 0.4; arrow(84, 1, 0); c.globalAlpha = 1; arrow(130, 0, -1);
  c.fillStyle = '#17132f'; c.beginPath(); c.roundRect(168, 55, w - 530, 40, 6); c.fill();
  folder(184, 75); text('This PC   ›   Local Disk (C:)   ›   Windows   ›   System32', 224, 76);
  c.fillStyle = '#17132f'; c.beginPath(); c.roundRect(w - 346, 55, 330, 40, 6); c.fill(); text('Search System32', w - 328, 76, 19, '#948dba');
  // places
  c.fillStyle = '#211d40'; c.fillRect(0, 102, 236, h);
  ['Desktop', 'Downloads', 'Documents', 'This PC', 'Local Disk (C:)', 'Windows', 'System32'].forEach((s, i) => {
    const y = 128 + i * 38, sub = i > 3 ? (i - 3) * 14 : 0;
    if (s === 'System32') { c.fillStyle = '#4a3fa0'; c.beginPath(); c.roundRect(8, y - 17, 220, 35, 6); c.fill(); }
    folder(20 + sub, y); text(s, 54 + sub, y + 1, 18);
  });
  // files; the empty ones are gone already
  FILES.forEach((n, i) => {
    const x = 318 + (i % 12) * 133, y = 156 + Math.floor(i / 12) * 132;
    c.save(); c.translate(x, y); fileIcon(c, n); c.restore();
    c.textAlign = 'center'; text(n || 'missing', x, y + 53, 17, n ? '#e9e6f7' : '#7d74b0'); c.textAlign = 'left';
  });
  c.fillStyle = '#2a2550'; c.fillRect(0, h - 34, w, 34);
  text('4,812 items', 18, h - 16, 18); text('1 item selected', 150, h - 16, 18, '#b9b3d6'); text('41% missing', 306, h - 16, 18, '#ffd23c');
  c.restore();
});

// ------------------------------------------------------------------ terminals
const P = 'C:\\>';
type Win = Pick<TermOpts, 'x' | 'y' | 'w' | 'h' | 'title'> & { lines: TermLine[] };
/** One for every moment in INTRO.windows. The last one brings the news. */
const WINS: Win[] = [
  { x: 26, y: 176, w: 420, h: 300, title: 'Command Prompt', lines: [P + ' whoami', 'virus', '', P + ' dir /b | find "fun"', 'saw.exe', 'minesweeper.exe', '', P + ' start saw.exe', [['started. ', TERM.green], ['so loud.', TERM.text]], '', P] },
  { x: 236, y: 118, w: 380, h: 250, title: 'PowerShell', lines: [[['PS C:\\> ', TERM.text], ['Get-Date', TERM.yellow]], 'Thursday, 3:07 AM', '', [['PS C:\\> ', TERM.text], ['Get-Admin', TERM.yellow]], [['Admin is asleep.', TERM.green]], '', 'PS C:\\>'] },
  { x: -40, y: 250, w: 400, h: 252, title: 'ping', lines: [P + ' ping antivirus', [['Request timed out.', TERM.yellow]], [['Request timed out.', TERM.yellow]], [['Request timed out.', TERM.yellow]], '', [['All clear.', TERM.green]], P] },
  { x: 196, y: 214, w: 410, h: 290, title: 'Administrator: cmd', lines: [P + ' color 0a', [['wake up, user', TERM.green]], [['follow the white cursor', TERM.green]], '', [['010110 011001 110100 0110', TERM.green]], [['110010 101101 001011 1010', TERM.green]], [['001101 110010 011010 0011', TERM.green]], '', P] },
  { x: 40, y: 128, w: 480, h: 372, title: 'tasklist', lines: [P + ' tasklist /behind-you', ...ROW.map((id) => (id === 'gc' ? 'recycle_bin' : id) + '.exe'), '', [[ROW.length + ' processes are behind you.', TERM.red]], P] },
];
const SIZE = 22, LH = SIZE * 1.28, TOP = 38 + 8;
export class Terminals {
  private set = WINS.map((w) => {
    const o = { ...w, x: 0, y: 0, size: SIZE, caret: false };
    return { ...w, blank: new Still(w.w, w.h, (c) => drawTerminal(c, { ...o, lines: [] })), full: new Still(w.w, w.h, (c) => drawTerminal(c, o)) };
  });
  /** Windows pop up at the given moments and print themselves line by line. */
  draw(c: Ctx, t: number, at: readonly number[]) {
    this.set.forEach((w, i) => {
      const a = t - at[i];
      if (a <= 0) return;
      const k = 1 - (1 - clamp01(a / 0.13)) ** 3, s = 0.86 + 0.14 * k, fit = Math.floor((w.h - 52) / LH), rows = Math.min(w.lines.length, fit), n = Math.min(rows, Math.floor((a - 0.1) / 0.11) + 1);
      c.save(); c.globalAlpha = k; c.translate(w.x + w.w / 2, w.y + w.h / 2); c.scale(s, s); c.translate(-w.w / 2, -w.h / 2);
      w.blank.put(c, 0, 0);
      if (n > 0) w.full.part(c, 0, 0, 2, TOP, w.w - 4, Math.min(n * LH + 4, w.h - TOP - 8));
      if (n >= rows && a % 0.9 < 0.5) { c.fillStyle = '#fff'; c.font = `${SIZE}px ${MONO}`; const last = w.lines[w.lines.length - 1], txt = typeof last === 'string' ? last : last.map((q) => q[0]).join(''); c.fillRect(14 + c.measureText(txt).width, TOP + rows * LH - 4, SIZE * 0.55, 3); }
      c.restore();
    });
  }
}

// ------------------------------------------------------------------ Task Manager
export const TASK = { x: 1392, y: 112, w: 478, h: 388 };
export class TaskManager {
  private frame = new Still(TASK.w, TASK.h, (c) => {
    const { w, h } = TASK, text = (s: string, x: number, y: number, size: number, col = '#f1f1f1', weight = 400) => { c.fillStyle = col; c.font = `${weight} ${size}px ${UI_FONT}`; c.fillText(s, x, y); };
    winFrame(c, 0, 0, w, h, '#1f1f1f', 10);
    c.textBaseline = 'middle';
    c.strokeStyle = '#4cb4ff'; c.lineWidth = 2.2; c.strokeRect(14, 12, 18, 16); c.beginPath(); c.moveTo(16, 22); c.lineTo(21, 22); c.lineTo(24, 15); c.lineTo(27, 24); c.lineTo(31, 20); c.stroke();
    text('Task Manager', 42, 21, 17); winButtons(c, w, 0, 40, '#f1f1f1');
    c.fillStyle = '#2b2b2b'; c.beginPath(); c.roundRect(150, 42, w - 158, h - 50, 8); c.fill();
    ([['CPU', '12%', 0.12], ['Memory', '41%', 0.41], ['Disk 0', '3%', 0.05], ['GPU 0', '', 1]] as const).forEach(([n, v, q], i) => {
      const y = 46 + i * 62;
      if (i === 3) { c.fillStyle = '#3a3a3a'; c.beginPath(); c.roundRect(6, y, 138, 58, 6); c.fill(); c.fillStyle = '#4cb4ff'; c.fillRect(6, y + 16, 4, 26); }
      c.strokeStyle = '#4c88b8'; c.lineWidth = 1.5; c.strokeRect(16, y + 12, 46, 34);
      if (i < 3) { c.fillStyle = 'rgba(76,180,255,0.3)'; c.fillRect(16, y + 46 - 34 * q, 46, 34 * q); }
      text(n, 70, y + 21, 16, '#f1f1f1', i === 3 ? 600 : 400); if (v) text(v, 70, y + 41, 14, '#b5b5b5');
    });
    text('GPU 0', 166, 68, 27, '#fff', 600); c.textAlign = 'right'; text('stolen graphics card', w - 22, 70, 15, '#b5b5b5'); c.textAlign = 'left';
    text('Utilization', 166, 296, 15, '#b5b5b5'); text('Temperature', 330, 296, 15, '#b5b5b5');
    text('not_a_virus.exe', 166, 360, 17, '#f1f1f1');
  });
  /** `load(t)` is the use of the card 0..1 at any moment. */
  draw(c: Ctx, t: number, load: (t: number) => number) {
    const { x, y, w } = TASK, gx = 166, gy = 92, gw = w - 188, gh = 180, n = 70, now = load(t);
    c.save(); this.frame.put(c, x, y); c.translate(x, y);
    c.fillStyle = '#1b2430'; c.fillRect(gx, gy, gw, gh);
    c.strokeStyle = 'rgba(76,180,255,0.17)'; c.lineWidth = 1; c.beginPath();
    for (let i = 1; i < 6; i++) { c.moveTo(gx, gy + (gh * i) / 6); c.lineTo(gx + gw, gy + (gh * i) / 6); }
    for (let i = 0; i < 8; i++) { const q = gx + gw * (1 - ((i / 8 + t * 0.09) % 1)); c.moveTo(q, gy); c.lineTo(q, gy + gh); }
    c.stroke();
    const line = (px: number, py: number, pw: number, ph: number, m: number, width: number) => {
      c.beginPath(); for (let i = 0; i <= m; i++) { const X = px + (pw * i) / m, Y = py + ph * (1 - 0.95 * load(t - ((m - i) / m) * 5)); if (i) c.lineTo(X, Y); else c.moveTo(X, Y); }
      c.strokeStyle = '#4cb4ff'; c.lineWidth = width; c.stroke();
      c.lineTo(px + pw, py + ph); c.lineTo(px, py + ph); c.closePath(); c.fillStyle = 'rgba(76,180,255,0.28)'; c.fill();
    };
    line(gx, gy, gw, gh, n, 3); line(16, 46 + 186 + 12, 46, 34, 20, 1.6);
    c.strokeStyle = '#4c88b8'; c.lineWidth = 1.5; c.strokeRect(gx, gy, gw, gh);
    const hot = now > 0.6, pct = Math.round(now * 100) + '%';
    c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = `600 31px ${UI_FONT}`; c.fillText(pct, 166, 322); c.fillText(Math.round(lerp(58, 97, now)) + ' °C', 330, 322);
    c.font = `14px ${UI_FONT}`; c.fillStyle = '#b5b5b5'; c.fillText(pct, 70, 46 + 186 + 41);
    // how much the process eats
    c.fillStyle = hot ? '#b8860b' : '#3a3a3a'; c.fillRect(330, 346, 126, 28); c.fillStyle = '#fff'; c.font = `600 17px ${UI_FONT}`; c.fillText(pct, 342, 361);
    c.restore();
  }
}

// ------------------------------------------------------------------ paper tools
/** The graphics card; the origin is its bottom left corner. `spin` is the angle of the fans, `speed` how fast they turn, `glow` 0..1 the light strip. */
export const CARD = { w: 282, h: 138 };
export function card(c: Ctx, spin: number, speed: number, t: number, glow: number) {
  const { w, h } = CARD;
  c.fillStyle = '#e0a310'; for (let i = 0; i < 15; i++) c.fillRect(52 + i * 11, -14, 7, 13); // contacts
  sheet(c, () => poly(c, [[-18, -h - 10], [0, -h - 10], [0, -4], [-18, -4]]), '#c3cbe0', 5, 8);
  sheet(c, () => { c.beginPath(); c.roundRect(0, -h, w, h - 12, 8); }, '#34305f', 5, 8);
  sheet(c, () => poly(c, [[8, -h + 18], [w - 34, -h + 18], [w - 8, -h + 40], [w - 8, -20], [30, -20], [8, -38]]), '#1d1940');
  const strip = ['#3cf0b2', '#4cb4ff', '#b49bff', '#ffd23c'];
  for (let i = 0; i < 12; i++) { c.globalAlpha = 0.25 + 0.75 * glow; c.fillStyle = strip[(((i - Math.floor(t * 7 * glow)) % 4) + 4) % 4]; c.fillRect(8 + i * 22, -h + 5, 20, 7); }
  c.globalAlpha = 1;
  for (let i = 0; i < 3; i++) {
    c.save(); c.translate(54 + i * 84, -h / 2 - 1);
    c.fillStyle = '#4a4480'; c.beginPath(); c.arc(0, 0, 39, 0, TAU); c.fill(); c.fillStyle = '#14112e'; c.beginPath(); c.arc(0, 0, 35, 0, TAU); c.fill();
    fan(c, 34, spin + i, speed, 7, '#a79fe0', '#c9bcff'); c.restore();
  }
}
export function coin(c: Ctx, r: number, squash = 1) {
  c.save(); c.scale(squash, 1);
  sheet(c, () => { c.beginPath(); c.arc(0, 0, r, 0, TAU); }, '#e0a310', 3, 5); c.fillStyle = '#ffd23c'; c.beginPath(); c.arc(0, 0, r * 0.78, 0, TAU); c.fill();
  c.fillStyle = '#8a5a00'; c.font = `900 ${r * 1.15}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('B', 0, r * 0.08);
  for (const x of [-0.16, 0.12]) { c.fillRect(x * r, -r * 0.6, r * 0.11, r * 0.2); c.fillRect(x * r, r * 0.42, r * 0.11, r * 0.2); }
  c.restore();
}
export const FOLDER = { w: 345, h: 262, /** Height of the cut under the top. */ cut: 98 };
/** The System32 folder; the origin is the top left corner of its front sheet. The cut is `depth` long, from the right; `tilt` opens it. */
export function folder(c: Ctx, depth: number, tilt: number) {
  const { w, h, cut } = FOLDER;
  sheet(c, () => { c.beginPath(); c.moveTo(0, h); c.lineTo(0, -34); c.lineTo(12, -46); c.lineTo(138, -46); c.lineTo(164, -20); c.lineTo(w - 8, -20); c.lineTo(w - 8, h); c.closePath(); }, '#e0a310', 6, 9);
  sheet(c, () => poly(c, [[34, -30], [w - 46, -36], [w - 40, 60], [34, 60]]), '#ffffff', 4, 6);
  sheet(c, () => poly(c, [[22, -14], [w - 30, -18], [w - 26, 60], [22, 60]]), '#eeebf8', 4, 6);
  c.fillStyle = '#4a2f05'; c.fillRect(w - depth, cut - 7, depth + 4, 15); // what is seen through the cut
  for (const top of [false, true]) {
    c.save(); c.beginPath();
    // above or below the cut line, joined on the left where it is not cut yet
    if (top) c.rect(-20, -60, w + 60, 60 + cut - 5); else { c.rect(-20, cut + 6, w + 60, h); c.rect(-20, cut - 6, w - depth + 20, 14); }
    c.clip();
    if (top) { c.translate(0, cut); c.rotate(tilt); c.translate(0, -cut); }
    sheet(c, () => { c.beginPath(); c.roundRect(-6, 4, w + 10, h - 4, [8, 8, 6, 6]); }, '#ffd23c');
    c.fillStyle = '#fff0b0'; c.fillRect(-6, 4, w + 10, 8);
    c.restore();
  }
  c.save(); c.translate(128, 186); c.rotate(-0.025);
  sheet(c, () => poly(c, [[-98, -30], [96, -33], [99, 29], [-95, 32]]), '#ffffff', 4, 6);
  c.fillStyle = '#120e2c'; c.font = `900 italic 34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('System32', -2, 2); c.restore();
}
/** The origin is where it is held, the head is up. */
export function pickaxe(c: Ctx) {
  sheet(c, () => { c.beginPath(); c.roundRect(-9, -158, 18, 200, 6); }, '#a06a34', 5, 8);
  c.fillStyle = '#7d4f24'; c.fillRect(1, -150, 8, 186);
  const head = () => { c.beginPath(); c.moveTo(-96, -104); c.quadraticCurveTo(-58, -160, 0, -164); c.quadraticCurveTo(58, -160, 96, -104); c.quadraticCurveTo(52, -134, 0, -134); c.quadraticCurveTo(-52, -134, -96, -104); c.closePath(); };
  sheet(c, head, '#e8edf7', 5, 8);
  c.save(); head(); c.clip(); c.fillStyle = '#b4bfd8'; poly(c, [[-100, -100], [-50, -143], [0, -148], [50, -143], [100, -100]]); c.fill(); c.restore();
  c.fillStyle = '#2a1c50'; c.beginPath(); c.roundRect(-15, -168, 30, 40, 5); c.fill();
}
/** The origin is the middle of the handle; the blade points left. */
export function saw(c: Ctx) {
  const back: Pt[] = [[-30, -30], [-404, -10], [-404, 12]], teeth: Pt[] = [];
  for (let i = 0; i < 17; i++) teeth.push([-404 + i * 22 + 11, 33 + i * 0.9], [-404 + (i + 1) * 22, 14 + i * 0.9]);
  sheet(c, () => poly(c, [...back, ...teeth]), '#e8edf7', 5, 8);
  c.fillStyle = '#b4bfd8'; poly(c, [[-30, 2], [-404, 2], [-404, 12], ...teeth]); c.fill();
  const grip = () => { c.beginPath(); c.moveTo(-52, -38); c.lineTo(34, -50); c.quadraticCurveTo(62, -44, 54, -18); c.lineTo(62, 40); c.quadraticCurveTo(60, 62, 34, 58); c.lineTo(-40, 42); c.closePath(); };
  sheet(c, grip, '#a06a34', 5, 8);
  c.save(); grip(); c.clip(); c.fillStyle = '#7d4f24'; poly(c, [[-60, 20], [80, 34], [80, 80], [-60, 80]]); c.fill(); c.restore();
  c.fillStyle = '#2a1c50'; c.beginPath(); c.roundRect(-8, -24, 38, 56, 14); c.fill();
  c.fillStyle = '#e8edf7'; for (const y of [-20, 18]) { c.beginPath(); c.arc(-32, y, 5, 0, TAU); c.fill(); }
}
/** Hard hat with a lamp for a head of radius r; the origin is the centre of the virus. */
export function hardHat(c: Ctx, r: number) {
  c.save(); c.scale(r / 100, r / 100);
  const dome = () => { c.beginPath(); c.moveTo(-72, -42); c.bezierCurveTo(-72, -132, 72, -132, 72, -42); c.closePath(); };
  sheet(c, dome, '#ffd23c', 5, 8);
  // the dark side is cut by the dome itself, so it cannot stick out
  c.save(); dome(); c.clip(); c.fillStyle = '#e0a310'; c.beginPath(); c.moveTo(-90, -42); c.lineTo(-90, -130); c.lineTo(-26, -130); c.bezierCurveTo(-42, -100, -46, -70, -44, -42); c.closePath(); c.fill(); c.restore();
  sheet(c, () => { c.beginPath(); c.roundRect(-88, -50, 176, 17, 8); }, '#ffd23c', 4, 6);
  sheet(c, () => { c.beginPath(); c.arc(-10, -78, 18, 0, TAU); }, '#2a1c50'); c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(-10, -78, 12, 0, TAU); c.fill();
  c.restore();
}
/** Headphones; the same from the front and from behind. */
export function headphones(c: Ctx, r: number) {
  c.save(); c.scale(r / 100, r / 100); c.lineCap = 'round';
  c.strokeStyle = '#1b1640'; c.lineWidth = 17; c.beginPath(); c.arc(0, -4, 84, Math.PI * 1.04, Math.PI * 1.96); c.stroke();
  c.strokeStyle = '#564ca0'; c.lineWidth = 6; c.beginPath(); c.arc(0, -6, 85, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  for (const s of [-1, 1]) { sheet(c, () => { c.beginPath(); c.roundRect(s * 84 - 17, -32, 34, 66, 13); }, '#1b1640', 4, 6); c.fillStyle = '#3cf0b2'; c.beginPath(); c.roundRect(s * 92 - 3.5, -16, 7, 34, 3.5); c.fill(); }
  c.restore();
}
/** Scraps that fly off on a blow: `a` seconds ago. */
export function chips(c: Ctx, seed: number, a: number, x: number, y: number, floor: number, dir: number, cols: [string, string]) {
  if (a < 0 || a > 0.95) return;
  const r = rng(seed);
  for (let j = 0; j < 3; j++) {
    const px = x + dir * (40 + r() * 130) * a, py = Math.min(floor + j * 7, y - (40 + r() * 90) * a + 620 * a * a), s = 7 + r() * 7;
    c.save(); c.translate(px, py); c.rotate(r() * 6 + a * 7 * (py < floor ? 1 : 0)); c.globalAlpha = 1 - clamp01((a - 0.8) / 0.15);
    sheet(c, () => poly(c, [[-s, -s * 0.6], [s * 0.8, -s], [s, s * 0.7], [-s * 0.5, s]]), cols[j ? 0 : 1], 2, 3); c.restore();
  }
}
