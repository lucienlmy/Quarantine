# Looks at each Megascans model: its size, how many faces, and two quick pictures (from above, north up, and from the
# side), so each can be stood the right way round in the scene.
#   blender -b --factory-startup -P tools/view_megascans.py -- <out folder>
import bpy, sys, os, glob
from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'megascans')
files = sorted(glob.glob(os.path.join(here, '*.glb')) + glob.glob(os.path.join(here, 'unpacked', '*', '*.gltf')) + glob.glob(os.path.join(here, 'unpacked', '*', '*.fbx')))
files = [f for f in files if 'rubble' in os.path.basename(f).lower() or 'debris' in os.path.basename(f).lower()]
for path in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    if path.endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=path)
    else: bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in scene.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    name = os.path.basename(path).split('.')[0][:60]
    print('MODEL', name, '| meshes', len(meshes), [o.name for o in meshes][:4], '| faces', sum(len(o.data.polygons) for o in meshes), '| lo', [round(v, 3) for v in lo], 'hi', [round(v, 3) for v in hi], '| materials', [m.name for o in meshes for m in o.data.materials][:3], flush=True)
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 512, 512
    scene.render.image_settings.file_format = 'JPEG'
    cam_data = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cam_data); scene.collection.objects.link(cam); scene.camera = cam
    c = (lo + hi) / 2; r = max((hi - lo).length / 2, 0.05)
    cam_data.type = 'ORTHO'; cam_data.ortho_scale = max(hi.x - lo.x, hi.y - lo.y) * 1.15
    cam.location = c + Vector((0, 0, r * 4)); cam.rotation_euler = (0, 0, 0); cam_data.clip_start = 0.001; cam_data.clip_end = r * 20
    scene.render.filepath = os.path.join(out, f'{name}-top.jpg'); bpy.ops.render.render(write_still=True)
    cam_data.type = 'PERSP'
    cam.location = c + Vector((0.5, -1.5, 0.7)).normalized() * r * 2.8
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(out, f'{name}-side.jpg'); bpy.ops.render.render(write_still=True)
