# A plan of the built place, seen from above with everything over head height cut away, so things can be placed
# between what already lies on the floors. A grid line every metre, numbered.
#   blender -b --factory-startup -P tools/plan.py -- <out.jpg> [cut height, default 2.6] [build folder]
import bpy, sys, os
args = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(args[0]); cut = float(args[1]) if len(args) > 1 else 2.6
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', args[2] if len(args) > 2 else 'build')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
for f in ('scene.glb', 'scans.glb', 'targets.glb'):
    if os.path.exists(os.path.join(root, f)): bpy.ops.import_scene.gltf(filepath=os.path.join(root, f))
for o in scene.objects:
    if o.type == 'MESH' and (o.name.startswith('collide') or 'facade' in o.name or 'graffiti' in o.name or 'decal' in o.name or 'pieces' in o.name or 'leak' in o.name): o.hide_render = True
X0, X1, Y0, Y1 = -0.6, 19.9, -5.6, 3.6
PX = 100
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'TEXTURE'; scene.display.shading.show_cavity = True
scene.render.resolution_x, scene.render.resolution_y = int((X1 - X0) * PX), int((Y1 - Y0) * PX)
scene.render.image_settings.file_format = 'PNG'
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = X1 - X0
cam.location = ((X0 + X1) / 2, (Y0 + Y1) / 2, 20); cam.rotation_euler = (0, 0, 0)
cam.data.clip_start = 20 - cut; cam.data.clip_end = 30
tmp = out + '.png'
scene.render.filepath = tmp
bpy.ops.render.render(write_still=True)
print('PLAN', tmp, flush=True)
