import type { SkinId } from '../config/skins';
import { EASE_IN, reduced } from '../ui/motion';
import { CHASE_END, chase } from './chase';
import { crewOf } from './crew';
import { fitScreen, onScreen } from './util';

/** The background of the menu: the frame on which the intro has stopped, with the player's virus in front. It is drawn only when something in it changes. */
export class Backdrop {
  private cv = document.createElement('canvas');
  private c = this.cv.getContext('2d', { alpha: false })!;
  private on = false;
  private shut = false;
  private pop = 0;
  private timer = 0;
  private raf = 0;

  constructor(private color: number, private skin: SkinId) {
    Object.assign(this.cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '4', visibility: 'hidden' });
    document.body.append(this.cv);
    addEventListener('resize', () => { if (this.on) { this.size(); this.draw(); } });
  }
  private size() { fitScreen(this.cv, innerWidth, innerHeight, devicePixelRatio || 1); }
  private draw() { onScreen(this.c, this.cv.width, this.cv.height, () => chase().draw(this.c, crewOf(this.color, this.skin), CHASE_END, { shut: this.shut, pop: this.pop })); }

  show() {
    if (this.on) return;
    this.on = true;
    this.cv.getAnimations().forEach((a) => a.cancel());
    this.size(); this.draw();
    this.cv.style.visibility = 'visible';
    if (!reduced()) this.blink();
  }
  /** Pulled away like a sheet of paper. */
  hide() {
    if (!this.on) return;
    this.on = false;
    clearTimeout(this.timer); cancelAnimationFrame(this.raf);
    this.shut = false; this.pop = 0;
    const gone = () => { if (!this.on) this.cv.style.visibility = 'hidden'; };
    this.cv.animate(reduced() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateY(-118%) rotate(-5deg)' }], { duration: reduced() ? 160 : 420, easing: EASE_IN }).finished.then(gone, gone);
  }
  setLook(color: number, skin: SkinId) {
    if (color === this.color && skin === this.skin) return;
    this.color = color; this.skin = skin;
    if (!this.on) return;
    if (reduced()) { this.draw(); return; }
    const t0 = performance.now();
    cancelAnimationFrame(this.raf);
    const step = () => { this.pop = Math.max(0, 1 - (performance.now() - t0) / 380); this.draw(); if (this.pop > 0) this.raf = requestAnimationFrame(step); };
    step();
  }
  private blink() {
    this.timer = window.setTimeout(() => {
      this.shut = true; this.draw();
      this.timer = window.setTimeout(() => { this.shut = false; this.draw(); this.blink(); }, 120);
    }, 2400 + Math.random() * 3200);
  }
}
