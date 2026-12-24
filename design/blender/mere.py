"""Construit la silhouette de la mère et du bébé.

Corps : « Body Female - Realistic », Dan Ulrich, Blender Studio, CC0. Le reste est modélisé ici.
Usage : blender -b -P mere.py -- <dossier des sources> <mere.blend>
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector as V, Matrix, Quaternion

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
random.seed(3)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
with bpy.data.libraries.load(f'{src}/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend') as (_, lib):
    lib.objects = ['GEO-body_female_realistic']
body = lib.objects[0]
scene.collection.objects.link(body)
body.asset_clear()
body.modifiers.clear()
body.location = (0, 0, 0)

# Squelette simple
BONES = {
    'hips': (None, (0, .02, .86), (0, .01, 1.0)),
    'spine': ('hips', (0, .01, 1.0), (0, .0, 1.18)),
    'chest': ('spine', (0, .0, 1.18), (0, .02, 1.36)),
    'neck': ('chest', (0, .02, 1.36), (0, -.02, 1.46)),
    'head': ('neck', (0, -.02, 1.46), (0, -.03, 1.63)),
}
for s, n in ((1, 'L'), (-1, 'R')):
    BONES[f'clav.{n}'] = ('chest', (s * .03, .0, 1.33), (s * .165, .015, 1.325))
    BONES[f'arm.{n}'] = (f'clav.{n}', (s * .165, .015, 1.325), (s * .265, .035, 1.06))
    BONES[f'fore.{n}'] = (f'arm.{n}', (s * .265, .035, 1.06), (s * .375, -.03, .82))
    BONES[f'hand.{n}'] = (f'fore.{n}', (s * .375, -.03, .82), (s * .41, -.075, .70))
    BONES[f'thigh.{n}'] = ('hips', (s * .09, .01, .86), (s * .1, .0, .46))
    BONES[f'shin.{n}'] = (f'thigh.{n}', (s * .1, .0, .46), (s * .11, .04, .07))
    BONES[f'foot.{n}'] = (f'shin.{n}', (s * .11, .04, .07), (s * .13, -.1, .02))
arm_data = bpy.data.armatures.new('rig')
rig = bpy.data.objects.new('rig', arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, head, tail) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
body.select_set(True)
rig.select_set(True)
bpy.ops.object.parent_set(type='ARMATURE_AUTO')


def aim(name, direction, twist=0):
    """Oriente un os vers une direction, en gardant sa tête en place."""
    p = rig.pose.bones[name]
    bpy.context.view_layer.update()
    m = p.matrix.copy()
    q = (m.to_3x3() @ V((0, 1, 0))).rotation_difference(V(direction))
    r = Quaternion(V(direction).normalized(), twist) @ q @ m.to_quaternion()
    p.matrix = Matrix.LocRotScale(m.translation, r, None)
    bpy.context.view_layer.update()


def reach(name, target, twist=0):
    bpy.context.view_layer.update()
    aim(name, V(target) - rig.pose.bones[name].head, twist)


# Dos un peu voûté de fatigue, tête penchée vers le bébé
aim('spine', (0, -.03, 1))
aim('chest', (0, .1, 1))
aim('neck', (.02, -.55, 1))
aim('head', (.16, -.42, 1))
aim('clav.L', (.95, -.28, .02))
aim('clav.R', (-.95, -.28, -.04))
reach('arm.L', (.25, -.13, 1.06))
reach('fore.L', (.105, -.268, 1.165))
aim('hand.L', (-.62, .5, .45), -1.3)
reach('arm.R', (-.23, -.1, 1.03))
reach('fore.R', (-.01, -.27, .985))
aim('hand.R', (.96, .0, .12), .6)
aim('thigh.L', (.03, -.05, -1))
aim('shin.L', (.01, .1, -1))
aim('thigh.R', (-.03, .02, -1))

bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier=body.modifiers[0].name)
body.parent = None


def ball(name, loc, size, rot=(0, 0, 0), sub=4):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name, o.scale = name, size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


# Bébé dans son lange, tête contre l'épaule
ball('bebe_corps', (.035, -.2, 1.115), (.088, .08, .155), (.1, .1, 0))
ball('bebe_siege', (.03, -.205, 1.03), (.085, .092, .085))
ball('bebe_tete', (.075, -.188, 1.315), (.058, .066, .065), (.3, 0, 0))
ball('bebe_col', (.06, -.185, 1.255), (.056, .058, .04))

# Cheveux : calotte, chignon lâche, quelques mèches
head = rig.pose.bones['head']
hm = rig.matrix_world @ head.matrix
top = hm @ V((0, .085, 0))
face = (hm.to_3x3() @ V((0, 0, 1)))
if face.y > 0:
    face = -face
up = (hm.to_3x3() @ V((0, 1, 0))).normalized()
back = -face.normalized()
quat = hm.to_quaternion()
cap = ball('cheveux', top + back * .026 + up * .013, (.083, .1, .1), quat.to_euler())
bun = ball('chignon', top + back * .118 + up * .035, (.05, .046, .046))
for v in bun.data.vertices:
    v.co += (v.co - bun.data.vertices[0].co).normalized() * .004 * math.sin(v.co.z * 210 + v.co.x * 120)


def strand(points, r=.0016):
    c = bpy.data.curves.new('meche', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', r, 1
    s = c.splines.new('BEZIER')
    s.bezier_points.add(len(points) - 1)
    for p, co in zip(s.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = 'AUTO'
    s.bezier_points[-1].radius = .2
    scene.collection.objects.link(bpy.data.objects.new('meche', c))


for i in range(16):
    a = random.uniform(-1, 1)
    base = top + back * random.uniform(.05, .15) + up * random.uniform(-.05, .06) + V((a * .05, 0, 0))
    d = (back * random.uniform(.2, 1) + up * random.uniform(-1, .5)).normalized()
    strand([base, base + d * .025, base + d * .045 + V((0, 0, -random.uniform(.005, .03)))])
for s in (1, -1):
    base = top + V((s * .066, 0, 0)) - back * .02
    strand([base, base + V((s * .008, -.012, -.05)), base + V((s * .002, -.022, -.105))], .0025)


# Peignoir : enveloppe du corps, tranche par tranche, avec de l'ampleur et des plis
def hull(points):
    pts = sorted(set((round(p[0], 4), round(p[1], 4)) for p in points))
    def half(seq):
        h = []
        for p in seq:
            while len(h) > 1 and (h[-1][0]-h[-2][0])*(p[1]-h[-2][1]) - (h[-1][1]-h[-2][1])*(p[0]-h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]
    return half(pts) + half(pts[::-1])


weights = {g.index: g.name for g in body.vertex_groups}
trunk = []
for v in body.data.vertices:
    g = max(v.groups, key=lambda g: g.weight, default=None)
    n = weights[g.group] if g else ''
    if n.split('.')[0] in ('hips', 'spine', 'chest', 'thigh', 'shin', 'clav', 'neck'):
        trunk.append(v.co.copy())
N, rows, radii = 128, [], []
levels = [.2 + i * (1.405 - .2) / 64 for i in range(65)]
for z in levels:
    # Au-dessus des épaules, on suit seulement l'encolure
    ring = hull([(p.x, p.y) for p in trunk if abs(p.z - z) < .022 and (z < 1.3 or abs(p.x) < .17 - (z - 1.3) * 1.05)])
    cx, cy = 0, sum(p[1] for p in ring) / len(ring)
    row = []
    radii.append((cy, []))
    for k in range(N):
        t = 2 * math.pi * k / N
        dx, dy = math.cos(t), math.sin(t)
        r = max(p[0] * dx + (p[1] - cy) * dy for p in ring)
        radii[-1][1].append(r)
for k in range(N):
    # Le tissu tombe des omoplates aux hanches sans mouler la taille
    prof = [rr[k] for _, rr in radii]
    for i in range(len(prof)):
        best = prof[i]
        for a in range(0, i, 3):
            for b in range(i + 1, len(prof), 3):
                best = max(best, prof[a] + (prof[b] - prof[a]) * (i - a) / (b - a))
        radii[i][1][k] = prof[i] + (best - prof[i]) * .72
for i, z in enumerate(levels):
    cy, rr = radii[i]
    row = []
    for k in range(N):
        t = 2 * math.pi * k / N
        dx, dy = math.cos(t), math.sin(t)
        r = rr[k]
        low = max(0, min(1, (1.02 - z) / .8))
        waist = math.exp(-((z - 1.03) / .05) ** 2)
        r += .012 + .055 * low - .006 * waist
        r += low * (.013 * math.sin(9 * t + 1.3) + .008 * math.sin(17 * t + z * 3) + .004 * math.sin(31 * t))
        row.append((cx + r * dx, cy + r * dy + low * .012, z + .012 * low * math.sin(3 * t)))
    rows.append(row)
for _ in range(3):
    rows = [rows[0]] + [[tuple((a + 2 * b + c) / 4 for a, b, c in zip(rows[i-1][k], rows[i][k], rows[i+1][k])) for k in range(N)] for i in range(1, len(rows)-1)] + [rows[-1]]
mesh = bpy.data.meshes.new('peignoir')
mesh.from_pydata([p for row in rows for p in row], [], [(i*N+k, i*N+(k+1) % N, (i+1)*N+(k+1) % N, (i+1)*N+k) for i in range(len(rows)-1) for k in range(N)])
scene.collection.objects.link(bpy.data.objects.new('peignoir', mesh))


# Manches larges
def sleeve(a, b, c, r0, r1):
    pts = [a.lerp(b, t / 8) for t in range(9)] + [b.lerp(c, t / 8) for t in range(1, 9)]
    for i, p in enumerate(pts):
        f = i / (len(pts) - 1)
        ball('manche', p + V((0, 0, -.018 * f)), (r0 + (r1 - r0) * f,) * 2 + ((r0 + (r1 - r0) * f) * 1.15,), sub=3)


for n in 'LR':
    pb = rig.pose.bones
    e, w = pb[f'fore.{n}'].head.copy(), pb[f'fore.{n}'].tail.copy()
    sleeve(pb[f'arm.{n}'].head.copy(), e, e.lerp(w, .78), .062, .056)

bpy.data.objects.remove(rig)
# Un seul volume continu, comme un vrai tissu
objs = [o for o in scene.objects if o.name.startswith(('manche', 'peignoir'))]
bpy.ops.object.select_all(action='DESELECT')
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.join()
robe = bpy.context.object
robe.name = 'peignoir'
s = robe.modifiers.new('s', 'SOLIDIFY'); s.thickness = .012
r = robe.modifiers.new('r', 'REMESH'); r.mode, r.voxel_size = 'VOXEL', .007
m = robe.modifiers.new('m', 'SMOOTH'); m.iterations, m.factor = 10, .5
for o in list(scene.objects):
    if o.type == 'MESH':
        for p in o.data.polygons:
            p.use_smooth = True
bpy.ops.wm.save_as_mainfile(filepath=out)
