[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/dujunjie-hub/curling-game/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/dujunjie-hub/curling-game/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

# Button & Broom — Championship Curling

An original curling game for make.fun's *best curling game* bounty.
AURORA (you) against EMBER, a computer skip that reads the house and
calls guards, draws, freezes, peels and takeouts — over a full match
with hammer, steals, blank ends and an extra end if tied.

## Play

`node serve.ts` then open http://localhost:8080 — or serve `game/` with
any static server. No build step, no network requests, no libraries.

- **Mouse** aims — the dotted arc is the stone's true curling line,
  simulated through the same physics that will throw it
- **Q / E** choose in-turn or out-turn; the stone bends late, like real ice
- **Hold mouse / Space** to charge weight (guard → draw → hack → normal
  → peel on the meter), release to deliver
- **Sweep** while it runs: hold and wiggle ← →. Sweeping warms the ice —
  the stone runs farther and holds its line, and your sweepers tire
- **P** pause · **H** help · **M** mute · **Esc** menu

Modes: you vs the computer skip (Club / Pro / Elite), two players on one
mouse, practice ice, and a 60-second challenge (ring points, button = 5).
Match length 4, 8 or 10 ends. The aim arc is the true unswept line; the
amber band shows where full sweeping could carry the same delivery, and
a house-zoom inset mirrors the playing end large. Rink geometry follows
World Curling R1/R2 (hog line 6.401 m from the tee, free-guard zone,
fully-cross-the-hog-line and side-line-touch rules).

## How it works

- `game/src/physics.js` — sliding friction, rotation curl that grows as
  the stone slows, sweeping heat that cuts friction and straightens the
  line, elastic stone-stone collisions with tangential drag
- `game/src/rules.js` — ends, hammer, steals, blanks, extra end,
  free-guard zone, measurement scoring (only stones closer than the
  opponent's best count)
- `game/src/ai.js` — the skip names candidate shots, plays each through
  the physics engine with execution error, and keeps the best position
- `game/src/render.js` — top-down sheet, house rings, brush trail,
  sweepers, house-zoom inset, per-end scoreboard with hammer marker
- `game/src/audio.js` — synthesized granite rumble, stone clack, brush
  noise and arena murmur; no audio files
- `tests/sim.test.mjs` — headless invariants: draw weight, curl,
  sweeping, takeouts, scoring rules, AI-vs-AI full end
