/**
 * What a player's virus is made of: a shape (skin), a colour (an index into PLAYER_COLORS) and eyes. Any of them goes with any other.
 * To add one: a line here and a drawing with the same id in src/render/paper (the compiler asks for it).
 * The ids travel over the network and are kept in the profile and the wallet: do not rename them. What is free and what is found: shop.ts.
 */
export const SKINS = [
  { id: 'mace', name: 'Mace' },
  { id: 'club', name: 'Daisy' },
  { id: 'cog', name: 'Cog' },
  { id: 'scallop', name: 'Cookie' },
  { id: 'sun', name: 'Star' },
  { id: 'crystal', name: 'Crystal' },
  { id: 'amoeba', name: 'Amoeba' },
  { id: 'ghost', name: 'Ghost' },
  { id: 'manta', name: 'Manta' },
  { id: 'saw', name: 'Saw' },
  { id: 'floppy', name: 'Floppy' },
  { id: 'clover', name: 'Clover' },
  { id: 'donut', name: 'Donut' },
  { id: 'nova', name: 'Nova' },
  { id: 'compass', name: 'Compass' },
  { id: 'burst', name: 'Burst' },
  { id: 'pinwheel', name: 'Pinwheel' },
  { id: 'key', name: 'Key' },
  { id: 'chip', name: 'Chip' },
  { id: 'dpad', name: 'D-pad' },
  { id: 'capsid', name: 'Capsid' },
] as const;
export type SkinId = (typeof SKINS)[number]['id'];
export const SKIN_DEFAULT: SkinId = 'mace';

export const EYES = [
  { id: 'ink', name: 'Ink' },
  { id: 'white', name: 'White' },
  { id: 'sparkle', name: 'Sparkle' },
  { id: 'sleepy', name: 'Sleepy' },
  { id: 'sly', name: 'Sly' },
  { id: 'derp', name: 'Derp' },
  { id: 'cyclops', name: 'Cyclops' },
  { id: 'trio', name: 'Trio' },
  { id: 'pixel', name: 'Pixel' },
  { id: 'dizzy', name: 'Dizzy' },
  { id: 'visor', name: 'Visor' },
  { id: 'glasses', name: 'Glasses' },
] as const;
export type EyesId = (typeof EYES)[number]['id'];
export const EYES_DEFAULT: EyesId = 'ink';

export interface Look { /** Index into PLAYER_COLORS. */ color: number; skin: SkinId; eyes: EyesId }

/** Whatever came from the network, the URL or an old profile becomes something that exists. */
export const skinOf = (v: unknown): SkinId => SKINS.find((s) => s.id === v)?.id ?? SKIN_DEFAULT;
export const eyesOf = (v: unknown): EyesId => EYES.find((s) => s.id === v)?.id ?? EYES_DEFAULT;
export const sameLook = (a: Look, b: Look) => a.color === b.color && a.skin === b.skin && a.eyes === b.eyes;
