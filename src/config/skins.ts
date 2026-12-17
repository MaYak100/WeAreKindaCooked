/**
 * Virus skins. Everything is free for now: any player may wear any skin in any colour, duplicates included.
 * To add one: a line here and a drawing with the same id in src/render/paper/virus.ts (the compiler asks for it).
 * The id travels over the network and is kept in the profile: do not rename it.
 */
export const SKINS = [
  { id: 'mace', name: 'Mace' },
  { id: 'club', name: 'Daisy' },
  { id: 'cog', name: 'Cog' },
  { id: 'scallop', name: 'Cookie' },
  { id: 'sun', name: 'Star' },
] as const;
export type SkinId = (typeof SKINS)[number]['id'];
export const SKIN_DEFAULT: SkinId = 'mace';
/** Whatever came from the network, the URL or an old profile becomes a skin that exists. */
export const skinOf = (v: unknown): SkinId => SKINS.find((s) => s.id === v)?.id ?? SKIN_DEFAULT;
