# Attacks and balance

Everything a designer may want to change is data in `src/config/`:

| File | What is there |
|---|---|
| `game.ts` | handling, player HP, revive, boss HP, network rates, **the difficulty curve** (`DIFFICULTY`) |
| `modules.ts` | every attack module: cost, compatibility groups, knob ranges |
| `bosses.ts` | movesets: uniques, shared modules with their own knobs, movement style |
| `skins.ts` | virus skins: all free, duplicates allowed; the drawing with the same id is in `src/render/paper/virus.ts` |
| `upgrades.ts`, `bossText.ts`, `palette.ts` | upgrades and abilities, names and jokes, colours |

**The tier changes only two things about attacks: tempo and budget.** In a moveset a knob is
`[slow, fast]` (tempo: speeds, pauses, warning times; the list is `TEMPO` in `attacks/engine.ts`, a test guards it), a plain number,
`{ size: [back, normal, heavy] }` or `{ pick: [...] }`. How many, how wide and how long never depend on the tier: edit those numbers directly.

**Sizes and the budget.** Every cast is *back* (costs 1), *normal* (2) or *heavy* (3). The budget (`DIFFICULTY.budgets`) is 3 on the
first tier and 4 from the second on, the same in all three phases. So the combinations are: normal + back or one heavy; and from tier 2
heavy + back, normal + normal, normal + two backs. A back attack never runs alone, a boss's unique attack is never a back one. Attacks
that share an `excl` group never overlap. `sizes` in `modules.ts` (or on a move) says which sizes an attack comes in.

**`DIFFICULTY.window(tier)` is the main dial of difficulty, and a smooth one:** an attack holds its budget for (length - `free`) x `mul` + `shift`
seconds. x1 +0 is exactly its time on the screen; more is rest after it, less lets the next one in early, on top of the budget. Now `mul` is 1
and the shift goes from +1.6 s on tier 1 through 0 on tier 9 to -0.6 s from tier 12. Never less than half of the length (`windowMin`).
`free` (module or move, default 0) corrects one attack. Attacks of one `excl` group never share the screen, however early the budget is back.

Why the shift and not the multiplier: attacks last from 1.3 s (Mark) to 30 s (Tokens), so x1.2 is 0.3 s of rest after one and 6 s after the
other. With the same average density on tier 4 (3.1 of 4) the longest empty screen is 5.0 s with x1.2 and 1.6 s with +1.6 s; the old x1.4 of
tier 1 left up to 13 s. Both dials stay, so this can be checked by playing.

For this the length (`dur`) has to be honest: the moment the last shape is gone, not an upper estimate. A test guards the long ones.

**Attacks aimed at players.** Either every player in turn, `stagger` (1/3 s) apart, in a random order (`everyone`: sniper, mark, vise), or one
player for the whole cast (`chase`: select, cone). Missiles are counted for the team and shared evenly. What grows out of the boss stays attached to it while it moves (sniper, star, beams).

**House rules for sizes** (from the author's ratings; apply them to new attacks too):

- back / normal / heavy = 1 / 2 / 3 waves, strikes or shots (2 / 4 / 6 for walls and pop-ups). Heavy is roughly what normal used to feel like.
- Lines and waves have one thickness for all sizes; the count makes the difference. Bullets and zones grow a little.
- Pauses: x1.3 back, x1.15 normal, x1 heavy (`pace`).
- Gaps in lying walls are wider than in upright ones by the arena's proportions.
- A sheet that struck is gone in 0.15 s. Full-screen attacks differ by coverage, not by radius.
- Numbers do not depend on the size of the team; per-player attacks say so above.

**Shared and unique.** Each boss has 3 unique attacks and 6-8 picks from 30 shared modules, re-tuned with knobs (Ring Wave is used by 10
bosses out of 12).

**Design rule: big and slow beats small and fast.** Show a maze early and let the player plan the line through it.

**To add an attack:** `define('name', { make })` in `src/attacks/modules/`, its knobs in `config/modules.ts`, then use it in a boss.

## Attack lab

Press *Разбор атак* in the menu (or open `/?lab=1`). It plays every attack of every boss in a loop, one after another, at the
strength of a chosen tier. You cannot die; hits are counted. Two marks per attack: difficulty (1-5) and the attack itself
(*редизайн* to *отлично*), plus a note (the game pauses while you type). *Отдельно* plays it alone; *Как в бою* is a real fight from phase 1 to 3 (the boss loses HP, then it starts again)
against a boss that always keeps the rated attack in the chosen size on the screen. A sound and a green slip mark the moment when the
attack gives its budget back.

The dials under the budget bar work while the fight runs: *Сдвиг* (minus and equals keys) and *Множитель* (9 and 0) for all attacks of the
tier, *Только эта атака* (comma and full stop) is `free`. The line below them says what it means for the attack on the screen, the line of
numbers shows the share of time without a live danger and with more than the budget on the screen. Positions are kept per tier, every mark
remembers the position it was made at; *как в игре* goes back to the config.

Marks are
kept per mode, tier and size (`marks["layered-4-back"]`), because an attack may be dull alone and great as a layer. A shared attack is
one entry (30 shared + 36 unique), its versions for other bosses are switched with B. The *в игру* ticks (`sizes`), the correction
(`free`) and the dials (`windows`) are only saved there: carry them over into `modules.ts` and `game.ts` by hand. With the dev server running everything is saved to `feedback/attacks.json`; on a deployed build it stays in the browser.
*Скопировать новое* puts on the clipboard everything that changed since the last copy (`sent` in the file keeps track). `node tools/lab.mjs`
checks the lab itself and saves nothing to the file.

The author's notes word for word and what was changed after each batch are in `feedback/history.md`: add every new batch there.

## Balance tools

Two tools show what a change does, both run the real game code without a browser:

```sh
npm run sim -- --tier 5 --players 3 --runs 8          # bots fight every boss: win rate, length, damage per attack
npm run sim -- --tier 1 --players 2 --laps             # the same, but the bots circle the boss
npm run solve -- --boss --only defender --i 0.1,0.7,1.1  # searches all trajectories: can the attack be dodged at all?
npm run solve -- --fight --tiers 3,8                   # whole fights with layering: hits that cannot be avoided
```

The author balances by hand in the lab: do not run long `solve` or `sim` sweeps unless asked, they take many minutes.

What `solve` is for: changing a gap, a speed or a telegraph (`--size heavy` checks the big versions). `100%` means a clean line exists from every tested start; a small `w`
means that line is narrow.
