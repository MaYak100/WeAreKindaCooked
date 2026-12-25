import type { BossId } from '../core/types';
import { T } from '../text';
import { BOSS_AV_UNITS, bossAvatar, bossMask } from './avatar';
import { scriptsEl, fmtTime, h, txt } from './dom';
import { rand, reduced, sign } from './motion';
import { Slip, slip, slipOf, type Paper } from './slip';

/**
 * The intro strip, in game units: `margin` to the arena edge left and right, `gap` between the icon's box and the text,
 * `pad` at the ends, `tilt` in degrees, `hole` = the hole relative to the sticker, `lift` = ms between the hole appearing
 * and the strip leaving. `trim`: the icon is shown without its outline and white border (2.7 units together): on the strip
 * there is only the picture, the border is the paper of the strip itself and leaves with the sticker when the hole is cut.
 */
const STRIP = { margin: 8, h: 62, pad: 12, gap: 3, tilt: -1.2, hole: 1.02, lift: 140, trim: 2.7 };

/**
 * One-shot slips during the fight. All of them sit in the top part of the arena and leave quickly:
 *   top centre: phase call; under it: boss intro / boss deleted; top left: dead note; top right: toasts.
 */
export function createMoments(layer: HTMLElement, toastLayer: HTMLElement) {
  const el = h('div', 'moments');
  const top = h('div', 'mo-top');
  const upper = h('div', 'mo-upper');
  const corner = h('div', 'mo-corner');
  el.append(top, upper, corner);
  layer.append(el);

  let intro: Slip | null = null;
  let introTimer = 0;
  let cutTimer = 0;
  const dropIntro = () => { clearTimeout(introTimer); clearTimeout(cutTimer); intro?.flick(); intro = null; };
  let phase: Slip | null = null;
  let phaseTimer = 0;
  let deleted: Slip | null = null;
  let deletedTimer = 0;
  let dead: Slip | null = null;
  let deadText: HTMLElement | null = null;
  let deadStr: string | null = null;

  const hold = (ms: number) => (reduced() ? ms * 0.8 : ms);

  return {
    /**
     * The intro strip: the backing sheet of the boss sticker. It lies across the arena with the icon exactly where the boss stands
     * (`spots`, game units), and the canvas draws the real boss under it. After `peel` seconds the icon on the strip becomes a hole
     * of the same shape and the strip is pulled away: the boss was in that place all along. Scene side: drawBoss() in render/scene.ts.
     */
    bossIntro(o: { id: BossId; name: string; title: string; quip: string; tier: number; spots?: { x: number; y: number }[]; arena?: { w: number; h: number }; peel?: number }) {
      clearTimeout(introTimer); clearTimeout(cutTimer);
      intro?.flick();
      const arena = o.arena ?? { w: 448, h: 252 }, spots = o.spots?.length ? o.spots : [{ x: arena.w / 2, y: arena.h / 2 }];
      const u = (n: number) => `calc(var(--px) * ${n.toFixed(2)})`;
      // Everything below is in game units: the strip is laid out against the arena, not against the text.
      const W = arena.w - STRIP.margin * 2, H = STRIP.h, S = BOSS_AV_UNITS, tilt = STRIP.tilt;
      const cx = arena.w / 2, cy = spots.reduce((a, p) => a + p.y, 0) / spots.length;
      const rad = (tilt * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      // Where each boss is on the tilted strip (the strip turns around its middle).
      const local = spots.map((p) => { const dx = p.x - cx, dy = p.y - cy; return { x: W / 2 + dx * cos + dy * sin, y: H / 2 - dx * sin + dy * cos }; });
      const s = slip({ paper: 'white', tilt, cls: 'mo-strip', cut: 9 });
      const st = s.root.style;
      st.left = u(cx - W / 2); st.top = u(cy - H / 2); st.width = u(W); st.height = u(H);
      const px = parseFloat(getComputedStyle(layer).getPropertyValue('--px')) || 3;
      const icons = local.map((p, i) => {
        const av = bossAvatar(o.id, S * px, 'mo-strip-icon', i > 0, STRIP.trim);
        av.style.left = u(p.x - S / 2); av.style.top = u(p.y - S / 2); av.style.rotate = `${-tilt}deg`;
        return av;
      });
      const left = Math.min(...local.map((p) => p.x)) - S / 2 - STRIP.gap, right = Math.max(...local.map((p) => p.x)) + S / 2 + STRIP.gap;
      const name = h('span', 'mo-strip-name', null, o.name);
      const side = h('span', 'mo-strip-side', null, h('span', 'mo-strip-quip', null, o.quip), h('span', 'mo-strip-tier', null, T().tierN(o.tier)));
      name.style.left = u(STRIP.pad); name.style.width = u(Math.max(20, left - STRIP.pad));
      side.style.left = u(right); side.style.width = u(Math.max(20, W - STRIP.pad - right));
      s.face.append(name, side, ...icons);
      el.append(s.root);
      intro = s;
      s.slap(0);
      const peel = (o.peel ?? 2) * 1000;
      // The sticker stays on the window, the sheet is lifted with a hole in it.
      cutTimer = window.setTimeout(() => {
        for (const av of icons) av.remove();
        // A hair larger than the sticker: under the rim of the hole is only the dark outline of the boss.
        const m = S * STRIP.hole, img = local.map((_, i) => `url(${bossMask(o.id, S * px, i > 0, -tilt)})`);
        for (const part of [s.face, s.shadow]) {
          const set = (k: string, v: string) => { part.style.setProperty(k, v); part.style.setProperty('-webkit-' + k, v); };
          set('mask-image', [...img, 'linear-gradient(#000, #000)'].join(', '));
          set('mask-size', [...local.map(() => `${u(m)} ${u(m)}`), '100% 100%'].join(', '));
          set('mask-position', [...local.map((p) => `${u(p.x - m / 2)} ${u(p.y - m / 2)}`), '0 0'].join(', '));
          set('mask-repeat', 'no-repeat');
          part.style.setProperty('mask-composite', 'exclude');
          part.style.setProperty('-webkit-mask-composite', 'xor');
        }
        s.root.classList.add('is-lifted');
      }, Math.max(0, peel - STRIP.lift));
      introTimer = window.setTimeout(() => {
        s.flick({ x: sign() * W * px * 0.85, y: -rand(40, 120) });
        if (intro === s) intro = null;
      }, peel);
    },
    phaseCall(o: { attack: string; phase: number }) {
      clearTimeout(phaseTimer);
      phase?.flick({ x: sign() * 300, y: -80 });
      const s = slip({ paper: 'ink', tilt: rand(-2.5, 2.5), cls: 'mo-phase', cut: 6, sticker: true });
      s.face.append(h('span', 'mo-phase-k', null, T().phaseN(o.phase + 1)), h('span', 'mo-phase-name', null, o.attack));
      top.append(s.root);
      phase = s;
      s.slap(0, { from: 1.35 });
      phaseTimer = window.setTimeout(() => {
        s.flick({ x: sign() * rand(200, 360), y: -rand(60, 140) });
        if (phase === s) phase = null;
      }, hold(1300));
    },
    bossDeleted(o: { name: string; time: number; scripts?: number }) {
      clearTimeout(deletedTimer);
      deleted?.flick();
      dropIntro();
      const s = slip({ paper: 'mint', tilt: rand(-2.5, 2.5), cls: 'mo-deleted', cut: 9, sticker: true });
      const name = h('span', 'mo-del-name', null, o.name);
      s.face.append(name, h('span', 'mo-del-time', null, T().deletedIn(fmtTime(o.time)), o.scripts ? scriptsEl(o.scripts) : null));
      upper.append(s.root);
      deleted = s;
      s.slap(0);
      setTimeout(() => name.classList.add('is-struck'), reduced() ? 0 : 320);
      deletedTimer = window.setTimeout(() => { s.tear(); if (deleted === s) deleted = null; }, hold(1900));
    },
    toast(text: string, kind: 'info' | 'bad' | 'good' = 'info', scripts = 0) {
      const paper: Paper = kind === 'good' ? 'mint' : 'white';
      const s = slip({ paper, tilt: rand(-2.5, 2.5), cls: `toast toast--${kind}`, cut: 6 });
      if (kind === 'bad') s.face.append(h('span', 'toast-mark', { 'aria-hidden': 'true' }, '!'));
      s.face.append(h('span', 'toast-text', null, text, scripts ? scriptsEl(scripts) : null));
      s.root.setAttribute('role', 'status');
      toastLayer.prepend(s.root);
      const all = toastLayer.querySelectorAll('.toast');
      for (let i = 3; i < all.length; i++) slipFlick(all[i] as HTMLElement);
      s.slap(0, { from: 1.3 });
      setTimeout(() => s.flick({ x: rand(200, 320), y: -rand(20, 80) }), hold(2400 + Math.min(1800, text.length * 30)));
    },
    setDeadNote(text: string | null) {
      if (text === deadStr) return;
      deadStr = text;
      if (!text) { dead?.flick({ x: -sign() * 300, y: -60 }); dead = null; deadText = null; return; }
      if (dead && deadText) { txt(deadText, text); dead.bump(0.3); return; }
      dead = slip({ paper: 'lilac', tilt: rand(-2, 2), cls: 'mo-dead', cut: 6 });
      deadText = h('span', null, null, text);
      dead.face.append(deadText);
      corner.append(dead.root);
      dead.slap(0, { from: 1.3 });
    },
    clearAll() {
      dropIntro();
      for (const s of [phase, deleted]) s?.flick();
      phase = deleted = null;
    },
  };
}

function slipFlick(el: HTMLElement) { slipOf(el)?.flick(); }

export type Moments = ReturnType<typeof createMoments>;
