# Attacks and balance

Everything a designer may want to change is data in `src/config/`:

| File | What is there |
|---|---|
| `game.ts` | handling, player HP, revive, boss HP, network rates, **the difficulty curve** (`DIFFICULTY`) |
| `modules.ts` | every attack module: cost, compatibility groups, knob ranges |
| `bosses.ts` | movesets: uniques, shared modules with their own knobs, movement style |
| `skins.ts` | virus skins: all free, duplicates allowed; the drawing with the same id is in `src/render/paper/virus.ts` |
| `upgrades.ts`, `bossText.ts`, `palette.ts` | upgrades and abilities, names and jokes, colours |
| `drafts.ts` | candidate attacks: not in the game, see "Candidates" below |

**The tier changes only two things about attacks: tempo and budget.** In a moveset a knob is
`[slow, fast]` (tempo: speeds, pauses, warning times; the list is `TEMPO` in `attacks/engine.ts`, a test guards it), a plain number,
`{ size: [back, normal, heavy] }` or `{ pick: [...] }`. How many, how wide and how long never depend on the tier: edit those numbers directly.
What flies and travels (`v`, `acc`: the list `SPEED`) gains speed 1.5 times slower than the rest of the tempo (`DIFFICULTY.speedScale`):
half-way through the tempo a warning is half-way to its fast end, a bullet a third of the way.

**Sizes and the budget.** Every cast is *back* (costs 1), *normal* (2) or *heavy* (3). The budget (`DIFFICULTY.budgets`) is 3 on the
first tier and 4 from the second on, the same in all three phases. So the combinations are: normal + back or one heavy; and from tier 2
heavy + back, normal + normal, normal + two backs. A back attack never runs alone, a boss's unique attack is never a back one. Attacks
that share an `excl` group never overlap. `sizes` in `modules.ts` (or on a move) says which sizes an attack comes in.

**`DIFFICULTY.window(tier)` is the main dial of difficulty, and a smooth one:** an attack holds its budget for (length - `free`) x `mul` + `shift`
seconds. x1 +0 is exactly its time on the screen; more is rest after it, less lets the next one in early, on top of the budget. The tiers turn
`mul`: x1.2 on tier 1, divided by 1.08 for every boss killed (x0.95 on tier 4, x0.70 on tier 8, x0.51 on tier 12); the shift is always +0.2 s.
Never less than 0.4 of the length (`windowMin`: the tiers reach it on tier 16). `free` (module or move, default 0) corrects one attack. Attacks of one `excl` group never
share the screen, however early the budget is back.

Why the multiplier and not the shift (the author's call after playing both): a shift in seconds takes the same from a 2 s attack and from a
20 s one, so on a high tier the short ones stack on each other. A multiplier takes from the long ones, and their last third is leftovers
flying out of the arena. The exception is `steady: true` in `modules.ts`: an attack that is as dangerous in its last second as in its first
(a zone around the boss, turning beams, gravity) never gives its place back early, a multiplier below 1 does not touch it.

For this the length (`dur`) has to be honest: the moment the last shape is gone, not an upper estimate. A test guards the long ones.

**Attacks aimed at players.** Every player in turn, `stagger` (1/3 s) apart, in a random order (`everyone`: sniper); a fixed number for the
whole team, shared evenly (`share`: mark, vise; missiles, stalkers and worms the same way, and every second stalker is faster); or one
player for the whole cast (`chase`: select, cone). What grows out of the boss stays attached to it while it moves (sniper, star, beams).

**House rules for sizes** (from the author's ratings; apply them to new attacks too):

- back / normal / heavy = 1 / 2 / 3 waves, strikes or shots (2 / 4 / 6 for walls). Heavy is roughly what normal used to feel like.
  Not for everything: where the spam is the point it stays (Select & Delete: 3 / 5 / 7).
- A size is how much and how dense, never how fast it strikes and not how thick (Comb: the pitch of the strips; Bullet Rain: how many, one radius).
- The default pair of sizes (the author, 18.12.2026). An attack of a few small things (bullets, mines, a trail, one chaser) is back and
  normal only. A massive one that takes most of the screen or blocks the way (walls, zones, grids) is normal and heavy only. Exceptions
  are fine, the ones already set by the author stay. In the game since 19.12.2026: no heavy `stream`, Zip Bomb, Planted Nodes,
  Orbit Blade, Boomerangs, Bouncers; no back Walls, `grid`, Front Cone, Freezing Cut, Rotating Beams, Pistons, Tidal Wave, Comb,
  Conveyor. Left with all three by the author: Bullet Rain, Ring Wave, Beam Star, Select & Delete.
- Sizes must differ in what one frame shows (how dense, how wide), not only in how many times the attack repeats: repeats alone read as
  "three sizes, no difference".
- An attack that is in the way more than it threatens has no heavy size (Pop-ups).
- Lines and waves have one thickness for all sizes; the count makes the difference. Zones grow a little.
- Pauses: x1.3 back, x1.15 normal, x1 heavy (`pace`).
- Gaps in lying walls are wider than in upright ones by the arena's proportions.
- Direction variants, the `ways` knob (`WAYS` in `game.ts`): 1 everything from one side, 2 two opposite sides, 3 two perpendicular sides,
  4 every object from a random side. One side is the easiest, so each next one is weaker in something else, on one scale: 1 / 0.8 / 0.8 / 0.7.
  Attacks of many objects keep that share of them (Bullet Rain: bullets, Comb: strips). Walls with openings widen the openings by the
  same share of their `anyGap` instead: with random sides by a third of a size step on normal and half a step on heavy, with two sides
  by two thirds of that (Walls, Tidal Wave, Conveyor, Tokens, Ring Wave). The numbers in config belong to the variant the game uses
  (Bullet Rain, Tidal Wave, Conveyor, Tokens: two sides; Comb, Ring Wave, Walls: one), the others are scaled from it in the module.
- A strike is a moment (`STRIKE` in `game.ts`): the big flashes (Comb, the grid, Beam Star, Freezing Cut, Front Cone, Rearrange) are
  dangerous for 0.05 s, and every sheet that struck is gone 0.05 s later. A slow frame cannot skip such a strike: the client also looks
  at the moments between two frames. Full-screen attacks differ by coverage, not by radius.
- A boss's own attack is never cast in the back size, unless it is made to be a background (`back: true` on the move: Tether,
  Split View, Autocomplete, Process Queue, Toolbars).
- What only gets in the way never hurts: Pop-ups land as a dashed outline and are solid, nothing more.
- Numbers do not depend on the size of the team; per-player attacks say so above. An attack must be able to hit in solo: a zone under the car,
  which the car simply leaves, is not an attack. Aimed zones land where the car is going to be (`lead` as a share of the warning time).
- Gravity is an acceleration, not a carry (`GRAVITY` in `game.ts`): the drift builds up, is a little stronger near the centre and fades when the pull is gone.

**Shared and unique.** Each boss has 3 unique attacks and 6-8 picks from 30 shared modules, re-tuned with knobs (Ring Wave is used by 10
bosses out of 12).

**Design rule: big and slow beats small and fast.** Show a maze early and let the player plan the line through it.

**To add an attack:** `define('name', { make })` in `src/attacks/modules/`, its knobs in `config/modules.ts`, then use it in a boss.

## Candidates

New attacks and variations are tried apart from the game. Direction variants of the shared attacks are one family under the heading
«Направления» (`src/attacks/drafts/ways.ts`). `/?lab=1&drafts=1` opens the lab with candidates only (`src/config/drafts.ts`,
one file per boss in `src/attacks/drafts/`, described in `docs/drafts/<boss>.md`, for Claude `claude-boss.md`: a `claude.md` would be read as instructions): *new* ones are modules of their own, *variations* are
an existing module with other knobs or a copy of its code with one thing changed. Their code is loaded only in that mode and by
`test/drafts.test.ts`. The author's marks decide; a candidate that passes is moved into `modules.ts` and `bosses.ts` by hand.

The plan for the pools (the author, 18.12.2026): how many bosses use an attack depends on how special it is. Plain ones up to 10 bosses,
unusual ones 3, great ones 2, and every boss has three attacks nobody else has. A unique attack gives something no shared one does.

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

## Statistics from real games

Every boss fight played on the deployed site sends one record: every appearance of an attack with the moments it took and gave
back its budget, every HP loss of every player with the attack that caused it, and the boss HP every second (`src/sim/record.ts`,
format version `RECORD_V`). Guests send their HP losses to the host once a second, the host sends the record when the fight ends,
or when it leaves. Failed connections are sent too (`netfails`). It goes to the worker (`POST /stats`) and is stored as sent in
the D1 database `wakc-stats`, one row per fight; no names and no addresses. Nothing is sent when `VITE_STATS_URL` is empty
(the dev server by default).

The SQL views in `worker/migrations/` flatten it. Per appearance of an attack (`cast_stats`):

- `direct`: HP this attack itself took from the players; `blocked`: what shields took from it.
- `during`: HP lost to anything while it held budget, `[t0, tFree)`. Overlapping attacks share it, so it never adds up across attacks.
- `dealt`: boss HP the team took in that time. `held`: seconds of budget. Budget may outlast the attack on the screen (`DIFFICULTY.window`).

`by_size` and `by_attack` divide by the number of appearances; `direct_per_player` divides by the players alive at each one.
Both count only real players: no bots, god mode, forced boss or tier, no tabs of one browser (`real_casts`).

Locally, with the noise shown: `node tools/stats.mjs pull` downloads every record into `feedback/stats/records.json` (not in git),
`node tools/stats.mjs` prints the report; `--tier`, `--to`, `--build`, `--file` narrow it, `feedback/stats-<date>.json` are kept copies.

- How far players get by tier, team and boss, and the tier curve: what a budget point takes on each tier. That curve is the norm.
  Bosses are not levelled out: a strong boss is strong because of its attacks (the author, 19.12.2026).
- Every attack: HP it takes itself per budget point against the norm of its tier (index 1 = worth its price), the 80 % range that
  number could really be in, and `side`: how sure it is that the truth is on that side of 1. The author's rule for the first fixes:
  change an attack when `side` is over a threshold. The report says how many attacks each threshold picks and how many would pass
  by chance alone: under 90 % it is mostly chance.
- The same against the tier curve for everything that happens while the attack holds budget (HP lost to anything, boss damage dealt):
  denser, and it sees attacks that hurt through others (Gravity), but it is blurred by the attacks next to it.
- What is on the screen together: 3+1, 2+2, 2+1+1.

```sh
cd worker
npm run stats -- "SELECT * FROM by_size"
npm run stats -- "SELECT * FROM by_attack"
npm run stats -- "SELECT tier, size, COUNT(*), AVG(direct) FROM real_casts GROUP BY tier, size"
npm run stats -- "SELECT path, COUNT(*), AVG(ms) FROM net GROUP BY path"     # how many go through TURN
npm run stats -- "SELECT why, COUNT(*) FROM netfails GROUP BY why"
```

Example: heavy Walls appeared 10 times, took 180 HP directly (`direct_per_cast` 18) and players lost 420 HP while they held
budget (`during_per_cast` 42): 24 of those 42 came from the attacks next to them or the window edge.

A new column: add it to the record, bump `RECORD_V` and add it to the views in a new migration (`npx wrangler d1 migrations
create wakc-stats <name>`, then `npx wrangler d1 migrations apply wakc-stats --remote`). Old rows keep their own `v`.
