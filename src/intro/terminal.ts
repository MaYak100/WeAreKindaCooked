import type { Ctx } from './util';

/** A realistic Windows Terminal window. Knows nothing about the intro, so the game can use it too. */
export type TermLine = string | [text: string, color: string][];
export interface TermOpts { x: number; y: number; w: number; h: number; title: string; lines: TermLine[]; size?: number; caret?: boolean }

export const MONO = "'Cascadia Mono', Consolas, 'SF Mono', Menlo, 'DejaVu Sans Mono', monospace";
export const UI_FONT = "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif";
export const TERM = { bar: '#2c2c2c', body: '#0c0c0c', text: '#cccccc', green: '#16c60c', yellow: '#f9f1a5', cyan: '#61d6d6', red: '#e74856', blue: '#3b78ff' };

/** Window body with the soft shadow and hairline of Windows 11. */
export function winFrame(c: Ctx, x: number, y: number, w: number, h: number, fill: string, r = 8, line = 'rgba(255,255,255,0.14)') {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 34 * scaleOf(c); c.shadowOffsetY = 12 * scaleOf(c);
  c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
  c.restore();
  c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.roundRect(x - 0.5, y - 0.5, w + 1, h + 1, r); c.stroke();
}
/** Canvas shadows ignore the transform, so their size needs the scale. */
export const scaleOf = (c: Ctx) => { const m = c.getTransform(); return Math.hypot(m.a, m.b); };

/** Minimise, maximise, close; (x, y) is the top right corner of the window. */
export function winButtons(c: Ctx, x: number, y: number, h: number, col: string, only = false) {
  c.strokeStyle = col; c.lineWidth = 1;
  const cy = y + h / 2, bx = x - 23;
  c.beginPath(); c.moveTo(bx - 5, cy - 5); c.lineTo(bx + 5, cy + 5); c.moveTo(bx + 5, cy - 5); c.lineTo(bx - 5, cy + 5);
  if (!only) { c.rect(bx - 51, cy - 5, 10, 10); c.moveTo(bx - 97, cy); c.lineTo(bx - 87, cy); }
  c.stroke();
}

export function drawTerminal(c: Ctx, o: TermOpts) {
  const { x, y, w, h } = o, bar = 38, size = o.size ?? 14, lh = size * 1.28;
  winFrame(c, x, y, w, h, TERM.body);
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 8); c.clip();
  c.fillStyle = TERM.bar; c.fillRect(x, y, w, bar);
  // the tab
  const tw = Math.min(250, w * 0.52);
  c.fillStyle = TERM.body; c.beginPath(); c.roundRect(x + 8, y + 7, tw, bar, [8, 8, 0, 0]); c.fill();
  c.fillStyle = '#1f1f1f'; c.beginPath(); c.roundRect(x + 18, y + 15, 16, 14, 2.5); c.fill();
  c.strokeStyle = '#9a9a9a'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left';
  c.font = `700 9px ${MONO}`; c.fillText('>_', x + 20.5, y + 22.5);
  c.font = `12px ${UI_FONT}`;
  let title = o.title;
  while (title.length > 4 && c.measureText(title).width > tw - 66) title = title.slice(0, -2).trimEnd() + '…';
  c.fillText(title, x + 42, y + 22.5);
  c.strokeStyle = '#cfcfcf'; c.beginPath();
  const tx = x + tw - 10, ty = y + 22.5;
  c.moveTo(tx - 4, ty - 4); c.lineTo(tx + 4, ty + 4); c.moveTo(tx + 4, ty - 4); c.lineTo(tx - 4, ty + 4);
  c.moveTo(tx + 28, ty); c.lineTo(tx + 38, ty); c.moveTo(tx + 33, ty - 5); c.lineTo(tx + 33, ty + 5);
  c.moveTo(tx + 58, ty - 2); c.lineTo(tx + 62, ty + 2); c.lineTo(tx + 66, ty - 2); c.stroke();
  winButtons(c, x + w, y, bar, '#e8e8e8');
  // text: the last lines that fit
  c.font = `${size}px ${MONO}`; c.textBaseline = 'alphabetic';
  const fit = Math.floor((h - bar - 14) / lh), shown = o.lines.slice(-fit);
  let cx = x + 12, cy = y + bar + 8 + size;
  for (const l of shown) {
    cx = x + 12;
    for (const [s, col] of typeof l === 'string' ? [[l, TERM.text]] : l) { c.fillStyle = col; c.fillText(s, cx, cy); cx += c.measureText(s).width; }
    cy += lh;
  }
  if (o.caret !== false) { c.fillStyle = '#fff'; c.fillRect(cx + 1, cy - lh + 2, size * 0.55, 2); }
  c.restore();
}
