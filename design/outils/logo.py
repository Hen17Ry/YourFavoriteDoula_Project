"""Affine le logo validé et écrit ses versions servies au navigateur.

Les silhouettes gardent leur forme : seuls leurs tracés sont allégés. Pour les lettres, l'épaisseur des
traits est rapprochée d'un mot à l'autre, sans changer la place ni la taille de chaque lettre.
Usage, avec shapely et numpy : python3 design/outils/logo.py design/references/logo public/logo
"""
import os, re, sys
import numpy as np
from shapely.geometry import Polygon, box
from shapely.affinity import affine_transform
from shapely.ops import unary_union

SRC, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
ROSE, CLAIR, PECHE, PRUNE, CRAIE = '#EC93AB', '#F4B4C3', '#F9D3CF', '#3A2E4A', '#FFFBF6'


def lire(fichier):
    """Les contours de chaque tracé, dans l'ordre du fichier."""
    s = open(f'{SRC}/{fichier}').read()
    return [[np.array([[float(v) for v in p.split()] for p in c.strip(' Z').split('L')]) for c in d.split('M') if c.strip()]
            for d in re.findall(r"\bd='([^']+)'", s)]


# ---------- Des centaines de points à quelques courbes ----------
def bezier(p, t):
    t = np.asarray(t)[:, None]; return (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3]


def ajuster(q, t0, t1, tol):
    """Méthode de Schneider : une courbe, coupée en deux tant que l'écart dépasse la tolérance."""
    if len(q) == 2:
        d = np.linalg.norm(q[1] - q[0]) / 3; return [np.array([q[0], q[0] + t0 * d, q[1] + t1 * d, q[1]])]
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; long = u[-1]; u /= long
    for _ in range(6):
        b0, b1, b2, b3 = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u ** 2 * (1 - u), u ** 3
        a0, a1 = b1[:, None] * t0, b2[:, None] * t1
        r = q - (b0 + b1)[:, None] * q[0] - (b2 + b3)[:, None] * q[-1]
        c = np.array([[np.sum(a0 * a0), np.sum(a0 * a1)], [np.sum(a0 * a1), np.sum(a1 * a1)]]); x = np.array([np.sum(a0 * r), np.sum(a1 * r)])
        det = np.linalg.det(c); al = np.linalg.solve(c, x) if abs(det) > 1e-9 else np.array([long / 3] * 2)
        if min(al) < long * 1e-2 or max(al) > long * 2: al = np.array([long / 3] * 2)
        p = np.array([q[0], q[0] + t0 * al[0], q[-1] + t1 * al[1], q[-1]])
        e = bezier(p, u) - q; ecart = np.sum(e ** 2, 1); k = int(np.argmax(ecart))
        if ecart[k] < tol ** 2: return [p]
        d1 = 3 * ((1 - u) ** 2)[:, None] * (p[1] - p[0]) + 6 * ((1 - u) * u)[:, None] * (p[2] - p[1]) + 3 * (u ** 2)[:, None] * (p[3] - p[2])
        u = np.clip(u - np.sum(e * d1, 1) / np.maximum(np.sum(d1 * d1, 1), 1e-9), 0, 1)
    k = min(max(k, 1), len(q) - 2)
    t = q[max(0, k - 2)] - q[min(len(q) - 1, k + 2)]; t = t / np.linalg.norm(t)
    return ajuster(q[:k + 1], t0, t, tol) + ajuster(q[k:], -t, t1, tol)


def tangente(q):
    v = q[min(len(q) - 1, 2)] - q[0]; return v / np.linalg.norm(v)


def tracer(c, tol=.22, pas=2.):
    """Contour fermé : on garde les vrais angles, on courbe le reste."""
    c = c[np.linalg.norm(c - np.roll(c, 1, 0), axis=1) > .02]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[c, c[:1]], axis=0), axis=1))]
    ferme = np.r_[c, c[:1]]
    en = lambda x: np.array([np.interp(x % s[-1], s, ferme[:, i]) for i in (0, 1)]).T
    v1, v2 = c - en(s[:-1] - pas), en(s[:-1] + pas) - c
    a = np.degrees(np.abs(np.arctan2(v1[:, 0] * v2[:, 1] - v1[:, 1] * v2[:, 0], np.sum(v1 * v2, 1))))
    coins = [i for i in range(len(c)) if a[i] > 20 and all(a[i] >= a[j] or min(abs(s[i] - s[j]), s[-1] - abs(s[i] - s[j])) > pas for j in range(len(c)))]
    # Un long segment droit au milieu de points serrés : ses deux bouts sont aussi des jonctions
    e = np.linalg.norm(np.roll(c, -1, 0) - c, axis=1)
    droits = [i for i in range(len(c)) if e[i] > 5 and e[i] > 3 * np.median(e)]
    coins = sorted({*coins, *droits, *((i + 1) % len(c) for i in droits)})
    if not coins: coins = [int(np.argmin(c[:, 0]))]; lisse = True
    else: lisse = False
    c = np.roll(c, -coins[0], 0); coins = [k - coins[0] for k in coins] + [len(c)]; f = np.r_[c, c[:1]]
    n = lambda p: ' '.join(f'{v:.1f}'.rstrip('0').rstrip('.') for v in p)
    d = f'M{n(f[0])}'
    for i, j in zip(coins, coins[1:]):
        q = f[i:j + 1]
        l = q[-1] - q[0]; nl = np.linalg.norm(l)
        if nl > 1e-6 and np.max(np.abs((q - q[0]) @ np.array([-l[1], l[0]]) / nl)) < .25: d += f'L{n(q[-1])}'; continue
        t0, t1 = tangente(q), tangente(q[::-1])
        if lisse: t = q[1] - q[-2]; t /= np.linalg.norm(t); t0, t1 = t, -t
        for p in ajuster(q, t0, t1, tol): d += f'C{n(p[1])} {n(p[2])} {n(p[3])}'
    return d + 'Z'


# ---------- L'épaisseur des lettres ----------
def assembler(contours):
    """Contours séparés vers lettres pleines, avec leurs vides."""
    aire = lambda c: np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1])
    # Un vide tourne dans l'autre sens ; le A est fait de deux traits pleins qui se croisent
    plein = np.sign(aire(max(contours, key=lambda c: abs(aire(c)))))
    f = unary_union([Polygon(c).buffer(0) for c in contours if aire(c) * plein > 0]).difference(unary_union([Polygon(c).buffer(0) for c in contours if aire(c) * plein < 0]))
    return [g for g in getattr(f, 'geoms', [f]) if g.area > 5]


def glisser(p, dx, dy):
    """Épaissit le long d'une seule direction : chaque bord est balayé de -d à +d."""
    morceaux = [p]
    for bord in [p.exterior, *p.interiors] if p.geom_type == 'Polygon' else [b for g in p.geoms for b in (g.exterior, *g.interiors)]:
        for a, b in zip(bord.coords, bord.coords[1:]):
            q = Polygon([(a[0] - dx, a[1] - dy), (b[0] - dx, b[1] - dy), (b[0] + dx, b[1] + dy), (a[0] + dx, a[1] + dy)])
            if q.is_valid and q.area > 1e-9: morceaux.append(q)
            elif q.area > 1e-9: morceaux.append(q.buffer(0))
    return unary_union(morceaux)


def epaissir(p, dx, dy):
    """d positif : trait plus épais ; négatif : plus fin. La lettre garde exactement son cadre."""
    x0, y0, x1, y1 = p.bounds
    for ax, ay in ((dx, 0), (0, dy)):
        d = ax or ay
        if d > 0: p = glisser(p, ax, ay)
        elif d < 0:
            cadre = box(x0 - 60, y0 - 60, x1 + 60, y1 + 60); p = p.intersection(cadre.difference(glisser(cadre.difference(p), -ax, -ay)))
    if p.geom_type != 'Polygon': p = max(p.geoms, key=lambda g: g.area)
    a0, b0, a1, b1 = p.bounds; kx, ky = (x1 - x0) / (a1 - a0), (y1 - y0) / (b1 - b0)
    return affine_transform(p, [kx, 0, 0, ky, x0 - a0 * kx, y0 - b0 * ky])


def mots(contours):
    rang = lambda l: (l.bounds[1] + l.bounds[3]) / 2
    lettres = sorted(assembler(contours), key=lambda l: ((rang(l) > 255) + (rang(l) > 385), l.bounds[0]))
    assert len(lettres) == 17, [round(l.area) for l in lettres]
    out = []
    for i, (nom, l) in enumerate(zip('YOURFAVORITEDOULA', lettres)):
        # Unités du dessin : les montants de YOUR étaient à 17, ceux de FAVORITE à 10 et de DOULA à 11
        dx, dy = (-1.2, -3) if i < 4 else (1.35, -1.7) if i < 12 else (1.1, -4.2)
        # La jambe du R supporte mal un amincissement vertical
        out.append(epaissir(l, dx, 0 if nom == 'R' else dy))
    return out


def tr(lettres): return ''.join(tracer(np.array(b.coords)) for l in lettres for b in (l.exterior, *l.interiors))


def svg(nom, vue, corps, fond=''):
    x, y, l, h = vue
    t = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {l} {h}" width="{l}" height="{h}" role="img" aria-label="YourFavoriteDoula">{fond}{corps}</svg>\n'
    # Dessinée 20 fois plus petite que ses unités : les décimales ne se voient pas
    if nom.startswith('navbar'): t = re.sub(r'(?<![\d.])(\d+\.\d+)', lambda m: str(round(float(m[0]))), t)
    open(f'{OUT}/{nom}.svg', 'w').write(t); print(f'{nom:18}{len(t) / 1024:6.1f} Ko')


def simplifier(figures, ecart, enfant=True):
    """Pour 16 et 32 px : sans chignon ni petites pointes, avec des espaces plus larges."""
    plein = lambda *f: unary_union([Polygon(c).buffer(0) for g in f for c in g])
    fermer = lambda p, r: p.buffer(r).buffer(-r)
    tete = max((Polygon(c) for c in figures[0]), key=lambda p: -p.centroid.y if p.area > 9000 else -1e9)
    corps = fermer(plein(*figures), 16).difference(tete.buffer(13))
    corps = max(corps.geoms, key=lambda g: g.area)
    m = fermer(plein(figures[1], figures[2]), 16); e = fermer(plein(figures[2]), 12)
    parts = [unary_union([tete, corps.difference(m.buffer(ecart))]), m.difference(e.buffer(ecart * .8)) if enfant else m] + ([e] if enfant else [])
    net = lambda p: [g.buffer(-3).buffer(3) for g in getattr(p, 'geoms', [p]) if g.area > 3000]
    return [''.join(tracer(np.array(b.coords), .8) for g in net(p) for b in (g.exterior, *g.interiors)) for p in parts]


P = lambda c, d: f'<path fill="{c}" d="{d}"/>'
if __name__ == '__main__':
    doula, mere, enfant, texte = lire('logo-coeur-rose.svg')
    figures = [''.join(tracer(c) for c in f) for f in (doula, mere, enfant)]
    trio = lambda a, b, c: P(a, figures[0]) + P(b, figures[1]) + P(c, figures[2])
    nom = tr(mots(texte)); ligne = ''.join(tracer(c, .3) for c in lire('logo-navbar.svg')[3])
    # En ligne : le symbole est réduit d'un cinquième, et l'espace avant le nom doublé (58 unités dans l'original)
    REDUIT, ESPACE = .8, 116
    reduit = [[(c - (400, 371.5)) * REDUIT + (458 - ESPACE, 371.5) for c in f] for f in (doula, mere, enfant)]
    en_ligne = lambda *c: ''.join(P(x, ''.join(tracer(b) for b in f)) for x, f in zip(c, reduit)) + P(PRUNE, ligne)
    vue_ligne = (54, 98, 2656, 547)
    coeur, symbole = (46, 36, 710, 672), (46, 36, 362, 672)
    svg('coeur-rose', coeur, trio(ROSE, CLAIR, PECHE) + P(ROSE, nom))
    svg('coeur-prune', coeur, trio(ROSE, CLAIR, PECHE) + P(PRUNE, nom))
    svg('coeur-fond-fonce', coeur, trio(ROSE, CLAIR, PECHE) + P(CRAIE, nom))
    svg('coeur-une-couleur', coeur, trio(PRUNE, PRUNE, PRUNE) + P(PRUNE, nom))
    svg('navbar', vue_ligne, en_ligne(ROSE, CLAIR, PECHE))
    svg('navbar-une-couleur', vue_ligne, en_ligne(PRUNE, PRUNE, PRUNE))
    svg('symbole', symbole, trio(ROSE, CLAIR, PECHE))
    contours = (doula, mere, enfant)
    trente, seize = simplifier(contours, 26), simplifier(contours, 44, False)
    # Sur un carreau rose, la silhouette claire reste visible dans un onglet clair comme foncé
    carreau = lambda x, y, c, r: f'<rect x="{x}" y="{y}" width="{c}" height="{c}" rx="{r}" fill="{ROSE}"/>'
    svg('favicon-32', (-177, -8, 760, 760), ''.join(map(P, (CRAIE,) * 3, trente)), carreau(-177, -8, 760, 150))
    svg('favicon-16', (-167, 8, 740, 740), ''.join(map(P, (CRAIE,) * 2, seize)), carreau(-167, 8, 740, 150))
    svg('icone', (-300, -173, 1090, 1090), trio(CRAIE, CRAIE, CRAIE), carreau(-300, -173, 1090, 0))
