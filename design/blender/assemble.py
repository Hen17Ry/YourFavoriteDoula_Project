"""Mélange albédo et lumière, règle les couleurs, et écrit les fichiers servis au navigateur.

Usage : python3 assemble.py <dossier de travail> <dossier public>
"""
import json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter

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


def texture(name, exposure, lift, amount, sat=1., quality=82, tint=(1, 1, 1), grain=False, petit=1024):
    al, li = np.load(f'{work}/{name}_albedo.npy'), np.load(f'{work}/{name}_lumiere.npy')
    if grain: li = polir(li)
    n = al.shape[0]
    up = np.dstack([np.array(Image.fromarray(li[..., i]).resize((n, n), Image.BICUBIC)) for i in range(3)])
    img = srgb(grade(al * up * np.array(tint), exposure, lift, amount, sat))
    # Première ligne = bas de l'image : les textures sont lues sans retournement
    img = Image.fromarray((img * 255 + .5).astype(np.uint8))
    img.save(f'{out}/{name}.webp', quality=quality, method=6)
    img.resize((petit, petit), Image.LANCZOS).save(f'{out}/{name}-1024.webp', quality=quality - 8, method=6)


header, blob = {}, bytearray()


def push(a):
    while len(blob) % 4: blob.append(0)
    at = len(blob); blob.extend(a.tobytes()); return at


def mesh(name, co, uv, vi, tri):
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
    print(name, len(idx) // 3, 'triangles', len(p), 'sommets')


def lots(batch, noms):
    """Un lot par morceau : Blender les a rangés tous les six mètres."""
    d = np.load(f'{work}/{batch}.npz')
    cx = d['co'][d['vi'][d['tri']]].reshape(-1, 3, 3)[:, :, 0].mean(1)
    for i, nom in enumerate(noms):
        sel = np.repeat(np.round(cx / 6) == i, 3)
        co = d['co'].copy(); co[:, 0] -= 6 * i
        mesh(nom, co, d['uv'], d['vi'], d['tri'][sel])


lots('facade', ['facade_a', 'facade_b', 'facade_c', 'facade_o', 'facade_t'])
lots('rue', ['boulangerie', 'porte', 'vitrine', 'sol', 'reverbere', 'velo', 'jardiniere', 'plante', 'chat', 'linge', 'cheminee'])
# Nuit : ombres lilas. Jour : couleurs nettes, ombres bleu brume.
for n in ('facade', 'rue'):
    texture(n, 1.3, '#978dc0', .5, .92)
    texture(f'{n}_jour', .93, '#b3b0e4', .3, 1.22, tint=(1.05, .945, .955))
for n, e, petit in (('murs', 1.22, 1024), ('objets', 1.25, 1024), ('elle', 1.2, 512)):
    if os.path.exists(f'{work}/{n}.npz'):
        d = np.load(f'{work}/{n}.npz'); mesh(n, d['co'], d['uv'], d['vi'], d['tri'])
        texture(n, e, '#8f84b8', .42, .92, grain=True, petit=petit)

# La mère derrière le voile : adoucie, couleurs étalées sous les bords transparents
m = np.array(Image.open(f'{work}/mere.png').convert('RGBA').resize((640, 640), Image.LANCZOS), np.float32) / 255
def flou(a, r): return np.array(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
al = m[..., 3]
rgb = np.dstack([flou(m[..., i] * al, 1.6) for i in range(3)]) / np.maximum(flou(al, 1.6), .02)[..., None]
large = np.dstack([flou(m[..., i] * al, 14) for i in range(3)]) / np.maximum(flou(al, 14), .02)[..., None]
bord = np.clip(flou(al, 1.6) * 4, 0, 1)[..., None]
Image.fromarray((np.clip(np.dstack([rgb * bord + large * (1 - bord), flou(al, 1.8)]), 0, 1) * 255).astype(np.uint8), 'RGBA').save(f'{out}/mere.webp', quality=80, alpha_quality=85, exact=True, method=6)

# Images fixes : pièces vues derrière les fenêtres, puis images des sections de lecture
vues = f'{work}/images'
PIECES = ['prepare', 'body', 'feed', 'sleep', 'emotions', 'partner']
if all(os.path.exists(f'{vues}/piece-{n}.png') for n in PIECES):
    planche = Image.new('RGB', (1152, 960))
    for i, n in enumerate(PIECES):
        planche.paste(Image.open(f'{vues}/piece-{n}.png').convert('RGB').resize((384, 480), Image.LANCZOS), (i % 3 * 384, i // 3 * 480))
    planche.save(f'{out}/pieces.webp', quality=80, method=6)
if os.path.exists(f'{vues}/matin.png'):
    Image.open(f'{vues}/matin.png').convert('RGB').resize((768, 768), Image.LANCZOS).save(f'{out}/matin.webp', quality=80, method=6)
os.makedirs(f'{out}/images', exist_ok=True)
for f in sorted(os.listdir(vues)) if os.path.isdir(vues) else []:
    if f.startswith('piece-') or f == 'matin.png': continue
    Image.open(f'{vues}/{f}').convert('RGB').save(f'{out}/images/{f[:-4]}.webp', quality=78, method=6)

j = json.dumps(header, separators=(',', ':')).encode()
j += b' ' * (-(4 + len(j)) % 4)
open(f'{out}/lieu.bin', 'wb').write(struct.pack('<I', len(j)) + j + blob)
for f in sorted(os.listdir(out)): print(f'{f:22} {os.path.getsize(f"{out}/{f}") / 1024:8.0f} Ko')
