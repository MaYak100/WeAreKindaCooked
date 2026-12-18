import { INTRO } from '../config/intro';
import type { SkinId } from '../config/skins';
import { Film } from './film';
import { IntroSound, prepareSound } from './sound';

export interface IntroHooks {
  /** How the player's virus looks. */
  color: number;
  skin: SkinId;
  /** The volume of the game, 0 when muted: Audio.gain. */
  gain: number;
  onStart(): void;
  /** Time for the logo: the menu slaps it on top of the scene. */
  onLogo(): void;
  /** Finished or skipped. The last frame is what the menu's backdrop shows, so nothing jumps. */
  onDone(): void;
}

/** Plays the intro on a canvas between the game and the UI. The dark room stands still until `start()`. */
export class Intro {
  private cv = document.createElement('canvas');
  private film = new Film(this.cv);
  private sound: IntroSound | null = null;
  private t0 = 0;
  private state: 'wait' | 'play' | 'logo' | 'done' = 'wait';
  private raf = 0;
  private size = () => { this.film.resize(innerWidth, innerHeight, devicePixelRatio || 1); this.film.draw(this.time()); };

  constructor(private o: IntroHooks) {
    Object.assign(this.cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '5' });
    this.film.setLook(o.color, o.skin);
    document.body.append(this.cv);
    addEventListener('resize', this.size);
    this.size();
    // Labels are painted with the display font; everything slow is painted once in advance.
    void document.fonts.load('900 italic 20px Rubik').catch(() => {}).then(() => setTimeout(() => { if (this.state === 'wait') { this.film.warm(); if (o.gain) prepareSound(); } }, 60));
  }
  private time() { return this.state === 'wait' ? 0 : Math.min(INTRO.end, (performance.now() - this.t0) / 1000); }

  /** Call it from a click or a key press. */
  start() {
    if (this.state !== 'wait') return;
    this.state = 'play';
    this.o.onStart();
    if (this.o.gain) { try { this.sound = IntroSound.play(this.o.gain); } catch { /* no sound then */ } }
    this.t0 = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }
  private loop = () => {
    const t = this.time();
    this.film.draw(t);
    if (t >= INTRO.logo && this.state === 'play') { this.state = 'logo'; this.o.onLogo(); }
    if (t >= INTRO.end) { this.close(true); return; }
    this.raf = requestAnimationFrame(this.loop);
  };
  skip() { if (this.state === 'wait' || this.state === 'play') { this.sound?.stop(); this.close(false); } }

  private close(finished: boolean) {
    if (this.state === 'done') return;
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.size);
    const gone = () => this.cv.remove();
    if (finished) gone();
    else this.cv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).finished.then(gone, gone);
    this.o.onDone();
  }
}
