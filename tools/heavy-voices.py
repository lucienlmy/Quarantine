# What the heavy one sounds like (the big, fat, slow creature), cut out of recordings from the Sonniss GDC bundles
# (games-only licence: the cut files ship inside the build and are never handed on as files, so public/audio is kept
# out of any repository; nothing here is sent anywhere, it is all done on this machine). Adds three groups to
# public/audio and its manifest, leaving what tools/sounds.py, tools/voices.py and tools/door-sounds.py made as it is:
#   hcry   the noise he makes coming at you: growls, a roar, a taunt, a low growl held in the throat. 0.8 to 2.6 s,
#          each one utterance
#   hhurt  struck by a round: a short grunt, 0.3 to 1.2 s
#   hdie   going down: 1.0 to 3.0 s
#   python -I tools/heavy-voices.py      (SONNISS_DIR=<folder> if the recordings are somewhere else; they are fetched
#                                         by fetch-stairwell-heavy.mjs in that folder)
# Nobody listened while these were chosen: every cut below was placed by measuring the recording (where it is loud,
# for how long, where its weight sits in the spectrum, what pitch the voice holds) and by what its file is called.
# The times are seconds into the recording. Each take is a stretch of one recording, faded at its ends and brought
# to one peak; nothing is laid over anything, pitched or made by the script.
# What "deep" is measured by, printed for every take and, beside them, for the cries the other creatures have
# (cry_*.ogg, from tools/voices.py): the spectral centroid (the frequency its energy balances on, from 20 Hz up) and
# the share of its energy under 300 Hz.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
GROUPS = {'hcry': (0.8, 2.6), 'hhurt': (0.3, 1.2), 'hdie': (1.0, 3.0)}  # (how long a take of each may be, seconds)

def decode(path):
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).copy()

def read(rel):
    path = os.path.join(SON, rel)
    if not os.path.exists(path): sys.exit(f'missing recording: {path}')
    return decode(path)

manifest = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf-8'))
for group in GROUPS:
    for f in manifest.pop(group, []):
        if os.path.exists(os.path.join(OUT, f)): os.remove(os.path.join(OUT, f))

def write(group, a, peak=0.8):
    lo, hi = GROUPS[group]
    if not lo <= len(a) / SR <= hi: sys.exit(f'{group}: a take of {len(a) / SR:.2f} s, outside {lo} to {hi} s')
    a = a * (peak / (np.max(np.abs(a)) + 1e-9))
    name = f'{group}_{len(manifest.get(group, [])):02d}'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, f'{name}.ogg')], input=a.astype(np.float32).tobytes(), check=True)
    manifest.setdefault(group, []).append(f'{name}.ogg')
    return name

def faded(s, fin=0.004, fout=0.08):
    s = s.copy()
    fi, fo = int(fin * SR), min(int(fout * SR), len(s) // 2)
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def cut(rel, lo=0.0, hi=None, fin=0.004, fout=0.08):
    a = read(rel)
    return faded(a[int(lo * SR): int(hi * SR) if hi else len(a)], fin, fout)

def depth(a):
    """(spectral centroid in Hz, share of the energy under 300 Hz), of everything from 20 Hz up."""
    n = 4096
    if len(a) < n: a = np.r_[a, np.zeros(n - len(a), dtype=np.float32)]
    w = np.hanning(n)
    p = np.zeros(n // 2 + 1)
    for i in range(0, len(a) - n + 1, n // 2): p += np.abs(np.fft.rfft(a[i:i + n] * w)) ** 2
    f = np.fft.rfftfreq(n, 1 / SR)
    p[f < 20] = 0
    return float((f * p).sum() / (p.sum() + 1e-20)), float(p[f < 300].sum() / (p.sum() + 1e-20))

def take(group, rel, lo=0.0, hi=None, fin=0.004, fout=0.08, what=''):
    name = write(group, cut(rel, lo, hi, fin, fout))
    print(f'{name}  <- {os.path.basename(rel)[:46]} at {lo:.2f}-{f"{hi:.2f}" if hi else "its end"}{", " + what if what else ""}', flush=True)

T = '2017/Gamemaster Audio - Troll Monster Vocalizations/'
G = '2018/Olivier Girardot - Monsters/Monster Growls 4.wav'
Z = '2015/Coll Anderson - Monster Zombie Vocal/'

# ---- hcry ----
# The troll (the mirror has four of its files): its long growl, 3.4 s of one breath, of which the first 2.6 are kept
# (half its energy is under 150 Hz, and the rasp over it sits at 1.5 to 5 kHz); its taunt, which is one held roar of
# 2.3 s at a steady pitch near 170 Hz and then, after a breath, a short bark: the roar and the bark are a take each.
take('hcry', T + 'troll_monster_growl_long_05.wav', 0.05, 2.65, fout=0.5, what='the first 2.6 s of one long growl')
take('hcry', T + 'troll_monster_taunt_03.wav', 0.0, 2.5, fin=0.01, fout=0.4, what='the held roar')
take('hcry', T + 'troll_monster_taunt_03.wav', 3.95, 4.8, fin=0.03, what='the bark after it')
# Six growls in one recording, with silence between them: five here (the sixth, the short one, is among the grunts).
# The lowest there are: a voice near 100 Hz, four fifths of the energy under 150 Hz.
for lo, hi in ((0.13, 1.47), (2.58, 4.58), (4.81, 6.59), (10.24, 12.04), (12.43, 14.55)):
    take('hcry', G, lo, hi, fout=0.1, what='one growl of six')
# A large beast's taunt, whole: a snarl, then a low roar that dies away.
take('hcry', '2018/SoundMorph - Monster Within/Monster Within - Large Beast - Taunt2Stun03.wav', 0.0, 2.5, fout=0.25, what='whole')
# A monster's rage: the recording is two cries with 0.3 s of near silence between; this is the second, the louder,
# which falls from a snarl to a growl (the recording ends before it has died away, so it is faded out).
take('hcry', Z + 'EFX SD Rage Monster 13 B.wav', 1.4, None, fin=0.03, fout=0.25, what='the second of two cries')
# An aggressive zombie: 4.4 s of one pulsing growl (a voice near 135 Hz); this is its last two pulses and the way it
# dies away, cut in where it dips between pulses. (The other stretches of this recording, and the other two zombies
# of the library, sit at 600 to 2800 Hz: hisses and shrieks, no lower than the cries the others have.)
take('hcry', Z + 'EFX SD Aggressive Zombie 34 C.wav', 12.38, 14.9, fin=0.08, fout=0.15, what='the end of one long growl')
# A man's own throat, nothing done to it: a low growl held steady for five seconds (the voice creaks near 50 Hz),
# of which 2.2 s are taken and faded at both ends. The nearest there is to heavy breathing with a voice in it.
take('hcry', '2017/Eiravaein Sound - Mouthy/Mouthy,growl,sustained,low,steady.wav', 0.3, 2.5, fin=0.12, fout=0.5, what='2.2 s of a held growl')

# ---- hhurt ----
take('hhurt', T + 'troll_monster_hurt_pain_01.wav', 0.0, 0.65, what='whole')
take('hhurt', G, 8.1, 9.1, fout=0.1, what='the short growl of the six')
# (three short barks at the end of a recording of a monster's moans, half a second each, 0.4 to 0.8 s apart)
for lo, hi in ((8.61, 9.36), (9.57, 10.23), (10.86, 11.5)):
    take('hhurt', Z + 'EFX SD Monster Voices 11 A.wav', lo, hi, what='one bark of three')
take('hhurt', '2018/Articulated Sounds - Yeti Monster/MONSTER Yeti grumble 02.wav', 0.05, 1.2, fin=0.02, what='whole')

# ---- hdie ----
take('hdie', T + 'troll_monster_death_01.wav', 0.0, 2.7, fout=0.15, what='whole: a cry that sinks, then a rattle')
take('hdie', '2020/David Dumais Audio - Monster Sound FX Pack 1/Monster9_Death10.wav', 0.0, 1.2, fout=0.12, what='whole')
take('hdie', '2016/SoundBits -  Screams & Shouts 2 - Monsters/Monster_Pain_Death_121.wav', 0.02, 1.4, fout=0.15, what='whole: a shout, then a second of moan')

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items()})

# ---- every file just written is read back, to see that it decodes, how long it is and how deep; then the same two
# measures of the cries the other creatures have ----
def measured(f):
    a = decode(os.path.join(OUT, f))
    if not len(a): sys.exit(f'{f} does not decode')
    c, low = depth(a)
    print(f'  {f}: {len(a) / SR:.2f} s, peak {np.max(np.abs(a)):.2f}, rms {20 * np.log10(np.sqrt(np.mean(a * a)) + 1e-9):.0f} dB, centroid {c:.0f} Hz, under 300 Hz {low * 100:.0f}%, {os.path.getsize(os.path.join(OUT, f)) // 1024} KB')
    return c, low
def middle(group, got): print(f'{group}: {len(got)} takes, centroid {np.median([c for c, _ in got]):.0f} Hz in the middle ({min(c for c, _ in got):.0f} to {max(c for c, _ in got):.0f}), under 300 Hz {np.median([l for _, l in got]) * 100:.0f}% in the middle ({min(l for _, l in got) * 100:.0f} to {max(l for _, l in got) * 100:.0f})', flush=True)
for group in (*GROUPS, 'cry'):
    if manifest.get(group): middle(group, [measured(f) for f in manifest[group]])
