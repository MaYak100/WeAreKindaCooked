# WeAreKindaCooked

Co-op drift boss rush in the browser, up to 4 players: you are a virus, programs come to delete you, **the distance your team drives is
the damage**. TypeScript, Vite, Phaser 4, WebRTC through Trystero. No game server.

This file is only the short version. Details live in one place each: change them there, do not copy them here.

| Read | When |
|---|---|
| [README.md](README.md) | controls, running, testing multiplayer in tabs, URL parameters, deploy, TURN |
| [docs/attacks.md](docs/attacks.md) | **before touching any attack or number**: knobs, sizes, budget, house rules, lab, `sim` and `solve` |
| [docs/architecture.md](docs/architecture.md) | before touching the code in `src/sim`, `src/net`, `src/attacks`, `src/render` |
| [styles/STYLE.md](styles/STYLE.md) | before drawing anything |
| [src/text/](src/text/en.ts) | any interface line a player reads: English and Russian, never a literal in the code; names stay English (Language in docs/architecture.md) |
| [feedback/history.md](feedback/history.md) | the author's notes on attacks word for word and what was done; add every new batch |

## Commands

Node comes from fnm and is not on PATH: `fnm env --shell powershell | Out-String | Invoke-Expression`.

```sh
npm run dev          # http://localhost:5173, attack lab: /?lab=1
npm test             # fast, about 2 s
npx tsc --noEmit
npm run build
```

## Always true

- An attack is a pure function of time; the renderer and the hit test read the same shapes. Never draw a danger that does not hit, or the reverse.
- The host decides (boss, attacks, revives), every player judges their own hits, distance and laps.
- All numbers are data in `src/config/`. The tier changes only the tempo and the budget of attacks, the size changes how much, how big and how often, never how fast it moves.
- Budget: back 1, normal 2, heavy 3; always 3 on tier 1 and 4 from tier 2, whatever the phase. A back attack never runs alone.
- The smooth dial of difficulty is how long an attack holds its budget (`DIFFICULTY.window`), not the budget.
- Big and slow beats small and fast. Every attack is an area, never a thin line. Danger is always red paper.

## Rules of work

- `feedback/attacks.json` holds the author's own marks: read it, never overwrite or delete it.
- The author balances by hand in the lab: no long `sim` or `solve` sweeps unless asked.
- A push to `main` on GitHub deploys the game (`.github/workflows/deploy.yml`).
- Secrets only in `.env` or the worker's secrets.
