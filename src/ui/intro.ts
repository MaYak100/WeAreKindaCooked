import type { UiCallbacks } from './api';
import { T } from '../text';
import { h } from './dom';
import type { Screen } from './screen';
import { slipButton } from './slip';

export interface IntroOpts { gate: boolean }

/** Buttons over the intro: "Power on" while it waits, and a way to skip it at any moment. */
export function createIntro(cb: UiCallbacks): Screen<IntroOpts> {
  const el = h('div', 'screen screen-intro');
  const power = slipButton(T().powerOn, { paper: 'yellow', size: 'big', tilt: -2 });
  const skip = slipButton(T().skip, { paper: 'white', size: 'small', tilt: 1.5, cls: 'intro-skip' });
  skip.face.querySelector('.btn-label')!.append(h('kbd', 'key', null, 'Esc'));
  el.append(power.root, skip.root);
  let gate = false;
  const start = () => { if (gate) { gate = false; void power.flick({ x: 120, y: innerHeight * 0.4 }); cb.onIntroStart(); } };
  power.root.addEventListener('click', start);
  skip.root.addEventListener('click', () => cb.onIntroSkip());
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (e.key === 'Escape') cb.onIntroSkip();
    else if ((e.key === 'Enter' || e.key === ' ') && gate && document.activeElement !== skip.root) { e.preventDefault(); start(); }
  };
  addEventListener('keydown', onKey);
  return {
    kind: 'intro',
    el,
    update(o) { gate = o.gate; power.root.hidden = power.alive && !o.gate; },
    enter() { if (gate) power.slap(350, { sound: false }); skip.slap(gate ? 700 : 400, { sound: false, from: 1.3 }); },
    destroy() { removeEventListener('keydown', onKey); },
  };
}
