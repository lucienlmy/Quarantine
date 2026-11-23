# Makes the figure the other players are seen as in co-op: an officer holding a pistol in both hands. It takes a
# Mixamo character that comes with its own skeleton and skin (Characters/Swat.fbx), puts the pistol recordings onto
# that skeleton, and writes public/people/mate.glb and mate.json (clip lengths, the pace of each walk and run, the
# figure's height, the name of its right hand bone).
#   blender -b --factory-startup -P tools/rig_mate.py                       (builds public/people/mate.glb + mate.json)
#   blender -b --factory-startup -P tools/rig_mate.py -- --downs <folder>   (no build: the last frame of every fall there is, to choose `down` from)
#   blender -b --factory-startup -P tools/rig_mate.py -- --character "Characters/Swat Guy.fbx" --front <file.png>
#                                                                           (no build: another character standing in `idle`, from the front)
#   other switches: --name <name> (default mate), --down "<pack/clip.fbx>" (which fall is `down`)
# Then tools/check_mate.py reads the .glb back in, checks it and takes the stills in shots/mate.
#
# The character's skeleton has the recordings' bone names but not their proportions (broader shoulders, shorter legs,
# an extra neck bone), so nothing is copied across as numbers. As in tools/rig_made.py: for every bone and frame the
# recording says how far that bone has turned, in the world, from the recording's own standing pose, and the figure's
# bone is turned by the same from its standing pose. The hips travel as the recording's do, scaled by leg length. Then
# the two wrists are brought back to where the recording has them against each other (broader shoulders would leave
# the hands apart on the grip), by bending the elbows; and each foot is set at the height the recording has it, then
# raised by whatever of its boot is still under the floor, by bending the knee. `down` is lifted until its back lies
# on the floor, not in it; kneeling and getting up are moved to where getting down ends.
# What is written, as the page expects of its people: metres, standing on the floor, facing -y here (+z on the page),
# bones named mixamorig<Name> with no colon, every clip beginning at time 0, the walks and runs in place.
# The clips are motion capture from seeds/_mixamo (games only: they ship inside the build, never as files), so
# public/people is kept out of any repository.
import bpy, sys, os, json, re, io, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mate_look

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(flag, default=None): return args[args.index(flag) + 1] if flag in args else default
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'people')
MOVES = os.environ.get('MIXAMO_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_mixamo'))
name = opt('--name', 'mate')
character = opt('--character', 'Characters/Swat.fbx')
front, downs = opt('--front'), opt('--downs')
PACK = 'Pistol Handgun Locomotion Pack/'
CLIPS = {   # the page's name for it: the recording
    'idle': PACK + 'pistol idle.fbx',
    'walk': PACK + 'pistol walk (in place).fbx',
    'walkBack': PACK + 'pistol walk backward (in place).fbx',
    'run': PACK + 'pistol run (in place).fbx',
    'runBack': PACK + 'pistol run backward (in place).fbx',
    'strafe': PACK + 'pistol strafe (in place).fbx',
    'kneel': PACK + 'pistol stand to kneel.fbx',
    'kneelIdle': PACK + 'pistol kneeling idle.fbx',
    'stand': PACK + 'pistol kneel to stand.fbx',
    'down': opt('--down', 'Survival/Standing React Death Backward.fbx'),     # (of the falls in FALLS, the one that ends most plainly flat on its back)
    'hurt': 'Male Injured Pack/injured hurting idle.fbx',
}
LOOPS = ('idle', 'walk', 'walkBack', 'run', 'runBack', 'strafe', 'kneelIdle', 'hurt')
PACED = ('walk', 'walkBack', 'run', 'runBack', 'strafe')
FALLS = ['Shooter Pack/walking to dying.fbx', 'Survival/Death.fbx', 'Survival/Standing React Death Backward.fbx', 'Survival/Death From Right.fbx',
         'Survival/Falling Down.fbx', 'Survival/Stumble Backwards.fbx', 'Survival/Falling Flat Impact.fbx', 'Survival/Two Handed Sword Death.fbx',
         'Pro Rifle Pack/death from the front.fbx', 'Pro Rifle Pack/death from the back.fbx', 'Pro Rifle Pack/death from front headshot.fbx',
         'Pro Rifle Pack/death from back headshot.fbx', 'Pro Rifle Pack/death crouching headshot front.fbx', 'Sword and Shield Pack/sword and shield death.fbx',
         'Scary Zombie Pack/zombie death.fbx', 'Scary Zombie Pack/zombie dying.fbx']
def log(*a): print('MATE', *a, flush=True)
def norm(n): return re.sub(r'^mixamorig\d*', '', n.split(':')[-1], flags=re.I).lower()
def quat(m): return m.to_3x3().normalized().to_quaternion()
def r3(v): return [round(float(x), 3) for x in v]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
fps = 30

# ---- the character: its own skeleton and skin, made metres, standing at the origin ----
bpy.ops.import_scene.fbx(filepath=os.path.join(MOVES, character), automatic_bone_orientation=False)
bpy.context.view_layer.update()
rig = max((o for o in scene.objects if o.type == 'ARMATURE'), key=lambda o: len(o.data.bones))
if rig.animation_data:
    rig.animation_data.action = None
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
meshes = [o for o in scene.objects if o.type == 'MESH' and len(o.vertex_groups)]
for o in scene.objects: o.select_set(False)
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw; o.select_set(True)
rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)      # (it comes in centimetres, lying on its back)
for o in meshes:
    o.parent = rig; o.matrix_parent_inverse = Matrix.Identity(4)
for o in [o for o in scene.objects if o is not rig and o not in meshes]: bpy.data.objects.remove(o, do_unlink=True)
for b in rig.pose.bones:
    b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0); b.scale = (1, 1, 1)
for b in rig.data.bones: b.name = 'mixamorig' + b.name.split(':')[-1].replace('mixamorig', '')       # (no colon: what the page looks bones up by)
bpy.context.view_layer.update()
co = mate_look.cloud(meshes); lo, hi = co.min(axis=0), co.max(axis=0)
tall = float(hi[2])
T = {norm(b.name): b.name for b in rig.data.bones}
H = {b.name: b.head_local.copy() for b in rig.data.bones}                    # each bone standing: where its joint is
R = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}         # and how it is turned
t_rest = {norm(n): (H[n], R[n]) for n in H}
order = []
def walk(b):
    order.append(b)
    for c in b.children: walk(c)
for b in rig.data.bones:
    if b.parent is None: walk(b)
tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
log('character', character, 'from', r3(lo), 'to', r3(hi), 'tall', round(tall, 3), 'bones', len(order), 'triangles', tris,
    'faces', '-y' if H[T['lefttoebase']].y < H[T['leftfoot']].y else '+y (the page wants -y)', '; its left hand is at x', round(H[T['lefthand']].x, 3))
for img in bpy.data.images:
    if img.size[0]: log(' image', img.name, list(img.size))

# each boot: the points of the skin that follow its foot and toe bones, as those bones carry them (to keep them out of the floor)
BOOT = {}
for o in meshes:
    names = {g.index: g.name for g in o.vertex_groups}
    for v in o.data.vertices:
        if not v.groups: continue
        g = max(v.groups, key=lambda g: g.weight); k = norm(names[g.group])
        if g.weight >= 0.5 and k in ('leftfoot', 'lefttoebase', 'rightfoot', 'righttoebase'):
            BOOT.setdefault(names[g.group], []).append((R[names[g.group]].inverted() @ (v.co - H[names[g.group]]))[:])
BOOT = {n: np.array(v) for n, v in BOOT.items()}
log('boots:', {n: len(v) for n, v in BOOT.items()}, 'points')
def lowest(bone, at, turned):
    """The lowest of a bone's boot points with the bone's joint at `at`, turned as `turned`."""
    if bone not in BOOT: return 1e9
    return float((BOOT[bone] @ np.array(turned.to_matrix()).T)[:, 2].min() + at.z)

# ---- the recordings, turned into this skeleton's own poses ----
AIMS = {}       # the limbs whose line is brought exactly onto the recording's (they differ by a degree where both stand)
for side in ('left', 'right'):
    AIMS.update({f'{side}arm': f'{side}forearm', f'{side}forearm': f'{side}hand', f'{side}upleg': f'{side}leg', f'{side}leg': f'{side}foot'})
def bring(rel):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=os.path.join(MOVES, rel), automatic_bone_orientation=False)
    got = [o for o in bpy.data.objects if o not in before]
    arm = max((o for o in got if o.type == 'ARMATURE'), key=lambda o: len(o.data.bones))
    act = next(a for a in bpy.data.actions if a not in acts)
    for o in got:
        if o is not arm: bpy.data.objects.remove(o, do_unlink=True)
    return arm, act
def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def bend(S, E0, W0, goal):
    """A limb (shoulder, elbow, wrist; or hip, knee, ankle) and where its end should be: the middle joint that puts it there, swung out as it was."""
    a, b = (E0 - S).length, (W0 - E0).length
    line = goal - S
    d = min(max(line.length, abs(a - b) + 1e-4), a + b - 1e-4)
    n = line.normalized()
    out = (E0 - S) - n * (E0 - S).dot(n)
    out = out.normalized() if out.length > 1e-5 else n.orthogonal().normalized()
    x = (a * a - b * b + d * d) / (2 * d)
    E = S + n * x + out * math.sqrt(max(0.0, a * a - x * x))
    return E, S + n * d
def turn_into(rel, lift=None):
    """One recording as (every frame: each bone's turn from standing, where the hips are), and what was noticed.
    `lift`: metres the hips are raised by, frame by frame."""
    src, act = bring(rel)
    bpy.context.view_layer.update()
    sw = src.matrix_world
    S = {norm(b.name): b.name for b in src.data.bones}
    s_rest = {norm(b.name): (sw @ b.head_local, quat(sw @ b.matrix_local)) for b in src.data.bones}
    both = [k for k in T if k in S]
    fit = {}
    for k in both:
        to = AIMS.get(k)
        if to and to in t_rest and to in s_rest:
            fit[k] = (t_rest[to][0] - t_rest[k][0]).normalized().rotation_difference((s_rest[to][0] - s_rest[k][0]).normalized())
        else: fit[k] = Quaternion()
    # (how far the hips move is scaled by the legs: hip joint to ankle, here against there)
    leg = lambda rest: rest['leftupleg'][0].z - rest['leftfoot'][0].z
    ratio = leg(t_rest) / leg(s_rest)
    hand = (t_rest['lefthandmiddle1'][0] - t_rest['lefthand'][0]).length / (s_rest['lefthandmiddle1'][0] - s_rest['lefthand'][0]).length
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    frames = []; note = {'apart': [], 'ratio': ratio, 'feet': 0.0}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        now = {k: quat(sw @ src.pose.bones[S[k]].matrix) for k in both}
        at = t_rest['hips'][0] + (sw @ src.pose.bones[S['hips']].head - s_rest['hips'][0]) * ratio
        if lift is not None: at.z += float(lift[f - f0])
        W = {}; P = {}
        for b in order:
            k = norm(b.name)
            if k in now: W[b.name] = now[k] @ s_rest[k][1].inverted() @ fit[k] @ t_rest[k][1]
            else: W[b.name] = (W[b.parent.name] @ R[b.parent.name].inverted() @ R[b.name]) if b.parent else R[b.name].copy()
            P[b.name] = (P[b.parent.name] + W[b.parent.name] @ (R[b.parent.name].inverted() @ (H[b.name] - H[b.parent.name]))) if b.parent else at.copy()
        # the wrists, back to where the recording has them against each other (all the way when they are together on
        # the grip, not at all when the arms are doing separate things)
        sl, sr = sw @ src.pose.bones[S['lefthand']].head, sw @ src.pose.bones[S['righthand']].head
        w = 1 - smooth(0.2, 0.34, (sl - sr).length)
        L, Rt = P[T['lefthand']], P[T['righthand']]
        before = (L - Rt).length
        if w > 0:
            mid = (L + Rt) / 2; off = (sl - sr) * hand
            for side, goal in (('left', mid + off / 2), ('right', mid - off / 2)):
                arm, fore, hnd = T[f'{side}arm'], T[f'{side}forearm'], T[f'{side}hand']
                goal = P[hnd].lerp(goal, w)
                E, goal = bend(P[arm], P[fore], P[hnd], goal)
                W[arm] = (P[fore] - P[arm]).normalized().rotation_difference((E - P[arm]).normalized()) @ W[arm]
                W[fore] = (P[hnd] - P[fore]).normalized().rotation_difference((goal - E).normalized()) @ W[fore]
                P[fore] = E; P[hnd] = goal
        note['apart'].append(((sl - sr).length, before, (P[T['lefthand']] - P[T['righthand']]).length))
        # the feet, to the height the recording has them at: the ball of each foot is on the floor when the recording's
        # is (this figure's ankles are higher in their boots, and a foot tipped about a higher ankle would dig in or
        # float). Then up by as much as any of the boot is still under the floor: its boots are longer and thicker
        # than the recording's bare feet, and pushing off the toes would put their caps through it.
        for side in ('left', 'right'):
            up, shin, foot, toe = T[f'{side}upleg'], T[f'{side}leg'], T[f'{side}foot'], T[f'{side}toebase']
            dz = (sw @ src.pose.bones[S[f'{side}toebase']].head).z * ratio - P[toe].z
            under = min(lowest(foot, P[foot], W[foot]), lowest(toe, P[toe], W[toe])) + dz
            if under < 0: dz -= under
            note['feet'] = max(note['feet'], abs(dz))
            E, goal = bend(P[up], P[shin], P[foot], P[foot] + Vector((0, 0, dz)))
            W[up] = (P[shin] - P[up]).normalized().rotation_difference((E - P[up]).normalized()) @ W[up]
            W[shin] = (P[foot] - P[shin]).normalized().rotation_difference((goal - E).normalized()) @ W[shin]
            P[shin] = E; P[foot] = goal
        Q = {}
        for b in order:
            Q[b.name] = R[b.name].inverted() @ ((R[b.parent.name] @ W[b.parent.name].inverted() @ W[b.name]) if b.parent else W[b.name])
        frames.append((Q, at, W))
    bpy.data.objects.remove(src, do_unlink=True)
    bpy.data.actions.remove(act)
    return frames, note
def gap(A, B):
    """How far one frame's pose is from another's: the most any bone is turned between them (degrees), and how far the hips are apart (metres)."""
    worst = max(math.degrees(2 * math.acos(min(1.0, abs(A[0][n].dot(B[0][n]))))) for n in A[0])
    return worst, (A[1] - B[1]).length
def write(key, frames):
    act = bpy.data.actions.new(key)
    rig.animation_data_create(); rig.animation_data.action = act
    last = {}
    for n, (Q, at, _) in enumerate(frames):             # (from frame 0: the clip begins at time 0)
        for b in order:
            pb = rig.pose.bones[b.name]; q = Q[b.name].copy()
            if b.name in last: q.make_compatible(last[b.name])
            last[b.name] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=n)
            if b.parent is None:
                pb.location = R[b.name].inverted() @ (at - H[b.name])
                pb.keyframe_insert('location', frame=n)
    return act
def use(act):
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
def play(act):
    """Every frame of a clip as it now is on the figure: the lowest point of its skin, and where its toes are."""
    use(act)
    toes = [T['lefttoebase'], T['righttoebase']]
    low = []; feet = {k: [] for k in toes}; play.worst = (1e9, '')
    for f in range(int(act.frame_range[0]), int(act.frame_range[1]) + 1):
        scene.frame_set(f)
        co = mate_look.cloud(meshes); i = int(co[:, 2].argmin())
        low.append(float(co[i, 2]))
        for k in toes: feet[k].append(rig.pose.bones[k].head.copy())
        if co[i, 2] < play.worst[0]:
            # (which part of it that is: the bone that vertex mostly follows)
            n = 0; o = meshes[0]
            for o in meshes:
                if i < n + len(o.data.vertices): break
                n += len(o.data.vertices)
            g = max(o.data.vertices[i - n].groups, key=lambda g: g.weight)
            play.worst = (co[i, 2], f'frame {f}, on {o.vertex_groups[g.group].name}, at {r3(co[i])}; toes at ' + ' '.join(str(r3(feet[k][-1])) for k in toes))
    return np.array(low), feet
def pace(feet):
    """How fast an in-place walk covers ground and which way: a foot, while it is down, is carried back under the hips."""
    vs = []
    for k, ps in feet.items():
        p = np.array([q[:] for q in ps]); down = p[:, 2] < p[:, 2].min() + 0.03
        v = np.diff(p[:, :2], axis=0) * fps
        vs.append(v[down[1:] & down[:-1]])
    v = np.concatenate(vs)
    way = -np.median(v, axis=0); way = way / (np.linalg.norm(way) + 1e-9)        # (the ground goes back: the figure goes the other way)
    speed = float(np.mean([np.percentile(-(u @ way), 70) for u in vs if len(u)]))    # (as tools/rig_zombie.py measures it)
    pace.middle = float(np.mean([np.median(-(u @ way)) for u in vs if len(u)]))
    return speed, way

if front:
    frames, note = turn_into(CLIPS['idle'])
    use(write('idle', frames[:1])); scene.frame_set(0)
    cam = mate_look.studio(scene)
    mate_look.shoot(scene, cam, os.path.abspath(front), (0, -1, 0.03), (0, 0, tall * 0.5), tall)
    log('front of', character, 'tall', round(tall, 3), 'triangles', tris, 'wrote', front)
    sys.exit(0)

if downs:
    os.makedirs(downs, exist_ok=True)
    cam = mate_look.studio(scene, 800, 600)
    for rel in FALLS:
        frames, note = turn_into(rel)
        act = write(rel.split('/')[-1][:-4], frames); use(act)
        scene.frame_set(len(frames) - 1)
        co = mate_look.cloud(meshes)
        Q, at, W = frames[-1]
        chest = W[T['spine2']] @ R[T['spine2']].inverted() @ Vector((0, -1, 0))      # (which way its chest faces as it lies)
        travel = frames[-1][1] - frames[0][1]
        still = max(gap(frames[-1], frames[i])[0] for i in range(max(0, len(frames) - 16), len(frames)))
        tag = re.sub(r'[^a-z0-9]+', '-', rel[:-4].lower())
        log('fall', rel, '|', round((len(frames) - 1) / fps, 2), 's | hips travel over the floor', round(math.hypot(travel.x, travel.y), 2), 'm',
            r3(travel), '| at the end: highest point', round(float(co[:, 2].max()), 2), 'lowest', round(float(co[:, 2].min()), 3), 'hips at', round(at.z, 2),
            '| lies', 'face up' if chest.z > 0.5 else 'face down' if chest.z < -0.5 else 'on its side', round(chest.z, 2), '| still moving in its last half second by', round(still, 1), 'deg')
        mate_look.shoot_around(scene, cam, os.path.join(os.path.abspath(downs), tag + '.png'), (0.8, -1, 0.75), meshes)
    sys.exit(0)

info = {'tall': round(tall, 3), 'clips': {}, 'hand': T['righthand'], 'character': os.path.basename(character)[:-4]}
made = {}
for key, rel in CLIPS.items():
    frames, note = turn_into(rel)
    apart = np.array(note['apart'])
    if key in ('kneelIdle', 'stand'):
        # The recordings of kneeling were each set over the origin, but getting down there moves the hips some
        # centimetres: kneeling and getting up again are moved to where getting down ends, so that the three follow
        # one another without a jump (and getting up ends where idle stands).
        shift = made['kneel'][0][-1][1] - frames[0][1]         # (both begin on the pose that getting down ends on)
        shift.z = 0
        frames = [(Q, at + shift, W) for Q, at, W in frames]
        log(key, 'moved over the floor by', r3(shift))
    if key in LOOPS:
        # (a loop ends on the pose it began with: what is left of a difference is eased out over its last frames)
        turned, moved = gap(frames[0], frames[-1])
        if turned > 0.05 or moved > 0.0005:
            EASE = min(8, len(frames) // 3)
            Q0, at0, _ = frames[0]; Q1, at1, _ = frames[-1]
            off = {n: Q1[n].inverted() @ Q0[n] for n in Q0}      # (what turns the last frame into the first)
            for j in range(EASE):                   # (all of it on the last frame, less and less on the ones before)
                g = len(frames) - 1 - j; w = 1.0 - j / EASE
                Q, at, W = frames[g]
                frames[g] = ({n: Q[n] @ Quaternion().slerp(off[n] if off[n].w >= 0 else -off[n], w) for n in Q}, at + (at0 - at1) * w, W)
        log('loop', key, 'its end was off its beginning by', round(turned, 2), 'deg and', round(moved * 1000, 1), 'mm')
    act = write(key, frames)
    if key == 'down':
        # Lying down, a man in a vest is thicker than the recording's bare figure and his back would be in the floor:
        # he is lifted, frame by frame, by as much as his lowest point is under it (smoothed, so that he does not shake).
        # (his feet stay at the height the recording has them: only the body comes up)
        lift = np.zeros(len(frames))
        for again in range(3):
            low, _ = play(act)
            more = np.maximum(0.0, -low)
            more = np.array([more[max(0, i - 3):i + 4].max() for i in range(len(more))])
            more = np.array([more[max(0, i - 3):i + 4].mean() for i in range(len(more))])
            if more.max() < 0.004: break
            lift += more
            frames, note = turn_into(rel, lift)
            rig.animation_data.action = None; bpy.data.actions.remove(act)
            act = write(key, frames)
        travel = frames[-1][1] - frames[0][1]
        turned, _ = gap(frames[-1], frames[-2])
        log('down: lifted by up to', round(float(lift.max()) * 100, 1), 'cm (', round(float(lift[-1]) * 100, 1), 'at the end); hips travel over the floor', r3(travel),
            '; between its last two frames the most a bone turns is', round(turned, 2), 'deg')
    made[key] = (frames, act)
    log('clip', key, '<-', rel, '|', len(frames), 'frames | hips scaled by', round(note['ratio'], 3), '| feet moved by up to', round(note['feet'] * 100, 1), 'cm | wrists apart in the recording', round(float(np.median(apart[:, 0])), 3),
        'm, here before', round(float(np.median(apart[:, 1])), 3), 'after', round(float(np.median(apart[:, 2])), 3))

# what was made, measured on the figure: its feet on the floor, how fast each walk goes and which way
for key, (frames, act) in made.items():
    low, feet = play(act)
    entry = {'seconds': round((len(frames) - 1) / fps, 3)}
    drift = frames[-1][1] - frames[0][1]
    line = f'lowest point of the skin between {low.min():+.3f} and {low.max():+.3f} m ({play.worst[1]}); hips end {math.hypot(drift.x, drift.y):.3f} m from where they began'
    if key in PACED:
        speed, way = pace(feet)
        entry['speed'] = round(speed, 3)
        # (the figure faces -y and its left hand is at +x)
        heading = 'forward' if way[1] < -0.8 else 'backward' if way[1] > 0.8 else 'to its left' if way[0] > 0.8 else 'to its right' if way[0] < -0.8 else f'aslant {r3(way)}'
        line += f'; covers ground at {speed:.3f} m/s (the middle of its planted frames: {pace.middle:.3f}), going {heading}'
    info['clips'][key] = entry
    log(key, entry['seconds'], 's;', line)
# how the clips that follow one another meet
for a, b in (('kneel', 'kneelIdle'), ('kneelIdle', 'stand'), ('stand', 'idle'), ('idle', 'kneel'), ('idle', 'walk'), ('idle', 'down')):
    turned, moved = gap(made[a][0][-1], made[b][0][0])
    log('join', a, '->', b, ': the most a bone turns', round(turned, 1), 'deg; hips', round(moved * 100, 1), 'cm apart')
# the right hand as the figure stands in idle, for whoever puts a pistol in it: the hand bone's own axes, in the page's
# axes (x to the figure's left, y up, z the way it faces)
use(made['idle'][1]); scene.frame_set(0)
def page(v): return [round(v.x, 2), round(v.z, 2), round(-v.y, 2)]
for n in ('righthand', 'lefthand'):
    m = rig.pose.bones[T[n]].matrix
    log(T[n], 'in idle at', page(m.translation), '| its +x points', page(m.col[0].xyz), '+y', page(m.col[1].xyz), '+z', page(m.col[2].xyz))
m = rig.data.bones[T['righthand']].matrix_local
log(T['righthand'], 'standing arms out at', page(m.translation), '| its +x points', page(m.col[0].xyz), '+y', page(m.col[1].xyz), '+z', page(m.col[2].xyz))
for n in ('head', 'spine2', 'rightforearm'):
    log(' in idle', T[n], 'at', page(rig.pose.bones[T[n]].matrix.translation))

# ---- its skin as one mesh, its surfaces: colour and relief only (what it gives back of the light is the page's affair) ----
for o in scene.objects: o.select_set(False)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
body = meshes[0]; body.name = name; body.data.name = name; meshes = [body]
keep = next((u for u in body.data.uv_layers if u.active_render), body.data.uv_layers[0]).name
for u in [u.name for u in body.data.uv_layers if u.name != keep]: body.data.uv_layers.remove(body.data.uv_layers[u])
def picture(mat):
    b = mat.node_tree.nodes.get('Principled BSDF')
    return b.inputs['Base Color'].links[0].from_node.image.name if b and b.inputs['Base Color'].links else None
seen = {}; first = {}
for i, slot in enumerate(body.material_slots):          # (the file has the body's surface twice: once is enough)
    k = picture(slot.material)
    if k in seen: first[i] = seen[k]
    else: seen[k] = i; first[i] = i
for poly in body.data.polygons: poly.material_index = first[poly.material_index]
for o in scene.objects: o.select_set(False)
body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.material_slot_remove_unused()
for slot in body.material_slots:
    m = slot.material; b = m.node_tree.nodes.get('Principled BSDF')
    for inp in b.inputs:
        if inp.name in ('Base Color', 'Normal'): continue
        for l in list(inp.links): m.node_tree.links.remove(l)
    b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.85; b.inputs['Alpha'].default_value = 1.0
    b.inputs['Specular IOR Level'].default_value = 0.5        # (as it comes: anything else is written as an extension the page has no use for)
    if hasattr(m, 'blend_method'): m.blend_method = 'OPAQUE'
    if hasattr(m, 'surface_render_method'): m.surface_render_method = 'DITHERED'
used = {n.image for slot in body.material_slots for n in slot.material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.outputs[0].links}
for img in used:
    if max(img.size) > 1024:
        s = 1024 / max(img.size); img.scale(int(img.size[0] * s), int(img.size[1] * s))
log('surfaces', [(s.material.name, picture(s.material)) for s in body.material_slots], 'pictures kept', sorted((i.name, list(i.size)) for i in used), 'uv', keep)

# ---- written out ----
rig.name = name + '-rig'
rig.animation_data.action = None
for b in rig.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
for key, (frames, act) in made.items():
    t = rig.animation_data.nla_tracks.new(); t.name = key
    st = t.strips.new(key, 0, act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]
    t.mute = True
scene.frame_set(0)
os.makedirs(OUT, exist_ok=True)
for o in scene.objects: o.select_set(o is rig or o is body)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{name}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
                          export_skins=True, export_all_influences=False, export_image_format='JPEG', export_image_quality=88,
                          export_draco_mesh_compression_enable=False, export_cameras=False, export_lights=False)
with io.open(os.path.join(OUT, f'{name}.json'), 'w', encoding='utf-8', newline='') as f: f.write(json.dumps(info, indent=1) + '\n')
log('wrote', f'{name}.glb', round(os.path.getsize(os.path.join(OUT, f'{name}.glb')) / 1048576, 2), 'MB, and', f'{name}.json')
