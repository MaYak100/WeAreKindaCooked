/**
 * The instruments of the game: soft drums, a bass, an electric piano, wooden plucks, paper noises.
 * Everything is synthesised, there are no sound files. The game (sfx.ts) and the intro (src/intro/sound.ts) both play on it,
 * so they sound like one thing. Times are absolute, in seconds of the audio context.
 */
export const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Noise and the echo of a short dark room, made once per sample rate: it takes a moment. */
const stock = new Map<number, { noise: AudioBuffer; echo: AudioBuffer }>();
export function prepare(rate: number) {
  let s = stock.get(rate);
  if (s) return s;
  const noise = new AudioBuffer({ length: rate * 2, sampleRate: rate });
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const len = Math.floor(rate * 1.1), echo = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
  for (let ch = 0; ch < 2; ch++) { const e = echo.getChannelData(ch); let v = 0; for (let i = 0; i < len; i++) { v += (Math.random() * 2 - 1 - v) * 0.35; e[i] = v * (1 - i / len) ** 3; } }
  stock.set(rate, (s = { noise, echo }));
  return s;
}

/**
 * The last stage before the speakers: the volume, then a limiter. Returns the volume, to connect a mix to and to turn.
 * The volume comes after everything else, so it changes only how loud the game is and never how it sounds.
 * The limiter does nothing until the slider is near the far right: there it keeps loud moments from crackling.
 */
export function output(c: BaseAudioContext, gain: number) {
  const vol = c.createGain(), limit = c.createDynamicsCompressor(), trim = c.createGain();
  vol.gain.value = gain;
  limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.1;
  trim.gain.value = 0.82; // a compressor node makes up for what it takes away, 1.22 times with these settings: undo it
  vol.connect(limit).connect(trim).connect(c.destination);
  return vol;
}

export interface ToneOpts { type?: OscillatorType; to?: number; sweep?: number; attack?: number; wet?: number; dest?: AudioNode }
export interface HissOpts { type?: BiquadFilterType; to?: number; q?: number; attack?: number; wet?: number; dest?: AudioNode }

export class Synth {
  private noise: AudioBuffer;
  private room: ConvolverNode;

  /**
   * `drums` gets everything percussive, `tonal` the bass and the chords (apart, so that the kick can duck them),
   * `out` the echo of the room.
   */
  constructor(readonly ctx: BaseAudioContext, private drums: AudioNode, private tonal: GainNode, out: AudioNode) {
    const { noise, echo } = prepare(ctx.sampleRate);
    this.noise = noise;
    this.room = ctx.createConvolver();
    this.room.buffer = echo;
    this.room.connect(out);
  }

  private send(g: GainNode, dest: AudioNode, wet: number) {
    g.connect(dest);
    if (wet) { const w = this.ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.room); }
    return g;
  }
  /** Loud at once, then dying away: drums and plucks. */
  private env(t: number, vol: number, attack: number, dur: number, dest: AudioNode, wet = 0) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.02));
    return this.send(g, dest, wet);
  }
  /** Held at full level, then released: bass and chords. */
  private hold(t: number, vol: number, attack: number, dur: number, release: number, dest: AudioNode, wet = 0) {
    const g = this.ctx.createGain(), end = Math.max(dur, attack + release);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + end - release);
    g.gain.linearRampToValueAtTime(0, t + end);
    return this.send(g, dest, wet);
  }
  private osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode | AudioParam, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    o.connect(dest as AudioNode);
    o.start(t); o.stop(t + dur + 0.1);
    return o;
  }

  /** One oscillator; `to` is the pitch it slides to, within `sweep` seconds or over its whole length. */
  tone(t: number, f: number, dur: number, vol: number, { type = 'sine', to, sweep, attack = 0.003, wet = 0, dest = this.drums }: ToneOpts = {}) {
    if (vol <= 0) return;
    const o = this.osc(type, f, t, dur, this.env(t, vol, attack, dur, dest, wet));
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + (sweep ?? dur));
  }
  /** Filtered noise: paper, air, cymbals. */
  hiss(t: number, dur: number, vol: number, f: number, { type = 'bandpass', to, q = 0.8, attack = 0.002, wet = 0, dest = this.drums }: HissOpts = {}) {
    if (vol <= 0) return;
    const c = this.ctx, s = c.createBufferSource(), flt = c.createBiquadFilter();
    s.buffer = this.noise; s.loop = true;
    flt.type = type; flt.Q.value = q; flt.frequency.setValueAtTime(f, t);
    if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
    s.connect(flt).connect(this.env(t, vol, attack, dur, dest, wet));
    s.start(t, (t * 0.37) % 1.5); s.stop(t + dur + 0.1);
  }
  /** The kick pushes the bass and the chords down for a moment: the pumping feel of house. */
  duck(t: number, depth: number, release: number) {
    this.tonal.gain.setValueAtTime(depth, t);
    this.tonal.gain.linearRampToValueAtTime(1, t + release);
  }

  kick(t: number, vol: number, f0 = 150, dur = 0.2) {
    this.tone(t, f0, dur, vol * 0.7, { to: 45, sweep: 0.09 });
    this.hiss(t, 0.012, vol * 0.35, 3500, { type: 'highpass' });
  }
  snare(t: number, vol: number, tone = 185, color = 1900, dur = 0.15) {
    this.tone(t, tone, dur * 0.6, vol * 0.5, { type: 'triangle', to: tone * 0.7 });
    this.hiss(t, dur, vol * 1.5, color, { q: 0.7, wet: 0.08 });
    this.hiss(t, dur * 0.7, vol * 0.6, 5500, { type: 'highpass' });
  }
  hat(t: number, vol: number, dur = 0.035) { this.hiss(t, dur, vol * 2.5, 8500, { type: 'highpass' }); }
  clap(t: number, vol: number) {
    for (const d of [0, 0.011, 0.023]) this.hiss(t + d, 0.02, vol * 1.1, 1300, { q: 1.2 });
    this.hiss(t + 0.032, 0.15, vol * 1.5, 1300, { q: 1.2, wet: 0.2 });
  }
  rim(t: number, vol: number) { this.tone(t, 1750, 0.03, vol * 1.5, { type: 'triangle' }); this.hiss(t, 0.02, vol * 0.8, 2600); }
  conga(t: number, f: number, vol: number) { this.tone(t, f * 1.3, 0.17, vol, { to: f, sweep: 0.03, wet: 0.1 }); this.hiss(t, 0.015, vol * 0.2, 2200); }
  shaker(t: number, vol: number) { this.hiss(t, 0.05, vol * 2.5, 6500, { q: 1.5, attack: 0.012 }); }

  /** A saw through a closing filter, with a sine underneath. */
  bass(t: number, m: number, dur: number, vol: number, cut = 500) {
    const f = mtof(m), q = this.ctx.createBiquadFilter(), g = this.hold(t, vol, 0.004, dur, 0.04, this.tonal);
    q.type = 'lowpass'; q.Q.value = 3;
    q.frequency.setValueAtTime(cut * 3.5, t); q.frequency.exponentialRampToValueAtTime(cut, t + 0.09);
    q.connect(g);
    this.osc('sawtooth', f, t, dur, q);
    const low = this.ctx.createGain();
    low.gain.value = 0.45; low.connect(g);
    this.osc('sine', f, t, dur, low);
  }
  /** Electric piano: a sine bent by another sine, hard at the start and soft later, plus a short high tine. */
  epiano(t: number, m: number, dur: number, vol: number, wet = 0.3) {
    const f = mtof(m), life = Math.max(dur, 0.25), idx = this.ctx.createGain();
    idx.gain.setValueAtTime(f * 1.8, t); idx.gain.exponentialRampToValueAtTime(f * 0.25, t + 0.3);
    idx.connect(this.osc('sine', f, t, life, this.env(t, vol * 1.8, 0.005, life, this.tonal, wet)).frequency);
    this.osc('sine', f, t, life, idx);
    this.tone(t, f * 4, 0.07, vol * 0.45, { dest: this.tonal });
  }
  /** A chord on the electric piano, the notes a few milliseconds apart, like a hand. */
  chord(t: number, notes: readonly number[], dur: number, vol: number, wet = 0.3, strum = 0.009) { notes.forEach((m, i) => this.epiano(t + i * strum, m, dur, vol, wet)); }
  /** A slow soft chord of saws behind a filter. */
  pad(t: number, notes: readonly number[], dur: number, vol: number, cut = 1100) {
    const q = this.ctx.createBiquadFilter();
    q.type = 'lowpass';
    q.frequency.setValueAtTime(cut * 0.5, t); q.frequency.linearRampToValueAtTime(cut, t + dur * 0.5); q.frequency.linearRampToValueAtTime(cut * 0.6, t + dur);
    q.connect(this.hold(t, vol * 1.6, dur * 0.25, dur * 1.1, dur * 0.3, this.tonal, 0.5));
    for (const m of notes) for (const d of [-9, 9]) this.osc('sawtooth', mtof(m), t, dur * 1.1, q, d);
  }
  /** A soft wooden note: the voice of most effects. */
  pluck(t: number, m: number, vol: number, dur: number, wet = 0.3) {
    this.tone(t, mtof(m), dur, vol, { type: 'triangle', wet });
    this.tone(t, mtof(m) * 2, dur * 0.3, vol * 0.3, { wet });
  }
}
