import type { BossId } from '../core/types';
import { bossAvatar } from './avatar';
import { fmtTime, h, txt } from './dom';
import { rand, reduced, sign } from './motion';
import { Slip, slip, slipOf, type Paper } from './slip';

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
  let phase: Slip | null = null;
  let phaseTimer = 0;
  let deleted: Slip | null = null;
  let deletedTimer = 0;
  let dead: Slip | null = null;
  let deadText: HTMLElement | null = null;
  let deadStr: string | null = null;

  const hold = (ms: number) => (reduced() ? ms * 0.8 : ms);

  return {
    bossIntro(o: { id: BossId; name: string; title: string; quip: string; tier: number }) {
      clearTimeout(introTimer);
      intro?.flick();
      const s = slip({ paper: 'white', tilt: rand(-2.5, -1), cls: 'mo-intro', cut: 9, sticker: true });
      s.face.append(
        bossAvatar(o.id, 90, 'mo-intro-icon'),
        h('span', 'mo-intro-text', null,
          h('span', 'mo-intro-name', null, o.name),
          h('span', 'mo-intro-quip', null, o.quip)),
        h('span', 'mo-intro-tier', null, h('span', null, null, 'tier'), h('b', null, null, String(o.tier))),
      );
      upper.append(s.root);
      intro = s;
      s.slap(0);
      introTimer = window.setTimeout(() => {
        s.flick({ x: sign() * rand(380, 600), y: -rand(60, 160) });
        if (intro === s) intro = null;
      }, hold(2200));
    },
    phaseCall(o: { attack: string; phase: number }) {
      clearTimeout(phaseTimer);
      phase?.flick({ x: sign() * 300, y: -80 });
      const s = slip({ paper: 'ink', tilt: rand(-2.5, 2.5), cls: 'mo-phase', cut: 6, sticker: true });
      s.face.append(h('span', 'mo-phase-k', null, `phase ${o.phase + 1}`), h('span', 'mo-phase-name', null, o.attack));
      top.append(s.root);
      phase = s;
      s.slap(0, { from: 1.35 });
      phaseTimer = window.setTimeout(() => {
        s.flick({ x: sign() * rand(200, 360), y: -rand(60, 140) });
        if (phase === s) phase = null;
      }, hold(1300));
    },
    bossDeleted(o: { name: string; time: number }) {
      clearTimeout(deletedTimer);
      deleted?.flick();
      intro?.flick(); intro = null;
      const s = slip({ paper: 'mint', tilt: rand(-2.5, 2.5), cls: 'mo-deleted', cut: 9, sticker: true });
      const name = h('span', 'mo-del-name', null, o.name);
      s.face.append(name, h('span', 'mo-del-time', null, `deleted in ${fmtTime(o.time)}`));
      upper.append(s.root);
      deleted = s;
      s.slap(0);
      setTimeout(() => name.classList.add('is-struck'), reduced() ? 0 : 320);
      deletedTimer = window.setTimeout(() => { s.tear(); if (deleted === s) deleted = null; }, hold(1900));
    },
    toast(text: string, kind: 'info' | 'bad' | 'good' = 'info') {
      const paper: Paper = kind === 'good' ? 'mint' : 'white';
      const s = slip({ paper, tilt: rand(-2.5, 2.5), cls: `toast toast--${kind}`, cut: 6 });
      if (kind === 'bad') s.face.append(h('span', 'toast-mark', { 'aria-hidden': 'true' }, '!'));
      s.face.append(h('span', 'toast-text', null, text));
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
      for (const s of [intro, phase, deleted]) s?.flick();
      intro = phase = deleted = null;
    },
  };
}

function slipFlick(el: HTMLElement) { slipOf(el)?.flick(); }

export type Moments = ReturnType<typeof createMoments>;
