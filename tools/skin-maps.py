# The map of how glossy each creature's skin is, put where the page loads it: public/people/<name>-rough.jpg.
# The model service makes it with every model (concepts/models/<name>/model/texture_0_roughness.png) on the same
# layout as the colour, and until now it was not used. Checks first that the colour in the creature's file is the
# colour that map belongs to (the same picture, the same way up), and says what range the map covers.
#   python -I tools/skin-maps.py
import io, json, os, struct
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SIZE = 2048

for name in ('pale', 'grey', 'tall', 'brute', 'heavy'):
    data = open(os.path.join(ROOT, 'public', 'people', f'{name}.glb'), 'rb').read()
    length = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + length])
    start = 20 + length + 8
    tex = doc['textures'][doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]
    source = tex.get('source', next(iter(tex.get('extensions', {}).values()), {}).get('source'))
    view = doc['bufferViews'][doc['images'][source]['bufferView']]
    at = start + view.get('byteOffset', 0)
    used = Image.open(io.BytesIO(data[at:at + view['byteLength']])).convert('RGB')
    folder = os.path.join(ROOT, 'concepts', 'models', name, 'model')
    colour = Image.open(os.path.join(folder, 'texture_0_base_color.png')).convert('RGB')
    a = np.asarray(used.resize((128, 128)), dtype=np.float32)
    b = np.asarray(colour.resize((128, 128)), dtype=np.float32)
    same, turned = float(np.mean(np.abs(a - b))), float(np.mean(np.abs(a - b[::-1])))
    rough = Image.open(os.path.join(folder, 'texture_0_roughness.png')).convert('L')
    r = np.asarray(rough, dtype=np.float32) / 255
    skin = np.asarray(colour.convert('L').resize(rough.size)) > 4
    fits = same < 12 and same < turned
    print(f'{name}: the colour in its file is {"the same picture" if fits else "NOT the picture"} this map belongs to (differs by {same:.1f} of 255; upside down it would differ by {turned:.1f}). '
          f'Gloss map {rough.size[0]} px: dull to glossy from {np.percentile(r[skin], 98):.2f} to {np.percentile(r[skin], 2):.2f}, {r[skin].mean():.2f} on average (1 is quite dull)')
    if not fits: continue
    rough.resize((SIZE, SIZE), Image.LANCZOS).save(os.path.join(ROOT, 'public', 'people', f'{name}-rough.jpg'), quality=88)
