import { INTRO } from '../config/intro';
import { stepAt } from './person';

/**
 * Sound of the intro: soft modern effects and a small tune, all synthesised (sines, filtered noise, a short room).
 * On purpose it shares nothing with src/audio/sfx.ts, whose chiptune sounds are going to be replaced.
 * Everything is scheduled at once, so it stays in step with the picture.
 */
const note = (n: number) => 220 * 2 ** (n / 12); // semitones from A3

const RATE = 48000;
/** Noise and the echo of a short, dark room. Made in advance, because it takes a moment. */
let stock: { noise: AudioBuffer; echo: AudioBuffer } | null = null;
export function prepareSound() {
  if (stock) return stock;
  const len = Math.floor(RATE * 1.3), echo = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: RATE }), noise = new AudioBuffer({ length: RATE * 2, sampleRate: RATE });
  for (let ch = 0; ch < 2; ch++) { const d = echo.getChannelData(ch); let v = 0; for (let i = 0; i < len; i++) { v += (Math.random() * 2 - 1 - v) * 0.32; d[i] = v * (1 - i / len) ** 3.2; } }
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (stock = { noise, echo });
}

interface ToneOpts { type?: OscillatorType; to?: number; attack?: number; wet?: number; cut?: number; /** Stays loud until this many seconds before the end. */ fade?: number }

export class IntroSound {
  private out: GainNode;
  private room: GainNode;
  private noise: AudioBuffer;

  constructor(private c: BaseAudioContext, private t0: number) {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.out = c.createGain(); this.out.gain.value = 1;
    this.out.connect(comp).connect(c.destination);
    const { noise, echo } = prepareSound(), conv = c.createConvolver();
    conv.buffer = echo;
    this.noise = noise;
    this.room = c.createGain(); this.room.gain.value = 0.9;
    this.room.connect(conv).connect(this.out);
  }

  static play() {
    const c = new AudioContext({ sampleRate: RATE });
    void c.resume();
    const s = new IntroSound(c, c.currentTime + 0.02);
    s.score();
    setTimeout(() => { if (c.state !== 'closed') void c.close(); }, (INTRO.end + 4) * 1000);
    return s;
  }
  stop() {
    const c = this.c as AudioContext;
    this.out.gain.setTargetAtTime(0, c.currentTime, 0.05);
    setTimeout(() => { if (c.state !== 'closed') void c.close(); }, 400);
  }

  private env(g: GainNode, at: number, vol: number, attack: number, dur: number, fade = 0) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    if (fade) g.gain.setValueAtTime(vol, at + Math.max(attack, dur - fade));
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, attack + 0.02));
  }
  private send(n: AudioNode, wet: number) { n.connect(this.out); if (wet) { const w = this.c.createGain(); w.gain.value = wet; n.connect(w).connect(this.room); } }
  private tone(at: number, f: number, dur: number, vol: number, { type = 'sine', to = f, attack = 0.004, wet = 0.25, cut, fade }: ToneOpts = {}) {
    const c = this.c, t = this.t0 + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.env(g, t, vol, attack, dur, fade);
    if (cut) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = cut; o.connect(q).connect(g); } else o.connect(g);
    this.send(g, wet);
    o.start(t); o.stop(t + dur + 0.05);
  }
  private air(at: number, f0: number, f1: number, dur: number, vol: number, { type = 'bandpass' as BiquadFilterType, q = 0.9, attack = 0.01, wet = 0.2 } = {}) {
    const c = this.c, t = this.t0 + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, vol, attack, dur);
    s.connect(f).connect(g); this.send(g, wet);
    s.start(t, (at * 0.37) % 1); s.stop(t + dur + 0.05);
  }
  /** A soft wooden pluck, like a small marimba. */
  private pluck(at: number, n: number, vol = 0.16, dur = 0.5) { this.tone(at, note(n), dur, vol, { wet: 0.4 }); this.tone(at, note(n) * 4, dur * 0.22, vol * 0.28, { wet: 0.3 }); }

  score() {
    const I = INTRO;
    // ---- the room: the screen wakes up, a quiet tune, steps on the carpet
    this.tone(I.on, note(12), 0.5, 0.1, { wet: 0.6 }); this.tone(I.on + 0.11, note(19), 0.8, 0.1, { wet: 0.6 });
    this.tone(I.on, 55, I.slam - I.on, 0.05, { attack: 0.8, wet: 0 });
    for (let i = 1; i <= 4; i++) { const at = stepAt(i); this.tone(at, 105, 0.13, 0.34, { to: 52, wet: 0.15 }); this.air(at, 620, 260, 0.09, 0.13); }
    // the tune walks on a grid of half a saw stroke
    const g = I.stroke / 2, tune = (from: number, to: number, seq: (number | null)[], vol: number) => { for (let i = 0, t = from; t < to; i++, t += g) { const n = seq[i % seq.length]; if (n !== null) this.pluck(t, n, vol); } };
    tune(0.6, I.zoom[0] - 0.05, [0, null, 7, null, 10, null, 7, 3], 0.1);
    tune(I.start[0][0], I.errors.at - 0.1, [0, null, 7, 12, null, 10, 7, null, -2, null, 5, 10, null, 8, 5, null], 0.1);

    // ---- flying to the screen
    this.air(I.zoom[0] - 0.05, 300, 2600, 0.42, 0.34, { attack: 0.2, wet: 0.4 });
    // ---- windows
    for (const [a, b] of I.start) { this.tone(a, 440, 0.09, 0.16, { to: 700 }); this.air(a, 1800, 3200, 0.07, 0.05); this.tone(b, 620, 0.08, 0.11, { to: 390 }); }
    for (let i = 0; i < I.term.n; i++) { const at = I.term.at + i * I.term.every; this.tone(at, note(15 + [0, 2, 5, 7, 10][i]), 0.1, 0.13, { wet: 0.3 }); this.air(at, 3600, 2400, 0.03, 0.12); this.air(at + I.term.life, 1500, 900, 0.04, 0.06); }
    // two soft notes falling by a third, higher every time
    for (let i = 0; i < I.errors.n; i++) { const at = I.errors.at + i * I.errors.every; this.tone(at, note(10 + i), 0.34, 0.17, { type: 'triangle', cut: 1900, wet: 0.35 }); this.tone(at + 0.07, note(6 + i), 0.45, 0.17, { type: 'triangle', cut: 1500, wet: 0.35 }); }

    // ---- the blow
    this.air(I.raise, 500, 1100, 0.24, 0.1, { attack: 0.1 });
    this.air(I.slam - 0.1, 900, 2400, 0.1, 0.16, { attack: 0.06 });
    this.tone(I.slam, 120, 0.42, 0.85, { to: 38, attack: 0.002, wet: 0.35 }); this.air(I.slam, 1500, 240, 0.16, 0.5, { attack: 0.002, wet: 0.4 });
    for (let i = 0; i < 9; i++) this.air(I.slam + 0.05 + i * 0.047 + (i % 3) * 0.011, 2500 + (i % 4) * 520, 1700, 0.028, 0.2 - i * 0.015, { q: 3, attack: 0.002 });
    // ---- into the folder
    const d = I.dive[1] - I.dive[0];
    this.air(I.dive[0] - 0.12, 220, 3600, d + 0.1, 0.5, { attack: d * 0.8, wet: 0.5 }); this.tone(I.dive[0] - 0.1, 90, d + 0.15, 0.22, { to: 330, attack: d * 0.7, wet: 0.4 });
    this.tone((I.dive[0] + I.dive[1]) / 2, 150, 0.35, 0.4, { to: 60, wet: 0.5 });

    // ---- everybody works to a cheerful tune; whoever the camera looks at is louder
    const near = (at: number, from: number, to: number) => (at > from && at < to ? 1 : 0.4);
    for (let t = I.dive[1]; t < I.freeze - 0.05; t += I.stroke) { const v = near(t, 0, I.toTerm[0] + 0.3); this.air(t, 1300, 2300, I.stroke * 0.46, 0.14 * v, { q: 2.2, attack: 0.05 }); this.air(t + I.stroke / 2, 1900, 1050, I.stroke * 0.46, 0.16 * v, { q: 2.2, attack: 0.05 }); }
    tune(I.dive[1], I.freeze - 0.08, [0, 4, 7, 4, 9, 7, 4, null, 2, 5, 9, 5, 7, 5, 2, null], 0.12);
    for (const [a, b] of [I.toTerm, I.toMiner, I.toAll]) this.air(a, 260, 900, b - a, 0.13, { attack: (b - a) * 0.5, wet: 0.3 });
    // terminals: a pop for every window, soft keys while it types
    I.windows.forEach((at, i) => { const v = near(at, I.toTerm[0], I.toMiner[0] + 0.3); this.tone(at, note(12 + [0, 3, 5, 7, 1][i]), 0.12, 0.2 * v, { wet: 0.3 }); this.air(at, 3600, 2400, 0.03, 0.14 * v); });
    for (let t = I.toTerm[0] + 0.3, i = 0; t < I.toMiner[0] + 0.2; t += 0.085, i++) if (i % 7 < 5) this.air(t + (i % 3) * 0.012, 2300 + (i % 4) * 260, 1700, 0.025, 0.055, { q: 2.5, attack: 0.002 });
    // the pickaxe: a dull clink, and a coin
    for (let t = I.dive[0] + I.stroke * 2, i = 0; t < I.idle; t += I.stroke * 2, i++) {
      const v = near(t, I.toMiner[0] + 0.3, I.toAll[1]);
      this.tone(t, 190, 0.12, 0.3 * v, { to: 80, attack: 0.002 }); for (const [f, k] of [[1480, 0.07], [2310, 0.04]]) this.tone(t, f, 0.22, k * v, { attack: 0.002, wet: 0.4 });
      this.tone(t + 0.1, note(28 + [0, 3, 5][i % 3]), 0.09, 0.075 * v, { wet: 0.4 }); this.tone(t + 0.17, note(33 + [0, 2, 3][i % 3]), 0.4, 0.07 * v, { wet: 0.5 });
    }
    // the fans of the card run down
    this.tone(I.idle, 230, 1.1, 0.05, { type: 'triangle', to: 50, cut: 700, attack: 0.03 });

    // ---- the shadows: a heavy soft step every time, closer and closer, over a low chord. Everybody else works on to the cheerful tune
    const { at: a, every, n: steps } = I.shadows, hold = I.freeze - a;
    for (let i = 0; i < steps; i++) { const q = (i + 1) / steps, at = a + i * every + every * 0.4; this.tone(at, 92, 0.3, 0.16 + 0.5 * q * q, { to: 36, attack: 0.006, wet: 0.35 }); this.air(at, 420, 130, 0.16, 0.06 + 0.2 * q, { type: 'lowpass', attack: 0.006, wet: 0.3 }); }
    for (const [n, v] of [[-24, 0.075], [-12, 0.045], [-9, 0.028], [-5, 0.025], [1, 0.015]] as const) for (const x of [0.997, 1.003]) this.tone(a, note(n) * x, hold + 0.12, v, { type: n < -10 ? 'triangle' : 'sawtooth', cut: n < -10 ? 400 : 620, attack: hold * 0.9, wet: 0.5, fade: 0.14 });
    // then silence, and three small gasps
    this.tone(I.freeze, note(7), 0.14, 0.15, { to: note(12) }); this.tone(I.idle, note(4), 0.13, 0.1, { to: note(8) }); this.tone(I.turn[1] - 0.12, note(9), 0.14, 0.1, { to: note(13) });

    // ---- the saw hits the floor: thin metal with uneven overtones, and two bounces
    for (const [at, v] of [[0, 1], [0.21, 0.4], [0.37, 0.18]]) {
      for (const [f, k, l] of [[523, 0.16, 1.2], [1187, 0.11, 0.9], [1873, 0.07, 0.6], [2741, 0.05, 0.4]]) this.tone(I.clang + at, f * (1 + at * 0.04), l * (0.5 + v / 2), k * v, { attack: 0.002, wet: 0.6 });
      this.air(I.clang + at, 2600, 900, 0.05, 0.25 * v, { attack: 0.002 });
    }

    // ---- the line of the virus: four sheets of paper, three notes going up and a chord that is almost happy
    const [w0, w1, w2, w3] = I.words.map((w) => w + 0.1); // a slip lands 0.1 s after it starts
    for (const [at, v] of [[w0, 0.7], [w1, 0.7], [w2, 0.7], [w3, 1]]) { this.air(I.logo + at, 1100, 260, 0.11, 0.45 * v, { attack: 0.002, wet: 0.25 }); this.tone(I.logo + at, 150, 0.16, 0.5 * v, { to: 62, attack: 0.002 }); }
    this.pluck(I.logo + w0, 0, 0.16, 0.8); this.pluck(I.logo + w1, 3, 0.16, 0.8); this.pluck(I.logo + w2, 7, 0.16, 0.8);
    [-12, 0, 4, 7, 10].forEach((n, i) => this.pluck(I.logo + w3 + i * 0.022, n, 0.15, 1.1));

    // ---- they run; everything slows down and stops on a warm chord
    this.tone(I.flee, 260, 0.2, 0.2, { to: 620 }); this.air(I.flee, 500, 3200, I.chase - I.flee + 0.08, 0.4, { attack: 0.18, wet: 0.4 });
    this.tone(I.chase, 110, 0.5, 0.6, { to: 36, attack: 0.003, wet: 0.4 }); this.air(I.chase, 2600, 160, I.end - I.chase + 0.25, 0.42, { attack: 0.01, wet: 0.5 });
    for (let i = 0, at = I.chase + 0.03, gap = 0.072; i < 6; i++, at += gap, gap *= 1.45) this.tone(at, 210 - i * 18, 0.09 + i * 0.02, 0.22 - i * 0.025, { to: 90 - i * 6, attack: 0.003 });
    this.tone(I.chase + 0.15, 420, I.end - I.chase, 0.09, { to: 70, type: 'triangle', cut: 900, attack: 0.05, wet: 0.5 });
    [-12, 0, 4, 7, 9, 14].forEach((n, i) => this.pluck(I.end + 0.05 + i * 0.03, n, 0.12, 2.2));
  }
}
