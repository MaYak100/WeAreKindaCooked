# How it works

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
- `src/intro/` The intro: a canvas between the game and the UI, also a pure function of time (`Film.draw(t)`), so any moment can be
  opened on its own. Timing is data in `src/config/intro.ts`. `room.ts` is paper in real 3D perspective with its things in `decor.ts` and
  the owner in `person.ts`, `desktop.ts` the Windows screen, `terminal.ts` a realistic terminal that depends on nothing (meant to be reused in
  the game), `den.ts` the viruses inside System32 and the shadows, `props.ts` their windows and tools, `crew.ts` the viruses and the row of
  bosses, `chase.ts` the same people from the other side,
  `sound.ts` its own soft effects and tune, apart from the chiptune `src/audio/sfx.ts` that is going to be replaced. It starts with a click
  (browsers allow sound only then), once per browser (`localStorage` key `wakc-intro`), never on an invite link or with reduced motion; the
  menu has a replay button. The menu's own logo lands on the scene as the line of the virus (`showMenu({ grand: true })`), and the chase slows down
  to a frame that stays: `backdrop.ts` shows it behind the menu, always, with the player's virus in front (the DOM menu has no virus of its own).
  Scrub through it at `/intro-preview.html`; `node tools/intro.mjs <outDir> <t1,t2,...>` saves frames.
- **Look:** the rules are in `styles/STYLE.md` (cut paper, danger is always a red sheet with area). Previews while `npm run dev` runs:
  `/paper-preview.html?s=virus|bosses|states|world|props|scene` and `/ui-preview.html?s=menu|lobby|hud|upgrade|summary`.
