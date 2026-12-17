# WeAreKindaCooked

Co-op drift boss rush in the browser, up to 4 players. You are a computer virus. Programs come one
after another to delete you. You cannot shoot and you cannot stop: **the distance your team drives is the damage**.

TypeScript, Vite, Phaser 4, WebRTC through Trystero. No game server.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer | A / D or arrows | stick or d-pad |
| Drift (hold), boost (release) | Space, Shift or S | A, RB or RT |
| Ability | E, Enter, Q or W | X, B, LB or LT |
| Pick an upgrade | 1 / 2 / 3, mouse, or steer + Space | stick + A |

The window edge is soft: you can slide out onto the desktop, but you lose HP until you are back (`PLAYER.outside`, `ARENA.out`).

**Laps.** Every full circle around the boss is bonus damage (`LAP`): 160 px, 1.5 s worth of driving, whatever the radius up to 95 px, so
tight laps pay best. The boss is not a wall, it gently eases viruses out (`BOSS.push`, a force that grows with depth, no kick); with a full boost you
cut through. Touching it pauses the lap, otherwise holding one key would glue you to it and farm laps.

A dead friend is a pile of paper scraps: drive a full circle around it to bring them back.

## Run it locally

Node 22 or newer. On the author's machine it comes from fnm and is not on PATH by default:
`fnm env --shell powershell | Out-String | Invoke-Expression`.

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # physics, attack determinism, host flow
npm run build      # static site in dist/
```

## Test multiplayer in several tabs

Add `?net=local`: tabs of the same browser talk over a BroadcastChannel, without any network.

1. Open `http://localhost:5173/?net=local`, press **Host a room**, click the code to copy the link.
2. Open the link in more tabs (each tab is a separate player) and press **Join**.

Put the tabs in separate windows: a hidden tab keeps simulating, but you cannot drive it. Useful parameters, combinable with `&`:

| Parameter | Effect |
|---|---|
| `bot=1` | autopilot drives this tab |
| `god=1` | no damage |
| `boss=claude`, `tier=5` | force the boss / starting tier (host only; ids are in `src/config/bosses.ts`) |
| `skin=sun`, `color=2`, `name=...` | override the profile |
| `auto=solo`, `auto=host&room=ABCD`, `auto=join&room=ABCD` | skip the menu |

Scripted checks in headless Chrome, with the dev server running:

```sh
node tools/multi.mjs 3 60          # 3 tabs with bots, prints every client's state
node tools/multi.mjs 3 30 "" webrtc # the same over real WebRTC and public relays
node tools/edge.mjs                # hidden host, late join, full room, leaving
node tools/gallery.mjs out.png ring,walls,worm 0.5   # contact sheet of attacks
```

## Deploy for free

The build is a static folder with relative paths, so any static host works.

- **Cloudflare Pages:** connect the repository, build command `npm run build`, output directory `dist`. Or from your machine:
  `npm run build && npx wrangler pages deploy dist`.
- **GitHub Pages:** push to `main` and set Settings → Pages → Source to *GitHub Actions*. The workflow is in `.github/workflows/deploy.yml`.

The site must be served over **https** (both options do that).

## Optional: TURN for strict networks

Players are connected directly. Cloudflare's and Google's public STUN servers are enough for most home networks. If someone is
stuck on connecting (mobile carriers, offices, some VPNs), add a relay:

1. Cloudflare dashboard → Realtime → TURN → create a key. You get a key id and an API token. Check the current free allowance there.
2. Put your game's address into `ALLOWED_ORIGIN` in `worker/wrangler.toml`, then:
   ```sh
   cd worker
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   npx wrangler deploy
   ```
3. Build the game with `VITE_TURN_URL=https://wakc-turn.<you>.workers.dev` (a `.env` file, a Pages variable, or a repository variable).

If the worker is missing or down, the game goes on without TURN.

## Tuning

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

**Sizes and the budget.** Every cast is *back* (costs 1), *normal* (2) or *heavy* (3). The budget (`DIFFICULTY.budgets`) ends at 3 on the
first tier and at 4 from the second on. So the only combinations are: one normal; normal + back or one heavy; and in the last phase
heavy + back, normal + normal, normal + two backs. A back attack never runs alone, a boss's unique attack is never a back one. Attacks
that share an `excl` group never overlap. `sizes` in `modules.ts` (or on a move) says which sizes an attack comes in.

**`DIFFICULTY.hold(tier)` is the main dial of density:** an attack keeps its budget for (length - `free`) x `hold`. x1.4 on tier 1, x1 from
tier 11. `free` (module or move) is the fine setting of one attack: seconds before its end.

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

**Design rule for attacks: big and slow beats small and fast.** Show a maze early and let the player plan the line through it.

### Attack lab

Press *Разбор атак* in the menu (or open `/?lab=1`). It plays every attack of every boss in a loop, one after another, at the
strength of a chosen tier. You cannot die; hits are counted. Two marks per attack: difficulty (1-5) and the attack itself
(*редизайн* to *отлично*), plus a note (the game pauses while you type). *Отдельно* plays it alone; *Как в бою* is a real fight from phase 1 to 3 (the boss loses HP, then it starts again)
against a boss that always keeps the rated attack in the chosen size on the screen. A sound and a green slip mark the moment when the
attack gives its budget back; comma and full stop move that moment. Marks are
kept per mode, tier and size (`marks["layered-4-back"]`), because an attack may be dull alone and great as a layer. A shared attack is
one entry (30 shared + 36 unique), its versions for other bosses are switched with B. The *в игру* ticks (`sizes`) and the release time
(`free`) are only saved there: carry them over into `modules.ts` by hand. With the dev server running everything is saved to `feedback/attacks.json`; on a deployed build it stays in the browser
and *Скопировать эту* / *Все* put it on the clipboard. `node tools/lab.mjs` checks the lab itself.

The author's notes word for word and what was changed after each batch are in `feedback/history.md`: add every new batch there.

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

## How it works

- `src/attacks/` An attack is a **pure function of time**: `make(event)` returns `sample(t)`, which lists the dangerous shapes at
  that moment. The renderer draws that list and the hit test reads it, so the telegraph is exactly the area that hits.
  It also makes the mirrored, reversed and frozen attacks nearly free.
- `src/sim/host.ts`, `director.ts` The host owns boss HP, movement, attack choice, targets, revives and the run. It sends
  each attack as one event (seed, start time, knobs); decisions that depend on players follow as small patches.
- `src/sim/client.ts` Every player owns their virus and judges their own hits: if you dodged on your screen, you dodged.
  Distance and laps are counted there too; the host turns them into damage.
- `src/sim/ents.ts` Things that keep following players (missiles, worm, stalker) are simulated by the host and streamed.
- `src/sim/bossPath.ts` Boss movement is announced a few seconds ahead as path segments, so it is identical everywhere.
- `src/net/transport.ts` The only network interface. Implementations: WebRTC, BroadcastChannel, solo. A WebSocket relay would be a fourth.
- `src/render/` Phaser scene and the hazard painter. `src/render/paper/` all art as vector cut-outs in game units, rasterised once
  at the screen's resolution (`raster.ts`). `src/ui/` DOM interface made of paper slips.
- **Look:** the rules are in `styles/STYLE.md` (cut paper, danger is always a red sheet with area). Previews while `npm run dev` runs:
  `/paper-preview.html?s=virus|bosses|states|world|props|scene` and `/ui-preview.html?s=menu|lobby|hud|upgrade|summary`.

To add an attack: `define('name', { make })` in `src/attacks/modules/`, its knobs in `config/modules.ts`, then use it in a boss.

When the host leaves, the run ends for everyone. A guest may join in the middle of a run and gets in after the current boss.

The programs in this game are parodies; names belong to their owners, and all icons are original.
