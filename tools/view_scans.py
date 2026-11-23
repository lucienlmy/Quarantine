# Renders a quick textured picture of each mesh in a downloaded scan, so one can see what each part is.
#   blender -b --factory-startup -P tools/view_scans.py -- <out folder> <scan folder> [min faces]
import bpy, sys, os, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
out, folder = args[0], args[1]
min_faces = int(args[2]) if len(args) > 2 else 500
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(folder, 'scene.gltf'))
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'FLAT'
scene.display.shading.color_type = 'TEXTURE'
scene.render.resolution_x, scene.render.resolution_y = 640, 480
scene.render.image_settings.file_format = 'JPEG'
cam_data = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cam_data); scene.collection.objects.link(cam); scene.camera = cam
meshes = [o for o in scene.objects if o.type == 'MESH' and len(o.data.polygons) >= min_faces]
tag = os.path.basename(folder)[:6]
def shoot(objs, name):
    for o in scene.objects:
        if o.type == 'MESH': o.hide_render = o not in objs
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (lo + hi) / 2; r = (hi - lo).length / 2
    cam.location = c + Vector((0.9, -1.5, 0.9)).normalized() * r * 2.6
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data.clip_end = r * 20; cam_data.clip_start = r * 0.01
    scene.render.filepath = os.path.join(out, f'{tag}-{name}.jpg')
    bpy.ops.render.render(write_still=True)
shoot(meshes, 'all')
if len(meshes) > 1:
    for i, o in enumerate(meshes[:10]): shoot([o], f'{i}')
