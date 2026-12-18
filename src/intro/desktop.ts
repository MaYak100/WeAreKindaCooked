import { INTRO } from '../config/intro';
import { BOSS_SIZE } from '../render/paper/api';
import { BOSS_ART, BOSS_ORDER } from '../render/paper/bosses';
import { MONO, TERM, UI_FONT, drawTerminal, scaleOf, winButtons, winFrame, type TermLine } from './terminal';
import { TAU, rng } from '../render/paper/util';
import { canvas, clamp01, easeOut, ring, seg, type Ctx } from './util';

/**
 * What the monitor shows: a realistic Windows 11 desktop (the one thing here that is not cut paper).
 * Drawn in logical pixels, DW x DH, into a canvas that the room then puts on the screen.
 */
export const DW = 1280, DH = 720;
const K = 1.6;
/** Centre of the System32 icon: the camera flies into it. */
export const FOLDER_AT = { x: 52, y: 146 };

// ------------------------------------------------------------------ still parts, drawn once
function wallpaper(c: Ctx) {
  const g = c.createLinearGradient(0, 0, DW, DH);
  g.addColorStop(0, '#0a1237'); g.addColorStop(0.55, '#101a52'); g.addColorStop(1, '#070a22');
  c.fillStyle = g; c.fillRect(0, 0, DW, DH);
  const r = rng(12), cx = 690, cy = 560, k = scaleOf(c);
  const petal = (a: number, L: number, w: number, c0: string, c1: string, c2: string) => {
    c.save(); c.translate(cx, cy); c.rotate(a);
    const q = c.createLinearGradient(-w, 0, w, -L * 0.4);
    q.addColorStop(0, c0); q.addColorStop(0.55, c1); q.addColorStop(1, c2);
    c.shadowColor = 'rgba(2,4,30,0.55)'; c.shadowBlur = 40 * k; c.shadowOffsetX = -8 * k; c.shadowOffsetY = 10 * k;
    c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(w * 1.5, -L * 0.25, w * 1.1, -L * 0.85, w * 0.25, -L);
    c.bezierCurveTo(-w * 0.5, -L * 0.86, -w * 1.2, -L * 0.3, 0, 0);
    c.fillStyle = q; c.fill(); c.restore();
  };
  for (let i = 0; i < 9; i++) petal(-1.75 + i * 0.44, 520 + r() * 70, 135, '#1030a8', '#2457e6', '#5a8bff');
  for (let i = 0; i < 8; i++) petal(-1.6 + i * 0.46, 370 + r() * 50, 105, '#2a3fd0', '#4d6dff', '#8fa8ff');
  for (let i = 0; i < 7; i++) petal(-1.35 + i * 0.45, 235 + r() * 30, 72, '#5a48e0', '#8577ff', '#c6c0ff');
}

function label(c: Ctx, s: string, x: number, y: number) {
  const k = scaleOf(c);
  c.save(); c.font = `12px ${UI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 4 * k; c.shadowOffsetY = k;
  c.fillText(s, x, y); c.fillText(s, x, y); c.restore();
}
/** A Windows folder, 48 wide, centred. */
function folderIcon(c: Ctx, x: number, y: number, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s);
  let g = c.createLinearGradient(0, -20, 0, 0); g.addColorStop(0, '#e8a50f'); g.addColorStop(1, '#d48e06');
  c.fillStyle = g; c.beginPath(); c.roundRect(-24, -20, 20, 14, 3); c.fill(); c.beginPath(); c.roundRect(-24, -15, 48, 30, 3); c.fill();
  g = c.createLinearGradient(0, -11, 0, 19); g.addColorStop(0, '#ffe08a'); g.addColorStop(1, '#ffc83d');
  c.fillStyle = g; c.beginPath(); c.roundRect(-24, -11, 48, 30, 3); c.fill();
  c.restore();
}
function docIcon(c: Ctx, x: number, y: number, s: number, tone: string) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-16, -21); c.lineTo(7, -21); c.lineTo(17, -11); c.lineTo(17, 21); c.lineTo(-16, 21); c.closePath(); c.fill();
  c.fillStyle = '#c9d3e6'; c.beginPath(); c.moveTo(7, -21); c.lineTo(17, -11); c.lineTo(7, -11); c.closePath(); c.fill();
  c.fillStyle = tone; for (let i = 0; i < 4; i++) c.fillRect(-10, -5 + i * 6, i === 3 ? 12 : 20, 2.4);
  c.restore();
}
function zipIcon(c: Ctx, x: number, y: number) { folderIcon(c, x, y); c.fillStyle = '#7a5a12'; for (let i = 0; i < 6; i++) c.fillRect(x + (i % 2 ? 3 : 0) + 4, y - 11 + i * 5, 3, 3); }
function binIcon(c: Ctx, x: number, y: number) {
  const g = c.createLinearGradient(x - 18, 0, x + 18, 0); g.addColorStop(0, '#f3f7fc'); g.addColorStop(1, '#b9c8dc');
  c.fillStyle = g; c.beginPath(); c.moveTo(x - 18, y - 19); c.lineTo(x + 18, y - 19); c.lineTo(x + 13, y + 21); c.lineTo(x - 13, y + 21); c.closePath(); c.fill();
  c.strokeStyle = '#1b76d1'; c.lineWidth = 2.6;
  for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x, y + 2, 7.5, k * TAU / 3 + 0.25, (k + 1) * TAU / 3 - 0.35); c.stroke(); }
}
/** A picture, a program with a sign on a coloured tile, a text file. */
function picIcon(c: Ctx, x: number, y: number) {
  c.fillStyle = '#fff'; c.fillRect(x - 23, y - 18, 46, 36); c.fillStyle = '#7cc4ff'; c.fillRect(x - 20, y - 15, 40, 30);
  c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(x + 9, y - 6, 5, 0, TAU); c.fill();
  c.fillStyle = '#2f9e6b'; c.beginPath(); c.moveTo(x - 20, y + 15); c.lineTo(x - 7, y - 4); c.lineTo(x + 3, y + 8); c.lineTo(x + 9, y + 1); c.lineTo(x + 20, y + 15); c.closePath(); c.fill();
}
function appIcon(c: Ctx, x: number, y: number, a: string, b: string, sign: string, shortcut = true, size = 24) {
  const g = c.createLinearGradient(x - 20, y - 20, x + 20, y + 20); g.addColorStop(0, a); g.addColorStop(1, b);
  c.fillStyle = g; c.beginPath(); c.roundRect(x - 21, y - 21, 42, 42, 9); c.fill();
  c.fillStyle = '#fff'; c.font = `700 ${size}px ${UI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sign, x, y + 1);
  if (shortcut) { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x - 23, y + 9, 14, 14, 2); c.fill(); c.strokeStyle = '#1b6fd0'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x - 20, y + 20); c.quadraticCurveTo(x - 19, y + 14, x - 13, y + 14); c.moveTo(x - 16, y + 11); c.lineTo(x - 12.5, y + 14); c.lineTo(x - 16, y + 17); c.stroke(); }
}
type IconOf = (c: Ctx, x: number, y: number) => void;
const app = (a: string, b: string, sign: string, size?: number): IconOf => (c, x, y) => appIcon(c, x, y, a, b, sign, true, size), doc = (tone: string): IconOf => (c, x, y) => docIcon(c, x, y, 1, tone), dir: IconOf = (c, x, y) => folderIcon(c, x, y);
/** Column by column, a row every 100 px. System32 is second in the first column and is drawn apart, because it moves. */
const ICONS: [name: string, icon: IconOf | null][][] = [
  [['Recycle Bin', binIcon], ['', null], ['hw_FINAL_v7', doc('#2b6fd6')], ['free_ram.zip', zipIcon], ['New folder', dir], ['New folder (2)', dir]],
  [['Browser', app('#4cd0ff', '#1b5fe0', '◉', 27)], ['Drift Club', app('#ffb23c', '#e0561f', '↻', 29)], ['passwords', doc('#8a93a8')], ['cat_01', picIcon], ['cat_02', picIcon], ['Definitely hw', dir]],
  [['Player', app('#8a5cff', '#4a24c8', '▶', 20)], ['Chat', app('#3cd6a0', '#0f8f78', '…', 30)], ['todo (old)', doc('#8a93a8')], ['not_a_virus', app('#5b6688', '#2b3150', '?', 27)]],
];
const RIGHT: typeof ICONS[number] = [['screenshot_48', picIcon], ['taxes_2019', doc('#2f9e6b')], ['backup (broken)', zipIcon], ['New folder (3)', dir]];

function logoWin(c: Ctx, x: number, y: number, s: number) {
  const g = c.createLinearGradient(x - s, y - s, x + s, y + s); g.addColorStop(0, '#7fd6ff'); g.addColorStop(1, '#1e8fff');
  c.fillStyle = g;
  for (const i of [0, 1]) for (const j of [0, 1]) { c.beginPath(); c.roundRect(x - s + i * (s + 0.8), y - s + j * (s + 0.8), s - 0.8, s - 0.8, 1); c.fill(); }
}
function taskbar(c: Ctx, hot: boolean) {
  const y = DH - 48;
  c.fillStyle = 'rgba(24,27,44,0.94)'; c.fillRect(0, y, DW, 48);
  c.fillStyle = 'rgba(255,255,255,0.09)'; c.fillRect(0, y, DW, 1);
  const cy = y + 24;
  if (hot) { c.fillStyle = 'rgba(255,255,255,0.12)'; c.beginPath(); c.roundRect(444, y + 4, 40, 40, 5); c.fill(); }
  logoWin(c, 464, cy, 11);
  c.fillStyle = 'rgba(255,255,255,0.09)'; c.beginPath(); c.roundRect(494, y + 8, 168, 32, 16); c.fill();
  c.strokeStyle = '#d7dcea'; c.lineWidth = 1.7; c.beginPath(); c.arc(513, cy - 1.5, 5.5, 0, TAU); c.moveTo(517, cy + 2.5); c.lineTo(521.5, cy + 7); c.stroke();
  c.fillStyle = '#c5cadb'; c.font = `13px ${UI_FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Search', 532, cy + 0.5);
  folderIcon(c, 690, cy + 1, 0.52);
  // terminal, mail, settings-like tile
  c.fillStyle = '#161616'; c.beginPath(); c.roundRect(722, cy - 11, 25, 22, 4); c.fill(); c.strokeStyle = '#8b8b8b'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#fff'; c.font = `700 11px ${MONO}`; c.fillText('>_', 727, cy);
  c.fillStyle = '#2f8ef0'; c.beginPath(); c.roundRect(766, cy - 10, 26, 20, 3); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(768, cy - 7); c.lineTo(779, cy + 2); c.lineTo(790, cy - 7); c.stroke();
  ([['#4cd0ff', '#1b5fe0', '◉', 27], ['#ffb23c', '#e0561f', '↻', 29], ['#8a5cff', '#4a24c8', '▶', 20], ['#3cd6a0', '#0f8f78', '…', 30]] as const).forEach(([a, b, s, n], i) => { c.save(); c.translate(822 + i * 43, cy); c.scale(0.6, 0.6); appIcon(c, 0, 0, a, b, s, false, n); c.restore(); });
  for (const [x, w, col] of [[690, 16, '#76b9ff'], [822, 6, '#9aa0b4'], [908, 6, '#9aa0b4']] as const) { c.fillStyle = col; c.beginPath(); c.roundRect(x - w / 2, DH - 5, w, 3, 1.5); c.fill(); }
  c.fillStyle = '#e2d8ff'; c.beginPath(); c.arc(28, cy, 10, 0, TAU); c.fill(); c.fillStyle = '#181b2c'; c.beginPath(); c.arc(33, cy - 4, 9, 0, TAU); c.fill();
  c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `12px ${UI_FONT}`; c.fillStyle = "#fff"; c.fillText('-4°C', 48, cy - 8); c.fillStyle = '#b4b9ca'; c.fillText('Go to bed', 48, cy + 8);
  // tray
  c.strokeStyle = '#e8ebf5'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(1094, cy + 2.5); c.lineTo(1099, cy - 2.5); c.lineTo(1104, cy + 2.5); c.stroke();
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(1129, cy + 6, 3 + i * 4.2, -Math.PI * 0.75, -Math.PI * 0.25); c.stroke(); }
  c.fillStyle = '#e8ebf5'; c.beginPath(); c.moveTo(1148, cy - 3); c.lineTo(1152, cy - 3); c.lineTo(1157, cy - 7); c.lineTo(1157, cy + 7); c.lineTo(1152, cy + 3); c.lineTo(1148, cy + 3); c.closePath(); c.fill();
  c.beginPath(); c.arc(1157, cy, 6, -0.8, 0.8); c.stroke();
  c.lineWidth = 1.3; c.beginPath(); c.roundRect(1175, cy - 5, 18, 10, 2.5); c.stroke(); c.fillRect(1177, cy - 3, 4, 6); c.fillRect(1194, cy - 2, 2, 4);
  c.font = `12px ${UI_FONT}`; c.textAlign = 'right'; c.fillText('3:07 AM', DW - 14, cy - 8); c.fillText('12/17/2026', DW - 14, cy + 9);
}

const APP_NAMES: Record<string, string> = {
  chatgpt: 'ChatGPT', defender: 'Defender', claude: 'Claude', kaspersky: 'Kaspersky', gemini: 'Gemini', update: 'Update',
  gc: 'Recycle Bin', taskmgr: 'Task Manager', firewall: 'Firewall', defrag: 'Defrag', mcafee: 'McAfee', ccleaner: 'CCleaner',
};
const MW = 560, MH = 500;
/** The pinned apps are the bosses of the game: they have been sitting there all along. */
function startMenu(c: Ctx) {
  c.fillStyle = 'rgba(255,255,255,0.07)'; c.beginPath(); c.roundRect(28, 24, MW - 56, 34, 17); c.fill();
  c.fillStyle = '#aeb3c4'; c.font = `13px ${UI_FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Search for apps, settings, and documents', 48, 41.5);
  const head = (s: string, y: number, b: string) => {
    c.fillStyle = '#fff'; c.font = `600 14px ${UI_FONT}`; c.textAlign = 'left'; c.fillText(s, 44, y);
    c.fillStyle = 'rgba(255,255,255,0.09)'; c.beginPath(); c.roundRect(MW - 116, y - 12, 76, 24, 4); c.fill();
    c.fillStyle = '#e6e8f0'; c.font = `12px ${UI_FONT}`; c.textAlign = 'center'; c.fillText(b, MW - 78, y + 0.5);
  };
  head('Pinned', 86, 'All apps  ›');
  BOSS_ORDER.forEach((id, i) => {
    const x = 76 + (i % 6) * 81.5, y = 138 + Math.floor(i / 6) * 92, a = BOSS_ART[id];
    c.save(); c.translate(x, y - 4); c.scale(44 / BOSS_SIZE, 44 / BOSS_SIZE); a.body.draw(c); a.glyph?.draw(c); c.restore();
    c.fillStyle = '#f2f3f8'; c.font = `12px ${UI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(APP_NAMES[id], x, y + 33);
  });
  head('Recommended', 316, 'More  ›');
  ([['saw.exe', 'Just now', 'saw'], ['hw_FINAL_v7.docx', '2h ago', 'doc'], ['free_ram.zip', 'Yesterday', 'zip'], ['not_a_virus.exe', 'Recently added', 'exe']] as const).forEach(([n, s, k], i) => {
    const x = 62 + (i % 2) * 250, y = 360 + Math.floor(i / 2) * 50;
    if (k === 'doc') docIcon(c, x, y, 0.62, '#2b6fd6');
    else if (k === 'zip') folderIcon(c, x, y, 0.6);
    else { c.fillStyle = '#e9edf6'; c.beginPath(); c.roundRect(x - 13, y - 12, 26, 24, 3); c.fill(); c.fillStyle = k === 'saw' ? '#e0a310' : '#6a46ff'; c.fillRect(x - 13, y - 12, 26, 6); }
    c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `12.5px ${UI_FONT}`; c.fillText(n, x + 26, y - 7);
    c.fillStyle = '#a2a7ba'; c.font = `11.5px ${UI_FONT}`; c.fillText(s, x + 26, y + 9);
  });
  c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.roundRect(0, MH - 54, MW, 54, [0, 0, 9, 9]); c.fill();
  c.fillStyle = '#6a7396'; c.beginPath(); c.arc(62, MH - 27, 14, 0, TAU); c.fill();
  c.fillStyle = '#e6e9f4'; c.beginPath(); c.arc(62, MH - 31, 5, 0, TAU); c.fill(); c.beginPath(); c.arc(62, MH - 17.5, 8.5, Math.PI, TAU); c.fill();
  c.fillStyle = '#fff'; c.font = `12.5px ${UI_FONT}`; c.textAlign = 'left'; c.fillText('User', 86, MH - 26.5);
  c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.beginPath(); c.arc(MW - 56, MH - 26, 7, -Math.PI * 0.3, Math.PI * 1.3); c.moveTo(MW - 56, MH - 35); c.lineTo(MW - 56, MH - 27); c.stroke();
}

// ------------------------------------------------------------------ terminals and errors
const P = 'C:\\Windows\\System32>';
const bar = (n: number): TermLine => [['[' + '#'.repeat(n) + '.'.repeat(24 - n) + '] ', TERM.green], [Math.round((n / 24) * 100) + '%', TERM.text]];
const TERMS: { title: string; x: number; y: number; w: number; h: number; lines: TermLine[] }[] = [
  { title: 'Administrator: Command Prompt', x: 170, y: 70, w: 600, h: 330, lines: ['Microsoft Windows [Version 10.0.26300]', '(c) Microsoft Corporation. All rights reserved.', '', P + ' saw.exe --target System32', 'Sharpening teeth...', bar(5), bar(8), [['warning: ', TERM.yellow], ['folder is still in use', TERM.text]], bar(10), P] },
  { title: 'Windows PowerShell', x: 560, y: 190, w: 610, h: 350, lines: [[['PS C:\\> ', TERM.text], ['Get-Process', TERM.yellow], [' | Sort-Object Fear', TERM.text]], '', [['Handles  NPM(K)    CPU(s)   ProcessName', TERM.green]], [['-------  ------    ------   -----------', TERM.green]], '   1337      42     98.20   explorer', '    404      13     77.01   winlogon', '      6       6     66.60   not_a_virus', '    212      19     12.45   svchost', '    198      11      9.31   svchost', '', 'PS C:\\>'] },
  { title: 'C:\\WINDOWS\\system32\\cmd.exe', x: 250, y: 250, w: 590, h: 330, lines: [P + ' copy saw.exe C:\\Windows\\', '        1 file(s) copied.', '', P + ' icacls . /grant virus:F', 'processed file: kernel32.dll', 'processed file: ntdll.dll', 'processed file: user32.dll', [['Access is granted. ', TERM.green], ['Somehow.', TERM.text]], '', P] },
  { title: 'Administrator: System32', x: 480, y: 60, w: 640, h: 350, lines: ['cutting kernel32.dll', 'cutting ntdll.dll', 'cutting gdi32.dll', [['error: ', TERM.red], ['shell32.dll is holding on', TERM.text]], 'cutting user32.dll', 'cutting advapi32.dll', 'cutting winmm.dll', bar(9), bar(10), P] },
  { title: 'Command Prompt', x: 330, y: 150, w: 620, h: 360, lines: [P + ' echo everything is fine', 'everything is fine', '', P + ' saw.exe --faster', bar(11), bar(13), bar(16), '', P] },
];
const ERRORS: [title: string, text: string[], code?: string][] = [
  ['explorer.exe - Application Error', ['The application was unable to start correctly (0xc0000142).', 'Click OK to close the application.']],
  ['winlogon.exe - System Error', ['The code execution cannot proceed because half of', 'kernel32.dll was not found.']],
  ['svchost.exe - Entry Point Not Found', ['The procedure entry point could not be located.', 'It was here a minute ago.']],
  ['System32', ['41% of this folder is missing.', 'Do you want to keep the rest?']],
];
const EW = 470, EH = 190;
function errorBox(c: Ctx, x: number, y: number, [title, text]: (typeof ERRORS)[number], top: boolean) {
  winFrame(c, x, y, EW, EH, '#ffffff', 8, 'rgba(0,0,0,0.35)');
  c.fillStyle = top ? '#111' : '#8a8a8a'; c.font = `12.5px ${UI_FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(title, x + 14, y + 17);
  winButtons(c, x + EW, y, 34, '#333', true);
  const g = c.createLinearGradient(0, y + 60, 0, y + 98); g.addColorStop(0, '#f0564a'); g.addColorStop(1, '#c42b1c');
  c.fillStyle = g; c.beginPath(); c.arc(x + 42, y + 78, 18, 0, TAU); c.fill();
  c.strokeStyle = '#fff'; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 35, y + 71); c.lineTo(x + 49, y + 85); c.moveTo(x + 49, y + 71); c.lineTo(x + 35, y + 85); c.stroke(); c.lineCap = 'butt';
  c.fillStyle = '#111'; c.font = `13.5px ${UI_FONT}`; text.forEach((l, i) => c.fillText(l, x + 76, y + 69 + i * 20));
  c.fillStyle = '#f0f0f0'; c.beginPath(); c.roundRect(x, y + EH - 54, EW, 54, [0, 0, 8, 8]); c.fill();
  c.fillStyle = '#fdfdfd'; c.beginPath(); c.roundRect(x + EW - 106, y + EH - 41, 90, 28, 4); c.fill();
  c.strokeStyle = top ? '#0067c0' : '#c8c8c8'; c.lineWidth = top ? 2 : 1; c.stroke();
  c.fillStyle = '#111'; c.font = `13px ${UI_FONT}`; c.textAlign = 'center'; c.fillText('OK', x + EW - 61, y + EH - 26.5);
}

const PAD = 60; // room for the shadow of a window
function still(w: number, h: number, paint: (c: Ctx) => void) {
  const [cv, c] = canvas((w + PAD * 2) * K, (h + PAD * 2) * K);
  c.scale(K, K); c.translate(PAD, PAD); paint(c);
  return cv;
}

// ------------------------------------------------------------------ the screen at a moment
export class Desktop {
  readonly cv: HTMLCanvasElement;
  private c: Ctx;
  private base: HTMLCanvasElement;
  private menu: HTMLCanvasElement;
  /** Every error box twice: active, and under another one. */
  private errors: [HTMLCanvasElement, HTMLCanvasElement][];
  constructor() {
    [this.cv, this.c] = canvas(DW * K, DH * K);
    let b: Ctx;
    [this.base, b] = canvas(DW * K, DH * K); b.scale(K, K);
    wallpaper(b);
    [...ICONS, RIGHT].forEach((col, i) => col.forEach(([name, icon], j) => { const x = col === RIGHT ? DW - 60 : 52 + i * 94, y = 46 + j * 100; if (icon) { icon(b, x, y); label(b, name, x, y + (j ? 36 : 34)); } }));
    // windows are painted once, soft shadow included: that is too slow to do in the middle of the show
    this.menu = still(MW, MH, (c) => { winFrame(c, 0, 0, MW, MH, '#252a40', 9); startMenu(c); });
    this.errors = ERRORS.map((e) => [still(EW, EH, (c) => errorBox(c, 0, 0, e, true)), still(EW, EH, (c) => errorBox(c, 0, 0, e, false))]);
  }

  /** The picture for time `t`; `on` 0..1 is how far the monitor has woken up. */
  draw(t: number): HTMLCanvasElement {
    const c = this.c, I = INTRO;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base, 0, 0);
    c.setTransform(K, 0, 0, K, 0, 0);
    // the folder shivers: somebody is in there
    const alive = t > I.errors.at ? 1 : 0, sh = alive * Math.sin(t * 62) * 1.6;
    folderIcon(c, FOLDER_AT.x + sh, FOLDER_AT.y); label(c, 'System32', FOLDER_AT.x, FOLDER_AT.y + 34);

    const open = I.start.find(([a, b]) => t >= a && t < b + 0.12);
    for (let i = 0; i < I.term.n; i++) {
      const a = I.term.at + i * I.term.every, k = easeOut(seg(t, a, a + 0.06)), out = seg(t, a + I.term.life, a + I.term.life + 0.04);
      if (k <= 0 || out >= 1) continue;
      const w = TERMS[i], s = 0.9 + 0.1 * k - 0.06 * out, n = Math.max(1, Math.ceil(w.lines.length * clamp01((t - a) / (I.term.life * 0.7))));
      c.save(); c.globalAlpha = k * (1 - out);
      c.translate(w.x + w.w / 2, w.y + w.h / 2); c.scale(s, s); c.translate(-w.x - w.w / 2, -w.y - w.h / 2);
      drawTerminal(c, { ...w, lines: w.lines.slice(0, n), size: 15 });
      c.restore();
    }
    let shown = 0;
    for (let i = 0; i < I.errors.n; i++) if (t >= I.errors.at + i * I.errors.every) shown = i + 1;
    for (let i = 0; i < shown; i++) {
      const a = I.errors.at + i * I.errors.every, k = easeOut(seg(t, a, a + 0.1)), x = 330 + i * 34, y = 150 + i * 46, s = 0.92 + 0.08 * k;
      c.save(); c.globalAlpha = k; c.translate(x + EW / 2, y + EH / 2); c.scale(s, s); c.translate(-x - EW / 2, -y - EH / 2);
      c.drawImage(this.errors[i][i === shown - 1 ? 0 : 1], x - PAD, y - PAD, EW + PAD * 2, EH + PAD * 2); c.restore();
    }
    if (open) {
      const k = easeOut(seg(t, open[0], open[0] + 0.14)) * (1 - seg(t, open[1], open[1] + 0.11) ** 2);
      const x = (DW - MW) / 2, y = DH - 48 - 12 - MH + (1 - k) * 170;
      c.save(); c.beginPath(); c.rect(0, 0, DW, DH - 48); c.clip(); c.globalAlpha = Math.min(1, k * 1.6);
      c.drawImage(this.menu, x - PAD, y - PAD, MW + PAD * 2, MH + PAD * 2);
      c.restore();
    }
    taskbar(c, !!open);
    // the picture jumps when the keyboard is hit
    const hit = ring(t, I.slam, 70, 12);
    if (Math.abs(hit) > 0.02) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.cv, 0, hit * 14); c.restore(); }
    // waking up
    const on = seg(t, I.on, I.on + 0.22);
    if (on < 1) { c.fillStyle = `rgba(5,5,14,${1 - on})`; c.fillRect(0, 0, DW, DH); }
    return this.cv;
  }
}
