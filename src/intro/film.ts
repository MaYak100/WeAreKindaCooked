import { INTRO } from '../config/intro';
import type { SkinId } from '../config/skins';
import { chase, chaseTime } from './chase';
import { crewOf } from './crew';
import { Den } from './den';
import { Room } from './room';
import { canvas, fitScreen, onScreen, seg, type Ctx } from './util';

/** The whole intro as a function of time: `draw(t)` paints any moment, in any order. */
export class Film {
  private c: Ctx;
  private room = new Room();
  private den = new Den();
  private half = canvas(2, 2);
  constructor(readonly cv: HTMLCanvasElement) { this.c = cv.getContext('2d', { alpha: false })!; }

  private look: [number, SkinId?] = [0];
  setLook(color: number, skin?: SkinId) { this.look = [color, skin]; this.den.setLook(color, skin); }
  resize(w: number, h: number, dpr: number) {
    fitScreen(this.cv, w, h, dpr);
    this.half = canvas(this.cv.width / 2, this.cv.height / 2);
  }

  private scene(c: Ctx, w: number, h: number, t: number) {
    onScreen(c, w, h, () => {
      if (t < (INTRO.dive[0] + INTRO.dive[1]) / 2) this.room.draw(c, t);
      else if (t < INTRO.chase) this.den.draw(c, t);
      else chase().draw(c, crewOf(...this.look), chaseTime(t - INTRO.chase));
    });
  }

  /** Draws one frame of everything off screen, so nothing is built in the middle of the show. */
  warm() { const [cv, c] = this.half; for (const t of [0.6, 3.9, 6, 7.8, 8.8, 10, 13, 15, 20.5, 22, 23.8]) this.scene(c, cv.width, cv.height, t); }

  /** How strongly the camera rushes forward at `t`, 0..1. */
  private rush(t: number) {
    const { zoom, dive, chase: cut } = INTRO, bell = (a: number, b: number) => Math.sin(Math.PI * seg(t, a, b));
    return Math.max(bell(zoom[0] + 0.05, zoom[1] - 0.02) * 0.6, bell(dive[0] + 0.06, dive[1] + 0.12), bell(cut - 0.12, cut + 0.16) * 0.8);
  }

  draw(t: number) {
    const { cv, c } = this, W = cv.width, H = cv.height, blur = this.rush(t);
    c.imageSmoothingQuality = 'medium';
    if (blur < 0.02) { this.scene(c, W, H, t); return; }
    // motion blur of a flight forward: the picture averaged over several sizes
    const [hv, hc] = this.half, n = 20;
    this.scene(hc, hv.width, hv.height, t);
    for (let i = 0; i < n; i++) {
      const s = 1 + (blur * 0.42 * i) / n;
      c.globalAlpha = 1 / (i + 1);
      c.drawImage(hv, (W - W * s) / 2, (H - H * s) / 2, W * s, H * s);
    }
    c.globalAlpha = 1;
  }
}
