# Looks at a first-person rig (arms and gun) from a downloaded scan folder: its size, faces, bones, clips and texture
# sizes, and three plain pictures (from the side, from the front quarter, and from behind the gun as the eye sees it).
#   blender -b --factory-startup -P tools/view_rig.py -- <out folder> <folder with scene.gltf> [frame]
import bpy, sys, os, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
out, folder = args[0], args[1]
frame = int(args[2]) if len(args) > 2 else 5
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(folder, 'scene.gltf'))
scene = bpy.context.scene
scene.frame_set(frame)
bpy.context.view_layer.update()
meshes = [o for o in scene.objects if o.type == 'MESH']
arm = [o for o in scene.objects if o.type == 'ARMATURE']
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    e = o.evaluated_get(dg); me = e.to_mesh()
    pts += [e.matrix_world @ v.co for k, v in enumerate(me.vertices) if k % 7 == 0]
    e.to_mesh_clear()
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
tag = os.path.basename(os.path.normpath(folder))[:8]
print('RIG', tag, '| meshes', len(meshes), '| faces', sum(len(o.data.polygons) for o in meshes), '| bones', sum(len(a.data.bones) for a in arm),
      '| size', [round(v, 2) for v in (hi - lo)], '| frames', int(scene.frame_start), int(scene.frame_end), '| actions', [(a.name, int(a.frame_range[1])) for a in bpy.data.actions][:6],
      '| textures', sorted({(i.size[0], i.size[1]) for i in bpy.data.images if i.size[0] > 4}), '| materials', [m.name for m in bpy.data.materials][:6], flush=True)
scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.35, 0.36, 0.38, 1); world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.0; scene.collection.objects.link(sun); sun.rotation_euler = (math.radians(50), 0, math.radians(30))
scene.render.resolution_x, scene.render.resolution_y = 960, 540
scene.render.image_settings.file_format = 'JPEG'
cam_data = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cam_data); scene.collection.objects.link(cam); scene.camera = cam
c = (lo + hi) / 2; size = hi - lo; r = size.length / 2
cam_data.clip_start = r * 0.005; cam_data.clip_end = r * 30
def shoot(name, frm, lens=35):
    cam_data.lens = lens
    cam.location = frm; cam.rotation_euler = (c - Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(out, f'{tag}-{name}.jpg'); bpy.ops.render.render(write_still=True)
long = max(range(3), key=lambda i: size[i])            # the barrel runs along the longest axis
side = Vector((0, 0, 0)); side[(long + 1) % 3 if (long + 1) % 3 != 2 else (long + 2) % 3] = 1
shoot('side', c + side * r * 2.4)
quarter = Vector((0, 0, 0)); quarter[long] = 1
shoot('quarter', c + (quarter * 0.9 + side * 0.8 + Vector((0, 0, 0.35))) * r * 2.0)
shoot('quarter2', c + (quarter * -0.9 + side * 0.8 + Vector((0, 0, 0.35))) * r * 2.0)
# as the eye has it: from behind and a little above, a wide lens, looking down the barrel (rigs face -Y here)
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
for name, off in (('eye', Vector((size.x * 0.22, size.y * 0.58, size.z * 0.32))), ('eye2', Vector((-size.x * 0.25, size.y * 0.5, size.z * 0.45)))):
    cam_data.lens = 16
    cam.location = c + off
    cam.rotation_euler = ((c + Vector((0, -size.y * 0.7, -size.z * 0.05))) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(out, f'{tag}-{name}.jpg'); bpy.ops.render.render(write_still=True)
