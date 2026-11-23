# Files you add yourself

This repo holds everything in Quarantine that may be shared. The rest is licensed for use inside a game but not as files in a repo anyone can download. This page lists each group: where to get it, its terms, where it goes, which tool here makes the file the page loads, and what happens without it.

**Put them where the paths below say, then build.** `.gitignore` keeps them out of commits, so they stay on your machine. Do not commit them, publish them as files or pass them on, even in a fork. Read each source's own terms before you rely on this page.

| Group | What the page loads | Source | Without it |
| --- | --- | --- | --- |
| [1. Scanned surfaces, rubble and decals](#1-megascans) | `public/tex/megascans/`, `public/tex-half/megascans/`, `public/scene-night/scans.glb`, `scans-half.glb` | Quixel Megascans on Fab | **The place does not load** |
| [2. Scans from Sketchfab](#2-scans-from-sketchfab) | baked into the same `scans.glb` | Sketchfab, CC BY | needed to bake `scans.glb` |
| [3. Motion](#3-motion) | `public/people/*.glb` | Adobe Mixamo | **A run does not begin** |
| [4. Sounds and music](#4-sounds-and-music) | `public/audio/` | Sonniss GDC Game Audio Bundles | Silent; the game runs |

The tools read their downloads from three folders beside this repo, or from wherever these variables point:

| Variable | Default | Holds |
| --- | --- | --- |
| `SKETCHFAB_DIR` | `../seeds/_sketchfab` | one folder per Sketchfab model, named by its id, holding the model's glTF download unpacked (`<id>/scene.gltf`) |
| `MIXAMO_DIR` | `../seeds/_mixamo` | Mixamo downloads as FBX: `<Pack name>/<animation>.fbx`, `Characters/<name>.fbx`, `Extra/<name>.fbx` |
| `SONNISS_DIR` | `../seeds/_sonniss` | the Sonniss recordings, as `tools/sonniss/fetch-*.mjs` save them |

Megascans downloads go inside the repo, in `megascans/` (ignored by git).

---

## 1. Megascans

**Source:** [Fab](https://www.fab.com), Quixel Megascans, free with an Epic Games account. **Terms:** the Fab Standard License lets them ship inside a game. It does not let them be passed on as files, put in an open repository or added to an asset library.

**Without them** `loadWorld` in `src/world.js` fails on the first missing texture, and the page stays on its loading readout.

### What to download

Save each into `megascans/`, then unpack every `.zip` into `megascans/unpacked/<the zip's name without .zip>/`.

| Megascans item | File as downloaded | Used as |
| --- | --- | --- |
| Damaged Plaster Wall | `damaged_plaster_wall_ti1meiwew_2k_ue_mid.zip` | walls (`plaster`) |
| Flaked Paint Wall | `flaked_paint_wall_ub1meemn_2k_ue_mid.zip` | the green paint band (`flakedGreen`) |
| Flaked Painted Wall | `flaked_painted_wall_tkynfhtaw_2k.zip` | `flaked` |
| Damaged Brick Wall Plaster | `damaged_brick_wall_plaster_vcvodh0_4k.zip` | bare brick patches, room walls (`brickPlaster`) |
| Moldy Plaster Wall | `moldy_plaster_wall_tmgmegtew_4k_ue_high.zip` | the walls' second take (`moldy`) |
| Flaked Paint Ceiling | `flaked_paint_ceiling_tl0kafpn_1k.zip` | `ceiling` |
| Dirty Floor Tiles | `dirty_floor_tiles_umsladeg_2k.zip` | `tiles` |
| Trampled Dirty Floor Tiles | `trampled_dirty_floor_tiles_ukvjdjbfw_2k_ue_mid.zip` | tiled floors (`tilesTrampled`) |
| Damaged Concrete Floor | `damaged_concrete_floor_vizbefe_2k_ue_mid.zip` | slabs and stairs (`concrete`) |
| Rubble Floor | `rubble_floor_ufmhbeclw_2k_ue_mid.zip` | the rubble carpet (`rubble`) |
| Industrial Decal Concrete Crack 01 | `industrial_decal_concrete_crack_01_sf2moag_2k_ue_mid.zip` | decal `crack01` |
| Industrial Decal Leak 02 | `industrial_decal_leak_02_tdlodebc_2k_ue_mid.zip` | decal `leak02` |
| Industrial Decal Leak 18 | `industrial_decal_leak_18_skkvdgfc_8k.zip` | decal `leak18` |
| Leakage | `leakage_tcumebvc_2k.zip` | decal `leakage` |
| Plaster Patch | `plaster_patch_tkpnlkh_4k.zip` | decal `plasterPatch` |
| Rubble Pile Brick Corner 02 | `rubble_pile_brick_corner_02_mid.glb` | pile `BC` |
| Rubble Pile Brick M 02 | `rubble_pile_brick_m_02_gltf_mid.zip` | pile `BM` |
| Rubble Pile Plaster Corner 02 | `rubble_pile_plaster_corner_02_mid.glb` | pile `PC` |
| Rubble Pile Plaster Corner 03 | `rubble_pile_plaster_corner_03_mid.glb` | pile `Q` |
| Rubble Pile Plaster L 02 | `rubble_pile_plaster_l_02_mid.glb` | pile `PL` |
| Scatter Rubble Plaster M 08 | `scatter_rubble_plaster_m_08_gltf_mid.zip` | loose pieces |
| Scatter Rubble Plaster S 05 | `scatter_rubble_plaster_s_05_mid.glb` | loose pieces |
| Brick Debris | `brick_debris_tfcnacapa_fbx_mid.zip` | downloaded, not used by the bake |

The exact folder each surface is read from is `SURFACES` and `DECALS` in `tools/megascans.py`; the models are the `megascan('...')` lines in `tools/build_scene.py`. A different size or format of the same item works if you change the folder name there.

### What to run

```sh
python -I tools/megascans.py      # megascans/unpacked -> assets/megascans/<name>/ (three maps each) and decals/
```

Then get the Sketchfab scans (next section) and bake the place:

```sh
blender -b --factory-startup -P tools/build_scene.py -- --night     # writes build/night/
npm run stage                                                       # build/ -> public/, packed, with half-size pictures
```

`npm run stage` writes `public/scene-night/scans.glb` and `scans-half.glb`, `public/tex/megascans/` and `public/tex-half/megascans/`, and writes again the files of `public/scene-night/` and `public/tex/` that are already here. A bake is never the same twice to the last number, so the rest of `public/scene-night/` changes with it.

---

## 2. Scans from Sketchfab

**Source:** [Sketchfab](https://sketchfab.com), free with an account. **Terms:** all are CC BY 4.0: free to use and share with credit, and every one is credited in [CREDITS.md](CREDITS.md) with its address. They are not in this repo only because the bake reads the downloads, which are large; what the game shows of them is baked into `scans.glb` together with the Megascans rubble, which is why that one file is missing.

Download each as glTF and unpack it to `SKETCHFAB_DIR/<id>/` (the id is the 32 characters at the end of its address):

| Model | Id | In the place |
| --- | --- | --- |
| Miscellaneous furniture, scanned assets | `eed814ac68534146982388dd1a603a06` | armchair and mattress |
| Dirty plaster wall with rusty door | `06b7fb820376456699ee6224b80a6f0c` | the door wall in the hall |
| Cardboard construction debris | `1a7f44f9202e42c9bb11d5a53eee441e` | boards and cardboard |
| Set of 4 Concrete rubble chunks | `0d654a6e33624665ad20c5191f5d9d95` | loose chunks |
| Long dirty reinforced concrete fence | `7353556221504d4fbee635f9e80c552b` | the yard's north fence |
| Classic reinforced concrete fence | `ba665a1b019f411980f679448197fbd8` | the yard's east fence |
| Burnt Car | `a588154a74a64bdd92024cbeee0aef43` | the wreck in the yard |
| Old tin barrel | `20f1ebee339a4b46b9e547782e2aaba9` | the drums by the shed |
| Pile of Old Tires | `3ee27bba4aa7400aac276fb07d47cb21` | the tyres |
| Concrete scan No. 3 | `7cc00f75d1574d34b22b6327b41a92f0` | the lump of concrete |
| Bedframe | `e83bf5904728474582265eab4566b85f` | two beds |
| Old hospital bed | `3b2ccb0cc5fc4dda8c929300ccd3d49c` | the made-up bed |
| Hospital asset: IV drip and IV-pole | `c581e147fad94beb8f333b57c24024e8` | the drip stand |
| Piano Stool 3D Scan | `b65f907196434f32b69df6c9359896e8` | the stool |
| PB154 Bucket Mid | `38b7db04e49e4cd996ab1e55b9af0b96` | the bucket |
| Metal Painted Rusty Wardrobe Lockers | `f2a7e2593f884ae4bb6aa59c575b2dc4` | the lockers, and the bank on the stairs |
| Old Rusty Wheelchair | `86e45b2370d547db959b95ed02f9dbf9` | the wheelchair |
| Oxygen Cylinder | `e7419671f8124cab870d7a1a4d68b180` | the cylinder |
| Old Distribution Panel | `06a4e648e792439e96884eea643a2dca` | the fuse board |
| Industrial Power Switch | `288154df3ce548ccaad2f78b7e072d52` | the power's switch |
| Shooting Target Set | `ba8282fc05e044a187f556ef14c3ee26` | the target course (`?course`) |

The first-person arms and pistol ("animated pistol" by DJMaesen, CC BY 4.0) are already here, converted, in `public/rig/pistol/`. `tools/rig.py` made them from the Sketchfab download `bd896167e7ca44f19597d3afe6a8d83f`.

---

## 3. Motion

**Source:** [Adobe Mixamo](https://www.mixamo.com), free with an Adobe account. **Terms:** Adobe's Mixamo terms let you use the characters and animations royalty-free in your games. They do not let you share the raw character or animation files, and a figure's `.glb` here carries the animation inside it, so `public/people/*.glb` stays out of repos.

**Without them** the place loads and `?night` walks it, but a run does not begin: `src/zombies.js` loads `./people/<name>.glb` for every figure in `CAST`.

### What the page expects

| File | What it is | Made by |
| --- | --- | --- |
| `public/people/pale.glb` | the pale one: a generated model carrying 40 clips | `tools/rig_made.py` |
| `public/people/heavy.glb` | the heavy one: a generated model carrying 20 clips | `tools/rig_made.py` |
| `public/people/tall.glb`, `brute.glb`, `grey.glb` | three more generated figures, 20 clips each (`?cast=<name>`; not in the game's waves) | `tools/rig_made.py` |
| `public/people/man.glb`, `woman.glb` | the first trial's two figures (`?cast=old`), CC BY models by martinezequielgorno | `tools/rig_zombie.py` |
| `public/people/mate.glb` | the other officers, seen with others: the Mixamo character "Swat" with 11 clips | `tools/rig_mate.py` |

Each figure's `<name>.json` is here: it names every clip the page asks for and holds what was measured of it (its length, its ground speed, its footfall). The page finds clips by those names and bones by Mixamo's names without the `mixamorig:` prefix.

The generated figures' own rigged models are here too, as `concepts/models/<name>/rig/rigged_character_glb.glb`: the file the tool reads.

### The clips

Twenty are common to every creature: the table `CLIPS` at the top of `tools/rig_made.py` gives each clip's name and the Mixamo pack and animation it is, as `<Pack name>/<animation>.fbx` under `MIXAMO_DIR`. The packs are Scary Zombie Pack, Not So Scary Zombie Pack, Pro Rifle Pack, Male Locomotion Pack, Action Adventure Pack, Creature Pack, Male Injured Pack and Sword and Shield Pack. Take locomotion "in place" where the name says so.

The pale one carries twenty more, each a single Mixamo animation saved to `MIXAMO_DIR/Extra/` as `<clip> <animation>.fbx` (`h1 big body blow.fbx`; the two crawls as `low crawl.fbx` and `zombie crawl.fbx`) and added with `--extra <clip>=<file>`:

| Clip | Mixamo animation | Note |
| --- | --- | --- |
| `run6` | zombie running (in place), Not So Scary Zombie Pack | already in `CLIPS` |
| `crawl2` | low crawl | downloaded travelling, added with `@travel` |
| `crawl3` | zombie crawl | downloaded travelling, added with `@travel` |
| `h1`, `h2`, `h4` | big body blow; hit to the legs; hit to side of body | |
| `g1`, `g2`, `g9`, `g12` | slipping; fall flat; falling forward death; dying headshot knees | |
| `p1`, `p2`, `p4` | prone death; prone hit reaction; laying seizure | |
| `f1`, `f5` | zombie biting; getting up from prone | |
| `s1` | idle to sprint | |
| `a1`, `a3` | vampiric bite; running to tackle | |
| `w1`, `w5` | zombie idle twitching; convulsing | |

The other officers: the character `Characters/Swat.fbx` and the table `CLIPS` in `tools/rig_mate.py` (Pistol Handgun Locomotion Pack, one fall from the Survival set, one idle from the Male Injured Pack).

### What to run

```sh
blender -b --factory-startup -P tools/rig_made.py -- pale concepts/models/pale/rig/rigged_character_glb.glb --extra crawl2="Extra/low crawl.fbx@travel" --extra crawl3="Extra/zombie crawl.fbx@travel" --extra h1="Extra/h1 big body blow.fbx"   # and so on for each extra
blender -b --factory-startup -P tools/rig_made.py -- heavy concepts/models/heavy/rig/rigged_character_glb.glb
blender -b --factory-startup -P tools/rig_mate.py
```

The tools print what they did and write `public/people/<name>.glb` and `<name>.json`. The `.json` files here were measured from our own run: if yours differ in the last digits, keep yours. Mixamo's download answers "too many requests" after about three files in a row: pace them a few seconds apart.

---

## 4. Sounds and music

**Source:** the [Sonniss GDC Game Audio Bundles](https://sonniss.com/gameaudiogdc), 2015 to 2020, free. **Terms:** [their licence](https://sonniss.com/gdc-bundle-license/) allows royalty-free use in games. It does not allow passing the recordings on as sound files, and it does not allow using them with AI tools. So `public/audio/` stays out of repos, and nothing from it may be sent to an AI service.

**Without them** the game runs silent: `src/audio.js` looks for `./audio/manifest.json` and carries on without it.

### What to run

`tools/sonniss/fetch-*.mjs` download the few recordings needed from each library into `SONNISS_DIR` (run each with `--dry` first: it lists the files and their total size). Then the cutting tools make `public/audio/`:

| Tool | Makes |
| --- | --- |
| `tools/sounds.py` | steps, gear, rubble, the building, the air, the pistol, impacts, and `manifest.json` |
| `tools/voices.py` | the creatures' cries, screams, groans, bites and bare feet |
| `tools/heavy-voices.py` | the heavy one's voice |
| `tools/tread-sounds.py` | the heavy one's footfalls |
| `tools/door-sounds.py` | doors, boards, the shutter, the lever and the power coming on |
| `tools/ammo-sounds.py` | the ammunition tins, crates and pick-ups |
| `tools/title-sounds.py` | the title's three pieces of music and the menus' sounds |

Each is run as `python -I tools/<name>.py` and needs ffmpeg. [CREDITS.md](CREDITS.md) names every library and what was taken from it.
