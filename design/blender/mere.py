"""Construit une silhouette : Léa et son bébé, les autres mères, la doula.

Corps : « Body Female - Realistic », Dan Ulrich, Blender Studio, CC0. Le reste est modélisé ici.
Usage : blender -b -P mere.py -- <dossier des sources> <sortie.blend> <pose> [réglage=valeur ...]
Poses : bras (debout, bébé bercé dans les bras), epaule (bébé contre l'épaule), ventre (enceinte),
table (la doula, assise, une tasse et un téléphone), cote (partenaire, une main tendue vers elle).
Réglages : coiffure=chignon|court|afro|long|voile|tresses ; ampleur=1.2 élargit la silhouette ;
meche=0 à 1 lève la main droite vers l'oreille, pour remettre une mèche.
La pose epaule garde deux gestes en plus, comme des déplacements : tenir le téléphone, puis relâcher les épaules.
"""
import bpy, bmesh, math, random, sys
import numpy as np
from mathutils import Vector as V, Matrix, Quaternion

src, out, pose, *reste = sys.argv[sys.argv.index('--') + 1:]
REG = dict(x.split('=') for x in reste)
COIFFURE, AMPLEUR, MECHE = REG.get('coiffure', 'chignon'), float(REG.get('ampleur', 1)), float(REG.get('meche', 0))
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
aim('chest', (0, .08, 1))
aim('thigh.L', (.03, -.05, -1))
aim('shin.L', (.01, .1, -1))
aim('thigh.R', (-.03, .02, -1))
if pose == 'bras':
    # Bébé couché en travers, tête au creux du coude gauche
    aim('neck', (.12, -.62, 1))
    aim('head', (.36, -.95, .9))
    aim('clav.L', (.95, -.2, -.1))
    aim('clav.R', (-.95, -.25, -.14))
    reach('arm.L', (.255, -.09, 1.05))
    reach('fore.L', (-.02, -.295, 1.0))
    aim('hand.L', (-.95, .05, .1), -1.2)
    # La main droite quitte le bébé, que le bras gauche porte seul, et remonte jusqu'à l'oreille
    u = MECHE; arc = math.sin(math.pi * u)
    reach('arm.R', V((-.25, -.09, 1.03)).lerp(V((-.36, -.17, 1.22)), u) + V((-.05, -.05, 0)) * arc)
    reach('fore.R', V((-.0, -.335, 1.075)).lerp(V((-.115, -.15, 1.47)), u) + V((-.06, -.08, 0)) * arc)
    aim('hand.R', V((.9, -.02, .3)).lerp(V((.35, .3, .8)), u), .9)
    TETE, SIEGE = V((.185, -.225, 1.185)), V((-.115, -.245, 1.075))
elif pose == 'epaule':
    # Bébé droit, tête posée sur l'épaule gauche, sa joue à elle contre le bonnet
    aim('neck', (.1, -.3, 1))
    aim('head', (.42, -.3, 1))
    aim('clav.L', (.95, -.2, .02))
    aim('clav.R', (-.95, -.28, -.04))
    reach('arm.L', (.27, -.1, 1.06))
    reach('fore.L', (.06, -.285, 1.0))
    aim('hand.L', (-.9, .1, .1), -1.2)
    reach('arm.R', (-.2, -.13, 1.06))
    reach('fore.R', (.06, -.3, 1.21))
    aim('hand.R', (.8, .2, .5), .8)
    TETE, SIEGE = V((.135, -.075, 1.425)), V((.075, -.19, 1.08))
elif pose == 'ventre':
    aim('spine', (0, .02, 1)); aim('chest', (0, .06, 1)); aim('neck', (0, -.5, 1)); aim('head', (.1, -.8, 1))
    reach('arm.L', (.29, -.06, 1.06)); reach('fore.L', (.09, -.29, 1.08)); aim('hand.L', (-.9, -.1, .05), -1.2)
    reach('arm.R', (-.28, -.05, 1.05)); reach('fore.R', (-.08, -.28, .95)); aim('hand.R', (.9, -.1, .1), 1.2)
elif pose == 'table':
    aim('neck', (0, -.5, 1)); aim('head', (-.12, -.75, 1))
    reach('arm.L', (.29, -.12, 1.08)); reach('fore.L', (.17, -.36, 1.15)); aim('hand.L', (-.2, -.9, .05), -1.2)
    reach('arm.R', (-.27, -.14, 1.09)); reach('fore.R', (-.11, -.33, 1.2)); aim('hand.R', (.25, -.6, .7), .6)
else:
    aim('neck', (.35, -.4, 1)); aim('head', (.6, -.6, 1))
    reach('arm.L', (.42, -.12, 1.16)); reach('fore.L', (.62, -.2, 1.3)); aim('hand.L', (.9, -.2, -.2), -1.2)

bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier=body.modifiers[0].name)
body.parent = None
bpy.context.view_layer.update()
repos = {b.name: b.matrix.copy() for b in rig.pose.bones}
oreille = repos['head'].copy()
gestes = []
if pose == 'epaule':
    # Elle tient son téléphone, épaules serrées ; puis elle lit la réponse, et tout redescend
    for haut, nuque, tete, coude, main in ((.17, (.0, -.42, 1), (-.22, -.66, 1), (-.3, -.17, 1.09), (-.235, -.39, 1.22)), (-.17, (.02, -.2, 1), (-.1, -.42, 1), (-.29, -.15, 1.03), (-.225, -.385, 1.16))):
        aim('chest', (0, .08 if haut > 0 else .13, 1)); aim('neck', nuque); aim('head', tete)
        aim('clav.L', (.95, -.2, haut)); aim('clav.R', (-.95, -.24, haut))
        reach('arm.R', coude); reach('fore.R', main); aim('hand.R', (.1, -.55, .8), .5)
        gestes.append({b.name: b.matrix.copy() for b in rig.pose.bones})


def ball(name, loc, size, rot=(0, 0, 0), sub=4):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name, o.scale = name, size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


# Bébé dans son lange : un seul volume, du siège à la nuque, puis le bonnet
if pose in ('bras', 'epaule'):
    axe = (TETE - SIEGE).normalized()
    L = (TETE - SIEGE).length
    for i in range(9):
        f = i / 8
        r = .072 + .022 * math.sin(math.pi * min(1, f * 1.25)) - .024 * max(0, f - .6) / .4
        ball('lange', SIEGE + axe * (L * .86 * f), (r, r, r), sub=3)
    ball('lange', SIEGE - axe * .03, (.07, .07, .07), sub=3)
    objs = [o for o in scene.objects if o.name.startswith('lange')]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    lange = bpy.context.object
    lange.name = 'bebe_lange'
    r = lange.modifiers.new('r', 'REMESH'); r.mode, r.voxel_size = 'VOXEL', .006
    m = lange.modifiers.new('m', 'SMOOTH'); m.iterations, m.factor = 12, .6
    me = bpy.data.meshes.new_from_object(lange.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    lange.modifiers.clear(); lange.data = me
    # Plis du tissu croisé, en diagonale
    cote = axe.cross(V((0, 0, 1))).normalized()
    for v in lange.data.vertices:
        p = v.co - SIEGE
        u, w = p.dot(axe) / L, p.dot(cote)
        pli = u * 9 + w * 26
        v.co += (v.co - (SIEGE + axe * p.dot(axe))).normalized() * (.0035 * max(0, math.sin(pli)) ** 3 - .002 * math.sin(pli * .5 + 1))
    regard = (V((0, -1, 0)) if pose == 'bras' else V((.6, .5, .3))).normalized()
    ball('bebe_tete', TETE, (.058, .06, .062))
    ball('bebe_bonnet', TETE + axe * .012 - regard * .012, (.063, .063, .065))
    ball('bebe_nez', TETE + regard * .057, (.009, .009, .008), sub=2)

# Cheveux : une calotte, puis la coiffure
hm = oreille
top = hm @ V((0, .085, 0))
face = (hm.to_3x3() @ V((0, 0, 1)))
if face.y > 0:
    face = -face
up = (hm.to_3x3() @ V((0, 1, 0))).normalized()
back = -face.normalized()
cote = up.cross(back).normalized()
quat = hm.to_quaternion()
gros = {'afro': 1.06, 'voile': 1.12}.get(COIFFURE, 1)
ball('foulard' if COIFFURE == 'voile' else 'cheveux', top + back * .026 + up * .013, tuple(gros * k for k in (.083, .1, .1)), quat.to_euler())


def boucler(o, force, grain):
    for v in o.data.vertices:
        v.co += (v.co - top).normalized() * force * math.sin(v.co.z * grain + v.co.x * grain * .6) * math.cos(v.co.y * grain * .8)


def strand(points, r=.0016, nom='meche', bout=.2):
    c = bpy.data.curves.new(nom, 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', r, 1
    s = c.splines.new('BEZIER')
    s.bezier_points.add(len(points) - 1)
    for p, co in zip(s.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = 'AUTO'
    s.bezier_points[-1].radius = bout
    scene.collection.objects.link(bpy.data.objects.new(nom, c))


if COIFFURE == 'chignon':
    bun = ball('chignon', top + back * .118 + up * .035, (.05, .046, .046))
    for v in bun.data.vertices:
        v.co += (v.co - bun.data.vertices[0].co).normalized() * .004 * math.sin(v.co.z * 210 + v.co.x * 120)
elif COIFFURE == 'court':
    boucler(ball('cheveux', top + back * .04 - up * .012, (.09, .098, .098), quat.to_euler()), .004, 120)
elif COIFFURE == 'afro':
    boucler(ball('cheveux', top + back * .05 + up * .035, (.135, .13, .13)), .007, 150)
elif COIFFURE == 'long':
    for k in range(7):
        f = k / 6; ball('cheveux', top + back * (.055 + .03 * f) - up * (.02 + .22 * f), (.092 - .018 * f, .05, .06), sub=3)
elif COIFFURE == 'tresses':
    for k in range(9):
        a = (k - 4) / 4; p = top + back * (.1 - .05 * abs(a)) + cote * a * .08
        strand([p, p + back * .02 - up * .09, p + back * .02 - up * .18, p + back * .01 - up * .27], .011, 'cheveux', .6)
elif COIFFURE == 'voile':
    for k in range(6):
        f = k / 5; ball('foulard', top + back * (.02 + .02 * f) - up * (.05 + .16 * f), (.098 + .055 * f, .1 + .025 * f, .06), sub=3)
if COIFFURE in ('chignon', 'court'):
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
        r = r * (1 + (AMPLEUR - 1) * math.exp(-((z - 1.02) / .3) ** 2)) + .012 + .055 * low - .006 * waist
        r += low * (.013 * math.sin(9 * t + 1.3) + .008 * math.sin(17 * t + z * 3) + .004 * math.sin(31 * t))
        row.append((cx + r * dx, cy + r * dy + low * .012, z + .012 * low * math.sin(3 * t)))
    rows.append(row)
for _ in range(3):
    rows = [rows[0]] + [[tuple((a + 2 * b + c) / 4 for a, b, c in zip(rows[i-1][k], rows[i][k], rows[i+1][k])) for k in range(N)] for i in range(1, len(rows)-1)] + [rows[-1]]
mesh = bpy.data.meshes.new('peignoir')
mesh.from_pydata([p for row in rows for p in row], [], [(i*N+k, i*N+(k+1) % N, (i+1)*N+(k+1) % N, (i+1)*N+k) for i in range(len(rows)-1) for k in range(N)])
scene.collection.objects.link(bpy.data.objects.new('peignoir', mesh))


# Manches larges
def sleeve(a, b, c, r0, r1, nom='manche'):
    pts = [a.lerp(b, t / 8) for t in range(9)] + [b.lerp(c, t / 8) for t in range(1, 9)]
    for i, p in enumerate(pts):
        f = i / (len(pts) - 1)
        k = r0 + (r1 - r0) * f + .0015 * math.sin(i * 1.9)
        ball(nom, p + V((0, 0, -.03 * f * f)), (k, k, k * (1 + .35 * f)), sub=3)


for n in 'LR':
    e = repos[f'fore.{n}'].translation; w = repos[f'hand.{n}'].translation
    sleeve(repos[f'arm.{n}'].translation, e, e.lerp(w, .8), .05 * AMPLEUR ** .5, .056, 'bras_droit' if gestes and n == 'R' else 'manche')
if pose == 'ventre': ball('manche', (0, -.13, 1.0), (.155, .16, .175))

bpy.data.objects.remove(rig)


def fondre(noms, nom):
    """Un seul volume continu, comme un vrai tissu."""
    objs = [o for o in scene.objects if o.name.startswith(noms)]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    robe = bpy.context.object
    robe.name = nom
    s = robe.modifiers.new('s', 'SOLIDIFY'); s.thickness = .012
    r = robe.modifiers.new('r', 'REMESH'); r.mode, r.voxel_size = 'VOXEL', .007
    m = robe.modifiers.new('m', 'SMOOTH'); m.iterations, m.factor = 14, .55
    return robe


robes = [fondre(('manche', 'peignoir'), 'peignoir')]
# Le bras qui bouge reste à part, sinon il tirerait le tissu du buste
if gestes: robes.append(fondre('bras_droit', 'peignoir_manche'))
if gestes:
    for robe in robes:
        me = bpy.data.meshes.new_from_object(robe.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        robe.modifiers.clear(); robe.data = me
    # Chaque sommet suit les os du corps le plus proche. On garde la différence entre les poses
    noms = list(repos); rang = {n: i for i, n in enumerate(noms)}
    W = np.zeros((len(body.data.vertices), len(noms)))
    for v in body.data.vertices:
        for g in v.groups:
            if weights[g.group] in rang: W[v.index, rang[weights[g.group]]] = g.weight
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    from mathutils.kdtree import KDTree
    arbre = KDTree(len(W))
    for v in body.data.vertices: arbre.insert(v.co, v.index)
    arbre.balance()
    for o in list(scene.objects):
        if o.type == 'CURVE':
            o2 = bpy.data.objects.new(o.name, bpy.data.meshes.new_from_object(o)); scene.collection.objects.link(o2); bpy.data.objects.remove(o); o = o2
        if o.type != 'MESH': continue
        n = len(o.data.vertices); co = np.empty(n * 3); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        if o is body: w = W
        elif o.name.startswith(('cheveux', 'chignon', 'meche', 'foulard')): w = np.zeros((n, len(noms))); w[:, rang['head']] = 1
        elif o.name.startswith('bebe'): w = np.zeros((n, len(noms))); w[:, rang['chest']] = 1
        else:
            w = np.zeros((n, len(noms)))
            for i, c in enumerate(co):
                for _, j, d in arbre.find_n(c, 10): w[i] += W[j] / (d + .004) ** 2
            droit = [i for i, x in enumerate(noms) if x in ('arm.R', 'fore.R', 'hand.R')]; sien = o.name == 'peignoir_manche'
            w[:, [i for i in range(len(noms)) if (i in droit) != sien and noms[i] != 'clav.R']] = 0
            w[w.sum(1) < 1e-6, rang['fore.R' if sien else 'spine']] = 1
            w /= w.sum(1, keepdims=True)
            ar = np.empty(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get('vertices', ar); a, b = ar.reshape(-1, 2).T
            deg = np.bincount(ar, minlength=n)[:, None] + 1
            for _ in range(25):
                t = w.copy(); np.add.at(t, a, w[b]); np.add.at(t, b, w[a]); w = t / deg
        h = np.c_[co, np.ones(n)]
        for k, g in enumerate(gestes):
            M = np.array([np.array(g[x] @ repos[x].inverted())[:3] for x in noms])
            d = np.einsum('ij,jkl,il->ik', w, M, h) - co
            o.data.attributes.new(f'geste{k + 1}', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', d.astype(np.float32).ravel())
    # Où se trouve la paume quand elle tient le téléphone
    for k, g in enumerate(gestes): scene[f'main{k + 1}'] = [x for l in g['hand.R'] for x in l]
for o in list(scene.objects):
    if o.type == 'MESH':
        for p in o.data.polygons:
            p.use_smooth = True
bpy.ops.wm.save_as_mainfile(filepath=out)
