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

/**
 * Player colours. Never reds, pinks or oranges: those mean danger. The place in the list travels over the network and is kept in the profile,
 * the name in the wallet: add new ones at the end, never reorder or rename. The new ones were picked in OKLCH, dark is 0.13 lower.
 */
export const PLAYER_COLORS = [
  { name: 'yolk', main: 0xffd23c, dark: 0xe0a310, light: 0xfff0b0 },
  { name: 'mint', main: 0x3cf0b2, dark: 0x14b886, light: 0xc4ffe9 },
  { name: 'sky', main: 0x4cb4ff, dark: 0x1f7fd6, light: 0xc8e8ff },
  { name: 'lilac', main: 0xb79cff, dark: 0x8561e6, light: 0xe8deff },
  { name: 'snow', main: 0xe6ebf7, dark: 0xa9b4d0, light: 0xffffff },
  { name: 'lime', main: 0xb6ea3e, dark: 0x82b316, light: 0xe9ffb0 },
  { name: 'lemon', main: 0xf9f258, dark: 0xcec716, light: 0xf7f6ba },
  { name: 'butter', main: 0xfaedaa, dark: 0xd1c277, light: 0xf8f3d6 },
  { name: 'honey', main: 0xe2aa2f, dark: 0xb3830d, light: 0xfeeccd },
  { name: 'cream', main: 0xf8eed5, dark: 0xd0c3a2, light: 0xf6f2e6 },
  { name: 'sand', main: 0xd9c59b, dark: 0xb39b6a, light: 0xfaf1de },
  { name: 'khaki', main: 0xa7a169, dark: 0x827938, light: 0xdbd9c0 },
  { name: 'pear', main: 0xd9eb58, dark: 0xb0c10c, light: 0xeff9be },
  { name: 'pistachio', main: 0xcceba7, dark: 0xa0c176, light: 0xe9f8d9 },
  { name: 'avocado', main: 0x8aa536, dark: 0x657d04, light: 0xcad8aa },
  { name: 'moss', main: 0x617c3d, dark: 0x3c5705, light: 0xa0ad91 },
  { name: 'apple', main: 0x76da4e, dark: 0x4ab00b, light: 0xd9ffcc },
  { name: 'grass', main: 0x42b347, dark: 0x078a1c, light: 0xb1dfb0 },
  { name: 'sage', main: 0xa5c4aa, dark: 0x779d7e, light: 0xe8f6ea },
  { name: 'emerald', main: 0x169f65, dark: 0x087347, light: 0x9ccbae },
  { name: 'seafoam', main: 0xb4f5db, dark: 0x81cdb0, light: 0xddfaed },
  { name: 'jade', main: 0x4ec2a2, dark: 0x12997b, light: 0xc3f0e1 },
  { name: 'turquoise', main: 0x34e3d7, dark: 0x15b6ac, light: 0xc7fff9 },
  { name: 'teal', main: 0x109392, dark: 0x016968, light: 0x97c1c0 },
  { name: 'ice', main: 0xc2f2f8, dark: 0x8ecad1, light: 0xe1f7f9 },
  { name: 'lagoon', main: 0x1cb7d8, dark: 0x068ca7, light: 0xb5e8f7 },
  { name: 'petrol', main: 0x166673, dark: 0x00404a, light: 0x78959b },
  { name: 'powder', main: 0xaedbfb, dark: 0x7eb2d7, light: 0xe6f4ff },
  { name: 'azure', main: 0x1a91fb, dark: 0x066abd, light: 0xa0cbfd },
  { name: 'cornflower', main: 0x7b9ef3, dark: 0x5275ce, light: 0xcbdbfd },
  { name: 'cobalt', main: 0x205bdf, dark: 0x0033ac, light: 0x7f9eda },
  { name: 'denim', main: 0x4971a2, dark: 0x1f4b80, light: 0x94a6be },
  { name: 'midnight', main: 0x2f3b7c, dark: 0x12145a, light: 0x6a7392 },
  { name: 'periwinkle', main: 0xadb5f7, dark: 0x848bd3, light: 0xeff1ff },
  { name: 'lavender', main: 0xe2d3f9, dark: 0xb9a7d5, light: 0xf4effe },
  { name: 'iris', main: 0x7458f6, dark: 0x5421cf, light: 0xaaa8ef },
  { name: 'grape', main: 0x733ab9, dark: 0x50038f, light: 0x9d89c2 },
  { name: 'silver', main: 0xacb1bb, dark: 0x81899a, light: 0xe9ebf0 },
  { name: 'slate', main: 0x6c788d, dark: 0x44536d, light: 0xa9aeb8 },
  { name: 'graphite', main: 0x3c3f4b, dark: 0x1b1e2e, light: 0x707177 },
] as const;

export const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
