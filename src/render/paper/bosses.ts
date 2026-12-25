import type { BossId } from '../../core/types';
import { BOSS_SIZE, type BossArt, type BossPieces, type Piece } from './api';
import { INK, TAU, cutCorner, extentAlong, flap, piece, rng, snapHalves, snapNormal, sticker, type Snap } from './util';

/**
 * Boss stickers: the real app icons, ported from styles/b-cutout-glow.html.
 * Drawn in the mockup's own coordinates (icon size S = 200, border 10) and scaled to game units.
 */

const S = 200, BRD = 10;
const K = BOSS_SIZE / (S + 2 * BRD + 4); // mockup px -> game units

type Draw = (c: CanvasRenderingContext2D) => void;
const rrect = (x: number, y: number, w: number, h: number, r: number | number[]): Draw => (c) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const stick = (c: CanvasRenderingContext2D, path: Draw, fill: string | CanvasGradient, b = BRD) => sticker(c, path, fill, b, 2);
/** Sticker made of several overlapping parts: one even border around their union. */
function stickParts(c: CanvasRenderingContext2D, parts: Draw[], b = BRD) {
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const p of parts) { p(c); c.lineWidth = 2 * b + 4; c.strokeStyle = INK; c.stroke(); }
  for (const p of parts) { p(c); c.lineWidth = 2 * b; c.strokeStyle = '#fff'; c.stroke(); }
  for (const p of parts) { p(c); c.fillStyle = '#fff'; c.fill(); }
}
const clipTo = (c: CanvasRenderingContext2D, path: Draw, fn: () => void) => { c.save(); path(c); c.clip(); fn(); c.restore(); };

// ------------------------------------------------------------------ ChatGPT
const KNOT = 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z';
let knotPath: Path2D | null = null;
function knot(c: CanvasRenderingContext2D, size: number, col: string) {
  knotPath ??= new Path2D(KNOT);
  const k = size / 24; c.save(); c.scale(k, k); c.translate(-12, -12); c.fillStyle = col; c.fill(knotPath); c.restore();
}

/**
 * `w`, `h`: the box of the sticker when it is larger than BOSS_SIZE (the texture is cut at the box). `hub`: see build().
 * `snap`: where phase 3 breaks the icon, when the usual diagonal would run along something thin (a ray, an arm).
 */
interface Def { body: Draw; glyph?: Draw; spin: number; accent: number; w?: number; h?: number; hub?: boolean; snap?: Partial<Snap> }
const SNAP: Snap = { deg: 116, along: 5, across: 5 };

/** Through the waist of the star: two arms each. */
const STAR_SNAP: Partial<Snap> = { deg: 135, along: 2.5, across: 3.5 };

const DEFS: Record<BossId | 'geminiAlt', Def> = {
  chatgpt: {
    accent: 0x10a37f, spin: 0.35,
    body(c) {
      const sq = rrect(-S / 2, -S / 2, S, S, S * 0.23);
      stick(c, sq, '#10A37F');
      clipTo(c, sq, () => { c.fillStyle = '#0E9171'; c.beginPath(); c.moveTo(S * 0.5, -S * 0.5); c.lineTo(S * 0.5, S * 0.5); c.lineTo(-S * 0.5, S * 0.5); c.closePath(); c.fill(); });
    },
    glyph(c) { knot(c, S * 0.66, '#fff'); },
  },

  defender: {
    accent: 0x1c74d9, spin: 0,
    body(c) {
      const sh: Draw = (g) => { g.beginPath(); g.moveTo(-S * 0.42, -S * 0.37); g.quadraticCurveTo(0, -S * 0.5, S * 0.42, -S * 0.37); g.lineTo(S * 0.42, S * 0.02); g.bezierCurveTo(S * 0.41, S * 0.28, S * 0.2, S * 0.42, 0, S * 0.52); g.bezierCurveTo(-S * 0.2, S * 0.42, -S * 0.41, S * 0.28, -S * 0.42, S * 0.02); g.closePath(); };
      stick(c, sh, '#3FA2F7');
      clipTo(c, sh, () => { c.fillStyle = '#0C5BC4'; c.fillRect(-S, -S, S, 2 * S); });
      c.save(); c.scale(0.84, 0.84); c.translate(0, -S * 0.01); sh(c); c.lineWidth = S * 0.025; c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke(); c.restore();
    },
    glyph(c) {
      const q = S * 0.115, gp = S * 0.022, cy = -S * 0.05;
      c.fillStyle = '#fff';
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(a < 0 ? -q - gp / 2 : gp / 2, cy + (b < 0 ? -q - gp / 2 : gp / 2), q, q);
    },
  },

  claude: {
    accent: 0xd97757, spin: 0, hub: true, w: 52, h: 52, snap: { deg: 113, along: 4, across: -5 }, // between the rays, not along one
    body(c) {
      const r = rng(31), N = 12, rays: { a: number; L: number; w: number }[] = [];
      for (let i = 0; i < N; i++) { const a = (i / N) * TAU + (r() - 0.5) * 0.22, L = S * (0.34 + r() * 0.16), w = S * (0.07 + r() * 0.03); r(); rays.push({ a, L, w }); }
      const pass = (lw: number, col: string) => {
        c.strokeStyle = col; c.lineCap = 'round';
        for (const ry of rays) { c.lineWidth = ry.w + lw; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(ry.a) * ry.L, Math.sin(ry.a) * ry.L); c.stroke(); }
      };
      pass(2 * BRD + 4, INK); pass(2 * BRD, '#fff'); pass(0, '#D97757');
      c.fillStyle = '#D97757'; c.beginPath(); c.arc(0, 0, S * 0.09, 0, TAU); c.fill();
    },
  },

  kaspersky: {
    accent: 0x00a88e, spin: 0,
    body(c) {
      const sq = rrect(-S / 2, -S / 2, S, S, S * 0.2);
      stick(c, sq, '#00A88E');
      clipTo(c, sq, () => { c.fillStyle = '#008F78'; c.beginPath(); c.arc(S * 0.55, S * 0.55, S * 0.62, 0, TAU); c.fill(); });
    },
    glyph(c) {
      c.fillStyle = '#fff'; c.fillRect(-S * 0.25, -S * 0.29, S * 0.14, S * 0.58);
      c.lineCap = 'butt'; c.strokeStyle = '#fff'; c.lineWidth = S * 0.14;
      c.save(); c.beginPath(); c.rect(-S * 0.2, -S * 0.29, S * 0.5, S * 0.58); c.clip();
      c.beginPath(); c.moveTo(-S * 0.13, S * 0.06); c.lineTo(S * 0.2, -S * 0.29); c.stroke();
      c.beginPath(); c.moveTo(-S * 0.06, -S * 0.04); c.lineTo(S * 0.23, S * 0.29); c.stroke();
      c.restore();
    },
  },

  gemini: { accent: 0x7c6be6, spin: 0, w: 52, h: 52, snap: STAR_SNAP, body: geminiStar(['#2F7BF5', '#7C6BE6', '#B46BC4', '#D9707F']) },
  geminiAlt: { accent: 0x1aa6b7, spin: 0, w: 52, h: 52, snap: STAR_SNAP, body: geminiStar(['#12A87A', '#1AA6B7', '#2F7BF5', '#5B6BE6']) },

  update: {
    accent: 0x0067c0, spin: 1.6,
    body(c) {
      const d: Draw = (g) => { g.beginPath(); g.arc(0, 0, S * 0.48, 0, TAU); };
      stick(c, d, '#E4EFFC');
      clipTo(c, d, () => { c.fillStyle = '#CFE2F8'; c.beginPath(); c.arc(S * 0.3, S * 0.35, S * 0.5, 0, TAU); c.fill(); });
    },
    glyph(c) {
      const R = S * 0.28, lw = S * 0.1;
      c.strokeStyle = '#0067C0'; c.fillStyle = '#0067C0'; c.lineWidth = lw; c.lineCap = 'butt';
      for (let k = 0; k < 2; k++) {
        c.save(); c.rotate(k * Math.PI);
        c.beginPath(); c.arc(0, 0, R, -Math.PI * 0.95, -Math.PI * 0.12); c.stroke();
        const a = -Math.PI * 0.12;
        c.save(); c.translate(Math.cos(a) * R, Math.sin(a) * R); c.rotate(a + Math.PI / 2);
        c.beginPath(); c.moveTo(-lw * 0.2, -lw * 1.05); c.lineTo(lw * 1.25, 0); c.lineTo(-lw * 0.2, lw * 1.05); c.closePath(); c.fill();
        c.restore(); c.restore();
      }
    },
  },

  // Recycle Bin is the Garbage Collector
  gc: {
    accent: 0x2b7be4, spin: 0,
    body(c) {
      c.save(); c.translate(0, S * 0.04);
      const body: Draw = (g) => { g.beginPath(); g.moveTo(-S * 0.34, -S * 0.2); g.lineTo(S * 0.34, -S * 0.2); g.lineTo(S * 0.27, S * 0.5); g.lineTo(-S * 0.27, S * 0.5); g.closePath(); };
      const lid = rrect(-S * 0.4, -S * 0.32, S * 0.8, S * 0.11, S * 0.04), knob = rrect(-S * 0.1, -S * 0.42, S * 0.2, S * 0.1, S * 0.03);
      stickParts(c, [body, lid, knob]);
      body(c); c.fillStyle = '#DCE6F4'; c.fill();
      clipTo(c, body, () => { c.fillStyle = '#C3D2EA'; c.fillRect(S * 0.05, -S, S, 2 * S); });
      c.save(); c.translate(0, S * 0.16); c.strokeStyle = '#2B7BE4'; c.fillStyle = '#2B7BE4'; c.lineWidth = S * 0.045; c.lineCap = 'round';
      for (let k = 0; k < 3; k++) { c.save(); c.rotate((k * TAU) / 3); c.beginPath(); c.moveTo(-S * 0.1, S * 0.08); c.lineTo(S * 0.08, S * 0.08); c.stroke(); c.beginPath(); c.moveTo(S * 0.14, S * 0.08); c.lineTo(S * 0.06, S * 0.02); c.lineTo(S * 0.06, S * 0.14); c.closePath(); c.fill(); c.restore(); }
      c.restore();
      // lid on top, with the thin white cut between lid and bin
      c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.lineWidth = 6;
      knob(c); c.stroke(); knob(c); c.fillStyle = '#EEF3FB'; c.fill();
      lid(c); c.stroke(); lid(c); c.fillStyle = '#EEF3FB'; c.fill();
      c.restore();
    },
  },

  taskmgr: {
    accent: 0x1a73e8, spin: 0,
    body(c) {
      stick(c, rrect(-S * 0.5, -S * 0.44, S, S * 0.88, S * 0.14), '#F3F7FD');
      c.fillStyle = '#1A73E8'; c.beginPath(); c.roundRect(-S * 0.5, -S * 0.44, S, S * 0.17, [S * 0.14, S * 0.14, 0, 0]); c.fill();
      c.fillStyle = '#fff'; for (let i = 0; i < 3; i++) c.fillRect(S * (0.22 + i * 0.08), -S * 0.375, S * 0.045, S * 0.045);
      c.save(); c.beginPath(); c.rect(-S * 0.4, -S * 0.19, S * 0.8, S * 0.55); c.clip();
      c.strokeStyle = '#D6E3F5'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-S * 0.4, -S * 0.19 + i * S * 0.14); c.lineTo(S * 0.4, -S * 0.19 + i * S * 0.14); c.stroke(); }
      const curve = () => { c.beginPath(); for (let x = -S * 0.42; x <= S * 0.42; x += 6) { const u = (x + 50) * 0.045; const y = S * 0.18 - (Math.sin(u) * 0.5 + Math.sin(u * 2.3 + 1) * 0.3 + 0.1 + Math.max(0, Math.sin(u * 0.5)) * 0.6) * S * 0.18; x === -S * 0.42 ? c.moveTo(x, y) : c.lineTo(x, y); } };
      curve(); c.lineTo(S * 0.42, S * 0.4); c.lineTo(-S * 0.42, S * 0.4); c.closePath(); c.fillStyle = '#D1E3FA'; c.fill();
      curve(); c.strokeStyle = '#1A73E8'; c.lineWidth = S * 0.035; c.lineJoin = 'round'; c.stroke();
      c.restore();
      c.strokeStyle = '#1A73E8'; c.lineWidth = 3; c.strokeRect(-S * 0.4, -S * 0.19, S * 0.8, S * 0.55);
    },
  },

  // ---------------------------------------------------------------- new, in the same manner
  firewall: {
    accent: 0xb8612f, spin: 0,
    body(c) {
      const wall = rrect(-S * 0.48, -S * 0.42, S * 0.96, S * 0.76, S * 0.05);
      stick(c, wall, '#EADBCB');
      clipTo(c, wall, () => {
        const rows = 4, bh = (S * 0.76) / rows, gap = S * 0.035, bw = S * 0.3;
        for (let r = 0; r < rows; r++) {
          const y = -S * 0.42 + r * bh + gap / 2, off = r % 2 ? -bw / 2 : 0;
          for (let i = -1; i < 5; i++) {
            const x = -S * 0.48 + off + i * bw + gap / 2;
            c.fillStyle = (r + i) % 3 === 0 ? '#9E4E25' : '#B8612F';
            c.fillRect(x, y, bw - gap, bh - gap);
          }
        }
      });
    },
    glyph(c) {
      const R = S * 0.25, cy = S * 0.12;
      const d: Draw = (g) => { g.beginPath(); g.arc(0, cy, R, 0, TAU); };
      stick(c, d, '#2F7BD8', BRD * 0.8);
      clipTo(c, d, () => {
        c.fillStyle = '#1F63BC'; c.beginPath(); c.arc(R * 0.55, cy + R * 0.6, R * 0.95, 0, TAU); c.fill();
        c.strokeStyle = '#BFE0FF'; c.lineWidth = S * 0.022;
        c.beginPath(); c.ellipse(0, cy, R * 0.45, R, 0, 0, TAU); c.stroke();
        c.beginPath(); c.moveTo(0, cy - R); c.lineTo(0, cy + R); c.stroke();
        for (const k of [-0.5, 0, 0.5]) { const yy = cy + k * R, hw = Math.sqrt(1 - k * k) * R; c.beginPath(); c.moveTo(-hw, yy); c.lineTo(hw, yy); c.stroke(); }
      });
    },
  },

  defrag: {
    accent: 0x2b6fd6, spin: 0, h: 52, snap: { deg: 103, along: 4, across: -3 }, // in through the step of the stairs, clear of the loose block
    body(c) {
      const bs = S * 0.2, gp = S * 0.03, x0 = -S * 0.45, yb = S * 0.08;
      // block staircase: [col,row,colour]; row 0 sits on the drive
      const blocks: [number, number, string][] = [
        [0, 0, '#2B6FD6'], [1, 0, '#2B6FD6'], [2, 0, '#4CA3F0'], [3, 0, '#2B6FD6'],
        [0, 1, '#4CA3F0'], [1, 1, '#2B6FD6'], [2, 1, '#F2C230'],
        [0, 2, '#2B6FD6'], [1, 2, '#F2C230'],
      ];
      const loose: [number, number] = [x0 + 3 * (bs + gp) + S * 0.05, yb - 2 * (bs + gp) - S * 0.12];
      const drive = rrect(-S * 0.48, yb + gp, S * 0.96, S * 0.34, S * 0.07);
      const stack: Draw = (g) => {
        g.beginPath();
        for (const [i, r] of blocks) g.rect(x0 + i * (bs + gp), yb - (r + 1) * (bs + gp) + gp, bs, bs);
      };
      const looseD: Draw = (g) => { g.beginPath(); g.rect(loose[0], loose[1], bs, bs); };
      stickParts(c, [drive, stack, looseD]);
      drive(c); c.fillStyle = '#C9D0DE'; c.fill();
      clipTo(c, drive, () => { c.fillStyle = '#AEB7CA'; c.fillRect(-S, yb + gp + S * 0.2, 2 * S, S); });
      c.fillStyle = '#3BD16F'; c.beginPath(); c.arc(S * 0.34, yb + gp + S * 0.1, S * 0.035, 0, TAU); c.fill();
      c.fillStyle = '#8F99B0'; c.fillRect(-S * 0.38, yb + gp + S * 0.08, S * 0.36, S * 0.04);
      for (const [i, r, col] of blocks) { c.fillStyle = col; c.fillRect(x0 + i * (bs + gp), yb - (r + 1) * (bs + gp) + gp, bs, bs); }
      c.fillStyle = '#4CA3F0'; c.fillRect(loose[0], loose[1], bs, bs);
    },
  },

  mcafee: {
    accent: 0xe8e0d0, spin: 0,
    body(c) {
      const sq = rrect(-S / 2, -S / 2, S, S, S * 0.22);
      stick(c, sq, '#F6F2EA');
      clipTo(c, sq, () => { c.fillStyle = '#E8E0D2'; c.beginPath(); c.moveTo(S * 0.5, -S * 0.5); c.lineTo(S * 0.5, S * 0.5); c.lineTo(-S * 0.5, S * 0.5); c.closePath(); c.fill(); });
    },
    glyph(c) {
      // the M-shield
      c.fillStyle = '#7A1E3C';
      c.beginPath(); c.moveTo(-S * 0.3, -S * 0.3); c.quadraticCurveTo(-S * 0.3, -S * 0.34, -S * 0.26, -S * 0.34);
      c.lineTo(S * 0.26, -S * 0.34); c.quadraticCurveTo(S * 0.3, -S * 0.34, S * 0.3, -S * 0.3); c.lineTo(S * 0.3, S * 0.02);
      c.bezierCurveTo(S * 0.3, S * 0.2, S * 0.15, S * 0.31, 0, S * 0.38); c.bezierCurveTo(-S * 0.15, S * 0.31, -S * 0.3, S * 0.2, -S * 0.3, S * 0.02);
      c.closePath(); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = S * 0.085; c.lineJoin = 'miter'; c.miterLimit = 3; c.lineCap = 'butt';
      c.beginPath(); c.moveTo(-S * 0.155, S * 0.17); c.lineTo(-S * 0.155, -S * 0.15); c.lineTo(0, S * 0.02); c.lineTo(S * 0.155, -S * 0.15); c.lineTo(S * 0.155, S * 0.17); c.stroke();
    },
  },

  ccleaner: {
    accent: 0xee7b22, spin: 0,
    body(c) {
      const d: Draw = (g) => { g.beginPath(); g.arc(0, 0, S * 0.48, 0, TAU); };
      stick(c, d, '#F6F2EA');
      // the C: a thick ring open to the right
      c.strokeStyle = '#EE7B22'; c.lineWidth = S * 0.13; c.lineCap = 'butt';
      c.beginPath(); c.arc(0, 0, S * 0.3, Math.PI * 0.22, Math.PI * 1.78); c.stroke();
      c.strokeStyle = '#C95F12'; c.beginPath(); c.arc(0, 0, S * 0.3, Math.PI * 0.22, Math.PI * 0.75); c.stroke();
    },
    glyph(c) {
      // the broom: handle from the opening of the C, bristles fanning out at the centre-left
      c.save(); c.rotate(-0.62);
      c.fillStyle = '#8A5A2B'; c.fillRect(-S * 0.02, -S * 0.02, S * 0.42, S * 0.05);
      c.fillStyle = '#F2C14E';
      c.beginPath(); c.moveTo(0, -S * 0.04); c.lineTo(-S * 0.22, -S * 0.11); c.lineTo(-S * 0.22, S * 0.14); c.lineTo(0, S * 0.07); c.closePath(); c.fill();
      c.strokeStyle = '#D9A12E'; c.lineWidth = S * 0.018;
      for (const k of [-0.03, 0.03, 0.09]) { c.beginPath(); c.moveTo(-S * 0.03, k * S * 0.7 + S * 0.01); c.lineTo(-S * 0.2, k * S * 1.7 + S * 0.01); c.stroke(); }
      c.fillStyle = '#6E4520'; c.fillRect(-S * 0.03, -S * 0.05, S * 0.05, S * 0.13);
      c.restore();
    },
  },
};

function geminiStar(stops: string[]): Draw {
  return (c) => {
    const R = S * 0.52;
    const star: Draw = (g) => { g.beginPath(); g.moveTo(0, -R); g.quadraticCurveTo(R * 0.06, -R * 0.06, R, 0); g.quadraticCurveTo(R * 0.06, R * 0.06, 0, R); g.quadraticCurveTo(-R * 0.06, R * 0.06, -R, 0); g.quadraticCurveTo(-R * 0.06, -R * 0.06, 0, -R); g.closePath(); };
    const gr = c.createLinearGradient(-R * 0.7, R * 0.7, R * 0.7, -R * 0.7);
    gr.addColorStop(0, stops[0]); gr.addColorStop(0.5, stops[1]); gr.addColorStop(0.85, stops[2]); gr.addColorStop(1, stops[3]);
    stick(c, star, gr);
  };
}

// ------------------------------------------------------------------ assembly
const scaled = (w: number, h: number, d: Draw): Piece => piece(w, h, (c) => { c.save(); c.scale(K, K); d(c); c.restore(); });

function build(d: Def): BossPieces {
  const w = d.w ?? BOSS_SIZE, h = d.h ?? BOSS_SIZE;
  const raw = scaled(w, h, d.body);
  // The mockup draws every icon around its own origin, and for a shield, a bin or a wall that is not the middle of the sticker.
  // Laps, rings and the push are all measured from the boss position, so the art is shifted to have its middle exactly there.
  // Measured on the first draw, from the opaque pixels of the body. `hub`: the origin is the visible centre already (rays from a point).
  let off: { x: number; y: number } | null = null;
  const mid = () => (off ??= d.hub ? { x: 0, y: 0 } : { x: (extentAlong(raw, 1, 0) - extentAlong(raw, -1, 0)) / 2, y: (extentAlong(raw, 0, 1) - extentAlong(raw, 0, -1)) / 2 });
  const centred = (p: Piece) => piece(w, h, (c) => { const o = mid(); c.save(); c.translate(-o.x, -o.y); p.draw(c); c.restore(); });
  const body = centred(raw);
  const glyph = d.glyph ? centred(scaled(w, h, d.glyph)) : undefined;
  const whole = (c: CanvasRenderingContext2D) => { body.draw(c); glyph?.draw(c); }, snap = { ...SNAP, ...d.snap };
  return {
    body, glyph, spin: d.spin,
    worn: cutCorner(body), fold: flap(body, 2 * K),
    torn: snapHalves(w, h, whole, snap, BRD * K, 2 * K), apart: snapNormal(snap),
    accent: d.accent,
  };
}

export const BOSS_ART: BossArt = {
  defender: build(DEFS.defender), kaspersky: build(DEFS.kaspersky), firewall: build(DEFS.firewall),
  gc: build(DEFS.gc), taskmgr: build(DEFS.taskmgr), defrag: build(DEFS.defrag),
  claude: build(DEFS.claude), chatgpt: build(DEFS.chatgpt), gemini: build(DEFS.gemini),
  mcafee: build(DEFS.mcafee), ccleaner: build(DEFS.ccleaner), update: build(DEFS.update),
};

/** The second Gemini twin, in a cooler tone. */
export const GEMINI_ALT: BossPieces = build(DEFS.geminiAlt);

export const BOSS_ORDER: BossId[] = ['chatgpt', 'defender', 'claude', 'kaspersky', 'gemini', 'update', 'gc', 'taskmgr', 'firewall', 'defrag', 'mcafee', 'ccleaner'];
