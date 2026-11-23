# Gives a still figure (a downloaded model standing with its arms out) the skeleton the motion clips were recorded on,
# binds it, and writes it out with those clips: public/people/<name>.glb and <name>.json (what the clips are, and how
# fast the walk covers ground, so the page can move the figure without its feet sliding).
#   blender -b --factory-startup -P tools/rig_zombie.py -- <name> <figure scene.gltf> [--look <folder for pictures>]
# The clips are motion capture from seeds/_mixamo (games only: they ship inside the build, never as files), so
# public/people is kept out of any repository.
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
args = sys.argv[sys.argv.index('--') + 1:]
name, figure = args[0], args[1]
look = args[args.index('--look') + 1] if '--look' in args else None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'people'); os.makedirs(OUT, exist_ok=True)
MOVES = os.environ.get('MIXAMO_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_mixamo'))
CLIPS = {   # the page's name for it: the recording
    'idle': 'Scary Zombie Pack/zombie idle.fbx',
    'twitch': 'Not So Scary Zombie Pack/zombie agonizing.fbx',
    'scream': 'Scary Zombie Pack/zombie scream.fbx',
    'walk': 'Scary Zombie Pack/zombie walk (in place).fbx',
    'sprint': 'Pro Rifle Pack/sprint forward (in place).fbx',      # a true sprint (7 m/s, long strides): its legs are used, under another clip's arms
    'run': 'Scary Zombie Pack/zombie run (in place).fbx',
    'run4': 'Male Locomotion Pack/standard run (in place).fbx',     # a man running hard: arms pumping
    'run5': 'Action Adventure Pack/running (in place).fbx',
    'run2': 'Creature Pack/mutant run (in place).fbx',
    'run3': 'Male Injured Pack/injured run (in place).fbx',
    'turn180': 'Sword and Shield Pack/sword and shield 180 turn.fbx',   # a real about-turn, stepped: 0.8 s (its legs are used)
    'crawl': 'Scary Zombie Pack/running crawl (in place).fbx',
    'lunge': 'Creature Pack/mutant jump attack.fbx',
    'attack': 'Scary Zombie Pack/zombie attack.fbx',
    'bite': 'Scary Zombie Pack/zombie neck bite.fbx',
    'hit': 'Not So Scary Zombie Pack/zombie reaction hit.fbx',
    'stumble': 'Not So Scary Zombie Pack/zombie stumbling.fbx',
    'standup': 'Not So Scary Zombie Pack/zombie stand up.fbx',
    'death': 'Scary Zombie Pack/zombie death.fbx',
    'dying': 'Scary Zombie Pack/zombie dying.fbx',
}
def log(*a): print('RIG', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---- the figure: metres, feet on the ground, facing -y ----
bpy.ops.import_scene.gltf(filepath=figure)
bpy.context.view_layer.update()
meshes = [o for o in scene.objects if o.type == 'MESH']
for o in scene.objects: o.select_set(False)
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
def cloud():
    return np.concatenate([np.array([v.co[:] for v in o.data.vertices], dtype=np.float64) for o in meshes])
co = cloud(); lo, hi = co.min(axis=0), co.max(axis=0)
unit = 0.01 if hi[2] - lo[2] > 10 else 1.0
shift = Matrix.Scale(unit, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
for o in meshes: o.data.transform(shift)
co = cloud(); lo, hi = co.min(axis=0), co.max(axis=0)
tall = hi[2]
arms = co[np.abs(co[:, 0]) > 0.45 * (hi[0] - lo[0]) / 2 + 0.2]
log('figure', name, 'tall', round(tall, 3), 'span', round(hi[0] - lo[0], 3), 'arms at height', round(float(np.median(arms[:, 2])), 3), 'meshes', [(o.name, len(o.data.polygons)) for o in meshes])

# ---- the skeleton, from one of the recordings, made the figure's size ----
def bring(rel):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=os.path.join(MOVES, rel), automatic_bone_orientation=False)
    got = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in got if o.type == 'ARMATURE')
    act = next(a for a in bpy.data.actions if a not in acts)
    for o in got:
        if o is not arm: bpy.data.objects.remove(o, do_unlink=True)
    return arm, act
rig, first = bring(CLIPS['idle'])
first.name = 'idle'
bpy.context.view_layer.update()
rest = {b.name: rig.matrix_world @ b.head_local for b in rig.data.bones}
top = next(rig.matrix_world @ b.head_local for b in rig.data.bones if b.name.endswith('HeadTop_End')).z      # the crown
hand = next(n for n in rest if n.endswith('LeftHand'))
shoulder_z = rest[next(n for n in rest if n.endswith('LeftArm'))].z
log('skeleton tall', round(top, 3), 'hand at', [round(v, 3) for v in rest[hand]], 'bones', len(rest), 'object scale', [round(s, 4) for s in rig.scale])
# (the head's last bone ends at the crown: the skeleton is scaled so that it does on this figure too)
s = tall / top
rig.scale = rig.scale * s
bpy.context.view_layer.update()
log('scaled by', round(s, 3), '-> shoulder at', round(shoulder_z * s, 3), 'hand at x', round(rest[hand].x * s, 3))

# ---- bind ----
# Blender's own binding (how each bone's pull spreads through the mesh) wants one sealed skin, and a downloaded figure
# is shirt, trousers, hair and body as separate open shells: it fails on them. So a sealed copy of the whole figure is
# made (a remesh, a centimetre or so coarse), that is bound, and every real vertex takes the weights of the copy's
# surface nearest to it.
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
for o in scene.objects: o.select_set(False)
copies = []
for o in meshes:
    c = o.copy(); c.data = o.data.copy(); scene.collection.objects.link(c); c.select_set(True); copies.append(c)
bpy.context.view_layer.objects.active = copies[0]
bpy.ops.object.join()
proxy = copies[0]; proxy.name = 'proxy'
mod = proxy.modifiers.new('r', 'REMESH'); mod.mode = 'VOXEL'; mod.voxel_size = 0.011; mod.adaptivity = 0.0
bpy.ops.object.modifier_apply(modifier=mod.name)
for o in scene.objects: o.select_set(False)
proxy.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
got = sum(1 for v in proxy.data.vertices if any(g.weight > 0 for g in v.groups))
log('sealed copy:', len(proxy.data.vertices), 'vertices,', got, 'bound,', len(proxy.vertex_groups), 'bones')
for o in meshes:
    for ob in scene.objects: ob.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    dt = o.modifiers.new('w', 'DATA_TRANSFER'); dt.object = proxy
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.datalayout_transfer(modifier=dt.name)
    bpy.ops.object.modifier_apply(modifier=dt.name)
    # at most four bones to a vertex, and their shares adding to one (what the page's skinning takes)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    o.parent = rig; o.matrix_parent_inverse = rig.matrix_world.inverted()
    am = o.modifiers.new('Armature', 'ARMATURE'); am.object = rig
    w = sum(1 for v in o.data.vertices if any(g.weight > 0 for g in v.groups))
    log('bound', o.name, 'vertices with weights', w, 'of', len(o.data.vertices))
bpy.data.objects.remove(proxy, do_unlink=True)
rig.data.pose_position = 'POSE'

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
log('materials', [(m.name, m.blend_method if hasattr(m, 'blend_method') else '') for m in bpy.data.materials])

# ---- the recordings: each becomes a track of this skeleton's ----
info = {'clips': {}, 'tall': round(tall, 3)}
rig.animation_data_create()
def footspeed(act):
    """How fast an in-place walk or run covers ground: the speed at which a foot, while it is down, goes back under the hips."""
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    feet = [n for n in rest if n.endswith('LeftToeBase') or n.endswith('RightToeBase')]
    pos = {k: [] for k in feet}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        for k in feet: pos[k].append((rig.matrix_world @ rig.pose.bones[k].head).copy())
    speeds = []
    for k in feet:
        zs = np.array([p.z for p in pos[k]]); ys = np.array([p.y for p in pos[k]])
        down = zs < zs.min() + 0.03
        v = np.abs(np.diff(ys)) * scene.render.fps
        got = v[down[1:] & down[:-1]]
        if len(got): speeds.append(float(np.percentile(got, 70)))
    # (and where in the clip the left foot is furthest forward, as a share of its length: so two runs can be put in step)
    left = next(k for k in feet if 'Left' in k)
    hips_y = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f); hips_y.append((rig.matrix_world @ rig.pose.bones[next(n for n in rest if n.endswith('Hips'))].head).y)
    ahead = [hips_y[i] - pos[left][i].y for i in range(len(hips_y))]          # (the figure faces -y)
    footspeed.beat = float(np.argmax(ahead)) / max(1, f1 - f0)
    return float(np.mean(speeds)) if speeds else 0.0
tracks = []
for key, rel in CLIPS.items():
    if key == 'idle': act = first
    else:
        other, act = bring(rel); act.name = key
        bpy.data.objects.remove(other, do_unlink=True)
    f0, f1 = act.frame_range
    entry = {'seconds': round((f1 - f0) / scene.render.fps, 3)}
    if key in ('walk', 'sprint', 'run', 'run2', 'run3', 'run4', 'run5', 'crawl'):
        entry['speed'] = round(footspeed(act), 3); entry['beat'] = round(footspeed.beat, 3)
    info['clips'][key] = entry
    tracks.append((key, act))
rig.animation_data.action = None
for key, act in tracks:
    t = rig.animation_data.nla_tracks.new(); t.name = key
    st = t.strips.new(key, int(act.frame_range[0]), act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]
    t.mute = True
log('clips', info['clips'])

if look:
    # pictures of it in three moments of its walk, to see how the binding holds at the joints
    os.makedirs(look, exist_ok=True)
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 600, 800
    scene.render.image_settings.file_format = 'JPEG'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    for key in ('run', 'run2', 'run3', 'lunge', 'twitch', 'standup'):
        act = dict(tracks)[key]
        rig.animation_data.action = act
        if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
        f0, f1 = act.frame_range
        for i, share in enumerate((0.1, 0.45, 0.8)):
            scene.frame_set(int(f0 + (f1 - f0) * share))
            for j, d in enumerate((Vector((0.5, -1, 0.1)), Vector((-1, -0.25, 0.1)))):
                target = Vector((0, 0, tall * 0.5)); cam.location = target + d.normalized() * tall * 2.6
                cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
                scene.render.filepath = os.path.join(look, f'{name}-{key}-{i}{"ab"[j]}.jpg')
                bpy.ops.render.render(write_still=True)
    rig.animation_data.action = None
    scene.frame_set(0)

for o in scene.objects: o.select_set(o.type in ('MESH', 'ARMATURE'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{name}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
                          export_skins=True, export_all_influences=False, export_image_format='WEBP', export_image_quality=86,
                          export_cameras=False, export_lights=False)
json.dump(info, open(os.path.join(OUT, f'{name}.json'), 'w'), indent=1)
log('wrote', f'{name}.glb', round(os.path.getsize(os.path.join(OUT, f'{name}.glb')) / 1048576, 1), 'MB')
