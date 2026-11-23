# Cuts the page's sounds out of recordings from the Sonniss GDC bundles (games-only licence: the cut files ship inside
# the build and are never handed on as files, so public/audio is kept out of any repository).
#   python -I tools/sounds.py            (SONNISS_DIR=<folder> if the recordings are somewhere else)
# Footsteps and gear are found in long takes by their attacks and cut apart; room tones and wind are made into loops
# whose end runs into their beginning.
import json, os, subprocess, sys
import numpy as np

SON = os.environ.get('SONNISS_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sonniss'))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 48000
os.makedirs(OUT, exist_ok=True)

def read(rel, mono=True, start=None, dur=None):
    path = os.path.join(SON, rel)
    if not os.path.exists(path): sys.exit(f'missing recording: {path}')
    cmd = ['ffmpeg', '-v', 'error'] + (['-ss', str(start)] if start is not None else []) + (['-t', str(dur)] if dur else []) + ['-i', path, '-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32)
    return a.copy() if mono else a.reshape(-1, 2).copy()

manifest = {}
def write(group, name, a, quality=5):
    ch = 1 if a.ndim == 1 else 2
    out = os.path.join(OUT, f'{name}.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libvorbis', '-q:a', str(quality), out], input=a.astype(np.float32).tobytes(), check=True)
    manifest.setdefault(group, []).append(f'{name}.ogg')

def rms(a): return float(np.sqrt(np.mean(np.square(a)) + 1e-12))
def to_level(a, db): return a * (10 ** (db / 20) / rms(a))
def to_peak(a, peak=0.8): return a * (peak / (np.max(np.abs(a)) + 1e-9))

def loop(a, fade):
    """The take with its last `fade` seconds folded over its first, so its end runs into its beginning."""
    f = int(fade * SR); n = len(a) - f
    head, tail = a[:n].copy(), a[n:]
    t = np.linspace(0, 1, f, dtype=np.float32)
    up, down = np.sin(t * np.pi / 2), np.cos(t * np.pi / 2)
    if a.ndim == 2: up, down = up[:, None], down[:, None]
    head[:f] = head[:f] * up + tail * down
    return head

def attacks(a, gap, floor=0.22):
    """Where each hit in a take begins: the loudness rising through a share of its usual peak, no two closer than gap."""
    w = int(0.008 * SR)
    env = np.sqrt(np.convolve(a * a, np.ones(w, dtype=np.float32) / w, mode='same'))
    level = floor * np.percentile(env, 99.7)
    above = env > level
    starts = np.flatnonzero(above[1:] & ~above[:-1])
    out = []
    for s in starts:
        if not out or s - out[-1] > gap * SR: out.append(int(s))
    return out

def cut(a, at, nxt, longest=0.6, lead=0.012):
    lo = max(0, at - int(lead * SR))
    hi = min(len(a), at + int(longest * SR), (nxt - int(0.03 * SR)) if nxt else len(a))
    s = a[lo:hi].copy()
    fi, fo = int(0.003 * SR), min(int(0.07 * SR), len(s) // 3)
    s[:fi] *= np.linspace(0, 1, fi); s[-fo:] *= np.linspace(1, 0, fo)
    return s

def steps(group, rel, gap, keep, slow=0.0, longest=0.6):
    """Cuts a walking take into single steps. slow: keep only steps with at least this long to the next (a walk, not a run)."""
    a = read(rel)
    on = attacks(a, gap)
    got = []
    for i, at in enumerate(on):
        nxt = on[i + 1] if i + 1 < len(on) else None
        if slow and (nxt is None or (nxt - at) / SR < slow): continue
        s = cut(a, at, nxt, longest)
        if len(s) > 0.12 * SR: got.append(s)
    # the middle of the range by loudness: neither scuffs nor the odd stamp
    got.sort(key=rms); got = got[len(got) // 6: len(got) - len(got) // 10 or None]
    step = max(1, len(got) // keep)
    picked = got[::step][:keep]
    n0 = len(manifest.get(group, []))
    for k, s in enumerate(picked): write(group, f'{group}_{n0 + k:02d}', to_peak(s))
    print(f'{group}: {len(on)} hits found in {os.path.basename(rel)[:50]}, {len(picked)} kept', flush=True)

# steps of boots on a hard floor, on rubble, and what the gear on a chest does at each step
steps('hard', '2017/Tovusound - Edward - Foleyart Collection Add-On Extended Footsteps/015_Foley_Footsteps_Asphalt_Boot_Walk_Fast_Run_Jog_Close.wav', 0.22, 12)      # (a jog: a step every third of a second, each cut off where the next begins)
for f in ('FS Concrete Soldier Crouch N02.wav', 'FS Concrete Soldier Crouch N05.wav'):
    write('hard', f'hard_{len(manifest["hard"]):02d}', to_peak(read('2016/Levan Nadashvili - Soldier Footsteps/' + f)[:int(0.6 * SR)], 0.7))
steps('rubble', '2019/PMSFX - STEPS Dirt & Gravel/PM_SDNG_Stereo_Walk_Seamless_Loop_1.wav', 0.3, 12)
steps('rubble', '2019/Studio 23 - Ultimate Footstep Collection/S23_SFX_Footsteps_Gravel_Loafers_Loops_Walk_Normal.wav', 0.3, 5)
for f in ('PM_SDNG_Single_Step_Footstep_19.wav', 'PM_SDNG_Single_Step_Footstep_46.wav'):
    write('rubble', f'rubble_{len(manifest["rubble"]):02d}', to_peak(read('2019/PMSFX - STEPS Dirt & Gravel/' + f)[:int(0.7 * SR)]))
steps('gear', '2017/Joshua Reinhardt - Ultimate Cloth and Prop Collection/PR ARMY GEAR ROOM_WALK_C414.wav', 0.3, 10, longest=0.5)

# loose stuff kicked along the floor, and the building's own noises
for k, (rel, secs) in enumerate((('2016/Alexander Kopeikin - Rocks/soil and dirt debris heavy 13.wav', 1.4), ('2017/Double Trouble Audio - Wood Impacts and Debris/Rustles - Pile, Debris 22.wav', 0.7),
                                 ('2017/Mechanical Wave - Rock,Brick and Dirt - Part 02/Hit Rock into Gravel_RBDII 06.wav', 1.0), ('2017/Mechanical Wave - Rock,Brick and Dirt - Part 02/Rock Hit and Bounce Dirt_RBDII 06.wav', 1.1))):
    a = read(rel)[:int(secs * SR)]; a[-2400:] *= np.linspace(1, 0, 2400); write('kick', f'kick_{k:02d}', to_peak(a, 0.7))
# (only creaks: rock falls every half minute made the place sound like a building site)
for k, rel in enumerate(('2017/SoundBits - Unsettling Creaks and Squeaks/Metal_Creak_13.wav', '2017/SoundBits - Unsettling Creaks and Squeaks/Metal_Door_Squeak_Creak_03.wav')):
    write('far', f'far_{k:02d}', to_peak(read(rel), 0.7))

# beds and winds, each a loop at a known loudness so the page's own gains mean something
def bed(name, rel, start, secs, fade, db, mono=False):
    a = read(rel, mono=mono, start=start, dur=secs + fade)
    write('loops', name, to_level(loop(a, fade), db), quality=4)
    print('loop', name, f'{secs} s', flush=True)
bed('site', '2018/Gladestock Studios - Urban Decay/GS amb abandoned industrial site QUAD.wav', 20, 70, 4, -30)
# (not used: the bunker room tone has someone moving things about in it, 34 knocks and thumps a minute once it is
# brought up to level, and the sleet wind ticks 80 times a minute. Both read as work going on next door.)
bed('drips', '2017/SoundHolder -  Bunkers/ambient bunker water dripping wind stereo ORTF 8040.wav', 2, 38, 3, -30, mono=True)
bed('wind', '2016/Hzandbits - Howling Winds - Interior/Wind,Int,Howl,Tonal,Mumble.wav', 1, 28, 2.5, -28, mono=True)
bed('breath', '2020/Articulated Sounds - Human Male Breathe/HUMAN BREATH Male_Deep Opened Mouth Breath with S Formed Lips Long Exhale_F.wav', 1, 16, 1.5, -30, mono=True)

# ---- the pistol ----
def piece(group, rel, start, secs, peak=0.9, fade=0.06, lead=0.004):
    a = read(rel, start=max(0, start - lead), dur=secs + lead)
    f = int(fade * SR); a[-f:] *= np.linspace(1, 0, f) ** 2
    write(group, f'{group}_{len(manifest.get(group, [])):02d}', to_peak(a, peak))
SIG = '2016/Pole Position Production - Sig P229 9mm/SIG_P229_9mm_1m_left_on_ground_DPA4062_clean_Triple_shots_x_2.wav'
for at, secs in ((0.18, 0.3), (0.53, 0.27), (3.11, 0.3), (3.46, 0.31), (0.84, 1.3), (3.82, 1.3)): piece('shot', SIG, at, secs, 0.95, 0.05 if secs < 1 else 0.4)
# what a big hard room gives back: a pistol in a warehouse, ten metres off, the last shot of each string with its whole tail
WARE = '2016/Audiobeast - The London Warehouse Firearms Library/Audiobeast_Large_Warehouse_Colt_M1911_.45_ACP_Pistol_10m_MKH8040_Pair_001_Single_Shot_x6.wav'
for at in (7.57, 16.53, 23.32, 31.15, 38.46, 45.52): piece('tail', WARE, at, 2.6, 0.8, 1.2)
CAS9 = '2020/SculpTunes - Cartridges & Casings Shell/9 mm x 21  - Casings Shell & Cartdridges - Roll on Concrete Floor - Outdoor.wav'
for at in (4.82, 7.99, 15.95, 19.97, 22.62): piece('casing', CAS9, at, 1.5, 0.7, 0.5)
TILE = '2020/SculpTunes - Cartridges & Casings Shell/7 62 x 39 PPU  - Casings Shell & Cartdridges  - Impact and Roll on Tile Floor - Inside.wav'
for at in (5.3, 8.56, 13.9): piece('casing', TILE, at, 1.5, 0.7, 0.5)
FOLEY = '2016/Pole Position Production - Various Gun Foley & Handling/'
for at in (13.2, 23.5): piece('dry', FOLEY + 'Steyr_TMP_9mm_foley_distant_MKH418S_S_cocking_&_dry_fire.wav', at, 0.35, 0.6)
for at in (6.61, 11.51): piece('magout', FOLEY + 'Heckler_&_Koch_G36C_5.56mm_foley_close_up_MKH60_mag_in_&_out.wav', at, 0.7, 0.6, 0.2)
for at in (9.47, 14.36): piece('magin', FOLEY + 'Heckler_&_Koch_G36C_5.56mm_foley_close_up_MKH60_mag_in_&_out.wav', at, 0.7, 0.7, 0.2)
for at in (4.46, 6.11): piece('slide', FOLEY + 'SAIGA-12_12g_solid_slug_foley_close_up_RSM191_R_cocking.wav', at, 0.6, 0.7, 0.2)
piece('impact', '2017/Gamemaster Audio -  Bullet Impact Sounds/bullet_impact_concrete_brick_01.wav', 0.0, 0.3, 0.8, 0.05, 0)
for rel in ('2020/PMSFX - Rocky Impacts/PM_RI_Source_53 Rocks Impact Hit Single Stone.wav', '2020/PMSFX - Rocky Impacts/PM_RI_Source_92 Rocks Impact Hit Single Stone.wav', '2020/Tatak Audio - Rocks and Debris/Tatak_ROCKS_Single Rock Impact on Stones.wav'):
    piece('chip', rel, 0.0, 0.8, 0.7, 0.3, 0)
# steel: a bullet on plate, and the heavier knock of a plate going over
piece('steel', '2017/Gamemaster Audio -  Bullet Impact Sounds/bullet_impact_metal_heavy_08.wav', 0.0, 0.6, 0.9, 0.3, 0)
piece('clang', '2016/Alexander Kopeikin - Black Metal/dry hard metal impact with rust debris 20.wav', 0.43, 0.55, 0.8, 0.45)
piece('clang', '2016/Alexander Kopeikin - Black Metal/dry rusty metal impact with collapse 08.wav', 0.55, 0.5, 0.8, 0.4)
# a round going into a body
piece('flesh', '2017/Gamemaster Audio -  Bullet Impact Sounds/bullet_impact_body_thump_02.wav', 0.0, 0.45, 0.8, 0.2, 0)
print('pistol sounds cut', flush=True)

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print({k: len(v) for k, v in manifest.items()}, f'{total / 1048576:.1f} MB', flush=True)
