# best-flight-game-20261219-1200

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mrmasudhafej-tech/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mrmasudhafej-tech/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Saffron Post — Dawn Kite Run: fly a little mail kite over the Meghna flats at dawn. Thread the gold rings over paddy and river, drop the parcel on the Charpara green, mind fuel, stall and storm gusts, then land on lit Runway 09. Chase and cockpit cameras, speed/altitude tapes, compass strip, artificial horizon, minimap and synthesized engine sound — all static files, no network.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 in desktop Chrome
```

Controls: mouse steers, W/S pitch, A/D bank, Shift/Ctrl throttle (or mouse wheel), Space air-brake, X drop parcel, C camera, P pause, R restart, M sound, 1/2/3 choose sortie, Enter take off.

Tests: `node --test tests/flight.test.mjs` · Hand-in check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
