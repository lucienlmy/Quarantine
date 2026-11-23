# Builds the place, bakes its light with Cycles and writes what the page loads. The place: the corridor with its two
# side rooms and the stair hall (the first of it), and behind the rooms a back wing (2026-11-21): a second corridor the
# length of the building, joined to the first at one end by a passage round the west end and at the other by a short
# link out of the stair hall, with a ward and a chamber off it. The two side rooms are joined by a hole broken through
# the wall between them, and each has a door at its back onto the back corridor. So there are ways round: see
# concepts/map/plan-2.png.
#   build/scene.glb        the shell (two UV sets: tiling, lightmap) and the dressing (lit per vertex)
#   build/sun.png          where direct sun falls on the shell (8 bit, sharp)
#   build/bounce.hdr       everything else that lights the shell: sky through the openings and all bounced light
#   build/meta.json        scales and the sun's direction
#
#   blender -b --factory-startup -P tools/build_scene.py -- [--quick]
#
# Blender's axes here: x along the corridor, y across it (the sun side is +y), z up. Metres.
import bpy, bmesh, json, math, os, random, sys, time
import numpy as np
from mathutils import Vector, Matrix, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# --night: the same place by moonlight (written to build/night): the moon through the windows where the sun was, a
# dark sky, and everything about a three-hundredth as bright. The page adds the torch.
NIGHT = '--night' in sys.argv
OUT = os.path.join(ROOT, 'build', 'night') if NIGHT else os.path.join(ROOT, 'build')
DIM = 0.0032 if NIGHT else 1.0          # how bright the night's light is beside the day's: thresholds below go by it
ASSETS = os.path.join(ROOT, 'assets')
os.makedirs(OUT, exist_ok=True)
QUICK = '--quick' in sys.argv
random.seed(7)
T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------------------------------------------------------
# geometry helpers
def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob

def add_box(bm, lo, hi):
    lo, hi = Vector(lo), Vector(hi)
    r = bmesh.ops.create_cube(bm, size=1.0)
    c = (lo + hi) / 2; s = hi - lo
    for v in r['verts']:
        v.co = Vector((v.co.x * s.x + c.x, v.co.y * s.y + c.y, v.co.z * s.z + c.z))
    return r['verts']

def box_obj(name, lo, hi):
    bm = bmesh.new(); add_box(bm, lo, hi)
    return mesh_obj(name, bm)

def add_bar(bm, p0, p1, w, h=None):
    """A box of section w x h running from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1); h = h or w
    d = p1 - p0; L = d.length
    verts = add_box(bm, (-w / 2, -h / 2, 0), (w / 2, h / 2, L))
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    m = Matrix.Translation(p0) @ rot
    for v in verts: v.co = m @ v.co

def boolean(target, cutter, op):
    mod = target.modifiers.new('b', 'BOOLEAN')
    mod.operation = op; mod.object = cutter; mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)

# ---------------------------------------------------------------------------------------------------------------
# the building: one solid block with the air cut out of it
X0, X1, Y0, Y1, Z0, Z1 = -2.95, 19.65, -11.65, 9.5, -0.3, 6.75
shell = box_obj('shell', (X0, Y0, Z0), (X1, Y1, Z1))
H = 1.6 / 9          # one riser
AIR = [
    ((0, -1.2, 0), (14.0, 1.2, 3.0)),                 # the corridor
    # ---- the yard: open to the sky, the building on two sides of it, a boundary wall on the other two ----
    ((-0.6, 1.55, 0), (13.95, 8.5, 12)),              # the yard outside the corridor's windows
    ((13.9, 3.4, 0), (19.3, 8.5, 12)),                # ... and round the corner, north of the stair hall
    ((-3.2, 8.45, 2.3), (20, 10, 12)),                # nothing above its north boundary wall (a fence stands before it)
    ((19.25, 3.35, 2.3), (20, 10, 12)),               # ... nor its east one
    # (every doorway is 1.2 m wide: at a metre, with its frame in it, the heavy one's body was wider than the way through)
    ((0.35, 1.1, 0), (1.55, 1.7, 2.1)),               # the door from the corridor into the yard
    ((14.3, 2.9, 0), (15.5, 3.5, 2.1)),               # the door from the yard into the stair hall, under the landing
    ((1.5, -5.0, 0), (6.0, -1.5, 3.0)),               # room A
    ((7.0, -4.5, 0), (11.5, -1.5, 3.0)),              # room B
    ((14.3, -3.0, 0), (19.3, 3.0, 6.4)),              # the stairwell, two storeys
    ((3.1, -1.6, 0), (4.3, -1.1, 2.1)),               # door to room A
    ((8.5, -1.6, 0), (9.7, -1.1, 2.1)),               # door to room B
    ((13.9, -1.0, 0), (14.4, 1.0, 2.5)),              # corridor into the stairwell
    ((13.2, -0.55, 3.2), (14.4, 0.55, 5.3)),          # upstairs: a doorway that goes nowhere
    ((15.55, -3.7, 0), (19.05, -2.9, 2.98)),          # a recess in the hall's far wall: the scanned door wall stands in it
    ((2.0, 1.1, 0.95), (4.2, 1.7, 2.55)),             # corridor windows
    ((5.6, 1.1, 0.95), (7.8, 1.7, 2.55)),
    ((9.2, 1.1, 0.95), (11.4, 1.7, 2.55)),
    ((19.2, 0.6, 2.5), (20.5, 2.7, 5.3)),             # the tall stairwell window over the half landing
    ((15.2, 2.9, 4.0), (17.2, 4.5, 5.6)),             # an upper window on the sun side
    # ---- the back wing ----
    ((-2.6, -7.5, 0), (19.3, -5.3, 3.0)),             # the back corridor
    ((-2.6, -5.4, 0), (-0.4, 1.2, 3.0)),              # the west passage, from the corridor's blind end round to it
    ((14.3, -5.4, 0), (15.5, -3.3, 3.0)),             # the link out of the stair hall
    ((14.3, -3.4, 0), (15.5, -2.9, 2.1)),             # ... and its doorway in the hall's far wall, under the landing
    ((2.0, -11.3, 0), (9.5, -7.8, 3.0)),              # the ward
    ((9.8, -11.3, 0), (13.8, -7.8, 3.0)),             # the chamber
    ((2.85, -7.9, 0), (4.05, -7.4, 2.1)),               # the ward's two doorways
    ((7.45, -7.9, 0), (8.65, -7.4, 2.1)),
    ((9.4, -10.15, 0), (9.9, -8.95, 2.1)),              # ward to chamber
    ((10.6, -7.9, 0.9), (12.9, -7.4, 2.2)),           # the chamber's window onto the back corridor
    ((3.1, -5.4, 0), (4.3, -4.9, 2.1)),               # room A's back door (where its window was)
    ((9.4, -5.4, 0), (10.6, -4.4, 2.1)),              # room B's back door
    ((-0.6, -0.6, 0), (0.1, 0.6, 2.1)),               # corridor to the west passage
    ((14.15, -13, -2), (21, -7.85, 9)),               # outside, behind the back corridor's east end
    ((-4, -13, -2), (1.65, -7.85, 9)),                # ... and behind its west end
    ((15.0, -7.9, 0.95), (17.0, -7.4, 2.55)),         # the back corridor's two windows
    ((-1.9, -7.9, 0.95), (0.3, -7.4, 2.55)),
    ((3.6, -12.0, 1.0), (5.4, -11.2, 2.4)),           # the ward's
    ((6.6, -12.0, 1.0), (8.4, -11.2, 2.4)),
    ((-3.6, -3.2, 0.95), (-2.5, -1.4, 2.55)),         # the west passage's
]
# what is cut away outside the new windows: the walls that face into it are never seen (see `outer`)
OUTSIDE = [((14.15, -13, -2), (21, -7.85, 9)), ((-4, -13, -2), (1.65, -7.85, 9))]
WINDOWS = [  # (axis the wall runs along, fixed coordinate of the wall's middle, lo, hi along the wall, z lo, z hi)
    ('x', 1.375, 2.0, 4.2, 0.95, 2.55), ('x', 1.375, 5.6, 7.8, 0.95, 2.55), ('x', 1.375, 9.2, 11.4, 0.95, 2.55),
    ('y', 19.475, 0.6, 2.7, 2.5, 5.3), ('x', 3.175, 15.2, 17.2, 4.0, 5.6),
    ('x', -7.675, 15.0, 17.0, 0.95, 2.55), ('x', -7.675, -1.9, 0.3, 0.95, 2.55), ('x', -11.475, 3.6, 5.4, 1.0, 2.4), ('x', -11.475, 6.6, 8.4, 1.0, 2.4),
    ('y', -2.775, -3.2, -1.4, 0.95, 2.55)]
for i, (lo, hi) in enumerate(AIR):
    boolean(shell, box_obj(f'air{i}', lo, hi), 'DIFFERENCE')
# The wall between the two side rooms, broken through: a hole with a ragged edge, a metre of brickwork deep. Its outline
# (across the wall, and height) is carried through the wall from one room to the other.
BREACH = [(-3.74, 0), (-3.69, 0.34), (-3.57, 0.6), (-3.63, 0.93), (-3.5, 1.27), (-3.54, 1.6), (-3.39, 1.84), (-3.21, 2.01), (-3.02, 1.95), (-2.87, 2.04), (-2.71, 1.8),
          (-2.63, 1.46), (-2.5, 1.12), (-2.56, 0.71), (-2.44, 0.31), (-2.47, 0)]
BREACH = [(-3.09 + (y + 3.09) * 1.3, z * 1.06) for y, z in BREACH]      # (wider and a little higher: at shoulder height it was 0.7 m, and caught whoever went through)
bm = bmesh.new()
near = [bm.verts.new((5.9, y, z - (0.05 if z == 0 else 0))) for y, z in BREACH]
far = [bm.verts.new((7.1, y, z - (0.05 if z == 0 else 0))) for y, z in BREACH]
bm.faces.new(near); bm.faces.new(list(reversed(far)))
for i in range(len(BREACH)):
    j = (i + 1) % len(BREACH)
    bm.faces.new((near[j], near[i], far[i], far[j]))
bmesh.ops.triangulate(bm, faces=bm.faces[:])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
boolean(shell, mesh_obj('breach', bm), 'DIFFERENCE')
SHED = ((4.2, 3.9, 0), (7.4, 6.5, 2.45))            # a brick shed standing in the yard: nothing of it is hollow
SOLID = [
    SHED,
    ((14.3, -3.0, 3.0), (15.6, 3.0, 3.2)),            # the upper landing
    ((15.6, -3.0, 3.0), (19.3, -1.7, 3.2)),           # the gallery along the far wall
    ((18.0, 0.3, 1.4), (19.3, 3.0, 1.6)),             # the half landing
]
for i in range(8):                                    # first flight, up along the sun-side wall
    top = (i + 1) * H
    SOLID.append(((15.6 + 0.3 * i, 1.7, max(0, top - 0.36)), (15.6 + 0.3 * (i + 1), 3.0, top)))
for j in range(8):                                    # second flight, back toward the corridor
    top = 1.6 + (j + 1) * H
    SOLID.append(((18.0 - 0.3 * (j + 1), 0.3, top - 0.36), (18.0 - 0.3 * j, 1.6, top)))
for i, (lo, hi) in enumerate(SOLID):
    boolean(shell, box_obj(f'solid{i}', lo, hi), 'UNION')
# under each flight, the slab that carries it: a smooth sloping soffit, where there were the undersides of the steps
for k, (y0, y1, low) in enumerate(((1.7, 3.0, lambda x: (x - 15.6) / 0.3 * H - 0.36), (0.3, 1.6, lambda x: 1.6 + (18.0 - x) / 0.3 * H - 0.36))):
    bm = bmesh.new()
    for v in add_box(bm, (15.8 if k == 0 else 15.6, y0, 0), (18.0, y1, 0.179)): v.co.z += low(v.co.x)      # (the line under the far edge of every step)
    boolean(shell, mesh_obj(f'soffit{k}', bm), 'UNION')
log('shell cut:', len(shell.data.polygons), 'faces')

# faces on the outside of the block are never seen
bm = bmesh.new(); bm.from_mesh(shell.data)
def outer(f):
    c = f.calc_center_median(); n = f.normal
    q = c + n * 0.06
    if any(lo[0] < q.x < hi[0] and lo[1] < q.y < hi[1] and lo[2] < q.z < hi[2] for lo, hi in OUTSIDE): return True
    return ((abs(c.x - X0) < 1e-4 and n.x < -0.9) or (abs(c.x - X1) < 1e-4 and n.x > 0.9) or (abs(c.y - Y0) < 1e-4 and n.y < -0.9)
            or (abs(c.y - Y1) < 1e-4 and n.y > 0.9) or (abs(c.z - Z0) < 1e-4) or (abs(c.z - Z1) < 1e-4))
# ... but they are kept, apart, for the bake: without them whatever dips under a floor or stands above a ceiling is out in
# the open sky as far as the light is concerned (a pebble half sunk in a dark room's floor came out sunlit)
outer_faces = [f for f in bm.faces if outer(f)]
skin = bmesh.new(); seen = {}
for f in outer_faces:
    vs = []
    for v in f.verts:
        if v not in seen: seen[v] = skin.verts.new(v.co)
        vs.append(seen[v])
    try: skin.faces.new(vs)
    except ValueError: pass
outer_ob = mesh_obj('outer', skin)
bmesh.ops.delete(bm, geom=outer_faces, context='FACES')
bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)
bm.faces.ensure_lookup_table()

# ---------------------------------------------------------------------------------------------------------------
# materials: which face is what
MATS = {  # name: (texture folder, file stem, metres a tile, tint)
    # (megascans/...: scans from Quixel Megascans at their true size; see assets/megascans/README.md)
    'wall': ('megascans/plaster', 'plaster', 2.0, (1.1, 1.09, 1.06)),
    'room': ('megascans/brickPlaster', 'brickPlaster', 1.0, (0.95, 0.93, 0.9)),
    # (the scanned flaked-paint ceiling is not used: flat patches of two greys, it read as camouflage)
    'ceiling': ('wornPlasterWall', 'worn_plaster_wall', 3.0, (1.0, 1.0, 0.98)),
    'soffit': ('megascans/plaster', 'plaster', 2.0, (1.0, 0.99, 0.97)),
    'tiles': ('megascans/tilesTrampled', 'tilesTrampled', 2.0, (0.9, 0.9, 0.9)),
    'slab': ('megascans/concrete', 'concrete', 1.0, (1.0, 1.0, 1.0)),
    'stair': ('megascans/concrete', 'concrete', 1.0, (1.3, 1.29, 1.26)),
    'debris': ('concreteDebris', 'concrete_debris', 1.4, (1.0, 1.0, 1.0)),
    'lampout': ('rustyPaintedMetal', 'rusty_painted_metal', 0.6, (0.42, 0.5, 0.46)),
    'lampin': ('whitePlasterRough01', 'white_plaster_rough_01', 0.5, (0.82, 0.8, 0.72)),
    'brickbits': ('concreteDebris', 'concrete_debris', 1.4, (0.78, 0.5, 0.42)),
    'metal': ('rustyPaintedMetal', 'rusty_painted_metal', 1.0, (0.46, 0.56, 0.55)),
    'timber': ('weatheredPeelingTimber', 'weathered_peeling_timber', 0.7, (0.6, 0.58, 0.55)),
    'radiator': ('whitePlasterRough01', 'white_plaster_rough_01', 0.8, (0.85, 0.83, 0.76)),
    'planks': ('wornPlanks', 'worn_planks', 1.2, (1.0, 1.0, 1.0)),
    'facade': ('damagedPlaster', 'damaged_plaster', 3.5, (1.0, 0.98, 0.95)),
    'chamberwall': ('megascans/flaked', 'flaked', 2.0, (1.0, 1.0, 0.98)),     # the chamber: painted walls, flaking
    'labtile': ('megascans/tiles', 'tiles', 2.0, (0.9, 0.9, 0.9)),            # ... and a tiled floor
    'paper': ('wornPlasterWall', 'worn_plaster_wall', 2.4, (1.5, 1.45, 1.3)),
    'cable': ('rustyPaintedMetal', 'rusty_painted_metal', 1.0, (0.1, 0.1, 0.1)),              # black rubber
    # doors (Poly Haven, CC0: the shutter and the steel door's paint)
    'doorwood': ('weatheredPeelingTimber', 'weathered_peeling_timber', 1.0, (0.86, 0.84, 0.8)),
    'shutter': ('rustedShutter', 'rusted_shutter', 1.8, (0.9, 0.9, 0.9)),
    'steeldoor': ('greenMetalRust', 'green_metal_rust', 1.0, (0.62, 0.62, 0.6)),
    'iron': ('rustyPaintedMetal', 'rusty_painted_metal', 0.6, (0.17, 0.16, 0.15)),
    # the yard (Poly Haven, CC0)
    'yard': ('concreteFloorDamaged01', 'concrete_floor_damaged_01', 2.5, (0.62, 0.61, 0.58)),
    'brick': ('factoryBrick', 'factory_brick', 1.0, (0.7, 0.67, 0.64)),
    'outwall': ('megascans/brickPlaster', 'brickPlaster', 1.0, (0.74, 0.72, 0.68)),
    'roofiron': ('rustyCorrugatedIron', 'rusty_corrugated_iron', 2.0, (0.8, 0.8, 0.8)),
    'pvc': ('whitePlasterRough01', 'white_plaster_rough_01', 0.6, (0.4, 0.39, 0.35)),       # old grey-white cable
    'flex': ('rustyPaintedMetal', 'rusty_painted_metal', 0.5, (0.2, 0.16, 0.12)),            # a lamp's braided flex
    'bakelite': ('rustyPaintedMetal', 'rusty_painted_metal', 0.4, (0.15, 0.11, 0.08)),       # junction boxes
}
MATS.update({
    'leverred': ('whitePlasterRough01', 'white_plaster_rough_01', 0.5, (0.6, 0.065, 0.05)),   # the power switch's handle: red paint
    'carton': ('whitePlasterRough01', 'white_plaster_rough_01', 0.5, (0.5, 0.39, 0.26)),      # what the crates hold: card,
    'brass': ('whitePlasterRough01', 'white_plaster_rough_01', 0.3, (0.78, 0.56, 0.2)),       # ... cartridge brass,
    'canvas': ('whitePlasterRough01', 'white_plaster_rough_01', 0.3, (0.3, 0.33, 0.2)),       # ... and webbing
})
ORDER = list(MATS)
def make_material(name):
    folder, stem, tile, tint = MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(os.path.join(ASSETS, folder, f'{stem}_baseColor.jpg'))
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'uv'
    nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mix.inputs[6]); mix.inputs[7].default_value = (*tint, 1)
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.92
    bake = nt.nodes.new('ShaderNodeTexImage'); bake.name = 'BAKE'
    return m
MAT = {n: make_material(n) for n in ORDER}
shell.data.materials.clear()
for n in ORDER: shell.data.materials.append(MAT[n])

def shell_material(f):
    c = f.calc_center_median(); n = f.normal
    in_room = -5.15 < c.y < -1.45 and 1.4 < c.x < 11.6                  # the two side rooms, and the hole between them
    in_well = c.x > 14.25 and c.y > -3.05
    in_chamber = c.y < -7.65 and c.x > 9.65 and c.x < 13.95
    if (c.y > 1.52 and c.x < 13.97) or c.y > 3.38:                      # the yard
        if n.z > 0.7: return 'yard' if c.z < 0.05 else 'slab'
        in_shed = SHED[0][0] - 0.05 < c.x < SHED[1][0] + 0.05 and SHED[0][1] - 0.05 < c.y < SHED[1][1] + 0.05 and c.z < SHED[1][2] + 0.05
        if in_shed or c.y > 8.4 or c.x > 19.2: return 'brick'            # the shed, and the boundary walls
        return 'outwall'                                                 # the building's own walls, from outside
    if n.z > 0.7:
        if in_well: return 'slab' if c.z < 0.05 else 'stair'
        return 'labtile' if in_chamber else 'tiles'
    if n.z < -0.7:
        return 'soffit' if (in_well and c.z < 6.0) else 'ceiling'       # (under the stairs and landings: rough grey plaster)
    if in_chamber: return 'chamberwall'
    if in_well and c.z < 3.25 and (15.55 < c.x < 19.35) and (0.25 < c.y < 3.05) and f.calc_area() < 0.6: return 'stair'   # risers and stair sides
    if in_room: return 'room'
    return 'wall'
for f in bm.faces: f.material_index = ORDER.index(shell_material(f))

def box_uv(bm, tile_of):
    uvl = bm.loops.layers.uv.get('uv') or bm.loops.layers.uv.new('uv')
    for f in bm.faces:
        n = f.normal; t = tile_of(f)
        for l in f.loops:
            p = l.vert.co
            if abs(n.z) >= abs(n.x) and abs(n.z) >= abs(n.y): u, v = p.x, p.y
            elif abs(n.x) >= abs(n.y): u, v = p.y, p.z
            else: u, v = p.x, p.z
            l[uvl].uv = (u / t, v / t)
box_uv(bm, lambda f: MATS[ORDER[f.material_index]][2])
bm.loops.layers.uv.new('lm')
bm.to_mesh(shell.data); bm.free()
area = sum(p.area for p in shell.data.polygons)
log('shell:', len(shell.data.polygons), 'faces,', round(area), 'm2')

# the lightmap's own UVs
bpy.context.view_layer.objects.active = shell; shell.select_set(True)
shell.data.uv_layers.active = shell.data.uv_layers['lm']
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.013, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
shell.select_set(False)

# ---------------------------------------------------------------------------------------------------------------
# dressing: lit per vertex, so it carries a colour attribute and no lightmap
def finish_props(name, bm, tile=1.0, subdivide=0.0, split=False):
    if subdivide:
        long_edges = [e for e in bm.edges if e.calc_length() > subdivide]
        while long_edges:
            bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1)
            long_edges = [e for e in bm.edges if e.calc_length() > subdivide]
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    box_uv(bm, lambda f: tile)
    # (split: every face keeps its own corners, so a bar lit on one side is not lit on the other; the light is stored per corner)
    if split: bmesh.ops.split_edges(bm, edges=bm.edges[:])
    ob = mesh_obj(name, bm)
    ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    return ob

props = []
# window frames with their bars: the shadows of these are half the picture
bm = bmesh.new()
for axis, fixed, lo, hi, z0, z1 in WINDOWS:
    def P(a, z): return (a, fixed, z) if axis == 'x' else (fixed, a, z)
    # (g: no bar quite touches the wall or another bar, and none runs through another. A corner that lies on another
    # surface is lit as if it were buried, and comes out black: along a sill that was a row of black teeth)
    t = 0.07; g = 0.004
    for a in (lo + g + t / 2, hi - g - t / 2): add_bar(bm, P(a, z0 + g), P(a, z1 - g), t, 0.09)
    for z in (z0 + g + t / 2, z1 - g - t / 2): add_bar(bm, P(lo + t + 2 * g, z), P(hi - t - 2 * g, z), 0.09, t)
    n_mull = 2 if hi - lo > 1.8 else 1
    ups = []
    for k in range(n_mull):
        a = lo + (hi - lo) * (k + 1) / (n_mull + 1)
        if random.random() < 0.85:
            add_bar(bm, P(a, z0 + t + 2 * g), P(a, z1 - t - 2 * g), 0.05, 0.06); ups.append(a)
    n_tr = 3 if z1 - z0 > 2.2 else 1
    for k in range(n_tr):
        z = z0 + (z1 - z0) * (k + 1) / (n_tr + 1) + (0.12 if n_tr == 1 else 0)
        if random.random() < 0.9:
            stops = [lo + t + 2 * g] + [e for a in ups for e in (a - 0.025 - g, a + 0.025 + g)] + [hi - t - 2 * g]
            for a0, a1 in zip(stops[::2], stops[1::2]): add_bar(bm, P(a0, z), P(a1, z), 0.05, 0.05)
# (cut fine: where one bar meets another the dark of the joint stays at the joint)
props.append(('timber', finish_props('frames', bm, 0.55, 0.15, split=True)))
# door frames, and one leaf left ajar (their faces share their corners: lit apart, a frame set into a wall comes out in black teeth)
bm = bmesh.new()
for x0, x1 in ((3.1, 4.3), (8.5, 9.7)):
    for x in (x0 + 0.03, x1 - 0.03): add_bar(bm, (x, -1.35, 0), (x, -1.35, 2.1), 0.06, 0.32)
    add_bar(bm, (x0, -1.35, 2.07), (x1, -1.35, 2.07), 0.32, 0.06)
leaf = add_box(bm, (0, -0.02, 0.02), (1.1, 0.02, 2.04))
m = Matrix.Translation((3.1, -1.55, 0)) @ Matrix.Rotation(math.radians(-177), 4, 'Z')      # (right back against the wall: ajar, it stood across the way in)
for v in leaf: v.co = m @ v.co
# the back wing's doorways: in walls that run along x (the middle of the wall, and how thick), and along y
for x0, x1, y, deep in ((3.1, 4.3, -5.15, 0.32), (9.4, 10.6, -4.9, 0.82), (2.85, 4.05, -7.65, 0.32), (7.45, 8.65, -7.65, 0.32), (14.3, 15.5, -3.15, 0.32)):
    for x in (x0 + 0.03, x1 - 0.03): add_bar(bm, (x, y, 0), (x, y, 2.1), 0.06, deep)
    add_bar(bm, (x0, y, 2.07), (x1, y, 2.07), deep, 0.06)
for y0, y1, x, deep in ((-10.15, -8.95, 9.65, 0.32), (-0.6, 0.6, -0.2, 0.42)):
    for y in (y0 + 0.03, y1 - 0.03): add_bar(bm, (x, y, 0), (x, y, 2.1), deep, 0.06)
    add_bar(bm, (x, y0, 2.07), (x, y1, 2.07), 0.06, deep)
# (a ward door left standing open against the wall inside)
leaf = add_box(bm, (0, -0.02, 0.02), (1.04, 0.02, 2.04))
m = Matrix.Translation((7.43, -7.86, 0)) @ Matrix.Rotation(math.radians(-177), 4, 'Z')
for v in leaf: v.co = m @ v.co
props.append(('timber', finish_props('doors', bm, 0.55, 0.5)))
# the chamber's window onto the back corridor: a steel frame in three lights, its glass long gone
bm = bmesh.new()
g = 0.004
for x in (10.6 + g + 0.03, 12.9 - g - 0.03): add_bar(bm, (x, -7.65, 0.9 + g), (x, -7.65, 2.2 - g), 0.06, 0.08)
for z in (0.9 + g + 0.03, 2.2 - g - 0.03): add_bar(bm, (10.6 + 0.06 + 2 * g, -7.65, z), (12.9 - 0.06 - 2 * g, -7.65, z), 0.08, 0.06)
for x in (11.365, 12.135): add_bar(bm, (x, -7.65, 0.9 + 0.06 + 2 * g), (x, -7.65, 2.2 - 0.06 - 2 * g), 0.04, 0.05)
props.append(('metal', finish_props('chamber_frame', bm, 0.8, 0.15, split=True)))

# Doors that are shut until they are opened (the game opens them: src/doors.js). Each leaf, each shutter and each set of
# boards nailed across a door is a thing of its own, so the page can swing it, raise it or let it fall; a leaf's
# ironwork is another (it is of another stuff) that goes with it. They are lit shut, where they stand.
#   leaf     a boarded door (tongued boards, their paint coming off, three ledges across the back, strap hinges and a
#            handle), or a steel one (green paint gone to rust): hung at `hinge`, lying along `turn` degrees when shut.
#            `back`: which face the ledges are on (+1 or -1 along the leaf's own across)
#   shutter  a steel roller shutter down in its guides, its box above the opening on the wall's face
#   boards   planks nailed across a doorway, on one face of its wall
DOORS = []        # what the page is told of each: see meta.json
def finish_turned(name, bm, tile=1.0, subdivide=0.0):
    """As finish_props; but on faces marked (material_index 1) the picture is turned a quarter, its grain along them."""
    if subdivide:
        long_edges = [e for e in bm.edges if e.calc_length() > subdivide]
        while long_edges:
            bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1)
            long_edges = [e for e in bm.edges if e.calc_length() > subdivide]
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    box_uv(bm, lambda f: tile)
    uvl = bm.loops.layers.uv['uv']
    for f in bm.faces:
        if f.material_index == 1:
            for l in f.loops: l[uvl].uv = (l[uvl].uv[1], l[uvl].uv[0])
        f.material_index = 0
    ob = mesh_obj(name, bm)
    ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    return ob
def placed_box(bm, m, lo, hi, turned=False):
    """A box told in a thing's own axes (either corner first), put where the thing stands."""
    vs = add_box(bm, tuple(min(u, w) for u, w in zip(lo, hi)), tuple(max(u, w) for u, w in zip(lo, hi)))
    for v in vs: v.co = m @ v.co
    if turned:
        for v in vs:
            for f in v.link_faces: f.material_index = 1
def door_leaf(name, hinge, turn, wide, tall=2.03, steel=False, back=1):
    m = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    bm = bmesh.new(); iron = bmesh.new()
    if steel:
        t = 0.02
        placed_box(bm, m, (0, -t, 0.02), (wide, t, tall))                                              # the plate
        for sd in (1, -1):                                                                             # a frame of angle welded round each face
            for z0, z1 in ((0.02, 0.085), (tall - 0.065, tall)): placed_box(bm, m, (0, sd * t, z0), (wide, sd * (t + 0.014), z1))
            for x0, x1 in ((0, 0.065), (wide - 0.065, wide)): placed_box(bm, m, (x0, sd * t, 0.085), (x1, sd * (t + 0.014), tall - 0.065))
            placed_box(bm, m, (wide * 0.5 - 0.15, sd * t, 1.44), (wide * 0.5 + 0.15, sd * (t + 0.01), 1.66))   # a hatch, welded shut
            placed_box(iron, m, (wide - 0.15, sd * (t + 0.014), 0.9), (wide - 0.12, sd * (t + 0.07), 0.93))    # a pull: two stems and a bar
            placed_box(iron, m, (wide - 0.15, sd * (t + 0.014), 1.17), (wide - 0.12, sd * (t + 0.07), 1.2))
            placed_box(iron, m, (wide - 0.15, sd * (t + 0.05), 0.9), (wide - 0.12, sd * (t + 0.07), 1.2))
        placed_box(iron, m, (wide - 0.3, back * (t + 0.014), 1.3), (wide - 0.02, back * (t + 0.04), 1.335))      # a bolt, and what it runs in
        for x in (wide - 0.27, wide - 0.13): placed_box(iron, m, (x, back * (t + 0.014), 1.285), (x + 0.03, back * (t + 0.05), 1.35))
        for z in (0.3, tall - 0.32): placed_box(iron, m, (-0.012, -0.03, z), (0.03, 0.03, z + 0.14))             # hinges
        props.append(('steeldoor', finish_turned(name, bm, 1.0, 0.4)))
    else:
        t = 0.016
        placed_box(bm, m, (0, -t, 0.015), (wide, t, tall))                                             # the boards
        zs = (0.2, tall * 0.5, tall - 0.2)
        for z in zs: placed_box(bm, m, (0.035, back * t, z - 0.062), (wide - 0.035, back * (t + 0.024), z + 0.062), True)   # ledges
        for z in (zs[0], zs[2]):                                                                       # strap hinges, on the ledges
            placed_box(iron, m, (-0.004, back * (t + 0.024), z - 0.02), (0.36, back * (t + 0.03), z + 0.02))
            placed_box(iron, m, (-0.014, back * (t + 0.01), z - 0.045), (0.012, back * (t + 0.036), z + 0.045))
        for sd in (1, -1):                                                                             # a plate and a lever, each side
            placed_box(iron, m, (wide - 0.092, sd * t, 0.96), (wide - 0.04, sd * (t + 0.005), 1.15))
            placed_box(iron, m, (wide - 0.075, sd * (t + 0.005), 1.062), (wide - 0.057, sd * (t + 0.05), 1.08))
            placed_box(iron, m, (wide - 0.18, sd * (t + 0.036), 1.062), (wide - 0.057, sd * (t + 0.05), 1.08))
        props.append(('doorwood', finish_turned(name, bm, 1.0, 0.4)))
    props.append(('iron', finish_props(name + '_iron', iron, 0.6, 0.4)))
def door_shutter(name, a0, a1, fixed, axis, out, tall=2.1):
    """A curtain of slats from the floor to the head of the opening, between a0 and a1 along `axis`, at `fixed` across
    it; its guides and its box are on the wall's face, which is 0.06 m `out` (+1 or -1) from the curtain."""
    def P(a, d, z): return (a, fixed + d, z) if axis == 'x' else (fixed + d, a, z)
    I = Matrix.Identity(4)
    bm = bmesh.new()
    placed_box(bm, I, P(a0 + 0.025, -0.011, 0.07), P(a1 - 0.025, 0.011, tall))
    props.append(('shutter', finish_props(name, bm, 1.8, 0.4)))
    bar = bmesh.new()                                                               # the bottom bar, and its two handles
    placed_box(bar, I, P(a0 + 0.025, -0.024, 0.0), P(a1 - 0.025, 0.024, 0.07))
    for a in (a0 + 0.3, a1 - 0.3): placed_box(bar, I, P(a - 0.06, out * 0.024, 0.02), P(a + 0.06, out * 0.05, 0.045))
    props.append(('iron', finish_props(name + '_iron', bar, 0.6, 0.4)))
    # (what stays where it is: the guides, and the box the curtain rolls up into)
    g = bmesh.new()
    for a in (a0 + 0.02, a1 - 0.02): placed_box(g, I, P(a - 0.022, -0.035, 0), P(a + 0.022, 0.035, tall))
    placed_box(g, I, P(a0 - 0.1, out * 0.06, tall + 0.01), P(a1 + 0.1, out * 0.33, tall + 0.31))
    props.append(('steeldoor', finish_props(name.replace('door_', 'guides_'), g, 1.0, 0.4)))
def door_boards(name, a0, a1, face, axis, out, count=3, seed=1, within=None):
    """Planks nailed across a doorway from a0 to a1, on the wall's face at `face`, standing `out` (+1 or -1) from it.
    `within`: the stretch of that face they must keep to, where something stands at the end of it."""
    rng = random.Random(seed); bm = bmesh.new()
    for k in range(count):
        z = 0.55 + k * (1.25 / max(1, count - 1)) + rng.uniform(-0.08, 0.08); tilt = rng.uniform(-9, 9); L = (a1 - a0) + rng.uniform(0.34, 0.5)
        mid = (a0 + a1) / 2 + rng.uniform(-0.04, 0.04); off = out * (0.014 + 0.026 * (k % 2))
        if within:
            L = min(L, within[1] - within[0] - 0.02); mid = min(max(mid, within[0] + L / 2 + 0.01), within[1] - L / 2 - 0.01)
        m = (Matrix.Translation((mid, face + off, z)) if axis == 'x' else Matrix.Translation((face + off, mid, z)) @ Matrix.Rotation(math.radians(90), 4, 'Z')) @ Matrix.Rotation(math.radians(tilt), 4, 'Y')
        placed_box(bm, m, (-L / 2, -0.012, -0.07), (L / 2, 0.012, 0.07), True)
    props.append(('planks', finish_turned(name, bm, 1.5, 0.4)))
def window_boards(name, a0, a1, z0, z1, face, out, seed):
    """A window boarded right over from inside, along x, on the wall's face at y = `face` and standing `out` from it.
    Two layers: planks across with a finger's gap between them, and a plank over every gap, so that nothing shows
    through however they lean."""
    rng = random.Random(seed); bm = bmesh.new()
    pitch = 0.225; n = int(math.ceil((z1 - z0 + 0.2) / pitch)) + 1
    for k in range(n):
        for layer, half, lean in ((0, 0.095, 0.8), (1, 0.08, 1.3))[:(2 if k < n - 1 else 1)]:
            z = z0 - 0.06 + k * pitch + (pitch / 2 if layer else 0) + rng.uniform(-0.006, 0.006)
            L = (a1 - a0) + rng.uniform(0.36, 0.6); mid = (a0 + a1) / 2 + rng.uniform(-0.05, 0.05)
            m = Matrix.Translation((mid, face + out * (0.013 + 0.026 * layer), z)) @ Matrix.Rotation(math.radians(rng.uniform(-lean, lean)), 4, 'Y')
            placed_box(bm, m, (-L / 2, -0.012, -half), (L / 2, 0.012, half), True)
    props.append(('planks', finish_turned(name, bm, 1.5, 0.4)))
# The back corridor's two windows give onto ground that was never built: through them the ward and the chamber showed,
# their outer walls not being there. Both are boarded over (the designer, 2026-11-23: "we just nicely board up this window").
window_boards('boards_west', -1.9, 0.3, 0.95, 2.55, -7.5, 1, 31)
window_boards('boards_east', 15.0, 17.0, 0.95, 2.55, -7.5, 1, 32)
to3d = lambda x, y, z=0.0: [round(x, 3), round(z, 3), round(-y, 3)]
def swing(names, hinge, open_):
    return [{'name': n, 'hinge': to3d(*hinge), 'open': open_} for n in names]
# D1: corridor to the stair hall, a pair of doors. D3: the back of room B. D5: the hall to the link. D6: ward to chamber, in steel.
door_leaf('door_D1a', (14.45, -0.99, 0), 90, 0.98, 2.43, back=1); door_leaf('door_D1b', (14.45, 0.99, 0), -90, 0.98, 2.43, back=-1)
door_boards('bar_D1', -1.0, 1.0, 13.9, 'y', -1, 3, 11)
DOORS.append({'id': 'D1', 'cost': 750, 'kind': 'swing', 'parts': swing(('door_D1a', 'door_D1a_iron'), (14.45, -0.99), -176) + swing(('door_D1b', 'door_D1b_iron'), (14.45, 0.99), 176),
              'bars': ['bar_D1'], 'rect': [13.9, 14.4, -1.0, 1.0], 'at': [14.15, 0.0], 'tall': 2.5})
door_leaf('door_D3', (9.43, -5.35, 0), 0, 1.14, back=1)
door_boards('bar_D3', 9.4, 10.6, -4.5, 'x', 1, 3, 12); door_boards('bar_D3b', 9.4, 10.6, -5.38, 'x', -1, 2, 13)
DOORS.append({'id': 'D3', 'cost': 750, 'kind': 'swing', 'parts': swing(('door_D3', 'door_D3_iron'), (9.43, -5.35), -176), 'bars': ['bar_D3', 'bar_D3b'], 'rect': [9.4, 10.6, 4.6, 5.2], 'at': [10.0, 4.9], 'tall': 2.1})
door_leaf('door_D5', (14.33, -3.15, 0), 0, 1.14, back=-1)
door_boards('bar_D5', 14.3, 15.5, -2.9, 'x', 1, 3, 14, within=(14.0, 15.53)); door_boards('bar_D5b', 14.3, 15.5, -3.4, 'x', -1, 2, 15)
DOORS.append({'id': 'D5', 'cost': 1000, 'kind': 'swing', 'parts': swing(('door_D5', 'door_D5_iron'), (14.33, -3.15), -88), 'bars': ['bar_D5', 'bar_D5b'], 'rect': [14.3, 15.5, 2.95, 3.35], 'at': [14.9, 3.15], 'tall': 2.1})
door_leaf('door_D6', (9.45, -10.12, 0), 90, 1.14, steel=True, back=1)
DOORS.append({'id': 'D6', 'cost': 1250, 'kind': 'swing', 'steel': True, 'parts': swing(('door_D6', 'door_D6_iron'), (9.45, -10.12), 176), 'bars': [], 'rect': [9.45, 9.85, 8.95, 10.15], 'at': [9.65, 9.55], 'tall': 2.1})
# S1: the corridor's blind end, to the west passage. S2: the back of room A. Both wait for the power.
door_shutter('door_S1', -0.6, 0.6, -0.06, 'y', 1)
DOORS.append({'id': 'S1', 'cost': 0, 'kind': 'shutter', 'parts': [{'name': 'door_S1', 'rise': 2.02}, {'name': 'door_S1_iron', 'rise': 2.02}], 'bars': [], 'rect': [-0.4, 0.0, -0.6, 0.6], 'at': [-0.2, 0.0], 'tall': 2.1, 'power': True})
door_shutter('door_S2', 3.1, 4.3, -5.24, 'x', -1)
DOORS.append({'id': 'S2', 'cost': 0, 'kind': 'shutter', 'parts': [{'name': 'door_S2', 'rise': 2.02}, {'name': 'door_S2_iron', 'rise': 2.02}], 'bars': [], 'rect': [3.1, 4.3, 5.0, 5.3], 'at': [3.7, 5.15], 'tall': 2.1, 'power': True})
# D2: the corridor to the yard, by where you start. D4: the yard to the stair hall. Both open outward, into the yard.
door_leaf('door_D2', (0.38, 1.6, 0), 0, 1.14, back=-1)
door_boards('bar_D2', 0.35, 1.55, 1.2, 'x', -1, 3, 16, within=(0.0, 1.95)); door_boards('bar_D2b', 0.35, 1.55, 1.63, 'x', 1, 2, 17, within=(-0.6, 1.95))
DOORS.append({'id': 'D2', 'cost': 1000, 'kind': 'swing', 'parts': swing(('door_D2', 'door_D2_iron'), (0.38, 1.6), 147), 'bars': ['bar_D2', 'bar_D2b'], 'rect': [0.35, 1.55, -1.6, -1.15], 'at': [0.95, -1.375], 'tall': 2.1})
door_leaf('door_D4', (15.47, 3.45, 0), 180, 1.14, back=1)
door_boards('bar_D4', 14.3, 15.5, 3.0, 'x', -1, 3, 18, within=(14.0, 15.57)); door_boards('bar_D4b', 14.3, 15.5, 3.48, 'x', 1, 2, 19)
DOORS.append({'id': 'D4', 'cost': 1000, 'kind': 'swing', 'parts': swing(('door_D4', 'door_D4_iron'), (15.47, 3.45), -176), 'bars': ['bar_D4', 'bar_D4b'], 'rect': [14.3, 15.5, -3.45, -2.95], 'at': [14.9, -3.2], 'tall': 2.1})
# the shed: a sheet of iron for its roof, and a steel door that is not for opening
bm = bmesh.new()
add_box(bm, (SHED[0][0] - 0.18, SHED[0][1] - 0.18, SHED[1][2] + 0.005), (SHED[1][0] + 0.18, SHED[1][1] + 0.18, SHED[1][2] + 0.04))
props.append(('roofiron', finish_props('shedroof', bm, 2.0, 0.6)))
door_leaf('shed_door', (5.35, SHED[0][1] - 0.022, 0), 0, 0.9, steel=True, back=-1)

# railings on the stairs and the gallery
bm = bmesh.new()
def rail(points, height=1.0, posts=0.95):
    for a, b in zip(points, points[1:]):
        a, b = Vector(a), Vector(b); L = (b - a).length; n = max(1, round(L / posts))
        up = Vector((0, 0, 1))
        add_bar(bm, a + up * height, b + up * height, 0.045, 0.045)
        for k in (0.33, 0.66): add_bar(bm, a + up * height * k, b + up * height * k, 0.02, 0.02)
        for i in range(n + 1):
            p = a.lerp(b, i / n); add_bar(bm, p, p + up * height, 0.03, 0.03)
rail([(15.6, 1.75, 0), (18.0, 1.75, 1.6)])                        # first flight, open side
rail([(18.0, 1.55, 1.6), (15.6, 1.55, 3.2)])                      # second flight, open side
rail([(18.0, 0.35, 1.6), (15.6, 0.35, 3.2)])                      # second flight, the side over the hall
rail([(15.55, 0.3, 3.2), (15.55, -1.7, 3.2), (19.25, -1.65, 3.2)])  # the gallery's edge
rail([(15.55, 1.65, 3.2), (15.55, 2.95, 3.2)])
props.append(('metal', finish_props('rails', bm, 0.8, 0.45)))

# pipes under the corridor ceiling
bm = bmesh.new()
for y, r in ((-1.0, 0.045), (-0.86, 0.03)):
    c = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=r, radius2=r, depth=13.9)
    m = Matrix.Translation((7.0, y, 2.86)) @ Matrix.Rotation(math.radians(90), 4, 'Y')
    for v in c['verts']: v.co = m @ v.co
    for x in (1.2, 4.6, 8.0, 11.4): add_bar(bm, (x, y, 2.86), (x, y, 3.0), 0.02, 0.06)
# ... and under the back corridor's, along its far wall
for y, r in ((-7.28, 0.045), (-7.14, 0.03)):
    c = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=r, radius2=r, depth=21.88)
    m = Matrix.Translation((8.35, y, 2.86)) @ Matrix.Rotation(math.radians(90), 4, 'Y')
    for v in c['verts']: v.co = m @ v.co
    for x in (-1.6, 1.9, 5.4, 8.9, 12.4, 15.9, 18.6): add_bar(bm, (x, y, 2.86), (x, y, 3.0), 0.02, 0.06)
props.append(('metal', finish_props('pipes', bm, 0.8, 0.6)))

# The lamps: enamelled shades on their flex, as such buildings had, dead for years. Each is a ceiling rose, the flex, a
# holder, a shade turned from its true section (white inside, with a rolled rim) and a bulb. One hangs askew, some have
# lost the bulb, some the shade.
wire_rng = random.Random(31)
def sweep(bm, pts, r, seg=8):
    """A round section carried along a line of points (its frame carried with it, so it does not twist)."""
    pts = [Vector(p) for p in pts]
    rings = []; u = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        u = t.orthogonal().normalized() if u is None else (u - t * u.dot(t)).normalized()
        v = t.cross(u)
        rings.append([bm.verts.new(p + (u * math.cos(6.2832 * k / seg) + v * math.sin(6.2832 * k / seg)) * r) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
def strung(a, b, sag, wobble=0.004, every=0.06):
    """The points of a cable from a to b: it sags by so much in the middle, and is never quite a clean curve."""
    a, b = Vector(a), Vector(b); L = (b - a).length; n = max(3, int(L / every))
    side = (b - a).cross(Vector((0, 0, 1))); side = side.normalized() if side.length > 1e-5 else Vector((1, 0, 0))
    ph = wire_rng.uniform(0, 6.28)
    out = []
    for i in range(n + 1):
        t = i / n; e = 4 * t * (1 - t)
        p = a.lerp(b, t) - Vector((0, 0, sag * e))
        out.append(p + side * (wobble * e * math.sin(t * L * 7.0 + ph)) + Vector((0, 0, wobble * 0.6 * e * math.sin(t * L * 11.0 + ph * 1.7))))
    return out
def turned(bm, profile, m, inward=False, seg=28):
    """A line of (radius, height) points turned round the upright. Its faces look away from the point on the upright at
    the last height (the hollow of a shade, the tip of a bulb), or toward it."""
    rings = [[bm.verts.new((r * math.cos(6.2832 * k / seg), r * math.sin(6.2832 * k / seg), z)) for k in range(seg)] for r, z in profile]
    hollow = Vector((0, 0, profile[-1][1]))
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            f = bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])); f.normal_update()
            if (f.normal.dot(f.calc_center_median() - hollow) > 0) == inward: f.normal_flip()
    for ring in rings:
        for v in ring: v.co = m @ v.co
def tube(bm, r, z0, z1, m, seg=10):
    c = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=abs(z1 - z0))
    for v in c['verts']: v.co = m @ (v.co + Vector((0, 0, (z0 + z1) / 2)))
SHADE = [(0.022, -0.018), (0.03, -0.025), (0.06, -0.035), (0.115, -0.06), (0.165, -0.095), (0.2, -0.135), (0.212, -0.16), (0.215, -0.166)]
INSIDE = [(0.022, -0.021), (0.03, -0.029), (0.058, -0.039), (0.112, -0.064), (0.161, -0.099), (0.196, -0.138), (0.208, -0.162), (0.215, -0.166)]
BULB = [(0.014, -0.065), (0.016, -0.085), (0.028, -0.105), (0.031, -0.125), (0.026, -0.145), (0.014, -0.158), (0.003, -0.162)]
LAMPS = [  # where, the ceiling it hangs from, the length of its flex, how far off true it hangs (degrees) and which way, shade, bulb
    (4.9, 0.0, 3.0, 0.5, 0, 0, True, True), (8.5, 0.05, 3.0, 0.62, 13, 40, True, False), (12.1, -0.05, 3.0, 0.45, 0, 0, False, True),
    (3.7, -3.3, 3.0, 0.4, 5, 200, False, False), (9.2, -3.0, 3.0, 0.5, 0, 0, True, True), (16.9, -0.4, 6.4, 1.7, 4, 120, True, False),
    # the back corridor's four, the west passage's, the ward's two, the chamber's
    (1.5, -6.4, 3.0, 0.5, 0, 0, True, False), (7.0, -6.35, 3.0, 0.55, 9, 300, True, True), (12.4, -6.4, 3.0, 0.45, 0, 0, False, False), (17.2, -6.4, 3.0, 0.5, 4, 80, True, True),
    (-1.5, -2.2, 3.0, 0.5, 0, 0, True, False), (4.2, -9.5, 3.0, 0.6, 0, 0, True, True), (7.6, -9.6, 3.0, 0.5, 11, 150, False, True), (11.8, -9.5, 3.0, 0.7, 0, 0, True, True)]
l_out, l_in, l_cord, l_flex = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
for (x, y, ceil, drop, lean, way, shade, bulb) in LAMPS:
    top = Matrix.Translation((x, y, ceil))
    hang = Matrix.Translation((x, y, ceil - drop)) @ Matrix.Rotation(math.radians(way), 4, 'Z') @ Matrix.Rotation(math.radians(lean), 4, 'X')
    tube(l_in, 0.04, -0.025, 0.0, top, 14)
    sweep(l_flex, strung((x, y, ceil - 0.02), (x, y, ceil - drop + 0.005), 0.0, 0.0035, 0.045), 0.0034, 6)
    tube(l_cord, 0.007, -0.05, -0.02, top, 8)
    tube(l_cord, 0.021, -0.065, 0.0, hang, 12)
    if shade: turned(l_out, SHADE, hang); turned(l_in, INSIDE, hang, inward=True)
    if bulb: turned(l_in, BULB, hang)
props.append(('lampout', finish_props('lamp_shades', l_out, 0.6)))
props.append(('lampin', finish_props('lamp_whites', l_in, 0.5)))
props.append(('cable', finish_props('lamp_holders', l_cord, 1.0)))
props.append(('flex', finish_props('lamp_flex', l_flex, 0.5)))

# pallets and loose boards
bm = bmesh.new()
def pallet(matrix):
    vs = []
    for y in (0.05, 0.4, 0.75): vs += add_box(bm, (0, y - 0.05, 0), (1.2, y + 0.05, 0.1))
    for i in range(7): vs += add_box(bm, (i * 0.183, 0, 0.1), (i * 0.183 + 0.1, 0.8, 0.122))
    for i in (0, 3, 6): vs += add_box(bm, (i * 0.183, 0, -0.022), (i * 0.183 + 0.1, 0.8, 0))
    for v in vs: v.co = matrix @ v.co
# (two more lay flat on the floor, in the corridor at (5.2, -0.75) and in the hall at (16.3, -2.7). Too low to be gone
# round, they were crawled through by what crawls: taken out 2026-11-20 at the designer's word. Until the next bake the page
# cuts them out of the mesh as loaded: GONE in src/world.js.)
pallet(Matrix.Translation((11.9, -1.12, 0.05)) @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Rotation(math.radians(76), 4, 'Y') @ Matrix.Translation((0, -0.4, 0)))
for (x, y, a, L) in ((7.9, 0.5, 31, 1.9), (2.1, -0.6, -12, 1.4), (15.0, -1.2, 70, 2.2), (9.1, -2.6, 20, 1.6)):
    vs = add_box(bm, (0, -0.06, 0), (L, 0.06, 0.025))
    m = Matrix.Translation((x, y, 0.004)) @ Matrix.Rotation(math.radians(a), 4, 'Z')
    for v in vs: v.co = m @ v.co
# boards nailed across the doorway upstairs
for z, tilt in ((3.9, 4), (4.5, -6), (5.0, 3)):
    vs = add_box(bm, (-0.75, -0.012, -0.07), (0.75, 0.012, 0.07))
    m = Matrix.Translation((14.28, 0, z)) @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'Y')
    for v in vs: v.co = m @ v.co
props.append(('planks', finish_props('wood', bm, 1.2, 0.4)))

# rubble: low mounds of dust and plaster with broken pieces lying on and round them, and loose pieces everywhere
bm = bmesh.new()
def chunk(x, y, z, s):
    c = bmesh.ops.create_cube(bm, size=1.0)
    rot = Matrix.Rotation(random.random() * 6.3, 4, 'Z') @ Matrix.Rotation(random.random() * 1.2 - 0.6, 4, 'X') @ Matrix.Rotation(random.random() * 1.2 - 0.6, 4, 'Y')
    sc = Vector((s * (0.6 + 0.9 * random.random()), s * (0.5 + 0.7 * random.random()), s * (0.18 + 0.4 * random.random())))
    for w in c['verts']:
        p = Vector((w.co.x * sc.x * (0.7 + 0.6 * random.random()), w.co.y * sc.y * (0.7 + 0.6 * random.random()), w.co.z * sc.z * (0.6 + 0.8 * random.random())))
        w.co = rot @ p + Vector((x, y, z + sc.z * 0.45))
def heap(x, y, r, h, seed, z0=0.0):
    s = bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    for v in s['verts']:
        d = v.co.normalized()
        k = 1 + 0.22 * noise.noise(d * 1.7 + Vector((seed, 0, 0)))
        v.co = Vector((x + d.x * r * k, y + d.y * r * k, z0 + (max(d.z, 0.0) ** 1.6) * h * k - (0.03 if d.z <= 0 else 0)))
    for _ in range(int((40 + 170 * r * r) * (0.3 if QUICK else 1))):
        a = random.random() * 6.283; q = abs(random.gauss(0, 0.55)) * r * 1.25
        zz = z0 + h * max(0.0, 1 - (q / (r * 1.05)) ** 2) ** 1.3 * 0.9
        chunk(x + math.cos(a) * q, y + math.sin(a) * q, zz, 0.03 + 0.13 * random.random() ** 2)
HEAPS = []      # (scanned piles stand where these were: see the Megascans part below)
for i, (x, y, r, h, z0) in enumerate(HEAPS): heap(x, y, r, h, i * 3.1, z0)
AREAS = [((0.2, -1.1), (13.8, 1.1), 420), ((1.7, -4.8), (5.8, -1.7), 160), ((7.2, -4.3), (11.3, -1.7), 220), ((14.5, -2.8), (19.1, 0.2), 180), ((14.5, 0.2), (15.5, 2.8), 50),
         ((-2.4, -7.4), (19.1, -5.4), 640), ((-2.5, -5.3), (-0.5, 1.1), 190), ((2.2, -11.1), (9.3, -8.0), 340), ((10.0, -11.1), (13.6, -8.0), 140), ((14.5, -5.3), (15.4, -3.1), 30),
         ((6.0, -3.6), (7.0, -2.6), 40)]
AREAS += [((-0.4, 1.75), (13.8, 8.2), 520), ((14.1, 3.6), (19.1, 8.2), 150)]      # the yard
for (lo, hi, count) in AREAS:
    for _ in range(count if not QUICK else count // 4):
        # more of it along the walls than down the middle, as a floor nobody sweeps ends up
        u, v = random.random(), random.random()
        v = v ** 2.2 * 0.5 if random.random() < 0.5 else 1 - v ** 2.2 * 0.5
        if random.random() < 0.3: u, v = v, u
        chunk(lo[0] + (hi[0] - lo[0]) * u, lo[1] + (hi[1] - lo[1]) * v, 0.0, 0.012 + 0.06 * random.random() ** 2.5)
# grit: small broken stuff on everything that faces up, steps and landings too, thickest at the foot of the walls.
# Each piece is dropped from above onto whatever floor is under it.
from mathutils.bvhtree import BVHTree
bpy.context.view_layer.update()
floor_tree = BVHTree.FromObject(shell, bpy.context.evaluated_depsgraph_get())
GRIT = [  # corner, corner, the height it is dropped from, how many, the lowest floor it may land on
    ((-0.55, 1.6), (13.9, 8.2), 2.2, 3300, -1), ((13.95, 3.45), (19.2, 8.2), 2.2, 800, -1),      # the yard
    ((0.05, -1.15), (13.95, 1.15), 2.5, 2600, -1), ((1.55, -4.95), (5.95, -1.55), 2.5, 900, -1), ((7.05, -4.45), (11.45, -1.55), 2.5, 1100, -1),
    ((14.35, -2.95), (19.25, 2.95), 2.9, 1500, -1), ((14.35, -2.95), (19.25, 2.95), 6.3, 1300, 1.0),
    ((-2.55, -7.45), (19.25, -5.35), 2.5, 3700, -1), ((-2.55, -5.35), (-0.45, 1.15), 2.5, 1100, -1), ((2.05, -11.25), (9.45, -7.85), 2.5, 1750, -1),
    ((9.85, -11.25), (13.75, -7.85), 2.5, 700, -1), ((14.45, -5.3), (15.45, -3.0), 2.5, 190, -1), ((5.95, -3.7), (7.05, -2.5), 1.6, 160, -1)]
def grit(share, lo_size, hi_size):
    landed = 0
    for (lo, hi, top, count, least) in GRIT:
        for _ in range(int(count * share * (0.25 if QUICK else 1))):
            u, v = random.random(), random.random()
            if random.random() < 0.7: v = v ** 2.6 * 0.5 if random.random() < 0.5 else 1 - v ** 2.6 * 0.5
            if random.random() < 0.3: u, v = v, u
            x, y = lo[0] + (hi[0] - lo[0]) * u, lo[1] + (hi[1] - lo[1]) * v
            hit, n, _, _ = floor_tree.ray_cast(Vector((x, y, top)), Vector((0, 0, -1)), 7.0)
            if hit is None or n.z < 0.7 or hit.z < least: continue
            chunk(x, y, hit.z, lo_size + (hi_size - lo_size) * random.random() ** 3); landed += 1
    return landed
log('grit:', grit(1.5, 0.007, 0.05), 'pieces, and', grit(0.3, 0.04, 0.15), 'bigger')
props.append(('debris', finish_props('rubble', bm, 1.1)))
bm = bmesh.new()
log('brick bits:', grit(0.14, 0.008, 0.04))      # and among it, bits of brick
# ... and bricks, whole and broken, where a wall has shed them: tipped in loose piles at its foot
def brick(x, y, z, flat):
    L = 0.215 * (1.0 if random.random() < 0.6 else 0.4 + 0.3 * random.random())
    c = bmesh.ops.create_cube(bm, size=1.0)
    tip = 0.12 if flat else 0.7
    rot = Matrix.Rotation(random.random() * 6.3, 4, 'Z') @ Matrix.Rotation((random.random() - 0.5) * tip, 4, 'X') @ Matrix.Rotation((random.random() - 0.5) * tip, 4, 'Y')
    for w in c['verts']:
        w.co = rot @ Vector((w.co.x * L, w.co.y * 0.102, w.co.z * 0.065)) + Vector((x, y, z + 0.034))
PILES = []      # (scanned brick piles and chunks stand where these were)
bricks = 0
for (x, y, r, count, top) in PILES:
    for _ in range(count if not QUICK else count // 3):
        a = random.random() * 6.283; q = abs(random.gauss(0, 0.5)) * r
        px, py = x + math.cos(a) * q, y + math.sin(a) * q
        hit, n, _, _ = floor_tree.ray_cast(Vector((px, py, top)), Vector((0, 0, -1)), 3.5)
        if hit is None or n.z < 0.7: continue
        layer = int(max(0.0, 1 - q / r) * 3.2 * random.random())
        brick(px, py, hit.z + layer * 0.06, layer == 0 and random.random() < 0.6); bricks += 1
log('bricks:', bricks)
props.append(('brickbits', finish_props('brickbits', bm, 1.1)))

# paint and stains on the walls: quads a few millimetres off the plaster, lit per vertex like the rest of the dressing
WALLS = {  # name: (the axis the wall runs along, where it stands on the other axis, which way it faces along that axis)
    'cS': ('x', -1.2, 1), 'cN': ('x', 1.2, -1), 'cW': ('y', 0.0, 1), 'wW': ('y', 14.3, 1), 'wE': ('y', 19.3, -1), 'wS': ('x', -3.0, 1), 'wN': ('x', 3.0, -1),
    'aS': ('x', -5.0, 1), 'aW': ('y', 1.5, 1), 'aE': ('y', 6.0, -1), 'bS': ('x', -4.5, 1), 'bW': ('y', 7.0, 1), 'bE': ('y', 11.5, -1),
    'aN': ('x', -1.5, -1), 'bN': ('x', -1.5, -1),
    # the back wing: back corridor (k), west passage (p), link (l), ward (d), chamber (h)
    'kN': ('x', -5.3, -1), 'kS': ('x', -7.5, 1), 'kE': ('y', 19.3, -1), 'pW': ('y', -2.6, 1), 'pE': ('y', -0.4, -1), 'pN': ('x', 1.2, -1),
    'lW': ('y', 14.3, 1), 'lE': ('y', 15.5, -1), 'dN': ('x', -7.8, -1), 'dS': ('x', -11.3, 1), 'dW': ('y', 2.0, 1), 'dE': ('y', 9.5, -1),
    'hN': ('x', -7.8, -1), 'hS': ('x', -11.3, 1), 'hW': ('y', 9.8, 1), 'hE': ('y', 13.8, -1)}
def decal(bm, wall, along, zc, w, h, uv0, uv1, extra, tilt=0.0, lift=0.004, nx=8, ny=6, local=False):
    axis, fixed, sign = WALLS[wall]
    uvl = bm.loops.layers.uv.get('uv') or bm.loops.layers.uv.new('uv')
    ext = bm.loops.layers.uv.get('lm') or bm.loops.layers.uv.new('lm')
    right = -sign if axis == 'x' else sign         # the viewer's right, along the wall
    ct, st = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            a, b = (i / nx - 0.5) * w, (j / ny - 0.5) * h
            a, b = a * ct - b * st, a * st + b * ct
            # (never through a floor or a ceiling: above a ceiling is open sky to the bake, and a corner up there comes out sunlit)
            b = min(max(b, 0.03 - zc), (6.36 if wall[0] == 'w' else 2.96) - zc)
            p = (along + right * a, fixed + sign * lift, zc + b) if axis == 'x' else (fixed + sign * lift, along + right * a, zc + b)
            row.append((bm.verts.new(p), i / nx, j / ny))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            quad = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            f = bm.faces.new([q[0] for q in quad])
            for l, q in zip(f.loops, quad):
                l[uvl].uv = (uv0[0] + (uv1[0] - uv0[0]) * q[1], uv0[1] + (uv1[1] - uv0[1]) * q[2])
                l[ext].uv = (q[1], q[2]) if local else extra
# the yard's walls: the building's face to it (yS), the hall's (yH), the wing to the west (yW), the fence (yN), the shed's four
WALLS.update({'yS': ('x', 1.55, 1), 'yH': ('x', 3.4, 1), 'yW': ('y', -0.6, 1), 'yN': ('x', 8.24, -1), 'sS': ('x', 3.9, -1), 'sN': ('x', 6.5, 1), 'sW': ('y', 4.2, -1), 'sE': ('y', 7.4, 1)})
GRAFFITI = [  # wall, along, height of its middle, width, cell 0..15, colour 0..7, tilt
    ('cS', 1.6, 1.55, 1.9, 0, 0, 4), ('cS', 2.5, 2.1, 1.1, 5, 1, -6), ('cS', 6.3, 1.5, 2.6, 3, 2, 2), ('cS', 7.4, 2.25, 1.2, 9, 0, -8), ('cS', 5.2, 0.9, 1.0, 13, 5, 3),
    ('cS', 11.0, 1.6, 2.4, 6, 0, -3), ('cS', 12.6, 1.3, 1.5, 11, 3, 7), ('cS', 12.2, 2.3, 1.0, 1, 1, -4),
    ('cN', 4.9, 1.5, 1.2, 14, 4, -5), ('cN', 8.5, 1.65, 1.2, 2, 0, 3), ('cN', 12.6, 1.5, 2.0, 7, 2, -2), ('cN', 12.9, 2.4, 0.9, 15, 1, 8),
    ('cW', 0.0, 2.58, 0.8, 4, 2, 6),
    ('wS', 17.0, 4.6, 2.6, 6, 1, 2), ('wE', -1.6, 1.4, 2.2, 0, 2, -3), ('wE', -1.2, 4.7, 1.8, 12, 0, 5),
    ('wE', -0.2, 3.9, 1.2, 9, 5, -7), ('wW', -2.0, 1.5, 1.6, 14, 0, 4), ('wW', 1.9, 1.6, 1.5, 2, 3, -5), ('wW', -1.8, 4.7, 2.0, 7, 0, 3), ('wN', 16.4, 2.3, 1.6, 11, 1, -4), ('wN', 18.4, 3.1, 1.3, 5, 0, 6),
    ('aS', 2.3, 1.5, 1.4, 1, 0, 5), ('aW', -3.2, 1.6, 2.0, 15, 2, -3), ('bS', 8.25, 1.6, 2.1, 10, 1, -2), ('bE', -3.1, 1.7, 2.0, 4, 4, -5),
    # the back wing: a few big ones, the rest written by chance below
    ('kN', 6.6, 1.5, 2.4, 3, 0, 3), ('kN', 12.6, 1.6, 2.0, 8, 2, -4), ('kN', 17.3, 1.5, 2.2, 0, 0, 2), ('kS', 5.6, 1.5, 2.0, 13, 1, -3), ('kS', 14.0, 1.45, 1.4, 6, 0, 5),
    ('kE', -6.4, 2.2, 1.0, 5, 3, -6), ('pW', -5.3, 1.5, 2.2, 10, 0, -2), ('pW', 0.2, 1.6, 1.6, 12, 4, 4), ('pE', -3.3, 1.5, 2.0, 14, 0, 3),
    ('dW', -9.5, 1.6, 2.4, 7, 0, -3), ('dN', 5.7, 1.5, 2.6, 9, 2, 2), ('dS', 6.0, 1.9, 1.0, 1, 0, 6), ('dE', -8.33, 1.5, 1.0, 11, 1, -5)]
# ... and far more of it than anyone would place by hand. A wall like these has been written on for twenty years, tag
# over tag, wherever an arm reaches: on each wall so many more, small ones mostly, most of them black, none across a
# door or a window, and upstairs only where there is a floor to stand on.
OPENINGS = {  # wall: (from, to along it, from, to in height) where there is no wall to write on
    'cS': [(3.2, 4.2, 0, 2.1), (8.6, 9.6, 0, 2.1)], 'cN': [(2.0, 4.2, 0.95, 2.55), (5.6, 7.8, 0.95, 2.55), (9.2, 11.4, 0.95, 2.55)],
    'wW': [(-1.0, 1.0, 0, 2.5), (-0.55, 0.55, 3.2, 5.3), (-3.0, 3.0, 2.9, 3.3)], 'wE': [(0.6, 2.7, 2.5, 5.3), (0.3, 3.0, 0, 1.7), (-3.0, -1.7, 2.9, 3.3)],
    'wS': [(15.55, 19.05, 0, 3.0), (14.3, 19.3, 2.9, 3.3), (14.4, 15.5, 0, 2.1)], 'wN': [(15.2, 17.2, 4.0, 5.6), (15.6, 19.3, 0, 1.9), (14.3, 15.6, 2.9, 3.3)],
    'aS': [(3.2, 4.2, 0, 2.1)], 'aN': [(3.2, 4.2, 0, 2.1)], 'bN': [(8.6, 9.6, 0, 2.1)], 'bS': [(9.5, 10.5, 0, 2.1)],
    'aE': [(-4.0, -2.2, 0, 2.25)], 'bW': [(-4.0, -2.2, 0, 2.25)], 'cW': [(-0.5, 0.5, 0, 2.1)],
    'kN': [(3.2, 4.2, 0, 2.1), (9.5, 10.5, 0, 2.1), (14.4, 15.5, 0, 3.0)], 'kS': [(2.9, 4.0, 0, 2.1), (7.5, 8.6, 0, 2.1), (10.6, 12.9, 0.9, 2.2), (15.0, 17.0, 0.95, 2.55), (-1.9, 0.3, 0.95, 2.55)],
    'pW': [(-3.2, -1.4, 0.95, 2.55)], 'pE': [(-0.5, 0.5, 0, 2.1)], 'dN': [(2.9, 4.0, 0, 2.1), (7.5, 8.6, 0, 2.1)], 'dS': [(3.6, 5.4, 1.0, 2.4), (6.6, 8.4, 1.0, 2.4)],
    'dE': [(-10.0, -9.1, 0, 2.1)], 'hN': [(10.6, 12.9, 0.9, 2.2)], 'hW': [(-10.0, -9.1, 0, 2.1)]}
SPANS = {  # wall: (from, to along it, how many)
    'cS': (0.0, 14.0, 30), 'cN': (0.0, 14.0, 16), 'cW': (-1.2, 1.2, 4), 'wW': (-3.0, 3.0, 14), 'wE': (-3.0, 3.0, 9), 'wS': (14.3, 19.3, 9), 'wN': (14.3, 19.3, 8),
    'aS': (1.5, 6.0, 6), 'aW': (-5.0, -1.5, 6), 'aE': (-5.0, -1.5, 5), 'aN': (1.5, 6.0, 6), 'bS': (7.0, 11.5, 7), 'bW': (-4.5, -1.5, 4), 'bE': (-4.5, -1.5, 6), 'bN': (7.0, 11.5, 6),
    'kN': (-0.4, 19.3, 30), 'kS': (-2.6, 19.3, 28), 'kE': (-7.5, -5.3, 2), 'pW': (-7.5, 1.2, 13), 'pE': (-5.3, 1.2, 8), 'pN': (-2.6, -0.4, 2), 'lW': (-5.3, -3.3, 3), 'lE': (-5.3, -3.3, 3),
    'dN': (2.0, 9.5, 9), 'dS': (2.0, 9.5, 7), 'dW': (-11.3, -7.8, 5), 'dE': (-11.3, -7.8, 4), 'hN': (9.8, 13.8, 1), 'hS': (9.8, 13.8, 1), 'hE': (-11.3, -7.8, 1)}
UPSTAIRS = {'wW': (-3.0, 3.0), 'wS': (14.3, 19.3), 'wE': (-3.0, -1.5), 'wN': (14.3, 15.7)}
GRAFFITI += [('yS', 8.5, 1.6, 1.2, 4, 0, 3), ('yW', 5.0, 1.6, 2.6, 10, 2, -2), ('sW', 5.2, 1.4, 1.8, 2, 0, 4), ('yH', 17.6, 1.5, 2.2, 6, 1, -3), ('sN', 5.8, 1.4, 1.6, 8, 0, 2)]
OPENINGS.update({'yS': [(0.45, 1.45, 0, 2.1), (2.0, 4.2, 0.95, 2.55), (5.6, 7.8, 0.95, 2.55), (9.2, 11.4, 0.95, 2.55)], 'yH': [(14.5, 15.5, 0, 2.1), (15.2, 17.2, 4.0, 5.6)], 'sS': [(5.3, 6.3, 0, 2.1)]})
OPENINGS['cN'].append((0.45, 1.45, 0, 2.1)); OPENINGS['wN'].append((14.5, 15.5, 0, 2.1))
SPANS.update({'yS': (-0.6, 13.95, 14), 'yW': (1.55, 8.5, 6), 'yH': (13.95, 19.3, 5), 'sS': (4.2, 7.4, 3), 'sN': (4.2, 7.4, 3), 'sW': (3.9, 6.5, 2), 'sE': (3.9, 6.5, 3)})
YARD_LEAKS = [('yS', 3.1, 0.95, 2.2, 0.9, 0.9), ('yS', 6.7, 0.95, 2.2, 0.9, 0.8), ('yS', 10.3, 0.95, 2.2, 0.9, 0.9), ('yS', 4.9, 6.7, 3.0, 3.6, 0.9), ('yS', 12.4, 6.7, 3.4, 4.0, 0.8), ('yS', 1.0, 6.7, 2.6, 3.2, 0.8),
          ('yW', 4.0, 6.7, 4.0, 3.6, 0.9), ('yH', 16.5, 4.0, 2.0, 1.8, 0.9), ('yH', 18.3, 6.7, 2.6, 3.0, 0.8), ('sS', 4.8, 2.45, 1.0, 1.2, 0.8), ('sW', 5.2, 2.45, 2.0, 1.4, 0.8)]
# The doorways were widened after the tags had been written by chance. They are written as before, against the
# doorways as they were, so that every other tag is where it was; one that would now hang over a doorway is left out.
WIDER = {'cS': [(3.1, 4.3), (8.5, 9.7)], 'aN': [(3.1, 4.3)], 'bN': [(8.5, 9.7)], 'aS': [(3.1, 4.3)], 'bS': [(9.4, 10.6)], 'kN': [(3.1, 4.3), (9.4, 10.6), (14.3, 15.5)],
         'kS': [(2.85, 4.05), (7.45, 8.65)], 'dN': [(2.85, 4.05), (7.45, 8.65)], 'dE': [(-10.15, -8.95)], 'hW': [(-10.15, -8.95)], 'cW': [(-0.6, 0.6)], 'pE': [(-0.6, 0.6)],
         'yS': [(0.35, 1.55)], 'cN': [(0.35, 1.55)], 'yH': [(14.3, 15.5)], 'wN': [(14.3, 15.5)], 'wS': [(14.3, 15.5)]}
LEFT_OUT = set()
rng = random.Random(4417)
written = 0
for wall, (lo, hi, count) in SPANS.items():
    placed = tries = 0
    while placed < count and tries < count * 40:
        tries += 1
        w = rng.uniform(1.0, 1.9) if rng.random() < 0.2 else rng.uniform(0.35, 0.95)
        h = w * 0.92
        up = wall in UPSTAIRS and rng.random() < 0.4
        a_lo, a_hi = UPSTAIRS[wall] if up else (lo, hi)
        if a_hi - a_lo < w + 0.12: continue
        base = 3.2 if up else 0.0
        along = rng.uniform(a_lo + w / 2 + 0.05, a_hi - w / 2 - 0.05)
        zc = min(max(base + rng.uniform(0.75, 2.15), base + h / 2 + 0.1), base + 2.9 - h / 2)
        if any(along + w / 2 > o[0] - 0.05 and along - w / 2 < o[1] + 0.05 and zc + h / 2 > o[2] - 0.05 and zc - h / 2 < o[3] + 0.05 for o in OPENINGS.get(wall, [])): continue
        if zc - h / 2 < 2.15 and any(along + w / 2 > o[0] - 0.02 and along - w / 2 < o[1] + 0.02 for o in WIDER.get(wall, [])): LEFT_OUT.add(len(GRAFFITI))
        GRAFFITI.append((wall, along, zc, w, rng.randrange(16), rng.choices([0, 1, 2, 3, 4, 5], [50, 22, 9, 8, 5, 6])[0], rng.uniform(-11, 11)))
        placed += 1; written += 1
log('tags written by chance:', written, 'of', len(GRAFFITI), '; left out over a widened doorway:', len(LEFT_OUT))
bm = bmesh.new()
for k, (wall, along, zc, w, cell, colour, tilt) in enumerate(GRAFFITI):
    cx, cy = cell % 4, cell // 4
    strength = 0.55 + 0.4 * random.random() + (1.0 if (w >= 1.5 and k % 2 == 0) else 0.0)      # (drawn for every tag, left out or not: what is scattered after this goes by the same chances as before)
    if k in LEFT_OUT: continue
    decal(bm, wall, along, zc, w, w * 0.92, (cx / 4, 1 - (cy + 1) / 4), ((cx + 1) / 4, 1 - cy / 4), ((colour + 0.5) / 8, strength), tilt, 0.004 + 0.0008 * (k % 5))
decals = [('decal_graffiti', mesh_obj('decal_graffiti', bm))]
# pieces: photographs of real painted lettering (assets/pieces.jpg, sixteen cells of 1024 x 256 in two columns)
PIECE_SIZE = [(600, 210), (680, 260), (410, 280), (320, 290), (480, 280), (640, 270), (560, 125), (360, 115), (330, 120), (500, 130)]
PIECES = [  # wall, along, height of its middle, width, which piece, tilt
    ('cS', 1.55, 1.2, 2.6, 0, 1), ('cS', 6.3, 1.25, 3.2, 1, -1), ('cS', 11.6, 1.3, 1.9, 2, 2), ('cN', 12.7, 1.4, 1.5, 3, -2), ('kE', -6.4, 1.35, 1.9, 4, 0),
    ('wE', -1.3, 1.4, 3.0, 5, 0), ('wE', -1.2, 4.6, 3.0, 6, 1), ('wW', -2.05, 1.5, 1.8, 7, -3), ('bS', 8.2, 1.5, 2.2, 8, 0), ('wS', 17.2, 4.75, 3.4, 9, -1), ('wW', 2.0, 4.6, 1.9, 3, 2), ('aW', -3.3, 1.4, 2.3, 2, 0),
    ('kN', 1.6, 1.3, 2.4, 6, 1), ('kS', 18.2, 1.3, 1.8, 0, -2), ('dS', 2.8, 1.4, 1.4, 7, 2)]
bm = bmesh.new()
for k, (wall, along, zc, w, piece, tilt) in enumerate(PIECES):
    pw, ph = PIECE_SIZE[piece]; s = min(1024 / pw, 256 / ph); cw, ch = pw * s, ph * s
    col, row = piece % 2, piece // 2
    u0 = (col * 1024 + (1024 - cw) / 2) / 2048; vt = 1 - (row * 256 + (256 - ch) / 2) / 2048
    decal(bm, wall, along, zc, w, w * ph / pw, (u0, vt - ch / 2048), (u0 + cw / 2048, vt), None, tilt, 0.0032 + 0.0002 * (k % 3), 10, 6, local=True)
decals.append(('decal_pieces', mesh_obj('decal_pieces', bm)))
LEAKS = [  # wall, along, top, width, drop, strength
    ('cS', 1.0, 3.0, 2.6, 1.7, 0.8), ('cS', 6.0, 3.0, 3.4, 2.1, 0.9), ('cS', 11.5, 3.0, 3.0, 1.5, 0.7), ('cN', 0.95, 3.0, 1.8, 0.85, 0.8), ('cN', 4.9, 3.0, 1.3, 2.6, 0.9), ('cN', 8.5, 3.0, 1.3, 2.3, 0.8),
    ('cN', 3.1, 0.95, 2.2, 0.9, 0.9), ('cN', 6.7, 0.95, 2.2, 0.9, 0.8), ('cN', 10.3, 0.95, 2.2, 0.9, 0.9), ('cN', 12.8, 3.0, 2.2, 1.8, 0.8), ('cW', 0.0, 3.0, 2.4, 0.85, 0.8),
    ('wS', 16.8, 6.4, 5.0, 3.4, 0.9), ('wE', -1.2, 6.4, 3.4, 3.0, 0.9), ('wE', 1.65, 2.5, 2.1, 1.6, 1.0), ('wW', 0.0, 6.4, 6.0, 2.6, 0.8), ('wN', 16.2, 4.0, 2.0, 1.6, 0.9), ('wN', 17.6, 6.4, 3.2, 2.2, 0.8),
    ('wW', -2.0, 3.0, 2.0, 1.8, 0.8), ('aS', 2.2, 3.0, 1.6, 1.6, 0.8), ('bS', 9.3, 3.0, 4.4, 0.85, 0.9), ('bW', -3.0, 3.0, 2.8, 0.9, 0.8), ('aE', -3.2, 3.0, 3.2, 0.9, 0.8),
    # the back wing
    ('kN', 1.5, 3.0, 2.4, 1.8, 0.8), ('kN', 6.8, 3.0, 3.0, 2.0, 0.9), ('kN', 12.4, 3.0, 2.6, 1.6, 0.8), ('kN', 17.4, 3.0, 3.0, 2.1, 0.9),
    ('kS', 5.7, 3.0, 2.6, 2.0, 0.9), ('kS', 9.6, 3.0, 1.6, 1.8, 0.8), ('kS', 13.9, 3.0, 1.6, 1.9, 0.8), ('kS', 18.2, 3.0, 1.8, 1.7, 0.8), ('kS', 16.0, 0.95, 2.0, 0.9, 0.9), ('kS', -0.8, 0.95, 2.2, 0.9, 0.9),
    ('pW', -5.8, 3.0, 2.4, 1.9, 0.8), ('pW', 0.2, 3.0, 1.8, 1.7, 0.8), ('pW', -2.3, 0.95, 1.8, 0.9, 0.9), ('pE', -3.2, 3.0, 2.6, 2.0, 0.9),
    ('dS', 2.8, 3.0, 1.4, 1.8, 0.8), ('dS', 6.0, 3.0, 1.0, 2.2, 0.9), ('dS', 4.5, 1.0, 1.8, 0.9, 0.9), ('dS', 7.5, 1.0, 1.8, 0.9, 0.9), ('dW', -9.5, 3.0, 3.0, 2.1, 0.9), ('dN', 5.7, 3.0, 3.2, 1.9, 0.8),
    ('dE', -8.35, 3.0, 0.9, 1.6, 0.8), ('hS', 11.8, 3.0, 3.6, 2.4, 1.0), ('hE', -9.5, 3.0, 3.2, 2.2, 0.9), ('hW', -8.38, 3.0, 1.0, 1.8, 0.9), ('hN', 10.2, 3.0, 0.7, 0.75, 0.8)]
LEAKS += YARD_LEAKS
for which in ('leak001', 'leak003'):
    bm = bmesh.new()
    for k, (wall, along, top, w, drop, strength) in enumerate(LEAKS):
        if (k % 2 == 0) != (which == 'leak001'): continue
        u0 = random.random() * 0.4
        decal(bm, wall, along, top - drop / 2, w, drop, (u0, 0.0), (u0 + 0.6, 1.0), (0.5, strength), 0.0, 0.0025)
    decals.append(('decal_' + which, mesh_obj('decal_' + which, bm)))
# scanned stains and damage (Megascans): each a picture with its own opacity, at its true size or somewhat over
MS_DECALS = {  # name: (its width and height in metres, then where: wall, along, height of its middle, how much larger, tilt)
    'leak02': (0.5, 1.0, [('cS', 2.2, 2.25, 1.5, 0), ('cN', 4.9, 2.3, 1.4, 0), ('cS', 7.9, 2.35, 1.3, 0), ('wW', -2.3, 5.3, 2.0, 0), ('bS', 8.2, 2.3, 1.4, 0), ('wE', -2.0, 2.2, 1.5, 0), ('kN', 2.4, 2.25, 1.5, 0), ('kS', 5.2, 2.3, 1.4, 0), ('dW', -9.0, 2.3, 1.5, 0), ('hE', -8.6, 2.25, 1.5, 0)]),
    'leak18': (0.5, 1.0, [('cS', 5.0, 2.3, 1.4, 0), ('cN', 8.5, 2.25, 1.5, 0), ('cS', 11.2, 2.3, 1.4, 0), ('wS', 16.0, 5.4, 2.0, 0), ('aE', -1.95, 2.3, 1.4, 0), ('wW', 2.2, 2.2, 1.5, 0), ('cW', 0.9, 2.35, 1.1, 0), ('kN', 8.2, 2.3, 1.4, 0), ('kS', 14.0, 2.3, 1.4, 0), ('pW', -4.6, 2.3, 1.5, 0), ('dS', 2.7, 2.3, 1.4, 0), ('hS', 10.6, 2.3, 1.5, 0)]),
    'leakage': (0.13, 1.0, [('cN', 12.0, 2.2, 1.6, 0), ('cS', 13.0, 2.2, 1.6, 0), ('cN', 13.3, 2.1, 1.8, 0), ('wE', -0.4, 4.9, 2.4, 0), ('wN', 14.9, 5.2, 1.8, 0), ('bW', -2.0, 2.2, 1.6, 0), ('cS', 4.6, 2.25, 1.5, 0), ('kN', 12.9, 2.2, 1.6, 0), ('kS', 9.4, 2.2, 1.6, 0), ('pE', -2.6, 2.2, 1.6, 0), ('dN', 6.2, 2.2, 1.6, 0), ('hS', 13.0, 2.2, 1.7, 0)]),
    'crack01': (0.5, 0.5, [('cS', 2.5, 1.6, 2.0, 20), ('cN', 5.0, 1.2, 1.8, -30), ('cS', 10.4, 2.3, 2.2, 70), ('wW', -2.2, 1.6, 2.4, 10), ('wE', -0.9, 3.9, 2.6, 40), ('aS', 2.2, 1.7, 2.0, 0), ('bE', -2.5, 1.5, 2.2, -50), ('cW', -0.9, 1.3, 0.9, 15), ('kN', 6.0, 1.6, 2.0, 25), ('kS', 18.0, 1.5, 2.2, -40), ('pW', 0.4, 1.5, 2.0, 10), ('dW', -10.2, 1.6, 2.2, 60), ('hE', -10.2, 1.5, 2.4, -20)]),
    'plasterPatch': (0.5, 0.5, [('cS', 0.8, 1.9, 1.6, 0), ('cS', 7.4, 1.0, 1.4, 90), ('cN', 12.2, 1.8, 1.6, 180), ('wW', 2.4, 4.4, 1.8, 0), ('wE', -2.4, 1.2, 1.6, 270), ('cS', 12.0, 2.3, 1.3, 45), ('kN', 16.8, 1.8, 1.6, 0), ('kS', 6.3, 1.2, 1.5, 90), ('pW', -6.4, 1.9, 1.6, 180), ('dN', 5.6, 1.7, 1.5, 0), ('hW', -8.5, 1.7, 1.4, 45)]),
}
for name, (w, h, spots) in MS_DECALS.items():
    bm = bmesh.new()
    for k, (wall, along, zc, sc, tilt) in enumerate(spots):
        decal(bm, wall, along, zc, w * sc, h * sc, (0, 1), (1, 0), None, tilt, 0.0045 + 0.0003 * (k % 4), 6, 8, local=True)
    decals.append((f'decal_ms_{name}', mesh_obj(f'decal_ms_{name}', bm)))
white = bpy.data.materials.new('white'); white.use_nodes = True
for name, ob in decals:
    ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    m = bpy.data.materials.new(name); m.use_nodes = True
    ob.data.materials.append(m)
    # (paint on a wall throws no shadow and bounces nothing of its own)
    ob.visible_shadow = False; ob.visible_diffuse = False; ob.visible_glossy = False; ob.visible_transmission = False
    props.append((None, ob))

# paper blown about, and plaster that has come off the walls and ceiling in sheets
bm = bmesh.new()
SPOTS = [(3.7, -0.7, 1.2, 26), (9.1, -0.6, 1.0, 22), (12.6, 0.2, 1.3, 18), (16.4, -1.2, 1.6, 34), (3.6, -3.2, 1.5, 24), (9.2, -3.0, 1.4, 20), (6.9, 0.3, 1.5, 14), (1.2, 0.2, 0.9, 10), (14.9, 1.6, 0.8, 8),
         (2.0, -6.4, 1.5, 22), (8.0, -6.3, 1.6, 24), (13.5, -6.5, 1.5, 20), (17.5, -6.4, 1.2, 16), (-1.5, -2.5, 1.2, 18), (5.5, -9.5, 1.8, 30), (11.8, -9.6, 1.2, 44), (10.6, -8.6, 0.6, 14)]
def floor_here(x, y, margin=0.1):
    # (is there floor at ground level under this spot, with a hand's breadth of it all round?)
    for dx, dy in ((0, 0), (margin, 0), (-margin, 0), (0, margin), (0, -margin)):
        hit, n, _, _ = floor_tree.ray_cast(Vector((x + dx, y + dy, 1.2)), Vector((0, 0, -1)), 2.0)
        if hit is None or n.z < 0.7 or abs(hit.z) > 0.02: return False
    return True
for (cx, cy, spread, count) in SPOTS:
    for _ in range(count):
        x = cx + random.gauss(0, spread * 0.5); y = cy + random.gauss(0, spread * 0.4)
        if not floor_here(x, y): continue
        g = bmesh.ops.create_grid(bm, x_segments=3, y_segments=4, size=0.5)
        m = Matrix.Translation((x, y, 0.006 + random.random() * 0.01)) @ Matrix.Rotation(random.random() * 6.3, 4, 'Z')
        curl = random.random() * 0.03
        for v in g['verts']:
            p = Vector((v.co.x * 0.21, v.co.y * 0.297, curl * (v.co.x * v.co.x * 4) + 0.012 * random.random() * (1 if random.random() < 0.3 else 0.2)))
            v.co = m @ p
props.append(('paper', finish_props('papers', bm, 2.4)))

bm = bmesh.new()
def sheet(x, y, z, size, thick):
    n = random.randint(5, 8); ring = []
    for i in range(n):
        a = 6.283 * i / n + random.random() * 0.5; r = size * (0.45 + 0.55 * random.random())
        ring.append((math.cos(a) * r, math.sin(a) * r))
    rot = Matrix.Translation((x, y, z)) @ Matrix.Rotation(random.random() * 6.3, 4, 'Z') @ Matrix.Rotation((random.random() - 0.5) * 0.25, 4, 'X')
    top = [bm.verts.new(rot @ Vector((a, b, thick))) for a, b in ring]
    bot = [bm.verts.new(rot @ Vector((a * 1.04, b * 1.04, 0))) for a, b in ring]
    bm.faces.new(top)
    for i in range(n): bm.faces.new([bot[i], bot[(i + 1) % n], top[(i + 1) % n], top[i]])
for (lo, hi, count) in [((0.3, -1.15), (13.8, -0.75), 46), ((0.3, 0.75), (13.8, 1.15), 40), ((14.4, -2.9), (19.2, -2.3), 20), ((14.4, -2.9), (15.0, 0.2), 12), ((1.7, -4.9), (5.8, -1.7), 26), ((7.2, -4.4), (11.3, -1.7), 30), ((4.0, -0.7), (12.0, 0.7), 16),
                        ((-2.4, -5.75), (19.1, -5.4), 60), ((-2.4, -7.4), (19.1, -7.05), 64), ((-2.5, -5.2), (-2.15, 1.1), 20), ((-0.85, -5.2), (-0.5, -1.3), 12), ((2.1, -11.2), (9.4, -7.9), 46), ((9.9, -11.2), (13.7, -7.9), 30), ((2.0, -6.9), (16.0, -5.9), 18)]:
    for _ in range(count):
        sheet(lo[0] + (hi[0] - lo[0]) * random.random(), lo[1] + (hi[1] - lo[1]) * random.random(), 0.002, 0.06 + 0.2 * random.random() ** 2, 0.012 + 0.012 * random.random())
props.append(('ceiling', finish_props('plaster', bm, 1.6)))

# old ribbed radiators under the corridor windows, with their pipes
bm = bmesh.new()
for cx, wall in ((3.1, 1.2), (6.7, 1.2), (10.3, 1.2), (16.0, -7.5), (-0.8, -7.5), (4.5, -11.3), (7.5, -11.3)):     # (the wall each stands against: its y)
    n = 15
    near, mid, far = (wall - 0.13, wall - 0.08, wall - 0.03) if wall > 0 else (wall + 0.03, wall + 0.08, wall + 0.13)
    for i in range(n):
        x = cx - 0.5 + i * (1.0 / (n - 1))
        add_box(bm, (x - 0.02, near, 0.16), (x + 0.02, far, 0.74))
    for z in (0.2, 0.7): add_bar(bm, (cx - 0.56, mid, z), (cx + 0.56, mid, z), 0.04, 0.04)
    for x in (cx - 0.56, cx + 0.56): add_bar(bm, (x, mid, 0.0), (x, mid, 0.2), 0.022, 0.022)
props.append(('radiator', finish_props('radiators', bm, 0.8, 0.35)))

# Wiring, as it was really run: two cables side by side clipped along the corridor ceiling from a wall at one end to
# a wall at the other, a junction box where each lamp's branch leaves, and a branch across the ceiling to every lamp's
# rose. Half the clips have let go, so the cables droop in long swags between the ones that hold; one cable has parted
# and its end hangs frayed. Nothing starts or stops in mid air.
w_black, w_grey, w_fix, w_box = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
def clip(p, along):                                   # a saddle screwed over the cables
    a = Vector(along).normalized(); c = a.cross(Vector((0, 0, 1)))
    for v in add_box(w_fix, (-0.006, -0.022, -0.017), (0.006, 0.022, -0.001)): v.co = Vector(p) + a * v.co.x + c * v.co.y + Vector((0, 0, v.co.z))
def box(p, normal, r=0.045, h=0.034):                 # a round junction box on a ceiling or a wall
    n = Vector(normal).normalized()
    c = bmesh.ops.create_cone(w_box, cap_ends=True, segments=16, radius1=r, radius2=r * 0.93, depth=h)
    m = Matrix.Translation(Vector(p) + n * (h / 2)) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for v in c['verts']: v.co = m @ v.co
def stub(p, normal):                                  # the end of a conduit where a cable goes into a wall
    n = Vector(normal).normalized()
    c = bmesh.ops.create_cone(w_fix, cap_ends=True, segments=10, radius1=0.013, radius2=0.013, depth=0.03)
    m = Matrix.Translation(Vector(p) + n * 0.015) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for v in c['verts']: v.co = m @ v.co
def run(bm, fixings, r, droop=1.0, clips=True):
    """A cable through a list of fixings: nearly tight between two that are close, a swag where clips are missing."""
    pts = []
    for p, q in zip(fixings, fixings[1:]):
        d = (Vector(q) - Vector(p)).length
        sag = wire_rng.uniform(0.004, 0.012) if d < 0.75 else (0.075 * d * d + wire_rng.uniform(0, 0.04)) * droop
        seg = strung(p, q, sag, 0.003 if d < 0.75 else 0.006)
        pts += seg if not pts else seg[1:]
    sweep(bm, pts, r)
    if clips:
        for p, q in zip(fixings[1:-1], fixings[2:]): clip(p, Vector(q) - Vector(p))
def loose(bm, top, away, length, r, curl=0.035):
    """A parted cable hanging from its last fixing: out a little, then down, with the set of years in it, strands showing."""
    top, away = Vector(top), Vector(away).normalized(); side = away.cross(Vector((0, 0, 1)))
    ph = wire_rng.uniform(0, 6.28); n = max(6, int(length / 0.035)); pts = []
    for i in range(n + 1):
        t = i / n
        pts.append(top + away * (0.05 * (1 - math.exp(-7 * t))) - Vector((0, 0, length * t ** 1.15)) + side * (curl * t * math.sin(t * 5.5 + ph)) + away * (curl * 0.7 * t * math.sin(t * 4.1 + ph * 1.9)))
    sweep(bm, pts, r)
    end, d = pts[-1], (pts[-1] - pts[-2]).normalized()
    for k in range(3):                                # the cores, bared
        out = (side * math.cos(k * 2.1 + ph) + away * math.sin(k * 2.1 + ph)) * 0.012
        sweep(w_grey if bm is w_black else w_black, [end, end + d * 0.014 + out * 0.4, end + d * 0.03 + out], 0.0014, 5)
CEIL, Y = 3.0, 0.95
zc = CEIL - 0.0075
# which clips still hold (the gaps are the swags), and the boxes the lamps branch from
holds = [0.4, 0.9, 1.4, 1.9, 3.6, 4.1, 4.5, 4.9, 5.4, 7.9, 8.2, 8.5, 9.0, 9.5, 10.0, 10.5, 11.8, 12.1, 12.6, 13.1, 13.6]
boxes = [4.9, 8.5, 12.1]
start, finish = (0.012, Y, zc), (13.988, Y, zc)
run(w_grey, [start] + [(x, Y, zc) for x in holds] + [finish], 0.0052)
# the second cable, a finger's breadth off: it has parted over the long swag, and hangs from the clip at 5.4
run(w_black, [(0.012, Y - 0.014, zc)] + [(x, Y - 0.014, zc) for x in holds if x <= 5.4], 0.0046, clips=False)
loose(w_black, (5.4, Y - 0.014, zc), (1, 0, 0), 0.62, 0.0046)
run(w_black, [(x, Y - 0.014, zc) for x in holds if x >= 7.9] + [(13.988, Y - 0.014, zc)], 0.0046, clips=False)
loose(w_black, (7.9, Y - 0.014, zc), (-1, 0, 0), 0.34, 0.0046, 0.02)
stub((0.0, Y - 0.007, zc), (1, 0, 0)); stub((14.0, Y - 0.007, zc), (-1, 0, 0))
for (x, y, ceil, drop, lean, way, shade, bulb) in LAMPS[:3]:
    box((x, Y, CEIL), (0, 0, -1))
    n = max(2, int(abs(Y - y) / 0.45))
    run(w_black, [(x, Y - 0.03 - (Y - 0.03 - y) * i / n, CEIL - 0.006) for i in range(n + 1)], 0.0042)
# a rose with no lamp left on it, its flex hanging; and a box by the first door with a cut end
box((10.9, 0.3, CEIL), (0, 0, -1), 0.04, 0.025); loose(w_black, (10.9, 0.3, CEIL - 0.025), (0.3, 1, 0), 0.95, 0.0036, 0.05)
run(w_black, [(10.9, Y - 0.03, CEIL - 0.006), (10.9, 0.62, CEIL - 0.006), (10.9, 0.34, CEIL - 0.006)], 0.0042)
box((2.8, -0.95, CEIL), (0, 0, -1)); loose(w_grey, (2.8, -0.95, CEIL - 0.034), (1, 0.4, 0), 0.45, 0.005, 0.03)
# the side rooms: from each lamp's rose across the ceiling to a box high on the wall over the door
for (x, y, ceil, drop, lean, way, shade, bulb) in LAMPS[3:5]:
    n = max(2, int(abs(-1.56 - y) / 0.5))
    run(w_black, [(x, y + (-1.56 - y) * i / n, CEIL - 0.006) for i in range(n + 1)] + [(x, -1.507, CEIL - 0.03), (x, -1.507, 2.79)], 0.0042, clips=False)
    box((x, -1.5, 2.75), (0, -1, 0))
# the stairwell: strung from a conduit high on one wall to the lamp's rose and on to the wall across, never clipped
wx, wy, wc = LAMPS[5][0], LAMPS[5][1], LAMPS[5][2]
stub((14.3, -2.6, 6.22), (1, 0, 0)); stub((19.3, -1.4, 6.2), (-1, 0, 0))
sweep(w_black, strung((14.325, -2.6, 6.22), (wx, wy, wc - 0.012), 0.55, 0.008), 0.005)
sweep(w_grey, strung((wx, wy, wc - 0.012), (19.275, -1.4, 6.2), 0.3, 0.008), 0.005)
# and under the upper landing, a length that has come away between two walls
stub((14.3, 2.0, 2.9), (1, 0, 0)); stub((15.4, 3.0, 2.9), (0, -1, 0))
sweep(w_grey, strung((14.325, 2.0, 2.9), (15.4, 2.975, 2.9), 0.22, 0.006), 0.005)
# the back corridor: the same two cables clipped along its ceiling by the rooms' wall, end to end; a box and a branch
# for each lamp; the black one parted over its longest swag
Yb = -5.55
holds_b = [-2.1, -1.6, -0.9, 0.2, 0.8, 1.5, 2.0, 2.6, 5.2, 5.8, 6.4, 7.0, 7.5, 8.1, 10.6, 11.2, 11.8, 12.4, 13.0, 15.4, 16.0, 16.6, 17.2, 17.8, 18.5]
run(w_grey, [(-2.588, Yb, zc)] + [(x, Yb, zc) for x in holds_b] + [(19.288, Yb, zc)], 0.0052)
run(w_black, [(-2.588, Yb - 0.014, zc)] + [(x, Yb - 0.014, zc) for x in holds_b if x <= 8.1], 0.0046, clips=False)
loose(w_black, (8.1, Yb - 0.014, zc), (1, 0, 0), 0.7, 0.0046)
run(w_black, [(x, Yb - 0.014, zc) for x in holds_b if x >= 10.6] + [(19.288, Yb - 0.014, zc)], 0.0046, clips=False)
loose(w_black, (10.6, Yb - 0.014, zc), (-1, 0, 0), 0.4, 0.0046, 0.02)
stub((-2.6, Yb - 0.007, zc), (1, 0, 0)); stub((19.3, Yb - 0.007, zc), (-1, 0, 0))
for (x, y, ceil, drop, lean, way, shade, bulb) in LAMPS[6:10]:
    box((x, Yb, CEIL), (0, 0, -1))
    n = max(2, int(abs(Yb - y) / 0.45))
    run(w_black, [(x, Yb - 0.03 - (Yb - 0.03 - y) * i / n, CEIL - 0.006) for i in range(n + 1)], 0.0042)
box((14.9, -6.9, CEIL), (0, 0, -1), 0.04, 0.025); loose(w_grey, (14.9, -6.9, CEIL - 0.025), (0.2, 1, 0), 0.8, 0.0045, 0.04)
# the west passage: from its lamp's rose across the ceiling to a box high on its outer wall
(x, y) = LAMPS[10][:2]
n = max(2, int(abs(-2.54 - x) / 0.5))
run(w_black, [(x + (-2.54 - x) * i / n, y, CEIL - 0.006) for i in range(n + 1)] + [(-2.593, y, CEIL - 0.03), (-2.593, y, 2.79)], 0.0042, clips=False)
box((-2.6, y, 2.75), (1, 0, 0))
# the ward and the chamber: from each rose to a box high on the wall they share with the back corridor
for (x, y, ceil, drop, lean, way, shade, bulb) in LAMPS[11:14]:
    n = max(2, int(abs(-7.86 - y) / 0.5))
    run(w_black, [(x, y + (-7.86 - y) * i / n, CEIL - 0.006) for i in range(n + 1)] + [(x, -7.807, CEIL - 0.03), (x, -7.807, 2.79)], 0.0042, clips=False)
    box((x, -7.8, 2.75), (0, -1, 0))
props.append(('cable', finish_props('cables', w_black, 1.0)))
props.append(('pvc', finish_props('cables_grey', w_grey, 0.6)))
props.append(('metal', finish_props('cable_fixings', w_fix, 0.8)))
props.append(('bakelite', finish_props('cable_boxes', w_box, 0.4)))

# what stops you: railings are too thin to trust a ray to find, so each has an unseen wall along it
bm = bmesh.new()
up = Vector((0, 0, 1))
for pts in ([(15.6, 1.75, 0), (18.0, 1.75, 1.6)], [(18.0, 1.55, 1.6), (15.6, 1.55, 3.2)], [(18.0, 0.35, 1.6), (15.6, 0.35, 3.2)], [(15.55, 0.3, 3.2), (15.55, -1.7, 3.2), (19.25, -1.65, 3.2)], [(15.55, 1.65, 3.2), (15.55, 2.95, 3.2)]):
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b)
        v = [bm.verts.new(p) for p in (a, b, b + up * 1.25, a + up * 1.25)]
        bm.faces.new(v); bm.faces.new(list(reversed([bm.verts.new(q.co) for q in v])))
collide = mesh_obj('collide', bm)
collide.hide_render = True

# scans of real things (CC BY, see CREDITS): each is cut down, set at its true size and stood in the place
SCANS = os.environ.get('SKETCHFAB_DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'seeds', '_sketchfab'))
scans = []
scan_mats = {}
white.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.45, 0.45, 0.45, 1)
def load_scan(uid, name, faces, tex):
    before = set(bpy.data.objects); imgs = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=uid if os.path.isabs(uid) else os.path.join(SCANS, uid, 'scene.gltf'))
    got = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in got if o.type == 'MESH' and len(o.data.polygons) > 400]
    for o in scene.objects: o.select_set(False)
    for o in meshes:
        o.select_set(True)
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in got:
        if o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
    for img in bpy.data.images:
        if img not in imgs and img.size[0] > tex: img.scale(tex, tex)
    for o in meshes:
        for m in o.data.materials:
            b = m.node_tree.nodes.get('Principled BSDF') if m and m.node_tree else None
            if not b: continue
            for name, value in (('Metallic', 0.0), ('Roughness', 0.9)):
                for l in list(b.inputs[name].links): m.node_tree.links.remove(l)
                b.inputs[name].default_value = value
    out = []
    for i, o in enumerate(meshes):
        if len(o.data.polygons) > faces:
            mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = faces / len(o.data.polygons)
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=mod.name)
        o.name = f'scan_{name}{i if len(meshes) > 1 else ""}'
        out.append(o)
    for o in scene.objects: o.select_set(False)
    return out
def bounds(o):
    co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    m = np.array(o.matrix_world); co = co @ m[:3, :3].T + m[:3, 3]
    return co
def stand(o, scale, turn, cx, cy, z0, sink=0.0, wall_y=None, pre=None, zmid=None):
    """Stands a scan (or the several parts of one, together) at its true size where it belongs. `pre`: how it is turned
    first, if it does not come upright. `zmid`: the height of its middle, for a thing that hangs on a wall."""
    group = list(o) if isinstance(o, (list, tuple)) else [o]
    first = Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(scale, 4) @ (pre if pre is not None else Matrix.Identity(4))
    for g in group: g.matrix_world = first
    bpy.context.view_layer.update()
    co = np.concatenate([bounds(g) for g in group]); lo, hi = co.min(axis=0), co.max(axis=0)
    ty = (wall_y - float(np.median(co[:, 1]))) if wall_y is not None else cy - (lo[1] + hi[1]) / 2
    tz = (zmid - (lo[2] + hi[2]) / 2) if zmid is not None else z0 - lo[2] - sink
    move = Matrix.Translation((cx - (lo[0] + hi[0]) / 2, ty, tz))
    for o in group:
        o.matrix_world = move @ o.matrix_world
        for ob in scene.objects: ob.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.select_set(False)
        for ca in list(o.data.color_attributes): o.data.color_attributes.remove(ca)
        o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.render_color_index = 0; o.data.color_attributes.active_color_index = 0
        # (scans come without shading of their own, as pictures: for the bake each is plain grey, and gets its picture back for the page)
        scan_mats[o.name] = [m for m in o.data.materials]
        o.data.materials.clear(); o.data.materials.append(white)
        scans.append(o); props.append((None, o))
    return move @ first      # (where each of its own points went: for whoever has to know where a part of it is)
[chair] = load_scan('eed814ac68534146982388dd1a603a06', 'furniture', 14000, 2048)
stand(chair, 0.42, 205, 18.2, -1.55, 0.0, 0.012)   # (at the far end under the gallery: it stood before the link's door)
[door] = load_scan('06b7fb820376456699ee6224b80a6f0c', 'doorwall', 14000, 2048)
stand(door, 0.92, 180, 17.3, 0, 0.0, 0.0, wall_y=-2.985)
for i, o in enumerate(load_scan('1a7f44f9202e42c9bb11d5a53eee441e', 'boards', 12000, 2048)):
    stand(o, 0.065, 90, 2.3, -3.25, 0.0, 0.03)      # (along the west wall: it lay across the room, between its doors)
chunks = load_scan('0d654a6e33624665ad20c5191f5d9d95', 'chunk', 1400, 1024)
co_all = np.concatenate([bounds(o) for o in chunks]); base = co_all.min(axis=0)
SPOTS = [(0, 8.3, 0.85, 0.9, 40), (1, 12.9, -0.8, 0.8, 200), (2, 16.4, 0.1, 1.0, 120), (3, 16.9, -2.75, 0.9, 300), (0, 10.6, -2.4, 1.1, 250), (2, 1.0, -0.85, 0.7, 10), (1, 16.9, 2.6, 0.6, 95), (3, 5.9, 0.9, 0.55, 160),
         (1, 11.7, -7.3, 0.8, 60), (3, 11.0, -5.65, 0.7, 130), (0, 16.4, -7.28, 0.9, 20), (2, -2.15, -0.3, 0.7, 300), (1, 8.65, -11.0, 0.9, 210), (3, 4.5, -8.02, 0.6, 75)]
SPOTS += [(0, 2.6, 1.9, 1.0, 70), (2, 11.9, 1.9, 0.9, 200), (1, 13.6, 2.7, 1.1, 30), (3, -0.25, 2.9, 0.8, 150), (0, 18.85, 4.0, 0.9, 260), (2, 7.75, 5.9, 0.7, 110)]   # the yard: at the foot of its walls, none in the open
for k, (which, x, y, sc, turn) in enumerate(SPOTS):
    src = chunks[which]; o = src.copy(); o.data = src.data.copy(); o.name = f'scan_chunk_{k}'; scene.collection.objects.link(o)
    stand(o, sc, turn, x, y, 0.0, 0.04)
for o in chunks: bpy.data.objects.remove(o, do_unlink=True)

# ---- what stands in the back wing (Sketchfab, CC BY: assets/CREDITS-scans.md) ----
# The ward: three iron beds with their heads to the window wall (one still made up), a drip stand, a stool, a bucket,
# and lockers between its doors. The chamber: the old fuse board and the switch that throws the power, a cylinder on
# its trolley. The back corridor: a wheelchair left against the wall.
def twin(objs, tag):
    out = []
    for src in objs:
        o = src.copy(); o.data = src.data.copy(); o.name = src.name + tag; scene.collection.objects.link(o); out.append(o)
    return out
def paint_out(objs, cx, cy, r, above):
    """A maker's mark on a scan is painted over with what is round it: every face within r of (cx, cy) that faces up
    and lies above `above`, in the scan's picture."""
    for o in objs:
        me = o.data; uv = me.uv_layers.active.data; img = None
        for m in me.materials:
            for nd in (m.node_tree.nodes if m and m.node_tree else []):
                if nd.type == 'TEX_IMAGE' and nd.image and nd.image.colorspace_settings.name == 'sRGB' and nd.outputs['Color'].links: img = nd.image   # (its colours)
        if img is None: log('no picture found on', o.name); continue
        W, H = img.size; px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
        inner, ring = [], []
        for f in me.polygons:
            if f.center.z < above or f.normal.z < 0.3: continue
            d = math.hypot(f.center.x - cx, f.center.y - cy)
            if d < r: inner.append(f)
            elif d < r * 1.7: ring.append(f)
        if not inner or not ring: continue
        cols = []
        for f in ring:
            u = sum((uv[l].uv for l in f.loop_indices), Vector((0, 0))) / f.loop_total
            cols.append(px[int((u.y % 1) * (H - 1)), int((u.x % 1) * (W - 1)), :3])
        col = np.median(np.array(cols), axis=0)
        for f in inner:
            pts = np.array([[uv[l].uv.x * W, uv[l].uv.y * H] for l in f.loop_indices])
            x0, y0 = np.floor(pts.min(axis=0)).astype(int) - 1; x1, y1 = np.ceil(pts.max(axis=0)).astype(int) + 1
            px[max(0, y0):min(H, y1), max(0, x0):min(W, x1), :3] = col
        img.pixels.foreach_set(px.ravel()); img.update()
        log('painted out a mark on', o.name, len(inner), 'faces')
# The yard: a concrete panel fence before each boundary wall, a burnt-out car against the north one, two drums by the
# shed, a heap of tyres in the corner north of the hall, a lump of old concrete.
stand(load_scan('7353556221504d4fbee635f9e80c552b', 'fence', 10000, 2048), 1.0, 0, 9.4, 8.36, 0.0)
stand(load_scan('ba665a1b019f411980f679448197fbd8', 'fence_east', 10000, 2048), 0.94, 90, 19.16, 7.13, 0.0)
wreck = load_scan('a588154a74a64bdd92024cbeee0aef43', 'wreck', 30000, 2048)
stand(wreck, 0.73, 83, 11.45, 7.25, 0.0, 0.02)
drum = load_scan('20f1ebee339a4b46b9e547782e2aaba9', 'drum', 6000, 1024)
stand(drum, 1.0, 40, 8.17, 4.45, 0.0)      # (at 7.8 the one that stands was a hand's breadth into the shed's corner)
stand(load_scan('3ee27bba4aa7400aac276fb07d47cb21', 'tyres', 9000, 2048), 0.75, 0, 17.1, 6.9, 0.0, 0.04)
stand(load_scan('7cc00f75d1574d34b22b6327b41a92f0', 'lump', 8000, 1024), 0.14, 90, -0.12, 5.4, 0.0, 0.02)
frame = load_scan('e83bf5904728474582265eab4566b85f', 'bedframe', 12000, 2048)
frame2 = twin(frame, '_b')
frame3 = twin(frame, '_stairs')
stand(frame, 0.85, 180, 3.1, -10.2, 0.0)
stand(frame2, 0.85, 174, 7.5, -10.15, 0.0)
stand(load_scan('3b2ccb0cc5fc4dda8c929300ccd3d49c', 'bed', 9000, 2048), 0.0088, 4, 5.2, -10.2, 0.0)
stand(load_scan('c581e147fad94beb8f333b57c24024e8', 'drip', 14000, 1024), 0.001, 30, 6.0, -10.95, 0.0)
stool = load_scan('b65f907196434f32b69df6c9359896e8', 'stool', 8000, 1024)
stand(stool, 1.0, 20, 4.15, -10.9, 0.0)
stand(load_scan('38b7db04e49e4cd996ab1e55b9af0b96', 'bucket', 6000, 1024), 0.012, 0, 6.55, -10.95, 0.0)
stand(load_scan('f2a7e2593f884ae4bb6aa59c575b2dc4', 'lockers', 8000, 2048), 1.0, 90, 2.19, -8.65, 0.0)
stand(load_scan('86e45b2370d547db959b95ed02f9dbf9', 'wheelchair', 40000, 2048), 0.36, 100, 12.6, -7.0, 0.0)
stand(load_scan('e7419671f8124cab870d7a1a4d68b180', 'cylinder', 16000, 1024), 0.85, 200, 13.25, -8.3, 0.0)
stand(load_scan('06a4e648e792439e96884eea643a2dca', 'fuseboard', 12000, 2048), 0.09, -90, 13.61, -10.2, 0.9)
# Ammunition (the game sells it: src/game.js, `ammo` in meta.json). A steel tin of it where someone last set one down,
# one beyond each of the three doors out of where you begin, and none where you begin: on the armchair's seat in the
# stair hall, on the stool in the ward, on the burnt-out car in the yard (the drum that still stands there has no top
# to it). ("Ammo Box", Poly Haven, CC0.)
def set_down(tin, on, turn, zlo, zhi, tag):
    """Sets a tin down on the flattest place of `on` that is between two heights; returns where the tin's middle is."""
    verts, polys = [], []
    for o in on:
        base = len(verts); verts += [Vector(c) for c in bounds(o).tolist()]
        polys += [tuple(base + i for i in f.vertices) for f in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys)
    co = np.array([tuple(v) for v in verts]); lo, hi = co.min(axis=0), co.max(axis=0)
    xs, ys = np.arange(lo[0], hi[0], 0.04), np.arange(lo[1], hi[1], 0.04)
    cells = {}
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            hit, n, _, _ = tree.ray_cast(Vector((float(x), float(y), float(hi[2]) + 0.5)), Vector((0, 0, -1)), 5)
            if hit is not None and zlo <= hit.z <= zhi and abs(n.z) > 0.85: cells[(i, j)] = hit.z
    best = None
    for (i, j), z in cells.items():
        level = [v for v in (cells.get((i + a, j + b)) for a in range(-3, 4) for b in range(-3, 4)) if v is not None and abs(v - z) < 0.025]
        if best is None or len(level) > best[0]: best = (len(level), float(xs[i]), float(ys[j]), float(max(level)))
    flat, x, y, z = best
    stand(tin, 1.0, turn, x, y, z - 0.003)
    log(f'ammunition, {tag}: set down at {x:.2f}, {y:.2f}, {z:.2f} m up (level over {flat} of 49 squares); it is', [o.name for o in tin])
    return {'at': to3d(x, y, z + 0.09)}
def load_made(path, name):
    """A made thing, not a scan: every part of it (its lid, its clasp, its handle: a scan's small parts are stray
    pieces and are dropped), joined into one."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    got = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in got if o.type == 'MESH']; others = [o for o in got if o.type != 'MESH']
    for o in scene.objects: o.select_set(False)
    for o in meshes:
        o.select_set(True)
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
    one = bpy.context.view_layer.objects.active
    for o in others: bpy.data.objects.remove(o, do_unlink=True)
    for m in one.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF') if m and m.node_tree else None
        if not b: continue
        for key, value in (('Metallic', 0.0), ('Roughness', 0.9)):
            for l in list(b.inputs[key].links): m.node_tree.links.remove(l)
            b.inputs[key].default_value = value
    one.name = f'scan_{name}'      # (the page looks for the tin by this name: the one it leaves on the floor is made from it)
    for o in scene.objects: o.select_set(False)
    log(f'{name}: {len(meshes)} parts as one, {len(one.data.polygons)} faces')
    return [one]
tin = load_made(os.path.join(ASSETS, 'models', 'ammoBox.glb'), 'ammo')
tin2 = twin(tin, '_b'); tin3 = twin(tin, '_c')
AMMO = [set_down(tin, [chair], 25, 0.25, 0.62, 'the hall'), set_down(tin2, stool, 70, 0.3, 0.8, 'the ward'), set_down(tin3, wreck, -35, 0.45, 0.95, 'the yard')]
# The pistol's improvements (the game sells them, each once: src/game.js, `crates` in meta.json). An army crate for
# each, shut and latched; the page throws its latches and lifts its lid when it is paid for, so its body, its lid and
# its latches are three things, and where the lid's hinge and the latches' are is told. They stand at the foot of a
# wall, a hand's breadth off it (the lid leans back past upright), clear of every door and out of the lanes: in the
# chamber under its window, in the west passage against its inner wall, and in the yard under the corridor's third
# window. ("Wooden Military Crate", Poly Haven, CC0.)
def load_parts(path, name):
    """A made thing whose parts move: each part by itself, [body, lid, latch]."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    got = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in got if o.type == 'MESH']; others = [o for o in got if o.type != 'MESH']
    for o in scene.objects: o.select_set(False)
    for o in meshes:
        o.select_set(True)
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in others: bpy.data.objects.remove(o, do_unlink=True)
    for m in {m for o in meshes for m in o.data.materials}:
        b = m.node_tree.nodes.get('Principled BSDF') if m and m.node_tree else None
        if not b: continue
        for key, value in (('Metallic', 0.0), ('Roughness', 0.9)):
            for l in list(b.inputs[key].links): m.node_tree.links.remove(l)
            b.inputs[key].default_value = value
    lid = next(o for o in meshes if o.name.endswith('_lid')); latch = next(o for o in meshes if o.name.endswith('_latch'))
    body = next(o for o in meshes if o is not lid and o is not latch)
    for o in scene.objects: o.select_set(False)
    log(f'{name}: {len(meshes)} parts, {sum(len(o.data.polygons) for o in meshes)} faces')
    return [body, lid, latch]
crate = load_parts(os.path.join(ASSETS, 'models', 'woodenMilitaryCrate.glb'), 'crate')
def crate_goods(M, what, k):
    """What a crate holds, on a tray near its top, where it is seen when the lid goes up (the designer, 2026-11-23: "it's
    weird to open a crate, see nothing there. I feel like first time players will think 'did i even get that
    upgrade'"). Told in the crate's own axes: x along it, its front toward -y, metres from the middle of its foot."""
    rng = random.Random(40 + k); T = 0.262
    tray = bmesh.new(); placed_box(tray, M, (-0.565, -0.2, T - 0.016), (0.565, 0.2, T), True)
    props.append(('planks', finish_turned(f'goods{k}_tray', tray, 1.0, 0.3)))
    made = {n: bmesh.new() for n in ('iron', 'carton', 'brass', 'canvas')}
    def at(x, y, turn, z=T): return M @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    if what == 'mag':
        # long magazines laid in a row on a cloth, the top round showing in each; and a carton of rounds for them
        placed_box(made['canvas'], at(-0.08, 0, 2), (-0.33, -0.16, 0), (0.33, 0.16, 0.006))
        for i in range(5):
            m = at(-0.32 + i * 0.12 + rng.uniform(-0.01, 0.01), rng.uniform(-0.015, 0.015), rng.uniform(-6, 6), T + 0.006)
            placed_box(made['iron'], m, (-0.017, -0.095, 0), (0.017, 0.095, 0.022))
            placed_box(made['iron'], m, (-0.021, -0.107, 0), (0.021, -0.092, 0.026))
            placed_box(made['brass'], m, (-0.006, 0.083, 0.022), (0.006, 0.097, 0.027))
        placed_box(made['carton'], at(0.42, 0.03, -8), (-0.06, -0.085, 0), (0.06, 0.085, 0.045))
    elif what == 'rounds':
        # cartons of the heavy rounds, stacked; one of them open, the rounds standing in it
        for x, y, z, t in ((-0.42, 0.075, 0, 3), (-0.42, -0.08, 0, -2), (-0.27, 0.075, 0, -4), (-0.27, -0.08, 0, 1), (-0.42, 0.0, 0.046, 5), (-0.27, 0.005, 0.046, -3), (0.36, 0.05, 0, 12)):
            placed_box(made['carton'], at(x, y, t, T + z), (-0.062, -0.07, 0), (0.062, 0.07, 0.045))
        m = at(0.06, -0.02, -5)
        placed_box(made['carton'], m, (-0.07, -0.085, 0), (0.07, 0.085, 0.012))
        for x0, x1 in ((-0.07, -0.066), (0.066, 0.07)): placed_box(made['carton'], m, (x0, -0.085, 0.012), (x1, 0.085, 0.034))
        for y0, y1 in ((-0.085, -0.081), (0.081, 0.085)): placed_box(made['carton'], m, (-0.066, y0, 0.012), (0.066, y1, 0.034))
        for i in range(5):
            for j in range(6): tube(made['brass'], 0.0055, 0.012, 0.04, m @ Matrix.Translation((-0.052 + i * 0.026, -0.065 + j * 0.026, 0)), 8)
    else:
        # the quick reload: a belt of pouches, a magazine standing ready in the mouth of each
        placed_box(made['canvas'], at(0, 0.0, 3), (-0.47, -0.028, 0), (0.47, 0.028, 0.006))
        for i in range(4):
            m = at(-0.3 + i * 0.2, rng.uniform(-0.012, 0.012), 3 + rng.uniform(-5, 5), T + 0.006)
            placed_box(made['canvas'], m, (-0.04, -0.06, 0), (0.04, 0.06, 0.036))
            placed_box(made['canvas'], m, (-0.043, -0.063, 0.036), (0.043, -0.005, 0.042))
            placed_box(made['iron'], m, (-0.016, 0.06, 0.007), (0.016, 0.098, 0.029))
            placed_box(made['brass'], m, (-0.006, 0.098, 0.012), (0.006, 0.104, 0.024))
    for n, bm in made.items():
        if bm.verts: props.append((n, finish_props(f'goods{k}_{n}', bm, 0.3, 0.3)))
        else: bm.free()
CRATES = []
# (which, where its middle is, which way its front faces (degrees: 0 is toward -y), what it holds)
for k, (parts, (cx, cy, turn, what)) in enumerate(zip((crate, twin(crate, '_b'), twin(crate, '_c')),
                                                    ((11.75, -8.16, 0, 'rounds'), (-0.76, -2.1, -90, 'reload'), (10.3, 1.91, 180, 'mag')))):
    for o, tail in zip(parts, ('', '_lid', '_latch')): o.name = f'scan_crate{k}{tail}'
    M = stand(parts, 1.0, turn, cx, cy, 0.0)
    # (as the crate comes: its lid's hinge runs along x at its back, 0.416 m up; its latches' along x at its front, 0.397 m up)
    hinge, catch, along = M @ Vector((0, 0.232, 0.416)), M @ Vector((0, -0.235, 0.397)), (M.to_3x3() @ Vector((1, 0, 0))).normalized()
    crate_goods(M, what, k)
    CRATES.append({'id': what, 'at': to3d(cx, cy, 0.3), 'lid': parts[1].name, 'latch': parts[2].name, 'hinge': to3d(*hinge), 'catch': to3d(*catch), 'axis': to3d(*along)})
    log(f'crate {k} ({what}) at {cx}, {cy}: hinge', [round(v, 2) for v in hinge], 'latches', [round(v, 2) for v in catch])
# The stairs are barricaded, by whoever was last down here, against what is above (the designer, 2026-11-21: "well placed and
# made, not like things just thrown in"). It stands on the flight itself, so the way to the yard door beside the foot of
# the stairs is clear: two banks of lockers dragged across the first two steps, one behind the other, each filling the
# flight from the wall to the railing; an iron bed frame stood on end against their backs, its legs to them and its foot
# on the steps above; and boards across the front, from the wall to the railing.
STAIR_Y = (1.78, 2.995)                                     # between the railing and the wall
bank = load_scan('f2a7e2593f884ae4bb6aa59c575b2dc4', 'stairbank', 8000, 2048)
bank2 = twin(bank, '_b')
BANK = (STAIR_Y[1] - STAIR_Y[0] - 0.012) / 1.368            # (as wide as the flight: a bank is 1.368 m as it comes)
stand(bank, BANK, -90, 15.6 + 0.152, sum(STAIR_Y) / 2, H)
stand(bank2, BANK, -90, 15.9 + 0.152, sum(STAIR_Y) / 2, 2 * H)
# (the bed: its length upward with its head uppermost, its legs toward the lockers, as low as the steps under it let it be)
UP = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
co = np.concatenate([bounds(o) for o in frame3]) @ (np.array(UP)[:3, :3] * 0.85).T
back = 15.9 + 0.152 + 0.296 * BANK / 0.875 / 2 + 0.012        # the rear bank's back
xs = co[:, 0] - co[:, 0].min() + back; zs = co[:, 2] - co[:, 2].min()
tread = H * np.clip(np.floor((xs - 15.6) / 0.3) + 1, 0, 8)
stand(frame3, 0.85, 0, back + (co[:, 0].max() - co[:, 0].min()) / 2, sum(STAIR_Y) / 2 + 0.02, float((tread - zs).max()) + 0.004, pre=UP)
bm = bmesh.new()
front = 15.6 + 0.152 - 0.296 * BANK / 0.875 / 2
for k, (z, tilt, L, out) in enumerate(((0.6, -4, 1.52, 0.014), (1.08, 5, 1.6, 0.014), (1.5, -6, 1.5, 0.014), (1.0, 44, 1.78, 0.04))):
    m = Matrix.Translation((front - out, sum(STAIR_Y) / 2 - 0.05, z)) @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'Y')
    placed_box(bm, m, (-L / 2, -0.012, -0.07), (L / 2, 0.012, 0.07), True)
props.append(('planks', finish_turned('stair_boards', bm, 1.5, 0.4)))
# (the switch was scanned lying on its back and askew: it is squared, stood up with ON uppermost, and hung on the wall)
switch = load_scan('288154df3ce548ccaad2f78b7e072d52', 'switch', 9000, 2048)
sw = np.concatenate([bounds(o) for o in switch]); sw_lo, sw_hi = sw.min(axis=0), sw.max(axis=0)
paint_out(switch, float(sw_lo[0] + sw_hi[0]) / 2 + 0.012, float(sw_lo[1] + sw_hi[1]) / 2 + 0.003, 0.021, float(sw_lo[2]) + 0.06)
stand(switch, 1.0, -90, 13.73, -9.0, 0.0, pre=Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(60.3), 4, 'Z'), zmid=1.35)
# The power is thrown by hand, and seen to be (the designer, 2026-11-23: "I'd love if we could actually see the switch
# happening from off to on"). The scanned box has a red bail over its ON end. That is taken off the scan and made
# again as a thing by itself (`power_lever`), hung on a pin through its two ends, for the page to swing: down round
# OFF until the power is thrown, then out, over and up round ON (`power` in meta.json says where the pin is).
WALL_X = 13.8                                     # the chamber's east wall, which the box hangs on
PIN = (WALL_X - 0.138, -8.998, 1.365); SPAN = 0.068; REACH = 0.14      # the pin's middle; half the bail's width; its length
for o in switch:
    bm = bmesh.new(); bm.from_mesh(o.data)
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        # (what stands more than a few millimetres proud of the box's face, round its upper half; not the rocker in the middle)
        if WALL_X - c.x > 0.114 and 1.335 < c.z < 1.56 and abs(c.y + 9.0) < 0.09 and not (-9.056 < c.y < -8.948 and c.z < 1.455): gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(o.data); bm.free(); o.data.update()
    log('switch: the bail taken off', o.name, len(gone), 'faces')
bm = bmesh.new()
ya, yb, zt, rc = PIN[1] - SPAN, PIN[1] + SPAN, PIN[2] + REACH, 0.02
pts = [(PIN[0], ya, PIN[2]), (PIN[0], ya, zt - rc)]
pts += [(PIN[0], ya + rc * (1 - math.cos(math.radians(15 * k))), zt - rc + rc * math.sin(math.radians(15 * k))) for k in range(1, 6)]
pts += [(PIN[0], ya + rc, zt), (PIN[0], yb - rc, zt)]
pts += [(PIN[0], yb - rc + rc * math.sin(math.radians(15 * k)), zt - rc * (1 - math.cos(math.radians(15 * k)))) for k in range(1, 6)]
pts += [(PIN[0], yb, zt - rc), (PIN[0], yb, PIN[2])]
sweep(bm, pts, 0.0065, 10)
props.append(('leverred', finish_props('power_lever', bm, 0.5, 0.05)))
bm = bmesh.new(); I4 = Matrix.Identity(4)
placed_box(bm, I4, (WALL_X - 0.100, -9.085, 1.33), (WALL_X - 0.088, -8.915, 1.54))                    # dark behind where the bail was cut away
for y in (ya, yb): placed_box(bm, I4, (WALL_X - 0.147, y - 0.01, PIN[2] - 0.012), (WALL_X - 0.104, y + 0.01, PIN[2] + 0.012))   # the lugs its pin runs through
props.append(('iron', finish_props('power_seat', bm, 0.6, 0.4)))
LEVER = {'lever': 'power_lever', 'pin': [round(PIN[0], 3), round(PIN[2], 3), round(-PIN[1], 3)], 'axis': [0, 0, 1]}

# Megascans (megascans/, Fab Standard License): rubble as it really lies. A wall pile has its straight edge on its own
# y = 0 and spreads toward -y; the corner pile fills the angle between a wall at its x = 0 and a wall at its y = 0; the
# rest stand free. Copies of one scan are joined into one mesh, so each scan costs one bake and one draw.
MS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'megascans')
def megascan(rel, name, faces):
    [o] = load_scan(os.path.abspath(os.path.join(MS, rel)), name, faces, 2048)
    for m in o.data.materials:
        nt = m.node_tree
        for nd in list(nt.nodes):
            if nd.type == 'GROUP': nt.nodes.remove(nd)                       # (its occlusion map: not used here)
            elif nd.type == 'NORMAL_MAP':
                for l in nd.inputs['Color'].links:
                    img = getattr(l.from_node, 'image', None)
                    if img and img.size[0] > 1024: img.scale(1024, 1024)
    return o
def megascan_fbx(rel, name, faces, base):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.abspath(os.path.join(MS, rel)))
    got = [x for x in bpy.data.objects if x not in before]
    [o] = [x for x in got if x.type == 'MESH']
    for ob in scene.objects: ob.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for x in got:
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = faces / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier=mod.name)
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.9
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(os.path.join(MS, base))); t.image.scale(1024, 1024)
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    o.data.materials.clear(); o.data.materials.append(m)
    o.name = f'scan_{name}'; o.select_set(False)
    return o
SRC = {
    'BC': megascan('rubble_pile_brick_corner_02_mid.glb', 'ms_src_bc', 3500),
    'BM': megascan('unpacked/rubble_pile_brick_m_02_gltf_mid/Industrial_AbandonedFactory_Rubble_Pile_Brick_M_02_xetqbh3_Mid.gltf', 'ms_src_bm', 3800),
    'PC': megascan('rubble_pile_plaster_corner_02_mid.glb', 'ms_src_pc', 5200),
    'Q': megascan('rubble_pile_plaster_corner_03_mid.glb', 'ms_src_q', 2600),
    'PL': megascan('rubble_pile_plaster_l_02_mid.glb', 'ms_src_pl', 3600),
    'S5': megascan('scatter_rubble_plaster_s_05_mid.glb', 'ms_src_s5', 320),
    'S8': megascan('unpacked/scatter_rubble_plaster_m_08_gltf_mid/Industrial_AbandonedFactory_Scatter_Rubble_Plaster_M_08_xkjgfb3_Mid.gltf', 'ms_src_s8', 380),
    'BD': megascan_fbx('unpacked/brick_debris_tfcnacapa_fbx_mid/Brick_Debris_tfcnacapa_Mid.fbx', 'ms_src_bd', 260, 'unpacked/brick_debris_tfcnacapa_fbx_mid/Brick_Debris_tfcnacapa_Mid_2K_BaseColor.jpg'),
}
made = {}
def put(key, matrix):
    src = SRC[key]; o = src.copy(); o.data = src.data.copy(); scene.collection.objects.link(o); o.matrix_world = matrix
    made.setdefault(key, []).append(o)
TURN = {('x', 1): 180, ('x', -1): 0, ('y', 1): 90, ('y', -1): -90}        # a wall pile's -y is turned to look out of its wall
WALL_PILES = [  # wall, along it, which scan, how much larger, the floor it lies on
    ('cS', 1.3, 'BM', 1.0, 0), ('cS', 6.4, 'PC', 1.0, 0), ('cS', 10.6, 'BC', 1.0, 0), ('cS', 12.7, 'PC', 0.75, 0),
    ('cN', 4.9, 'BC', 0.85, 0), ('cN', 8.5, 'BM', 0.7, 0), ('cN', 12.7, 'PC', 0.85, 0),
    ('aS', 5.2, 'PC', 0.9, 0), ('aN', 5.2, 'BC', 0.8, 0),
    ('bS', 8.0, 'PC', 1.0, 0), ('bE', -3.0, 'BC', 1.0, 0), ('bN', 10.6, 'BM', 0.8, 0),
    ('wE', -1.3, 'PC', 0.85, 0),
    ('wW', 1.9, 'BC', 0.8, 3.2),
    # the back wing
    ('kN', 1.6, 'BM', 0.9, 0), ('kN', 6.9, 'PC', 1.0, 0), ('kN', 12.3, 'BC', 0.9, 0), ('kN', 17.6, 'PC', 0.85, 0),
    ('kS', 5.8, 'BC', 0.9, 0), ('kS', 9.5, 'BM', 0.7, 0), ('kS', 13.9, 'BC', 0.8, 0),
    ('pW', -4.4, 'BC', 1.0, 0), ('pW', 0.3, 'PC', 0.8, 0), ('pE', -3.4, 'BM', 0.8, 0),
    
    ('hS', 11.8, 'PC', 1.0, 0), ('hE', -9.4, 'PC', 0.8, 0)]
brick_at = []
WALL_PILES += [('yS', 8.5, 'BC', 0.9, 0), ('yS', 12.5, 'PC', 0.9, 0), ('yN', 2.2, 'PC', 0.8, 0), ('yN', 14.2, 'BC', 0.9, 0), ('yH', 17.9, 'BM', 0.8, 0)]   # the yard: none in the lanes round the shed
for wall, along, key, sc, z in WALL_PILES:
    axis, fixed, sign = WALLS[wall]
    p = Vector((along, fixed, z)) if axis == 'x' else Vector((fixed, along, z))
    put(key, Matrix.Translation(p - Vector((0, 0, 0.012))) @ Matrix.Rotation(math.radians(TURN[(axis, sign)]), 4, 'Z') @ Matrix.Scale(sc, 4))
    if key in ('BC', 'BM'): brick_at.append((p, Vector((0, sign, 0)) if axis == 'x' else Vector((sign, 0, 0)), sc))
CORNERS = [  # the corner, the turn that fits it, how much larger, its floor
    (0, -1.2, 90, 0.8, 0), (14, -1.2, 180, 0.7, 0), (14, 1.2, -90, 0.7, 0),
    (1.5, -5, 90, 1.5, 0), (6, -5, 180, 0.8, 0), (6, -1.5, -90, 0.6, 0), (1.5, -1.5, 0, 0.7, 0),
    (7, -4.5, 90, 0.7, 0), (11.5, -4.5, 180, 1.6, 0), (11.5, -1.5, -90, 1.1, 0), (7, -1.5, 0, 0.6, 0),
    (19.3, -3, 180, 1.2, 0), (19.3, 3, -90, 1.2, 0),
    (14.3, -3, 90, 1.0, 3.2), (19.3, -3, 180, 0.9, 3.2), (14.3, 3, 0, 0.9, 3.2),
    # the back wing
    (19.3, -7.5, 180, 1.2, 0), (19.3, -5.3, -90, 1.0, 0), (-2.6, -7.5, 90, 1.3, 0), (-2.6, 1.2, 0, 1.1, 0), (-0.4, 1.2, -90, 0.9, 0),
    (2.0, -11.3, 90, 1.4, 0), (9.5, -7.8, -90, 0.55, 0), (2.0, -7.8, 0, 0.6, 0),
    (9.8, -11.3, 90, 1.0, 0), (13.8, -11.3, 180, 1.3, 0), (13.8, -7.8, -90, 0.9, 0), (9.8, -7.8, 0, 0.8, 0)]
CORNERS += [(-0.6, 8.25, 0, 1.4, 0)]      # the yard's north-west corner (the other is by its door)
for x, y, turn, sc, z in CORNERS:
    put('Q', Matrix.Translation((x, y, z - 0.004)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(sc, 4))
for x, y, turn, sc, z in ((11.0, -3.9, 110, 0.9, 0), (14.95, -1.2, 10, 0.5, 3.2), (-2.2, -4.3, 15, 0.7, 0)):      # (those that lay in a way through, or under a bed, are gone)
    put('PL', Matrix.Translation((x, y, z - 0.01)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(sc, 4))
# loose pieces: bricks spilt from the brick piles, and bits of plaster moulding along the walls
ms_rng = random.Random(9)
def loose(key, x, y, top, lift):
    hit, n, _, _ = floor_tree.ray_cast(Vector((x, y, top)), Vector((0, 0, -1)), 3.5)
    if hit is None or n.z < 0.7: return
    sc = ms_rng.uniform(0.8, 1.35)
    put(key, Matrix.Translation((x, y, hit.z + lift * sc)) @ Matrix.Rotation(ms_rng.uniform(0, 6.283), 4, 'Z') @ Matrix.Rotation(ms_rng.uniform(-0.3, 0.3), 4, 'X') @ Matrix.Rotation(ms_rng.uniform(-0.3, 0.3), 4, 'Y') @ Matrix.Scale(sc, 4))
for p, n, sc in brick_at:
    t = Vector((-n.y, n.x, 0))
    for _ in range(9):
        q = p + n * (0.25 + abs(ms_rng.gauss(0, 0.5))) * sc + t * ms_rng.gauss(0, 0.6) * sc
        loose('BD', q.x, q.y, p.z + 1.0, 0.026)
# (bricks out of the wall that was broken through: spilt into both rooms and lying in the hole)
for _ in range(46):
    loose('BD', 6.5 + ms_rng.gauss(0, 0.95), -3.1 + ms_rng.gauss(0, 0.55), 1.6, 0.026)
for (lo, hi, top, count, least) in GRIT:
    for _ in range(max(2, count // 110)):
        u, v = ms_rng.random(), ms_rng.random() ** 2.4 * 0.5
        if ms_rng.random() < 0.5: v = 1 - v
        if ms_rng.random() < 0.3: u, v = v, u
        loose(ms_rng.choice(('S5', 'S8', 'BD')), lo[0] + (hi[0] - lo[0]) * u, lo[1] + (hi[1] - lo[1]) * v, top, 0.004)
for key, obs in made.items():
    for ob in scene.objects: ob.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = obs[0]; o.name = f'scan_ms_{key}'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.select_set(False)
    for ca in list(o.data.color_attributes): o.data.color_attributes.remove(ca)
    o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.render_color_index = 0; o.data.color_attributes.active_color_index = 0
    scan_mats[o.name] = [m for m in o.data.materials]
    o.data.materials.clear(); o.data.materials.append(white)
    scans.append(o); props.append((None, o))
for o in SRC.values(): bpy.data.objects.remove(o, do_unlink=True)
log('scans in:', {o.name: len(o.data.polygons) for o in scans})

# ---------------------------------------------------------------------------------------------------------------
# Targets: a course of steel set up in the building (one CC BY set, see CREDITS). The page shows it only in its course
# mode, so the place is baked without it and the course is lit afterwards by the place. Whatever a shot is
# counted on is a piece of its own: a plate bolted to its post, a sheet of cardboard, and the parts that move when
# hit (a gong on its chains, a popper and the plates of a rack, which fall back about their hinges).
TSET = os.path.join(SCANS, 'ba8282fc05e044a187f556ef14c3ee26', 'scene.gltf')
tgts = []; tgt_mats = {}; target_meta = []; tgt_late = []
if os.path.exists(TSET) and '--no-targets' not in sys.argv:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=TSET)
    bpy.context.view_layer.update()
    got = [o for o in bpy.data.objects if o not in before]
    for o in scene.objects: o.select_set(False)
    for o in got:
        if o.type != 'MESH': continue
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    tsrc = {}
    for o in got:
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
        else:
            o.select_set(False); tsrc[o.name.split('_TargetSet')[0]] = o
            if 'custom_normal' in o.data.attributes: o.data.attributes.remove(o.data.attributes['custom_normal'])
    for m in {m for o in tsrc.values() for m in o.data.materials if m and m.node_tree}:
        bs = m.node_tree.nodes.get('Principled BSDF')
        if not bs: continue
        for name, value in (('Metallic', 0.0), ('Roughness', 0.9)):
            for l in list(bs.inputs[name].links): m.node_tree.links.remove(l)
            bs.inputs[name].default_value = value
        for nd in m.node_tree.nodes:
            if nd.type == 'NORMAL_MAP':
                for l in nd.inputs['Color'].links:
                    img = getattr(l.from_node, 'image', None)
                    if img and img.size[0] > 2048: img.scale(2048, 2048)

    def islands(bm):
        seen = set(); out = []
        for v in bm.verts:
            if v.index in seen: continue
            stack = [v]; seen.add(v.index); vs = []
            while stack:
                a = stack.pop(); vs.append(a)
                for e in a.link_edges:
                    c = e.other_vert(a)
                    if c.index not in seen: seen.add(c.index); stack.append(c)
            out.append(vs)
        return out
    def part(o, pick, name):
        """A copy of a mesh keeping only the loose parts that pick(lo, hi) says yes to."""
        c = o.copy(); c.data = o.data.copy(); c.name = name; scene.collection.objects.link(c)
        bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.index_update()
        drop = []
        for vs in islands(bm):
            lo = Vector((min(v.co.x for v in vs), min(v.co.y for v in vs), min(v.co.z for v in vs)))
            hi = Vector((max(v.co.x for v in vs), max(v.co.y for v in vs), max(v.co.z for v in vs)))
            if not pick(lo, hi): drop += vs
        bmesh.ops.delete(bm, geom=drop, context='VERTS')
        bm.to_mesh(c.data); bm.free()
        return c
    # (a plate or a sheet of cardboard: a hand or more wide and high, and thin, though a plate may be hung leaning)
    sheet_like = lambda lo, hi: hi.y - lo.y < 0.2 and hi.x - lo.x > 0.15 and hi.z - lo.z > 0.15
    for key in ('Steel66', 'Steel10Inch', 'PaperTarget'):
        tsrc[key + '/face'] = part(tsrc[key], sheet_like, key + '_face')
        tsrc[key + '/stand'] = part(tsrc[key], lambda lo, hi: not sheet_like(lo, hi), key + '_stand')
    # the gong, its chains and their hooks hang from the beam; the rest of that set is its timber frame, not used here
    hangs = lambda lo, hi: hi.z < 1.30 and lo.z > 0.05 and lo.x > -3.66 and hi.x < -2.61 and abs((lo.y + hi.y) / 2 - 0.31) < 0.07
    tsrc['Gong/swing'] = part(tsrc['GongTarget'], hangs, 'Gong_swing')
    log('target pieces:', {k: len(o.data.vertices) for k, o in tsrc.items() if '/' in k})
    def span(objs):
        co = np.concatenate([bounds(o) for o in objs]); return co.min(axis=0), co.max(axis=0)
    rack_plates = [f'PlateRack_Plate_{i:02d}' for i in range(1, 7)]
    KINDS = {   # what stands still, what a hit is counted on (and how it answers), which way the set's own model faces
        'steel66': dict(still=['Steel66/stand'], face=[('Steel66/face', 'plate', None)], front=90),
        'steel10': dict(still=['Steel10Inch/stand'], face=[('Steel10Inch/face', 'plate', None)], front=90),
        'paper': dict(still=['PaperTarget/stand'], face=[('PaperTarget/face', 'paper', None)], front=90),
        'popper': dict(still=['Popper_Stand'], face=[('Popper_Target', 'fall', (None, 2.364, 0.108, 100))], front=90),
        'rack': dict(still=['PlateRack_Stand', 'PlateRack_ResetArm'], face=[(p, 'fall', (None, 0.262, 1.19, 84)) for p in rack_plates], front=-90),
        'gong': dict(still=[], face=[('Gong/swing', 'swing', (-3.137, 0.31, 1.29, 0))], front=90, hung=True),
    }
    TARGETS = [  # kind, x, y, the floor it stands on (a gong: the ceiling it hangs from), the way it looks (degrees from +x), how much larger
        ('steel10', 3.4, 0.75, 0.0, 197, 1.0), ('steel10', 7.2, 0.8, 0.0, 186, 1.0), ('steel10', 10.6, 0.5, 0.0, 178, 1.0),
        ('steel10', 18.7, -0.15, 0.0, 180, 1.0),
        ('steel10', 5.2, -4.3, 0.0, 118, 1.0),
        ('popper', 7.9, -2.55, 0.0, 40, 1.0), ('steel10', 10.9, -2.45, 0.0, 152, 1.0),
        ('popper', 18.6, -2.55, 0.0, 146, 1.0), ('gong', 18.3, -1.82, 3.0, 152, 0.75),
        ('steel10', 18.9, 2.6, 1.6, 200, 1.0),
        ('rack', 17.45, -2.42, 3.2, 90, 1.0), ('steel10', 16.6, 0.95, 0.0, 198, 1.0),
    ]
    to3 = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
    stands = []; fence = bmesh.new(); up1 = Vector((0, 0, 1))
    def finish(o, name):
        o.name = name
        # long edges are cut, so the light baked on the corners has somewhere to change along a post or across a sheet
        bm = bmesh.new(); bm.from_mesh(o.data)
        for _ in range(4):
            long = [e for e in bm.edges if e.calc_length() > 0.11]
            if not long: break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bm.to_mesh(o.data); bm.free()
        for p in o.data.polygons: p.use_smooth = True
        o.data.set_sharp_from_angle(angle=math.radians(38))
        for ca in list(o.data.color_attributes): o.data.color_attributes.remove(ca)
        o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.render_color_index = 0; o.data.color_attributes.active_color_index = 0
        tgt_mats[o.name] = [m for m in o.data.materials]
        o.data.materials.clear(); o.data.materials.append(white)
        tgts.append(o); props.append((None, o)); tgt_late.append(o); o.hide_render = True
    for i, (kind, x, y, z, look, sc) in enumerate(TARGETS):
        K = KINDS[kind]
        turn = Matrix.Rotation(math.radians(look - K['front']), 4, 'Z')
        if K.get('hung'):
            px, py, pz, _ = K['face'][0][2]
            M = Matrix.Translation((x, y, z)) @ turn @ Matrix.Scale(sc, 4) @ Matrix.Translation((-px, -py, -pz))
        else:
            lo, hi = span([tsrc[n] for n in K['still']])
            M = Matrix.Translation((x, y, z)) @ turn @ Matrix.Scale(sc, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
            # what the walker cannot pass through: a little less than the stand's footprint, so its feet can be brushed
            c = [M @ Vector((cx, cy, 0)) for cx, cy in ((lo[0] + 0.1, lo[1] + 0.1), (hi[0] - 0.1, lo[1] + 0.1), (hi[0] - 0.1, hi[1] - 0.1), (lo[0] + 0.1, hi[1] - 0.1))]
            for a, b2 in zip(c, c[1:] + c[:1]):
                v = [fence.verts.new(p) for p in (a, b2, b2 + up1 * 1.2, a + up1 * 1.2)]
                fence.faces.new(v); fence.faces.new(list(reversed([fence.verts.new(q.co) for q in v])))
        for n in K['still']:
            o = tsrc[n].copy(); o.data = tsrc[n].data.copy(); scene.collection.objects.link(o); o.data.transform(M); stands.append(o)
        ahead = turn @ Vector((math.cos(math.radians(K['front'])), math.sin(math.radians(K['front'])), 0))      # toward whoever shoots at it
        axis = ahead.cross(up1)                                                                                  # a turn about this tips its top away from them
        entry = {'kind': kind, 'ahead': to3(ahead), 'axis': to3(axis), 'parts': []}
        for j, (n, role, hinge) in enumerate(K['face']):
            o = tsrc[n].copy(); o.data = tsrc[n].data.copy(); scene.collection.objects.link(o); o.data.transform(M)
            name = f'tgt_{i:02d}_{kind}_{j}'
            co = bounds(o); mid = (co.min(axis=0) + co.max(axis=0)) / 2
            info = {'node': name, 'role': role, 'mid': to3(mid), 'size': round(float(np.linalg.norm(co.max(axis=0) - co.min(axis=0))), 3)}
            if hinge:
                slo, shi = span([tsrc[n]])
                pivot = M @ Vector(((slo[0] + shi[0]) / 2 if hinge[0] is None else hinge[0], hinge[1], hinge[2]))
                o.data.transform(Matrix.Translation(-pivot)); o.location = pivot
                bpy.context.view_layer.update()
                info['pivot'] = to3(pivot); info['fall'] = hinge[3]
            finish(o, name)
            entry['parts'].append(info)
        if K.get('hung'):
            # what its hooks are screwed into: two small plates on the underside of the slab
            bm = bmesh.new()
            for hx in (-3.3655, -2.9085):
                p = M @ Vector((hx, 0.31, 1.29))
                add_box(bm, (p.x - 0.03, p.y - 0.03, z - 0.008), (p.x + 0.03, p.y + 0.03, z))
            anchors = finish_props('tgt_anchors', bm, 0.5)
            props.append(('bakelite', anchors)); tgt_late.append(anchors); anchors.hide_render = True
        entry['at'] = to3(Vector((x, y, z)))
        target_meta.append(entry)
    for ob in scene.objects: ob.select_set(False)
    for o in stands: o.select_set(True)
    bpy.context.view_layer.objects.active = stands[0]
    bpy.ops.object.join()
    stands[0].select_set(False)
    finish(stands[0], 'tgt_stands')
    blocks = mesh_obj('collide_targets', fence); blocks.hide_render = True
    for o in list(tsrc.values()): bpy.data.objects.remove(o, do_unlink=True)
    log('targets in:', len(TARGETS), 'with', sum(len(e['parts']) for e in target_meta), 'pieces to hit;', {o.name: len(o.data.polygons) for o in tgts})

# what is seen through the windows: the yard's ground and the building across it
bm = bmesh.new()
add_box(bm, (-20, 12.0, -0.5), (34, 20, 9.5))
for i in range(9):
    for z in (1.0, 4.2, 7.0):
        add_box(bm, (-16 + i * 5.2, 11.9, z), (-14.1 + i * 5.2, 12.1, z + 1.7))
facade = finish_props('facade', bm, 3.5, 1.6)
props.append(('facade', facade))
ground = box_obj('ground', (-60, -40, -0.6), (70, 60, -0.5))
gm = bpy.data.materials.new('ground'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.19, 0.16, 1)
ground.data.materials.append(gm)
dark = bpy.data.materials.new('glassdark'); dark.use_nodes = True
dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.035, 0.04, 1)

for mat, ob in props:
    if mat: ob.data.materials.append(MAT[mat])
    for p in ob.data.polygons: p.use_smooth = ob.name == 'pipes' or ob.name == 'power_lever' or ob.name.startswith('cables') or ob.name.startswith('scan_') or ob.name.startswith('lamp') or ob.name.startswith('tgt_0') or ob.name.startswith('tgt_1') or ob.name == 'tgt_stands'
log('dressing:', {ob.name: len(ob.data.polygons) for _, ob in props})

# ---------------------------------------------------------------------------------------------------------------
# light: a low sun on the yard side and an even sky
SUN_TO = (Vector((0.2, 0.66, 0.72)) if NIGHT else Vector((0.42, 0.62, 0.66))).normalized()           # toward the sun (the moon stands higher)
sun_data = bpy.data.lights.new('sun', 'SUN'); sun_data.energy = 6.0 * DIM * (2.6 if NIGHT else 1.0); sun_data.angle = math.radians(0.7); sun_data.color = (0.62, 0.78, 1.0) if NIGHT else (1.0, 0.93, 0.82)
sun = bpy.data.objects.new('sun', sun_data); scene.collection.objects.link(sun)
sun.rotation_euler = (-SUN_TO).to_track_quat('-Z', 'Y').to_euler()
world = bpy.data.worlds.new('sky'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']
SKY = (0.3, 0.45, 1.0) if NIGHT else (0.62, 0.76, 1.0)
SKY_STRENGTH = 0.035 if NIGHT else 1.15
bg.inputs['Color'].default_value = (*SKY, 1); bg.inputs['Strength'].default_value = SKY_STRENGTH

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind; prefs.get_devices()
        for d in prefs.devices: d.use = d.type != 'CPU'
        if any(d.use for d in prefs.devices): break
    except Exception as e: log('no', kind, e)
scene.cycles.device = 'GPU'
log('devices:', [(d.name, d.type) for d in prefs.devices if d.use])
scene.cycles.max_bounces = 10; scene.cycles.diffuse_bounces = 8
scene.cycles.use_denoising = True
scene.render.bake.margin = 6
scene.render.bake.use_clear = True

def bake_shell(name, size, samples, kind, margin=6):
    direct_only_sun = kind == 'sun'
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    for m in shell.data.materials:
        n = m.node_tree.nodes['BAKE']; n.image = img
        for x in m.node_tree.nodes: x.select = False
        n.select = True; m.node_tree.nodes.active = n
    shell.data.uv_layers.active = shell.data.uv_layers['lm']
    bg.inputs['Strength'].default_value = 0.0 if direct_only_sun else SKY_STRENGTH
    scene.cycles.samples = samples
    scene.render.bake.target = 'IMAGE_TEXTURES'
    for o in scene.objects: o.select_set(False)
    shell.select_set(True); bpy.context.view_layer.objects.active = shell
    if kind == 'ao':
        # (only the building counts: a pebble is not a corner, and each one left a ring of dirt round itself on the floor)
        shown = [o for _, o in props if not o.hide_render]
        for o in shown: o.hide_render = True
        world.light_settings.distance = 1.0
        bpy.ops.object.bake(type='AO', margin=margin, use_clear=True)
        for o in shown: o.hide_render = False
    else:
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT'} if kind == 'sun' else {'COLOR'} if kind == 'mask' else {'DIRECT', 'INDIRECT'}, margin=margin, use_clear=True)
    a = np.empty(size * size * 4, dtype=np.float32); img.pixels.foreach_get(a)
    shell.select_set(False)
    return a.reshape(size, size, 4)[:, :, :3]

# (the maps grow with the place, so that a texel stays the size of wall it was: about two centimetres of the bounce map
# when the shell was 672 square metres)
GROWN = math.sqrt(area / 672.0)
ALL_SIZE = int(round((1024 if QUICK else 2048) * GROWN / 8)) * 8
SUN_SIZE = ALL_SIZE * 2
log('maps:', SUN_SIZE, 'and', ALL_SIZE, 'for', round(area), 'm2')
sun_px = bake_shell('sun', SUN_SIZE, 24 if QUICK else 96, 'sun'); log('sun baked')
all_px = bake_shell('all', ALL_SIZE, 96 if QUICK else 4096, 'all', 0); log('all light baked')
# which texels of the map are wall at all (its colour is never black there)
covered = (bake_shell('mask', ALL_SIZE, 1, 'mask', 0).max(axis=2) > 0).astype(np.float32); log('mask baked')

k = SUN_SIZE // ALL_SIZE
sun_small = sun_px.reshape(ALL_SIZE, k, ALL_SIZE, k, 3).mean(axis=(1, 3))
bounce = np.clip(all_px - sun_small, 0, None)
# fireflies out: nothing bounced is brighter than a few times the median of its neighbourhood would be; a plain cap does here
cap = float(np.percentile(bounce, 99.9)) * 2.0
bounce = np.minimum(bounce, cap)

# Light that has bounced its way into a dark room arrives by few paths, and the bake of it is speckled: every texel
# a third or more off its neighbours, and a texel is two centimetres of wall, so a dim wall looks made of little
# squares. Such light has no fine detail to lose. Each texel takes the average of the wall round it, over a hand's
# breadth where it is dim and hardly at all where it is bright; never from another wall (the islands of the map
# stand further apart than the average reaches).
def spread(a, sigma):
    r = max(1, int(math.ceil(2 * sigma))); xs = np.arange(-r, r + 1); w = np.exp(-xs * xs / (2 * sigma * sigma)); w /= w.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * a.ndim; pad[axis] = (r, r)
        p = np.pad(a, pad); out = np.zeros_like(a)
        for i, wi in enumerate(w):
            sl = [slice(None)] * a.ndim; sl[axis] = slice(i, i + a.shape[axis]); out += wi * p[tuple(sl)]
        a = out
    return a
def even(b, sigma):
    return spread(b * covered[:, :, None], sigma) / np.maximum(spread(covered, sigma), 1e-4)[:, :, None]
S = ALL_SIZE / (2048 * GROWN)      # (1 at full size, a half in a quick draft: what the widths below are told in)
fine, wide = even(bounce, 1.2 * S), even(bounce, 6.0 * S)
dim = np.clip((np.log10(np.maximum(wide.mean(axis=2) / DIM, 1e-6)) + 2.3) / 1.6, 0, 1)[:, :, None]     # 0 below 0.005 of light, 1 above 0.2
noisy = float(np.median(np.abs(bounce - wide)[covered > 0] / np.maximum(wide[covered > 0], 1e-5)))
bounce = wide * (1 - dim) + fine * dim
log('bounce evened; a texel was typically', round(100 * noisy), '% off the wall round it')
# How shut in each bit of wall is by what stands within a metre of it: the corners, the foot of the walls, the lee
# of the steps. Dirt lodges there (the page darkens those places, and lays grit in them on the floors).
ao = even(bake_shell('ao', ALL_SIZE, 16 if QUICK else 128, 'ao', 0)[:, :, :1], 1.5 * S); log('corners baked')
B = 2
bh = bounce.reshape(ALL_SIZE // B, B, ALL_SIZE // B, B, 3).mean(axis=(1, 3))
sun_lum = sun_px.max(axis=2)
sun_scale = float(np.percentile(sun_lum, 99.95))
sun_colour = [float(x) for x in (sun_px.reshape(-1, 3)[sun_lum.reshape(-1) > sun_scale * 0.5].mean(axis=0) / sun_scale)]

import struct, zlib
def write_png(name, arr):
    """8 bit PNG, grey or RGB, from a float array in 0..1 whose row 0 is the bottom (as Blender keeps images)."""
    a8 = (np.clip(arr[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w = a8.shape[:2]; ch = 1 if a8.ndim == 2 else 3
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a8.reshape(h, w * ch)], axis=1).tobytes()
    def chunk(tag, data): return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0 if ch == 1 else 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    open(os.path.join(OUT, name), 'wb').write(png)
write_png('sun.png', sun_lum / sun_scale)
# the bounced light as half floats, RGBA, top row first: the page makes a texture of it as it is
bh4 = np.ones((bh.shape[0], bh.shape[1], 4), dtype=np.float16); bh4[:, :, :3] = bh
bh4[:, :, 3] = ao.reshape(ALL_SIZE // B, B, ALL_SIZE // B, B).mean(axis=(1, 3))
bh4[::-1].tofile(os.path.join(OUT, 'bounce.f16'))
BOUNCE_SIZE = bh.shape[0]
# pictures of both, to look at
write_png('debug-sun.png', (sun_px / sun_scale)[::4, ::4] if SUN_SIZE >= 4000 else (sun_px / sun_scale)[::2, ::2])
write_png('debug-bounce.png', (bh / (bh + 0.08 * DIM)) ** 0.5)
log('lightmaps written; sun scale', round(sun_scale, 3), 'bounce cap', round(cap, 3), 'median bounce', float(np.median(bounce)))

# the dressing's light, per vertex
bg.inputs['Strength'].default_value = SKY_STRENGTH
scene.cycles.samples = 48 if QUICK else 768
scene.cycles.sample_clamp_indirect = 4.0 * DIM      # (one stray bright path on one vertex is a white spark on a dark wall)
scene.render.bake.target = 'VERTEX_COLORS'
vmax = 0.0
def light_corners(ob):
    global vmax
    for o in scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    ob.data.color_attributes.active_color = ob.data.color_attributes['Col']
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    n = len(ob.data.vertices); a = np.empty(n * 4, dtype=np.float32)
    ob.data.color_attributes['Col'].data.foreach_get('color', a)
    return float(np.percentile(a.reshape(n, 4)[:, :3], 99.9))
for _, ob in props:
    if ob not in tgt_late: vmax = max(vmax, light_corners(ob))
# (the course last, shown only now: it is lit by the place, and the place has not seen it)
for ob in tgt_late: ob.hide_render = False
for ob in tgt_late: light_corners(ob)
# a scan's light is baked on a mesh cut down unevenly, and comes out mottled: each vertex is evened with its neighbours
for _, o in props:
    n = len(o.data.vertices); a = np.empty(n * 4, dtype=np.float32)
    col = o.data.color_attributes['Col']; col.data.foreach_get('color', a); a = a.reshape(n, 4)
    e = np.empty(len(o.data.edges) * 2, dtype=np.int32); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    if len(e):
        # no vertex is left several times brighter than the ones it is joined to
        acc = np.zeros_like(a); cnt = np.zeros(n, dtype=np.float32)
        np.add.at(acc, e[:, 0], a[e[:, 1]]); np.add.at(acc, e[:, 1], a[e[:, 0]]); np.add.at(cnt, e[:, 0], 1); np.add.at(cnt, e[:, 1], 1)
        near = acc / np.maximum(cnt, 1)[:, None]
        a[:, :3] = np.minimum(a[:, :3], near[:, :3] * 2.5 + 0.002 * DIM)
    for _ in range(4 if o in scans or o in tgts else 2):
        acc = a.copy(); cnt = np.ones(n, dtype=np.float32)
        np.add.at(acc, e[:, 0], a[e[:, 1]]); np.add.at(acc, e[:, 1], a[e[:, 0]])
        np.add.at(cnt, e[:, 0], 1); np.add.at(cnt, e[:, 1], 1)
        a = acc / cnt[:, None]
    col.data.foreach_set('color', a.reshape(-1))
VERT_SCALE = vmax
for _, ob in props:
    n = len(ob.data.vertices); a = np.empty(n * 4, dtype=np.float32)
    col = ob.data.color_attributes['Col']; col.data.foreach_get('color', a)
    a = a.reshape(n, 4); a[:, :3] = np.sqrt(np.clip(a[:, :3] / VERT_SCALE, 0, 1)); a[:, 3] = 1
    col.data.foreach_set('color', a.reshape(-1))
log('dressing lit; vertex scale', round(VERT_SCALE, 3))

# ---------------------------------------------------------------------------------------------------------------
# out
bpy.data.objects.remove(ground, do_unlink=True)
for o in scene.objects: o.select_set(o.type == 'MESH' and o not in scans and o not in tgts and o.name != 'outer')
kw = dict(filepath=os.path.join(OUT, 'scene.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
          export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='NONE', export_cameras=False, export_lights=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
except TypeError as e:
    log('exporter said', e, '- trying without the colour options'); bpy.ops.export_scene.gltf(**kw)
for o in scans:
    o.data.materials.clear()
    for m in scan_mats[o.name]: o.data.materials.append(m)
for o in scene.objects: o.select_set(o in scans)
kw2 = dict(kw, filepath=os.path.join(OUT, 'scans.glb'), export_materials='EXPORT', export_image_format='JPEG')
try:
    bpy.ops.export_scene.gltf(**kw2, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_jpeg_quality=82)
except TypeError as e:
    log('exporter said', e); bpy.ops.export_scene.gltf(**kw2, export_vertex_color='ACTIVE')
if tgts:
    for o in tgts:
        o.data.materials.clear()
        for m in tgt_mats[o.name]: o.data.materials.append(m)
    for o in scene.objects: o.select_set(o in tgts)
    kw3 = dict(kw, filepath=os.path.join(OUT, 'targets.glb'), export_materials='EXPORT', export_image_format='JPEG')
    try:
        bpy.ops.export_scene.gltf(**kw3, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_jpeg_quality=86)
    except TypeError as e:
        log('exporter said', e); bpy.ops.export_scene.gltf(**kw3, export_vertex_color='ACTIVE')
to3 = lambda v: [v[0], v[2], -v[1]]
json.dump({
    'sunDir': to3(SUN_TO), 'sunScale': sun_scale, 'sunColour': sun_colour, 'vertScale': VERT_SCALE, 'sky': [c * SKY_STRENGTH for c in SKY], 'night': NIGHT,
    'materials': {n: {'folder': MATS[n][0], 'stem': MATS[n][1], 'tile': MATS[n][2], 'tint': MATS[n][3]} for n in ORDER},
    'bounceSize': BOUNCE_SIZE, 'windows': [[0, -1.2, 2.5, 2.0, 4.2, 0.95, 2.55, 0, 14.3], [0, -1.2, 2.5, 5.6, 7.8, 0.95, 2.55, 0, 14.3], [0, -1.2, 2.5, 9.2, 11.4, 0.95, 2.55, 0, 14.3], [1, 19.3, 5.1, -2.7, -0.6, 2.5, 5.3, -3, 3], [0, -3.0, 6.1, 15.2, 17.2, 4.0, 5.6, 14.3, 19.3],
                                          [0, 7.5, 2.2, 15.0, 17.0, 0.95, 2.55, -2.6, 19.3], [0, 7.5, 2.2, -1.9, 0.3, 0.95, 2.55, -2.6, 19.3], [0, 11.3, 3.5, 3.6, 5.4, 1.0, 2.4, 2.0, 9.5],
                                          [0, 11.3, 3.5, 6.6, 8.4, 1.0, 2.4, 2.0, 9.5], [1, -2.6, 2.2, 1.4, 3.2, 0.95, 2.55, -1.2, 7.5]],   # the last two of each: the room the window lights, along its wall
    'start': to3((1.3, 0.1, 0)), 'startYaw': -90, 'quick': QUICK, 'targets': target_meta,
    # doors and shutters (rect: x from, x to, z from, z to on the page; hinges and `at` likewise), and where the power is thrown
    'doors': DOORS, 'power': {'at': to3d(13.55, -9.0, 1.3), **LEVER},
    # tins of ammunition (the middle of each)
    'ammo': AMMO,
    # crates of the pistol's improvements (the middle of each, its lid and latches by name, and the hinge of each)
    'crates': CRATES,
}, open(os.path.join(OUT, 'meta.json'), 'w'), indent=1)
log('done')
