"""Construit la façade et la chambre, calcule leur lumière avec Cycles, puis exporte le tout.

Usage : blender -b -P lieu.py -- <sources> <dossier de travail> [mere|facade|rue|chambre|reprendre ...]
Le dossier de travail contient déjà mere-bras.blend et mere-epaule.blend (voir mere.py).
Sorties : une géométrie par lot (.npz), l'albédo et la lumière en images flottantes (.npy).
Le mélange final est fait par assemble.py. Axes de Blender : x à droite, y vers la chambre, z en haut.
"""
import bpy, bmesh, math, os, random, sys, time
import numpy as np
from mathutils import Vector as V, Matrix, Euler

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[:2]
PARTS = args[2:] or ['mere', 'facade', 'rue', 'chambre']
ATLAS = int(os.environ.get('ATLAS', 2048))  # plus petit pour un essai rapide
os.makedirs(OUT, exist_ok=True)
SAMPLES = int(os.environ.get('SAMPLES', 128))
random.seed(11)


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


# ---------- Outils ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = SAMPLES
    s.cycles.max_bounces = 6
    s.cycles.sample_clamp_indirect = 4
    w = bpy.data.worlds.new('monde')
    s.world = w
    w.use_nodes = True
    return s


def world(color, strength):
    bg = bpy.context.scene.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value, bg.inputs[1].default_value = (*color, 1), strength


MATS = {}


def mat(name, color, image=None, scale=1., mix=1., tint=None, noise=0., emit=None, relief=None):
    """Matière mate. image : texture CC0 projetée ; mix : part de la texture ; noise : légère irrégularité."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Roughness'].default_value = 1
    b.inputs['Base Color'].default_value = (*lin(color), 1)
    out = None
    co = n.new('ShaderNodeTexCoord')
    if image:
        mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale,) * 3
        im = n.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(image, check_existing=True)
        im.projection, im.projection_blend = 'BOX', .25
        l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], im.inputs[0])
        bw = n.new('ShaderNodeHueSaturation'); bw.inputs['Saturation'].default_value = .45; bw.inputs['Value'].default_value = tint or 1.6
        l.new(im.outputs[0], bw.inputs['Color'])
        mx = n.new('ShaderNodeMix'); mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
        mx.inputs[0].default_value = mix
        mx.inputs[6].default_value = (*lin(color), 1)
        l.new(bw.outputs[0], mx.inputs[7])
        out = mx.outputs[2]
    if noise:
        ns = n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 2.3; ns.inputs['Detail'].default_value = 8
        l.new(co.outputs['Object'], ns.inputs['Vector'])
        rp = n.new('ShaderNodeMapRange')
        rp.inputs[3].default_value, rp.inputs[4].default_value = 1 - noise, 1 + noise
        l.new(ns.outputs[0], rp.inputs[0])
        vm = n.new('ShaderNodeVectorMath'); vm.operation = 'SCALE'
        if out: l.new(out, vm.inputs[0])
        else: vm.inputs[0].default_value = lin(color)
        l.new(rp.outputs[0], vm.inputs['Scale'])
        out = vm.outputs[0]
    if out:
        l.new(out, b.inputs['Base Color'])
    if relief:
        relief(n, l, b, co)
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(color), 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


def repeindre(couleurs):
    """Change la couleur de matières déjà créées, pour calculer une seconde lumière."""
    for name, color in couleurs.items():
        m = bpy.data.materials.get(name)
        if not m: continue
        n = m.node_tree.nodes
        c = (*lin(color), 1)
        vm = next((x for x in n if x.type == 'VECT_MATH' and not x.inputs[0].is_linked), None)
        if vm: vm.inputs[0].default_value = c[:3]
        n['Principled BSDF'].inputs['Base Color'].default_value = c
        if n['Principled BSDF'].inputs['Emission Strength'].default_value: n['Principled BSDF'].inputs['Emission Color'].default_value = c


def bosse(n, l, b, hauteur, distance, force=1.):
    k = n.new('ShaderNodeBump'); k.inputs['Strength'].default_value, k.inputs['Distance'].default_value = force, distance
    l.new(hauteur, k.inputs['Height'])
    prev = b.inputs['Normal'].links[0].from_socket if b.inputs['Normal'].is_linked else None
    if prev: l.new(prev, k.inputs['Normal'])
    l.new(k.outputs[0], b.inputs['Normal'])


def calcul(n, l, op, a, c=None):
    m = n.new('ShaderNodeMath'); m.operation = op
    for i, v in enumerate((a, c)):
        if v is None: continue
        if hasattr(v, 'links'): l.new(v, m.inputs[i])
        else: m.inputs[i].default_value = v
    return m.outputs[0]


def pique(n, l, b, co):
    """Couette piquée : losanges bombés entre des coutures, et petits plis tirés par le fil."""
    a = n.new('ShaderNodeAttribute'); a.attribute_name = 'repos'
    x = n.new('ShaderNodeSeparateXYZ'); l.new(a.outputs['Vector'], x.inputs[0])
    lignes = []
    for op in ('ADD', 'SUBTRACT'):
        d = calcul(n, l, 'MULTIPLY', calcul(n, l, op, x.outputs[0], x.outputs[1]), math.pi / .2)
        lignes.append(calcul(n, l, 'ABSOLUTE', calcul(n, l, 'SINE', d)))
    creux = calcul(n, l, 'POWER', calcul(n, l, 'MULTIPLY', *lignes), .55)
    ns = n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value, ns.inputs['Detail'].default_value, ns.inputs['Distortion'].default_value = 26, 4, 1.6
    l.new(a.outputs['Vector'], ns.inputs['Vector'])
    bosse(n, l, b, creux, .011)
    bosse(n, l, b, ns.outputs[0], .005, .6)


def tricot(n, l, b, co):
    """Laine tricotée : des côtes régulières et des mailles en chevrons."""
    a = n.new('ShaderNodeAttribute'); a.attribute_name = 'repos'
    x = n.new('ShaderNodeSeparateXYZ'); l.new(a.outputs['Vector'], x.inputs[0])
    cotes = calcul(n, l, 'SINE', calcul(n, l, 'MULTIPLY', x.outputs[0], 2 * math.pi / .02))
    biais = calcul(n, l, 'ADD', calcul(n, l, 'MULTIPLY', x.outputs[1], 2 * math.pi / .015), calcul(n, l, 'MULTIPLY', cotes, 1.5))
    mailles = calcul(n, l, 'MULTIPLY', calcul(n, l, 'SINE', biais), .4)
    bosse(n, l, b, calcul(n, l, 'ADD', cotes, mailles), .0022)


def froisse(n, l, b, co):
    ns = n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value, ns.inputs['Detail'].default_value, ns.inputs['Distortion'].default_value = 7, 5, 2.2
    l.new(co.outputs['Object'], ns.inputs['Vector'])
    bosse(n, l, b, ns.outputs[0], .02, .55)


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def add(name, bm, m, weight=1., smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(m)
    o = link(bpy.data.objects.new(name, me))
    o['poids'] = weight
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o


def box(name, lo, hi, m, bevel=0., weight=1., seg=2, drop=''):
    """Pavé. drop : faces jamais vues, retirées (« b » dessous, « k » derrière)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    lo, hi = V(lo), V(hi)
    for v in bm.verts:
        v.co = V(((v.co[i] + .5) * (hi[i] - lo[i]) + lo[i]) for i in range(3))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=.5)
    bm.normal_update()
    dead = [f for f in bm.faces if ('b' in drop and f.normal.z < -.9) or ('k' in drop and f.normal.y > .9)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    return add(name, bm, m, weight, smooth=bool(bevel) and seg > 2)


def lathe(name, profile, m, loc=(0, 0, 0), n=40, weight=1.):
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * k / n) + loc[0], r * math.sin(2 * math.pi * k / n) + loc[1], z + loc[2])) for k in range(n)] for r, z in profile]
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return add(name, bm, m, weight, True)


def tube(name, pts, r, m, weight=1., n=8, closed=False):
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u = '3D', r, max(0, n // 4 - 1), 6
    s = c.splines.new('BEZIER' if len(pts) > 2 else 'POLY')
    seq = s.bezier_points if len(pts) > 2 else s.points
    seq.add(len(pts) - 1)
    for p, co in zip(seq, pts):
        if len(pts) > 2:
            p.co = co; p.handle_left_type = p.handle_right_type = 'AUTO'
        else:
            p.co = (*co, 1)
    s.use_cyclic_u = closed
    c.materials.append(m)
    o = link(bpy.data.objects.new(name, c))
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o)
    bpy.data.objects.remove(o)
    o = link(bpy.data.objects.new(name, me))
    for p in me.polygons: p.use_smooth = True
    o['poids'] = weight
    return o


def move(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=1):
    o.data.transform(Matrix.LocRotScale(V(loc), Euler(rot), V((scale,) * 3)))
    return o


def cloth(name, size, res, start, colliders, m, frames=70, weight=1., rumple=.02, thickness=.006, quality=6, stiff=.6, shrink=0):
    """Tissu simulé, posé sur les objets donnés."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=res, y_segments=max(8, int(res * size[1] / size[0])), size=.5)
    uvl = bm.loops.layers.uv.new('atlas')
    for f in bm.faces:
        for lp in f.loops: lp[uvl].uv = ((lp.vert.co.x + .5) * size[0], (lp.vert.co.y + .5) * size[1])
    repos = [(v.co.x * size[0], v.co.y * size[1], 0) for v in bm.verts]
    for v in bm.verts:
        x, y = v.co.x * size[0], v.co.y * size[1]
        v.co = V((x, y, rumple * (math.sin(x * 9 + y * 5 + size[0] * 7) + math.sin(y * 13 - x * 6)) + random.uniform(-.002, .002)))
    o = add(name, bm, m, weight, True)
    at = o.data.attributes.new('repos', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.array(repos, np.float32).ravel())
    o.data.transform(start)
    for c in colliders:
        if not any(x.type == 'COLLISION' for x in c.modifiers):
            c.modifiers.new('col', 'COLLISION')
            c.collision.thickness_outer, c.collision.cloth_friction = .006, 25
    cl = o.modifiers.new('cloth', 'CLOTH')
    s = cl.settings
    s.quality, s.mass, s.air_damping = quality, .25, 2
    s.tension_stiffness = s.compression_stiffness = 12
    s.bending_stiffness, s.shrink_min = stiff, shrink
    cl.collision_settings.use_self_collision = True
    cl.collision_settings.distance_min = cl.collision_settings.self_distance_min = .006
    cl.point_cache.frame_end = frames
    sc = bpy.context.scene
    for f in range(1, frames + 1):
        sc.frame_set(f)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    old = o.data; o.modifiers.clear(); o.data = me
    sc.frame_set(1)
    if thickness:
        # On garde le dessus et le bord : le dessous ne se voit jamais
        n = len(o.data.vertices)
        so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness, so.offset = thickness, 1
        apply(o)
        z = np.array([v.co.z for v in o.data.vertices])
        top_first = z[:n].mean() > z[n:].mean()
        bm = bmesh.new(); bm.from_mesh(o.data)
        dead = [f for f in bm.faces if all((v.index < n) != top_first for v in f.verts)]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(o.data); bm.free()
    o['uv'] = 1
    sub = o.modifiers.new('u', 'SUBSURF'); sub.levels = sub.render_levels = 1
    apply(o)
    for p in o.data.polygons: p.use_smooth = True
    return o


def apply(o):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear(); o.data = me


def decimate(o, ratio):
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio
    apply(o)


def area(name, loc, target, size, color, power, spread=math.pi):
    d = bpy.data.lights.new(name, 'AREA')
    d.shape, d.size, d.color, d.energy, d.spread = 'DISK', size, lin(color), power, spread
    o = link(bpy.data.objects.new(name, d))
    o.location = loc
    o.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def point(name, loc, radius, color, power):
    d = bpy.data.lights.new(name, 'POINT')
    d.shadow_soft_size, d.color, d.energy = radius, lin(color), power
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    return o


# ---------- Dépliage, calcul de la lumière, export ----------
def bake(batch, objects, size, light=None, jour=None):
    """Joint les objets, les déplie dans une seule image, puis calcule albédo et lumière à part."""
    t0 = time.time()
    light = light or size
    for o in objects:
        att = o.data.attributes.new('poids', 'FLOAT', 'FACE')
        att.data.foreach_set('value', [o.get('poids', 1.)] * len(o.data.polygons))
        ok = o.data.attributes.new('uv_ok', 'BOOLEAN', 'FACE')
        ok.data.foreach_set('value', [bool(o.get('uv'))] * len(o.data.polygons))
        if o.get('uv'):
            o.data.uv_layers[0].name = 'atlas'
        else:
            for a in list(o.data.uv_layers): o.data.uv_layers.remove(a)
            o.data.uv_layers.new(name='atlas')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = batch
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    ok = np.empty(len(o.data.polygons), bool); o.data.attributes['uv_ok'].data.foreach_get('value', ok)
    o.data.polygons.foreach_set('select', ~ok)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=.4, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].uv.foreach_get('vector', uv)
    w = np.empty(len(me.polygons), np.float32); me.attributes['poids'].data.foreach_get('value', w)
    tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
    uv = uv.reshape(-1, 2) * np.sqrt(np.repeat(w, tot))[:, None]
    me.uv_layers[0].uv.foreach_set('vector', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=3 / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')

    b = bpy.context.scene.render.bake
    b.use_selected_to_active, b.use_clear, b.margin, b.margin_type = False, True, 6, 'EXTEND'

    def run(kind, res, samples, filt=None):
        img = bpy.data.images.new(f'{batch}_{kind}', res, res, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        for m in me.materials:
            node = m.node_tree.nodes.get('cible') or m.node_tree.nodes.new('ShaderNodeTexImage')
            node.name, node.image = 'cible', img
            m.node_tree.nodes.active = node
        bpy.context.scene.cycles.samples = samples
        kw = {'pass_filter': filt} if filt else {}
        bpy.ops.object.bake(type=kind if not filt else 'DIFFUSE', **kw)
        a = np.empty(res * res * 4, np.float32); img.pixels.foreach_get(a)
        a = a.reshape(res, res, 4)[..., :3]
        return a
    if not os.environ.get('JOUR_SEUL'):
        np.save(f'{OUT}/{batch}_albedo.npy', run('ALBEDO', size, 6, {'COLOR'}))
        L = run('LUMIERE', light, SAMPLES, {'DIRECT', 'INDIRECT'})
        np.save(f'{OUT}/{batch}_lumiere.npy', denoise(fill(L)) + run('EMIT', light, 1))
    if jour:
        # Même dépliage, autre heure : la page passe d'une image à l'autre
        jour()
        np.save(f'{OUT}/{batch}_jour_albedo.npy', run('ALBEDO', size, 6, {'COLOR'}))
        np.save(f'{OUT}/{batch}_jour_lumiere.npy', denoise(fill(run('LUMIERE', light, SAMPLES, {'DIRECT', 'INDIRECT'}))) + run('EMIT', light, 1))
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].uv.foreach_get('vector', uv)
    gestes = {}
    for k in ('geste1', 'geste2'):
        if k in me.attributes:
            g = np.empty(len(me.vertices) * 3, np.float32); me.attributes[k].data.foreach_get('vector', g); gestes[k] = g.reshape(-1, 3)
    np.savez(f'{OUT}/{batch}.npz', tri=tri, vi=vi, co=co.reshape(-1, 3), uv=uv.reshape(-1, 2), **gestes)
    print(f'LOT {batch} : {len(tri) // 3} triangles, {time.time() - t0:.0f} s', flush=True)
    return o


def fill(a):
    """Texels vides ou enfouis dans un autre objet : remplis par leurs voisins, sinon ils bavent en noir."""
    y = a.mean(2); ok = y > .06 * np.median(y[y > 0])
    e = ok.copy()
    for ax in (0, 1):
        for d in (1, -1): e &= np.roll(ok, d, ax)
    levels = [(a * e[..., None], e.astype(np.float32))]
    while levels[-1][1].shape[0] > 1:
        c, w = levels[-1]; h = c.shape[0] // 2
        levels.append((c.reshape(h, 2, h, 2, 3).sum((1, 3)), w.reshape(h, 2, h, 2).sum((1, 3))))
    out = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)[..., None]
    for c, w in levels[-2::-1]:
        up = out.repeat(2, 0).repeat(2, 1)
        out = np.where(w[..., None] > 0, c / np.maximum(w, 1e-6)[..., None], up)
    return out.astype(np.float32)


def denoise(a):
    """Débruitage OpenImageDenoise par le compositeur de Blender."""
    h, w = a.shape[:2]
    keep = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    s = bpy.data.scenes.new('debruitage')
    img = bpy.data.images.new('bruit', w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.dstack([a, np.ones((h, w), np.float32)]).ravel()); img.update()
    path = f'{OUT}/_bruit.exr'
    img.filepath_raw, img.file_format = path, 'OPEN_EXR'; img.save()
    img = bpy.data.images.load(path, check_existing=False); img.colorspace_settings.name = 'Non-Color'
    g = bpy.data.node_groups.new('debruitage', 'CompositorNodeTree')
    g.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    i, d, o = g.nodes.new('CompositorNodeImage'), g.nodes.new('CompositorNodeDenoise'), g.nodes.new('NodeGroupOutput')
    i.image = img
    g.links.new(i.outputs[0], d.inputs[0]); g.links.new(d.outputs[0], o.inputs[0])
    s.compositing_node_group = g
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.engine = 'BLENDER_WORKBENCH'
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.file_format, s.render.image_settings.color_depth = 'OPEN_EXR', '32'
    s.render.filepath = f'{OUT}/_net.exr'
    bpy.ops.render.render(write_still=True, scene=s.name)
    r = bpy.data.images.load(s.render.filepath, check_existing=False); r.colorspace_settings.name = 'Non-Color'
    out = np.empty(w * h * r.channels, np.float32); r.pixels.foreach_get(out)
    out = out.reshape(h, w, r.channels)[..., :3].copy()
    bpy.data.scenes.remove(s)
    print('DEBRUITE', float(a.mean()), float(out.mean()), flush=True)
    return out


# ---------- La façade ----------
W, H = 2.4, 3.1                     # une travée
OW, OB, OT, OD = .58, .12, 2.42, .3  # demi-largeur, bas, haut, profondeur de la fenêtre


def bay(x0, kind):
    """Une travée. kind : a volets fermés, b fenêtre éteinte, c sa fenêtre."""
    stone = mat('pierre', '#dcd4ea', noise=.07)
    trim = mat('moulure', '#e3dbf2', noise=.04)
    frame = mat('menuiserie', '#efeaf7')
    iron = mat('fer', '#6d6192')
    sh = mat('volet_a', '#c1d3dc', noise=.04) if kind == 'a' else mat('volet', '#bccbe2', noise=.04)
    dark = mat('vitre', '#8587b8')
    k = 2.6 if kind == 'c' else 1.
    A = []
    X = lambda x: x + x0
    def b(n, lo, hi, m, bev=0., w=1., **kw):
        A.append(box(n, (X(lo[0]), lo[1], lo[2]), (X(hi[0]), hi[1], hi[2]), m, bev, w * k, **kw))
    # Assises de pierre, séparées par un joint creux
    z, course = 0, H / 8
    for i in range(8):
        lo, hi = i * course + .012, (i + 1) * course - .004
        for a, c in ((-W / 2, -OW - .13), (OW + .13, W / 2)):
            b('pierre', (a, 0, lo), (c, .1, hi), stone, .008, seg=1, drop='k')
    b('fond', (-W / 2, .018, 0), (-OW - .1, .1, H), stone, drop='k')
    b('fond', (OW + .1, .018, 0), (W / 2, .1, H), stone, drop='k')
    b('linteau', (-OW - .14, 0, OT + .13), (OW + .14, .1, H), stone, drop='k')
    b('allege', (-OW - .14, 0, 0), (OW + .14, .1, OB), stone, drop='k')
    # Chambranle mouluré
    for s in (-1, 1):
        for off, wd, pr in ((0, .13, .045), (.045, .045, .075)):
            x1, x2 = sorted((s * (OW + off), s * (OW + off + wd)))
            b('chambranle', (x1, -pr, OB), (x2, .02, OT + .02), trim, .008)
        x1, x2 = sorted((s * OW, s * (OW + .06)))
        b('tableau', (x1, 0, OB), (x2, OD, OT), stone)
    b('chambranle', (-OW - .13, -.045, OT), (OW + .13, .02, OT + .13), trim, .008)
    b('chambranle', (-OW - .09, -.075, OT + .045), (OW + .09, .02, OT + .09), trim, .008)
    b('sousface', (-OW, 0, OT), (OW, OD, OT + .05), stone)
    b('clef', (-.09, -.11, OT - .01), (.09, .02, OT + .2), trim, .015)
    b('corniche', (-OW - .22, -.15, OT + .24), (OW + .22, .02, OT + .3), trim, .012)
    b('corniche', (-OW - .19, -.1, OT + .19), (OW + .19, .02, OT + .24), trim, .012)
    # Bandeau d'étage et balcon
    b('bandeau', (-W / 2, -.07, H - .1), (W / 2, .02, H), trim)
    b('bandeau', (-W / 2, -.04, H - .16), (W / 2, .02, H - .1), trim)
    b('balcon', (-OW - .2, -.34, .03), (OW + .2, .3, OB), trim, .015)
    for s in (-1, 1):
        b('console', (s * .5 - .05, -.24, -.12), (s * .5 + .05, .02, .03), trim, .02)
    # Garde-corps
    g0, g1, y = OB + .05, OB + .98, -.29
    def t(p, r=.0075, n=4, w=1.):
        A.append(tube('fer', [(X(a), c, d) for a, c, d in p], r, iron, w * k, n))
    gx = OW + .15
    for z, r in ((g0, .01), (g1, .016), (g1 - .11, .008), (g0 + .1, .008)):
        t([(-gx, y, z), (gx, y, z)], r, 8)
        for s in (-1, 1): t([(s * gx, y, z), (s * gx, .0, z)], r, 8)
    n = 13
    for i in range(n):
        x = -gx + 2 * gx * i / (n - 1)
        t([(x, y, g0), (x, y, g1)], .0075)
    for i in range(n - 1):
        x = -gx + 2 * gx * (i + .5) / (n - 1)
        r = gx / (n - 1) * .82
        t([(x + r * math.cos(a), y, g1 - .055 + r * math.sin(a) * .9) for a in (0, 1.57, 3.14, 4.71, 6.28)], .005)
        zc = (g0 + g1) / 2
        if i % 2 == 0:
            t([(x - r, y, zc - .2), (x + r * .2, y, zc - .1), (x + r * .6, y, zc), (x - r * .2, y, zc + .1), (x + r, y, zc + .2)], .005)
    # Menuiseries : deux vantaux de trois carreaux
    yy = OD - .07
    ouverte = kind == 'o'
    for s in (-1, 1) if not ouverte else ():
        for x1, x2 in ((0, .035), (OW - .05, OW)):
            a, c = sorted((s * x1, s * x2)); b('vantail', (a, yy, OB), (c, yy + .05, OT), frame, .006)
        for zc, h in ((OB, .16), (.98, .03), (1.66, .03), (OT - .06, .06)):
            a, c = sorted((s * .03, s * (OW - .04))); b('vantail', (a, yy + .005, zc), (c, yy + .045, zc + h), frame, .004)
    if ouverte:
        # Deux vantaux rabattus vers l'intérieur
        for s in (-1, 1):
            x = s * (OW - .03)
            for y0, y1, z0, z1 in ((OD, OD + .045, OB, OT), (OD + .5, OD + .55, OB, OT), (OD + .045, OD + .5, OB, OB + .16), (OD + .045, OD + .5, .98, 1.01), (OD + .045, OD + .5, 1.66, 1.69), (OD + .045, OD + .5, OT - .06, OT)):
                b('vantail', (x - .02, y0, z0), (x + .02, y1, z1), frame, .004)
    if kind == 'b':
        bm = bmesh.new()
        N = 70
        for s in (-1, 1):
            pr = None
            for i in range(N + 1):
                f = i / N
                x = s * (.02 + f * (OW - .02) * (1 if s > 0 else .8) + (0 if s > 0 else .1))
                q = (bm.verts.new((X(x), OD + .05 + .022 * math.sin(f * 44 + s), OB)), bm.verts.new((X(x), OD + .05 + .016 * math.sin(f * 44 + s + .4), OT)))
                if pr: bm.faces.new((pr[0], q[0], q[1], pr[1]))
                pr = q
        A.append(add('rideau', bm, mat('rideau_eteint', '#a9a6d2'), 1., True))
        b('nuit', (-OW, OD + .12, OB), (OW, OD + .13, OT), dark)
    # Volets : fermés (a) ou rabattus contre le mur (b, c)
    def shutter(x1, x2, y0):
        b('volet', (x1, y0, OB + .02), (x1 + .05, y0 + .035, OT - .02), sh, .004)
        b('volet', (x2 - .05, y0, OB + .02), (x2, y0 + .035, OT - .02), sh, .004)
        for z in (OB + .02, 1.24, OT - .09):
            b('volet', (x1 + .05, y0, z), (x2 - .05, y0 + .035, z + .07), sh)
        m = 34
        for i in range(m):
            z = OB + .1 + (OT - OB - .2) * i / m
            bm = bmesh.new()
            q = [bm.verts.new((X(xx), y0 + yy2, z + zz)) for xx, yy2, zz in ((x1 + .05, .006, 0), (x2 - .05, .006, 0), (x2 - .05, .03, .058), (x1 + .05, .03, .058))]
            bm.faces.new(q)
            A.append(add('lame', bm, sh, k))
    if kind == 'a':
        shutter(-OW + .005, -.004, .1); shutter(.004, OW - .005, .1)
        b('nuit', (-OW, .15, OB), (OW, .16, OT), sh)
    else:
        for s in (-1, 1):
            a, c = sorted((s * (OW + .19), s * (OW + .19 + .42)))
            shutter(a, c, -.045)
    return A


def crown(x0):
    """Corniche, brisis en zinc et lucarne."""
    trim, zinc = mat('moulure', '#e3dbf2', noise=.04), mat('zinc', '#a9aed6', noise=.06)
    A = []
    b = lambda n, lo, hi, m, bev=0., **kw: A.append(box(n, (lo[0] + x0, lo[1], lo[2]), (hi[0] + x0, hi[1], hi[2]), m, bev, .8, **kw))
    for y, z0, z1 in ((-.12, 0, .1), (-.2, .1, .18), (-.42, .34, .42), (-.48, .42, .5)):
        b('corniche', (-W / 2, y, z0), (W / 2, .3, z1), trim)
    b('frise', (-W / 2, -.1, .18), (W / 2, .3, .34), trim)
    for i in range(8):
        x = -W / 2 + W * (i + .5) / 8
        b('modillon', (x - .05, -.38, .2), (x + .05, -.08, .34), trim, .015)
    bm = bmesh.new()
    q = [bm.verts.new((x + x0, y, z)) for x, y, z in ((-W / 2, -.2, .5), (W / 2, -.2, .5), (W / 2, .55, 2.9), (-W / 2, .55, 2.9))]
    bm.faces.new(q)
    q2 = [bm.verts.new((x + x0, y, z)) for x, y, z in ((-W / 2, .55, 2.9), (W / 2, .55, 2.9), (W / 2, 3.2, 3.5), (-W / 2, 3.2, 3.5))]
    bm.faces.new(q2)
    A.append(add('toit', bm, zinc, .8))
    for i in range(5):
        x = -W / 2 + W * i / 4
        if abs(x) < .1: continue
        A.append(tube('joint', [(x + x0, -.2, .5), (x + x0, .55, 2.9)], .018, zinc, .8, 4))
    b('faitage', (-W / 2, .48, 2.86), (W / 2, .62, 2.96), zinc, .02)
    # Lucarne
    b('lucarne', (-.5, -.12, .5), (-.36, .6, 1.95), trim, .01); b('lucarne', (.36, -.12, .5), (.5, .6, 1.95), trim, .01)
    b('lucarne', (-.6, -.2, 1.95), (.6, .6, 2.1), trim, .015)
    b('lucarne', (-.36, -.12, .5), (.36, .0, .7), trim)
    b('vitre', (-.36, .06, .7), (.36, .07, 1.95), mat('vitre', '#8587b8'))
    for x in (-.36, -.02, .32): b('vantail', (x, .02, .7), (x + .04, .06, 1.95), mat('menuiserie', '#efeaf7'))
    b('vantail', (-.36, .02, 1.3), (.36, .06, 1.34), mat('menuiserie', '#efeaf7'))
    bm = bmesh.new()
    arc = [(.62 * math.cos(math.pi * i / 16), 2.1 + .34 * math.sin(math.pi * i / 16)) for i in range(17)]
    f = [bm.verts.new((x + x0, -.2, z)) for x, z in arc]; r = [bm.verts.new((x + x0, .7, z)) for x, z in arc]
    bm.faces.new(f[::-1])
    for i in range(16): bm.faces.new((f[i], f[i + 1], r[i + 1], r[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    A.append(add('fronton', bm, zinc, .8))
    return A


JOUR = {'pierre': '#fbdcd8', 'moulure': '#fff0ec', 'menuiserie': '#fff9f5', 'fer': '#8d80b4', 'volet': '#b7d1f0', 'volet_a': '#cde7d1', 'vitre': '#b9d3ef',
        'rideau_eteint': '#fdf0dc', 'zinc': '#b9c3e6', 'trottoir': '#f6e1df', 'bordure': '#e2d8ea', 'chaussee': '#d3cfe6', 'devanture': '#b9dcc0', 'porte': '#b7a5e0',
        'store_a': '#f4a9bb', 'feuille': '#9fcaa0', 'enseigne': '#fff7ea', 'cheminee': '#f2a8ac', 'dedans_boutique': '#ffe3a8', 'metal': '#8d80b4'}


def matin():
    """La lumière du matin : soleil bas, doré, et grand ciel bleu brume."""
    repeindre(JOUR)
    world(lin('#dbe6ff'), .85)
    o = bpy.data.objects['lune']
    o.data.angle, o.data.energy, o.data.color = .06, 3.1, lin('#ffd4b8')
    o.rotation_euler = (math.radians(58), 0, math.radians(-46))
    if 'voilage' in bpy.data.objects: bpy.data.objects['voilage'].hide_render = True
    m = bpy.data.materials.get('dedans_boutique')
    if m:
        m.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (*lin('#ffd58a'), 1)
        m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .5


def nuit():
    world(lin('#d8d6f0'), .62)
    s = bpy.data.lights.new('lune', 'SUN')
    s.angle, s.energy, s.color = .22, 1.5, lin('#dfe6ff')
    so = link(bpy.data.objects.new('lune', s)); so.rotation_euler = (math.radians(52), 0, math.radians(-38))


def facade():
    reset()
    objs = []
    for i, k in enumerate('abco'): objs += bay(i * 6, k)
    objs += crown(24)
    for i in range(5):  # murs voisins, pour des ombres justes au bord
        for s in (-1, 1):
            box('voisin', (i * 6 + s * 1.8 - .6, 0, -1), (i * 6 + s * 1.8 + .6, .1, 4), mat('pierre', '#dcd4ea', noise=.07))
        box('dessous', (i * 6 - 1.2, 0, -1), (i * 6 + 1.2, .1, -.001), mat('pierre', '#dcd4ea', noise=.07))
        if i < 4: box('dessus', (i * 6 - 1.2, -.07, H + .001), (i * 6 + 1.2, .1, H + 1), mat('pierre', '#dcd4ea', noise=.07))
    nuit()
    # Sa lampe, à travers le voilage : une surface chaude dans l'embrasure
    v = area('voilage', (12, OD + .02, 1.27), (12, -2, 1.2), 1, '#ffd2a6', 30)
    v.data.shape, v.data.size, v.data.size_y = 'RECTANGLE', 1.1, 2.2
    bake('facade', objs, ATLAS, jour=matin)


# ---------- La rue, les balcons : ce qui rend l'immeuble habité ----------
def texte(x, y, z, contenu, taille, m):
    c = bpy.data.curves.new('lettres', 'FONT'); c.body, c.size, c.extrude, c.align_x, c.align_y = contenu, taille, .008, 'CENTER', 'CENTER'
    c.resolution_u = 3
    o = link(bpy.data.objects.new('lettres', c)); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o)
    o = link(bpy.data.objects.new('lettres', me)); me.materials.append(m); o['poids'] = 1.5
    return move(o, (x, y, z), (math.pi / 2, 0, 0))


def boule(name, loc, taille, m, w=2., rot=(0, 0, 0), sub=2, hasard=0):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for v in bm.verts: v.co *= random.uniform(1 - hasard, 1 + hasard)
    o = add(name, bm, m, w, True)
    o.data.transform(Matrix.LocRotScale(V(loc), Euler(rot), V(taille)))
    return o


def feuilles(x, y, z, l, p, h, n, m, w=1.5):
    """Un feuillage : des feuilles en losange plié, tournées au hasard."""
    bm = bmesh.new()
    for _ in range(n):
        a, t = random.uniform(0, 6.28), random.uniform(.045, .08)
        c = V((x + random.uniform(-l, l), y + random.uniform(-p, p), z + h * random.random() ** .8))
        d = V((math.cos(a), math.sin(a), random.uniform(-.2, 1.1))).normalized(); k = d.cross(V((0, 0, 1))).normalized() * t * .38
        q = [bm.verts.new(c), bm.verts.new(c + d * t * .5 + k), bm.verts.new(c + d * t), bm.verts.new(c + d * t * .5 - k)]
        bm.faces.new(q)
    return add('feuille', bm, m, w)


def rue():
    reset(); random.seed(5)
    stone, trim = mat('pierre', '#dcd4ea', noise=.07), mat('moulure', '#e3dbf2', noise=.04)
    metal, devant = mat('metal', '#6d6192'), mat('devanture', '#b3c4cf', noise=.03)
    vert, vitre = mat('feuille', '#8fa9a8', noise=.12), mat('vitre', '#8587b8')
    pot, osier = mat('pot', '#e2b7a4', noise=.05), mat('osier', '#d9bc9c', noise=.1)
    blanc, abricot, beurre, lilas = mat('blanc', '#f6f1ee'), mat('abricot', '#fbd3b9'), mat('beurre', '#fbebbe'), mat('lilas', '#cfc3ea')
    A = []
    def part(i):
        return lambda n, lo, hi, m, bev=0., w=1., **kw: A.append(box(n, (lo[0] + i * 6, lo[1], lo[2]), (hi[0] + i * 6, hi[1], hi[2]), m, bev, w, **kw))
    # 0 : boulangerie
    b, X = part(0), 0
    b('mur', (-1.2, 0, 2.75), (1.2, .1, 3.1), stone); b('bandeau', (-1.2, -.07, 3.0), (1.2, .02, 3.1), trim)
    for x in (-1.2, 1.08): b('pilier', (x, -.06, 0), (x + .12, .12, 2.75), devant, .01)
    b('soubassement', (-1.08, -.04, 0), (.3, .1, .55), devant, .01); b('panneau', (-.98, -.055, .1), (.2, -.03, .46), devant, .012)
    b('enseigne', (-1.2, -.12, 2.35), (1.2, .1, 2.75), devant, .015); A.append(texte(0, -.125, 2.55, 'Boulangerie', .27, mat('enseigne', '#efe8f4')))
    for x in (-1.08, .27, 1.05): b('montant', (x, -.02, .55 if x < 1 and x < .2 else 0), (x + .03, .06, 2.35), devant)
    b('traverse', (-1.08, -.02, 1.95), (1.08, .06, 1.99), devant); b('bas_porte', (.3, -.02, 0), (1.08, .06, .5), devant, .008)
    lueur = mat('dedans_boutique', '#8e86b6', emit=.02)
    b('dedans', (-1.08, .75, .3), (1.08, .77, 2.35), lueur, 0, .7)
    for z in (.62, 1.02, 1.42): b('etagere', (-1.05, .3, z), (.25, .7, z + .03), osier)
    for z in (.65, 1.05, 1.45):
        for k in range(6):
            t = random.choice('bmr')
            x = -.95 + k * .21
            if t == 'b': A += [boule('pain', (x + d * .05, .42, z + .13), (.028, .028, .16), osier, 1.4, (.12, .1 * d, 0)) for d in (-1, 0, 1)]
            elif t == 'm': A.append(boule('pain', (x, .42, z + .06), (.09, .08, .065), osier, 1.4))
            else: A += [boule('pain', (x + d * .045, .4, z + .04), (.045, .05, .035), pot, 1.4) for d in (-1, 1)]
    for k in range(8):  # store rayé
        x0, x1 = -1.2 + k * .3, -.9 + k * .3
        bm = bmesh.new()
        q = [bm.verts.new(p) for p in ((x0, -.1, 2.42), (x1, -.1, 2.42), (x1, -.95, 2.05), (x0, -.95, 2.05))]; bm.faces.new(q)
        r = [bm.verts.new((x0 + (x1 - x0) * f, -.955, 2.05 - .13 * (1 if 0 < f < 1 else .55))) for f in (0, .25, .5, .75, 1)]
        bm.faces.new([q[3], q[2], *r[::-1]])
        A.append(add('store', bm, mat('store_a', '#cfa9b8') if k % 2 else blanc, 1.))
    # 1 : porte de l'immeuble
    b = part(1)
    for lo, hi in (((-1.2, 0, 0), (-.72, .1, 3.0)), ((.72, 0, 0), (1.2, .1, 3.0)), ((-.72, 0, 2.7), (.72, .1, 3.0))): b('mur', lo, hi, stone)
    b('bandeau', (-1.2, -.07, 3.0), (1.2, .02, 3.1), trim); b('seuil', (-.8, -.3, 0), (.8, .2, .1), trim, .015)
    for x in (-.72, .58): b('chambranle', (x, -.07, .1), (x + .14, .1, 2.7), trim, .012)
    b('linteau', (-.72, -.07, 2.56), (.72, .1, 2.7), trim, .012)
    bois = mat('porte', '#a99cd0', noise=.05)
    for x in (-.58, .01):
        b('battant', (x, .12, .1), (x + .57, .17, 2.1), bois, .006)
        for z0, z1 in ((.25, .85), (1.0, 1.95)): b('panneau', (x + .09, .095, z0), (x + .48, .125, z1), bois, .012, 1.3)
    b('imposte', (-.58, .12, 2.14), (.58, .14, 2.56), vitre)
    for x in (-.3, -.01, .28): b('fer', (x, .1, 2.14), (x + .02, .12, 2.56), metal)
    A.append(boule('bouton', (6 + .07, .08, 1.05), (.03, .03, .03), osier, 3))
    # 2 : une vitrine au store baissé
    b = part(2)
    b('mur', (-1.2, 0, 2.6), (1.2, .1, 3.1), stone); b('bandeau', (-1.2, -.07, 3.0), (1.2, .02, 3.1), trim)
    for x in (-1.2, .98): b('pilier', (x, 0, 0), (x + .22, .1, 2.6), stone)
    b('allege', (-.98, 0, 0), (.98, .1, .6), stone); b('appui', (-1.02, -.08, .58), (1.02, .1, .64), trim, .01)
    for x in (-.98, -.02, .94): b('montant', (x, .05, .64), (x + .04, .1, 2.6), mat('menuiserie', '#efeaf7'))
    b('vitre', (-.98, .12, .64), (.98, .13, 1.2), vitre); b('store', (-.98, .1, 1.2), (.98, .115, 2.6), beurre)
    # 3 : trottoir et chaussée, une travée
    b = part(3)
    dalle = mat('trottoir', '#d5cde6', noise=.06)
    for k in range(3):
        for j in range(3): b('dalle', (-1.2 + k * .8 + .006, -.62 * (j + 1) + .006, -.12), (-.4 + k * .8 - .006, -.62 * j - .006, 0), dalle, .01, .9, drop='b')
    b('bordure', (-1.2, -2.06, -.2), (1.2, -1.87, 0), mat('bordure', '#cbc2e2', noise=.05), .02)
    b('chaussee', (-1.2, -4.5, -.2), (1.2, -2.06, -.13), mat('chaussee', '#b4acd4', noise=.08), 0, .5, drop='b')
    # 4 : réverbère
    X = 24
    A.append(lathe('mat_reverbere', [(0, 0), (.13, 0), (.13, .06), (.09, .12), (.075, .5), (.05, .6), (.035, .75), (.03, 2.7), (.05, 2.74), (.03, 2.8), (.02, 2.95)], metal, (X, 0, 0), 14, 1.))
    A.append(lathe('lanterne', [(.02, 2.93), (.09, 2.96), (.15, 3.34), (.17, 3.35), (.05, 3.5), (.02, 3.56), (0, 3.6)], metal, (X, 0, 0), 6, 1.))
    A.append(lathe('verre', [(.085, 2.975), (.146, 3.33)], mat('verre', '#fff0cf', emit=.35), (X, 0, 0), 6, 1.))
    # 5 : vélo avec son panier
    X = 30
    T = lambda n, pts, r, m, w=1.4, k=6, closed=False: A.append(tube(n, [(p[0] + X, p[1], p[2]) for p in pts], r, m, w, k, closed))
    cadre = mat('velo', '#a9c8ec')
    for cx in (-.52, .52):
        T('pneu', [(cx + .33 * math.cos(t), 0, .34 + .33 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)[:-1]], .016, metal, 1.4, 6, True)
        for t in np.linspace(0, math.pi, 6)[:-1]: T('rayon', [(cx - .32 * math.cos(t), 0, .34 - .32 * math.sin(t)), (cx + .32 * math.cos(t), 0, .34 + .32 * math.sin(t))], .003, blanc, .7, 4)
    for p, q in (((-.52, 0, .34), (-.2, 0, .8)), ((-.52, 0, .34), (-.05, 0, .3)), ((-.05, 0, .3), (-.2, 0, .86)), ((-.05, 0, .3), (.36, 0, .72)), ((-.18, 0, .72), (.36, 0, .72)), ((.52, 0, .34), (.32, 0, .96))): T('cadre', [p, q], .015, cadre)
    T('guidon', [(.18, .22, .98), (.34, .16, 1.0), (.33, 0, .99), (.34, -.16, 1.0), (.18, -.22, .98)], .011, metal)
    A.append(boule('selle', (X - .22, 0, .89), (.13, .07, .035), pot, 2))
    for s in (.0, .5, 1.): T('panier', [(.42 + .28 * math.cos(t) * .5 + .08, .16 * math.sin(t), .74 + .2 * s) for t in np.linspace(0, 2 * math.pi, 9)[:-1]], .012, osier, 1.2, 4, True)
    for t in np.linspace(0, 2 * math.pi, 13)[:-1]: T('panier', [(.5 + .14 * math.cos(t), .16 * math.sin(t), .74), (.5 + .14 * math.cos(t), .16 * math.sin(t), .94)], .009, osier, 1, 4)
    for d in (-1, 1): A.append(boule('pain', (X + .5 + d * .03, d * .03, 1.0), (.03, .03, .2), osier, 1.6, (.1 * d, .25, 0)))
    # 6 : jardinière de balcon
    b = part(6)
    b('bac', (-.42, -.09, 0), (.42, .09, .17), pot, .012, 1.4)
    A.append(feuilles(36, 0, .15, .4, .1, .24, 170, vert))
    for k in range(16): A.append(boule('fleur', (36 + random.uniform(-.38, .38), random.uniform(-.13, .08), .26 + .2 * random.random()), (.026,) * 3, random.choice((abricot, beurre, blanc)), 2, sub=1, hasard=.12))
    # 7 : grande plante en pot
    A.append(lathe('pot', [(0, 0), (.13, 0), (.17, .3), (.185, .3), (.185, .33), (.15, .33), (.14, .28), (0, .28)], pot, (42, 0, 0), 18, 1.4))
    for k in range(9):
        a = k * 2.4; T7 = [(42, 0, .28), (42 + .12 * math.cos(a), .12 * math.sin(a), .55 + .05 * (k % 3)), (42 + .26 * math.cos(a), .26 * math.sin(a), .72 + .1 * (k % 4))]
        A.append(tube('tige', T7, .006, vert, 1, 4)); A.append(feuilles(T7[2][0], T7[2][1], T7[2][2] - .15, .11, .11, .22, 16, vert, 1.8))
    # 8 : chat assis, de trois quarts
    poil = mat('chat', '#f0cdb0', noise=.08); X = 48
    A += [boule('chat', (X, 0, .1), (.085, .11, .1), poil, 3), boule('chat', (X, -.035, .19), (.062, .066, .11), poil, 3), boule('chat', (X, -.075, .315), (.056, .055, .05), poil, 4),
          boule('museau', (X, -.122, .3), (.024, .018, .017), blanc, 4), boule('poitrail', (X, -.085, .2), (.036, .03, .075), blanc, 3)]
    for d in (-1, 1):
        A.append(boule('patte', (X + d * .034, -.09, .07), (.019, .022, .075), poil, 3)); A.append(boule('oeil', (X + d * .024, -.122, .325), (.007, .006, .008), metal, 5, sub=1))
        A.append(lathe('oreille', [(.021, 0), (.012, .026), (0, .046)], poil, (X + d * .034, -.07, .348), 6, 4))
    A.append(tube('queue', [(X + .05, .07, .03), (X + .14, .0, .025), (X + .12, -.11, .025), (X + .04, -.15, .03)], .017, poil, 3, 8))
    # 9 : petit linge sur un fil de balcon
    X = 54
    A.append(tube('fil', [(X - .6, 0, .62), (X, 0, .585), (X + .6, 0, .62)], .004, metal, 1, 4))
    def linge(x, contour, m):
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((X + x + px, .012 * math.sin(px * 30 + x * 9), .6 + pz)) for px, pz in contour])
        A.append(add('linge', bm, m, 1.8))
        for d in (contour[0][0] * .8, -contour[0][0] * .8): A.append(box('pince', (X + x + d - .006, -.012, .57), (X + x + d + .006, .012, .62), osier, 0, 2))
    body = [(-.09, 0), (-.15, -.05), (-.115, -.1), (-.08, -.075), (-.085, -.2), (-.035, -.27), (.035, -.27), (.085, -.2), (.08, -.075), (.115, -.1), (.15, -.05), (.09, 0), (.04, -.025), (-.04, -.025)]
    linge(-.38, body, beurre); linge(0, [(-.13, 0), (-.13, -.3), (.13, -.3), (.13, 0)], lilas); linge(.37, body, abricot)
    # 10 : souche de cheminée
    b = part(10)
    b('souche', (-.5, -.2, 0), (.5, .2, .95), stone, .015); b('souche', (-.55, -.25, .95), (.55, .25, 1.05), trim, .015)
    for x in (-.33, 0, .33): A.append(lathe('mitron', [(.085, 0), (.07, .3), (.08, .32), (.08, .36), (.055, .36)], mat('cheminee', '#cda4b6', noise=.05), (60 + x, 0, 1.05), 12, 1))
    for i in (0, 1, 2):  # murs voisins et sol
        for s in (-1, 1): box('voisin', (i * 6 + s * 1.8 - .6, 0, 0), (i * 6 + s * 1.8 + .6, .1, 3.1), stone)
    for i in (0, 1, 2, 4, 5): box('sol', (i * 6 - 2.4, -3, -.1), (i * 6 + 2.4, 1, -.001), mat('trottoir', '#d5cde6', noise=.06))
    nuit()
    bake('rue', A, ATLAS, jour=matin)


# ---------- La chambre ----------
def lendemain():
    """8 h 40 : la lampe est éteinte, le jour rose entre par la fenêtre."""
    world(lin('#f7d9e2'), .55)
    for n in ('lampe', 'abat_jour_l'): bpy.data.objects[n].data.energy = 0
    bpy.data.materials['abat'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .12
    c = bpy.data.objects['ciel'].data; c.energy, c.color = 105, lin('#ffe9e2')
    s = bpy.data.lights.new('soleil', 'SUN'); s.angle, s.energy, s.color = .05, 1.5, lin('#ffd2c0')
    o = link(bpy.data.objects.new('soleil', s)); o.rotation_euler = (math.radians(62), 0, math.radians(-24))


def lea_assise():
    """Léa, assise de dos dans le fauteuil, bébé contre l'épaule. Le berceau reste vide."""
    butter, wood = mat('beurre', '#f6e3ae', image=f'{SRC}/rough_linen.jpg', scale=3.4, mix=.5, tint=2.2), mat('bois', '#eee3d8', noise=.03)
    P = lambda n: f'{SRC}/{n}.jpg'
    tissu = mat('fauteuil', '#cfc0ee', P('rough_linen'), 2.4, .45, tint=2.2, relief=froisse)
    F = Matrix.Translation((1.22, 2.98, 0)) @ Matrix.Rotation(math.radians(168), 4, 'Z')
    def rond(n, lo, hi, m, bev, w=1.6):
        o = box(n, lo, hi, m, bev, w, seg=5); o.data.transform(F); return o
    elle = [rond('assise', (-.33, -.36, .2), (.33, .26, .44), tissu, .07), rond('dossier', (-.4, .2, .16), (.4, .4, .86), tissu, .095, 2.4),
            rond('bras', (-.45, -.36, .16), (-.31, .3, .6), tissu, .065), rond('bras', (.31, -.36, .16), (.45, .3, .6), tissu, .065)]
    for x in (-.36, .36):
        for y in (-.28, .32): o = lathe('pied', [(0, 0), (.016, 0), (.026, .17), (0, .17)], wood, (x, y, 0), 10); o.data.transform(F); elle.append(o)
    with bpy.data.libraries.load(f'{OUT}/mere-epaule.blend') as (dispo, lib): lib.objects = [n for n in dispo.objects]
    peau, chev, robe = mat('peau', '#e9bfa6', noise=.03), mat('cheveux', '#6d4a52', noise=.12), mat('robe', '#b7cdee', P('rough_linen'), 2.6, .35, tint=2.2, relief=froisse)
    pose = F @ Matrix.Translation((0, .06, -.37))
    with bpy.data.libraries.load(f'{OUT}/mere-epaule.blend') as (dispo, lib2): lib2.scenes = dispo.scenes[:1]
    for k in ('main1', 'main2'):
        m = pose @ Matrix([list(lib2.scenes[0][k])[i:i + 4] for i in range(0, 16, 4)])
        print('MAIN', k, [round(v, 4) for v in m.translation], [round(v, 4) for l in m.to_3x3() for v in l], flush=True)
    bpy.data.scenes.remove(lib2.scenes[0])
    for o in lib.objects:
        # Mèches trop fines pour ce plan : elles flotteraient comme un trait
        if o.type not in ('MESH', 'CURVE') or o.name.startswith('meche'): continue
        link(o); bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); nom, mw = o.name, o.matrix_world.copy()
        dessin, groupes = o.data, {g.index: g.name for g in o.vertex_groups}
        bpy.data.objects.remove(o)
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        # Vue de dos : du corps, seuls la tête, le cou et la main droite se voient. Le reste percerait la robe allégée
        corps = nom.startswith('GEO')
        main = {bm.verts[v.index] for v in dessin.vertices if any(groupes[g.group] == 'hand.R' and g.weight > .3 for g in v.groups)} if corps else set()
        def cache(v):
            p = mw @ v.co
            return p.z < .74 or (corps and v not in main and (p.z < 1.35 or (p.z < 1.42 and abs(p.x) > .1)))
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if cache(v)], context='VERTS')
        for f in bm.faces: f.material_index = 0
        me.materials.clear()
        if not bm.faces: bm.free(); continue
        m = chev if nom.startswith(('cheveux', 'chignon', 'meche')) else robe if nom.startswith('peignoir') else butter if nom.startswith('bebe') and not nom.startswith(('bebe_tete', 'bebe_nez')) else peau
        bpy.data.meshes.remove(me)
        q = add('elle_' + nom, bm, m, 2.4, True); q.data.transform(pose @ mw)
        for k in ('geste1', 'geste2'):
            if k not in q.data.attributes: continue
            d = np.empty(len(q.data.vertices) * 3, np.float32); q.data.attributes[k].data.foreach_get('vector', d)
            q.data.attributes[k].data.foreach_set('vector', (d.reshape(-1, 3) @ np.array((pose @ mw).to_3x3()).T).astype(np.float32).ravel())
        garde = 4200 if m is robe else 3600 if corps else 2200
        if len(q.data.polygons) > garde: decimate(q, garde / len(q.data.polygons))
        elle.append(q)
    for o in elle: o['lot'] = 'elle'


def room():
    s = reset()
    P = lambda n: f'{SRC}/{n}.jpg'
    world(lin('#d3cbef'), .3)
    wall = mat('mur', '#ece3f7', noise=.02)
    wains = mat('soubassement', '#eeeaf0')
    white = mat('blanc', '#f6f1ee')
    floor = mat('parquet', '#ffe9d6', P('herringbone_parquet'), .62, .9, tint=3.5)
    linen = mat('lin', '#f4ecf2', P('rough_linen'), 2.2, .55, tint=2.2, relief=froisse)
    sage = mat('sauge', '#d6e8d8', P('rough_linen'), 2.6, .45, tint=2.2)
    piquee = mat('couette', '#d3e2f7', P('rough_linen'), 2.6, .4, tint=2.2, relief=pique)
    apricot = mat('abricot', '#fbdcc8', P('rough_linen'), 2.4, .5, tint=2.4)
    laine = mat('laine', '#fbd3b9', noise=.05, relief=tricot)
    lilac = mat('lilas', '#cfc3ea', P('rough_linen'), 3, .5, tint=2.2)
    butter = mat('beurre', '#f6e3ae', P('rough_linen'), 3.4, .5, tint=2.2)
    wood = mat('bois', '#eee3d8', noise=.03)
    brass = mat('laiton', '#d9b27c')
    x0, x1, y0, y1, hh = -2.5, 2.6, OD, 4.5, 2.85
    shell, props = [], []

    # Murs, sol, plafond
    def quad(n, pts, m, w=1.):
        bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in pts]); return add(n, bm, m, w)
    shell += [
        quad('sol', [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], floor, 1.6),
        quad('mur_fond', [(x0, y1, 0), (x1, y1, 0), (x1, y1, hh), (x0, y1, hh)], wall),
        quad('mur_g', [(x0, y0, 0), (x0, y1, 0), (x0, y1, hh), (x0, y0, hh)], wall, .6),
        quad('mur_d', [(x1, y1, 0), (x1, y0, 0), (x1, y0, hh), (x1, y1, hh)], wall, .7),
        quad('plafond', [(x0, y1, hh), (x1, y1, hh), (x1, y0, hh), (x0, y0, hh)], white, .25),
        quad('mur_f1', [(x0, y0, 0), (x0, y0, hh), (-OW, y0, hh), (-OW, y0, 0)], wall, .4),
        quad('mur_f2', [(OW, y0, 0), (OW, y0, hh), (x1, y0, hh), (x1, y0, 0)], wall, .4),
        quad('mur_f3', [(-OW, y0, OT), (-OW, y0, hh), (OW, y0, hh), (OW, y0, OT)], wall, .4),
    ]
    # Soubassement mouluré, plinthe, corniche
    for a, b_, w in (((x0, y1 - .02, 0), (x1, y1, .14), 1), ((x0, y0, 0), (x0 + .02, y1, .14), .6), ((x0, y1 - .03, .92), (x1, y1, .96), 1), ((x0, y0, .92), (x0 + .03, y1, .96), .6),
                     ((x0, y1 - .1, hh - .1), (x1, y1, hh), .6), ((x0, y0, hh - .1), (x0 + .1, y1, hh), .5)):
        shell.append(box('moulure', a, b_, wains, 0, w * 2, drop='k'))
    def panel(ax, a, b_, z0, z1):
        for lo, hi in (((a, z0), (b_, z0 + .022)), ((a, z1 - .022), (b_, z1)), ((a, z0 + .022), (a + .022, z1 - .022)), ((b_ - .022, z0 + .022), (b_, z1 - .022))):
            if ax == 'y': shell.append(box('cadre', (lo[0], y1 - .014, lo[1]), (hi[0], y1, hi[1]), wains, 0, 2.4, drop='k'))
            else: shell.append(box('cadre', (x0, lo[0], lo[1]), (x0 + .014, hi[0], hi[1]), wains, 0, 1.6))
    for a, b_ in ((-2.4, -1.75), (-1.6, .1), (.25, 1.0), (1.15, 2.5)): panel('y', a, b_, .22, .84)
    for a, b_ in ((-2.4, -1.75), (-1.6, .1), (.25, 1.65), (1.8, 2.5)): panel('y', a, b_, 1.08, 2.62)
    for a, b_ in ((.5, 1.7), (1.85, 3.05), (3.2, 4.4)): panel('x', a, b_, .22, .84); panel('x', a, b_, 1.08, 2.62)

    # Lit défait
    bx0, bx1, by0, by1 = -1.72, -.22, 2.45, 4.42
    sommier = box('sommier', (bx0, by0, .16), (bx1, by1, .34), wood, .015)
    matelas = box('matelas', (bx0 + .02, by0 + .02, .34), (bx1 - .02, by1, .55), white, .06, seg=4)
    tete = box('tete', (bx0 - .04, by1, .16), (bx1 + .04, y1 - .02, 1.12), wood, .03, seg=3)
    shell += [sommier, matelas, tete]
    shell += [lathe('pied', [(0, 0), (.022, 0), (.032, .17), (0, .17)], wood, (x, y, 0), 12) for x in (bx0 + .08, bx1 - .08) for y in (by0 + .08, by1 - .08)]
    ground = box('sol_col', (x0, y0, -.1), (x1, y1, 0), white)
    couette = cloth('couette', (2.0, 1.7), 120, Matrix.LocRotScale(V((-.88, 3.1, .72)), Euler((.03, .02, .07)), None), [matelas, sommier, ground], piquee, 60, 2.2, .06, .03, quality=7, stiff=.5, shrink=-.025)
    shell.append(couette)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/throw_pillows_01/throw_pillows_01.gltf')
    pil = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    for i, o in enumerate(pil[:2]):
        o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
        co = np.array([v.co for v in o.data.vertices]); c, d = (co.min(0) + co.max(0)) / 2, co.max(0) - co.min(0)
        o.data.transform(Matrix.Translation(-V(c)))
        th = int(np.argmin(d))
        if th == 1: o.data.transform(Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4())
        if th == 0: o.data.transform(Euler((0, math.pi / 2, 0)).to_matrix().to_4x4())
        k = .62 / max(d)
        o.data.transform(Matrix.LocRotScale(V(((-1.32, 4.18, .78), (-.62, 4.12, .75))[i]), Euler(((1.05, 0, .06), (.8, .1, -.3))[i]), V((k * 1.05, k * .8, k))))
        o.data.materials.clear(); o.data.materials.append((linen, lilac)[i]); o['poids'] = 1.3; o['uv'] = 1
        shell.append(o)

    # Tapis
    tapis = box('tapis', (-1.9, .75, 0), (.75, 2.2, .014), mat('tapis', '#ddd3ef', P('rough_linen'), 1.4, .75, tint=2.3), .006, 1.2, drop='b')
    shell.append(tapis)

    # Valise ouverte, à moitié défaite
    vx, vy, L, D = -1.02, 1.62, .74, .5
    cuir, doubl = mat('cuir', '#b9a6dc', noise=.05), mat('doublure', '#f3e2d6', P('rough_linen'), 4, .4, tint=2.2)
    rot = Matrix.Rotation(-.22, 4, 'Z')
    base = Matrix.Translation((vx, vy, .016)) @ rot
    def tray(h, m):
        """Coque ouverte aux coins ronds."""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = V((v.co.x * L, v.co.y * D, (v.co.z + .5) * h))
        up = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > .01]
        bmesh.ops.bevel(bm, geom=up, offset=.07, segments=6, affect='EDGES')
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > .9], context='FACES_ONLY')
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and all(v.co.z < .001 for v in e.verts)], offset=.02, segments=3, affect='EDGES')
        o = add('coque', bm, m, 3.4, True); o.data.materials.append(doubl)
        so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness, so.offset, so.material_offset = .012, -1, 1
        apply(o); return o
    bas = tray(.17, cuir); bas.data.transform(base)
    haut = tray(.075, cuir)
    hinge = Matrix.Translation((0, D / 2, .175)) @ Matrix.Rotation(math.radians(-108), 4, 'X') @ Matrix.Translation((0, D / 2, -.075)) @ Matrix.Translation((0, 0, .075)) @ Matrix.Rotation(math.pi, 4, 'X') 
    haut.data.transform(base @ hinge)
    props += [bas, haut]
    def on(o): o.data.transform(base); return o
    rim = []
    props.append(on(tube('poignee', [(-.08, -D / 2 - .003, .1), (-.07, -D / 2 - .035, .1), (.07, -D / 2 - .035, .1), (.08, -D / 2 - .003, .1)], .009, brass, 3, 8)))
    for sx in (-.24, .24): props.append(on(box('fermoir', (sx - .025, -D / 2 - .008, .12), (sx + .025, -D / 2 + .002, .165), brass, .004, 3)))
    # Piles de linge : draps pliés, un peu de travers
    def folded(x, y, z, w, d, n, mats, r):
        out = []
        for i in range(n):
            h = random.uniform(.016, .024)
            o = box('linge', (-w / 2, -d / 2, 0), (w / 2, d / 2, h), mats[i % len(mats)], h * .46, 3, seg=3)
            for v in o.data.vertices: v.co.z += .004 * math.sin(v.co.x * 21 + i) + .003 * math.sin(v.co.y * 27 + i * 2)
            move(o, (x + random.uniform(-.008, .008), y + random.uniform(-.008, .008), z), (0, 0, r + random.uniform(-.09, .09))); z += h * .93
            out.append(o)
        return out
    stack = folded(-.2, .02, .016, .25, .34, 6, [linen, butter, lilac], .03) + folded(.09, .1, .016, .22, .22, 4, [apricot, linen], -.08)
    # Une minuscule paire de chaussons et un body plié
    for o in stack: on(o); props.append(o)
    # Un gilet qui déborde
    gilet = cloth('gilet', (.52, .62), 60, base @ Matrix.LocRotScale(V((.2, -.12, .34)), Euler((.1, .05, .35)), None), [bas, ground] + stack, apricot, 60, 3, .02, .007, stiff=.25)
    props.append(gilet)
    body = cloth('lange', (.42, .42), 44, Matrix.LocRotScale(V((-.42, 1.02, .2)), Euler((.05, .1, .7)), None), [ground, tapis], butter, 45, 2.2, .05, .006, stiff=.15, shrink=-.12)
    props.append(body)
    def bootie(x, y, r):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1)
        for v in bm.verts:
            p = v.co.copy(); toe = max(0, -p.y)
            v.co = V((p.x * .024 * (1 - .1 * toe), p.y * .044, max(0, p.z * (.03 if p.y > 0 else .022) + .02)))
        o = add('chausson', bm, butter, 4, True); move(o, (x, y, .016), (0, 0, r))
        c = tube('revers', [(.02 * math.cos(a), .02 + .02 * math.sin(a), .046) for a in np.linspace(0, 2 * math.pi, 9)[:-1]], .006, linen, 4, 8, True); move(c, (x, y, .016), (0, 0, r))
        return [o, c]
    props += bootie(-.36, 1.3, .3) + bootie(-.28, 1.27, -.15)

    # Table de nuit CC0, repeinte
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/painted_wooden_nightstand/painted_wooden_nightstand.gltf')
    t = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    tn, tz = (.2, 4.2), .56
    allv = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in t])
    c, d = (allv.min(0) + allv.max(0)) / 2, allv.max(0) - allv.min(0)
    for o in t:
        o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
        o.data.transform(Matrix.LocRotScale(V((tn[0], tn[1], 0)), None, V((.5 / d[0], .46 / d[1], tz / d[2]))) @ Matrix.Translation((-c[0], -c[1], -allv.min(0)[2])))
        o.data.materials.clear(); o.data.materials.append(mat('table', '#dbe8dc', noise=.035)); o['poids'] = 2.4
        props.append(o)
    # Tasse froide : trait de thé séché, cuillère
    ceram = mat('ceramique', '#f8efe6', noise=.02)
    cx, cy = .3, 4.1
    props.append(lathe('tasse', [(0, .004), (.026, .004), (.03, 0), (.034, .012), (.041, .05), (.043, .088), (.0445, .09), (.0405, .088), (.038, .05), (.032, .02), (0, .014)], ceram, (cx, cy, tz), 48, 7))
    props.append(lathe('the', [(0, .058), (.0383, .058)], mat('the', '#b98a6c'), (cx, cy, tz), 48, 6))
    props.append(tube('anse', [(cx + .040, cy - .005, tz + .072), (cx + .07, cy - .012, tz + .066), (cx + .066, cy - .01, tz + .032), (cx + .036, cy - .004, tz + .024)], .0055, ceram, 7, 12))
    props.append(lathe('soucoupe', [(0, .004), (.03, .004), (.068, .013), (.072, .014), (.068, .009), (.032, 0), (0, 0)], ceram, (cx, cy, tz), 48, 5))
    for i in (0,):
        tube_ = tube('cuillere', [(cx - .055, cy - .05, tz + .016), (cx - .02, cy - .066, tz + .017), (cx + .045, cy - .06, tz + .021)], .0025, brass, 6, 8); props.append(tube_)
    # Le téléphone passe de la table à sa main : la page le dessine elle-même
    # Petit pot et livre
    livre = box('livre', (-.075, -.105, 0), (.075, .105, .022), lilac, .003, 4); move(livre, (.1, 4.29, tz), (0, 0, -.12)); props.append(livre)
    pages = box('pages', (-.07, -.1, .003), (.078, .102, .019), white, 0, 4); move(pages, (.1, 4.29, tz), (0, 0, -.12)); props.append(pages)
    props.append(lathe('vase', [(0, 0), (.03, 0), (.042, .03), (.04, .07), (.018, .11), (.022, .13), (.016, .125), (0, .11)], mat('vase', '#c7d9ef'), (.36, 4.32, tz), 36, 3))
    for i in range(7):
        a = i * 2.4; r = .03 + .012 * i
        p = V((.36, 4.32, tz + .12)); q = p + V((r * math.cos(a), r * math.sin(a) * .6, .16 + .02 * (i % 3)))
        props.append(tube('tige', [p, p.lerp(q, .55) + V((0, 0, .02)), q], .0016, mat('tige', '#a9c4a6'), 2, 4))
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=.013)
        for v in bm.verts: v.co *= random.uniform(.8, 1.15)
        o = add('fleur', bm, butter if i % 2 else apricot, 2, True); move(o, q); props.append(o)

    # Berceau à barreaux
    c0, c1, e0, e1 = .82, 1.92, 3.72, 4.34
    r = .016
    for x in (c0, c1):
        for y in (e0, e1): props.append(lathe('montant', [(0, 0), (.018, 0), (.022, .05), (.022, .9), (.028, .92), (.026, .95), (0, .965)], white, (x, y, 0), 16, 1.6))
    for y in (e0, e1):
        for z, rr in ((.3, .017), (.86, .021)): props.append(tube('lisse', [(c0, y, z), (c1, y, z)], rr, white, 1.6, 12))
        for i in range(1, 15): props.append(tube('barreau', [(c0 + (c1 - c0) * i / 15, y, .3), (c0 + (c1 - c0) * i / 15, y, .86)], .0085, white, 1.6 if y == e0 else 1, 8))
    for x in (c0, c1):
        props.append(tube('tete_lit', [(x, e0, .9), (x, (e0 + e1) / 2, .99), (x, e1, .9)], .019, white, 1.6, 12))
        props.append(tube('lisse', [(x, e0, .3), (x, e1, .3)], .017, white, 1.4, 12))
        for i in range(1, 7):
            y = e0 + (e1 - e0) * i / 7; props.append(tube('barreau', [(x, y, .3), (x, y, .9 + .085 * math.sin(math.pi * i / 7))], .0085, white, 1.4, 8))
    mat_b = box('matelas_b', (c0 + .03, e0 + .03, .33), (c1 - .03, e1 - .03, .43), linen, .025, 1.8, seg=3); props.append(mat_b)
    # Rien d'autre dans le berceau, ni posé dessus : ce serait contraire aux règles de couchage sûr
    plaid = cloth('plaid', (.62, 1.05), 64, Matrix.LocRotScale(V((-.5, 2.75, .95)), Euler((0, 0, .32)), None),
                  [couette, sommier, ground], laine, 60, 2.2, .02, .012, stiff=.9)
    shell.append(plaid)
    # Franges, nouées sur les deux petits côtés du plaid
    rep = np.empty(len(plaid.data.vertices) * 3, np.float32); plaid.data.attributes['repos'].data.foreach_get('vector', rep); rep = rep.reshape(-1, 3)
    pos = np.array([v.co for v in plaid.data.vertices])
    for bout in (-1, 1):
        for fx in np.linspace(-.3, .3, 25):
            def pres(y): return V(pos[np.argmin((rep[:, 0] - fx) ** 2 + (rep[:, 1] - y) ** 2)])
            p, q = pres(bout * .525), pres(bout * .47)
            d = (p - q).normalized(); e = p + d * .035 + V((random.uniform(-.006, .006), random.uniform(-.006, .006), -.012))
            shell.append(tube('frange', [p, e, e + d * .02 + V((0, 0, -.022))], .0042, laine, 1.4, 4))
    bpy.data.objects.remove(ground)

    # Le long du mur de droite, là où la caméra se retourne : la lampe, une commode, ses affaires
    elle_mur = []
    lx, ly = 2.22, 1.5
    elle_mur.append(lathe('lampadaire', [(0, 0), (.15, 0), (.15, .02), (.02, .035), (.011, .06), (.011, 1.5), (0, 1.5)], brass, (lx, ly, 0), 20, 1.6))
    elle_mur.append(lathe('abat_jour', [(.23, 1.3), (.15, 1.62)], mat('abat', '#ffe6c4', emit=1.15), (lx, ly, 0), 32, 5))
    com = mat('commode', '#cfe0f2', noise=.03)
    elle_mur.append(box('commode', (2.12, 2.3, .08), (2.58, 3.4, .84), com, .012, 1.3)); elle_mur.append(box('dessus', (2.09, 2.27, .84), (2.6, 3.43, .875), wood, .008, 1.4))
    for y in (2.33, 2.87):
        for z in (.12, .37, .6):
            elle_mur.append(box('tiroir', (2.105, y, z), (2.125, y + .5, z + (.22 if z < .5 else .2)), com, .008, 1.6)); elle_mur.append(boule('bouton', (2.095, y + .25, z + .11), (.013,) * 3, brass, 3))
    elle_mur += folded(2.34, 2.62, .875, .2, .26, 5, [butter, linen, apricot], 1.5)
    elle_mur.append(lathe('pot', [(0, 0), (.06, 0), (.08, .13), (.085, .13), (.07, .12), (0, .12)], mat('vase', '#c7d9ef'), (2.36, 3.16, .875), 24, 2))
    elle_mur.append(feuilles(2.36, 3.16, 1.0, .1, .13, .3, 80, mat('tige', '#a9c4a6'), 2))
    for y, z, l, h, c in ((2.55, 1.3, .3, .4, butter), (2.95, 1.42, .24, .24, lilac), (3.0, 1.12, .3, .22, apricot)):
        elle_mur.append(box('cadre_photo', (2.575, y - l / 2, z), (2.6, y + l / 2, z + h), wood, .004, 2)); elle_mur.append(box('photo', (2.568, y - l / 2 + .03, z + .03), (2.577, y + l / 2 - .03, z + h - .03), c, 0, 2))
    props += elle_mur

    # Tissus et accessoires allégés
    for o in shell + props:
        n, garde = len(o.data.polygons), 9000 if o.name.startswith('couette') else 5000 if o.name.startswith('plaid') else 2600
        if n > garde: decimate(o, garde / n)

    # Lumière : une lampe basse hors champ, le ciel lilas par la fenêtre
    point('lampe', (2.25, 1.55, 1.35), .14, '#ffdcb8', 34)
    area('abat_jour_l', (2.25, 1.55, 1.6), (2.0, 1.8, 3), .3, '#ffe0c0', 15)
    f = area('ciel', (0, OD - .1, 1.4), (0, 4, .8), 1, '#c4c0f4', 30); f.data.shape, f.data.size, f.data.size_y = 'RECTANGLE', 1.1, 2.2
    for ob in shell: ob['lot'] = 'murs'
    for ob in props: ob['lot'] = 'objets'
    lea_assise()
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/chambre.blend')
    lumieres()


def soir():
    for n, e in (('lampe', 34), ('abat_jour_l', 15)): bpy.data.objects[n].data.energy = e
    bpy.data.materials['abat'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.15
    c = bpy.data.objects['ciel'].data; c.energy, c.color = 30, lin('#c4c0f4'); world(lin('#d3cbef'), .3)
    if 'soleil' in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects['soleil'])


def lumieres():
    """Un lot après l'autre : la nuit d'abord, puis le matin."""
    if os.environ.get('SANS_CALCUL'): return
    lots = os.environ.get('LOTS', 'elle,murs,objets').split(',')
    # La lumière de la chambre est douce : une image deux fois plus petite suffit
    for nom, taille, light in (('elle', ATLAS // 2, None), ('murs', ATLAS, ATLAS // 2), ('objets', ATLAS, ATLAS // 2)):
        if nom in lots: soir(); bake(nom, [o for o in bpy.context.scene.objects if o.get('lot') == nom], taille, light, jour=lendemain)


def reprendre():
    """Repart de chambre.blend, tissus déjà posés : seule Léa est reconstruite."""
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/chambre.blend')
    for o in list(bpy.context.scene.objects):
        if o.get('lot') == 'elle': bpy.data.objects.remove(o)
    lea_assise()
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/chambre.blend')
    lumieres()


# ---------- La mère derrière le voilage ----------
def mere():
    """Elle berce, éclairée par la lampe derrière elle. Le voile et le flou sont ajoutés ensuite."""
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/mere-bras.blend')
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 64; s.cycles.use_denoising = True
    w = bpy.data.worlds.new('m'); s.world = w; w.use_nodes = True
    world(lin('#b9a8e0'), .5)
    m = {'peau': mat('peau', '#e7b89c'), 'chev': mat('cheveux', '#54363f'), 'robe': mat('robe', '#8f7fc0'), 'lange': mat('lange', '#fff1cf')}
    for o in list(s.objects):
        n = o.name
        k = 'chev' if n.startswith(('cheveux', 'chignon', 'meche')) else 'robe' if n.startswith('peignoir') else 'lange' if n.startswith('bebe') and not n.startswith(('bebe_tete', 'bebe_nez')) else 'peau'
        if hasattr(o.data, 'materials'): o.data.materials.clear(); o.data.materials.append(m[k])
        o.matrix_world = Matrix.Rotation(math.radians(-14), 4, 'Z') @ o.matrix_world
    area('lampe', (1.1, 1.6, 1.9), (0, 0, 1.2), .5, '#ffcf9a', 90)
    area('lampe2', (-1.5, .9, 1.7), (0, 0, 1.2), .6, '#ffc18a', 45)
    area('face', (.3, -2.5, 1.9), (0, 0, 1.1), 1.2, '#ffe2cc', 26)
    c = bpy.data.cameras.new('c'); c.type, c.ortho_scale = 'ORTHO', 2.2
    cam = bpy.data.objects.new('c', c); s.collection.objects.link(cam); s.camera = cam
    cam.location, cam.rotation_euler = (0, -3, 1.0), (math.pi / 2, 0, 0)
    s.render.resolution_x = s.render.resolution_y = 1024
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format, s.render.image_settings.color_mode = 'PNG', 'RGBA'
    s.render.filepath = f'{OUT}/mere.png'
    bpy.ops.render.render(write_still=True)
    print('MERE ok', flush=True)


if __name__ == '__main__':
    for nom in PARTS: {'mere': mere, 'facade': facade, 'rue': rue, 'chambre': room, 'reprendre': reprendre}[nom]()
