# Attacks and balance

Everything a designer may want to change is data in `src/config/`:

| File | What is there |
|---|---|
| `game.ts` | handling, player HP, revive, boss HP, network rates, **the difficulty curve** (`DIFFICULTY`) |
| `modules.ts` | every attack module: cost, compatibility groups, knob ranges |
| `bosses.ts` | movesets: the boss's own attacks (`own`, weight `OWN`), shared modules with their own knobs, movement style |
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
- Gaps in lying walls are wider than in upright ones, but only by 0.7 of the arena's proportions (`LYING` in `game.ts`): x1.54, not
  x1.78. The mean of the two stays where the full proportion had it, so a `gap` in config is not a number on the screen: an upright wall
  opens x1.09 of it, a lying one x1.69 (Walls normal, `gap` 78: 85 and 132 px). One helper for all of them: `wide` in `attacks/util.ts`.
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
  Split View, Tug of War, Autocomplete, Process Queue, Pipeline, Toolbars, Free Gift, Drive Wiper, Restarting, Downloading and
  others; Empty Bin, Honeypot and Lag are backgrounds only).
- What only gets in the way never hurts: Pop-ups land as a dashed outline and are solid, nothing more.
- Numbers do not depend on the size of the team; per-player attacks say so above. An attack must be able to hit in solo: a zone under the car,
  which the car simply leaves, is not an attack. Aimed zones land where the car is going to be (`lead` as a share of the warning time).
- Gravity is an acceleration, not a carry (`GRAVITY` in `game.ts`): a car gathers its drift and lets go of it little by little.
- A gravity has a speed of its own, and an attack states that speed, never a bare force (`surge` in `attacks/util.ts`): it grows smoothly
  from zero to `g` / 1.4 px/s and is back at exactly zero before the gravity turns another way, 1.4 s each way (`GRAVITY.ramp`) unless
  the attack leaves it less. A car that has been in it drifts at exactly that speed; one that has just entered it, or left a wall, catches
  up in about 0.7 s. Example, Empty Bin on tier 1: `g` 63 means 45 px/s (the car drives 106); half of it 0.7 s after the bin goes live.
- A gravity that turns from one way to another also holds its top speed for a while (`GRAVITY.hold` 0.2 of its two ramps), so it is
  not always speeding up or slowing down: Gravity pulses are 1.2 times longer than their ramps, Empty Bin is live 3.3 s.
- What shows a gravity rides on that speed and has no motion of its own. One without a source (`wind`) is the same all over the arena
  and is shown by arrows, which float with the cars and stand still during the warning. One with a source (`pull`, `whirl`) is shown by
  rings, which move along the radius as fast as a car drifts at that distance: up to 1.6 times faster near the source, slower at the
  edge of the field; a field that turns (the vortex) shows arcs instead of whole rings.

**Shared and own.** Each boss has its own attacks (`own` in `bosses.ts`, names in `bossText.ts`; 4 to 6, Gemini also the Mirror mode)
and 6-8 picks from 30 shared modules, re-tuned with knobs (Ring Wave is used by 10 bosses out of 12). All the own attacks are in the pool
from the start. Together they weigh `(OWN.base + OWN.grow x casts since the last own one) x OWN.share`, split between them in proportion to
their `w`, so however many a boss has, they come as often together.

**Rare attacks.** `w` on a move is its relative chance: shared moves weigh it against each other, own ones share their weight by it.
`w: 1 / 3` makes an attack three times rarer than its neighbours (Event Horizon, Scroll). How often it really comes also depends on how
often it fits into the budget.

**Phases.** The fight opens with the first own attack in the list; every next phase (a third of the HP) with a random own attack, as
likely as its `w` says, but never the one cast last. It comes as big as the budget allows, and the phase call names it. Openings are
about half of all own casts, so they follow `w` too: a simulation of 160 fights gave Event Horizon and Scroll 0.31 and 0.40 of the
casts they get with `w: 1`.
Phases also raise the tempo (+0.06 intensity each) and the boss's speed, add music layers and wear the boss art. Mirror is not an attack:
from `BossDef.mirror` on, the whole Gemini fight is mirrored, and that phase call says Mirror.

**Faces.** A move may list `faces`: variations of it, one taken at random for every cast on top of its knobs (Mark & Sweep: a coin,
Suck, Push First, Pull First, Tremor, Tide, Close Range).

**Attacks that stay.** A module with `stays` remains on the screen until the players clear it (its `dur` is Infinity until then); for the
director it is gone `stays` seconds after its warning: it gives the budget back and blocks nothing (Bad Sectors and Locked File of Defrag:
a lap around them, counted like the lap around a fallen friend, clears them; the ring of dots lights from where the car came in, the way
it goes, one dot per 1/28 of the lap).

**Attacks that need company.** `team: true` in `modules.ts`: the director never casts it, nor opens a phase with it, while fewer than two
players are alive (Locked File: nobody could open the cage). An attack may also change with the team by itself: Lag follows every player
with one echo, a lone player with two.

**Darkness.** Restarting (`dark`) covers the whole arena, the boss and every danger included: only a light around every car shows
(46 px around yours, 34 around the others, times `light`: 1.7 as a background, 1.2 as a normal cast).

**Design rule: big and slow beats small and fast.** Show a maze early and let the player plan the line through it.

**To add an attack:** `define('name', { make })` in `src/attacks/modules/`, its knobs in `config/modules.ts`, then use it in a boss.

## Candidates

New attacks and variations are tried apart from the game. Direction variants of the shared attacks are one family under the heading
«Направления» (`src/attacks/drafts/ways.ts`). In the catalogue of the lab every boss has a page: its own attacks that are in the game,
then its new candidates, then the variations; families that belong to no boss lie with the shared attacks. Candidates live in `src/config/drafts.ts`,
one file per boss in `src/attacks/drafts/`, described in `docs/drafts/<boss>.md`, for Claude `claude-boss.md`: a `claude.md` would be read as instructions): *new* ones are modules of their own, *variations* are
an existing module with other knobs or a copy of its code with one thing changed. Their code is loaded only with the lab (`src/lab/items.ts`) and by
`test/drafts.test.ts`. The author's marks decide; a candidate that passes is moved into `modules.ts` and `bosses.ts` by hand.

The plan for the pools (the author, 18.12.2026): how many bosses use an attack depends on how special it is. Plain ones up to 10 bosses,
unusual ones 3, great ones 2, and every boss has at least three attacks nobody else has. A unique attack gives something no shared one does.

## Attack lab

The lab exists on the dev server only: a production build has neither the button nor the code of the lab and the candidates
(`import.meta.env.DEV` in `src/main.ts`). Press *Attack lab* in the menu (or open `/?lab=1`). It opens on the entry it was left on, with the
catalogue on the screen (`src/lab/catalog.ts`, key M, the game stands still while it is open): pages on the left (fights with bosses, shared
attacks, boss by boss), cards with a picture for everything that is not a variation, variations as a dense list under them, search over all
pages, filters *Без оценки* and *С заметкой*. A card carries the marks made where the lab stands now (mode, tier, size). The pictures are
not files: `src/lab/thumb.ts` plays the attack off the screen with the real host and client and draws its fullest moment, so a picture
cannot be older than the attack.

The lab plays the chosen attack in a loop at the
strength of a chosen tier; [ and ] go to the neighbours in the order of the catalogue. You cannot die; hits are counted. Two marks per attack: difficulty (1-5) and the attack itself
(*редизайн* to *отлично*), plus a note (the game pauses while you type). *Отдельно* plays it alone; *Как в бою* is a real fight from phase 1 to 3 (the boss loses HP, then it starts again)
against a boss that always keeps the rated attack in the chosen size on the screen. A sound and a green slip mark the moment when the
attack gives its budget back.

*Бои с боссами*, the first page of the catalogue (and the first card of every boss's page), is a whole fight with the chosen boss as it is in the game: the director picks the
attacks itself, nothing is held on the screen, the window and every number come from the config, the phases follow the boss's HP, and
the tier is any (minus and plus next to the four tier buttons). You still cannot die: the panel counts how many times HP ran out, how
many times the boss was deleted and how long the last time took, and which attacks hit most. A deleted boss comes again. Its marks are
kept per tier (`marks["fight-5"]` of the entry `fight/<boss>`). What it does not have: the upgrades a real run would have collected by
that tier.

The dials under the budget bar work while the fight runs: *Сдвиг* (minus and equals keys) and *Множитель* (9 and 0) for all attacks of the
tier, *Только эта атака* (comma and full stop) is `free`. The line below them says what it means for the attack on the screen, the line of
numbers shows the share of time without a live danger and with more than the budget on the screen. Positions are kept per tier, every mark
remembers the position it was made at; *как в игре* goes back to the config.

Marks are
kept per mode, tier and size (`marks["layered-4-back"]`), because an attack may be dull alone and great as a layer. A shared attack is
one entry (29 shared + 38 of the bosses' own), its versions for other bosses are switched with B. The *в игру* ticks (`sizes`), the correction
(`free`) and the dials (`windows`) are only saved there: carry them over into `modules.ts` and `game.ts` by hand. Everything is saved to `feedback/attacks.json` through the dev server.
*Скопировать новое* puts on the clipboard everything that changed since the last copy (`sent` in the file keeps track). `node tools/lab.mjs`
checks the lab itself and saves nothing to the file.

*Пассивки и абилки*, a folding section at the top of the panel, puts any build on the virus at once (`Client.setBuild`), kept between visits
(`localStorage` key `wakc-lab-build`): a click adds one more of a passive up to its max and then none, an ability replaces the other one.
*Перезарядить* makes the ability ready, *Пустая арена* plays no attack at all. Candidate upgrades (`UPGRADE_DRAFTS` in `src/config/upgrades.ts`)
are offered only there; the game never deals them.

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
