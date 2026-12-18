/**
 * Sound: how loud everything is, and the tempo of the background groove.
 * The instruments are in src/audio/synth.ts, the groove in src/audio/funk.ts, the effects in src/audio/sfx.ts.
 * Listen to all of it at /music-preview.html while `npm run dev` runs.
 */
export const AUDIO = {
  /** Where the volume slider stands on the first launch, 0..1. */
  volume: 0.5,
  /**
   * Output gain at that position. The slider is a square curve around it, because loudness is not heard linearly:
   * a quarter of the way is 4 times quieter, the far right is 4 times louder, the far left is silence.
   */
  gain: 0.21,
  /** Levels inside the mix, before the output gain: the groove, the effects of the game, and the whole intro. */
  music: 0.62,
  fx: 1.04,
  intro: 1,
  /** The groove: beats per minute, and how late every second sixteenth note comes (0.5 = straight). */
  bpm: 112,
  swing: 0.57,
  /** Every tier plays the groove in another key, in semitones from the first one, so that bosses do not all sound the same. */
  keys: [0, 2, -2, 3, 1, -1],
} as const;

/** The position of the slider as it was saved (`localStorage` key `wakc-volume`), or the default. */
export const savedVolume = (raw: string | null) => (raw === null || !isFinite(Number(raw)) ? AUDIO.volume : Math.max(0, Math.min(1, Number(raw))));

/** From the position of the slider, 0..1, to the gain of the output. */
export const volumeGain = (v: number) => AUDIO.gain * (Math.max(0, Math.min(1, v)) / AUDIO.volume) ** 2;
