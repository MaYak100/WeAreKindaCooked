# WeAreKindaCooked

Co-op drift boss rush in the browser, up to 4 players. You are a computer virus. Programs come one
after another to delete you. You cannot shoot and you cannot stop: **the distance your team drives is the damage**.

TypeScript, Vite, Phaser 4, WebRTC through Trystero. No game server.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer | A / D or arrows | stick points where to go (`PAD`), d-pad turns |
| Drift (hold), boost (release) | Space, Shift or S | A, RB or RT |
| Ability | E, Enter, Q or W | X, B, LB or LT |
| Pick an upgrade | 1 / 2 / 3, mouse, or steer + Space | stick + A |

The window edge is soft: you can slide out onto the desktop, but you lose HP until you are back (`PLAYER.outside`, `ARENA.out`).

**Laps.** Every full circle around the boss is bonus damage (`LAP`): 160 px, 1.5 s worth of driving, at any distance, so
tight laps pay best. The boss is not a wall, it gently eases viruses out (`BOSS.push`, a force that grows with depth, no kick); with a full boost you
cut through. Touching it is fine, only its very middle (`LAP.core`, 14 px) does not count. Holding one key next to it farms nothing: the push
throws you out after a lap or two.

**Wiping the screen.** A new third of the boss's HP does not clear the attacks. The ability *Format C:* does: 30 s of recharge, +15 s per friend.

**Upgrades.** Passives and the six abilities are data in `src/config/upgrades.ts`; candidates that only the lab offers are `UPGRADE_DRAFTS` there.

A dead friend is a pile of paper scraps: drive a full circle around it to bring them back. It is counted like a lap around the boss:
either way, at any distance inside the dashed area (`CLOUD.radius`, 90 px), and turning back takes nothing away. The lap starts
where you drove into the area and starts over when you leave it. Scraps at a wall crawl towards the middle until there is room
to drive around them.

All of this is shown in the menu under **Guide**; it opens by itself before the first run.

The cog in the top right corner (menu and lobby) holds the settings: the language (Russian or English), the sound and the
white arrow of your own virus: where you look (default), where you go, or above you. A yellow gear under your virus means the ability is ready;
while it recharges, a white ring closes around you instead.

**After a run** with two or more players everybody gets an award tag: most damage, most restores, most laps, most damage taken,
and *Absolute* for the most damage and the most restores at once (`src/config/tags.ts`).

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
| `lab=1` | dev server only: the attack lab with its catalogue of attacks, candidates and boss fights (`docs/attacks.md`) |
| `boss=claude`, `tier=5` | force the boss / starting tier (host only; ids are in `src/config/bosses.ts`) |
| `skin=sun`, `color=2`, `eyes=sly`, `name=...` | override the profile, also with things that were not found yet |
| `intro` | play the intro even if it was already seen |
| `lang=en`, `lang=ru` | language of this tab (Russian by default; the cog in the menu changes it for good) |
| `auto=solo`, `auto=host&room=ABCD`, `auto=join&room=ABCD` | skip the menu |

Scripted checks in headless Chrome, with the dev server running:

```sh
node tools/multi.mjs 3 60          # 3 tabs with bots, prints every client's state
node tools/multi.mjs 3 30 "" webrtc # the same over real WebRTC and public relays
node tools/edge.mjs                # hidden host, late join, full room, leaving
node tools/gallery.mjs out.png ring,walls,worm 0.5   # contact sheet of attacks
```

When the host leaves, the run ends for everyone. A guest may join in the middle of a run and gets in after the current boss.

## Deploy for free

The build is a static folder with relative paths, so any static host works.

- **Cloudflare Pages:** connect the repository, build command `npm run build`, output directory `dist`. Or from your machine:
  `npm run build && npx wrangler pages deploy dist`.
- **GitHub Pages:** push to `main` and set Settings → Pages → Source to *GitHub Actions*. The workflow is in `.github/workflows/deploy.yml`.

The site must be served over **https** (both options do that).

## Optional: TURN for strict networks

Players are connected directly. Cloudflare's and Google's public STUN servers are enough for most home networks. If someone is
stuck on connecting (mobile carriers, offices, some VPNs), add a relay:

1. Cloudflare dashboard → Realtime → TURN → create a key. You get a key id and the key's secret (the worker calls it `TURN_KEY_API_TOKEN`).
2. `ALLOWED_ORIGIN` in `worker/wrangler.toml` already holds the GitHub Pages address and the dev server. Then:
   ```sh
   cd worker
   npm install          # wrangler is pinned in worker/package.json
   npx wrangler login
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   npx wrangler deploy
   ```
   Check it: `curl -X POST -H "Origin: https://mayak100.github.io" https://wakc-turn.<you>.workers.dev` prints `iceServers`.
3. GitHub → Settings → Secrets and variables → Actions → Variables: `VITE_TURN_URL` = `https://wakc-turn.<you>.workers.dev`
   (or `gh variable set VITE_TURN_URL --body ...`), then run the Deploy workflow again. Locally the same line goes into `.env`.

If the worker is missing or down, the game goes on without TURN.

Cost: Realtime includes 1,000 GB a month for free, then $0.05 per GB Cloudflare relays to a player. Only players who cannot
connect directly go through it, roughly 0.1–0.2 GB per hour each (an estimate from the message rates, not measured), so the free
part covers about 5,000–10,000 hours of such play a month. The origin check stops other websites, not scripts: set a billing
notification in Cloudflare anyway.

## Statistics

The same worker stores balance statistics of every fight in a D1 database (`POST /stats`). The build sends them when the
repository variable `VITE_STATS_URL` is `https://wakc-turn.<you>.workers.dev/stats`. Database, views and queries:
[docs/attacks.md](docs/attacks.md), "Statistics from real games".

## More

- [docs/attacks.md](docs/attacks.md): tuning, attack sizes and budget, the attack lab, balance tools
- [docs/architecture.md](docs/architecture.md): how the code is arranged
- [styles/STYLE.md](styles/STYLE.md): the look

The programs in this game are parodies; names belong to their owners, and all icons are original.
