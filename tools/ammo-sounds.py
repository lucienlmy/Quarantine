# What taking ammunition sounds like, cut out of recordings from the Sonniss GDC bundles (games-only licence: the cut
# files ship inside the build and are never handed on as files; nothing here is sent anywhere, it is all done on this
# machine). Adds two groups to public/audio and its manifest, leaving the rest as it is:
#   ammo     rounds bought from a steel tin: its clasp let go, the lid, a handful of rounds, a magazine pushed home
#   pickup   a tin found on the floor and emptied into your pockets: the rounds and the magazine, no clasp
#   tin      a small steel box coming to rest on a hard floor: heard from where one has been left
#   crate    an army crate opened: its latches thrown, its lid creaking up and coming against its stop
#   python -I tools/ammo-sounds.py       (the recordings are fetched by fetch-stairwell-ammo.mjs in the Sonniss folder)
# Nobody listened while these were chosen: every cut below was placed by measuring the recording (where its events
# are, how long, where their weight sits) and by what its file is called. Times are seconds into the recording.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
GROUPS = ('ammo', 'pickup', 'tin', 'crate')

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

def find(year, part):
    """A library's folder, by a part of its name (some have characters a console cannot print)."""
    for d in os.listdir(os.path.join(SON, str(year))):
        if part in d: return f'{year}/{d}/'
    sys.exit(f'no library like {part} in {year}')
LATCH = find(2017, 'Latchlocker')
LID = find(2017, 'Metal Contact') + 'contact small metal box lid scrapes with metal muted mono.wav'
ROUNDS = find(2020, 'Casings Shell') + '9 mm x 21  - Casings Shell & Cartdridges - Roll on Concrete Floor - Outdoor.wav'
MAG = find(2016, 'Various Gun Foley') + 'Heckler_&_Koch_G36C_5.56mm_foley_close_up_MKH60_mag_in_&_out.wav'
# ---- ammo: a steel clasp snaps open, the lid scrapes up, brass is gathered, a magazine goes home. Three, each from
# other moments of the same recordings, so that no two buys are quite alike. ----
for clasp, (c0, c1), (l0, l1), (r0, r1), (m0, m1) in (
    ('Latchlocker,steel,lever,small,close,release,squeak,snap,ring.wav', (0.42, 1.0), (0.34, 0.62), (13.76, 14.33), (6.37, 6.68)),
    ('Latchlocker,cable,steel,wood,room,channel,slide,catch,alt2.wav', (0.19, 1.08), (6.70, 6.85), (19.97, 20.67), (11.33, 11.61)),
    ('Latchlocker,steel,lever,small,close,release,squeak,snap,ring.wav', (0.42, 0.8), (23.75, 23.96), (11.14, 11.74), (15.93, 16.21))):
    a = cut(LATCH + clasp, c0, c1, fout=0.15)
    a = then(a, cut(LID, l0, l1, fout=0.05), 0.22, 0.55)
    a = then(a, cut(ROUNDS, r0, r1, fout=0.12), 0.5, 0.5)
    a = then(a, cut(MAG, m0, m1, fout=0.06), 1.05, 0.75)
    # (all three as loud as one another on average: the second's clasp is a long slide, far denser than a snap)
    level = float(np.sqrt(np.mean((a / (np.max(np.abs(a)) + 1e-9)) ** 2)))
    said('ammo', f'{clasp[:40]} + lid {l0} + rounds {r0} + magazine {m0}', write('ammo', a, min(0.8, 0.045 / level)))
# ---- tin: a small metal box struck and settling (its lid's ring is in it) ----
for lo, hi in ((8.83, 9.45), (13.07, 13.75), (3.40, 4.05)):
    said('tin', f'small metal box {lo}', write('tin', cut(LID, lo, hi, fout=0.2)))
# ---- crate: two latches let go one after the other, the lid's creak as it is lifted (the first half second of an old
# chest being handled), and the low knock of it coming to rest (from the same chest's lid falling shut, quieter). The
# page's lid begins to rise 0.22 s in and is up at 0.8 s. ----
CHEST = find(2020, 'Closets Small Doors') + 'CST_Chest_Ancient_Close2_SFXWiz.wav'
for first, second, (k0, k1) in (
    ('Latchlocker,steel,lever,small,close,release,squeak,snap,ring.wav', 'Latchlocker,aluminum,link,jostle,slide,click,out,over.wav', (1.28, 1.62)),
    ('Latchlocker,steel,lever,small,close,release,squeak,snap,ring.wav', 'Latchlocker,cable,steel,wood,room,channel,slide,catch,alt2.wav', (1.03, 1.28))):
    a = cut(LATCH + first, 0.42, 0.75, fout=0.12)
    a = then(a, cut(LATCH + second, 0.06 if 'aluminum' in second else 0.75, 0.4 if 'aluminum' in second else 1.08, fout=0.1), 0.1, 0.7)
    a = then(a, cut(CHEST, 0.03, 0.55, fin=0.02, fout=0.15), 0.22, 0.9)
    a = then(a, cut(CHEST, k0, k1, fout=0.12), 0.76, 0.5)
    said('crate', f'{first[:28]} + {second[:28]} + chest creak + its lid at {k0}', write('crate', a))
# ---- pickup: the rounds and the magazine only, shorter ----
for (r0, r1), (m0, m1) in (((2.82, 3.40), (18.09, 18.45)), ((14.60, 14.78), (20.32, 20.68)), ((8.73, 8.94), (23.15, 23.37))):
    a = then(cut(ROUNDS, r0, r1, fout=0.1), cut(MAG, m0, m1, fout=0.06), 0.3, 0.9)
    said('pickup', f'rounds {r0} + magazine {m0}', write('pickup', a))
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items()})

# ---- every file just written is read back, to see that it decodes and how long it is ----
for group in GROUPS:
    for f in manifest[group]:
        a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(OUT, f), '-f', 'f32le', '-ac', '1', '-'], capture_output=True, check=True).stdout, dtype=np.float32)
        if not len(a): sys.exit(f'{f} does not decode')
        print(f'  {f}: {len(a) / SR:.2f} s, peak {np.max(np.abs(a)):.2f}, {os.path.getsize(os.path.join(OUT, f)) // 1024} KB')
