/** Tiny chiptune synth: every sound is a few oscillators and noise bursts. No files. */
type Wave = OscillatorType;

export type Sfx =
  | 'tele' | 'strike' | 'strikeBig' | 'hit' | 'shield' | 'death' | 'revive' | 'boost' | 'bump' | 'lap' | 'free' | 'wall' | 'drain' | 'phase' | 'bossIn' | 'bossOut'
  | 'ability' | 'hover' | 'press' | 'slap' | 'tear' | 'tier' | 'over';

const SCALE = [0, 3, 5, 7, 10];
const hz = (n: number) => 55 * 2 ** (n / 12);

export class Audio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<Sfx, number>();
  muted = localStorage.getItem('wakc-mute') === '1';
  /** 0 = silence, 1..3 = boss phase. */
  private level = 0;
  private step = 0;
  private nextStep = 0;
  private root = 0;

  constructor() {
    // Browsers only allow sound after a user gesture.
    const wake = () => { this.init(); if (this.ctx?.state === 'suspended') void this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
  }
  private init() {
    if (this.ctx) return;
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.5;
    this.out.connect(comp).connect(c.destination);
    this.musicBus = c.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    // Held samples make the noise crunchy, like an old sound chip.
    for (let i = 0, v = 0; i < d.length; i++) { if (i % 5 === 0) v = Math.random() * 2 - 1; d[i] = v; }
  }
  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem('wakc-mute', m ? '1' : '0');
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private tone(w: Wave, f0: number, f1: number, dur: number, vol: number, at = 0, bus = this.out) {
    const c = this.ctx!, t = Math.max(c.currentTime, at || c.currentTime), o = c.createOscillator(), g = c.createGain();
    o.type = w;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss(f0: number, f1: number, dur: number, vol: number, at = 0, type: BiquadFilterType = 'bandpass', bus = this.out) {
    const c = this.ctx!, t = Math.max(c.currentTime, at || c.currentTime), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type; f.Q.value = 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  play(s: Sfx, k = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // The same sound never stacks on itself.
    if (now - (this.last.get(s) ?? -1) < (s === 'drain' ? 0.12 : 0.05)) return;
    this.last.set(s, now);
    switch (s) {
      case 'tele': this.tone('square', 520, 780, 0.07, 0.09); this.tone('square', 780, 1040, 0.07, 0.07, now + 0.07); break;
      case 'strike': this.hiss(1800, 300, 0.14, 0.28); this.tone('square', 220, 70, 0.12, 0.14); break;
      case 'strikeBig': this.hiss(1400, 120, 0.26, 0.42); this.tone('sawtooth', 170, 42, 0.24, 0.24); break;
      case 'hit': this.tone('square', 340, 60, 0.28, 0.34); this.hiss(3000, 200, 0.25, 0.4); break;
      case 'shield': this.tone('triangle', 880, 1760, 0.16, 0.3); this.tone('square', 1320, 660, 0.2, 0.1); break;
      case 'death': for (let i = 0; i < 6; i++) this.tone('square', 440 / (1 + i * 0.4), 60, 0.12, 0.24, now + i * 0.07); this.hiss(2500, 80, 0.7, 0.35); break;
      case 'revive': [0, 4, 7, 12, 16].forEach((n, i) => this.tone('square', hz(36 + n), hz(36 + n), 0.12, 0.16, now + i * 0.06)); break;
      case 'boost': this.tone('sawtooth', 110, 260 + k * 420, 0.22, 0.12 + k * 0.1); this.hiss(500, 3500, 0.25, 0.14 * k + 0.05); break;
      case 'bump': this.tone('square', 190, 90, 0.08, 0.2 * k); this.hiss(900, 300, 0.06, 0.2 * k); break;
      case 'free': this.tone('triangle', 1180, 1180, 0.05, 0.3); this.tone('triangle', 1570, 1570, 0.09, 0.3, now + 0.07); break;
      case 'lap': this.tone('triangle', 520, 1040, 0.09, 0.2); break;
      case 'wall': this.tone('triangle', 150, 70, 0.08, 0.28); break;
      case 'drain': this.tone('square', 130, 110, 0.06, 0.16); break;
      case 'phase': this.hiss(200, 5000, 0.5, 0.3); [0, 1, 6].forEach((n, i) => this.tone('sawtooth', hz(24 + n), hz(12 + n), 0.5, 0.16, now + i * 0.04)); break;
      case 'bossIn': [0, 3, 7, 12].forEach((n, i) => this.tone('square', hz(24 + n), hz(24 + n), 0.16, 0.16, now + 0.3 + i * 0.1)); this.hiss(80, 900, 0.8, 0.16); break;
      case 'bossOut': [12, 10, 7, 12, 15, 19, 24].forEach((n, i) => this.tone('square', hz(30 + n), hz(30 + n), 0.15, 0.16, now + i * 0.08)); this.hiss(4000, 100, 1, 0.3); break;
      case 'ability': this.tone('triangle', 600, 1800, 0.14, 0.26); this.tone('square', 300, 900, 0.1, 0.08); break;
      case 'hover': this.hiss(2600, 1800, 0.05, 0.07); break;
      case 'press': this.tone('square', 420, 260, 0.05, 0.1); this.hiss(1500, 600, 0.04, 0.14); break;
      case 'slap': this.hiss(1100, 240, 0.09, 0.32); this.tone('triangle', 160, 70, 0.07, 0.26); break;
      case 'tear': this.hiss(1800, 5200, 0.2, 0.2, 0, 'highpass'); break;
      case 'tier': [0, 5, 9, 12].forEach((n, i) => this.tone('triangle', hz(36 + n), hz(36 + n), 0.14, 0.2, now + i * 0.07)); break;
      case 'over': [12, 8, 5, 0].forEach((n, i) => this.tone('square', hz(26 + n), hz(25 + n), 0.3, 0.18, now + i * 0.2)); break;
    }
  }

  /** Background groove. `level` 0 stops it, 1..3 adds layers. */
  music(level: number, seed = 0) { if (level && !this.level) { this.step = 0; this.nextStep = 0; } this.level = level; this.root = (seed * 5) % 7; }

  /** Schedules notes slightly ahead; call it often. */
  update() {
    const c = this.ctx;
    if (!c || !this.level || this.muted || c.state !== 'running') return;
    if (this.nextStep < c.currentTime) this.nextStep = c.currentTime + 0.03;
    const len = 60 / (118 + this.level * 8) / 4;
    while (this.nextStep < c.currentTime + 0.12) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 8, t = this.nextStep, m = this.musicBus;
      const ch = [0, 0, 3, 3, -2, -2, 5, 3][bar] + this.root;
      if (s % 4 === 0) this.tone('sine', 130, 42, 0.13, 0.8, t, m);
      if (s % 8 === 4) this.hiss(1900, 900, 0.1, 0.34, t, 'bandpass', m);
      if (this.level > 1 || s % 2 === 0) this.hiss(7000, 6000, 0.03, s % 4 === 2 ? 0.16 : 0.07, t, 'highpass', m);
      if ([0, 3, 6, 8, 11, 14].includes(s)) this.tone('sawtooth', hz(ch), hz(ch), len * 1.7, 0.26, t, m);
      const n = (this.step * 7 + bar * 3) % 11;
      if (n < 3 + this.level * 2) this.tone('square', hz(24 + ch + SCALE[n % 5] + (n > 5 ? 12 : 0)), hz(24 + ch + SCALE[n % 5] + (n > 5 ? 12 : 0)), len * 1.2, 0.08, t, m);
      this.step++;
      this.nextStep += len;
    }
  }
}
