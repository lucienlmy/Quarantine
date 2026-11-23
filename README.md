---
kind: game
engine: three.js
---

# Quarantine

Body-camera horror in a sealed building, at night, by the torch under a pistol. Waves of creatures come out of the dark until you are dead. Alone, or with up to three others.

On Patch as `blendi/quarantine`: https://patch.gg/games/blendi/quarantine. This repo is its source.

## Before it runs: files you add yourself

**The game does not load from this repo alone.** Some of what it is made from is licensed for use inside a game but may not be passed on as files, so it is not here:

| What | Where it goes | Source | Without it |
| --- | --- | --- | --- |
| Scanned surfaces, rubble piles and decals | `assets/megascans/`, then baked into `public/scene-night/scans.glb` and staged to `public/tex/megascans/` | Quixel Megascans on Fab (free with an Epic account) | **The place does not load** |
| The creatures' and the other officers' motion | `public/people/*.glb` | Adobe Mixamo (free with an Adobe account) | **A run does not begin** (the place can still be walked: `?night`) |
| Every recorded sound and the three pieces of music | `public/audio/` | The free Sonniss GDC Game Audio Bundles, 2015 to 2020 | Silent; the game runs |

[MISSING_ASSETS.md](MISSING_ASSETS.md) lists each of them: what to download, under what terms, where it goes, and which tool here turns it into the file the page loads. It is written for an agent to follow. The tools in `tools/` are the ones that made the shipped files.

Everything else is here: all the code, the tools, the CC0 materials, the first-person arms and pistol, the baked building and its light, the generated creature models, and the packed files the page loads for those.

## How it is built

A browser game in plain JavaScript on [three.js](https://threejs.org), bundled by Vite into a folder of static files.

- **The place** is modelled, dressed and baked by one Blender script, `tools/build_scene.py`: the building is cut out of a solid block, surfaces get tiling materials, and Cycles bakes a sharp map of direct light and a soft map of everything else. The page draws it unlit from those maps (`src/world.js`).
- **The camera** is the look: the scene is drawn wide and larger than the screen, bent to a fisheye, given colour fringes, glow, a meter that hunts for exposure, a hard sensor clip, noise and a shutter that draws motion along its path (`src/lens.js`, `src/rig.js`).
- **The torch** is worked out in every surface's shader, with a shadow picture drawn from it and soft lights where its beam lands (`src/torch.js`).
- **The creatures** are generated models carrying recorded motion, driven through limited accelerations so they keep their momentum, with ragdoll falls on Rapier (`src/zombies.js`, `src/ragdoll.js`, `src/nav.js`).
- **The game** is waves, points, doors, ammunition, three upgrades and a power switch (`src/game.js`, `src/doors.js`, `src/crates.js`), with a title and menus (`src/menu.js`) and controller support (`src/pad.js`, `src/device.js`).
- **With others** it uses Patch's rooms: `window.patch.rooms` (`src/net.js`, `src/coop.js`, `src/mates.js`, `src/matelight.js`).
- **Quality** steps down by itself where frames come slowly (`src/quality.js`, `src/detail.js`), and loading is spread so the page never stops answering (`src/warm.js`).

## Run it

Node 20 or newer. After adding the files above:

```sh
npm install
npm run build        # vite build: public/ and the code into dist/
npm run serve        # serves dist/ at http://localhost:5512
```

`npx vite` serves it for development. Useful addresses: `/?night` walks the place with every door open and nothing in it; `/?q=0` to `/?q=3` pins a quality level; `/?tex=half` loads the half-size pictures.

To make the place again from its sources (Blender 5, about 12 minutes for the night bake on a fast graphics card):

```sh
blender -b --factory-startup -P tools/build_scene.py -- --night
npm run stage        # copies the bake into public/ and packs it (tools/stage.mjs, tools/pack.mjs)
```

## Checks

The `tools/*-check.mjs` scripts run the built game headless and muted and say what they saw: `controls-check`, `title-check`, `game-check`, `door-check`, `ammo-check`, `upgrade-check`, `quality-check`, `live-check`, `selftest-check`. They need Chromium for Playwright (`CHROME=<path to chrome>`). `tools/perf.mjs` measures the download and what a frame costs.

## Licences

- **Code:** MIT ([LICENSE](LICENSE)).
- **Art made for the game:** CC0 1.0, with the exceptions listed in [LICENSE-ART](LICENSE-ART).
- **Everything from others** keeps its own licence and is credited in [CREDITS.md](CREDITS.md).
