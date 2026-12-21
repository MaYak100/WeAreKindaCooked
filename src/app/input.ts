import { PAD } from '../config/game';
import { hypot } from '../core/math';
import type { CarInput } from '../sim/car';

const LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'];
const DRIFT = ['Space', 'ShiftLeft', 'ShiftRight', 'ArrowDown', 'KeyS'], ABILITY = ['KeyE', 'Enter', 'KeyQ', 'ArrowUp', 'KeyW'];

/** Keyboard and gamepad. Also reports "menu" presses (left / right / confirm / digit) for the upgrade cards. */
export class Input {
  private down = new Set<string>();
  /** Presses since the last read: a tap shorter than one frame still counts. */
  private tapped = new Set<string>();
  private pad = { l: false, r: false, ok: false };
  onNav: (dir: -1 | 0 | 1) => void = () => {};
  /** The last device used, for key hints. */
  device: 'keys' | 'pad' = 'keys';

  constructor() {
    addEventListener('keydown', (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '')) return;
      this.device = 'keys';
      const c = e.code;
      if ([...LEFT, ...RIGHT, ...DRIFT, ...ABILITY].includes(c) && !(e.target as HTMLElement)?.closest?.('button')) e.preventDefault();
      if (!e.repeat) {
        if (LEFT.includes(c)) this.onNav(-1);
        else if (RIGHT.includes(c)) this.onNav(1);
        else if (c === 'Space' || c === 'Enter') this.onNav(0);
      }
      this.down.add(c);
      if (!e.repeat) this.tapped.add(c);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }

  read(): CarInput {
    const has = (k: string[]) => k.some((c) => this.down.has(c));
    let steer = (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0), drift = has(DRIFT), ability = has(ABILITY) || ABILITY.some((c) => this.tapped.has(c)), aim: number | undefined;
    this.tapped.clear();
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const b = (i: number) => !!p.buttons[i]?.pressed, ax = p.axes[0] ?? 0;
      const l = b(14) || ax < -0.5, r = b(15) || ax > 0.5, ok = b(0);
      if (l && !this.pad.l) this.onNav(-1);
      if (r && !this.pad.r) this.onNav(1);
      if (ok && !this.pad.ok) this.onNav(0);
      this.pad = { l, r, ok };
      // The d-pad turns left and right; the stick points where to go (PAD).
      const dp = b(14) ? -1 : b(15) ? 1 : 0, ay = p.axes[1] ?? 0, held = hypot(ax, ay) > PAD.dead;
      if (dp || held || b(0) || b(2)) this.device = 'pad';
      if (dp) steer = dp;
      else if (held) aim = Math.atan2(ay, ax);
      drift ||= b(0) || b(5) || b(7);
      ability ||= b(2) || b(1) || b(4) || b(6);
      break;
    }
    // Keys win over a stick that is held at the same time.
    return { steer, drift, ability, aim: steer ? undefined : aim };
  }
}
