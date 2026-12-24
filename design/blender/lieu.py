"""Construit la façade et la chambre, calcule leur lumière avec Cycles, puis exporte le tout.

Usage : blender -b -P lieu.py -- <sources> <mere.blend> <dossier de travail> [façade|chambre|ombre ...]
Sorties : une géométrie par lot (.npz), l'albédo et la lumière en images flottantes (.npy).
Le mélange final est fait par assemble.py. Axes de Blender : x à droite, y vers la chambre, z en haut.
"""
import bpy, bmesh, math, os, random, sys, time
import numpy as np
from mathutils import Vector as V, Matrix, Euler

args = sys.argv[sys.argv.index('--') + 1:]
SRC, MERE, OUT = args[:3]
PARTS = args[3:] or ['facade', 'chambre', 'ombre']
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


def mat(name, color, image=None, scale=1., mix=1., tint=None, noise=0., emit=None):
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
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(color), 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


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
    for v in bm.verts:
        x, y = v.co.x * size[0], v.co.y * size[1]
        v.co = V((x, y, rumple * (math.sin(x * 9 + y * 5 + size[0] * 7) + math.sin(y * 13 - x * 6)) + random.uniform(-.002, .002)))
    o = add(name, bm, m, weight, True)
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
def bake(batch, objects, size, light=None):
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
        np.save(f'{OUT}/{batch}_{kind.lower()}.npy', a)
        return a
    run('ALBEDO', size, 6, {'COLOR'})
    run('EMIT', light, 1)
    L = run('LUMIERE', light, SAMPLES, {'DIRECT', 'INDIRECT'})
    np.save(f'{OUT}/{batch}_lumiere.npy', denoise(fill(L)))
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].uv.foreach_get('vector', uv)
    np.savez(f'{OUT}/{batch}.npz', tri=tri, vi=vi, co=co.reshape(-1, 3), uv=uv.reshape(-1, 2))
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
    sh = mat('volet', '#bccbe2', noise=.04)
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
    for s in (-1, 1):
        for x1, x2 in ((0, .035), (OW - .05, OW)):
            a, c = sorted((s * x1, s * x2)); b('vantail', (a, yy, OB), (c, yy + .05, OT), frame, .006)
        for zc, h in ((OB, .16), (.98, .03), (1.66, .03), (OT - .06, .06)):
            a, c = sorted((s * .03, s * (OW - .04))); b('vantail', (a, yy + .005, zc), (c, yy + .045, zc + h), frame, .004)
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


def facade():
    reset()
    world(lin('#d8d6f0'), .62)
    objs, ranges = [], {}
    for i, k in enumerate('abc'):
        for o in bay(i * 6, k): o['lot'] = k; objs.append(o)
    for o in crown(18): o['lot'] = 't'; objs.append(o)
    for i in range(4):  # murs voisins, pour des ombres justes au bord
        for s in (-1, 1):
            link_only = box('voisin', (i * 6 + s * 1.8 - .6, 0, -1), (i * 6 + s * 1.8 + .6, .1, 4), mat('pierre', '#dcd4ea', noise=.07))
        box('dessous', (i * 6 - 1.2, 0, -1), (i * 6 + 1.2, .1, -.001), mat('pierre', '#dcd4ea', noise=.07))
        if i < 3: box('dessus', (i * 6 - 1.2, -.07, H + .001), (i * 6 + 1.2, .1, H + 1), mat('pierre', '#dcd4ea', noise=.07))
    s = bpy.data.lights.new('lune', 'SUN')
    s.angle, s.energy, s.color = .22, 1.5, lin('#dfe6ff')
    so = link(bpy.data.objects.new('lune', s)); so.rotation_euler = (math.radians(52), 0, math.radians(-38))
    # Sa lampe, à travers le voilage : une surface chaude dans l'embrasure
    v = area('voilage', (12, OD + .02, 1.27), (12, -2, 1.2), 1, '#ffd2a6', 30)
    v.data.shape, v.data.size, v.data.size_y = 'RECTANGLE', 1.1, 2.2
    bake('facade', objs, 2048)


# ---------- La chambre ----------
def room():
    s = reset()
    P = lambda n: f'{SRC}/{n}.jpg'
    world(lin('#d3cbef'), .16)
    wall = mat('mur', '#f3ede4', noise=.02)
    wains = mat('soubassement', '#eeeaf0')
    white = mat('blanc', '#f6f1ee')
    floor = mat('parquet', '#ffe9d6', P('herringbone_parquet'), .62, .9, tint=3.5)
    linen = mat('lin', '#f4ecf2', P('rough_linen'), 2.2, .55, tint=2.2)
    sage = mat('sauge', '#d6e8d8', P('rough_linen'), 1.1, .8, tint=2.2)
    apricot = mat('abricot', '#fbdcc8', P('rough_linen'), 1.2, .7, tint=2.4)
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
        quad('mur_d', [(x1, y1, 0), (x1, y0, 0), (x1, y0, hh), (x1, y1, hh)], wall, .25),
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
        for lo, hi in (((a, z0), (b_, z0 + .022)), ((a, z1 - .022), (b_, z1)), ((a, z0), (a + .022, z1)), ((b_ - .022, z0), (b_, z1))):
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
    couette = cloth('couette', (1.95, 1.6), 104, Matrix.LocRotScale(V((-.88, 3.1, .72)), Euler((.03, .02, .07)), None), [matelas, sommier, ground], sage, 60, 1.9, .05, .02, quality=7, stiff=.55, shrink=-.06)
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
    # Téléphone, écran vers le haut
    tel = box('telephone', (-.036, -.075, 0), (.036, .075, .008), mat('coque_tel', '#5b4d74'), .0035, 7, seg=3); move(tel, (.115, 4.09, tz), (0, 0, .28)); props.append(tel)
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
                  [couette, sommier, ground], apricot, 60, 1.8, .012, .01, stiff=2.5)
    shell.append(plaid)
    bpy.data.objects.remove(ground)

    # Tissus et accessoires allégés
    for o in shell + props:
        n = len(o.data.polygons)
        if n > 9000: decimate(o, 9000 / n)

    # Lumière : une lampe basse hors champ, le ciel lilas par la fenêtre
    point('lampe', (2.25, 1.55, 1.35), .14, '#ffdcb8', 60)
    area('abat_jour', (2.25, 1.55, 1.6), (2.0, 1.8, 3), .3, '#ffe0c0', 15)
    f = area('ciel', (0, OD - .1, 1.4), (0, 4, .8), 1, '#c4c0f4', 30); f.data.shape, f.data.size, f.data.size_y = 'RECTANGLE', 1.1, 2.2
    for ob in shell: ob['x'] = 1
    bake('murs', shell, 2048)
    bake('objets', props, 2048)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/chambre.blend')


# ---------- L'ombre de la mère sur le voilage ----------
def shadow():
    bpy.ops.wm.open_mainfile(filepath=MERE)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 256; s.cycles.use_denoising = True
    w = bpy.data.worlds.new('m'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0
    a = math.radians(72)
    for o in list(s.objects):
        o.matrix_world = Matrix.Rotation(-a, 4, 'Z') @ o.matrix_world
    # Voilage translucide : la lampe est derrière elle, on regarde depuis la rue
    m = bpy.data.materials.new('voile'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    t, out = n.new('ShaderNodeBsdfTranslucent'), n.new('ShaderNodeOutputMaterial'); l.new(t.outputs[0], out.inputs[0])
    t.inputs[0].default_value = (1, 1, 1, 1)
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0, -.42, 1), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(m)
    d = bpy.data.lights.new('lampe', 'AREA'); d.shape, d.size, d.energy = 'DISK', .16, 400
    o = bpy.data.objects.new('lampe', d); s.collection.objects.link(o); o.location = (-.1, 4.2, 1.45); o.rotation_euler = (V((0, -1, .95)) - o.location).to_track_quat('-Z', 'Y').to_euler()
    c = bpy.data.cameras.new('c'); c.type, c.ortho_scale = 'ORTHO', 2.2
    cam = bpy.data.objects.new('c', c); s.collection.objects.link(cam); s.camera = cam
    cam.location, cam.rotation_euler = (0, -3, 1.0), (math.pi / 2, 0, 0)
    s.render.resolution_x = s.render.resolution_y = 1024
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.file_format, s.render.image_settings.color_mode = 'OPEN_EXR', 'RGB'
    s.render.filepath = f'{OUT}/ombre.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(s.render.filepath); im.colorspace_settings.name = 'Non-Color'
    p = np.empty(1024 * 1024 * im.channels, np.float32); im.pixels.foreach_get(p)
    np.save(f'{OUT}/ombre.npy', p.reshape(1024, 1024, im.channels)[..., 0])
    print('OMBRE ok', flush=True)


if 'ombre' in PARTS: shadow()
if 'facade' in PARTS: facade()
if 'chambre' in PARTS: room()
