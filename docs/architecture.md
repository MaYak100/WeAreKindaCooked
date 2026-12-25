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
  WebRTC finds peers through `NET.relays` public Nostr relays (some are always down). Guests report their typical round trip in `ping`;
  the host schedules attacks half of the slowest one ahead (`Host.lead()`, `NET.lead`…`NET.leadMax`). `hello` carries the build
  (`BUILD` in `src/config/net.ts`), and a host turns away a tab from another deploy.
- `src/sim/record.ts` Balance statistics of a fight: the director reports casts and freed budget, clients send HP losses (`dmg`),
  the host sends one record per fight through `src/net/stats.ts` to `worker/turn.js` (`/stats`, D1). See docs/attacks.md, "Statistics".
- `src/render/` Phaser scene and the hazard painter. `src/render/paper/` all art as vector cut-outs in game units, rasterised once
  at the screen's resolution (`raster.ts`). `src/ui/` DOM interface made of paper slips.
  Phaser 4 draws every `Graphics.arc` and circle as one quad the size of the whole circle, cut by a shader: a big arc costs its full
  box in pixels whatever its length. Many short arcs on one big circle (a dashed ring) are hundreds of full-screen fills, so the dashes
  in `hazards.ts` are straight pieces (`lineBetween`). Do not loop `arc` over a big radius.
- `src/intro/` The intro: a canvas between the game and the UI, also a pure function of time (`Film.draw(t)`), so any moment can be
  opened on its own. Timing is data in `src/config/intro.ts`. `room.ts` is paper in real 3D perspective with its things in `decor.ts` and
  the owner in `person.ts`, `desktop.ts` the Windows screen, `terminal.ts` a realistic terminal that depends on nothing (meant to be reused in
  the game), `den.ts` the viruses inside System32 and the shadows, `props.ts` their windows and tools, `crew.ts` the viruses and the row of
  bosses, `chase.ts` the same people from the other side,
  `sound.ts` its own soft effects that follow the picture, and its own part of the game's funk (see `src/audio/`). It starts with a click
  (browsers allow sound only then), once per browser (`localStorage` key `wakc-intro`), never on an invite link or with reduced motion; the
  menu has a replay button. The menu's own logo lands on the scene as the line of the virus (`showMenu({ grand: true })`), and the chase slows down
  to a frame that stays: `backdrop.ts` shows it behind the menu, always, with the player's virus in front (the DOM menu has no virus of its own).
  Scrub through it at `/intro-preview.html`; `node tools/intro.mjs <outDir> <t1,t2,...>` saves frames.
- `src/audio/` All sound is synthesised, there are no files. `synth.ts` the instruments (soft drums, bass, electric piano, wooden plucks,
  paper noise) and the last stage before the speakers (volume, then a limiter); the game and the intro both play on it. `funk.ts` the groove
  of a fight, a pure function of the step: it has **no tune on purpose** (a looping tune is what tires the ears), the boss phase adds layers,
  the tier changes the key. `sfx.ts` the effects, all tuned to the chords of the groove; a lap and an attack warning wait for the next
  sixteenth note (at most 0.13 s), everything that answers the player's own hands sounds at once. Rule of loudness: what is heard all the
  time is short and low, only rare events are bright. Levels, tempo and keys are data in `src/config/audio.ts`. One volume slider (in the settings,
  `src/ui/settings.ts`, `localStorage` key `wakc-volume`, the middle is the default) scales the game and the intro alike.
  Listen to the groove, every effect and the intro at `/music-preview.html`.
- **A boss arrives** as a sticker on its backing sheet. `bossIntro` in `src/ui/moments.ts` lays a DOM strip over the arena with the icon
  exactly where the boss stands (`bossSpawn` in `src/config/game.ts`, the same rule the host starts the path with), and `drawBoss` in
  `src/render/scene.ts` draws the real boss flat under it from `BOSS.introCover` on. At `BOSS.introPeel` the icon on the strip becomes a
  hole of the same shape (a CSS mask made by `bossMask` in `src/ui/avatar.ts`) and the strip is pulled away; the scene brings the boss to
  life at the same moment. Nothing is handed over between DOM and canvas, so there is nothing to line up but the place.
  Boss art is centred by its opaque pixels in `build()` (`src/render/paper/bosses.ts`): laps, rings and the push are measured from the boss position.
- **A boss leaves** into the Recycle Bin: the bin, its scraps and the flying halves are sprites on the `fly` camera of the scene (the whole
  screen, desktop units), the wallpaper keeps only the label. The floor carries the silhouette of the current boss (`drawFloor`, repainted
  when the boss changes). On `over` the window is closed and drops off the desktop (`OVER` in `src/config/game.ts`), then `main.ts` shows the summary.
- **Summary:** the host counts per player the boss HP really taken (`damage`), the HP lost (`hurt`) and the upgrades taken (`taken`, also
  sent with every `run` message so the HUD cards can show the builds). `src/core/awards.ts` turns the summary into award tags, a pure
  function; names, texts and colours are data in `src/config/tags.ts`, the stickers are in `src/ui/tags.ts`.
- **Language:** `src/text/`. Russian by default (`wakc-lang`, `?lang=en`), English beside it; the settings slip under the cog switches it
  live: the menu or the lobby is slapped down again, the rest reads `T()` when it is shown. Only the interface and the descriptions are
  translated. Names stay English in both: the bosses with their lines and attacks, upgrades and abilities, award tags, skins, colours,
  the default nickname `virus`, `The desktop`; so do the intro and the desktop (Recycle Bin). `en.ts` holds the lines of the interface,
  `ru.ts` the same keys (the compiler checks them) plus the Russian descriptions of upgrades and awards (`test/text.test.ts`).
  Nothing Russian is drawn on the canvas: if that changes, load the Cyrillic half of Rubik first (`document.fonts.load(font, 'Aя')`).
- **Own virus:** the arrow is a setting (`src/config/arrow.ts`, `wakc-arrow`) and shows only a direction; the ability has its own look
  around the virus (`drawAbility` in the scene), the same with every arrow.
- **Look and wardrobe:** a look is a skin (shape), a colour and eyes (`Look` in `src/config/skins.ts`), any with any; it travels with `hello`, `prof`,
  the roster and the summary. Shapes are in `virus.ts` and `shapes.ts`, eyes in `eyes.ts`, all under `src/render/paper/`. The host gives everybody
  their own colour: a taken one becomes one of the four free ones. Outside the arena viruses stand nose down (`av--front`), so the face is the right way up.
  `src/ui/wardrobe.ts` opens from the menu and from the own card in the lobby. Its money is scripts (prices, what is free and what a boss and a
  revive give: `src/config/shop.ts`); an archive gives a random thing that is not there yet. `earn()` in `main.ts` pays at the moment a boss is
  deleted or a friend is restored, never at the end of the run, and never in the lab or with `bot|god|boss|tier` in the URL.
- **What is kept:** only `localStorage` of this browser. `src/app/wallet.ts` holds scripts and found things under one key (`wakc-wallet`, a second copy
  in `wakc-wallet-copy`), so a purchase is one write, made before the opening is shown; every change reads the store first, so two tabs add up.
  Ids are never renamed. Who had a profile before the wardrobe keeps Star, Snow and Lime (`VETERAN`). The profile (`wakc-profile`) is the name and what is worn.
- **Menu:** `src/ui/guide.ts` is the guide with looped paper scenes; the first click on Solo, Host or Join opens it once
  (`localStorage` key `wakc-guide`). `src/app/best.ts` keeps the best run (`wakc-best`), `src/app/tab.ts` the tab title and the favicon.
- **Look:** the rules are in `styles/STYLE.md` (cut paper, danger is always a red sheet with area). Previews while `npm run dev` runs:
  `/paper-preview.html?s=virus|bosses|states|cuts|world|props|scene` (`colours|shapes|eyes`: what the wardrobe
  holds; `hats`: drawings from `hatDrafts.ts` that do not go into the game) and `/ui-preview.html?s=menu|guide|lobby|hud|intro|upgrade|summary|wardrobe`
  (the wardrobe with a wallet that is not kept and buttons to lock, unlock and earn).
