import { CHORDS } from '../audio/funk';
import { Synth, output, prepare } from '../audio/synth';
import { AUDIO } from '../config/audio';
import { INTRO } from '../config/intro';
import { stepAt } from './person';

/**
 * Sound of the intro: soft effects that follow the picture, and its own part of the game's funk, played on the same
 * instruments (src/audio/synth.ts) and the same chords (src/audio/funk.ts) as the groove of a fight, only slower.
 * Everything is scheduled at once, so it stays in step with the picture.
 */
const note = (n: number) => 220 * 2 ** (n / 12); // semitones from A3

const RATE = 48000;
/** Noise and the echo of a short, dark room. Made in advance, because it takes a moment. */
export const prepareSound = () => prepare(RATE);

interface ToneOpts { type?: OscillatorType; to?: number; attack?: number; wet?: number; cut?: number; /** Stays loud until this many seconds before the end. */ fade?: number }

export class IntroSound {
  private out: GainNode;
  private room: GainNode;
  private noise: AudioBuffer;

  /** `gain` is the volume of the game: the slider and the mute button. */
  constructor(private c: BaseAudioContext, private t0: number, gain = 1) {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.out = c.createGain(); this.out.gain.value = AUDIO.intro;
    this.out.connect(comp).connect(output(c, gain));
    const { noise, echo } = prepareSound(), conv = c.createConvolver();
    conv.buffer = echo;
    this.noise = noise;
    this.room = c.createGain(); this.room.gain.value = 0.9;
    this.room.connect(conv).connect(this.out);
  }

  static play(gain = 1) {
    const c = new AudioContext({ sampleRate: RATE });
    void c.resume();
    const s = new IntroSound(c, c.currentTime + 0.02, gain);
    s.score();
    setTimeout(() => { if (c.state !== 'closed') void c.close(); }, (INTRO.end + 4) * 1000);
    return s;
  }
  stop() {
    const c = this.c as AudioContext;
    this.out.gain.cancelScheduledValues(c.currentTime);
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
  /** A band of its own: drums, bass and electric piano at `level`, behind a low-pass filter if `muffle` is given. */
  private band(level: number, muffle = 0) {
    const c = this.c, bus = c.createGain(), tonal = c.createGain(), filter = c.createBiquadFilter();
    bus.gain.value = level; tonal.connect(bus);
    filter.type = 'lowpass'; filter.frequency.value = muffle || 20000;
    bus.connect(filter).connect(this.out);
    return { k: new Synth(c, bus, tonal, bus), bus, filter };
  }

  score() {
    const I = INTRO;
    // ---- the room: the screen wakes up, a quiet tune, steps on the carpet
    this.tone(I.on, note(12), 0.5, 0.1, { wet: 0.6 }); this.tone(I.on + 0.11, note(19), 0.8, 0.1, { wet: 0.6 });
    this.tone(I.on, 55, I.slam - I.on, 0.05, { attack: 0.8, wet: 0 });
    for (let i = 1; i <= 4; i++) { const at = stepAt(i); this.tone(at, 105, 0.13, 0.34, { to: 52, wet: 0.15 }); this.air(at, 620, 260, 0.09, 0.13); }

    // ---- the band. A sixteenth note is half a saw stroke, so a beat is two strokes: 75 beats a minute, a lazy version of the fight.
    // One chord a bar: Dm9, G13, Cmaj9, A7.
    const st = I.stroke / 2;
    const beat = (k: Synth, at: number, s: number, bar: number, full: boolean) => {
      const t = this.t0 + at, [root, v] = CHORDS[bar % 4];
      if (s % 4 === 0) { k.kick(t, full ? 0.75 : 0.6, 115, 0.22); k.duck(t, 0.5, 0.25); }
      if (s % 4 === 2) k.hat(t, 0.15, 0.07);
      if (full && (s === 4 || s === 12)) k.clap(t, 0.24);
      for (const [step, dur] of [[0, 3], [7, 1.5], [10, 2]]) if (step === s) k.chord(t, v, dur * st, 0.16);
      if (s === 0) k.bass(t, root, st * 2, 0.4, 330);
      if (s === 6) k.bass(t, root, st, 0.36, 330);
      if (s === 10) k.bass(t, root + 7, st, 0.33, 380);
      if (full && (s === 3 || s === 11)) k.bass(t, root + 12, st * 0.8, 0.3, 420);
      if (s === 15) k.bass(t, CHORDS[(bar + 1) % 4][0] - 1, st * 0.8, 0.3, 380);
      // what makes the work cheerful: the notes of the chord one after another, an octave up
      if (full && s % 2 === 0 && s < 14) k.epiano(t, v[[0, 1, 2, 1, 3, 2, 1][s / 2] % v.length] + 12, st * 1.6, 0.07);
    };
    const play = (k: Synth, origin: number, to: number, full: boolean) => { for (let i = 0, at = origin; at < to; i++, at = origin + i * st) beat(k, at, i % 16, Math.floor(i / 16), full); };
    /** Cuts a band off like a hand on the record. */
    const cut = (bus: GainNode, at: number, level: number) => { bus.gain.setValueAtTime(level, this.t0 + at - 0.02); bus.gain.linearRampToValueAtTime(0, this.t0 + at + 0.02); };

    // In the room it is dull, as if it played inside the computer; on the way to the screen it clears up. The first error box stops it.
    const far = this.band(0.22, 420);
    far.filter.frequency.setValueAtTime(420, this.t0 + I.zoom[0]); far.filter.frequency.exponentialRampToValueAtTime(2600, this.t0 + I.zoom[1]);
    far.bus.gain.setValueAtTime(0.22, this.t0 + I.zoom[0]); far.bus.gain.linearRampToValueAtTime(0.34, this.t0 + I.zoom[1]);
    play(far.k, 0.6, I.errors.at - 0.08, false);
    cut(far.bus, I.errors.at - 0.04, 0.34);

    // ---- flying to the screen
    this.air(I.zoom[0] - 0.05, 300, 2600, 0.42, 0.34, { attack: 0.2, wet: 0.4 });
    // ---- windows
    for (const [a, b] of I.start) { this.tone(a, 440, 0.09, 0.16, { to: 700 }); this.air(a, 1800, 3200, 0.07, 0.05); this.tone(b, 620, 0.08, 0.11, { to: 390 }); }
    for (let i = 0; i < I.term.n; i++) { const at = I.term.at + i * I.term.every; this.tone(at, note(15 + [0, 2, 5, 7, 9][i]), 0.1, 0.13, { wet: 0.3 }); this.air(at, 3600, 2400, 0.03, 0.12); this.air(at + I.term.life, 1500, 900, 0.04, 0.06); }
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

    // ---- everybody works to the groove, clear now, and the tools are its percussion: the first beat is the first blow of the
    // pickaxe, so every blow lands on a kick and the saw fills the sixteenths. Whoever the camera looks at is louder
    const near = (at: number, from: number, to: number) => (at > from && at < to ? 1 : 0.4);
    for (let t = I.dive[1]; t < I.freeze - 0.05; t += I.stroke) { const v = near(t, 0, I.toTerm[0] + 0.3); this.air(t, 1300, 2300, I.stroke * 0.46, 0.14 * v, { q: 2.2, attack: 0.05 }); this.air(t + I.stroke / 2, 1900, 1050, I.stroke * 0.46, 0.16 * v, { q: 2.2, attack: 0.05 }); }
    const crew = this.band(0.4), first = I.dive[0] + I.stroke * 2;
    for (let at = first - st; at >= I.dive[1]; at -= st) crew.k.conga(this.t0 + at, at > first - st * 1.5 ? 215 : 300, 0.25);
    play(crew.k, first, I.freeze - 0.04, true);
    cut(crew.bus, I.freeze, 0.4);
    for (const [a, b] of [I.toTerm, I.toMiner, I.toAll]) this.air(a, 260, 900, b - a, 0.13, { attack: (b - a) * 0.5, wet: 0.3 });
    // terminals: a pop for every window, soft keys while it types
    I.windows.forEach((at, i) => { const v = near(at, I.toTerm[0], I.toMiner[0] + 0.3); this.tone(at, note(12 + [0, 3, 5, 7, 1][i]), 0.12, 0.2 * v, { wet: 0.3 }); this.air(at, 3600, 2400, 0.03, 0.14 * v); });
    for (let t = I.toTerm[0] + 0.3, i = 0; t < I.toMiner[0] + 0.2; t += 0.085, i++) if (i % 7 < 5) this.air(t + (i % 3) * 0.012, 2300 + (i % 4) * 260, 1700, 0.025, 0.055, { q: 2.5, attack: 0.002 });
    // the pickaxe: a dull clink, and a coin
    for (let t = I.dive[0] + I.stroke * 2, i = 0; t < I.idle; t += I.stroke * 2, i++) {
      const v = near(t, I.toMiner[0] + 0.3, I.toAll[1]);
      this.tone(t, 190, 0.12, 0.3 * v, { to: 80, attack: 0.002 }); for (const [f, k] of [[1480, 0.07], [2310, 0.04]]) this.tone(t, f, 0.22, k * v, { attack: 0.002, wet: 0.4 });
      this.tone(t + 0.1, note(27 + [0, 4, 7][i % 3]), 0.09, 0.075 * v, { wet: 0.4 }); this.tone(t + 0.17, note(34 + [0, 2, 5][i % 3]), 0.4, 0.07 * v, { wet: 0.5 });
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

    // ---- the line of the virus: four sheets of paper, three notes of the home chord going up, and a chord that asks a question (A7)
    const keys = this.band(0.6).k;
    const [w0, w1, w2, w3] = I.words.map((w) => w + 0.1); // a slip lands 0.1 s after it starts
    for (const [at, v] of [[w0, 0.7], [w1, 0.7], [w2, 0.7], [w3, 1]]) { this.air(I.logo + at, 1100, 260, 0.11, 0.45 * v, { attack: 0.002, wet: 0.25 }); this.tone(I.logo + at, 150, 0.16, 0.5 * v, { to: 62, attack: 0.002 }); }
    [62, 65, 69].forEach((m, i) => keys.epiano(this.t0 + I.logo + [w0, w1, w2][i], m, 0.8, 0.17, 0.5));
    keys.chord(this.t0 + I.logo + w3, [45, 55, 61, 64, 67], 1.3, 0.14, 0.5, 0.022);

    // ---- they run; everything slows down and stops on the answer: Dm9, the chord every fight starts with
    this.tone(I.flee, 260, 0.2, 0.2, { to: 620 }); this.air(I.flee, 500, 3200, I.chase - I.flee + 0.08, 0.4, { attack: 0.18, wet: 0.4 });
    this.tone(I.chase, 110, 0.5, 0.6, { to: 36, attack: 0.003, wet: 0.4 }); this.air(I.chase, 2600, 160, I.end - I.chase + 0.25, 0.42, { attack: 0.01, wet: 0.5 });
    for (let i = 0, at = I.chase + 0.03, gap = 0.072; i < 6; i++, at += gap, gap *= 1.45) this.tone(at, 210 - i * 18, 0.09 + i * 0.02, 0.22 - i * 0.025, { to: 90 - i * 6, attack: 0.003 });
    this.tone(I.chase + 0.15, 420, I.end - I.chase, 0.09, { to: 70, type: 'triangle', cut: 900, attack: 0.05, wet: 0.5 });
    keys.chord(this.t0 + I.end + 0.05, [50, 53, 57, 60, 64], 2.4, 0.085, 0.5, 0.03);
    keys.bass(this.t0 + I.end + 0.05, 38, 1.4, 0.2, 300);
  }
}
