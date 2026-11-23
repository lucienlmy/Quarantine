# Reads what a rigged, animated figure file holds: mesh, textures, skeleton (names, standing pose, how it compares with
# a recording's skeleton) and its motion (length, pace, ground covered, foot lift). Optionally pictures of the motion.
#   blender -b --factory-startup -P look_meshy.py -- <file .fbx|.glb> [<a recording .fbx to compare the skeleton with>] [--look <folder> <name>]
import bpy, sys, os, re, math
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
path = args[0]
other = args[1] if len(args) > 1 and not args[1].startswith('--') else None
look = args[args.index('--look') + 1:args.index('--look') + 3] if '--look' in args else None
def log(*a): print('LOOK', *a, flush=True)
def norm(n): return re.sub(r'^mixamorig\d*', '', n.split(':')[-1], flags=re.I).lower()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def bring(p):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    if p.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=p, automatic_bone_orientation=False)
    else: bpy.ops.import_scene.gltf(filepath=p)
    return [o for o in bpy.data.objects if o not in before], [a for a in bpy.data.actions if a not in acts]
objs, acts = bring(path)
bpy.context.view_layer.update()
log('file', os.path.basename(path), round(os.path.getsize(path) / 1048576, 1), 'MB; scene fps', scene.render.fps)
for o in objs:
    log(' object', o.type, repr(o.name), 'scale', [round(s, 4) for s in o.scale], 'rot', [round(math.degrees(a)) for a in o.rotation_euler], 'parent', o.parent.name if o.parent else None)
meshes = [o for o in objs if o.type == 'MESH']
for o in meshes:
    m = o.data
    tris = sum(len(p.vertices) - 2 for p in m.polygons)
    most = max((len([g for g in v.groups if g.weight > 0]) for v in m.vertices), default=0)
    co = np.array([(o.matrix_world @ v.co)[:] for v in m.vertices])
    log(' mesh', o.name, 'vertices', len(m.vertices), 'triangles', tris, 'uv sets', len(m.uv_layers), 'vertex groups', len(o.vertex_groups), 'most bones on a vertex', most,
        'from', [round(v, 3) for v in co.min(axis=0)], 'to', [round(v, 3) for v in co.max(axis=0)])
for img in bpy.data.images:
    if img.size[0]: log(' image', img.name, list(img.size), 'packed' if img.packed_file else img.filepath[-60:])
for mat in bpy.data.materials:
    b = mat.node_tree.nodes.get('Principled BSDF') if mat.node_tree else None
    if b: log(' material', mat.name, {i.name: (i.links[0].from_node.type if i.links else None) for i in b.inputs if i.name in ('Base Color', 'Metallic', 'Roughness', 'Normal', 'Alpha')})
rigs = [o for o in objs if o.type == 'ARMATURE']
if not rigs:
    log('no skeleton in this file'); sys.exit(0)
rig = max(rigs, key=lambda o: len(o.data.bones))
names = [b.name for b in rig.data.bones]
log('skeleton', rig.name, len(names), 'bones:', names)
W = rig.matrix_world
def head(n): return W @ rig.data.bones[n].head_local
T = {norm(n): n for n in names}
def deg(a, b): return round(math.degrees(a.angle(b)), 1)
if 'leftarm' in T and 'leftforearm' in T:
    d = (head(T['leftforearm']) - head(T['leftarm'])).normalized()
    log('standing pose: upper arm is', round(math.degrees(math.asin(max(-1, min(1, -d.z)))), 1), 'degrees below level (0 = arms straight out, about 45 = arms down and out)')
    chain = ['hips', 'leftupleg', 'leftleg', 'leftfoot']
    leg = sum((head(T[b]) - head(T[a])).length for a, b in zip(chain, chain[1:]))
    arm = sum((head(T[b]) - head(T[a])).length for a, b in zip(['leftarm', 'leftforearm', 'lefthand'], ['leftforearm', 'lefthand']))
    top = head(T['headtop_end']).z if 'headtop_end' in T else None
    log('hips at', round(head(T['hips']).z, 3), 'leg', round(leg, 3), 'arm (shoulder to wrist)', round(arm, 3), 'crown', top and round(top, 3), 'toes point', '-y' if head(T['lefttoebase']).y < head(T['leftfoot']).y else '+y')
if other:
    o2, a2 = bring(other)
    src = next(o for o in o2 if o.type == 'ARMATURE')
    bpy.context.view_layer.update()
    S = {norm(b.name): b for b in src.data.bones}
    log('against the recording skeleton:', len(S), 'bones there;', 'only here:', sorted(set(T) - set(S)), 'only there:', sorted(set(S) - set(T)))
    for k in ('hips', 'spine', 'spine2', 'head', 'leftarm', 'leftforearm', 'lefthand', 'leftupleg', 'leftleg', 'leftfoot', 'lefthandindex1'):
        if k in T and k in S:
            a = (W @ rig.data.bones[T[k]].matrix_local).to_3x3().normalized().to_quaternion()
            b = (src.matrix_world @ S[k].matrix_local).to_3x3().normalized().to_quaternion()
            log('  ', k, 'stands turned', round(math.degrees(a.rotation_difference(b).angle), 1), 'degrees from the recording skeleton')
    for o in o2: bpy.data.objects.remove(o, do_unlink=True)
for act in acts:
    f0, f1 = act.frame_range
    log('motion', repr(act.name), 'frames', f0, f1, '=', round((f1 - f0) / scene.render.fps, 3), 's at', scene.render.fps, 'fps')
if acts and rig.animation_data and rig.animation_data.action:
    act = rig.animation_data.action
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    feet = [T['lefttoebase'], T['righttoebase']]
    pos = {k: [] for k in feet}; hips = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        for k in feet: pos[k].append((W @ rig.pose.bones[k].head).copy())
        hips.append((W @ rig.pose.bones[T['hips']].head).copy())
    hz = [h.z for h in hips]
    log('hips travel over the clip', [round(v, 3) for v in (hips[-1] - hips[0])], 'height between', round(min(hz), 3), 'and', round(max(hz), 3))
    for k in feet:
        zs = np.array([p.z for p in pos[k]]); rel = np.array([(pos[k][i] - hips[i]).y for i in range(len(hips))])
        down = zs < zs.min() + 0.03
        v = np.abs(np.diff(rel)) * scene.render.fps
        got = v[down[1:] & down[:-1]]
        log(' ', k, 'lifts', round(float(zs.max() - zs.min()), 3), 'm; on the floor', int(down.sum()), 'of', len(zs), 'frames; goes back under the hips at', round(float(np.percentile(got, 70)), 2) if len(got) else None, 'm/s; reach fore and aft', round(float(rel.max() - rel.min()), 3), 'm')
    if look:
        folder, name = look
        os.makedirs(folder, exist_ok=True)
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
        scene.render.resolution_x, scene.render.resolution_y = 500, 700
        scene.render.image_settings.file_format = 'JPEG'
        cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
        tall = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
        for i in range(8):
            f = int(f0 + (f1 - f0) * i / 8); scene.frame_set(f)
            at = W @ rig.pose.bones[T['hips']].head
            for j, d in enumerate((Vector((-1, 0, 0.05)), Vector((0.45, -1, 0.1)))):
                target = Vector((at.x, at.y, tall * 0.5)); cam.location = target + d.normalized() * tall * 2.4
                cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
                scene.render.filepath = os.path.join(folder, f'{name}-{"sf"[j]}-{i}.jpg')
                bpy.ops.render.render(write_still=True)
