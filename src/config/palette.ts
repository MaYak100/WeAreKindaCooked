/**
 * The whole game uses this palette. See styles/STYLE.md.
 * Rule: the HAZARD family is reserved for things that hurt. Nothing friendly may use it.
 */
export const PAL = {
  // desktop wallpaper: layered sheets
  desk0: 0x150f45,
  desk1: 0x2a1c86,
  desk2: 0x2f4deb,
  desk3: 0x6a46ff,
  desk4: 0xb49bff,
  // arena: a calm dark sheet
  ink0: 0x0f0c24,
  ink1: 0x1b1836,
  ink2: 0x252148,
  ink3: 0x3a3568,
  // window frame and UI paper
  frame: 0xeeebf8,
  frameLo: 0xcfc9e6,
  white: 0xffffff,
  grey: 0x8e88b3,
  text: 0x120e2c,
  // UI accents (never danger)
  accent: 0x6a46ff,
  yellow: 0xffd23c,
  mint: 0x3cf0b2,
  sky: 0x4cb4ff,
  lilac: 0xc9bcff,
  good: 0x10a37f,
  // hazards (reserved!)
  hazDeep: 0x5e1233,
  hazDim: 0xa81d40,
  haz: 0xf2304a,
  hazHi: 0xff6a66,
  hazHot: 0xffd9d0,
} as const;

/** Player colours. Never reds, pinks or oranges: those mean danger. */
export const PLAYER_COLORS = [
  { name: 'yolk', main: 0xffd23c, dark: 0xe0a310, light: 0xfff0b0 },
  { name: 'mint', main: 0x3cf0b2, dark: 0x14b886, light: 0xc4ffe9 },
  { name: 'sky', main: 0x4cb4ff, dark: 0x1f7fd6, light: 0xc8e8ff },
  { name: 'lilac', main: 0xb79cff, dark: 0x8561e6, light: 0xe8deff },
  { name: 'snow', main: 0xe6ebf7, dark: 0xa9b4d0, light: 0xffffff },
  { name: 'lime', main: 0xb6ea3e, dark: 0x82b316, light: 0xe9ffb0 },
] as const;

export const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
