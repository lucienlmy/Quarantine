# Reads public/people/mate.glb back into an empty Blender, as the page will get it, and checks what tools/rig_mate.py
# wrote: the clips (names, lengths, that each begins at time 0), the bone names, the height, the triangle count, that
# the pictures on its surfaces are there, that nothing is packed in a way the page cannot unpack, and that the figure
# stands on the floor in every clip. Then takes the stills a person judges it by, from that same file: shots/mate/.
#   blender -b --factory-startup -P tools/check_mate.py [-- --name mate] [--no-stills]
# It prints CHECK lines and ends with "CHECK passed" or a list of what failed.
import bpy, sys, os, json, struct, math
import numpy as np
from mathutils import Vector
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mate_look
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
name = args[args.index('--name') + 1] if '--name' in args else 'mate'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
path = os.path.join(ROOT, 'public', 'people', f'{name}.glb')
SHOTS = os.path.join(ROOT, 'shots', name)
WANT = ['idle', 'walk', 'walkBack', 'run', 'runBack', 'strafe', 'kneel', 'kneelIdle', 'stand', 'down', 'hurt']
LOOPS = ('idle', 'walk', 'walkBack', 'run', 'runBack', 'strafe', 'kneelIdle', 'hurt')
BONES = ['mixamorigHips', 'mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2', 'mixamorigNeck', 'mixamorigHead', 'mixamorigRightHand', 'mixamorigLeftHand',
         'mixamorigLeftToeBase', 'mixamorigRightToeBase', 'mixamorigLeftUpLeg', 'mixamorigRightUpLeg']
bad = []
def log(*a): print('CHECK', *a, flush=True)
def must(ok, what):
    if not ok: bad.append(what); log('  FAILED:', what)

# ---- the file itself ----
with open(path, 'rb') as f:
    f.read(12); n, _ = struct.unpack('<II', f.read(8)); J = json.loads(f.read(n))
    n, _ = struct.unpack('<II', f.read(8)); BIN = f.read(n)
info = json.load(open(os.path.join(ROOT, 'public', 'people', f'{name}.json'), encoding='utf-8'))
size = os.path.getsize(path) / 1048576
log(f'{name}.glb', round(size, 2), 'MB; extensions', J.get('extensionsUsed', []), 'required', J.get('extensionsRequired', []))
must(size < 4, 'the file is 4 MB or more')
must(not any('draco' in e.lower() or 'meshopt' in e.lower() for e in J.get('extensionsUsed', [])), 'it is packed with Draco or meshopt')
acc = J['accessors']
tris = sum(acc[p['indices']]['count'] // 3 for m in J['meshes'] for p in m['primitives'])
verts = sum(acc[p['attributes']['POSITION']]['count'] for m in J['meshes'] for p in m['primitives'])
log('triangles', tris, 'vertices', verts, 'in', sum(len(m['primitives']) for m in J['meshes']), 'pieces; attributes', sorted(J['meshes'][0]['primitives'][0]['attributes']))
must(tris <= 25000, 'more than 25,000 triangles')
log('pictures', [(i.get('name'), i.get('mimeType')) for i in J.get('images', [])])
for m in J['materials']:
    pbr = m.get('pbrMetallicRoughness', {})
    log(' surface', m['name'], 'colour picture', 'baseColorTexture' in pbr, 'relief picture', 'normalTexture' in m, 'alpha', m.get('alphaMode', 'OPAQUE'), 'metal', pbr.get('metallicFactor', 1), 'rough', pbr.get('roughnessFactor', 1))
    must('baseColorTexture' in pbr and 'normalTexture' in m, f'surface {m["name"]} lost a picture')
names = [x.get('name') for x in J['nodes']]
joints = [names[i] for i in J['skins'][0]['joints']]
log('bones', len(joints), '; with a colon', sum(':' in j for j in joints), '; of the spine and neck:', [j for j in joints if 'Spine' in j or 'Neck' in j or j.endswith('Head')])
for b in BONES: must(b in joints, f'no bone named {b}')
must(info['hand'] in joints, 'the hand named in the .json is not a bone')
for i in J['scenes'][0]['nodes']:
    log(' top node', J['nodes'][i].get('name'), {k: J['nodes'][i][k] for k in ('translation', 'rotation', 'scale') if k in J['nodes'][i]})
got = {}
for a in J['animations']:
    t0 = min(acc[s['input']]['min'][0] for s in a['samplers']); t1 = max(acc[s['input']]['max'][0] for s in a['samplers'])
    # (a track with more than two keys is one that really moves)
    moved = sorted({names[c['target']['node']] for c in a['channels'] if c['target']['path'] == 'translation' and acc[a['samplers'][c['sampler']]['input']]['count'] > 2})
    got[a['name']] = (t0, t1)
    log(' clip', a['name'], 'from', round(t0, 4), 'to', round(t1, 4), 's;', len(a['channels']), 'tracks; bones that are moved, not only turned:', moved)
    must(abs(t0) < 1e-6, f'clip {a["name"]} does not begin at time 0')
    if a['name'] in info['clips']: must(abs(t1 - info['clips'][a['name']]['seconds']) < 0.002, f'clip {a["name"]} is not the length the .json says')
must(list(got) == WANT, f'the clips are {list(got)}, not {WANT}')
must(not J.get('extensionsUsed'), f'it uses extensions: {J.get("extensionsUsed")}')

# ---- the right hand as the page will have it, worked out from the file alone (no Blender): where a pistol goes ----
# The page's axes: x to the figure's left, y up, z the way it faces. A bone's own axes are the ones a thing parented to
# it (hand.add(pistol)) is placed in.
def read(i):
    a = acc[i]; v = J['bufferViews'][a['bufferView']]; w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(BIN, dtype=np.float32, count=a['count'] * w, offset=v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], w).astype(np.float64)
def mat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
up_of = {c: i for i, x in enumerate(J['nodes']) for c in x.get('children', [])}
tracks = {a['name']: {(c['target']['node'], c['target']['path']): (read(a['samplers'][c['sampler']]['input'])[:, 0], read(a['samplers'][c['sampler']]['output'])) for c in a['channels']} for a in J['animations']}
def world(node, clip=None, t=0.0):
    """Where a node is and how it is turned, standing (no clip) or at time t of a clip."""
    def local(i, path, rest):
        k = tracks[clip].get((i, path)) if clip else None
        if k is None: return np.array(J['nodes'][i].get(path, rest), dtype=np.float64)
        times, vals = k; j = int(np.clip(np.searchsorted(times, t) - 1, 0, len(times) - 2)); u = float(np.clip((t - times[j]) / max(1e-9, times[j + 1] - times[j]), 0, 1))
        a, b = vals[j], vals[j + 1]
        if path == 'rotation' and a @ b < 0: b = -b
        return a * (1 - u) + b * u
    chain = [node]
    while chain[-1] in up_of: chain.append(up_of[chain[-1]])
    M, at = np.eye(3), np.zeros(3)
    for i in reversed(chain):
        at = at + M @ local(i, 'translation', [0, 0, 0]); M = M @ mat(local(i, 'rotation', [0, 0, 0, 1]))
    return at, M
hand = names.index(info['hand'])
at, M = world(hand)
log('right hand standing arms out: at', np.round(at, 3).tolist(), '; its own +x points', np.round(M[:, 0], 2).tolist(), '+y', np.round(M[:, 1], 2).tolist(), '+z', np.round(M[:, 2], 2).tolist())
at, M = world(hand, 'idle', 0.0)
barrel, top = M.T @ np.array([0, 0, 1.0]), M.T @ np.array([0, 1.0, 0])
log('right hand in idle at time 0: at', np.round(at, 3).tolist(), '; its own +x points', np.round(M[:, 0], 2).tolist(), '+y', np.round(M[:, 1], 2).tolist(), '+z', np.round(M[:, 2], 2).tolist())
log(' so, in the hand\'s own axes: straight ahead of the figure is', np.round(barrel, 3).tolist(), 'and up is', np.round(top, 3).tolist(), '(a pistol parented to the hand: barrel along the first, top along the second)')
for key in WANT[:9]:
    span = got[key][1]; ds = [world(hand, key, span * i / 12)[1] @ barrel for i in range(13)]
    yaw = [math.degrees(math.atan2(d[0], d[2])) for d in ds]; pitch = [math.degrees(math.asin(max(-1, min(1, d[1])))) for d in ds]
    hs = [world(hand, key, span * i / 12)[0] for i in range(13)]
    log(f' {key}: a barrel fixed in the hand like that points {min(yaw):+.0f} to {max(yaw):+.0f} deg to the left of straight ahead and {min(pitch):+.0f} to {max(pitch):+.0f} deg up; the hand is {min(h[1] for h in hs):.2f}-{max(h[1] for h in hs):.2f} m up, {min(h[2] for h in hs):.2f}-{max(h[2] for h in hs):.2f} m ahead')
for n in ('mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2', 'mixamorigNeck', 'mixamorigHead'):
    log('  in idle', n, 'is at', np.round(world(names.index(n), 'idle', 0.0)[0], 2).tolist())

# ---- as Blender reads it back ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=path)
bpy.context.view_layer.update()
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
for b in rig.pose.bones: b.custom_shape = None
for o in [o for o in scene.objects if o.type == 'MESH' and not len(o.vertex_groups)]: bpy.data.objects.remove(o, do_unlink=True)     # (the ball Blender draws bones with)
meshes = [o for o in scene.objects if o.type == 'MESH']
for img in bpy.data.images:
    if img.size[0]:
        log(' picture', img.name, list(img.size)); must(max(img.size) <= 1024, f'picture {img.name} is over 1024')
must(sum(1 for i in bpy.data.images if i.size[0]) >= 4, 'fewer than four pictures came back')
acts = {a.name.split('_')[0] if a.name not in WANT else a.name: a for a in bpy.data.actions}
log('actions', sorted(a.name for a in bpy.data.actions))
if rig.animation_data:
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
    rig.animation_data.action = None
for b in rig.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0); b.scale = (1, 1, 1)
bpy.context.view_layer.update()
co = mate_look.cloud(meshes); lo, hi = co.min(axis=0), co.max(axis=0)
tall = float(hi[2])
toe, ankle = rig.matrix_world @ rig.pose.bones['mixamorigLeftToeBase'].head, rig.matrix_world @ rig.pose.bones['mixamorigLeftFoot'].head
log('standing arms out: from', [round(float(v), 3) for v in lo], 'to', [round(float(v), 3) for v in hi], '; faces', '-y in Blender = +z on the page' if toe.y < ankle.y else '+y (wrong way round)',
    '; left hand at x', round((rig.matrix_world @ rig.pose.bones['mixamorigLeftHand'].head).x, 3), '; skeleton scale', [round(s, 4) for s in rig.matrix_world.to_scale()])
must(abs(tall - info['tall']) < 0.005, f'it is {tall:.3f} m tall, the .json says {info["tall"]}')
must(toe.y < ankle.y, 'it faces the wrong way')
must(abs(lo[2]) < 0.01, 'standing, its soles are not on the floor')
def use(key):
    a = acts[key]; rig.animation_data.action = a
    if hasattr(rig.animation_data, 'action_slot') and a.slots: rig.animation_data.action_slot = a.slots[0]
    return int(round(a.frame_range[0])), int(round(a.frame_range[1]))
def pose(b): return rig.matrix_world @ rig.pose.bones[b].head
for key in WANT:
    f0, f1 = use(key)
    low = []; hips = []; apart = []; top = []; toes = {'mixamorigLeftToeBase': [], 'mixamorigRightToeBase': []}
    for f in range(f0, f1 + 1):
        scene.frame_set(f); co = mate_look.cloud(meshes)
        low.append(float(co[:, 2].min())); top.append(float(co[:, 2].max())); hips.append(pose('mixamorigHips').copy())
        for k in toes: toes[k].append(pose(k)[:])
        apart.append((pose('mixamorigLeftHand') - pose('mixamorigRightHand')).length)
    low = np.array(low); drift = hips[-1] - hips[0]
    log(f' {key}: frames {f0}-{f1}; lowest point between {low.min():+.3f} and {low.max():+.3f} m; top of the head {min(top):.2f}-{max(top):.2f}; hips end {math.hypot(drift.x, drift.y):.3f} m over the floor from where they began;'
        f' wrists {min(apart):.3f}-{max(apart):.3f} m apart')
    if 'speed' in info['clips'][key]:
        # (which way the floor goes under a foot while it is down, and how fast: the figure goes the other way)
        vs = []
        for k, ps in toes.items():
            p = np.array(ps); down = p[:, 2] < p[:, 2].min() + 0.03; v = np.diff(p[:, :2], axis=0) * 30
            vs.append(v[down[1:] & down[:-1]])
        way = -np.median(np.concatenate(vs), axis=0); fast = float(np.linalg.norm(way)); way /= fast
        heading = 'forward' if way[1] < -0.8 else 'backward' if way[1] > 0.8 else 'to its left' if way[0] > 0.8 else 'to its right' if way[0] < -0.8 else 'aslant'
        log(f'   its planted feet say it goes {heading} at about {fast:.2f} m/s; the .json says {info["clips"][key]["speed"]}')
        must(abs(fast - info['clips'][key]['speed']) < 0.15 * info['clips'][key]['speed'], f'{key}: the speed in the .json is not what its feet say')
        must(heading == {'walk': 'forward', 'run': 'forward', 'walkBack': 'backward', 'runBack': 'backward'}.get(key, heading), f'{key} goes {heading}')
    if key in ('idle', 'walk'): must(low.min() > -0.03 and low.max() < 0.03, f'in {key} its lowest foot leaves the floor by 3 cm or more')
    must(low.min() > -0.03, f'in {key} it goes 3 cm or more into the floor')
    if key in LOOPS: must(math.hypot(drift.x, drift.y) < 0.002 and abs(drift.z) < 0.002, f'{key} does not end where it began')
    if key == 'down': must(max(top[-5:]) < 0.5, 'down does not end lying on the floor')

# ---- the stills ----
if '--no-stills' not in args:
    os.makedirs(SHOTS, exist_ok=True)
    cam = mate_look.studio(scene)
    mid = (0, 0, tall * 0.5)
    f0, f1 = use('idle'); scene.frame_set(f0)
    for tag, d in (('front', (0, -1, 0.03)), ('side', (-1, 0, 0.03)), ('three-quarter', (-0.75, -1, 0.12))):
        mate_look.shoot(scene, cam, os.path.join(SHOTS, f'idle-{tag}.png'), d, mid, tall)
    f0, f1 = use('run'); scene.frame_set((f0 + f1) // 2)
    mate_look.shoot(scene, cam, os.path.join(SHOTS, 'run-middle.png'), (-1, -0.35, 0.05), (0, -0.12, tall * 0.5), tall)
    f0, f1 = use('kneelIdle'); scene.frame_set(f0)
    mate_look.shoot(scene, cam, os.path.join(SHOTS, 'kneelIdle.png'), (-0.75, -1, 0.12), mid, tall)
    f0, f1 = use('down'); scene.frame_set(f1)
    scene.render.resolution_x = 1300          # (lying down it is wider than it is tall)
    co = mate_look.cloud(meshes); lo, hi = co.min(axis=0), co.max(axis=0)
    mate_look.shoot(scene, cam, os.path.join(SHOTS, 'down-last.png'), (0.8, -1, 0.9), (lo + hi) / 2, 1.75)
    log('stills in', os.path.abspath(SHOTS))
log('passed' if not bad else f'FAILED: {bad}')
