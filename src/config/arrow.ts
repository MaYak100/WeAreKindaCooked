/**
 * The white arrow that marks your own virus, chosen in the settings (`localStorage` key `wakc-arrow`):
 * `look` ahead of the nose, `move` where the car really goes (they part in a drift), `above` over the virus, pointing down at it.
 */
export type ArrowMode = 'look' | 'move' | 'above';
export const ARROWS: ArrowMode[] = ['look', 'move', 'above'];
export const ARROW_KEY = 'wakc-arrow';
/** The arrow as it was saved, or the default. */
export const savedArrow = (raw: string | null): ArrowMode => (ARROWS.includes(raw as ArrowMode) ? (raw as ArrowMode) : 'look');
