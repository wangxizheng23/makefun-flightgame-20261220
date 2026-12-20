[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/wangxizheng23/makefun-flightgame-20261220/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/wangxizheng23/makefun-flightgame-20261220/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

# Aurora Freight: Polar Night

A polar bush-pilot flight game set under shimmering aurora curtains. Thread glowing beacon rings in order, weave past fjord icebergs to drop supply crates on camp flags, manage fuel and crosswind gusts, and settle your ski-equipped plane onto ice and gravel strips. Runs fully offline in a desktop browser with plain ES modules, HTML5 Canvas 2D (`1280×720` logical view), and synthesized Web Audio.

## How to Play

1. Serve the project locally with `node serve.ts` and open `http://localhost:8080`.
2. From the title screen, press **Enter** / **Space** or click **START CAMPAIGN** to open the Sortie 1 briefing.
3. Press **Enter** / **Space** or click **TAKE OFF** to fly.
4. Follow the amber next-target diamond on the top compass tape to each numbered ring or gate in order (and to the runway threshold on landing sorties).
5. Watch airspeed (stall below `70 kt`, overspeed above `160 kt`), vertical sink rate, fuel, and hull integrity.
   - Clipping a ring's outer frame deals `−12` hull damage.
   - Grazing an iceberg below `85 ft` deals `−24` hull damage.
   - On landing sorties, line up with the runway and brake to a stop on rollout. The Lake Ilu ice runway is stricter — it cracks above `14°` misalignment, `118 kt`, or `340 fpm` sink. The Kittiwake gravel strip allows up to `20°` misalignment (clean within `12°`, `120 kt`, and `330 fpm` sink; firm landings damage the hull, and exceeding `20°`, `150 kt`, `600 fpm`, or touching down below `52 kt` crashes).
6. Complete all four sorties in sequence to earn a campaign total and grade. Your best campaign score is saved in `localStorage`.

## Controls

| Action | Input |
| --- | --- |
| Bank left / right | `ArrowLeft` / `A` and `ArrowRight` / `D` |
| Pitch up (climb) / down (dive) | `ArrowUp` / `W` and `ArrowDown` / `S` |
| Steer bank & pitch | Click and drag on the canvas (over 9 px movement; applies on axes without held keys) |
| Throttle up | `Shift` / `+` / `=` (or numpad `Add`) |
| Throttle down | `Control` / `-` / `_` (or numpad `Subtract`) |
| Air-brake / rollout brake | `Space` |
| Drop supply parcel (Sortie 3) | `B` |
| Pause / resume | `P` / `Escape` |
| Mute / unmute audio | `M` |
| Retry sortie / restart campaign | `R` (retries sortie while flying/paused; restarts campaign on crashed/victory screens) |
| Confirm menu action | `Enter` / `Space` / click button |

## Campaign Sorties

| # | Sortie | Goal | Wind & Fuel | Max Score |
| --- | --- | --- | --- | --- |
| 1 | **Icebreaker Run** | Thread 4 beacon rings in order, then land softly on the Lake Ilu ice runway (par `150 s`, limit `210 s`). | `6 kt` (`285°`, gust `0.15`), `60 L` fuel | `4,600` |
| 2 | **Beacon Chain** | Thread 6 numbered rings in order in dense ice fog (par `150 s`, limit `150 s`); dip under `650 ft` for low-level bonuses. | `8 kt` (`270°`, gust `0.25`), `50 L` fuel | `5,600` |
| 3 | **Iceberg Slalom** | Weave 6 gates between fjord icebergs and press `B` to drop parcels on Camp Nansen and Camp Fram (par `130 s`, limit `130 s`). | `7 kt` (`300°`, gust `0.20`), `52 L` fuel | `6,200` |
| 4 | **Whiteout Rescue** | Round 3 checkpoints in gusting crosswind, then land smoothly on the short Kittiwake gravel strip (par `150 s`, limit `220 s`). | `17 kt` (`270°`, gust `0.45`), `30 L` fuel | `4,200` |

## Scoring & Grades

Each completed sortie sums:

- **Beacon rings / gates:** `500` pts per ring cleared in order.
- **Low-level bonus (Sortie 2):** `+150` pts for each ring cleared below `650 ft`.
- **Supply parcels (Sortie 3):** `400` pts bullseye (`≤ 50 m`), `250` pts close (`≤ 110 m`), `120` pts supplied (`≤ 180 m`), `0` pts miss (`> 180 m` or outside `420 m` attempt range, `−10` cargo).
- **Time bonus:** `10` pts per second remaining under `parTime`.
- **Fuel remaining:** up to `500` pts scaled by remaining fuel fraction.
- **Landing smoothness (Sorties 1 & 4):** `landingQuality × 8` pts.
- **Cargo integrity:** up to `300` pts scaled by remaining cargo percentage.

Failed sorties keep only banked ring/drop points in their breakdown and are not added to the campaign score; retry the sortie to continue.

- **Sortie grade** (fraction of sortie `maxScore`): **S** `≥ 85%`, **A** `≥ 70%`, **B** `≥ 55%`, **C** `≥ 38%`, **D** `< 38%`.
- **Campaign grade** (fraction of `20,600` total): **S** `≥ 82%`, **A** `≥ 68%`, **B** `≥ 54%`, **C** `≥ 38%`, **D** `< 38%`.

## URL Parameters

- `?seed=N` — Integer seed controlling world scatter, wind phase, and aurora drift (random if omitted).
- `?shot=cover|rings|landing|debrief` — Stages the named scene through the real engine and autopilot, freezes gameplay after staging, keeps rendering the frame, and sets `window.__gameReady = true` (and `window.__shotReady = true`).

## Files

- `main.ts` — Copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.
- `serve.ts` — Minimal local HTTP server for testing `game/`.
- `shots.json` — Screenshot scene manifest (`cover`, `rings`, `landing`, `debrief` with `seed=1`).
- `test/sim.mjs` — DOM-free Node smoke tests for flight physics, landings, rings, drops, scoring, mission flow, wind, and determinism.
- `game/index.html` — Static page hosting the `1280×720` canvas and live status region.
- `game/src/main.js` — Bootstraps canvas, URL params (`?seed`, `?shot`), fixed `1/60 s` loop, frozen shot mode, and `window.__gameReady`.
- `game/src/config.js` — Shared view, camera, flight tuning, palette, font, HUD layout, and storage key constants.
- `game/src/random.js` — Seeded `mulberry32` PRNG and noise helpers.
- `game/src/flight.js` — DOM-free aerodynamics, fuel burn, wind/gust drift, stall, hull damage, and runway landing physics.
- `game/src/missions.js` — DOM-free definitions for all 4 sorties, ring/parcel tracking, scoring breakdown, and grade math.
- `game/src/world.js` — Deterministic polar valley generator (fjord, icebergs, forests, stations, runways, sortie overlays).
- `game/src/game.js` — Campaign and screen state machine, camera smoothing, shake decay, audio event hooks, and shared step/draw loop.
- `game/src/input.js` — Keyboard edge/hold state and canvas pointer drag/click handling.
- `game/src/audio.js` — Procedural Web Audio engine hum, wind noise, and one-shot flight/UI cues.
- `game/src/render-sky.js` — Polar night gradient, stars, moon, aurora curtains, and horizon mountain ridges.
- `game/src/render-terrain.js` — Perspective chase-camera renderer for snowfields, fjord, icebergs, trees, stations, runways, rings, and fog.
- `game/src/render-plane.js` — Ski-equipped bush plane sprite with bank/pitch rotation, control surfaces, prop blur, lights, exhaust, and shadow.
- `game/src/hud.js` — Compass tape, mission banner, score, timer, gust indicator, large digits, round gauges, vertical bars, warnings, and landing guidance.
- `game/src/screens.js` — Title, briefing, pause, debrief, victory, and crash overlay panels with clickable buttons.
- `game/src/shots.js` — Autopilot-driven staged scenes for `?shot=cover|rings|landing|debrief`.
