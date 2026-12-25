# Art direction: cut paper

One idea, followed everywhere: **everything is cut out of coloured paper and laid on a desktop.** When in doubt, choose the simpler option.

Base reference: `styles/b-cutout-glow.html` (window, desktop around it and bosses were approved). These rules override it where they differ.

## Material
- Flat matte colour. Straight scissor cuts or clean curves, no wobble, no sketchy lines.
- Depth comes only from a **hard offset shadow** (down-right, no blur) and from stacking sheets.
- Living things (bosses, viruses, UI slips) are stickers: white border around the shape. Nothing else has a white border.
- At most 2-3 tones per object. One darker sheet instead of gradients (the Gemini icon may keep its gradient).

The one exception: what a **real monitor or terminal** shows (the intro) is drawn like real Windows, with soft shadows and system fonts.
Everything around it stays paper.

## Not allowed
- Neon, glow, bloom, light spots, chromatic glitch, scan lines, grain on top of the picture, glassy highlights.
- Confetti. Scraps of paper appear only when something is really torn: a hit, a death, a boss defeat. Few and big.
- Comic speed lines, stars, onomatopoeia, taped notes as decoration, jokes written on the background.
- Pixel fonts, outlined fonts, more than one font family. The family is **Rubik** (500, 700, 900 italic for display).

## Danger = red paper
- One family (`PAL.haz*`), used for nothing else. Not in the logo, not in buttons.
- **Every attack is an area, never a line.** A laser is a wide strip, a ring is a wave with width.
- Telegraph: the exact area in a thin dark-red tint with a dashed *cut line* around it ("cut here"); a darker sheet grows inside and fills it at the strike.
- Strike: the area becomes a solid red sheet with a pale edge and a hard shadow, at once. No explosion, no rays.
- End: the sheet is gone quickly (about 0.15 s).
- Zones that drain HP are hatched red paper.
- Safe borders (islands, leash) are white cut lines.

## Viruses
A simple round paper cut with blunt receptors, flat, 2 tones, white sticker border, and two simple eyes at the front edge.
Cute through simplicity: no eyebrows, teeth, gloss, 3D shading. Seen from above: the whole virus turns to its heading, body and eyes together (no rolling: direction must be obvious). Readable at 35 CSS px.
Skins change only the silhouette and the second tone; the colour stays the player's, so a new skin must work in all of them. A skin is schematic: a thing one can name with one drawing inside, no animals, no empty squares, and it must show where its front is.
Eyes are one layer over any skin; plain ink eyes turn white on a dark colour. Viruses outside the arena stand nose down.
A finished lap around the boss: one small ring of the player's colour, once. Nothing while circling, no shake, no scraps: several players may circle all the time.
Own virus only: a flat white arrow (settings) and, with an ability, a yellow gear under it when ready, a thin white ring while it recharges.
Low HP: the same damage as the bosses, a corner at the back cut away and folded over. The eyes stay whole.

## Bosses
The real app icon as a sticker, no faces. Life comes from motion: float, tilt, the inner sign turns. Damage: first a folded corner, then snapped in two along one
big diagonal kink (straight cuts, the same white rim along the cut; `snap` in `bosses.ts` turns it where it would run along a ray or an arm).
The white and the pale back of a sticker end inside its ink hairline: over it they stick out of the outline (`?s=cuts` in the paper preview).
Arrival: a white strip across the arena, the backing sheet of the sticker, with the icon where the boss will stand. The strip is pulled away with a hole of the icon's shape and the boss stays. Defeat: the two halves fly into the Recycle Bin on the desktop, and the bin fills up over the run.
The title bar of the window shows the process name (`chat.exe`), the human name is on the strip. The floor carries the boss's silhouette, barely visible.

## Award tags (summary, 2+ players)
A small sticker that barely hangs on one pin: a drawn pictogram in 2 tones, no text, its own paper colour, never red. Absolute is gold: one flat yellow and one darker tone. Name and description only on hover.

## Colours
Night-blue and violet paper for the world, an off-white window frame, saturated player colours, red only for danger. `src/config/palette.ts` is the source.
