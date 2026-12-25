"""Mélange albédo et lumière, règle les couleurs, et écrit les fichiers servis au navigateur.

Usage : python3 assemble.py <dossier de travail> <dossier public>
TEXTURES=murs,elle_jour ne refait que ces textures ; TEXTURES= n'en refait aucune.
"""
import concurrent.futures as cf
import gzip, json, multiprocessing, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

work, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)


def grade(x, exposure, lift, amount, sat=1.):
    """Exposition, épaule douce, ombres relevées vers une couleur : jamais de noir."""
    x = np.maximum(x, 0) * exposure
    knee = .6
    x = np.where(x < knee, x, knee + (1 - knee) * (1 - np.exp(-(x - knee) / (1 - knee))))
    y = x @ np.array([.2126, .7152, .0722])
    x = y[..., None] + (x - y[..., None]) * sat
    return lin(lift) * amount * (1 - y[..., None]) ** 3 + x * (1 - amount * (1 - y[..., None]) ** 3 * .5)


def polir(a, r=2):
    """Médiane 5 x 5 : retire le grain que le débruiteur laisse dans les zones sombres."""
    out = np.empty_like(a)
    for c in range(3):
        p = np.pad(a[..., c], r, 'edge'); n, m = a.shape[:2]
        for y in range(0, n, 256):
            h = min(256, n - y)
            v = np.stack([p[y + i:y + i + h, j:j + m] for i in range(2 * r + 1) for j in range(2 * r + 1)])
            out[y:y + h, :, c] = np.median(v, 0)
    return out


def eclairer(name, al, li):
    """Léa bouge. L'ombre calculée là où sa joue touchait le bonnet, ou sous sa main, resterait comme une tache."""
    d = np.load(f'{work}/{name}.npz'); t = d['vi'][d['tri']].reshape(-1, 3); u = d['uv'][d['tri']].reshape(-1, 3, 2)
    groupe = np.arange(len(d['co']))                      # un numéro par objet séparé
    while True:
        bas = groupe[t].min(1); avant = groupe.copy()
        for c in range(3): np.minimum.at(groupe, t[:, c], bas)
        if (groupe == avant).all(): break
    n, m = al.shape[0], li.shape[0]; li = li.copy(); lum = li.mean(2)
    centre = np.clip((u.mean(1) * n).astype(int), 0, n - 1); teinte = al[centre[:, 1], centre[:, 0]]
    for g in np.unique(groupe):
        s = groupe == g; f = s[t[:, 0]]
        if s.sum() < 300: continue
        a, taille = np.median(teinte[f], 0), np.ptp(d['co'][s], 0).max()
        bonnet = a[2] < a[1] * .75 and a[1] > .7 and taille < .2
        main = np.abs(d['geste1'][s]).max() > .3 and a[2] < .5
        if not (bonnet or main): continue
        im = Image.new('L', (m, m)); dr = ImageDraw.Draw(im)
        for p in u[f] * m: dr.polygon([tuple(q) for q in p], fill=1, outline=1)
        z = np.array(im) > 0; v = lum[z]; bas = np.percentile(v[v > 1e-4], 82 if bonnet else 88)
        clair = li[z][v > bas].mean(0) / v[v > bas].mean()
        li[z] += ((v ** 6 + bas ** 6) ** (1 / 6) - v)[:, None] * clair
        if bonnet:                                        # la couleur aussi : la joue y laisse une couture
            im = Image.new('L', (n, n)); dr = ImageDraw.Draw(im)
            for p in u[f] * n: dr.polygon([tuple(q) for q in p], fill=1, outline=1)
            al[np.array(im) > 0] = a
        print('éclairci', 'bonnet' if bonnet else 'main', int(z.sum()), 'points')
    return li


taches = []
def texture(*a, **k):
    if 'TEXTURES' not in os.environ or a[0] in os.environ['TEXTURES'].split(','): taches.append((a, k))


def calculer(name, exposure, lift, amount, sat=1., quality=82, tint=(1, 1, 1), grain=False, petit=1024, eclaircir=False):
    al, li = np.load(f'{work}/{name}_albedo.npy'), np.load(f'{work}/{name}_lumiere.npy')
    if grain: li = polir(li)
    if eclaircir: li = eclairer(name.split('_')[0], al, li)
    n = al.shape[0]
    up = np.dstack([np.array(Image.fromarray(li[..., i].astype(np.float32)).resize((n, n), Image.BICUBIC)) for i in range(3)])
    img = srgb(grade((al * up * np.array(tint)).astype(np.float32), exposure, lift, amount, sat))
    # Première ligne = bas de l'image : les textures sont lues sans retournement
    img = Image.fromarray((img * 255 + .5).astype(np.uint8))
    img.save(f'{out}/{name}.webp', quality=quality, method=6)
    img.resize((petit, petit), Image.LANCZOS).save(f'{out}/{name}-1024.webp', quality=quality - 8, method=6)


header, blob = {}, bytearray()


def serrer(a):
    """Chaque valeur devient l'écart avec la précédente, puis les octets de même poids sont groupés : gzip fait le reste."""
    a = a.reshape(len(a), -1); large = a.dtype == np.uint32
    d = np.diff(a.astype(np.int64), axis=0, prepend=np.zeros((1, a.shape[1]), np.int64))
    # Les écarts se calculent modulo 2^16 ou 2^32 : la page fait la même addition, avec le même débordement
    d = d.astype(np.int32 if large else np.int16).astype(np.int32)
    z = ((d << 1) ^ (d >> 31)).astype(a.dtype)
    return z.T.copy().view(np.uint8).reshape(-1, a.dtype.itemsize).T.tobytes()


def push(a):
    at = len(blob); blob.extend(serrer(a)); return at


def mesh(name, co, uv, vi, tri, gestes=()):
    """Sommets sur 16 bits : trois fois plus léger, sans décodeur WebAssembly à autoriser."""
    pos = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)     # axes de Three.js
    u = np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16)
    key = np.column_stack([vi[tri], u[tri]]).astype(np.int64)
    key = key[:, 0] << 32 | key[:, 1] << 16 | key[:, 2]
    _, first, inv = np.unique(key, return_index=True, return_inverse=True)
    # Ordre de première apparition : meilleur pour le cache et la compression
    order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order))
    first, inv = first[order], rank[inv]
    p, t = pos[vi[tri[first]]], u[tri[first]]
    lo, size = p.min(0), np.maximum(p.max(0) - p.min(0), 1e-6)
    # Trois nombres par sommet : la page ajoute le quatrième, que la carte graphique attend
    q = np.round((p - lo) / size * 65535).astype(np.uint16)
    idx = inv.astype(np.uint16 if len(p) < 65536 else np.uint32)
    header[name] = dict(min=[round(float(v), 5) for v in lo], size=[round(float(v), 5) for v in size], vertices=len(p), indices=len(idx),
                        wide=idx.dtype == np.uint32, position=push(q), uv=push(t), index=push(idx))
    if gestes:
        g = [np.stack([d[:, 0], d[:, 2], -d[:, 1]], 1)[vi[tri[first]]] for d in gestes]
        k = float(max(np.abs(d).max() for d in g))
        header[name]['gestes'] = dict(echelle=round(k, 5), ou=[push(np.minimum(np.round((d / k + 1) * 32767 / 128), 511).astype(np.uint16) * 128) for d in g])
    print(name, len(idx) // 3, 'triangles', len(p), 'sommets')


def lots(batch, noms):
    """Un lot par morceau : Blender les a rangés tous les six mètres."""
    d = np.load(f'{work}/{batch}.npz')
    cx = d['co'][d['vi'][d['tri']]].reshape(-1, 3, 3)[:, :, 0].mean(1)
    for i, nom in enumerate(noms):
        sel = np.repeat(np.round(cx / 6) == i, 3)
        co = d['co'].copy(); co[:, 0] -= 6 * i
        mesh(nom, co, d['uv'], d['vi'], d['tri'][sel])


JOUR_CHAMBRE = .8
lots('facade', ['facade_a', 'facade_b', 'facade_c', 'facade_o', 'facade_t'])
lots('rue', ['boulangerie', 'porte', 'vitrine', 'sol', 'reverbere', 'velo', 'jardiniere', 'plante', 'chat', 'linge', 'cheminee'])
# Nuit : ombres lilas. Jour : couleurs nettes, ombres bleu brume.
for n in ('facade', 'rue'):
    texture(n, 1.3, '#978dc0', .5, .92)
    texture(f'{n}_jour', .93, '#b3b0e4', .3, 1.22, tint=(1.05, .945, .955))
for n, e, petit in (('murs', 1.42, 1024), ('objets', 1.25, 1024), ('elle', 1.2, 512)):
    if os.path.exists(f'{work}/{n}.npz'):
        d = np.load(f'{work}/{n}.npz'); mesh(n, d['co'], d['uv'], d['vi'], d['tri'], [d[k] for k in ('geste1', 'geste2') if k in d.files])
        texture(n, e, '#8f84b8', .42, .92, grain=True, petit=petit, eclaircir=n == 'elle')
        # Le matin : lumière rose, ombres claires
        texture(f'{n}_jour', JOUR_CHAMBRE, '#d9b9cc', .34, .96, grain=True, petit=petit, tint=(1.04, .99, .97), eclaircir=n == 'elle')

# Silhouettes sur fond transparent : bords adoucis, couleurs étalées sous le vide
def flou(a, r): return np.array(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def detourer(fichier, taille, doux):
    m = np.array(Image.open(fichier).convert('RGBA').resize(taille, Image.LANCZOS), np.float32) / 255
    al = m[..., 3]
    rgb = np.dstack([flou(m[..., i] * al, doux) for i in range(3)]) / np.maximum(flou(al, doux), .02)[..., None]
    large = np.dstack([flou(m[..., i] * al, 14) for i in range(3)]) / np.maximum(flou(al, 14), .02)[..., None]
    bord = np.clip(flou(al, doux) * 4, 0, 1)[..., None]
    return Image.fromarray((np.clip(np.dstack([rgb * bord + large * (1 - bord), flou(al, doux)]), 0, 1) * 255).astype(np.uint8), 'RGBA')


def planche(prefixe, nombre, colonnes, taille, doux, nom, quality):
    l, h = taille; p = Image.new('RGBA', (l * colonnes, h * -(-nombre // colonnes)))
    for i in range(nombre): p.paste(detourer(f'{vues}/{prefixe}-{i}.png', taille, doux), (i % colonnes * l, i // colonnes * h))
    p.save(f'{out}/{nom}.webp', quality=quality, alpha_quality=80, exact=True, method=6)


vues = f'{work}/images'
if os.path.exists(f'{vues}/berce-7.png'): planche('berce', 8, 4, (224, 448), 1.1, 'mere', 74)
if os.path.exists(f'{vues}/gens-9.png'): planche('gens', 10, 5, (192, 384), .7, 'gens', 78)

# Images fixes : pièces vues derrière les fenêtres, puis images des sections de lecture
PIECES = ['prepare', 'body', 'feed', 'sleep', 'emotions', 'partner']
if all(os.path.exists(f'{vues}/piece-{n}.png') for n in PIECES):
    pl = Image.new('RGB', (1152, 960))
    for i, n in enumerate(PIECES):
        pl.paste(Image.open(f'{vues}/piece-{n}.png').convert('RGB').resize((384, 480), Image.LANCZOS), (i % 3 * 384, i // 3 * 480))
    pl.save(f'{out}/pieces.webp', quality=80, method=6)
if os.path.exists(f'{vues}/matin.png'):
    Image.open(f'{vues}/matin.png').convert('RGB').resize((768, 768), Image.LANCZOS).save(f'{out}/matin.webp', quality=80, method=6)
if os.path.exists(f'{vues}/doula.png'):
    Image.open(f'{vues}/doula.png').convert('RGB').resize((512, 640), Image.LANCZOS).save(f'{out}/doula.webp', quality=78, method=6)
def rosir(img):
    """La pierre crème prend le rose du matin, comme dans le récit. Une pierre déjà rose ne change pas."""
    a = np.array(img, np.float32) / 255; haut, bas = a.max(2), a.min(2)
    creme = np.clip((a[..., 0] - a[..., 2]) / .12, 0, 1) * np.clip((a[..., 1] - a[..., 2]) / .04, 0, 1)
    pale = np.clip((.34 - (haut - bas) / np.maximum(haut, .01)) / .16, 0, 1) * np.clip((haut - .5) / .2, 0, 1)
    w = (creme * pale)[..., None]
    return Image.fromarray((np.clip(a * (1 - w) + w * (a * (1, .925, 1) + (0, 0, .02)), 0, 1) * 255).astype(np.uint8))


os.makedirs(f'{out}/images', exist_ok=True)
for f in sorted(os.listdir(vues)) if os.path.isdir(vues) else []:
    if f.startswith(('piece-', 'berce-', 'gens-')) or f in ('matin.png', 'doula.png'): continue
    img = Image.open(f'{vues}/{f}').convert('RGB')
    if f.startswith(('cour', 'module-')): img = rosir(img)
    img.save(f'{out}/images/{f[:-4]}.webp', quality=78, method=6)

# Deux à la fois : chaque texture occupe quelques centaines de mégaoctets
with cf.ProcessPoolExecutor(2, multiprocessing.get_context('fork')) as groupe:
    for t in [groupe.submit(calculer, *a, **k) for a, k in taches]: t.result()
j = json.dumps(header, separators=(',', ':')).encode()
j += b' ' * (-(4 + len(j)) % 4)
open(f'{out}/lieu.bin', 'wb').write(gzip.compress(struct.pack('<I', len(j)) + j + bytes(blob), 9, mtime=0))
for f in sorted(os.listdir(out)): print(f'{f:22} {os.path.getsize(f"{out}/{f}") / 1024:8.0f} Ko')
