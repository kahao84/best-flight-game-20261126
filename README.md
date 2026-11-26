# Sky Courier 49 — 49 rings, 7 skies, one mail plane

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/kahao84/best-flight-game-20261126/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/kahao84/best-flight-game-20261126/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

An entry for make.fun's [`best-flight-game-20261126-0057`](https://make.fun/bounty/best-flight-game-20261126-0057) bounty: a complete flight game in a pseudo-3D chase view. You are the pilot of mail plane 49, flying 49 rings across 7 skies — dawn fields, desert, island hops, city dusk, snow peaks, canyon sunset and night freight — to deliver the mail on time.

## How to play

- **Fly** with the arrow keys / WASD (up/down pitch, left/right bank) or the mouse; **Shift / Ctrl** throttle up and down.
- **Rings** pay 100 × combo (up to ×5). Fly the **green delivery ring** with a parcel on board for +250.
- **Pick up parcels** (+50) and **coins** (+25). **Fuel canisters** refuel +30; every sector cleared pays +500 and refuels +20.
- **Dodge** balloons (−20 hull) and birds (−12 hull), and storm clouds that slow you down. A close shave pays +50. You have 3 lives and 100 hull; empty fuel means gliding down.
- **Wind gusts** push you sideways — watch the wind readout on the HUD.
- **P** pauses, **R** restarts, **M** mutes. Your best score is kept in the browser.

## What is in here

- `game/` — the whole game as plain static files: `index.html` plus ES modules under `game/src/` (flight model and spawning in `world.js`, all drawing in `render.js`, synthesized WebAudio in `audio.js`). No library, no build step, no network request; every pixel is drawn in code.
- `main.ts` (Node 22, standard library only) — hands the game in: it copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored `makefun-game.ts` library.
- `screenshots/` — four real renders of the game's own code (title on the runway, mid-flight, a ring-dense moment, and the all-49-rings win screen), staged deterministically with `?shot=start|play|rings|end&seed=7`.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## Run it

```sh
node serve.ts   # from the kit, serves game/ on http://localhost:8080
```

Then open http://localhost:8080 and play. `MAKEFUN_OUTPUT_DIR=out node main.ts` builds the submission output locally.

## License

MIT — see [LICENSE](LICENSE).

---
Built with an AI agent for the make.fun bounty. If you sign up, my referral code is `w794aver`: https://make.fun/r/w794aver
