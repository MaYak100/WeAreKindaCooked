import type { BossId } from '../../core/types';

/**
 * A cut-out drawn with Canvas 2D in GAME UNITS: origin in its centre, x right, y down, smooth vector drawing.
 * The renderer rasterises it once at high resolution, so `draw` may be slow but must be deterministic.
 * Do not draw the offset shadow: the renderer adds it from the silhouette.
 */
export interface Piece { w: number; h: number; draw(c: CanvasRenderingContext2D): void }

/** Boss sticker size in game units, white border included (some shapes may be narrower). */
export const BOSS_SIZE = 50;

export interface BossPieces {
  /** The sticker without its moving inner sign. */ body: Piece;
  /** The part that turns or pulses on its own (knot, arrows, rays...). Drawn above the body. */ glyph?: Piece;
  /** Turning speed of the glyph, rad/s. 0 = it only pulses. */ spin: number;
  /** Phase 2: the body with one corner cut away, and the folded-over flap drawn above everything. */
  worn: Piece; fold: Piece;
  /** Phase 3: snapped in two along one big kink, glyph baked in. Put at the same origin they form the whole icon. */
  torn: [Piece, Piece];
  /** Unit vector from the first half to the second: across the cut, the way they go apart. */ apart: { x: number; y: number };
  /** Main colour, for scraps and UI. */ accent: number;
}
export type BossArt = Record<BossId, BossPieces>;

/** Virus size in game units, white border included. */
export const VIRUS_SIZE = 19;
export interface VirusPieces {
  /** Round and nearly symmetric. Body and eyes are turned together to the heading; as drawn, the front is up. */ body: Piece;
  /** Low HP, the bosses' "first a folded corner": the body with its back-right corner cut away, and that corner folded over it. */
  worn: Piece; fold: Piece;
  /** Both eyes. The renderer puts them near the front edge. */
  eyes: Piece; blink: Piece; hurt: Piece;
  /** The virus cut into 10-14 scraps; x, y = where each scrap sits in the whole virus. */
  scraps: { piece: Piece; x: number; y: number }[];
}
