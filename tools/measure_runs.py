# Measures recorded runs (in place), to tell a jog from a sprint: how long one cycle takes, how fast the ground goes by
# under the planted foot, how long a stride that makes, how high the feet come and how far the body pitches forward.
#   blender -b --factory-startup -P tools/measure_runs.py -- "<pack>/<file>.fbx" ...     (paths under seeds/_mixamo)
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
MOVES = os.environ.get('MIXAMO_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_mixamo'))
for rel in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.fbx(filepath=os.path.join(MOVES, rel), automatic_bone_orientation=False)
    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    act = rig.animation_data.action
    fps = scene.render.fps
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    name = lambda end: next(b.name for b in rig.pose.bones if b.name.endswith(end))
    toes = [name('LeftToeBase'), name('RightToeBase')]
    hips, head = name('Hips'), name('Head')
    P = {k: [] for k in toes}; pitch = []; hz = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        for k in toes: P[k].append((rig.matrix_world @ rig.pose.bones[k].head).copy())
        a = rig.matrix_world @ rig.pose.bones[hips].head; b = rig.matrix_world @ rig.pose.bones[head].head
        d = b - a; pitch.append(math.degrees(math.atan2(-d.y, d.z)))       # (the figure faces -y: forward of upright is positive)
        hz.append(a.z)
    speeds = []; lift = 0.0
    for k in toes:
        z = np.array([p.z for p in P[k]]); y = np.array([p.y for p in P[k]])
        lift = max(lift, float(z.max() - z.min()))
        planted = z < z.min() + 0.03
        v = np.abs(np.diff(y)) * fps
        s = v[planted[1:] & planted[:-1]]
        if len(s): speeds.append(float(np.percentile(s, 70)))
    speed = float(np.mean(speeds)) if speeds else 0.0
    cycle = (f1 - f0) / fps
    print(f'RUN {rel[:52]:52} | cycle {cycle:.2f} s | {speed:.2f} m/s | stride {speed * cycle / 2:.2f} m | feet lift {lift:.2f} m | pitch {np.mean(pitch):5.1f} deg | hips bob {max(hz) - min(hz):.3f} m', flush=True)
