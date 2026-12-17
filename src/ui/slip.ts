/**
 * Paper slips: flat colour, straight scissor cuts (4-7 vertices), a hard offset shadow that follows the cut.
 * Every slip in the UI (buttons, cards, notes, toasts) is built through `slip()`.
 * Stickers and buttons get a white border (the face is white, its ::before is the coloured paper inset by --bw).
 *
 * DOM:  root(.slip) > body(.slip-body) > [ring(.slip-ring), shadow(.slip-shadow), face(.slip-face)]
 * The root carries the resting tilt + hover state through CSS vars; entrance/exit animations are
 * added on top with WAAPI `composite: 'add'`, so they never fight the hover transform.
 */
import { h } from './dom';
import {
  EASE_IN, SPRING_WOBBLY, animAdd, newAngle, rand, randInt, reduced, sign,
} from './motion';

/** The small set of UI papers. Red is not here on purpose: it means danger and lives only in the HP/deleting bits. */
export type Paper = 'white' | 'ink' | 'yellow' | 'mint' | 'sky' | 'lilac';
export type Sound = 'hover' | 'press' | 'slap' | 'tear';

let sfx: (s: Sound) => void = () => {};
let lastHover = 0;
export function setSoundHook(fn: (s: Sound) => void) { sfx = fn; }
export function playSound(s: Sound) {
  if (s === 'hover') {
    const now = performance.now();
    if (now - lastHover < 60) return;
    lastHover = now;
  }
  try { sfx(s); } catch { /* the game's problem, not ours */ }
}

export interface SlipOpts {
  tag?: 'div' | 'button';
  paper?: Paper;
  cls?: string;
  /** Resting tilt in degrees; random in [-maxTilt, maxTilt] if omitted. */
  tilt?: number;
  maxTilt?: number;
  /** White sticker border. Defaults to true for buttons. */
  sticker?: boolean;
  /** Hover/press reactions. Defaults to true for buttons. */
  interactive?: boolean;
  /** Max corner cut in px (keep it below the face padding so text is never clipped). */
  cut?: number;
  attrs?: Record<string, string>;
  onClick?: (e: MouseEvent) => void;
}

/** Random hand-cut polygon, 4..7 vertices, expressed relative to the box so it survives resizes. */
export function cutShape(cut = 10): string {
  const j = () => rand(0, 2).toFixed(1);
  const c = () => rand(Math.min(4, cut), cut).toFixed(1);
  const R = (n: string) => `calc(100% - ${n}px)`;
  const P = (n: string) => `${n}px`;
  const chopCount = randInt(0, 2);
  const corners = [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, chopCount);
  const mid = Math.random() < 0.55 ? randInt(0, 3) : -1;
  const pts: string[] = [];
  const corner = (i: number, x: (n: string) => string, y: (n: string) => string, along: 'h' | 'v') => {
    if (corners.includes(i)) {
      // two points: one on each adjoining edge
      const a = c(), b = c();
      if (along === 'h') { pts.push(`${x(a)} ${y(j())}`, `${x(j())} ${y(b)}`); }
      else { pts.push(`${x(j())} ${y(a)}`, `${x(b)} ${y(j())}`); }
    } else pts.push(`${x(j())} ${y(j())}`);
  };
  const midPt = (edge: number) => {
    if (edge !== mid) return;
    const t = rand(28, 72).toFixed(1) + '%';
    const d = rand(0.5, 3).toFixed(1);
    if (edge === 0) pts.push(`${t} ${P(d)}`);
    if (edge === 1) pts.push(`${R(d)} ${t}`);
    if (edge === 2) pts.push(`${t} ${R(d)}`);
    if (edge === 3) pts.push(`${P(d)} ${t}`);
  };
  // clockwise from top-left: TL, top edge, TR, right edge, BR, bottom edge, BL, left edge
  corner(0, P, P, 'v'); // from left edge going up then along top
  midPt(0);
  corner(1, R, P, 'h');
  midPt(1);
  corner(2, R, R, 'v');
  midPt(2);
  corner(3, P, R, 'h');
  midPt(3);
  return `polygon(${pts.join(', ')})`;
}

export class Slip {
  readonly root: HTMLElement;
  readonly body: HTMLElement;
  readonly face: HTMLElement;
  readonly shadow: HTMLElement;
  rest: number;
  private rot: number;
  private hovered = false;
  private gone = false;

  constructor(o: SlipOpts = {}) {
    const tag = o.tag ?? 'div';
    this.root = document.createElement(tag);
    if (tag === 'button') (this.root as HTMLButtonElement).type = 'button';
    this.root.className = 'slip' + (o.cls ? ' ' + o.cls : '');
    this.root.dataset.paper = o.paper ?? 'white';
    if (o.sticker ?? tag === 'button') this.root.classList.add('slip--sticker');
    if (o.attrs) for (const [k, v] of Object.entries(o.attrs)) this.root.setAttribute(k, v);
    this.shadow = h('span', 'slip-shadow', { 'aria-hidden': 'true' });
    this.face = h('span', 'slip-face');
    this.body = h('span', 'slip-body', null, h('span', 'slip-ring', { 'aria-hidden': 'true' }), this.shadow, this.face);
    this.root.append(this.body);
    this.reshape(o.cut ?? 8);
    const max = o.maxTilt ?? 3;
    this.rest = o.tilt ?? rand(-max, max);
    this.rot = this.rest;
    this.root.style.setProperty('--rot', this.rest.toFixed(2) + 'deg');
    if (o.onClick) this.root.addEventListener('click', o.onClick);
    if (o.interactive ?? tag === 'button') this.wire();
    slips.set(this.root, this);
  }

  reshape(cut = 8) {
    this.body.style.setProperty('--shape', cutShape(cut));
  }

  setPaper(p: Paper) { this.root.dataset.paper = p; }

  private wire() {
    const r = this.root;
    r.classList.add('slip--live');
    const on = () => {
      if (this.hovered || this.gone || (r as HTMLButtonElement).disabled) return;
      this.hovered = true;
      this.rot = newAngle(this.rot, 4.5, 2);
      r.style.setProperty('--rot', this.rot.toFixed(2) + 'deg');
      r.classList.add('is-hot');
      playSound('hover');
    };
    const off = () => {
      if (!this.hovered) return;
      if (r.matches(':focus-visible') || r.matches(':hover')) return;
      this.hovered = false;
      this.rot = this.rest;
      r.style.setProperty('--rot', this.rest.toFixed(2) + 'deg');
      r.classList.remove('is-hot', 'is-down');
    };
    const down = () => { if (!(r as HTMLButtonElement).disabled) r.classList.add('is-down'); };
    const up = () => r.classList.remove('is-down');
    r.addEventListener('pointerenter', on);
    r.addEventListener('pointerleave', () => { up(); requestAnimationFrame(off); });
    r.addEventListener('focus', () => { if (r.matches(':focus-visible')) on(); });
    r.addEventListener('blur', () => requestAnimationFrame(off));
    r.addEventListener('pointerdown', down);
    r.addEventListener('pointerup', up);
    r.addEventListener('pointercancel', up);
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') down(); });
    r.addEventListener('keyup', up);
    r.addEventListener('click', () => { if (!this.gone) playSound('press'); });
  }

  /** Programmatic hover (keyboard/gamepad selection). */
  setHot(on: boolean) {
    if (on === this.hovered) return;
    this.hovered = on;
    this.rot = on ? newAngle(this.rot, 4.5, 2) : this.rest;
    this.root.style.setProperty('--rot', this.rot.toFixed(2) + 'deg');
    this.root.classList.toggle('is-hot', on);
    if (on) playSound('hover');
  }

  /** Re-tilt at rest (used when content changes in place). */
  retilt(max = 3) {
    this.rest = newAngle(this.rest, max, 1);
    if (!this.hovered) { this.rot = this.rest; this.root.style.setProperty('--rot', this.rest.toFixed(2) + 'deg'); }
  }

  /** Dropped onto the screen from above: big, rotated, then a wobbly settle. */
  slap(delay = 0, opts: { sound?: boolean; from?: number } = {}): Promise<void> {
    const r = this.root;
    if (reduced()) {
      const a = r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay, fill: 'backwards' });
      return a.finished.then(() => {}, () => {});
    }
    const from = opts.from ?? 1.6;
    const spin = sign() * rand(7, 16);
    const dx = rand(-30, 30);
    const a = animAdd(r, [
      { transform: `translate(${dx}px, -28px) rotate(${spin}deg) scale(${from})` },
      { transform: 'translate(0px, 0px) rotate(0deg) scale(1)' },
    ], { duration: SPRING_WOBBLY.ms, easing: SPRING_WOBBLY.easing, delay, fill: 'backwards' });
    r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 70, delay, fill: 'backwards' });
    animAdd(this.shadow, [
      { transform: 'translate(14px, 20px)' },
      { transform: 'translate(0px, 0px)' },
    ], { duration: 180, delay, easing: 'cubic-bezier(.6,0,.9,.6)', fill: 'backwards' });
    if (opts.sound !== false) setTimeout(() => playSound('slap'), delay + 150);
    return a.finished.then(() => {}, () => {});
  }

  /** Small hop (tier up, value changed). */
  bump(strength = 1) {
    if (reduced()) return;
    animAdd(this.root, [
      { transform: `translateY(${-8 * strength}px) scale(${1 + 0.25 * strength}) rotate(${sign() * 6 * strength}deg)` },
      { transform: 'translateY(0) scale(1) rotate(0deg)' },
    ], { duration: SPRING_WOBBLY.ms, easing: SPRING_WOBBLY.easing });
  }

  /** Shake in place ("no"). */
  shake() {
    if (reduced()) return;
    animAdd(this.root, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-7px) rotate(-2deg)' }, { transform: 'translateX(6px) rotate(2deg)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' },
    ], { duration: 320, easing: 'linear' });
  }

  private kill() {
    this.gone = true;
    this.root.style.pointerEvents = 'none';
    this.root.setAttribute('aria-hidden', 'true');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  /** Flicked away with a finger: spins out and fades. */
  flick(dir?: { x: number; y: number }, delay = 0, remove = true): Promise<void> {
    if (this.gone) return Promise.resolve();
    this.kill();
    const r = this.root;
    const done = () => { if (remove) r.remove(); };
    if (!r.isConnected) { done(); return Promise.resolve(); }
    if (reduced()) {
      return r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, delay, fill: 'forwards' })
        .finished.then(done, done);
    }
    const d = dir ?? { x: sign() * rand(260, 520), y: rand(-60, 240) };
    const a = animAdd(r, [
      { transform: 'translate(0px, 0px) rotate(0deg) scale(1)' },
      { transform: `translate(${-d.x * 0.04}px, ${-6}px) rotate(${-Math.sign(d.x) * 3}deg) scale(1.04)`, offset: 0.18 },
      { transform: `translate(${d.x}px, ${d.y}px) rotate(${Math.sign(d.x || 1) * rand(25, 55)}deg) scale(0.9)` },
    ], { duration: 420, delay, easing: EASE_IN, fill: 'forwards' });
    r.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 420, delay, fill: 'forwards' });
    return a.finished.then(done, done);
  }

  /** Torn in two halves that fall apart. */
  tear(delay = 0, remove = true): Promise<void> {
    if (this.gone) return Promise.resolve();
    this.kill();
    const r = this.root;
    const done = () => { if (remove) r.remove(); else r.style.visibility = 'hidden'; };
    if (!r.isConnected) { done(); return Promise.resolve(); }
    if (reduced()) {
      return r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay, fill: 'forwards' })
        .finished.then(done, done);
    }
    // jagged tear line, top to bottom
    const steps = 7;
    const line: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = 50 + rand(-7, 7) + (i % 2 ? 3 : -3);
      line.push(`${x.toFixed(1)}% ${((i / steps) * 100).toFixed(1)}%`);
    }
    const left = `polygon(-20% -20%, ${line[0].split(' ')[0]} -20%, ${line.join(', ')}, ${line[steps].split(' ')[0]} 120%, -20% 120%)`;
    const right = `polygon(120% -20%, ${line[0].split(' ')[0]} -20%, ${line.join(', ')}, ${line[steps].split(' ')[0]} 120%, 120% 120%)`;
    const mk = (clip: string) => {
      const c = this.body.cloneNode(true) as HTMLElement;
      c.classList.add('slip-half');
      c.style.clipPath = clip;
      c.inert = true;
      r.append(c);
      return c;
    };
    const L = mk(left), Rh = mk(right);
    const go = () => {
      this.body.style.visibility = 'hidden';
      playSound('tear');
    };
    if (delay) setTimeout(go, delay); else go();
    const dur = 620;
    const opts: KeyframeAnimationOptions = { duration: dur, delay, easing: 'cubic-bezier(.4,0,.8,.5)', fill: 'both' };
    const fall = rand(160, 260);
    L.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: 'translate(-6px, -2px) rotate(-4deg)', opacity: 1, offset: 0.15 },
      { transform: `translate(-70px, ${fall}px) rotate(-28deg)`, opacity: 0 },
    ], opts);
    const a = Rh.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: 'translate(6px, 2px) rotate(5deg)', opacity: 1, offset: 0.15 },
      { transform: `translate(80px, ${fall + 40}px) rotate(34deg)`, opacity: 0 },
    ], opts);
    return a.finished.then(done, done);
  }

  /** Flies off upward (picked card). */
  flyOff(delay = 0): Promise<void> {
    return this.flick({ x: rand(-40, 40), y: -window.innerHeight * 0.8 }, delay);
  }

  get alive() { return !this.gone; }
}

const slips = new WeakMap<Element, Slip>();
export const slipOf = (el: Element) => slips.get(el);

export function slip(o: SlipOpts = {}) { return new Slip(o); }

/** All live slips inside a container (outermost first). */
export function slipsIn(el: Element): Slip[] {
  const out: Slip[] = [];
  el.querySelectorAll('.slip').forEach((n) => {
    const s = slips.get(n);
    if (s && s.alive && !n.parentElement?.closest('.slip')) out.push(s);
  });
  return out;
}

/** Flick away every slip in a container, then remove it. */
export function clearAway(el: HTMLElement, mode: 'flick' | 'tear' = 'flick'): Promise<void> {
  el.style.pointerEvents = 'none';
  el.querySelectorAll('*').forEach((n) => { (n as HTMLElement).style.pointerEvents = 'none'; });
  if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  const all = slipsIn(el);
  const ps = all.map((s, i) => (mode === 'tear' && i === 0 ? s.tear(i * 30, false) : s.flick(undefined, i * 35, false)));
  // non-slip content fades
  const rest = el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 300 + all.length * 35, fill: 'forwards' });
  return Promise.all([...ps, rest.finished.catch(() => {})]).then(() => el.remove(), () => el.remove());
}

/** A button slip with a label. */
export function slipButton(label: string, o: SlipOpts & { size?: 'big' | 'mid' | 'small' } = {}): Slip {
  const s = new Slip({ ...o, tag: 'button', cls: `btn btn--${o.size ?? 'mid'}` + (o.cls ? ' ' + o.cls : '') });
  s.face.append(h('span', 'btn-label', null, label));
  return s;
}

