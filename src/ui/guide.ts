/**
 * The guide: a dark sheet over the menu with five paper cards, each a small looped scene and one line of text,
 * plus the full controls. Scenes are DOM + WAAPI in a 240 x 140 px world (scaled by --gk), no Phaser.
 * Viruses follow CSS offset paths; the floor (ribbons, circles) is one SVG under them.
 */
import './guide.css';
import { SKINS, type SkinId } from '../config/skins';
import { bossAvatar, virusAvatar } from './avatar';
import { h, setPlayerVars } from './dom';
import { reduced } from './motion';
import { Slip, clearAway, slip, slipButton } from './slip';

export interface GuideOpts { color: number; skin: SkinId; onClose(): void }
export interface Guide {
  /** `fire` = false: just gone (the menu is leaving), without the onClose callback. */
  close(fire?: boolean): void;
}

const NS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

interface Scene { el: HTMLElement; play(): Animation[]; /** Loop length, ms. */ T: number; /** Still frame for reduced motion, 0..1. */ still: number }

const loop = (el: Element, frames: Keyframe[], T: number, o: KeyframeAnimationOptions = {}) =>
  el.animate(frames, { duration: T, iterations: Infinity, easing: 'linear', fill: 'both', ...o });

/** Distance keyframes along an offset path: [time 0..1, px]. Linear between them, so speed = slope. */
const along = (pts: [number, number][]): Keyframe[] => pts.map(([t, d]) => ({ offset: t, offsetDistance: `${d}px` }));

/** A virus that drives along `path`. The art faces up, the path's heading is +x: the inner part turns it by 90 degrees. */
function rider(color: number, skin: SkinId, path: string) {
  const av = virusAvatar(color, skin, 44, 'gd-av');
  const turn = h('span', 'gd-turn', null, av.el);
  const v = h('span', 'gd-v', null, turn);
  v.style.setProperty('offset-path', `path('${path}')`);
  return { v, turn };
}

function world() {
  const floor = svg('svg', { class: 'gd-floor', viewBox: '0 0 240 140', width: 240, height: 140 });
  const actors = h('div', 'gd-actors');
  const w = h('div', 'gd-world', null, floor, actors);
  return { w, floor, actors };
}

/** A strip of boss HP, the same paper as the HUD bar. */
function hpBar(id: 'defender' | 'claude') {
  const fill = h('i', 'gd-hp-fill');
  const el = h('div', 'gd-hp', null, bossAvatar(id, 24, 'gd-hp-boss'), h('span', 'gd-hp-bar', null, fill));
  return { el, fill };
}

// Two tracks used by several scenes, in world px.
const EIGHT = 'M120 70 C150 22 214 26 214 70 C214 114 150 118 120 70 C90 22 26 26 26 70 C26 114 90 118 120 70';
const STADIUM = 'M70 105 L170 105 A35 35 0 0 0 170 35 L70 35 A35 35 0 0 0 70 105'; // 100 + 110 + 100 + 110 = 420 px

// --------------------------------------------------------------------------- 1. steer
function steerScene(color: number, skin: SkinId, keys: { a: HTMLElement; d: HTMLElement }): Scene {
  const T = 4400;
  const { w, actors } = world();
  const hp = hpBar('defender');
  const car = rider(color, skin, EIGHT);
  actors.append(hp.el, car.v);
  return {
    el: w, T, still: 0.16,
    play: () => {
      // the right lobe is a right turn (D), the left lobe a left turn (A)
      const on = 'var(--c-yellow)', off = 'var(--c-white)';
      return [
        loop(car.v, [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], T),
        loop(hp.fill, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0.3)' }], T, { easing: 'steps(12, end)' }),
        loop(keys.d, [{ offset: 0, background: on }, { offset: 0.5, background: on }, { offset: 0.5, background: off }, { offset: 1, background: off }], T),
        loop(keys.a, [{ offset: 0, background: off }, { offset: 0.5, background: off }, { offset: 0.5, background: on }, { offset: 1, background: on }], T),
      ];
    },
  };
}

// --------------------------------------------------------------------------- 2. drift
function driftScene(color: number, skin: SkinId, space: HTMLElement): Scene {
  const T = 4500;
  const { w, floor, actors } = world();
  // Times on the stadium: straight at speed v, the drift turn at 0.75 v, the boosted straight at 1.8 v, the last turn at v.
  const t1 = 0.2425, t2 = 0.5983, t3 = 0.7331;
  const ribbon = svg('path', { class: 'gd-ribbon', d: 'M170 105 A35 35 0 0 0 170 35 L70 35' });
  floor.append(ribbon);
  const car = rider(color, skin, STADIUM);
  actors.append(car.v);
  return {
    el: w, T, still: 0.45,
    play: () => {
      const L = 36; // ribbon length behind the virus, px
      return [
        loop(car.v, along([[0, 0], [t1, 100], [t2, 210], [t3, 310], [1, 420]]), T),
        // the nose turns into the curve while drifting, and straightens on release
        loop(car.turn, [{ offset: 0, rotate: '90deg' }, { offset: t1, rotate: '90deg' }, { offset: t1 + 0.04, rotate: '52deg' },
          { offset: t2, rotate: '52deg' }, { offset: t2 + 0.03, rotate: '90deg' }, { offset: 1, rotate: '90deg' }], T),
        // the flat ribbon: a dash that trails the virus, wider while boosting
        loop(ribbon, [
          { offset: 0, strokeDashoffset: L, opacity: 0, strokeWidth: 6 },
          { offset: t1, strokeDashoffset: L, opacity: 1, strokeWidth: 6 },
          { offset: t2, strokeDashoffset: L - 110, opacity: 1, strokeWidth: 6 },
          { offset: t2 + 0.01, strokeDashoffset: L - 115, opacity: 1, strokeWidth: 10 },
          { offset: t3, strokeDashoffset: L - 210, opacity: 1, strokeWidth: 10 },
          { offset: t3 + 0.05, strokeDashoffset: L - 250, opacity: 0, strokeWidth: 4 },
          { offset: 1, strokeDashoffset: L - 250, opacity: 0, strokeWidth: 4 },
        ], T),
        loop(space, [{ offset: 0, background: 'var(--c-white)' }, { offset: t1, background: 'var(--c-white)' }, { offset: t1, background: 'var(--c-yellow)' },
          { offset: t2, background: 'var(--c-yellow)' }, { offset: t2, background: 'var(--c-white)' }, { offset: 1, background: 'var(--c-white)' }], T),
      ];
    },
  };
}

// --------------------------------------------------------------------------- 3. laps
function lapScene(color: number, skin: SkinId): Scene {
  const T = 3200;
  const { w, floor, actors } = world();
  const ring = svg('circle', { class: 'gd-lap', cx: 120, cy: 70, r: 30 });
  floor.append(ring);
  const boss = h('span', 'gd-boss', null, bossAvatar('defender', 70));
  const car = rider(color, skin, 'M120 16 A54 54 0 1 1 120 124 A54 54 0 1 1 120 16');
  actors.append(boss, car.v);
  return {
    el: w, T, still: 0.03,
    play: () => [
      loop(car.v, [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], T),
      // the lap closes at the top: one small ring of the player's colour, once (as drawLaps in the scene: 0.32 s)
      loop(ring, [{ offset: 0, r: '30px', strokeWidth: 3.6, opacity: 1 }, { offset: 320 / T, r: '41px', strokeWidth: 0, opacity: 1 },
        { offset: 320 / T, opacity: 0 }, { offset: 1, opacity: 0 }], T),
      loop(boss, [{ rotate: '-3deg', translate: '0 1px' }, { rotate: '3deg', translate: '0 -1px' }, { rotate: '-3deg', translate: '0 1px' }], T, { easing: 'ease-in-out' }),
    ],
  };
}

// --------------------------------------------------------------------------- 4. revive
const SCRAPS: { x: number; y: number; a: number; clip: string }[] = [
  { x: -15, y: -10, a: -20, clip: 'polygon(0 10%, 100% 0, 80% 100%, 10% 80%)' },
  { x: 12, y: -13, a: 25, clip: 'polygon(10% 0, 100% 30%, 70% 100%, 0 70%)' },
  { x: 14, y: 11, a: 70, clip: 'polygon(0 0, 100% 15%, 50% 100%)' },
  { x: -11, y: 14, a: -50, clip: 'polygon(20% 0, 100% 40%, 60% 100%, 0 60%)' },
];
function reviveScene(color: number, skin: SkinId): Scene {
  const T = 5600;
  const friend = (color + 3) % 6; // three steps away: never the same colour, never too close
  const fSkin = SKINS[(SKINS.findIndex((k) => k.id === skin) + 2) % SKINS.length].id;
  const { w, floor, actors } = world();
  const circle = svg('g', { class: 'gd-rev' });
  circle.append(
    svg('circle', { class: 'gd-rev-dash', cx: 120, cy: 70, r: 36 }),
    svg('circle', { class: 'gd-rev-under', cx: 120, cy: 70, r: 36, pathLength: 100, transform: 'rotate(-90 120 70)' }),
    svg('circle', { class: 'gd-rev-prog', cx: 120, cy: 70, r: 36, pathLength: 100, transform: 'rotate(-90 120 70)' }),
  );
  floor.append(circle);
  setPlayerVars(circle as unknown as HTMLElement, friend);
  const pile = h('span', 'gd-pile');
  setPlayerVars(pile, friend);
  const bits = SCRAPS.map((s) => {
    const b = h('i', 'gd-scrap', null, h('i'));
    b.style.clipPath = s.clip;
    (b.firstChild as HTMLElement).style.clipPath = s.clip;
    pile.append(b);
    return { b, s };
  });
  const back = virusAvatar(friend, fSkin, 44, 'gd-back');
  const car = rider(color, skin, 'M120 16 A54 54 0 1 1 120 124 A54 54 0 1 1 120 16');
  actors.append(pile, back.el, car.v);
  const R = 0.5, BACK = 0.9; // the lap is done at R; at BACK the friend breaks again so the scene can loop
  return {
    el: w, T, still: 0.32,
    play: () => [
      loop(car.v, [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], T / 2),
      loop(circle.children[1], [{ offset: 0, strokeDashoffset: 100 }, { offset: R, strokeDashoffset: 0 }, { offset: 1, strokeDashoffset: 0 }], T),
      loop(circle.children[2], [{ offset: 0, strokeDashoffset: 100 }, { offset: R, strokeDashoffset: 0 }, { offset: 1, strokeDashoffset: 0 }], T),
      loop(circle, [{ offset: 0, opacity: 1 }, { offset: R, opacity: 1 }, { offset: R + 0.02, opacity: 0 }, { offset: BACK + 0.04, opacity: 0 }, { offset: BACK + 0.07, opacity: 1 }, { offset: 1, opacity: 1 }], T),
      ...bits.map(({ b, s }) => loop(b, [
        { offset: 0, transform: `translate(${s.x}px, ${s.y}px) rotate(${s.a}deg)`, opacity: 1 },
        { offset: R - 0.05, transform: `translate(${s.x * 0.9}px, ${s.y * 0.9}px) rotate(${s.a * 0.8}deg)`, opacity: 1 },
        { offset: R, transform: 'translate(0px, 0px) rotate(0deg) scale(0.6)', opacity: 1 },
        { offset: R + 0.005, transform: 'translate(0px, 0px) rotate(0deg) scale(0.6)', opacity: 0 },
        { offset: BACK, transform: `translate(${s.x * 1.3}px, ${s.y * 1.3}px) rotate(${s.a}deg)`, opacity: 0 },
        { offset: BACK + 0.04, transform: `translate(${s.x}px, ${s.y}px) rotate(${s.a}deg)`, opacity: 1 },
        { offset: 1, transform: `translate(${s.x}px, ${s.y}px) rotate(${s.a}deg)`, opacity: 1 },
      ], T)),
      loop(back.el, [
        { offset: 0, opacity: 0, scale: '0.3' }, { offset: R, opacity: 0, scale: '0.3' }, { offset: R + 0.005, opacity: 1, scale: '0.5' },
        { offset: R + 0.04, opacity: 1, scale: '1.15' }, { offset: R + 0.07, opacity: 1, scale: '1' },
        { offset: BACK, opacity: 1, scale: '1' }, { offset: BACK + 0.005, opacity: 0, scale: '1' }, { offset: 1, opacity: 0, scale: '0.3' },
      ], T),
    ],
  };
}

// --------------------------------------------------------------------------- 5. danger
function dangerScene(color: number, skin: SkinId): Scene {
  const T = 3600;
  const { w, actors } = world();
  const grow = h('i', 'gd-grow');
  const tele = h('span', 'gd-tele', null, grow);
  const strike = h('span', 'gd-strike');
  const area = h('span', 'gd-area', null, tele, strike);
  const car = rider(color, skin, STADIUM);
  w.insertBefore(area, actors); // on the floor: the telegraph casts no shadow
  actors.append(car.v);
  const A = 0.08, S = 0.5, E = S + 0.12; // telegraph from A, strike at S, the sheet holds until E and is gone 0.15 s later
  const gone = E + 150 / T;
  return {
    el: w, T, still: 0.36,
    play: () => [
      loop(car.v, [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], T),
      loop(tele, [{ offset: 0, opacity: 0 }, { offset: A, opacity: 0 }, { offset: A + 0.02, opacity: 1 }, { offset: S, opacity: 1 }, { offset: S, opacity: 0 }, { offset: 1, opacity: 0 }], T),
      loop(grow, [{ offset: 0, transform: 'scale(0)' }, { offset: A, transform: 'scale(0)' }, { offset: S, transform: 'scale(1)' }, { offset: 1, transform: 'scale(1)' }], T),
      loop(strike, [{ offset: 0, opacity: 0 }, { offset: S, opacity: 0 }, { offset: S, opacity: 1 }, { offset: E, opacity: 1 }, { offset: gone, opacity: 0 }, { offset: 1, opacity: 0 }], T),
    ],
  };
}

// --------------------------------------------------------------------------- the sheet
const key = (k: string) => h('kbd', 'key', null, k);

const CONTROLS: [string, string, string][] = [
  ['Steer', 'A D, arrows', 'stick, d-pad'],
  ['Drift', 'Space, Shift, S', 'A, RB, RT'],
  ['Ability', 'E, Enter, Q, W', 'X, B, LB, LT'],
  ['Upgrade', '1 2 3, mouse', 'stick + A'],
];

export function openGuide(root: HTMLElement, o: GuideOpts): Guide {
  const el = h('div', 'guide', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How to play' });
  setPlayerVars(el, o.color);
  const sheet = h('div', 'guide-sheet');

  const title = slip({ paper: 'yellow', tilt: -2, cls: 'guide-title', cut: 8 });
  title.face.textContent = 'How to play';
  const done = slipButton('Got it', { paper: 'white', size: 'mid', tilt: 2, cls: 'guide-close' });

  const cards: Slip[] = [];
  const scenes: Scene[] = [];
  const card = (head: (Node | string)[], scene: Scene | null, text: string | HTMLElement, cls = '') => {
    const c = slip({ paper: 'white', maxTilt: 1.4, cls: 'guide-card' + (cls ? ' ' + cls : ''), cut: 6 });
    c.face.append(h('div', 'gd-head', null, ...head));
    if (scene) c.face.append(h('div', 'gd-stage', null, scene.el));
    c.face.append(typeof text === 'string' ? h('p', 'gd-text', null, text) : text);
    cards.push(c);
    if (scene) scenes.push(scene);
    return c.root;
  };

  const kA = key('A'), kD = key('D'), kSpace = key('Space');
  const table = h('table', 'gd-keys', null,
    h('thead', null, null, h('tr', null, null, h('th'), h('th', null, null, 'Keyboard'), h('th', null, null, 'Gamepad'))),
    h('tbody', null, null, ...CONTROLS.map(([what, kb, pad]) => h('tr', null, null, h('th', null, null, what), h('td', null, null, kb), h('td', null, null, pad)))));

  const grid = h('div', 'guide-grid', null,
    card([kA, kD, h('b', null, null, 'Steer')], steerScene(o.color, o.skin, { a: kA, d: kD }), 'You never stop. The distance your team drives is the damage.'),
    card([kSpace, h('b', null, null, 'Drift')], driftScene(o.color, o.skin, kSpace), 'Hold to drift, let go to boost.'),
    card([h('b', null, null, 'Laps')], lapScene(o.color, o.skin), 'A full circle around the boss is bonus damage.'),
    card([h('b', null, null, 'Revive')], reviveScene(o.color, o.skin), 'A dead friend is a pile of scraps. Drive a full circle around it.'),
    card([h('b', null, null, 'Danger')], dangerScene(o.color, o.skin), 'Red paper hurts. Dashed outline first, solid sheet when it hits. Outside the window you lose HP.'),
    card([h('b', null, null, 'Controls')], null, table, 'guide-card--keys'),
  );
  const inner = h('div', 'guide-in', null, h('div', 'guide-top', null, title.root, done.root), grid);
  el.append(sheet, inner);
  root.append(el);

  const anims = scenes.flatMap((s) => {
    const list = s.play();
    // Reduced motion: one telling frame of every scene, standing still.
    if (reduced()) for (const a of list) { a.pause(); a.currentTime = s.still * s.T; }
    return list;
  });

  const back = document.activeElement as HTMLElement | null;
  sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced() ? 0 : 180, fill: 'backwards' });
  title.slap(60);
  cards.forEach((c, i) => c.slap(120 + i * 55, { sound: false }));
  done.slap(160 + cards.length * 55, { sound: false, from: 1.3 });
  done.root.focus({ preventScroll: true });

  let open = true;
  const close = (fire = true) => {
    if (!open) return;
    open = false;
    removeEventListener('keydown', onKey, true);
    void clearAway(el).then(() => anims.forEach((a) => a.cancel()));
    if (fire) o.onClose(); // first: it takes `inert` off the menu, so the focus can go back
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  addEventListener('keydown', onKey, true);
  done.root.addEventListener('click', () => close());
  // a click on the dark sheet (not on a card) closes it too
  el.addEventListener('click', (e) => { if (e.target === el || e.target === sheet || e.target === inner || e.target === grid) close(); });

  return { close };
}
