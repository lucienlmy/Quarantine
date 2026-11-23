# What the creatures sound like, cut out of recordings from the Sonniss GDC bundles (games-only licence: the cut files
# ship inside the build and are never handed on as files, so public/audio is kept out of any repository). Adds four
# groups to public/audio and its manifest, leaving what tools/sounds.py made as it is:
#   cry    the noise one makes as it comes for you: screams and cries of pain, no words (no woman's scream: the designer,
#          2026-11-20, asked for the one there was to go; the rest he called not bad)
#   hurt   struck by a round: a short one
#   bite   what is heard at the camera when one gets a blow in
#   feet   bare feet on a hard floor
# and four for what happens to bodies:
#   pain   the wearer, struck: a man's grunts and shouts (the ones that were wrong for a creature are right for you)
#   gore   a round through bone: a shot in the head
#   meat   a round into a body, wet (laid over the one dry hit there was)
#   heart  a heartbeat, going round: heard when one more blow will kill you. A real one, taken with a stethoscope
#          (the first was a designed pulse, which the designer heard as thumps made by code, 2026-11-21)
#   splat  blood landing on a hard floor
#   python -I tools/voices.py            (SONNISS_DIR=<folder> if the recordings are somewhere else)
# Long takes are cut where they fall quiet; every piece is brought to one peak.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000

def read(rel):
    path = os.path.join(SON, rel)
    if not os.path.exists(path): sys.exit(f'missing recording: {path}')
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).copy()

manifest = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf-8'))
for group in ('cry', 'hurt', 'bite', 'feet', 'pain', 'gore', 'meat', 'heart', 'splat'):
    for f in manifest.pop(group, []):
        if os.path.exists(os.path.join(OUT, f)): os.remove(os.path.join(OUT, f))

def write(group, a, peak=0.8):
    a = a * (peak / (np.max(np.abs(a)) + 1e-9))
    name = f'{group}_{len(manifest.get(group, [])):02d}'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, f'{name}.ogg')], input=a.astype(np.float32).tobytes(), check=True)
    manifest.setdefault(group, []).append(f'{name}.ogg')

def env(a, ms=20):
    w = int(ms / 1000 * SR)
    return np.sqrt(np.convolve(a * a, np.ones(w, dtype=np.float32) / w, mode='same'))

def faded(s, fin=0.004, fout=0.08):
    s = s.copy()
    fi, fo = int(fin * SR), min(int(fout * SR), len(s) // 3)
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def pieces(a, floor=0.06, gap=0.28, least=0.3, most=4.0):
    """The stretches of a take with sound in them: above a share of its loud level, joined across short quiet gaps."""
    e = env(a)
    on = e > floor * np.percentile(e, 99)
    edges = np.flatnonzero(np.diff(on.astype(np.int8)))
    if on[0]: edges = np.r_[0, edges]
    if on[-1]: edges = np.r_[edges, len(a) - 1]
    spans = [[int(edges[i]), int(edges[i + 1])] for i in range(0, len(edges) - 1, 2)]
    joined = []
    for s in spans:
        if joined and s[0] - joined[-1][1] < gap * SR: joined[-1][1] = s[1]
        else: joined.append(s)
    out = []
    for lo, hi in joined:
        lo, hi = max(0, lo - int(0.02 * SR)), min(len(a), hi + int(0.12 * SR))
        if least * SR <= hi - lo <= most * SR: out.append(faded(a[lo:hi]))
    return out

def whole(rel): return faded(read(rel))
def said(group, rel, got): print(f'{group}: {len(got)} from {os.path.basename(rel)[:60]} ({", ".join(f"{len(s) / SR:.1f}" for s in got)} s)', flush=True)

# ---- cry ----
for rel, kw in (
    ('2016/MatiasMacSD - INFECTED ZONE/ZombieVocalizationsGeneral_003.wav', {}),
    ('2018/Airborne Sound - Human/Scream,Male,Mid Thirties,Mouth Covered,Gasps,Fast,Shriek,Panic.wav', {'gap': 0.2}),
):
    got = pieces(read(rel), **kw)
    for s in got: write('cry', s)
    said('cry', rel, got)
for rel in (
    '2016/Bottle Rocket Fx - Scream/Scream_Frightened_Male_BB_07_SCREAM LIBRARY_BRFX-004.wav',
    '2019/Glitchedtones - Zombie/Zombie Subject B Groan (8).wav',
    '2019/Glitchedtones - Zombie/Zombie Subject B Hiss (1).wav',
):
    write('cry', whole(rel)); said('cry', rel, [whole(rel)])

# ---- hurt ----
# (only what was recorded as one of them. The three there were of a man hurt, a grunt and two shouts, are out, and the
# man's shout of pain that was among the cries: the designer, 2026-11-20, "a man going 'aahhh' like he's just being hit ...
# it sounds more like a normal person than a zombie".)
for rel in (
    '2019/Glitchedtones - Zombie/Zombie Groan Pitched Down (6).wav',
    '2019/Glitchedtones - Zombie/Zombie Subject B Groan (8).wav',
    '2019/Glitchedtones - Zombie/Zombie Subject B Hiss (1).wav',
):
    write('hurt', whole(rel)); said('hurt', rel, [whole(rel)])

# ---- bite ----
rel = '2016/MatiasMacSD - INFECTED ZONE/BiteCreakBloodJuicy_002.wav'
got = pieces(read(rel), least=0.15, most=2.5)
for s in got: write('bite', s, 0.7)
said('bite', rel, got)

# ---- feet: single steps out of a walk on hardwood, the middle of the range by loudness ----
rel = '2018/Joshua Reinhardt - Ultimate Bare Feet Expansion/Bare_Feet_HW4_MED_WALK.L.wav'
a = read(rel)
got = pieces(a, floor=0.12, gap=0.08, least=0.08, most=0.6)
got.sort(key=lambda s: float(np.sqrt(np.mean(s * s))))
got = got[len(got) // 5: len(got) - len(got) // 8 or None]
got = got[::max(1, len(got) // 10)][:10]
for s in got: write('feet', s, 0.7)
said('feet', rel, got)

# ---- pain ----
for rel in (
    '2016/Bottle Rocket Fx - Scream/Grunt_Pain_Male_BB_10_SCREAM LIBRARY_BRFX-004.wav',
    '2019/Articulated Sounds - Fight Vocalizations/EMOTE Joshua, Man, Pain Hurt Grunt Big 03.wav',
    '2016/SoundBits -  Screams & Shouts 2 - Humans/Male_Grunt-Shout_317.wav',
    '2016/SoundBits -  Screams & Shouts 2 - Humans/Male_Shout-of-Pain_132.wav',
):
    write('pain', whole(rel)); said('pain', rel, [whole(rel)])

# ---- gore, meat: the loudest stretch of each take, no longer than a second ----
def hit(rel, most=1.0):
    got = pieces(read(rel), floor=0.1, gap=0.12, least=0.08, most=6.0)
    s = max(got, key=lambda x: float(np.max(np.abs(x)))) if got else whole(rel)
    return faded(s[:int(most * SR)], fout=0.15)
G = '2015/Timothy McHugh - Gorification [HD]/'
for rel in (G + 'gore - bone break wet juicy - hard - 2.wav', G + 'gore - crunchy flesh impact and blood squirt - hard -  8.wav', G + 'gore - flesh and bone crunch - hard - 5.wav', G + 'gore - flesh and bone crunch wet - hard - 4.wav'):
    s = hit(rel); write('gore', s); said('gore', rel, [s])
for rel in (G + 'gore - flesh guts gore impact blood squirt wet - hard - 49.wav', G + 'gore - flesh guts gore impact blood squirt wet - medium - 104.wav', '2016/SoundBits -  Just Gore - Add On/Stab_Punch_Hit_136.wav'):
    s = hit(rel, 0.7); write('meat', s); said('meat', rel, [s])
# (a head going: the whole of it)
s = hit('2018/SoundMorph - Gore/GORE - Head_Explode_6.wav', 1.6); write('gore', s); said('gore', 'Head_Explode_6', [s])
# ---- splat ----
got = pieces(read('2018/SoundMorph - Gore/GORE - Blood_Splatter_Concrete_Small_4.wav'), floor=0.1, gap=0.15, least=0.12, most=2.0)[:6]
for s in got: write('splat', s, 0.7)
said('splat', 'Blood_Splatter_Concrete_Small_4', got)
s = hit('2016/SoundBits -  Just Gore - Add On/Splatter_Splat_153.wav', 1.2); write('splat', s, 0.7); said('splat', 'Splatter_Splat_153', [s])

# ---- heart: seven beats of a real one, cut where a beat begins so that it goes round without a join. What a
# stethoscope hears is nearly all under 150 Hz, which small speakers do not give: it is driven a little, so each beat
# has some body higher up too, and so it is heavy. ----
a = read('2016/ShapingWaves -  STETHOSCOPE/SW002_Stethoscope_Chest_Heart_Heartbeat_Blood_Flow_A.wav')
w = int(0.03 * SR); env = np.sqrt(np.convolve(a * a, np.ones(w, dtype=np.float32) / w, mode='same'))
on = env > 0.35 * np.percentile(env, 99.5)
starts = [int(x) for x in np.flatnonzero(on[1:] & ~on[:-1])]
beats = [x for i, x in enumerate(starts) if i == 0 or x - starts[i - 1] > 0.18 * SR]
firsts = [b for i, b in enumerate(beats[:-1]) if beats[i + 1] - b < 0.55 * SR]  # (the first thump of each pair)
lo, hi = firsts[2] - int(0.06 * SR), firsts[9] - int(0.06 * SR)
h = a[lo:hi + int(0.05 * SR)].astype(np.float64)
h = h / (np.max(np.abs(h)) + 1e-9)
h = np.tanh(h * 3.2) / np.tanh(3.2)  # (driven)
f = int(0.05 * SR); n = len(h) - f
head, tail = h[:n].copy(), h[n:]
t = np.linspace(0, 1, f)
head[:f] = head[:f] * np.sin(t * np.pi / 2) + tail * np.cos(t * np.pi / 2)
write('heart', head.astype(np.float32), 0.9); said('heart', f'stethoscope, {len(firsts)} beats found, {(hi - lo) / SR / 7:.2f} s apart', [head])

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items()})
