# Turns the Megascans surfaces in megascans/unpacked into the three maps the page uses (base colour, normal, and one
# picture holding occlusion, roughness and nothing), at 2K, under assets/megascans/<name>/. Says how big each scan is and
# which way its normal map's green points. These files are under Fab's Standard License: they may ship inside a game
# and may not be handed on as files, so assets/megascans is kept out of any repository.
#   python -I tools/megascans.py
import glob, json, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'megascans', 'unpacked')
OUT = os.path.join(ROOT, 'assets', 'megascans')
SURFACES = {  # our name: (folder it was unpacked to, the size to keep)
    'plaster': ('damaged_plaster_wall_ti1meiwew_2k_ue_mid', 2048),
    'flakedGreen': ('flaked_paint_wall_ub1meemn_2k_ue_mid', 2048),
    'flaked': ('flaked_painted_wall_tkynfhtaw_2k', 2048),
    'brickPlaster': ('damaged_brick_wall_plaster_vcvodh0_4k', 2048),
    'moldy': ('moldy_plaster_wall_tmgmegtew_4k_ue_high', 2048),
    'ceiling': ('flaked_paint_ceiling_tl0kafpn_1k', 1024),
    'tiles': ('dirty_floor_tiles_umsladeg_2k', 2048),
    'tilesTrampled': ('trampled_dirty_floor_tiles_ukvjdjbfw_2k_ue_mid', 2048),
    'concrete': ('damaged_concrete_floor_vizbefe_2k_ue_mid', 2048),
    'rubble': ('rubble_floor_ufmhbeclw_2k_ue_mid', 2048),
}

def find(folder, *endings):
    for e in endings:
        hits = glob.glob(os.path.join(SRC, folder, '**', '*' + e), recursive=True)
        if hits: return hits[0]
    return None

def green_points_up(normal, height):
    """True when the normal map's green grows where the surface faces the top of the picture (the convention our
    other maps keep): judged against the height map, whose slope down the picture it must then follow."""
    g = np.asarray(normal.convert('RGB').resize((512, 512)), dtype=np.float32)[:, :, 1] / 255 - 0.5
    h = np.asarray(height.convert('L').resize((512, 512)), dtype=np.float32) / 255
    slope = np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)        # how height changes going down the picture
    return float((g * slope).mean()) > 0

report = {}
for name, (folder, size) in SURFACES.items():
    base = find(folder, '_BaseColor.jpg', '_B.png')
    normal = find(folder, '_Normal.jpg', '_N.png')
    orm = find(folder, '_ORM.png')
    ao, rough = find(folder, '_AO.jpg'), find(folder, '_Roughness.jpg')
    height = find(folder, '_Displacement.jpg', '_H.png')
    meta = json.load(open(glob.glob(os.path.join(SRC, folder, '*.json'))[0], encoding='utf-8'))
    dims = {m.get('key'): m.get('value') for m in meta.get('meta', []) if isinstance(m, dict)}
    out = os.path.join(OUT, name); os.makedirs(out, exist_ok=True)
    b = Image.open(base).convert('RGB').resize((size, size), Image.LANCZOS)
    n = Image.open(normal).convert('RGB').resize((size, size), Image.LANCZOS)
    up = green_points_up(n, Image.open(height)) if height else None
    if orm:
        o = np.asarray(Image.open(orm).convert('RGB').resize((size, size), Image.LANCZOS)).copy()
    else:
        o = np.zeros((size, size, 3), np.uint8)
        o[:, :, 0] = np.asarray(Image.open(ao).convert('L').resize((size, size), Image.LANCZOS))
        o[:, :, 1] = np.asarray(Image.open(rough).convert('L').resize((size, size), Image.LANCZOS))
    o[:, :, 2] = 0
    b.save(os.path.join(out, f'{name}_baseColor.jpg'), quality=90)
    n.save(os.path.join(out, f'{name}_normal.jpg'), quality=92)
    Image.fromarray(o).save(os.path.join(out, f'{name}_arm.jpg'), quality=88)
    mean = np.asarray(b.resize((64, 64)), dtype=np.float32).mean(axis=(0, 1)) / 255
    report[name] = {'size': dims.get('scanArea') or dims.get('length'), 'height': dims.get('height'), 'greenUp': up, 'mean': [round(float(x), 2) for x in mean], 'tiles': dims.get('tileable')}
    print(name, report[name], flush=True)

# our other maps, for the same question about green
for folder, stem in (('wornPlasterWall', 'worn_plaster_wall'), ('concreteDebris', 'concrete_debris')):
    n = Image.open(os.path.join(ROOT, 'assets', folder, f'{stem}_normal.jpg')); h = Image.open(os.path.join(ROOT, 'assets', folder, f'{stem}_displacement.jpg'))
    print('ours:', folder, 'greenUp', green_points_up(n, h))

# a sheet of the base colours, to look at
names = list(SURFACES)
sheet = Image.new('RGB', (5 * 512, 2 * 512))
for i, name in enumerate(names):
    sheet.paste(Image.open(os.path.join(OUT, name, f'{name}_baseColor.jpg')).resize((512, 512), Image.LANCZOS), ((i % 5) * 512, (i // 5) * 512))
sheet.save(os.path.join(ROOT, 'shots', 'megascans-surfaces.jpg'), quality=88)
open(os.path.join(OUT, 'README.md'), 'w', encoding='utf-8').write('# Megascans\n\nSurfaces, models and decals from Quixel Megascans (fab.com), under the Fab Standard License. They may ship inside a game. They may not be passed on as files, put in an open repository or added to an asset library.\n')
print('names in order:', names)

# the decals: colour and opacity into one PNG each, no larger than 2K on its long side
DECALS = {'leak02': 'industrial_decal_leak_02_tdlodebc_2k_ue_mid', 'leak18': 'industrial_decal_leak_18_skkvdgfc_8k', 'leakage': 'leakage_tcumebvc_2k',
          'crack01': 'industrial_decal_concrete_crack_01_sf2moag_2k_ue_mid', 'plasterPatch': 'plaster_patch_tkpnlkh_4k'}
os.makedirs(os.path.join(OUT, 'decals'), exist_ok=True)
for name, folder in DECALS.items():
    bo = find(folder, '_B_O.png')
    if bo: im = Image.open(bo).convert('RGBA')
    else:
        im = Image.open(find(folder, '_BaseColor.jpg', '_Basecolor.jpg')).convert('RGB'); a = Image.open(find(folder, '_Opacity.jpg')).convert('L')
        im.putalpha(a.resize(im.size))
    k = 2048 / max(im.size)
    if k < 1: im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im.save(os.path.join(OUT, 'decals', f'{name}.png'))
    meta = json.load(open(glob.glob(os.path.join(SRC, folder, '*.json'))[0], encoding='utf-8'))
    dims = {m.get('key'): m.get('value') for m in meta.get('meta', []) if isinstance(m, dict)}
    al = np.asarray(im)[:, :, 3] / 255; rgb = np.asarray(im)[:, :, :3] / 255
    cover = al > 0.3
    print('decal', name, im.size, 'size', dims.get('scanArea') or dims.get('length'), 'covered', round(float(cover.mean()), 2), 'colour', [round(float(x), 2) for x in rgb[cover].mean(axis=0)] if cover.any() else None, flush=True)
names = list(DECALS)
sheet = Image.new('RGB', (len(names) * 400, 400), (120, 120, 120))
for i, name in enumerate(names):
    im = Image.open(os.path.join(OUT, 'decals', f'{name}.png')); im.thumbnail((400, 400)); sheet.paste(im, (i * 400, 0), im)
sheet.save(os.path.join(ROOT, 'shots', 'megascans-decals.jpg'), quality=88)
