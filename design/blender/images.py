"""Prépare les images des sections de lecture et les pièces vues derrière les fenêtres.

Usage : blender -b -P images.py -- <sources> <dossier de travail> [prepare body ... matin escalier bureau cour boites linge tasses valise nuit]
Le dossier de travail contient chambre.blend et les silhouettes, préparées par silhouettes.sh. Sorties : <travail>/images/*.png,
converties en WebP par assemble.py.
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector as V, Matrix, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import lieu as L
from lieu import mat, box, lathe, tube, boule, feuilles, add, move, area, point, lin, world, link, OW, OB, OT, OD, W, H

SRC, OUT = L.SRC, f'{L.OUT}/images'
os.makedirs(OUT, exist_ok=True)
ECH = int(os.environ.get('SAMPLES', 32))
REDUC = float(os.environ.get('REDUC', 1))
P = lambda n: f'{SRC}/{n}.jpg'


# ---------- Matières et meubles ----------
def m_(nom):
    T = {
        'bois': dict(color='#ecd2b4', noise=.05), 'bois_clair': dict(color='#f7ead8', noise=.03), 'blanc': dict(color='#fdf6ee'), 'laiton': dict(color='#dcae6e'),
        'prune': dict(color='#6b5a86'), 'papier': dict(color='#fffaf0'), 'ceram': dict(color='#f9efe4', noise=.02), 'terre': dict(color='#e8b195', noise=.05), 'vert': dict(color='#9ac79c', noise=.14),
        'osier': dict(color='#e3c196', noise=.1), 'pain': dict(color='#dba36a', noise=.12), 'cafe': dict(color='#9a6a50'), 'verre': dict(color='#d8e9f7'),
        'peau': dict(color='#e9bfa6'), 'cheveux': dict(color='#6d4a52', noise=.12),
        'parquet': dict(color='#ffe9d6', image=P('herringbone_parquet'), scale=.62, mix=.9, tint=3.5),
        'lampe': dict(color='#ffe3b4', emit=1.6),
    }
    if nom in T: return mat(nom, **T[nom])
    c = {'lilas': '#cfc0f0', 'brume': '#bcd6f3', 'abricot': '#fcc9a8', 'beurre': '#fbe3a0', 'sauge': '#bfdfc0', 'craie': '#fff8ee', 'rose': '#f5c6cf'}
    base, _, sorte = nom.partition('_')
    if sorte == 'tissu': return mat(nom, c[base], P('rough_linen'), 2.4, .4, tint=2.2, relief=L.froisse)
    if sorte == 'laine': return mat(nom, c[base], noise=.04, relief=L.froisse)
    if sorte == 'mur':  # la lumière rebondit d'un mur à l'autre et sature la couleur : on part plus clair
        return mat(nom, {'lilas': '#e6defa', 'brume': '#dcebfb', 'abricot': '#fee5d6', 'beurre': '#fdf2d0', 'sauge': '#e2f0e1', 'rose': '#fbe4e7'}[base], noise=.02)
    return mat(nom, c[base], noise=.02)


def B(lo, hi, m, bev=.008, seg=2): return box('b', lo, hi, m_(m), bev, seg=seg)
def Lx(profil, m, loc, n=28): return lathe('l', profil, m_(m), loc, n)


def table(x, y, z, l, p, m='bois'):
    B((x - l / 2, y - p / 2, z - .035), (x + l / 2, y + p / 2, z), m, .01)
    for sx in (-1, 1):
        for sy in (-1, 1): B((x + sx * (l / 2 - .05) - .02, y + sy * (p / 2 - .05) - .02, 0), (x + sx * (l / 2 - .05) + .02, y + sy * (p / 2 - .05) + .02, z - .035), m, .004)


def fauteuil(x, y, a, tissu, coussin=None):
    F = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Z')
    for lo, hi, bev in (((-.34, -.36, .18), (.34, .28, .44), .07), ((-.4, .2, .16), (.4, .4, 1.0), .095), ((-.45, -.36, .16), (-.31, .3, .62), .065), ((.31, -.36, .16), (.45, .3, .62), .065)):
        o = B(lo, hi, tissu, bev, 5); o.data.transform(F)
    for px, py in ((-.36, -.28), (.36, -.28), (-.33, .32), (.33, .32)):
        o = Lx([(0, 0), (.016, 0), (.028, .18), (0, .18)], 'bois', (px, py, 0), 12); o.data.transform(F)
    if coussin: o = boule('coussin', (0, .1, .62), (.24, .09, .2), m_(coussin), rot=(-.25, 0, .1), sub=4); o.data.transform(F)


def chaise(x, y, a, m='bois', assise='abricot'):
    F = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Z')
    o = [B((-.21, -.2, .43), (.21, .21, .47), assise, .015)]
    for sx in (-1, 1):
        o += [B((sx * .19 - .015, -.19, 0), (sx * .19 + .015, -.16, .44), m, .004), B((sx * .19 - .015, .18, 0), (sx * .19 + .015, .21, .92), m, .004)]
    for z in (.62, .74, .86): o.append(B((-.19, .185, z), (.19, .205, z + .06), m, .006))
    for k in o: k.data.transform(F)


def lampe(x, y, z, h=.42, m='laiton', allumee=True, r=.14):
    Lx([(0, 0), (.075, 0), (.075, .015), (.012, .03), (.012, h - .1), (0, h - .1)], m, (x, y, z), 18)
    Lx([(r, h - .16), (r * .62, h + .04)], 'lampe' if allumee else 'craie', (x, y, z), 26)
    if allumee: point('l', (x, y - .02, z + h - .05), .06, '#ffcf96', 9)


def suspension(x, y, z, m='abricot', haut=2.85):
    tube('fil', [(x, y, z), (x, y, haut)], .005, m_('prune'))
    Lx([(.02, .2), (.06, .19), (.2, .02), (.21, 0)], m, (x, y, z), 30); boule('ampoule', (x, y, z + .04), (.045,) * 3, m_('lampe'), sub=3)
    point('l', (x, y, z - .06), .06, '#ffd29a', 12)


def tasse(x, y, z, m='ceram', plein='cafe', a=0., k=1.):
    Lx([(0, .004), (.026 * k, .004), (.03 * k, 0), (.036 * k, .02), (.042 * k, .085), (.0385 * k, .083), (.032 * k, .02), (0, .014)], m, (x, y, z), 30)
    if plein: Lx([(0, .066), (.0375 * k, .066)], plein, (x, y, z), 30)
    c, s = math.cos(a), math.sin(a)
    tube('anse', [(x + r * k * c, y + r * k * s, z + h) for r, h in ((.04, .07), (.068, .066), (.066, .034), (.036, .024))], .0055, m_(m), 1, 10)


def cadre(x, y, z, l, h, fond, m='bois', motif=None):
    B((x - l / 2, y - .02, z), (x + l / 2, y, z + h), m, .004); B((x - l / 2 + .025, y - .026, z + .025), (x + l / 2 - .025, y - .018, z + h - .025), fond, 0)
    if motif: boule('motif', (x, y - .026, z + h * .45), (l * .24, .004, l * .24), m_(motif), sub=3)


def plante(x, y, z, k=1., pot='terre'):
    Lx([(0, 0), (.075 * k, 0), (.1 * k, .17 * k), (.11 * k, .17 * k), (.11 * k, .19 * k), (.09 * k, .19 * k), (0, .16 * k)], pot, (x, y, z), 22)
    for i in range(8):
        a = i * 2.4; e = (x + .17 * k * math.cos(a), y + .17 * k * math.sin(a), z + (.42 + .07 * (i % 4)) * k)
        tube('tige', [(x, y, z + .16 * k), (x + .07 * k * math.cos(a), y + .07 * k * math.sin(a), z + .34 * k), e], .004 * k, m_('vert'), 1, 5)
        feuilles(e[0], e[1], e[2] - .1 * k, .07 * k, .07 * k, .16 * k, 16, m_('vert'))


def bouquet(x, y, z, vase='brume', k=1.):
    Lx([(0, 0), (.035 * k, 0), (.05 * k, .05 * k), (.04 * k, .12 * k), (.022 * k, .16 * k), (.028 * k, .18 * k), (.02 * k, .17 * k)], vase, (x, y, z), 26)
    for i in range(12):
        a, r = i * 2.4, (.03 + .011 * i) * k; e = V((x + r * math.cos(a), y + r * math.sin(a), z + (.32 + .05 * math.sin(i * 1.7)) * k))
        tube('tige', [(x, y, z + .16 * k), tuple(V((x, y, z + .16 * k)).lerp(e, .6) + V((0, 0, .02))), tuple(e)], .0022 * k, m_('vert'), 1, 4)
        boule('fleur', e, (.027 * k,) * 3, m_(('abricot', 'beurre', 'craie', 'rose')[i % 4]), sub=2, hasard=.16)


def pile(x, y, z, l, p, couleurs, a=0.):
    for i, c in enumerate(couleurs):
        h = random.uniform(.028, .04); o = B((-l / 2, -p / 2, 0), (l / 2, p / 2, h), f'{c}_tissu', h * .45, 4)
        move(o, (x + random.uniform(-.008, .008), y, z), (0, 0, a + random.uniform(-.07, .07))); z += h * .96
    return z


def livre(x, y, z, a, m, l=.15, p=.21, e=.025):
    o = B((-l / 2, -p / 2, 0), (l / 2, p / 2, e), m, .003); move(o, (x, y, z), (0, 0, a)); o = B((-l / 2 + .004, -p / 2 - .002, .004), (l / 2 + .003, p / 2 - .004, e - .004), 'papier', 0); move(o, (x, y, z), (0, 0, a))


def biberon(x, y, z):
    Lx([(0, 0), (.028, 0), (.03, .02), (.026, .07), (.03, .12), (.026, .14), (0, .14)], 'craie', (x, y, z), 20); Lx([(.029, .13), (.029, .155), (.014, .165), (.009, .19), (0, .195)], 'abricot', (x, y, z), 18)


def panier(x, y, z, r=.2, h=.24):
    Lx([(0, .01), (r * .85, .01), (r, h), (r * .95, h), (r * .8, .03)], 'osier', (x, y, z), 30)
    for i in range(6): tube('tresse', [(x + (r * (.86 + .14 * i / 5) + .004) * math.cos(t), y + (r * (.86 + .14 * i / 5) + .004) * math.sin(t), z + .02 + (h - .03) * i / 5) for t in np.linspace(0, 2 * math.pi, 13)[:-1]], .011, m_('osier'), 1, 6, True)


def mere(nom, x, y, a, z=0., robe='brume', peau='#e9bfa6', cheveux='#6d4a52', cache=None, sans_main=None, jusque=None):
    """Une silhouette de mere.py, habillée. Le corps sous la robe prend la couleur de la robe : rien ne perce.

    sans_main : une main déjà cachée par le bébé, dont un doigt traverserait la couverture.
    jusque : coupe tout ce qui dépasse à droite, derrière quelqu'un d'autre."""
    with bpy.data.libraries.load(f'{L.OUT}/mere-{nom}.blend') as (dispo, lib): lib.objects = list(dispo.objects)
    T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(a, 4, 'Z')
    chair, chev, tissu = mat(f'peau{peau}', peau, noise=.03), mat(f'chev{cheveux}', cheveux, noise=.12), m_(f'{robe}_tissu')
    for o in lib.objects:
        if o.type not in ('MESH', 'CURVE') or (cache and o.name.startswith(cache)): continue
        link(o); n = o.name
        k = chev if n.startswith(('cheveux', 'chignon', 'meche', 'tresse')) else m_('rose_tissu') if n.startswith('foulard') else tissu if n.startswith('peignoir') else m_('beurre') if n.startswith('bebe') and not n.startswith(('bebe_tete', 'bebe_nez')) else chair
        o.data.materials.clear(); o.data.materials.append(k)
        if n.startswith('GEO'):
            g = {v.index: o.vertex_groups[max(v.groups, key=lambda q: q.weight).group].name for v in o.data.vertices if v.groups}
            o.data.materials.append(tissu)
            for f in o.data.polygons: f.material_index = int(not all(g.get(v, '').startswith(('hand', 'head', 'neck', 'foot', 'shin')) for v in f.vertices))
            if sans_main:
                bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[v for v in bm.verts if any(c in g.get(v.index, '') for c in ('hand', 'finger', 'thumb')) and g[v.index].endswith(sans_main)], context='VERTS'); bm.to_mesh(o.data); bm.free()
        # La racine des cheveux descend un peu sur le front
        o.matrix_world = T @ (Matrix.Translation((0, -.018, -.004)) if n == 'cheveux' else Matrix()) @ o.matrix_world
        if jusque is not None and o.type == 'MESH':
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if (o.matrix_world @ v.co).x > jusque], context='VERTS'); bm.to_mesh(o.data); bm.free()


def piece(mur, sol='parquet', demi=1.75, fond=3.1, bas='craie'):
    """Quatre murs, une plinthe, un soubassement."""
    y0 = OD + .01
    for lo, hi, m in (((-demi, y0, -.05), (demi, fond, 0), sol), ((-demi, fond, 0), (demi, fond + .05, 2.9), mur), ((-demi - .05, y0, 0), (-demi, fond, 2.9), mur), ((demi, y0, 0), (demi + .05, fond, 2.9), mur), ((-demi, y0, 2.85), (demi, fond, 2.9), 'craie')):
        B(lo, hi, m, 0)
    B((-demi, fond - .02, 0), (demi, fond, .82), bas, 0); B((-demi, fond - .035, .82), (demi, fond, .86), bas, .004)
    B((-demi, fond - .06, 2.76), (demi, fond, 2.85), 'craie', .01)


# ---------- Les six pièces du programme ----------
def r_prepare(f=3.1):
    piece('beurre_mur'); table(.05, 2.2, .76, 1.3, .6); chaise(-.32, 1.75, math.pi + .3, assise='lilas')
    B((-.5, f - .05, 1.2), (.62, f - .02, 2.02), 'papier', .004); B((-.5, f - .055, 1.9), (.62, f - .045, 2.02), 'lilas', 0)
    for i in range(7):
        for j in range(5):
            if random.random() < .62: B((-.46 + i * .154, f - .056, 1.25 + j * .128), (-.46 + i * .154 + .12, f - .048, 1.25 + j * .128 + .092), random.choice(('abricot', 'sauge', 'brume', 'rose', 'beurre')), 0)
    pile(.42, 2.2, .76, .3, .3, ('craie', 'abricot', 'brume', 'sauge', 'craie')); livre(-.08, 2.12, .76, .2, 'abricot', .2, .26, .02)
    Lx([(0, 0), (.04, 0), (.04, .1), (.035, .1), (.035, .01)], 'sauge', (-.34, 2.3, .76)); [tube('crayon', [(-.34 + d * .012, 2.3, .77), (-.34 + d * .04, 2.3 + d * .01, .95)], .005, m_(c), 1, 6) for d, c in ((-1, 'abricot'), (0, 'prune'), (1, 'brume'))]
    suspension(-.05, 1.95, 2.12, 'abricot'); tasse(-.52, 2.12, .76, 'brume')


def r_body(f=3.1):
    piece('abricot_mur'); fauteuil(.1, 2.25, .22, 'craie_tissu', 'lilas_tissu')
    o = boule('plaid', (.1, 1.98, .6), (.34, .3, .06), m_('sauge_laine'), rot=(.5, 0, .2), sub=4, hasard=.02)
    table(-.52, 2.1, .62, .4, .4, 'bois_clair'); tasse(-.6, 2.05, .62, 'craie'); Lx([(0, 0), (.05, 0), (.06, .1), (.045, .2), (.05, .22), (.045, .2), (.054, .1), (0, .01)], 'brume', (-.45, 2.16, .62))
    cadre(-.3, f - .01, 1.42, .42, .56, 'craie', motif='beurre'); cadre(.32, f - .01, 1.52, .3, .4, 'brume', motif='rose')
    lampe(.62, 2.7, .0, 1.62, r=.2); plante(-.72, 2.75, 0, 1.7)


def r_feed(f=3.1):
    piece('brume_mur'); fauteuil(-.32, 2.3, -.3, 'lilas_tissu')
    tube('coussin', [(-.6, 1.9, .55), (-.5, 1.68, .56), (-.24, 1.62, .56), (0, 1.76, .55), (.02, 1.98, .55)], .1, m_('beurre_tissu'), 1, 14)
    for z in (1.35, 1.72): B((-.1, f - .24, z), (.75, f, z + .03), 'bois', .004)
    for i, x in enumerate((.0, .14, .28)): biberon(x, f - .12, 1.38)
    for x, c in ((.44, 'abricot'), (.57, 'sauge'), (.68, 'beurre')): Lx([(0, 0), (.05, 0), (.05, .13), (.045, .13), (.045, .145), (0, .15)], c, (x, f - .12, 1.38))
    plante(.05, f - .12, 1.75, .6); pile(.42, f - .13, 1.75, .26, .2, ('craie', 'rose', 'beurre'))
    table(.42, 2.15, .7, .62, .5); Lx([(0, .01), (.05, .01), (.15, .08), (.16, .085), (.14, .07), (.04, 0)], 'craie', (.45, 2.12, .7))
    for x, y, c in ((.4, 2.1, 'abricot'), (.5, 2.14, 'beurre'), (.45, 2.05, 'sauge'), (.45, 2.12, 'abricot')): boule('fruit', (x, y, .79 + .03 * (c == 'abricot')), (.042,) * 3, m_(c), sub=3)
    Lx([(0, .004), (.03, .004), (.034, .11), (.031, .11), (.028, .012)], 'verre', (.24, 2.05, .7)); cadre(-.42, f - .01, 1.5, .4, .5, 'beurre', motif='abricot')


def r_sleep(f=3.1):
    piece('lilas_mur'); B((-.72, 2.95, .2), (.62, 3.06, 1.22), 'bois_clair', .04, 4); B((-.7, 1.2, .24), (.6, 2.96, .52), 'craie_tissu', .07, 4)
    o = B((-.74, 1.15, .4), (.64, 2.5, .6), 'brume_tissu', .085, 5)
    for x, c in ((-.38, 'craie_tissu'), (.28, 'beurre_tissu')): boule('oreiller', (x, 2.78, .74), (.31, .1, .21), m_(c), rot=(-.35, 0, .04), sub=4)
    for x, on in ((-.62, True), (.54, False)): lampe(x + (-.12 if on else .16), 2.9, .74, .5, allumee=on); B((x - .28 if on else x, 2.72, 0), (x + .02 if on else x + .32, 3.05, .74), 'sauge', .01)
    Lx([(0, 0), (.17, 0), (.18, .02), (.16, .03), (0, .03)], 'craie', (0, 0, 0)).data.transform(Matrix.Translation((-.05, f - .02, 1.92)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    tube('aig', [(-.05, f - .06, 1.92), (-.05, f - .06, 2.04)], .007, m_('prune')); tube('aig', [(-.05, f - .06, 1.92), (.04, f - .06, 1.89)], .007, m_('prune'))
    for i in range(9): x = -.7 + i * .17; boule('guirlande', (x, f - .04, 1.62 - .1 * math.sin(math.pi * i / 8)), (.028,) * 3, m_('lampe'), sub=2)


def r_emotions(f=3.1):
    piece('sauge_mur'); chaise(-.44, 2.15, math.pi / 2 + .35, assise='beurre'); chaise(.46, 2.15, -math.pi / 2 - .35, assise='rose')
    Lx([(0, .7), (.33, .7), (.33, .735), (0, .735)], 'bois', (0, 2.1, 0), 44); Lx([(0, 0), (.16, 0), (.03, .05), (.03, .7)], 'bois', (0, 2.1, 0))
    tasse(-.14, 2.02, .735, 'abricot', a=2.6); tasse(.13, 2.08, .735, 'lilas', a=.4); bouquet(0, 2.24, .735, 'craie', .85)
    for x, z, l, h, c, k in ((-.52, 1.35, .3, .38, 'beurre', 'rose'), (-.14, 1.55, .26, .34, 'lilas', 'craie'), (.2, 1.38, .34, .26, 'craie', 'abricot'), (.56, 1.5, .24, .32, 'abricot', 'beurre'), (.2, 1.72, .22, .28, 'brume', 'beurre'), (-.5, 1.82, .22, .2, 'rose', 'craie')): cadre(x, f - .01, z, l, h, c, motif=k)
    suspension(0, 2.05, 2.18, 'beurre')


def r_partner(f=3.1):
    piece('rose_mur', bas='craie'); B((-1.2, 2.45, 0), (1.2, 3.05, .86), 'brume', .01); B((-1.22, 2.42, .86), (1.22, 3.08, .9), 'bois', .008)
    for x in (-.6, 0, .6): B((x - .27, 2.435, .1), (x + .27, 2.455, .78), 'brume', .01); boule('bouton', (x + .2, 2.42, .68), (.015,) * 3, m_('laiton'))
    Lx([(0, 0), (.13, 0), (.14, .01), (.14, .15), (.145, .15), (.145, .165), (.03, .19), (.02, .21), (0, .215)], 'abricot', (-.38, 2.72, .9), 40); [tube('anse', [(-.38 + s * .14, 2.72 - .04, 1.02), (-.38 + s * .18, 2.72, 1.02), (-.38 + s * .14, 2.72 + .04, 1.02)], .01, m_('abricot')) for s in (-1, 1)]
    B((-.75, f - .22, 1.5), (.75, f, 1.53), 'bois', .004)
    for i, (x, c) in enumerate(((-.6, 'craie'), (-.46, 'sauge'), (-.32, 'beurre'), (-.18, 'lilas'))): tasse(x, f - .11, 1.53, c, None, a=.3)
    for i, c in enumerate(('craie', 'brume', 'craie')): Lx([(0, 0), (.1, .012), (.11, .02), (0, .01)], c, (.2, f - .11, 1.53 + i * .02), 36)
    plante(.52, f - .11, 1.53, .6)
    for x, c, l, h in ((.18, 'beurre_tissu', .3, .5), (.56, 'sauge_tissu', .22, .34)):
        boule('crochet', (x, f - .03, 1.42), (.014,) * 3, m_('laiton')); bm = bmesh.new(); N = 26
        r = [[bm.verts.new((x + (i / N - .5) * l * (.35 + .65 * min(1, j / 4)), f - .05 - .02 * math.sin(i * 1.1) * min(1, j / 5), 1.4 - h * j / 12)) for i in range(N + 1)] for j in range(13)]
        for j in range(12):
            for i in range(N): bm.faces.new((r[j][i], r[j][i + 1], r[j + 1][i + 1], r[j + 1][i]))
        add('tablier', bm, m_(c), 1, True)
    livre(.32, 2.65, .9, .3, 'lilas'); o = lathe('bol', [(0, .01), (.05, .01), (.12, .07), (.125, .075), (.11, .06), (.04, 0)], m_('craie'), (.02, 2.68, .9), 36)
    suspension(-.1, 2.3, 2.15, 'sauge')


PIECES = {'prepare': r_prepare, 'body': r_body, 'feed': r_feed, 'sleep': r_sleep, 'emotions': r_emotions, 'partner': r_partner}


def r_matin(f=3.4):
    piece('rose_mur', demi=2.1, fond=f); table(.38, 2.0, .74, .95, .7); bouquet(.52, 2.12, .74, 'brume', 1.25); tasse(.2, 1.85, .74, 'abricot', a=2.4); tasse(.62, 1.8, .74, 'craie', a=.5)
    panier(.32, 2.15, .74, .13, .07); [boule('pain', (.32 + d * .05, 2.13, .83), (.075, .045, .04), m_('pain'), rot=(0, 0, d), sub=3) for d in (-1, 0, 1)]
    chaise(.95, 2.1, -math.pi / 2, assise='sauge'); mere('epaule', -.42, 1.75, math.radians(155), robe='brume')
    cadre(-.05, f - .01, 1.5, .4, .52, 'craie', motif='abricot'); cadre(.45, f - .01, 1.62, .32, .4, 'sauge', motif='beurre'); plante(-1.0, 2.9, 0, 2.2); suspension(.38, 2.0, 2.05, 'abricot')
    o = area('rayon', (-1.9, -1.2, 3.1), (.4, 2.6, 1.0), .25, '#ffd49a', 7, spread=.5)


# ---------- Prises de vue ----------
def scene(monde=('#e6ecff', .75), soleil=3.0, angle=(52, 0, -40)):
    L.reset(); random.seed(7); world(lin(monde[0]), monde[1])
    if soleil:
        s = bpy.data.lights.new('soleil', 'SUN'); s.angle, s.energy, s.color = .05, soleil, lin('#ffdcb2')
        o = link(bpy.data.objects.new('soleil', s)); o.rotation_euler = [math.radians(a) for a in angle]


def prendre(nom, pos, cible, champ, taille, decale=0.):
    """champ : angle vertical, en degrés."""
    s = bpy.context.scene; d = bpy.data.cameras.new('c'); d.sensor_fit = 'VERTICAL'; d.angle_y = math.radians(champ); d.clip_start = .02; d.shift_y = decale
    o = link(bpy.data.objects.new('c', d)); s.camera = o; o.location = pos; o.rotation_euler = (V(cible) - V(pos)).to_track_quat('-Z', 'Y').to_euler()
    s.cycles.samples, s.cycles.use_denoising, s.cycles.use_adaptive_sampling = ECH, True, True
    s.render.resolution_x, s.render.resolution_y = [round(t * REDUC) for t in taille]
    s.view_settings.view_transform = 'Standard'; s.render.image_settings.file_format, s.render.image_settings.color_mode = 'PNG', 'RGB'
    s.render.filepath = f'{OUT}/{nom}.png'; bpy.ops.render.render(write_still=True); print('IMAGE', nom, flush=True)


def travee(x, o=None):
    """Une travée de façade ouverte, couleurs du matin."""
    A = L.bay(x, 'o'); L.repeindre({**L.JOUR, 'volet': o} if o else L.JOUR); return A


def jardiniere(x, z=.72, y=-.36):
    B((x - .4, y - .09, z), (x + .4, y + .09, z + .17), 'terre', .012); feuilles(x, y, z + .15, .38, .1, .22, 220, m_('vert'))
    for k in range(18): boule('fleur', (x + random.uniform(-.36, .36), y + random.uniform(-.12, .08), z + .26 + .18 * random.random()), (.026,) * 3, m_(random.choice(('abricot', 'beurre', 'craie', 'rose'))), sub=2, hasard=.12)


def module(nom):
    """Deux images : la fenêtre entière pour la page, la pièce seule pour la scène 3D."""
    scene(soleil=2.2); PIECES[nom](); area('ciel', (0, .2, 1.5), (0, 3, 1.1), 1.4, '#fff6ec', 26)
    prendre(f'piece-{nom}', (0, -5, 1.4), (0, 0, 1.4), 2 * math.degrees(math.atan(1.6875 / 6.25)), (512, 640))
    i = list(PIECES).index(nom); travee(0, ('#a9c8ec', '#b5d9bb', '#c9b9ee')[i % 3])
    if i in (0, 3): jardiniere(0)
    elif i == 1: plante(.42, -.12, .12, 1.15)
    elif i == 4:
        plante(-.4, -.12, .12, 1.0); plante(.45, -.14, .12, .75, 'brume')
    for s in (-1, 1): box('voisin', (s * 2.4 - 1.2, 0, 0), (s * 2.4 + 1.2, .1, 3.1), mat('pierre', '#fbdcd8', noise=.07))
    prendre(f'module-{nom}', (0, -9, 1.5), (0, 0, 1.5), 2 * math.degrees(math.atan(1.5 / 9)), (800, 1000))


def matin():
    scene(soleil=2.0); r_matin(); area('ciel', (0, .2, 1.5), (0, 3, 1.1), 1.4, '#fff6ec', 26)
    prendre('matin', (0, -5, 1.35), (0, 0, 1.35), 2 * math.degrees(math.atan(1.6 / 6.6)), (1024, 1024))


# SEULS=0,3 ne refait que ces silhouettes
SEULS = [int(i) for i in os.environ.get('SEULS', '').split(',') if i]
# Les autres mères : silhouette (voir mere.py), robe, peau, cheveux, angle. Âges, corps et couples différents.
GENS = [
    ('g0', 'beurre', '#8f5d4a', '#3f2a33', 24), ('g1', 'brume', '#c99475', '#3f2a33', -22), ('g2', 'rose', '#efcab2', '#a89a9c', 20), ('g3', 'lilas', '#dba889', '#4a3038', 12), ('g4', 'sauge', '#f0c9b0', '#c89a62', -28),
    ('g5', 'abricot', '#a56f55', '#3f2a33', 32), ('g6', 'craie', '#74483c', '#3a2731', -30), ('g7', 'sauge', '#ecc4a0', '#33262f', 26), ('g8', 'lilas', '#f2cdb8', '#b5654a', -18), ('g9', 'rose', '#cf9b7b', '#5b3a35', 150),
]


def studio():
    """Lampe chaude derrière, lumière douce devant, fond transparent."""
    L.reset(); s = bpy.context.scene; world(lin('#b9a8e0'), .5); s.render.film_transparent = True
    area('lampe', (1.1, 1.6, 1.9), (0, 0, 1.2), .5, '#ffcf9a', 90); area('lampe2', (-1.5, .9, 1.7), (0, 0, 1.2), .6, '#ffc18a', 45); area('face', (.3, -2.5, 1.9), (0, 0, 1.1), 1.2, '#ffe2cc', 26)


def debout(nom, taille, haut, centre):
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.type, c.sensor_fit, c.ortho_scale = 'ORTHO', 'VERTICAL', haut
    o = link(bpy.data.objects.new('c', c)); s.camera = o; o.location, o.rotation_euler = (0, -4, centre), (math.pi / 2, 0, 0)
    s.cycles.samples, s.cycles.use_denoising = ECH, True; s.render.resolution_x, s.render.resolution_y = taille
    s.view_settings.view_transform = 'Standard'; s.render.image_settings.file_format, s.render.image_settings.color_mode = 'PNG', 'RGBA'
    s.render.filepath = f'{OUT}/{nom}.png'; bpy.ops.render.render(write_still=True); print('IMAGE', nom, flush=True)


def berceuse():
    """Léa derrière le voile : huit images, de la main sur le bébé à la main dans les cheveux."""
    for i in SEULS or range(8):
        studio(); mere(f'm{i}', 0, 0, math.radians(-14), robe='lilas', peau='#e7b89c', cheveux='#54363f', sans_main=None if i else '.R'); debout(f'berce-{i}', (256, 512), 2.0, 1.0)


def gens():
    for i, (nom, robe, peau, cheveux, a) in enumerate(GENS):
        if SEULS and i not in SEULS: continue
        studio(); main = '.R' if nom in ('g0', 'g2', 'g3', 'g7') else None
        if i == 3:  # elles sont deux à se lever cette nuit-là
            mere('g3b', -.2, .12, math.radians(4), robe='brume', peau='#b98468', cheveux='#3f2a33', jusque=.2); mere(nom, .16, 0, math.radians(a), robe=robe, peau=peau, cheveux=cheveux, sans_main=main)
        else: mere(nom, 0, 0, math.radians(a), robe=robe, peau=peau, cheveux=cheveux, sans_main=main)
        debout(f'gens-{i}', (256, 512), 2.12, 1.0)


def r_doula(f=3.1):
    """8 h 40, chez la doula : sa table, une tasse, son téléphone. On la devine de trois quarts, penchée sur la réponse."""
    piece('abricot_mur', fond=f); table(.12, 1.42, .74, 1.15, .55)
    mere('table', .1, 1.98, math.radians(-8), -.36, 'sauge', '#a56f55', '#4a3038'); chaise(.1, 2.12, math.pi, assise='rose')
    # Une main sur la tasse, l'autre tient le téléphone, écran vers elle
    tasse(.2, 1.47, .74, 'rose', a=-.6, k=1.4); o = B((-.042, -.006, -.085), (.042, .006, .085), 'prune', .005); move(o, (-.02, 1.655, .975), (-.35, .1, .25)); livre(.5, 1.42, .74, -.2, 'lilas', .2, .26, .025); bouquet(-.38, 1.5, .74, 'craie', .9)
    cadre(-.55, f - .01, 1.45, .36, .48, 'craie', motif='rose'); cadre(.62, f - .01, 1.6, .3, .38, 'beurre', motif='sauge'); plante(-1.0, 2.7, 0, 2.1); lampe(.95, 2.75, 0, 1.6, allumee=False, r=.2)


def doula():
    scene(soleil=1.3); r_doula(); area('ciel', (0, .2, 1.5), (0, 3, 1.1), 1.4, '#fff1ea', 24)
    prendre('doula', (0, -5, 1.4), (0, 0, 1.4), 2 * math.degrees(math.atan(1.6875 / 6.25)), (640, 800))


def escalier():
    scene(('#fff0dc', .4), 0)
    B((-1.6, 2.6, -1), (2.2, 2.7, 5), 'craie', 0); B((-1.6, 2.57, -1), (2.2, 2.6, 5), 'sauge_mur', 0); B((-1.7, -1.5, -1), (-1.6, 2.6, 5), 'sauge_mur', 0); B((-1.7, -1.6, -.05), (2.2, 2.6, 0), 'craie', 0)
    for i in range(5):
        for j in range(6):
            if (i + j) % 2: B((-1.5 + i * .5, -1.4 + j * .5, 0), (-1.0 + i * .5, -.9 + j * .5, .004), 'lilas', 0)
    n, dx, dz = 13, .25, .185
    for i in range(n):
        x = -.95 + i * dx; B((x, 1.45, 0), (x + dx - .001, 2.56, (i + 1) * dz - .031), 'craie', 0); B((x - .025, 1.42, (i + 1) * dz - .03), (x + dx - .001, 2.565, (i + 1) * dz), 'bois', 0); B((x - .028, 1.72, (i + 1) * dz + .001), (x + dx - .004, 2.32, (i + 1) * dz + .009), 'abricot_tissu', 0)
        for k in (.06, .19): tube('fer', [(x + k, 1.5, (i + 1) * dz), (x + k, 1.5, (i + 1) * dz + .86 + (k - .06) * dz / dx)], .008, m_('prune'), 1, 8)
    tube('rampe', [(-1.12, 1.5, .84), (-.98, 1.5, .98), (-.9, 1.5, 1.08), (-.95 + n * dx, 1.5, (n + 1) * dz + .86)], .028, m_('bois'), 1, 14); Lx([(0, 0), (.05, 0), (.05, .05), (.03, .1), (.03, .78), (.05, .84), (0, .9)], 'prune', (-1.06, 1.5, 0))
    B((1.35, 2.52, 2.6), (1.45, 2.6, 4.7), 'craie', .01)
    # Fenêtre du palier, sa lumière sur le mur
    B((-1.0, 2.53, 1.95), (-.2, 2.58, 3.15), 'craie', .01); o = B((-.94, 2.52, 2.01), (-.26, 2.55, 3.09), 'lampe', 0)
    for lo, hi in (((-.62, 2.5, 2.0), (-.58, 2.54, 3.1)), ((-.95, 2.5, 2.52), (-.25, 2.54, 2.56))): B(lo, hi, 'craie', .004)
    a = area('jour', (-.6, 2.35, 2.55), (.5, -.5, .6), .9, '#ffdba6', 48); area('ciel', (.3, -2.6, 3.4), (0, 1.6, 1.2), 2, '#e8ecff', 62)
    plante(-1.3, 1.05, 0, 2.1); panier(-.55, .55, .0, .2, .22); [boule('pain', (-.55 + d * .06, .55, .28), (.035, .035, .24), m_('pain'), rot=(.12 * d, .3 * d + .15, 0), sub=3) for d in (-1, 0, 1)]
    for x, c in ((.02, 'beurre'), (.2, 'beurre')): B((x, .78, 0), (x + .11, 1.05, .05), c, .02, 4); B((x + .005, .92, .04), (x + .105, 1.045, .3), c, .03, 4)
    tube('parapluie', [(.62, 1.32, .02), (.72, 1.38, .8), (.75, 1.39, .88), (.81, 1.4, .87)], .012, m_('bois'), 1, 8); Lx([(.012, 0), (.045, .2), (.05, .5), (.012, .62)], 'brume', (.0, 0, 0)).data.transform(Matrix.Translation((.63, 1.33, .08)) @ Matrix.Rotation(.12, 4, 'Y'))
    prendre('escalier', (-.1, -3.6, 1.75), (-.02, 1.6, 1.42), 44, (900, 1300))


def bureau():
    scene(('#e9e6ff', .5), 2.2, (62, 0, -58))
    B((-2.6, 2.4, 0), (2.4, 2.5, 3), 'abricot_mur', 0); B((-2.6, -2, -.05), (2.4, 2.5, 0), 'parquet', 0); B((-2.7, -2, 0), (-2.6, 2.5, 3), 'abricot_mur', 0)
    B((-2.6, 2.37, 0), (2.4, 2.4, .82), 'craie', 0); B((-2.6, 2.35, .82), (2.4, 2.4, .86), 'craie', .004)
    table(.55, 1.75, .76, 1.7, .75); lampe(1.18, 1.95, .76, .56, r=.17); bouquet(-.05, 1.95, .76, 'lilas', 1.15); tasse(.2, 1.6, .76, 'brume', a=2.2); tasse(1.05, 1.52, .76, 'beurre', a=.4)
    livre(.62, 1.62, .76, .12, 'lilas', .36, .27, .012); B((.44, 1.49, .772), (.61, 1.75, .776), 'papier', 0).data.transform(Matrix.Translation((.02, .0, .0))); tube('crayon', [(.7, 1.52, .782), (.82, 1.66, .782)], .005, m_('abricot'))
    z = .76
    for c, a in (('sauge', .1), ('abricot', -.08), ('brume', .05)): livre(.86, 1.98, z, a, c, .24, .17, .035); z += .036
    # Son fauteuil, vide : elle arrive. Un châle attend sur le dossier.
    fauteuil(-1.15, 1.35, .55, 'lilas_tissu', 'beurre_tissu')
    for x, zz, l, h, c, k in ((-.1, 1.5, .5, .66, 'craie', 'sauge'), (.52, 1.62, .36, .46, 'beurre', 'rose'), (1.0, 1.75, .3, .36, 'brume', 'craie')): cadre(x, 2.38, zz, l, h, c, motif=k)
    B((1.45, 2.12, 0), (2.3, 2.4, 2.3), 'sauge', .012)
    for i in range(4):
        zz = .35 + i * .5; B((1.5, 2.08, zz), (2.25, 2.36, zz + .42), 'craie', 0); x = 1.53
        while x < 2.15:
            e, h = random.uniform(.03, .06), random.uniform(.24, .34); B((x, 2.03, zz), (x + e, 2.2, zz + h), random.choice(('lilas', 'abricot', 'beurre', 'brume', 'rose', 'craie')), .003); x += e + .004
    plante(-2.05, 2.0, 0, 2.6); Lx([(0, 0), (.9, 0), (.9, .012), (0, .012)], 'beurre_tissu', (-.6, .9, 0), 60); area('ciel', (-1.5, -2.2, 2.6), (.1, 1.6, .9), 1.8, '#fff0dd', 95)
    prendre('bureau', (-.35, -2.7, 1.5), (-.12, 1.8, 1.08), 37, (1200, 1080))


def cour():
    """La cour du matin : dix fenêtres ouvertes, dix vies. Personne en gros plan."""
    scene(('#dfe8ff', .95), 2.6, (50, 0, -34)); murs = [f'{c}_mur' for c in ('beurre', 'lilas', 'abricot', 'sauge', 'brume', 'rose', 'beurre', 'abricot', 'lilas', 'sauge')]
    k = 0
    for ligne in range(2):
        for col in range(5):
            avant = set(bpy.data.objects); x, c = (col - 2) * W, murs[k]; f = 2.3
            for lo, hi, m in (((-1.1, OD + .01, -.05), (1.1, f, 0), 'bois'), ((-1.1, f, 0), (1.1, f + .05, 2.9), c), ((-1.15, OD, 0), (-1.1, f, 2.9), c), ((1.1, OD, 0), (1.15, f, 2.9), c), ((-1.1, OD, 2.85), (1.1, f, 2.9), 'craie')): B(lo, hi, m, 0)
            s = (k * 7) % 5
            if s == 0: chaise(-.25, 1.3, 2.6, assise='abricot'); table(.3, 1.5, .74, .6, .5); bouquet(.3, 1.5, .74, 'craie', 1.1); cadre(-.3, f - .01, 1.45, .4, .5, 'craie', motif='rose')
            elif s == 1: lampe(.38, 1.7, .7, .55, r=.17); B((.1, 1.5, 0), (.7, 1.95, .7), 'brume', .01); cadre(-.28, f - .01, 1.4, .46, .6, 'beurre', motif='abricot'); plante(-.5, 1.7, 0, 2.0)
            elif s == 2: suspension(0, 1.5, 2.05, 'sauge'); table(0, 1.5, .74, .9, .5); tasse(-.2, 1.4, .74, 'beurre', k=1.3); tasse(.15, 1.45, .74, 'lilas', k=1.3); cadre(.3, f - .01, 1.4, .34, .44, 'brume', motif='beurre')
            elif s == 3: fauteuil(.05, 1.6, .3, 'craie_tissu', 'abricot_tissu'); cadre(-.35, f - .01, 1.5, .34, .44, 'lilas', motif='craie'); cadre(.15, f - .01, 1.6, .3, .36, 'beurre', motif='rose')
            else: B((-.6, f - .26, 1.3), (.6, f, 1.33), 'bois', .004); plante(-.4, f - .13, 1.33, .75); pile(.1, f - .13, 1.33, .3, .2, ('craie', 'beurre', 'rose')); lampe(.45, f - .13, 1.33, .36)
            # Trois mères du groupe, les mêmes qu'à leur fenêtre pendant la nuit
            if k in (1, 6, 8):
                q, robe, peau, cheveux, a = GENS[{1: 0, 6: 2, 8: 4}[k]]; mere(q, -.12 if k != 8 else .15, 1.0, math.radians({1: 150, 6: 205, 8: 165}[k]), .0, robe, peau, cheveux)
            point('dedans', (0, 1.0, 2.3), .3, '#ffe2bd', 16)
            L.bay(0, 'o')
            if k in (0, 3, 7, 9): jardiniere(0)
            elif k in (2, 5): plante(.4, -.12, .12, 1.15)
            elif k == 4: plante(-.42, -.13, .12, .95, 'brume')
            T = Matrix.Translation((x, 0, ligne * H))
            for o in set(bpy.data.objects) - avant: o.matrix_world = T @ o.matrix_world
            k += 1
    L.repeindre(L.JOUR)
    # Un fil à linge entre deux balcons : il mène aux offres
    a, b = (-1.75, -.42, H + 1.02), (1.75, -.42, H + 1.02); tube('corde', [a, (0, -.42, H + .9), b], .006, m_('prune'), 1, 6)
    for i, (px, c) in enumerate(((-1.0, 'beurre'), (-.5, 'craie'), (.05, 'abricot'), (.6, 'lilas'), (1.05, 'craie'))):
        z = H + .9 + .12 * (px / 1.75) ** 2; bm = bmesh.new(); l, h = ((.34, .3), (.3, .42), (.36, .3), (.32, .38), (.26, .3))[i]; N = 18
        r = [[bm.verts.new((px + (u / N - .5) * l, -.42 + .018 * math.sin(u * .9 + i) * (1 + v / 6), z - h * v / 8)) for u in range(N + 1)] for v in range(9)]
        for v in range(8):
            for u in range(N): bm.faces.new((r[v][u], r[v][u + 1], r[v + 1][u + 1], r[v + 1][u]))
        add('linge', bm, m_(f'{c}_tissu'), 1, True)
        for d in (-.4, .4): B((px + d * l - .008, -.44, z - .03), (px + d * l + .008, -.4, z + .035), 'bois', .002)
    prendre('cour', (-.6, -14.5, H + .1), (0, 0, H - .02), 24.2, (1920, 1000)); prendre('cour-haut', (-.3, -14.5, H + .2), (0, 0, H), 24.4, (900, 1100))


def boites():
    scene(('#fff0de', .42), 0); area('porte', (-2.6, -1.8, 2.2), (.2, .5, 1.1), 1.2, '#ffdcae', 62); area('ciel', (1.8, -2.4, 2.6), (0, .4, 1), 2, '#e4e8ff', 26)
    B((-2.4, .6, 0), (2.4, .7, 3), 'lilas_mur', 0); B((-2.4, .57, 0), (2.4, .6, .5), 'craie', 0); B((-2.4, -2, -.05), (2.4, .6, 0), 'craie', 0)
    cl = ['abricot', 'craie', 'brume', 'beurre', 'sauge', 'rose', 'beurre', 'brume', 'craie', 'sauge', 'abricot', 'craie']; k = 0
    B((-.92, .34, .78), (.92, .6, 1.96), 'bois', .015)
    for j in range(3):
        for i in range(4):
            x, z = -.88 + i * .445, .82 + j * .375
            if k == 6:
                B((x, .36, z), (x + .425, .5, z + .355), 'prune', .004); o = B((0, -.012, 0), (.42, .012, .35), cl[k], .008); o.data.transform(Matrix.Translation((x, .33, z)) @ Matrix.Rotation(-1.2, 4, 'Z'))
                for a, c in ((-.12, 'papier'), (.1, 'abricot')): o = B((.06, .37, .01), (.34, .376, .22), c, 0); o.data.transform(Matrix.Translation((x, a * .1, z)) @ Matrix.Rotation(a, 4, 'Y'))
            else:
                B((x, .315, z), (x + .425, .345, z + .355), cl[k], .01); B((x + .08, .308, z + .26), (x + .345, .318, z + .285), 'prune', .003); B((x + .13, .309, z + .13), (x + .295, .317, z + .19), 'papier', .002); boule('serrure', (x + .37, .312, z + .1), (.012,) * 3, m_('laiton'))
            k += 1
    plante(-1.32, .1, 0, 2.3); B((-.3, .3, 1.96), (.12, .52, 2.02), 'papier', .004); bouquet(.55, .45, 1.96, 'brume', 1.1); B((.98, .18, 0), (1.55, .5, .42), 'osier', .01); B((1.0, .16, .42), (1.53, .52, .44), 'bois', .004)
    prendre('boites', (-.35, -2.9, 1.5), (.02, .4, 1.24), 38, (1000, 900))


def linge():
    scene(('#ddd6ff', .55), 0); area('lampe', (1.8, -.6, 1.9), (0, 0, .2), .3, '#ffd09a', 42); area('ciel', (-1.8, -1, 1.6), (0, 0, .2), 1.4, '#cfcaff', 35)
    B((-2, -2, -.05), (2, 1.2, 0), 'parquet', 0); B((-2, 1.0, 0), (2, 1.1, 2), 'lilas', 0); B((-2, .97, 0), (2, 1.0, .5), 'craie', 0); panier(0, .1, 0, .34, .36)
    # Linge plié, posé à plat : lisible en petit, et aucun tissu simulé qui se traverse
    pile(-.13, .1, .3, .24, .34, ['craie_tissu', 'brume_tissu', 'beurre_tissu', 'rose_tissu'], .08); pile(.14, .1, .28, .22, .32, ['lilas_tissu', 'craie_tissu', 'abricot_tissu'], -.1)
    pile(.54, -.16, 0, .3, .24, ['brume_tissu', 'craie_tissu', 'sauge_tissu', 'beurre_tissu', 'lilas_tissu'], .35)
    prendre('aide-ask', (.35, -1.75, 1.3), (.05, .06, .3), 32, (900, 900))


def tasses():
    scene(('#fff3e0', .7), 2.6, (48, 0, -52)); Lx([(0, .7), (.62, .7), (.62, .735), (0, .735)], 'bois', (0, 0, 0), 80); B((-3, -3, -.05), (3, 3, 0), 'beurre_mur', 0)
    for i, c in enumerate(('abricot', 'brume', 'sauge', 'lilas', 'craie', 'rose', 'beurre', 'brume')):
        a = i * math.pi / 4 + .2; tasse(.44 * math.cos(a), .44 * math.sin(a), .735, c, 'cafe' if i % 3 else 'abricot', a=a + .6, k=1.3); Lx([(0, .003), (.04, .003), (.085, .014), (.08, .008), (0, 0)], c, (.44 * math.cos(a), .44 * math.sin(a), .733), 36)
    Lx([(0, .01), (.12, .01), (.17, .035), (.16, .03), (0, 0)], 'craie', (.0, .0, .735), 44); [boule('gateau', (.07 * math.cos(t), .07 * math.sin(t), .775), (.045, .045, .022), m_('pain'), sub=3, hasard=.03) for t in np.linspace(0, 6.28, 6)[:-1]]; bouquet(.17, .2, .735, 'brume', .8)
    prendre('aide-price', (.25, -1.05, 1.95), (0, 0, .76), 38, (900, 900))


def chambre(nom, pos, cible, champ):
    bpy.ops.wm.open_mainfile(filepath=f'{L.OUT}/chambre.blend')
    if nom == 'aide-doubt':
        bpy.data.objects['lampe'].data.energy *= .45; o = B((-.031, -.069, .0082), (.031, .069, .0088), 'lampe', 0); o.data.materials[0] = mat('ecran', '#c9c4ff', emit=2.2); move(o, (.115, 4.09, .56), (0, 0, .28)); point('ecran', (.1, 4.0, .72), .05, '#b9b4f5', 1.6)
    prendre(nom, pos, cible, champ, (900, 900))


if __name__ == '__main__':
    for nom in sys.argv[sys.argv.index('--') + 3:]:
        if nom in PIECES: module(nom)
        elif nom == 'valise': chambre('aide-prepare', (-.55, .55, 1.25), (-.98, 1.62, .15), 40)
        elif nom == 'nuit': chambre('aide-doubt', (.42, 3.15, 1.1), (.2, 4.15, .62), 34)
        else: {'matin': matin, 'escalier': escalier, 'bureau': bureau, 'cour': cour, 'boites': boites, 'linge': linge, 'tasses': tasses, 'berceuse': berceuse, 'gens': gens, 'doula': doula}[nom]()
