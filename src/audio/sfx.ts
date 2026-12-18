/**
 * The sound of the game: a quiet funk groove behind a fight and soft effects on top. No files, everything is synthesised.
 * The effects are tuned to the chords of the groove, so together they sound like music and not like noise over it.
 * Levels and tempo are data in src/config/audio.ts; listen at /music-preview.html.
 */
import { AUDIO, savedVolume, volumeGain } from '../config/audio';
import { funk, penta } from './funk';
import { Synth, mtof, output } from './synth';

export type Sfx =
  | 'tele' | 'strike' | 'strikeBig' | 'hit' | 'shield' | 'death' | 'revive' | 'boost' | 'bump' | 'lap' | 'free' | 'wall' | 'drain' | 'phase' | 'bossIn' | 'bossOut'
  | 'ability' | 'hover' | 'press' | 'slap' | 'tear' | 'tier' | 'over';

const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } }; // private mode
const store = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* private mode */ } };

export class Audio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private band!: Synth;
  private fx!: Synth;
  private last = new Map<Sfx, number>();
  muted = stored('wakc-mute') === '1';
  /** The position of the volume slider, 0..1. */
  volume = savedVolume(stored('wakc-volume'));
  /** 0 = silence, 1..3 = boss phase. */
  private level = 0;
  private step = 0;
  private nextStep = 0;
  private key = 0;
  private laps = 0;

  constructor() {
    // Browsers only allow sound after a user gesture.
    const wake = () => { this.init(); if (this.ctx?.state === 'suspended') void this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
  }
  private init() {
    if (this.ctx) return;
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor(), bus = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    comp.threshold.value = -12; comp.ratio.value = 4;
    this.out = output(c, this.gain);
    comp.connect(this.out);
    const music = bus(AUDIO.music, comp), effects = bus(AUDIO.fx, comp);
    this.band = new Synth(c, music, bus(1, music), music);
    this.fx = new Synth(c, effects, bus(1, effects), effects);
  }
  /** What the output is multiplied by right now. The intro has its own audio context and asks for it. */
  get gain() { return this.muted ? 0 : volumeGain(this.volume); }
  private apply() { if (this.ctx) this.out.gain.setTargetAtTime(this.gain, this.ctx.currentTime, 0.02); }
  setMuted(m: boolean) { this.muted = m; store('wakc-mute', m ? '1' : '0'); this.apply(); }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); store('wakc-volume', String(this.volume)); this.apply(); }

  play(s: Sfx, k = 1) {
    const c = this.ctx;
    if (!c || !this.gain || c.state !== 'running') return;
    const now = c.currentTime + 0.005;
    // The same sound never stacks on itself.
    if (now - (this.last.get(s) ?? -1) < (s === 'drain' ? 0.12 : 0.05)) return;
    this.last.set(s, now);
    const f = this.fx, key = this.key, len = 60 / AUDIO.bpm / 4, n = (i: number) => penta(i) + key;
    // Sounds that do not answer the player's own hands wait for the next sixteenth note of the groove: at most 0.13 s.
    const grid = this.level && this.nextStep > now ? this.nextStep - Math.floor((this.nextStep - now) / len) * len : now;
    switch (s) {
      // ---- attacks: heard all the time, so short and soft
      case 'tele': for (const i of [0, 1]) f.pluck(grid + i * len, 79 + key, 0.22, 0.09, 0.15); break;
      case 'strike': f.tone(now, 150, 0.13, 0.24, { to: 60 }); f.hiss(now, 0.13, 0.18, 1500, { to: 420 }); break;
      case 'strikeBig': f.tone(now, 120, 0.28, 0.5, { to: 40, sweep: 0.14, wet: 0.15 }); f.hiss(now, 0.26, 0.32, 1300, { to: 220, wet: 0.15 }); break;
      case 'drain': f.tone(now, 165, 0.06, 0.1, { type: 'triangle', to: 140 }); break;
      // ---- the car
      case 'boost': f.hiss(now, 0.3, 0.06 + 0.14 * k, 500, { to: 1400 + 2000 * k, attack: 0.08, wet: 0.1 }); f.tone(now, mtof(48 + key), 0.26, 0.05 + 0.09 * k, { type: 'triangle', to: mtof(48 + key + 12 * k) }); break;
      case 'bump': f.tone(now, 170, 0.09, 0.4 * k, { to: 80 }); f.hiss(now, 0.05, 0.12 * k, 900); break;
      case 'wall': f.tone(now, 130, 0.09, 0.3, { to: 65 }); f.hiss(now, 0.04, 0.06, 500); break;
      // every lap is the next note of the scale: a good run plays a rising line
      case 'lap': { const m = n(this.laps++ % 10) + 12; f.pluck(grid, m, 0.3, 0.5, 0.4); f.pluck(grid + 0.07, m + 7, 0.16, 0.5, 0.4); break; }
      case 'ability': f.tone(now, 500, 0.15, 0.2, { type: 'triangle', to: 1500 }); f.hiss(now, 0.15, 0.1, 1200, { to: 4000 }); f.pluck(now + 0.02, 72 + key, 0.15, 0.25); break;
      // ---- what happens to a player: rare, so it may be bright
      case 'hit': f.tone(now, 140, 0.24, 0.7, { to: 45, sweep: 0.12 }); f.hiss(now, 0.2, 0.35, 2600, { to: 500, wet: 0.15 }); break;
      case 'shield': f.pluck(now, 88 + key, 0.24, 0.28, 0.4); f.pluck(now + 0.045, 93 + key, 0.18, 0.34, 0.4); f.hiss(now, 0.05, 0.1, 5000, { type: 'highpass' }); break;
      case 'death': [7, 5, 4, 2, 0].forEach((i, j) => f.pluck(now + j * 0.075, n(i), 0.22, 0.3, 0.4)); f.tone(now + 0.1, 110, 0.6, 0.45, { to: 38, wet: 0.3 }); f.hiss(now, 0.6, 0.3, 2400, { to: 200, wet: 0.3 }); break;
      case 'revive': [0, 2, 3, 5, 7].forEach((i, j) => f.pluck(now + j * 0.065, n(i), 0.2, 0.35, 0.4)); break;
      case 'free': f.pluck(now, 79 + key, 0.22, 0.2); f.pluck(now + 0.08, 84 + key, 0.22, 0.3); break;
      // ---- the boss
      case 'phase':
        f.hiss(now, 0.62, 0.2, 300, { type: 'highpass', to: 6000, attack: 0.55, wet: 0.2 });
        f.tone(now + 0.6, 90, 0.9, 0.8, { to: 35, sweep: 0.3, wet: 0.2 });
        for (const m of [0, 7, 12]) f.pluck(now + 0.6, 60 + key + m, 0.22, 0.9, 0.5);
        break;
      case 'bossIn':
        f.hiss(now, 0.9, 0.2, 90, { to: 900, attack: 0.5, wet: 0.3 }); f.tone(now + 0.3, 70, 0.8, 0.5, { to: 36, sweep: 0.4, wet: 0.2 });
        [0, 7, 12, 16].forEach((m, j) => f.pluck(now + 0.3 + j * 0.1, 48 + key + m, 0.2, 0.5, 0.5));
        break;
      case 'tier': [3, 5, 7, 8].forEach((i, j) => f.pluck(now + j * 0.075, n(i), 0.2, 0.35, 0.4)); break;
      case 'bossOut':
        [0, 2, 3, 5, 7, 8, 10].forEach((i, j) => f.pluck(now + j * 0.08, n(i), 0.2, 0.4, 0.45));
        f.chord(now + 0.6, [60, 64, 67, 72].map((m) => m + key), 1.4, 0.13, 0.5);
        f.hiss(now, 1, 0.28, 4000, { to: 200, wet: 0.3 }); f.tone(now, 100, 0.7, 0.5, { to: 38, sweep: 0.3 });
        break;
      case 'over': [7, 5, 3, 0].forEach((i, j) => f.pluck(now + j * 0.22, n(i), 0.2, 0.7, 0.5)); f.tone(now + 0.66, 80, 1, 0.35, { to: 40, wet: 0.3 }); break;
      // ---- the interface: paper
      case 'hover': f.hiss(now, 0.045, 0.05, 2600, { to: 1800 }); break;
      case 'press': f.tone(now, 380, 0.05, 0.12, { type: 'triangle', to: 240 }); f.hiss(now, 0.035, 0.1, 1500, { to: 700 }); break;
      case 'slap': f.hiss(now, 0.1, 0.22, 1100, { to: 260 }); f.tone(now, 150, 0.09, 0.2, { to: 65 }); break;
      case 'tear': f.hiss(now, 0.2, 0.2, 1800, { type: 'highpass', to: 5200 }); f.hiss(now, 0.16, 0.1, 900, { to: 2400, q: 2 }); break;
    }
  }

  /** Background groove. `level` 0 stops it, 1..3 adds layers; `seed` (the tier) chooses the key. */
  music(level: number, seed = 0) {
    if (level && !this.level) { this.step = 0; this.nextStep = 0; this.laps = 0; }
    this.level = level;
    if (level) this.key = AUDIO.keys[Math.max(0, seed - 1) % AUDIO.keys.length]; // tiers are counted from 1
  }

  /** Schedules notes slightly ahead; call it often. */
  update() {
    const c = this.ctx;
    if (!c || !this.level || c.state !== 'running') return;
    if (this.nextStep < c.currentTime) this.nextStep = c.currentTime + 0.03;
    const len = 60 / AUDIO.bpm / 4;
    while (this.nextStep < c.currentTime + 0.12) {
      const s = this.step % 16;
      funk(this.band, this.nextStep + (s % 2 ? (AUDIO.swing - 0.5) * 2 * len : 0), s, Math.floor(this.step / 16), this.level, len, this.key);
      this.step++;
      this.nextStep += len;
    }
  }
}
