# The heavy one's footfalls, cut out of recordings from the Sonniss GDC bundles (games-only licence: the cut files ship
# inside the build and are never handed on as files; nothing here is sent anywhere, it is all done on this machine).
# Adds two groups to public/audio and its manifest, leaving the rest as it is:
#   tread   his foot coming down, heard through the air from where he is: a body's weight landing on concrete or on
#           packed earth, some with the grit of a landing on stones under it. This is what a wall dulls.
#   thud    the same footfall as it comes through the floor and up through your boots into the microphone: a low knock
#           with nothing above 150 Hz in it, played into the microphone itself (src/audio.js, `thud`), louder the
#           nearer he is. The recordings sit at 33 to 100 Hz; each is played faster or slower here so that its weight
#           is near 80 Hz, where headphones and ordinary speakers still give it.
#   python -I tools/tread-sounds.py      (the recordings not already had are fetched by fetch-stairwell-tread.mjs)
# Nobody listened while these were chosen: every cut below was placed by measuring the recording (where its events
# are, how long, where their weight sits) and by what its file is called. Times are seconds into the recording.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
GROUPS = ('tread', 'thud')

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
    return f'{name} {len(a) / SR:.2f} s, peak {peak:.2f}, rms {20 * np.log10(rms + 1e-9):.0f} dB'

def faded(s, fin=0.003, fout=0.08):
    s = s.copy()
    fi, fo = max(1, int(fin * SR)), min(int(fout * SR), len(s) // 2)
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def cut(rel, lo=0.0, hi=None, fin=0.003, fout=0.08, rate=1.0):
    a = read(rel)
    s = a[int(lo * SR): int(hi * SR) if hi else len(a)]
    if rate != 1:
        # (played at another speed: its pitch and its length move together, as a tape's would)
        n = int(len(s) / rate)
        s = np.interp(np.arange(n) * rate, np.arange(len(s)), s).astype(np.float32)
    return faded(s, fin, fout)

def then(first, second, at, share=0.85):
    """One recording, and a second laid in `at` seconds after the first begins, its peak at a share of the first's."""
    first = first / (np.max(np.abs(first)) + 1e-9)
    second = second * (share / (np.max(np.abs(second)) + 1e-9))
    out = np.zeros(max(len(first), int(at * SR) + len(second)), dtype=np.float32)
    out[:len(first)] += first
    out[int(at * SR): int(at * SR) + len(second)] += second
    return out

def weight(a):
    """Where half of its weight lies below (Hz), and how much of it a 170 Hz microphone lets by."""
    f = np.abs(np.fft.rfft(a * np.hanning(len(a)), 1 << 16)) ** 2
    fr = np.fft.rfftfreq(1 << 16, 1 / SR)
    return fr[np.searchsorted(np.cumsum(f) / f.sum(), 0.5)], float(f[fr > 170].sum() / f.sum())

def said(group, what, line, a):
    half, over = weight(a)
    print(f'{group}: {line}, half its weight below {half:.0f} Hz, {over * 100:.0f}% of it over 170 Hz  <- {what}', flush=True)

def find(year, part):
    for d in os.listdir(os.path.join(SON, str(year))):
        if part in d: return f'{year}/{d}/'
    sys.exit(f'no library like {part} in {year}')

FALL = find(2019, 'Bodyfall')
CONCRETE = FALL + 'RL_bodyfall_Concrete_Generic_Feet_Mid_Mono_Med_Impact_02.wav'   # a body landing on its feet on concrete
EARTH = FALL + 'RL_bodyfall_Dirt_M4_Close_Stereo_Hard_Impact_10.wav'               # a hard fall onto packed earth
LAND = find(2017, 'Extended Footsteps') + '289_Foley_Footsteps_Rocks_Sneaker_Jump_Land_On_Two_Feet_Close.wav'  # ten landings on stones
DEEP = find(2019, 'Baxter Audio - IMPACT') + '10 Hit Deep Thud.wav'
LOW = find(2020, 'Hit & Punch') + 'IMPACT_LOW_THUD_10.wav'
PUNCH = find(2020, 'Hit & Punch') + 'PUNCH_PERCUSSIVE_HEAVY_06.wav'

# ---- tread: the weight of a landing (concrete: the blow is 0.03 s into the cut; earth: at once), alone or with the
# grit of one of the landings on stones under it, quieter. Each landing is used once. All written as loud as one
# another on average, so that no footfall of his stands out from the rest. ----
concrete = lambda: cut(CONCRETE, 0.115, 0.33, fout=0.1)
earth = lambda: cut(EARTH, 0.05, 0.27, fout=0.1)
takes = [
    ('concrete', concrete()),
    ('earth', earth()),
    ('concrete + landing at 4.05', then(concrete(), cut(LAND, 4.045, 4.19, fout=0.06), 0.025, 0.6)),
    ('earth + landing at 5.06', then(earth(), cut(LAND, 5.055, 5.2, fout=0.06), 0.0, 0.55)),
    ('concrete + landing at 1.00', then(concrete(), cut(LAND, 0.995, 1.15, fout=0.06), 0.025, 0.7)),
    ('earth + landing at 9.16', then(earth(), cut(LAND, 9.155, 9.3, fout=0.06), 0.0, 0.5)),
]
levels = [float(np.sqrt(np.mean((a / (np.max(np.abs(a)) + 1e-9)) ** 2))) for _, a in takes]
quietest = min(levels)
for (what, a), level in zip(takes, levels):
    said('tread', what, write('tread', a, 0.85 * quietest / level), a)

# ---- thud: four low knocks, each brought to about 80 Hz and kept short (he puts a foot down more than once a second) ----
for what, a in (
    ('deep thud, its first blow, 2.3 times as fast', cut(DEEP, 0.09, 0.56, fout=0.12, rate=2.3)),
    ('deep thud, its second, 1.7 times as fast', cut(DEEP, 0.75, 1.12, fout=0.12, rate=1.7)),
    ('low thud, 1.6 times as fast', cut(LOW, 0.0, 0.16, fout=0.03, rate=1.6)),
    ('heavy punch, 0.85 times as fast', cut(PUNCH, 0.015, 0.14, fout=0.03, rate=0.85))):
    said('thud', what, write('thud', a), a)

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items() if k in GROUPS})
for group in GROUPS:
    for f in manifest[group]:
        a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(OUT, f), '-f', 'f32le', '-ac', '1', '-'], capture_output=True, check=True).stdout, dtype=np.float32)
        if not len(a): sys.exit(f'{f} does not decode')
        print(f'  {f}: {len(a) / SR:.2f} s, peak {np.max(np.abs(a)):.2f}, {os.path.getsize(os.path.join(OUT, f)) // 1024} KB')
