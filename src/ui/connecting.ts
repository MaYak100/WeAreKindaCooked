import type { UiCallbacks } from './api';
import { T } from '../text';
import { h, txt } from './dom';
import type { Screen } from './screen';
import { slip, slipButton } from './slip';

/** Three little paper chips taking turns to hop. */
export function loader(): HTMLElement {
  return h('span', 'loader', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
}

export function createConnecting(cb: UiCallbacks): Screen<string> {
  const el = h('div', 'screen screen-connecting');
  const card = slip({ paper: 'white', tilt: -1.5, cls: 'connect-card', cut: 9 });
  const text = h('span', 'connect-text', { role: 'status' });
  card.face.append(loader(), text);
  const cancel = slipButton(T().cancel, { paper: 'white', size: 'small', tilt: 2.5 });
  cancel.root.addEventListener('click', () => cb.onLeave());
  el.append(card.root, cancel.root);
  return {
    kind: 'connecting',
    el,
    update(s) { txt(text, s); },
    enter() { card.slap(0); cancel.slap(200, { sound: false, from: 1.3 }); },
  };
}
