# Measures recorded turns: how long each takes, how far the hips come round and when, and how far the body travels
# while it does. A turn's worth is in its feet: which steps where. This says which recordings are whole turns that
# start standing, so one can be picked and looked at.
#   blender -b --factory-startup -P tools/measure_turns.py -- "<pack>/<file>.fbx" ...     (paths under seeds/_mixamo)
import bpy, sys, os, math
from mathutils import Vector
MOVES = os.environ.get('MIXAMO_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_mixamo'))
for rel in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try: bpy.ops.import_scene.fbx(filepath=os.path.join(MOVES, rel), automatic_bone_orientation=False)
    except Exception as e: print('TURN', rel, 'could not be read', e); continue
    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    act = rig.animation_data.action
    fps = scene.render.fps
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    bone = lambda end: next(b for b in rig.pose.bones if b.name.endswith(end))
    hips, lup, rup = bone('Hips'), bone('LeftUpLeg'), bone('RightUpLeg')
    yaws = []; pos = []; fl = []; fr = []
    lt, rt = bone('LeftToeBase'), bone('RightToeBase')
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        l = rig.matrix_world @ lup.head; r = rig.matrix_world @ rup.head
        across = (l - r); across.z = 0                      # from its right hip to its left
        fwd = Vector((across.y, -across.x, 0))               # the way it faces (it starts facing -y)
        yaws.append(math.degrees(math.atan2(fwd.x, -fwd.y)))
        pos.append((rig.matrix_world @ hips.head).copy())
        fl.append((rig.matrix_world @ lt.head).z); fr.append((rig.matrix_world @ rt.head).z)
    # unwrap
    out = [yaws[0]]
    for a in yaws[1:]:
        d = a - out[-1]
        while d > 180: d -= 360
        while d < -180: d += 360
        out.append(out[-1] + d)
    total = out[-1] - out[0]
    n = len(out)
    when = lambda share: next((i for i, a in enumerate(out) if abs(a - out[0]) >= abs(total) * share), n - 1) / fps
    travel = (pos[-1] - pos[0]); travel.z = 0
    floor = min(min(fl), min(fr))
    air = sum(1 for a_, b_ in zip(fl, fr) if min(a_, b_) > floor + 0.05) / len(fl)          # share of the time neither foot is down
    drop = pos[0].z - min(p.z for p in pos)
    print(f'TURN {rel[:58]:58} | {(f1 - f0) / fps:.2f} s | turns {total:7.1f} deg | starts facing {out[0]:6.1f} | a tenth done by {when(0.1):.2f} s, half by {when(0.5):.2f} s, nine tenths by {when(0.9):.2f} s | travels {travel.length:.2f} m | in the air {air * 100:3.0f}% | hips dip {drop:.2f} m', flush=True)
