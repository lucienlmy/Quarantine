# What each downloaded model is, before it is placed: its parts, its size as it comes, and a picture of it from above
# and from two sides with a metre grid (so that its true size and which way it faces can be told).
#   blender -b --factory-startup -P tools/inspect_scans.py -- <out folder> <uid> [<uid> ...]
import bpy, sys, os, math
import numpy as np
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT, uids = args[0], args[1:]
SCANS = os.environ.get('SKETCHFAB_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sketchfab'))
os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'
scene.render.resolution_x = 520; scene.render.resolution_y = 520
scene.render.film_transparent = False
world = bpy.data.worlds.new('w'); scene.world = world; world.color = (0.25, 0.25, 0.25)
cam_d = bpy.data.cameras.new('c'); cam_d.type = 'ORTHO'; cam = bpy.data.objects.new('c', cam_d); scene.collection.objects.link(cam); scene.camera = cam

for uid in uids:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SCANS, uid, 'scene.gltf'))
    got = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in got if o.type == 'MESH']
    lo = np.full(3, 1e9); hi = np.full(3, -1e9); parts = []
    for o in meshes:
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        m = np.array(o.matrix_world); co = co @ m[:3, :3].T + m[:3, 3]
        lo = np.minimum(lo, co.min(axis=0)); hi = np.maximum(hi, co.max(axis=0))
        parts.append((o.name[:28], len(o.data.polygons), [round(float(v), 2) for v in (co.max(axis=0) - co.min(axis=0))], len(o.data.materials)))
    size = hi - lo; mid = (lo + hi) / 2
    print(f'MODEL {uid[:8]} size x,y,z = {[round(float(v), 3) for v in size]} lowest z {lo[2]:.3f} parts {len(meshes)} polys {sum(p[1] for p in parts)}', flush=True)
    for p in sorted(parts, key=lambda p: -p[1])[:8]: print('   ', p, flush=True)
    # a grid of unit squares (in the model's own units) under it
    r = float(max(size)) * 0.75
    cam_d.ortho_scale = r * 2.1
    views = {'top': ((mid[0], mid[1], hi[2] + 10), (0, 0, 0)), 'front': ((mid[0], lo[1] - 10, mid[2]), (math.radians(90), 0, 0)), 'side': ((hi[0] + 10, mid[1], mid[2]), (math.radians(90), 0, math.radians(90)))}
    for name, (loc, rot) in views.items():
        cam.location = loc; cam.rotation_euler = rot
        cam_d.clip_end = 1000
        scene.render.filepath = os.path.join(OUT, f'{uid[:8]}-{name}.png')
        bpy.ops.render.render(write_still=True)
    for o in got: bpy.data.objects.remove(o, do_unlink=True)
