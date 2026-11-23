# What the doors sound like, cut out of recordings from the Sonniss GDC bundles (games-only licence: the cut files
# ship inside the build and are never handed on as files, so public/audio is kept out of any repository; nothing here
# is sent anywhere, it is all done on this machine). Adds six groups to public/audio and its manifest, leaving what
# tools/sounds.py and tools/voices.py made as it is:
#   creak      an old heavy wooden door pushed open: the creak and no more of it, 1.2 to 1.8 s
#   steeldoor  a heavy steel door opening: the latch or the bolt, then the swing ("steel" is taken: it is a round on
#              a steel plate, from tools/sounds.py)
#   boards     planks torn off, snapping, landing on the floor
#   shutter    a garage door running up: 2.6 s, which is how long the game's shutter takes to rise
#   lever      a breaker thrown, a lever pushed home against its stop
#   power      the power coming on: the switch, and a transformer's hum swelling up and dying off
#   python -I tools/door-sounds.py       (SONNISS_DIR=<folder> if the recordings are somewhere else; they are fetched
#                                         by fetch-stairwell-doors.mjs in that folder)
# Nobody listened while these were chosen: every cut below was placed by measuring the recording (where it is loud,
# for how long, where its weight sits in the spectrum) and by what its file is called. The times are seconds into
# the recording. Where two recordings are laid one after the other it says so; nothing is made by the script itself.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
GROUPS = ('creak', 'steeldoor', 'boards', 'shutter', 'lever', 'power')

def read(rel):
    path = os.path.join(SON, rel)
    if not os.path.exists(path): sys.exit(f'missing recording: {path}')
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).copy()

manifest = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf-8'))
for group in GROUPS:
    for f in manifest.pop(group, []):
        if os.path.exists(os.path.join(OUT, f)): os.remove(os.path.join(OUT, f))

def write(group, a, peak=0.8):
    a = a * (peak / (np.max(np.abs(a)) + 1e-9))
    name = f'{group}_{len(manifest.get(group, [])):02d}'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, f'{name}.ogg')], input=a.astype(np.float32).tobytes(), check=True)
    manifest.setdefault(group, []).append(f'{name}.ogg')
    rms = float(np.sqrt(np.mean(a * a)))
    return f'{name} {len(a) / SR:.2f} s, rms {20 * np.log10(rms + 1e-9):.0f} dB'

def faded(s, fin=0.004, fout=0.08):
    s = s.copy()
    fi, fo = int(fin * SR), min(int(fout * SR), len(s) // 2)
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def cut(rel, lo=0.0, hi=None, fin=0.004, fout=0.08):
    a = read(rel)
    return faded(a[int(lo * SR): int(hi * SR) if hi else len(a)], fin, fout)

def then(first, second, at, share=0.85):
    """One recording, and a second laid in `at` seconds after the first begins, its peak at a share of the first's."""
    first = first / (np.max(np.abs(first)) + 1e-9)
    second = second * (share / (np.max(np.abs(second)) + 1e-9))
    out = np.zeros(max(len(first), int(at * SR) + len(second)), dtype=np.float32)
    out[:len(first)] += first
    out[int(at * SR): int(at * SR) + len(second)] += second
    return out

def driven(a, drive):
    """The loudest moments held back, so that what runs under them is heard (as the heartbeat is in voices.py)."""
    a = a / (np.max(np.abs(a)) + 1e-9)
    return (np.tanh(a * drive) / np.tanh(drive)).astype(np.float32)

def said(group, what, line): print(f'{group}: {line}  <- {what}', flush=True)

# ---- creak: only the opening, and only the creak. A door held shut and leaned on (low and heavy, most of it under
# 600 Hz), a basement door's rising squeak, a wooden door's dry creak, and one made for a horror film: a knock of the
# latch, the creak, a low tail (cut before the tail is over; there is no slam in it). ----
X = '2017/SoundBits - Unsettling Creaks and Squeaks - Extension I/'
for rel, lo, hi, fout in (
    (X + 'UCnS_BlockedDoor_01_Creaks_09.wav', 0.42, 1.62, 0.12),
    (X + 'UCnS_BlockedDoor_01_Creaks_09.wav', 2.18, 3.92, 0.15),
    (X + 'UCnS_BlockedDoor_01_Creaks_09.wav', 4.38, 5.88, 0.2),
    (X + 'UCnS_BasementDoor_04_Squeaks.wav', 1.98, 3.78, 0.3),
    ('2017/Russell Gorsky - Squeaks and Creaks Two/SQUEAKS AND CREAKS TWO 136 Wood Door 03 Creaks 01 D100 XY.wav', 43.97, 45.62, 0.1),
    ('2019/PMSFX - HAUNTED DOORS/PM_HD_Designed_01 Doors, Old, Wooden, Scary, Horror, Open, Creeking.wav', 0.0, 1.8, 0.35),
):
    said('creak', f'{os.path.basename(rel)[:52]} at {lo}-{hi}', write('creak', cut(rel, lo, hi, fout=fout)))

# ---- steeldoor: the recordings of an industrial door on the mirror are its latch and little else, and the heavy
# swing is in another library (a rusty steel door dragged, and one groaning), so two of the three are a latch or a
# bolt from one recording and the swing from the other. The third is the industrial door as it was recorded. ----
K = '2017/The Sound Keeper - Normal Doors/door-industrial open close large 03.wav'
R = '2020/Alex Lane - Resonant Rusty Door/'
bolt = cut('2020/344 Audio - Practical Doors/Exterior Metal Door Gate Bolt Latch 7.wav', 0.0, 0.5, fout=0.15)
s = then(bolt, cut(R + 'ResonantRustyDoor_scrape_short_05.wav', 0.0, 1.6, fin=0.03, fout=0.45), 0.22)
said('steeldoor', 'a gate bolt (344 Audio), then the rusty door dragged (Alex Lane)', write('steeldoor', s))
s = then(cut(K, 0.53, 0.80, fout=0.06), cut(R + 'ResonantRustyDoor_ronk_medium_08.wav', 0.2, 1.8, fout=0.5), 0.2)
said('steeldoor', 'the industrial latch (The Sound Keeper), then the rusty door groaning (Alex Lane)', write('steeldoor', s))
# (its hinge is 8 dB under its latch at the loudest and far less on the whole, so the latch is held back)
said('steeldoor', 'the industrial door alone at 0.50-1.70: the latch, then its hinge', write('steeldoor', driven(cut(K, 0.5, 1.7, fout=0.15), 2.5)))

# ---- boards: a snap and what falls after it, a fence coming apart, and three laid together from two recordings:
# wood tearing and then a panel landing, a crack and then a sheet of plywood dropped from a metre, a plank dropped
# and then one that lands and wobbles. (Got Wood's drops are onto board, not concrete: no plank on concrete here.) ----
W = '2017/Double Trouble Audio - Wood Impacts and Debris/'
F = '2019/InspectorJ - Wooden Fence Destruction/'
said('boards', 'wood_breaking_cracking_snapping..._13 (Matt Script), whole', write('boards', cut('2019/Matt Script - You Me & Debris/wood_breaking_cracking_snapping_breaking_peeling_bones_break_snap_crack_13.wav', 0.05, 1.25, fout=0.1)))
said('boards', 'Destruction_Wooden_2 (InspectorJ) at 0-1.15', write('boards', cut(F + 'Destruction_Wooden_2.wav', 0.0, 1.15, fout=0.2)))
s = then(cut('2017/Double Trouble Audio - Tools and Wood/Wooden Tearing 09.wav', fout=0.05), cut(F + 'Dropping_WoodPanel_Multi_6.wav', 0.0, 0.85), 0.4, 0.9)
said('boards', 'Wooden Tearing 09 (Double Trouble), then Dropping_WoodPanel_Multi_6 (InspectorJ)', write('boards', s))
s = then(cut(W + 'Impacts Soft - Short, Crack.wav', fout=0.05), cut('2018/Gibson and Ansell - Got Wood/PlywoodOffcut_2x33x35cm_RandomlyDropped100cmOntoMDF_Se2200A_Medium.wav', 5.15, 6.28), 0.3, 0.9)
said('boards', 'Impacts Soft - Short, Crack (Double Trouble), then the plywood offcut dropped (Got Wood)', write('boards', s))
s = then(cut(W + 'Drop Soft - Single Plank, Drop 02.wav', fout=0.05), cut(W + 'Impacts Hard - Short Wobbly Tail 01.wav', fout=0.1), 0.36, 0.8)
said('boards', 'Drop Soft - Single Plank, Drop 02, then Impacts Hard - Short Wobbly Tail 01 (Double Trouble)', write('boards', s))

# ---- shutter: a garage door, heard from inside. The recording is two runs of eleven seconds; the first ends
# quietly and the second with a bang on the floor, so the first is the one going up. One take is how it sets off
# (the clunk, then the run), the other how it arrives (the run, and the stop at the top, which is in the recording).
# The run is some 25 dB under its own clunks, so those are held back. ----
G = '2020/Wav Junction Sound Effects - Doors/0016_Garage_Door_Following_Door_Interior.wav'
said('shutter', '0016_Garage_Door at 0.77-3.37, setting off', write('shutter', driven(cut(G, 0.77, 3.37, fout=0.35), 2.5)))
said('shutter', '0016_Garage_Door at 9.66-12.30, arriving', write('shutter', driven(cut(G, 9.66, 12.30, fin=0.05, fout=0.1), 2.5)))

# ---- lever: a breaker in an electrical panel thrown on (one sharp knock, most of it between 150 and 600 Hz), and
# the power lever of an old aeroplane pushed to its stop (the slide, then the knock, lower still). The one called
# "Designed Mega Steam Lever" is three seconds of steam and is left out. ----
said('lever', 'Switch,ElectricalPanelBreaker,On (UberDuo) at 0.02-0.50', write('lever', cut('2018/UberDuo - The Cabin Audio Playset/Switch,ElectricalPanelBreaker,On.wav', 0.02, 0.5, fout=0.12)))
said('lever', 'Me_109 power lever (Pole Position) at 1.90-2.72', write('lever', cut('2018/Pole Position - Messerschmitt Bf109 G4/Me_109_t7_foley_power_lever_DPA4017.wav', 1.9, 2.72, fin=0.02, fout=0.12)))

# ---- power: both are from libraries of electromagnetic fields, and both measure as the mains itself (50 Hz and its
# odd multiples). The first is something switched on: a thump, then its hum, which is faint. The second is a hum that swells of its own accord
# over a second and holds; it is faded out over the last second and a half. The hum is kept well under the thump,
# since a hum is as loud all the way through as its peak is. ----
on = cut('2020/Sound Sower - Electric Field/Electric, Switch ON OFF, power, turn-on, medium frequency, motor, pulse, hum.wav', 0.08, 1.6, fin=0.002, fout=1.0)
hum = cut('2020/Systematic-Sound - Sound Themes - Electro Magnetic 01/Electro Magnetic Fields - Hums Bass-08.wav', 1.55, 5.45, fin=0.1, fout=1.5)
said('power', 'the switch-on (Sound Sower), with Hums Bass-08 at 1.55-5.45 (Systematic Sound) swelling under it', write('power', then(on, hum, 0.0, 0.45), 0.75))

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items()})

# ---- every file just written is read back, to see that it decodes and how long it is ----
for group in GROUPS:
    for f in manifest[group]:
        a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(OUT, f), '-f', 'f32le', '-ac', '1', '-'], capture_output=True, check=True).stdout, dtype=np.float32)
        if not len(a): sys.exit(f'{f} does not decode')
        print(f'  {f}: {len(a) / SR:.2f} s, peak {np.max(np.abs(a)):.2f}, {os.path.getsize(os.path.join(OUT, f)) // 1024} KB')
