# Shared by tools/rig_mate.py and tools/check_mate.py: a plain grey studio and a camera, for the stills of the
# co-op figure (public/people/mate.glb) that are looked at by a person. Not run on its own.
import bpy, math
import numpy as np
from mathutils import Vector


def studio(scene, wide=600, high=900):
    """A grey room with three lamps, bright enough that a dark uniform reads. Returns the camera."""
    for name in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            scene.render.engine = name
            break
        except TypeError:
            continue
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = wide, high, 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'Standard'
    try: scene.view_settings.look = 'None'
    except TypeError: pass
    world = bpy.data.worlds.new('grey'); scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.36, 0.36, 0.36, 1); bg.inputs[1].default_value = 1.0
    # (the figure faces -y: the key lamp is over the camera's right shoulder, a softer one from its left, one behind)
    for name, strength, toward in (('key', 4.0, Vector((-0.55, 1.0, -0.75))), ('fill', 1.6, Vector((0.9, 0.7, -0.25))), ('rim', 3.0, Vector((0.3, -1.0, -0.5)))):
        lamp = bpy.data.lights.new(name, 'SUN'); lamp.energy = strength; lamp.angle = math.radians(12)
        o = bpy.data.objects.new(name, lamp); scene.collection.objects.link(o)
        o.rotation_euler = toward.to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 85; cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 24
    cam.data.clip_start = 0.05; cam.data.clip_end = 200
    return cam


def cloud(meshes):
    """Every vertex of the figure as it is posed now, in the world."""
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in meshes:
        e = o.evaluated_get(dg); m = e.to_mesh()
        a = np.empty(len(m.vertices) * 3, dtype=np.float64); m.vertices.foreach_get('co', a)
        a = a.reshape(-1, 3)
        mw = np.array(e.matrix_world)
        out.append(a @ mw[:3, :3].T + mw[:3, 3]); e.to_mesh_clear()
    return np.concatenate(out)


def shoot(scene, cam, path, direction, target, high, wide=None):
    """One still: the camera looks at `target` from `direction`, far enough off to hold `high` metres top to bottom."""
    aspect = scene.render.resolution_x / scene.render.resolution_y
    need = max(high, (wide or 0) / aspect) * 1.12
    half = math.atan(cam.data.sensor_height / 2 / cam.data.lens)
    d = need / 2 / math.tan(half)
    cam.location = Vector(target) + Vector(direction).normalized() * d
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def shoot_around(scene, cam, path, direction, meshes):
    """One still framed on wherever the figure is now (lying down, say)."""
    co = cloud(meshes); lo, hi = co.min(axis=0), co.max(axis=0)
    mid = (lo + hi) / 2
    size = float(np.linalg.norm(hi - lo))
    shoot(scene, cam, path, direction, mid, size * 0.8, size * 0.95)
