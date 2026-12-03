# ☀️ Solar Coast Sprint

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/bioganteng75/solar-coast-sprint/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/bioganteng75/solar-coast-sprint/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A 3-lap top-down arcade racer around a coastal circuit — built for the
[make.fun "Make the best racing game" bounty](https://make.fun/c/best-racing-game-20261202-2000)
(`best-racing-game-20261202-2000`).

## The game

Race the Comet GT, Dart RS or Falcon X — three cars that genuinely drive
differently (top speed vs acceleration vs grip) — against three AI rivals
(Mira, Diego, Sana) over 3 laps of the Solar Coast circuit: a beach
straight, a lighthouse hairpin, a marina sweeper and a technical infield
S-bend.

- **Real racing rules:** 3 laps, checkpoints that stop corner-cutting
  (skip one and the lap doesn't count), lap + total + best-lap timing,
  live positions, wrong-way warning.
- **Feel:** drift physics with skid marks, off-track slowdown, wall
  scrapes with sparks, speed lines at full throttle, 3-2-1-GO countdown.
- **Sound:** fully synthesized WebAudio — engine hum that follows speed,
  tyre skid, countdown beeps, checkpoint chimes, finish fanfare. No audio files.
- **Controls:** ↑/W accelerate, ↓/S brake & reverse, ←/→ steer,
  Space brake, R restart, P pause, M mute, Enter start. Mouse picks your
  car and starts the race.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

Static files only — `game/` has no build step and makes no network
requests. `main.ts` (Node 22) copies `game/` + `screenshots/` to
`/output` and writes the dossier with `vendor/makefun-game.ts`.

## Layout

- `game/index.html` + `game/style.css` — page shell and HUD
- `game/src/track.js` — the circuit: Catmull-Rom spline, checkpoints
- `game/src/cars.js` — car physics, drift, AI rivals
- `game/src/race.js` — laps, timing, standings
- `game/src/render.js` — canvas world, cars, minimap
- `game/src/audio.js` — synthesized WebAudio sounds
- `game/src/input.js` — keyboard + mouse
- `game/src/main.js` — game loop, menus, screenshot scenes, self-test
- `game/src/rng.js` — seeded RNG for reproducible screenshots
- `screenshots/` — real renders of the game's own code
- `main.ts` — copy-only entrypoint that writes the dossier
- `vendor/makefun-game.ts` — make.fun dossier library (kit copy, unchanged)

## License

MIT — see [LICENSE](LICENSE).
