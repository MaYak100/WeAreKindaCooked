/**
 * The background groove of a fight: quiet funk, close to lo-fi house. A soft kick, an electric piano, a lazy bass.
 * It has no tune on purpose: a tune that loops is what tires the ears, and the effects of the game are tuned to the chords instead.
 * A pure function of the step: the same bar always sounds the same.
 */
import type { Synth } from './synth';

/** [bass note, voicing]: Dm9 G13 Cmaj9 A7#5, then Fmaj7 Em7 Dm9 G13. In a fight every chord lasts two bars: 34 s before it repeats. */
export type Chord = readonly [number, readonly number[]];
export const CHORDS: readonly Chord[] = [
  [38, [53, 57, 60, 64]], [31, [53, 57, 59, 64]], [36, [52, 55, 59, 62]], [33, [55, 61, 65]],
  [41, [52, 57, 60, 64]], [40, [50, 55, 59, 62]], [38, [53, 57, 60, 64]], [31, [53, 57, 59, 64]],
];
/** C major pentatonic: these five notes sit well on every chord above, so the effects use only them. */
export const PENTA = [0, 2, 4, 7, 9];
/** Note `i` of that scale, from middle C upwards. */
export const penta = (i: number) => 60 + 12 * Math.floor(i / 5) + PENTA[i % 5];

/** The same answer for the same bar and step: the pattern varies from bar to bar, but a replay sounds the same. */
const rnd = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * One sixteenth note of the groove. `s` is the step in the bar, 0..15, `len` its length in seconds.
 * `L` is the boss phase, 1..3: 1 is a kick, one chord and one bass note per bar; 2 adds hats, a rim and a walking bass;
 * 3 adds claps, congas and an open hat. `key` moves everything by semitones, `hold` is how many bars a chord lasts.
 */
export function funk(k: Synth, t: number, s: number, bar: number, L: number, len: number, key = 0, hold = 2) {
  const at = (b: number) => CHORDS[Math.floor(b / hold) % CHORDS.length];
  const [root, voicing] = at(bar), odd = bar % 2 === 1;
  // Every eighth bar the kick leaves for two beats and the air rises: the next eight bars feel like a new start.
  const lift = L >= 2 && bar % 8 === 7 && s >= 8;
  const fill = L >= 2 && bar % 4 === 3 && s >= 13;

  if (s % 4 === 0 && !lift) { k.kick(t, 0.75, 115, 0.22); k.duck(t, 0.5, 0.2); }
  if (lift && s === 8) k.hiss(t, len * 8, 0.07, 1500, { type: 'highpass', to: 9000, attack: len * 7 });
  if (L >= 2) { if (s % 4 === 2) k.hat(t, 0.17, L >= 3 && s === 14 && odd ? 0.14 : 0.07); if (s % 2) k.shaker(t, 0.05); }
  if (s === 4 || s === 12) { if (L >= 3) k.clap(t, 0.3); else if (L >= 2) k.rim(t, 0.3); }
  if (L >= 3 && [7, 10, 13].includes(s) && !fill && rnd(bar, s, 2) < 0.4) k.conga(t, s === 10 ? 215 : 300, 0.2);
  if (fill) k.conga(t, 330 - (s - 13) * 50, 0.2 + (s - 13) * 0.06);

  // The chords are short stabs, different in odd and even bars; the middle one is sometimes left out.
  const stabs: [number, number][] = odd ? [[3, 2], [6, 1.5], [11, 4]] : [[0, 3], [7, 1.5], [10, 2]];
  stabs.forEach(([step, dur], i) => {
    if (step !== s || (L === 1 && i) || (i === 1 && rnd(bar, 0, 3) < 0.3)) return;
    k.chord(t, voicing.map((m) => m + key), (L === 1 ? 6 : dur) * len, L === 1 ? 0.14 : 0.17);
  });
  if (L >= 3 && s === 14 && !odd && rnd(bar, 0, 5) < 0.6) k.epiano(t, voicing[voicing.length - 1] + 12 + key, len * 2, 0.06);

  const b = root + key;
  if (s === 0) k.bass(t, b, (L === 1 ? 4 : 2) * len, L === 1 ? 0.34 : 0.4, 330);
  if (L >= 2) {
    if (s === 3 || s === 11) k.bass(t, b + 12, len * 0.8, 0.3, 420);
    if (s === 6) k.bass(t, b, len, 0.36, 330);
    if (s === 10) k.bass(t, b + 7, len, 0.33, 380);
    // a half step below the next chord, right before it
    if (s === 15 && (bar + 1) % hold === 0) k.bass(t, at(bar + 1)[0] + key - 1, len * 0.8, 0.3, 380);
  }
}
