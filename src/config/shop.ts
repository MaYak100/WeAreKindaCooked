import { PLAYER_COLORS } from './palette';
import { EYES, SKINS } from './skins';

/**
 * The wardrobe and its scripts. Nothing is sold by name: an archive holds a random thing of its own kind that the player does not have yet.
 * Things are kept in the wallet by id (a colour by its name), see src/app/wallet.ts.
 */
export const KINDS = ['skin', 'color', 'eyes'] as const;
export type Kind = (typeof KINDS)[number];

/** Scripts for one archive. */
export const PRICE: Record<Kind, number> = { skin: 20, color: 10, eyes: 20 };

/** What everybody has from the start. */
export const STARTER: Record<Kind, readonly string[]> = { skin: ['mace', 'club', 'cog', 'scallop'], color: ['yolk', 'mint', 'sky', 'lilac'], eyes: ['ink', 'white'] };
/** Was free before the wardrobe came: whoever played then keeps it. */
export const VETERAN: Record<Kind, readonly string[]> = { skin: ['sun'], color: ['snow', 'lime'], eyes: [] };

const ids = { skin: SKINS.map((s) => s.id as string), color: PLAYER_COLORS.map((c) => c.name as string), eyes: EYES.map((e) => e.id as string) };
/** Everything there is, what is free first. */
export const CATALOG = Object.fromEntries(KINDS.map((k) => [k, [...STARTER[k], ...ids[k].filter((id) => !STARTER[k].includes(id))]])) as Record<Kind, string[]>;

/** For a deleted boss of tier N: 2 + 2^(N-1), so 3, 4, 6, 10, 18... No ceiling: the bosses are the ceiling. */
export const bossScripts = (tier: number) => 2 + 2 ** (Math.max(1, Math.round(tier) || 1) - 1);
/** For every friend you put back together. */
export const REVIVE_SCRIPTS = 1;
