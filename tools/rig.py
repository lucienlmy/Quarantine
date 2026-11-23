# Packs a first-person rig (arms and gun, from seeds/_sketchfab) for the page: the glTF as it is, its textures as JPEG.
#   python -I tools/rig.py
# The pistol is "animated pistol" by DJMaesen (bumstrum), CC BY 4.0: of the set's three pistols the one held in two
# hands, with whole sleeves and gloves (Harrowfield uses the other two, both held in one hand).
import json, os, shutil
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RIGS = {'pistol': 'bd896167e7ca44f19597d3afe6a8d83f'}
for name, uid in RIGS.items():
    src = os.path.join(os.environ.get('SKETCHFAB_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sketchfab')), uid)
    out = os.path.join(ROOT, 'public', 'rig', name); os.makedirs(os.path.join(out, 'textures'), exist_ok=True)
    g = json.load(open(os.path.join(src, 'scene.gltf'), encoding='utf-8'))
    for im in g.get('images', []):
        p = os.path.join(src, im['uri']); i = Image.open(p)
        clear = i.mode in ('RGBA', 'LA') and i.getchannel('A').getextrema()[0] < 250
        if clear: shutil.copy(p, os.path.join(out, im['uri'])); print('kept', im['uri'], i.size, 'has transparency')
        else:
            uri = os.path.splitext(im['uri'])[0] + '.jpg'
            i.convert('RGB').save(os.path.join(out, uri), quality=92); im['uri'] = uri; im['mimeType'] = 'image/jpeg'
            print(uri, i.size)
    for b in g['buffers']: shutil.copy(os.path.join(src, b['uri']), os.path.join(out, b['uri']))
    json.dump(g, open(os.path.join(out, 'scene.gltf'), 'w'))
    print(name, 'nodes', len(g['nodes']), 'meshes', [(m.get('name'), len(m['primitives'])) for m in g['meshes']], 'materials', [(m['name'], m.get('alphaMode'), m.get('doubleSided')) for m in g['materials']])
    print('node names', [n.get('name') for n in g['nodes']][:60])
