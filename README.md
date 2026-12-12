[![make.fun — best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Andy74453533/makefun-best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Andy74453533/makefun-best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# 🏮 Lanterndeep — The Sunken Maze

An original maze game built for the make.fun bounty
[best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200).

Five drowned depths, one lantern, and a map that fills in as you go. Each
depth is a fresh procedural maze (recursive backtracker with braided loops,
fewer loops the deeper you go). The gold **EXIT** portal is sealed until you
collect every ◆ sun-shard hidden in the far corners — so the way out is worth
finding, but never the whole job. Your run is timed and counted: the HUD
tracks **TIME**, **MOVES**, **SHARDS**, **SCORE** and your best escape.

## How to play

- **WASD / arrow keys** — move (smooth, with wall collision)
- **Click a corridor** — walk there along the shortest route
- **Shift** — sprint (stamina bar in the side panel)
- **Space** — drop a chalk mark; if a sentry catches you, you are dragged
  back to your last mark instead of the entrance
- **Q** — compass pulse (limited): blooms the map and points a gold arrow
  at the EXIT
- **P** pause · **R** restart depth · **M** mute

## What makes a wrong turn cost

- ⏱ The clock never stops, and neither does the move counter.
- 🗡 Spike traps add **+5s** and slow you; patrolling sentry wardens add
  **+10s** and cost a heart (three hearts per depth).
- 🚪 Portcullis gates cycle open and shut, so the shortest route is not
  always open when you arrive.
- 🗺 Fog of war: your lantern reveals corridors along the maze graph (light
  does not leak through walls) and the **MAP** panel fills in cell by cell,
  marking you, shards, sentries, chalk and — once seen — the EXIT star.
- 🛢 Lantern-oil flasks flare your light wider for a while.

Depths grow from 21×15 to 37×23 cells with more shards, sentries and traps,
each with its own palette: the Moss Steps, the Amber Crypt, the Violet
Warren, the Ember Halls and the Sunken Heart. All art is drawn with canvas
shapes and all sound is synthesised with WebAudio — no assets, no network.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in (what the grader runs): `MAKEFUN_OUTPUT_DIR=out node main.ts` copies
`game/` and `screenshots/` to the output directory and writes `dossier.json`
via `buildDossier` from `vendor/makefun-game.ts`. Node 22, standard library
only, no build step.

## Layout

- `game/index.html` — page shell; `game/src/` splits the game by job:
  `config.js` (depths/palettes), `random.js` (seeded RNG), `maze.js`
  (generation + BFS), `input.js`, `audio.js` (synth SFX/drone), `world.js`
  (simulation), `render.js` (maze, map, HUD, panels), `shots.js`
  (screenshot staging), `main.js` (boot/loop).
- `main.ts` — hand-in program; `serve.ts` — local static server.
- `screenshots/` — real headless-Chrome renders of staged `?shot=` scenes
  (listed in `shots.json`).

## License

MIT — see [LICENSE](LICENSE).
