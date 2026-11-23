# What the title and the menus sound like, cut out of recordings from the Sonniss GDC bundles (games-only licence: the
# cut files ship inside the build and are never handed on as files; nothing here is sent anywhere, it is all done on
# this machine). The recordings are fetched by fetch-stairwell-title.mjs in the Sonniss folder.
#   python -I tools/title-sounds.py
#
# The menus' own sounds (groups in public/audio's manifest; played outside the camera's microphone, src/audio.js `ui`):
#   ui_move     the line chosen moves: a controller's button going down, the lightest click there is
#   ui_tick     a setting changes: the same button coming up, higher and shorter
#   ui_choose   something is chosen: a small firm button, pressed and let go
#   ui_back     back a page: a duller switch
#   ui_on       the camera comes on: a camera's own catch, then its four quick pips
#   ui_rec      recording begins: the button, then two short beeps
#   ui_pause    recording is held: the button, then one long beep
#   ui_resume   ... and goes on: the button, then one short beep
# The title's music (public/audio/music/, not in the manifest: a piece is fetched when it is wanted). Three beds, not
# tunes: each a stretch of one long held recording, chosen where it is steadiest, its end laid over its beginning so
# that it goes round without a join, all as loud as one another.
#   music_00   "DREAD"      a wide horror bed: weight from 40 Hz up to 1 kHz
#   music_01   "UNDERTOW"   a dark, eerie drone almost all below 250 Hz, with a swirling wind laid quietly over it
#   music_02   "HAUNTING"   more happens in it: it swells and falls by several dB
# Nobody listened while these were chosen: every cut below was placed by measuring the recording (where its events
# are, how long, how steady, where their weight sits) and by what its file is called. Times are seconds in.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
GROUPS = ('ui_move', 'ui_tick', 'ui_choose', 'ui_back', 'ui_on', 'ui_rec', 'ui_pause', 'ui_resume')

def find(year, part):
    for d in os.listdir(os.path.join(SON, str(year))):
        if part in d: return f'{year}/{d}/'
    sys.exit(f'no library like {part} in {year}')

def read(rel, channels=1, more=None):
    path = os.path.join(SON, rel)
    if not os.path.exists(path): sys.exit(f'missing recording: {path}')
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-ac', str(channels)] + (['-af', more] if more else []) + ['-ar', str(SR), '-f', 'f32le', '-']
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).copy()
    return a if channels == 1 else a.reshape(-1, channels)

manifest = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf-8'))
for group in GROUPS:
    for f in manifest.pop(group, []):
        if os.path.exists(os.path.join(OUT, f)): os.remove(os.path.join(OUT, f))

def write(group, a, peak=0.8):
    a = a * (peak / (np.max(np.abs(a)) + 1e-9))
    name = f'{group}_{len(manifest.get(group, [])):02d}'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, f'{name}.ogg')], input=a.astype(np.float32).tobytes(), check=True)
    manifest.setdefault(group, []).append(f'{name}.ogg')
    return f'{name} {len(a) / SR * 1000:.0f} ms, peak {peak:.2f}'

def faded(s, fin=0.001, fout=0.02):
    s = s.copy()
    fi, fo = max(1, int(fin * SR)), max(1, min(int(fout * SR), len(s) // 2))
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def cut(a, lo, hi, fin=0.001, fout=0.02):
    return faded(a[int(lo * SR): int(hi * SR)], fin, fout)

def then(first, second, at, share=0.85):
    first = first / (np.max(np.abs(first)) + 1e-9)
    second = second * (share / (np.max(np.abs(second)) + 1e-9))
    out = np.zeros(max(len(first), int(at * SR) + len(second)), dtype=np.float32)
    out[:len(first)] += first
    out[int(at * SR): int(at * SR) + len(second)] += second
    return out

def said(group, what, line): print(f'{group}: {line}  <- {what}', flush=True)

PADS = find(2020, 'Controller Buttons')
ONE = read(PADS + '006 Game_Controller_Buttons_1.wav')
VAR = read(PADS + '017_Game_Controller_Buttons_Various_3.wav')
PRESS = read(find(2020, 'Clicks & Switches') + 'Button_Press-007.wav')
CATCH = read(find(2020, 'Clicks & Switches') + 'Camera_Flash_Open-001.wav')
WALL = read(find(2020, 'Clicks & Switches') + 'Wall_Light_Double_Switch_Off-004.wav')
SMALL = read(find(2020, 'Switch And Button') + 'Bluezone_BC0268_switch_button_click_small_005.wav')
IGN = read(find(2020, 'Switch And Button') + 'Bluezone_BC0268_switch_button_click_ignition_002_03.wav')
BEEP = read(find(2020, 'Household Drones') + 'Beep.wav')            # one lo-fi beep at 2 kHz, a quarter of a second
PIPS = read(find(2018, 'Beeps and Buzzers') + 'Beep,Clean,Pure,Simple,High,x4,Fast.wav')  # four quick pips at 1.5 kHz

# ---- the lightest: a controller's button going down (each about 950 Hz, 15 to 50 ms) ----
for lo, hi in ((0.335, 0.385), (2.535, 2.585), (3.605, 3.68), (4.555, 4.62)):
    said('ui_move', f'controller button down at {lo}', write('ui_move', cut(ONE, lo, hi, fout=0.015), 0.5))
# ---- ... and coming up (3 kHz), and three lighter ones of another controller ----
for a, lo, hi in ((ONE, 0.575, 0.615), (ONE, 2.765, 2.80), (ONE, 4.795, 4.83), (VAR, 0.305, 0.34), (VAR, 2.105, 2.14)):
    said('ui_tick', f'controller button up at {lo}', write('ui_tick', cut(a, lo, hi, fout=0.012), 0.45))
# ---- chosen: a small firm button pressed and let go; a small switch ----
said('ui_choose', 'button press, whole', write('ui_choose', cut(PRESS, 0.0, 0.27, fout=0.04), 0.8))
said('ui_choose', 'small switch, whole', write('ui_choose', cut(SMALL, 0.0, 0.13, fout=0.03), 0.6))
# ---- back: a wall switch going off; the second click of an ignition switch ----
said('ui_back', 'wall switch off', write('ui_back', cut(WALL, 0.0, 0.07, fout=0.03), 0.7))
said('ui_back', "ignition switch's second click", write('ui_back', cut(IGN, 0.125, 0.19, fout=0.03), 0.55))
# ---- the camera's own voice: its beep (2 kHz), short and long, after the button that asked for it ----
short = lambda: cut(BEEP, 2.70, 2.82, fin=0.003, fout=0.02)
long = lambda: cut(BEEP, 2.70, 2.96, fin=0.003, fout=0.03)
button = lambda: cut(PRESS, 0.0, 0.06, fout=0.02)
said('ui_on', "a camera's catch, then four pips", write('ui_on', then(cut(CATCH, 0.07, 0.3, fout=0.06), cut(PIPS, 0.0, 0.33, fin=0.002, fout=0.02), 0.3, 0.42), 0.8))
said('ui_rec', 'button, two short beeps', write('ui_rec', then(then(button(), short(), 0.1, 0.8), short(), 0.29, 0.8), 0.75))
said('ui_pause', 'button, one long beep', write('ui_pause', then(button(), long(), 0.1, 0.7), 0.7))
said('ui_resume', 'button, one short beep', write('ui_resume', then(button(), short(), 0.1, 0.7), 0.7))
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), indent=1)
print({k: len(v) for k, v in manifest.items() if k in GROUPS})

# ---- the music ----
os.makedirs(os.path.join(OUT, 'music'), exist_ok=True)
def steadiest(a, long, cross, step=2.0, lead=3.0):
    """Where a stretch of `long` + `cross` seconds is steadiest: the start (s) of the one whose seconds differ least in loudness."""
    m = a.mean(axis=1)
    sec = np.array([np.sqrt(np.mean(m[i * SR:(i + 1) * SR] ** 2)) for i in range(len(m) // SR)]) + 1e-9
    db = 20 * np.log10(sec)
    best = None
    t = lead
    while t + long + cross + lead <= len(db):
        w = db[int(t): int(t + long + cross)]
        score = w.std() + 0.5 * abs(w[:int(cross)].mean() - w[-int(cross):].mean())
        if best is None or score < best[0]: best = (score, t, w.std(), w.max() - w.min())
        t += step
    return best
def round_and_round(a, t0, long, cross):
    """`long` seconds from t0, whose first `cross` seconds have the seconds after its end laid under them, fading out."""
    n, x, i0 = int(long * SR), int(cross * SR), int(t0 * SR)
    out = a[i0:i0 + n].copy()
    k = np.linspace(0, np.pi / 2, x)[:, None]
    out[:x] = out[:x] * np.sin(k) + a[i0 + n:i0 + n + x] * np.cos(k)
    return out
def level(a, to=-21.0):
    m = a.mean(axis=1)
    a = a * (10 ** (to / 20) / (np.sqrt(np.mean(m ** 2)) + 1e-9))
    top = float(np.max(np.abs(a)))
    if top > 0.9: a = np.tanh(a / top * 1.2) / np.tanh(1.2) * 0.9  # (a swell that would clip is rounded off)
    return a
def piece(name, a, what):
    m = a.mean(axis=1)
    p = np.abs(np.fft.rfft(m[: SR * 30] * np.hanning(SR * 30))) ** 2
    fr = np.fft.rfftfreq(SR * 30, 1 / SR)
    sh = lambda lo, hi: p[(fr >= lo) & (fr < hi)].sum() / p.sum() * 100
    path = os.path.join(OUT, 'music', f'{name}.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', path], input=a.astype(np.float32).tobytes(), check=True)
    join = 20 * np.log10(np.sqrt(np.mean(m[-SR:] ** 2)) / (np.sqrt(np.mean(m[:SR] ** 2)) + 1e-9))
    print(f'{name}: {len(a) / SR:.0f} s, rms {20 * np.log10(np.sqrt(np.mean(m ** 2))):.1f} dB, peak {np.max(np.abs(a)):.2f}, under 60 Hz {sh(0, 60):.0f}%, 60-250 {sh(60, 250):.0f}%, 250-1k {sh(250, 1000):.0f}%, over 1k {sh(1000, 24000):.0f}%, its last second against its first {join:+.1f} dB, {os.path.getsize(path) // 1024} KB  <- {what}', flush=True)

HP = 'highpass=f=28'
dread = read(find(2020, 'ANGST') + 'ANGST_SH-DS_ST_122.wav', 2, HP)
s = steadiest(dread, 84, 8)
piece('music_00', level(round_and_round(dread, s[1], 84, 8)), f'ANGST 122 from {s[1]:.0f} s (its seconds differ by {s[2]:.1f} dB, {s[3]:.1f} at most)')

eerie = read(find(2017, 'Subtext Drone') + 'Drone, Dark, Eerie_08.wav', 2, HP)
wind = read(find(2016, 'The Drone Collection') + 'Drone_Horror_Swirling Wind_01.wav', 2, HP)
s = steadiest(eerie, 72, 8)
w = steadiest(wind, 36, 6)
bed = level(round_and_round(eerie, s[1], 72, 8))
over = level(round_and_round(wind, w[1], 36, 6), -21.0 - 5.0)
piece('music_01', level(bed + np.concatenate([over, over])), f'Dark Eerie 08 from {s[1]:.0f} s ({s[2]:.1f} dB) + Swirling Wind from {w[1]:.0f} s, twice round, 5 dB under')

haunt = read(find(2020, 'Dystopia') + 'AMBIENCE_THE_HAUNTING_LOOP_02.wav', 2, HP)
s = steadiest(haunt, 96, 8)
piece('music_02', level(round_and_round(haunt, s[1], 96, 8)), f'The Haunting 02 from {s[1]:.0f} s (its seconds differ by {s[2]:.1f} dB, {s[3]:.1f} at most)')
