# Looks at downloaded models: every object's name, size, faces and material, and pictures of the whole and of each
# object with its textures, so the parts worth using can be picked out by name.
#   blender -b --factory-startup -P tools/view_models.py -- <out folder> <scene.gltf> [<scene.gltf> ...] [--each]
import bpy, sys, os
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
each = '--each' in args
args = [a for a in args if a != '--each']
out, files = args[0], args[1:]
os.makedirs(out, exist_ok=True)

def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))

def shoot(scene, cam, objs, path, direction=(0.55, -1.5, 0.5)):
    lo, hi = bounds(objs)
    c = (lo + hi) / 2; r = max((hi - lo).length / 2, 0.02)
    cam.data.clip_start = r * 0.01; cam.data.clip_end = r * 40
    cam.location = c + Vector(direction).normalized() * r * 2.9
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

for path in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    meshes = [o for o in scene.objects if o.type == 'MESH']
    tag = os.path.basename(os.path.dirname(path))[:8]
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 1100, 700
    scene.render.image_settings.file_format = 'JPEG'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    lo, hi = bounds(meshes)
    print('MODEL', tag, '| meshes', len(meshes), '| faces', sum(len(o.data.polygons) for o in meshes), '| lo', [round(v, 3) for v in lo], 'hi', [round(v, 3) for v in hi], flush=True)
    for o in sorted(meshes, key=lambda o: o.name):
        l, h = bounds([o])
        print('  ', o.name[:44].ljust(44), '| faces', str(len(o.data.polygons)).rjust(6), '| size', [round(v, 3) for v in (h - l)], '| at', [round(v, 2) for v in (l + h) / 2], '|', [m.name for m in o.data.materials][:2], flush=True)
    shoot(scene, cam, meshes, os.path.join(out, f'{tag}-all.jpg'))
    shoot(scene, cam, meshes, os.path.join(out, f'{tag}-all2.jpg'), (-0.9, -1.2, 0.6))
    if each:
        for o in meshes: o.hide_render = True
        seen = 0
        for o in sorted(meshes, key=lambda o: -len(o.data.polygons)):
            if seen >= 40: break
            o.hide_render = False
            shoot(scene, cam, [o], os.path.join(out, f'{tag}-{seen:02d}-{o.name[:30].replace("/", "_").replace(" ", "_")}.jpg'))
            o.hide_render = True
            seen += 1
