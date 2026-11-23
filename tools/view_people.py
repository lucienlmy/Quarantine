# Pictures of downloaded figures, to judge them: the whole body and the head close, under one plain light.
#   blender -b --factory-startup -P tools/view_people.py -- <out folder (absolute)> <scene.gltf> [<scene.gltf> ...]
import bpy, sys, os, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
out, files = args[0], args[1:]
os.makedirs(out, exist_ok=True)
for path in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=path)
    scene.frame_set(0)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    meshes = [o for o in scene.objects if o.type == 'MESH']
    pts = []
    for o in meshes:
        e = o.evaluated_get(deps); m = e.to_mesh()
        step = max(1, len(m.vertices) // 4000)
        pts += [e.matrix_world @ v.co for v in m.vertices[::1] if v.index % step == 0]
        e.to_mesh_clear()
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    tall = hi.z - lo.z
    tag = os.path.basename(os.path.dirname(path))[:8]
    arm = [o for o in scene.objects if o.type == 'ARMATURE']
    print('FIGURE', tag, '| meshes', len(meshes), '| faces', sum(len(o.data.polygons) for o in meshes), '| tall', round(tall, 3), '| wide', round(hi.x - lo.x, 3), '| bones', sum(len(a.data.bones) for a in arm), '| clips', [a.name for a in bpy.data.actions][:4], '| materials', len(bpy.data.materials), flush=True)
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind; prefs.get_devices()
            for d in prefs.devices: d.use = d.type != 'CPU'
            if any(d.use for d in prefs.devices): break
        except Exception: pass
    scene.cycles.device = 'GPU'; scene.cycles.samples = 96; scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 720, 1000
    scene.render.image_settings.file_format = 'JPEG'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.09, 0.095, 0.1, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    c = (lo + hi) / 2
    for name, at, power, size in (('key', Vector((-1.2, -2.2, 1.6)), 420, 1.6), ('rim', Vector((1.8, 1.6, 1.2)), 260, 1.0)):
        ld = bpy.data.lights.new(name, 'AREA'); ld.energy = power * tall * tall / 3.2; ld.size = size * tall / 1.8
        lo_ = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo_)
        lo_.location = c + at * tall / 1.8
        lo_.rotation_euler = (c - lo_.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 60; cam.data.clip_start = tall * 0.01; cam.data.clip_end = tall * 50
    def shoot(name, target, dist, d=(0.28, -1, 0.06)):
        cam.location = target + Vector(d).normalized() * dist
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(out, f'{tag}-{name}.jpg')
        bpy.ops.render.render(write_still=True)
    shoot('body', c, tall * 2.35)
    shoot('head', Vector((c.x, c.y, hi.z - tall * 0.1)), tall * 0.62, (0.22, -1, 0.02))
