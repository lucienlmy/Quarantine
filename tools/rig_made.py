# Puts the motion clips onto a figure that came with its own skeleton (a generated model, rigged where it was made on
# the same bone names as the recordings), and writes it out as the page takes its figures: public/people/<name>.glb
# and <name>.json. (tools/rig_zombie.py is for a figure with no skeleton at all.)
#   blender -b --factory-startup -P tools/rig_made.py -- <name> <rigged figure .glb> [--look <folder for pictures>] [--fingers]
#           [--extra <clip name>=<file .fbx or .glb>[#<part of the motion's name>][@loop]] ...
# --extra adds a motion from any other file on a like-named skeleton, such as one Meshy made for this figure
# (tools/meshy.mjs animate / motion). @loop is for a motion that travels and does not repeat (one made from words):
# the stretch of it that best comes back to where it began is found, its travel is taken out and kept as a speed,
# and its end is eased into its beginning. @travel is for a recording that repeats but travels (one fetched without
# "in place", so that how fast it really goes can be read from it): the whole of it is kept, its travel taken out and
# kept as its speed. A crawl's speed cannot be told from its feet, which drag.
# The figure's skeleton fits its own body (long arms have long arm bones) and stands as the figure was made, arms
# down and out; the recordings were made on a man of ordinary build standing with his arms straight out. So nothing is
# copied across as numbers. For every bone and every frame the recording says how far that bone has turned, in the
# world, from where it was in the recording's own standing pose; the figure's bone is turned by the same, from where it
# would be if the figure stood in that same pose. Its hips travel as the recording's do, scaled by how long its legs are.
# The clips are motion capture from seeds/_mixamo (games only: they ship inside the build, never as files), so
# public/people is kept out of any repository.
import bpy, sys, os, json, re
import numpy as np
from mathutils import Vector, Matrix, Quaternion
args = sys.argv[sys.argv.index('--') + 1:]
name, figure = args[0], args[1]
look = args[args.index('--look') + 1] if '--look' in args else None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'people'); os.makedirs(OUT, exist_ok=True)
MOVES = os.environ.get('MIXAMO_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_mixamo'))
CLIPS = {   # the page's name for it: the recording (the same list as tools/rig_zombie.py)
    'idle': 'Scary Zombie Pack/zombie idle.fbx',
    'twitch': 'Not So Scary Zombie Pack/zombie agonizing.fbx',
    'scream': 'Scary Zombie Pack/zombie scream.fbx',
    'walk': 'Scary Zombie Pack/zombie walk (in place).fbx',
    'sprint': 'Pro Rifle Pack/sprint forward (in place).fbx',
    'run': 'Scary Zombie Pack/zombie run (in place).fbx',
    'run4': 'Male Locomotion Pack/standard run (in place).fbx',
    'run5': 'Action Adventure Pack/running (in place).fbx',
    'run2': 'Creature Pack/mutant run (in place).fbx',
    'run3': 'Male Injured Pack/injured run (in place).fbx',
    'turn180': 'Sword and Shield Pack/sword and shield 180 turn.fbx',
    'crawl': 'Scary Zombie Pack/running crawl (in place).fbx',
    'lunge': 'Creature Pack/mutant jump attack.fbx',
    'attack': 'Scary Zombie Pack/zombie attack.fbx',
    'bite': 'Scary Zombie Pack/zombie neck bite.fbx',
    'hit': 'Not So Scary Zombie Pack/zombie reaction hit.fbx',
    'stumble': 'Not So Scary Zombie Pack/zombie stumbling.fbx',
    'standup': 'Not So Scary Zombie Pack/zombie stand up.fbx',
    'death': 'Scary Zombie Pack/zombie death.fbx',
    'dying': 'Scary Zombie Pack/zombie dying.fbx',
    'run6': 'Not So Scary Zombie Pack/zombie running (in place).fbx',
}
EXTRA = {}
for j, a in enumerate(args):
    if a != '--extra': continue
    key, rest = args[j + 1].split('=', 1)
    loop = 'loop' if rest.endswith('@loop') else 'travel' if rest.endswith('@travel') else False
    if loop: rest = rest[:rest.rindex('@')]
    path, _, pick = rest.partition('#')
    EXTRA[key] = (path, pick or None, loop)
# which joint a bone points at: the line the figure's bone is brought onto the recording's
AIMS = {'spine': 'spine1', 'spine1': 'spine2', 'spine2': 'neck', 'neck': 'head', 'head': 'headtop_end'}
for side in ('left', 'right'):
    AIMS.update({f'{side}shoulder': f'{side}arm', f'{side}arm': f'{side}forearm', f'{side}forearm': f'{side}hand', f'{side}hand': f'{side}handmiddle1',
                 f'{side}upleg': f'{side}leg', f'{side}leg': f'{side}foot', f'{side}foot': f'{side}toebase', f'{side}toebase': f'{side}toe_end'})
    for finger in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        for i in (1, 2, 3): AIMS[f'{side}hand{finger}{i}'] = f'{side}hand{finger}{i + 1}'
def log(*a): print('RIG', *a, flush=True)
# (a rig made on Meshy's own skeleton names a few bones otherwise)
ALIAS = {'spine01': 'spine1', 'spine02': 'spine2', 'head_end': 'headtop_end'}
def norm(n):
    k = re.sub(r'^mixamorig\d*', '', n.split(':')[-1], flags=re.I).lower()
    return ALIAS.get(k, k)
# Its fingers are left as they were modelled unless --fingers is given: the recordings' hands are fists and grips, and
# a hand of long claws closed into a fist is claws through its own palm.
FINGERS = '--fingers' in args
def finger(k): return re.search(r'hand(thumb|index|middle|ring|pinky)', k) is not None
def quat(m): return m.to_3x3().normalized().to_quaternion()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---- the figure, as it came: its skeleton and its skin ----
bpy.ops.import_scene.gltf(filepath=figure)
bpy.context.view_layer.update()
rig = max((o for o in scene.objects if o.type == 'ARMATURE'), key=lambda o: len(o.data.bones))
# (the file also holds a small ball that is no part of the figure: only what is bound to the skeleton is kept)
for o in [o for o in scene.objects if o.type == 'MESH' and not len(o.vertex_groups)]:
    print('RIG dropped', o.name, len(o.data.polygons), 'faces: not bound to the skeleton', flush=True)
    bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in scene.objects if o.type == 'MESH']
if rig.animation_data:
    rig.animation_data.action = None
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
for b in rig.pose.bones:
    b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0); b.scale = (1, 1, 1)
bpy.context.view_layer.update()
def cloud():
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in meshes:
        e = o.evaluated_get(dg); m = e.to_mesh()
        out.append(np.array([(e.matrix_world @ v.co)[:] for v in m.vertices], dtype=np.float64)); e.to_mesh_clear()
    return np.concatenate(out)
co = cloud(); lo, hi = co.min(axis=0), co.max(axis=0)
log('as it came: from', [round(v, 3) for v in lo], 'to', [round(v, 3) for v in hi], 'bones', len(rig.data.bones), 'meshes', [(o.name, len(o.data.polygons)) for o in meshes])
# (stood on the floor, over the origin)
tops = [o for o in scene.objects if o.parent is None]
for o in tops: o.location = o.location + Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
bpy.context.view_layer.update()
tall = float(hi[2] - lo[2])
# every bone under the recordings' own names
for b in rig.data.bones:
    bare = b.name.split(':')[-1].replace('mixamorig', '')
    want = 'mixamorig:' + {'Spine01': 'Spine1', 'Spine02': 'Spine2', 'neck': 'Neck', 'head_end': 'HeadTop_End'}.get(bare, bare)
    if b.name != want: b.name = want
T = {norm(b.name): b.name for b in rig.data.bones}
log('bones:', sorted(T)[:80])
def rest_of(arm):
    """Each bone standing: where its head is and how it is turned, in the world."""
    return {norm(b.name): (arm.matrix_world @ b.head_local, quat(arm.matrix_world @ b.matrix_local)) for b in arm.data.bones}
t_rest = rest_of(rig)
foot, toe = t_rest['leftfoot'][0], t_rest['lefttoebase'][0]
log('tall', round(tall, 3), 'hips at', round(t_rest['hips'][0].z, 3), 'it faces', '-y' if toe.y < foot.y else '+y (the page wants -y)')

# ---- the recordings ----
def bring(rel, pick=None):
    path = rel if os.path.isabs(rel) or ':' in rel[:3] else os.path.join(MOVES, rel)
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    if path.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
    else: bpy.ops.import_scene.gltf(filepath=path)
    got = [o for o in bpy.data.objects if o not in before]
    arm = max((o for o in got if o.type == 'ARMATURE'), key=lambda o: len(o.data.bones))
    new = [a for a in bpy.data.actions if a not in acts]
    act = (next((a for a in new if a.name.lower().endswith(pick.lower())), None) or next((a for a in new if pick.lower() in a.name.lower()), None)) if pick else None
    act = act or new[0]
    for o in got:
        if o is not arm: bpy.data.objects.remove(o, do_unlink=True)
    # (a file with several motions brings them stacked: only the one wanted is left playing)
    for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
    arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
    return arm, act
def aim(rest, key):
    to = AIMS.get(key)
    if to is None or to not in rest or key not in rest: return None
    d = rest[to][0] - rest[key][0]
    return d.normalized() if d.length > 1e-6 else None
order = []          # the figure's bones, parents before children
def walk(b):
    order.append(b)
    for c in b.children: walk(c)
for b in rig.data.bones:
    if b.parent is None: walk(b)
A = quat(rig.matrix_world); Ainv = A.inverted(); Minv = rig.matrix_world.inverted()
R = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}        # each bone standing, in the skeleton's own frame
rig.animation_data_create()
info = {'clips': {}, 'tall': round(tall, 3)}
tracks = []
worst = 0.0
fps = scene.render.fps
def gap(A, B, names):
    return sum(1 - abs(A[0][n].dot(B[0][n])) for n in names) + 2 * abs(A[1].z - B[1].z)
for key, (rel, pick, loop) in list({k: (v, None, False) for k, v in CLIPS.items()}.items()) + list(EXTRA.items()):
    src, act = bring(rel, pick)
    bpy.context.view_layer.update()
    s_rest = rest_of(src)
    S = {norm(b.name): b.name for b in src.data.bones}
    both = [k for k in T if k in S and (FINGERS or not finger(k))]
    # how the figure's standing pose is brought into the recording's (arms up level, legs together): bone by bone
    fit = {}
    for k in both:
        a, b = aim(t_rest, k), aim(s_rest, k)
        fit[k] = a.rotation_difference(b) if a is not None and b is not None else Quaternion()
    ratio = t_rest['hips'][0].z / s_rest['hips'][0].z
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    # every frame of it, as this figure's own bones would have to be turned (and where its hips would be)
    frames = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        now = {k: quat(src.matrix_world @ src.pose.bones[S[k]].matrix) for k in both}
        W = {}; Q = {}; at = None
        for b in order:
            k = norm(b.name)
            if k in now:
                W[b.name] = Ainv @ (now[k] @ s_rest[k][1].inverted() @ fit[k] @ t_rest[k][1])
                Q[b.name] = R[b.name].inverted() @ ((R[b.parent.name] @ W[b.parent.name].inverted() @ W[b.name]) if b.parent else W[b.name])
            else:
                W[b.name] = (W[b.parent.name] @ R[b.parent.name].inverted() @ R[b.name]) if b.parent else R[b.name]
                Q[b.name] = Quaternion()
            if k == 'hips': at = t_rest[k][0] + (src.matrix_world @ src.pose.bones[S[k]].head - s_rest[k][0]) * ratio
        frames.append((Q, at))
        if f == (f0 + f1) // 2 and not loop:
            # (a check: the figure's limbs should now lie along the recording's, whatever their lengths)
            for b in order:
                pb = rig.pose.bones[b.name]; pb.rotation_quaternion = Q[b.name]
                if norm(b.name) == 'hips': pb.location = R[b.name].inverted() @ (Minv @ at - b.head_local)
            bpy.context.view_layer.update()
            for k in ('leftarm', 'leftforearm', 'leftupleg', 'leftleg', 'rightarm', 'rightleg', 'spine1'):
                to = AIMS[k]
                if T.get(to) is None or S.get(to) is None or T.get(k) is None or S.get(k) is None: continue
                a = (rig.matrix_world @ rig.pose.bones[T[to]].head - rig.matrix_world @ rig.pose.bones[T[k]].head).normalized()
                b = (src.matrix_world @ src.pose.bones[S[to]].head - src.matrix_world @ src.pose.bones[S[k]].head).normalized()
                worst = max(worst, np.degrees(a.angle(b)))
    bpy.data.objects.remove(src, do_unlink=True)
    entry = {}
    start = f0
    if loop:
        # The stretch that comes back nearest to where it began: three frames running of one place in it against three
        # of another, over every pair far enough apart to hold a stride.
        N = len(frames); names = [b.name for b in order if norm(b.name) in both and norm(b.name) != 'hips']
        EASE = 5
        best = None
        if loop == 'travel':
            EASE = 0; best = (-0.004 * (N - 1), 0, N - 1)     # (all of it: it ends as it began, further on)
        else:
            for i in range(EASE, N // 2):
                for j in range(i + int(0.45 * fps), N - 3):
                    d = sum(gap(frames[i + k], frames[j + k], names) for k in range(3))
                    # (a longer stretch is a little preferred: two strides repeat less plainly than one)
                    d -= 0.004 * (j - i)
                    if best is None or d < best[0]: best = (d, i, j)
        _, i, j = best
        drift = (frames[j][1] - frames[i][1]) / (j - i); drift.z = 0
        base = Vector((t_rest['hips'][0].x, t_rest['hips'][0].y, 0))
        def placed(g):      # frame g with its travel taken out: over the origin, the height it had
            p = frames[g][1] - drift * (g - i); p0 = frames[i][1]
            return Vector((p.x - p0.x + base.x, p.y - p0.y + base.y, p.z))
        cut = []
        for g in range(i, j):
            Q, _ = frames[g]; at = placed(g)
            back = g - (j - i)                 # the frame as far before the beginning as this one is before the end
            if j - g <= EASE and back >= 0:
                w = (EASE + 1 - (j - g)) / (EASE + 1)
                Q = {n: Q[n].slerp(frames[back][0][n] if Q[n].dot(frames[back][0][n]) >= 0 else -frames[back][0][n], w) for n in Q}
                at = at.lerp(placed(back), w)
            cut.append((Q, at))
        cut.append(cut[0])
        entry['speed'] = round(drift.length * fps, 3)
        log('loop', key, 'frames', i, 'to', j, 'of', N, '=', round((j - i) / fps, 2), 's; it travelled at', entry['speed'], 'm/s, heading', round(float(np.degrees(np.arctan2(drift.x, -drift.y))), 1), 'deg off straight; the join is off by', round(best[0] + 0.004 * (j - i), 3))
        frames = cut; start = 1
    new = bpy.data.actions.new(key)
    rig.animation_data.action = new
    last = {}
    for n, (Q, at) in enumerate(frames):
        for b in order:
            pb = rig.pose.bones[b.name]; q = Q[b.name].copy()
            if b.name in last: q.make_compatible(last[b.name])
            last[b.name] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=start + n)
            if norm(b.name) == 'hips':
                pb.location = R[b.name].inverted() @ (Minv @ at - b.head_local)
                pb.keyframe_insert('location', frame=start + n)
    entry['seconds'] = round((len(frames) - 1) / fps, 3)
    info['clips'][key] = entry
    tracks.append((key, new))
    log('clip', key, 'frames', len(frames), 'hips travel scaled by', round(ratio, 3))
log('limbs off the recording by at most', round(float(worst), 2), 'degrees')

def use(act):
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
def footspeed(act):
    """How fast an in-place walk or run covers ground: the speed at which a foot, while it is down, goes back under the hips."""
    use(act)
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    feet = [T['lefttoebase'], T['righttoebase']]
    pos = {k: [] for k in feet}; hips_y = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        for k in feet: pos[k].append((rig.matrix_world @ rig.pose.bones[k].head).copy())
        hips_y.append((rig.matrix_world @ rig.pose.bones[T['hips']].head).y)
    speeds = []
    for k in feet:
        zs = np.array([p.z for p in pos[k]]); ys = np.array([p.y for p in pos[k]])
        down = zs < zs.min() + 0.03
        v = np.abs(np.diff(ys)) * scene.render.fps
        got = v[down[1:] & down[:-1]]
        if len(got): speeds.append(float(np.percentile(got, 70)))
    ahead = [hips_y[i] - pos[feet[0]][i].y for i in range(len(hips_y))]          # (the figure faces -y)
    footspeed.beat = float(np.argmax(ahead)) / max(1, f1 - f0)
    footspeed.low = float(min(min(p.z for p in pos[k]) for k in feet))
    return float(np.mean(speeds)) if speeds else 0.0
for key, act in tracks:
    if key in ('walk', 'sprint', 'run', 'run2', 'run3', 'run4', 'run5', 'run6', 'crawl') or key in EXTRA:
        measured = round(footspeed(act), 3)
        info['clips'][key].setdefault('speed', measured)       # (a looped motion's speed is the travel that was taken out of it)
        info['clips'][key]['beat'] = round(footspeed.beat, 3)
        log(key, 'covers ground at', info['clips'][key]['speed'], 'm/s; its toe joints come down to', round(footspeed.low, 3), 'm')

# ---- its surfaces: colour and relief only (what it gives back of the light is the page's affair) ----
for m in bpy.data.materials:
    if not m.node_tree: continue
    b = m.node_tree.nodes.get('Principled BSDF')
    if not b: continue
    for inp in b.inputs:
        if inp.name in ('Base Color', 'Alpha', 'Normal'): continue
        for l in list(inp.links): m.node_tree.links.remove(l)
    b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.85
for img in bpy.data.images:
    if img.size[0] > 2048: img.scale(2048, 2048)

if look:
    os.makedirs(look, exist_ok=True)
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 600, 800
    scene.render.image_settings.file_format = 'JPEG'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    for key in (list(EXTRA) or ['idle', 'sprint', 'run4', 'turn180', 'walk']):
        act = dict(tracks)[key]; use(act)
        f0, f1 = act.frame_range
        for i, share in enumerate((0.0, 0.25, 0.5, 0.75, 0.97)):
            scene.frame_set(int(f0 + (f1 - f0) * share))
            for j, d in enumerate((Vector((0.5, -1, 0.1)), Vector((-1, -0.25, 0.1)))):
                target = Vector((0, 0, tall * 0.5)); cam.location = target + d.normalized() * tall * 2.6
                cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
                scene.render.filepath = os.path.join(look, f'{name}-{key}-{i}{"ab"[j]}.jpg')
                bpy.ops.render.render(write_still=True)

rig.animation_data.action = None
for b in rig.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
for key, act in tracks:
    t = rig.animation_data.nla_tracks.new(); t.name = key
    st = t.strips.new(key, int(act.frame_range[0]), act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]
    t.mute = True
scene.frame_set(0)
for o in scene.objects: o.select_set(o.type in ('MESH', 'ARMATURE'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{name}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
                          export_skins=True, export_all_influences=False, export_image_format='WEBP', export_image_quality=86,
                          export_cameras=False, export_lights=False)
json.dump(info, open(os.path.join(OUT, f'{name}.json'), 'w'), indent=1)
log('wrote', f'{name}.glb', round(os.path.getsize(os.path.join(OUT, f'{name}.glb')) / 1048576, 1), 'MB')
