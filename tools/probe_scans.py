# Prints what each downloaded scan is: its parts, their size in metres as imported, faces, and texture sizes.
#   blender -b --factory-startup -P tools/probe_scans.py -- <folder> [<folder> ...]
import bpy, sys, os
from mathutils import Vector
for folder in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, 'scene.gltf'))
    print('==', os.path.basename(folder))
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH': continue
        pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        mats = [m.name for m in ob.data.materials if m]
        print(f'  {ob.name[:40]:40s} {len(ob.data.polygons):8d} faces  size {hi.x - lo.x:6.2f} x {hi.y - lo.y:6.2f} x {hi.z - lo.z:6.2f}  from ({lo.x:.2f}, {lo.y:.2f}, {lo.z:.2f})  {mats}')
    for img in bpy.data.images:
        if img.size[0]: print(f'  image {img.name[:50]} {img.size[0]}x{img.size[1]}')
