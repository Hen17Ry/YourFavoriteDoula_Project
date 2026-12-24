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


def texture(name, exposure, lift, amount, sat=1., quality=82, tint=(1, 1, 1), grain=False):
    al, li = np.load(f'{work}/{name}_albedo.npy'), np.load(f'{work}/{name}_lumiere.npy')
    if grain: li = polir(li)
    n = al.shape[0]
    up = np.dstack([np.array(Image.fromarray(li[..., i]).resize((n, n), Image.BICUBIC)) for i in range(3)])
    img = srgb(grade(al * up * np.array(tint), exposure, lift, amount, sat))
    # Première ligne = bas de l'image : les textures sont lues sans retournement
    img = Image.fromarray((img * 255 + .5).astype(np.uint8))
    img.save(f'{out}/{name}.webp', quality=quality, method=6)
    img.resize((1024, 1024), Image.LANCZOS).save(f'{out}/{name}-1024.webp', quality=quality, method=6)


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
    q = np.zeros((len(p), 4), np.uint16); q[:, :3] = np.round((p - lo) / size * 65535)
    idx = inv.astype(np.uint16 if len(p) < 65536 else np.uint32)
    header[name] = dict(min=[round(float(v), 5) for v in lo], size=[round(float(v), 5) for v in size], vertices=len(p), indices=len(idx),
                        wide=idx.dtype == np.uint32, position=push(q), uv=push(t), index=push(idx))
    print(name, len(idx) // 3, 'triangles', len(p), 'sommets')


d = np.load(f'{work}/facade.npz')
cx = d['co'][d['vi'][d['tri']]].reshape(-1, 3, 3)[:, :, 0].mean(1)
for i, part in enumerate('abct'):
    sel = np.repeat(np.round(cx / 6) == i, 3)
    co = d['co'].copy(); co[:, 0] -= 6 * i
    mesh(f'facade_{part}', co, d['uv'], d['vi'], d['tri'][sel])
texture('facade', 1.3, '#978dc0', .5, .92)
for n, e in (('murs', 1.08), ('objets', 1.15)):
    if os.path.exists(f'{work}/{n}.npz'):
        d = np.load(f'{work}/{n}.npz'); mesh(n, d['co'], d['uv'], d['vi'], d['tri'])
        texture(n, e, '#8f84b8', .42, .86, grain=True)

# Ombre de la mère : 0 = pleine lumière, 1 = ombre
light = np.load(f'{work}/ombre.npy')
light = light / np.median(light[:, :60], 1)[:, None]
s = 1 - np.clip(light, 0, 1)
s[:, -40:] = 0
# Rouge : ombre nette. Vert et bleu : de plus en plus floue. Le navigateur n'a plus rien à flouter.
im = Image.fromarray((s * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
Image.merge('RGB', [im.filter(ImageFilter.GaussianBlur(r)) for r in (2.5, 8, 20)]).save(f'{out}/ombre.webp', lossless=True, method=6)

j = json.dumps(header, separators=(',', ':')).encode()
j += b' ' * (-(4 + len(j)) % 4)
open(f'{out}/lieu.bin', 'wb').write(struct.pack('<I', len(j)) + j + blob)
for f in sorted(os.listdir(out)): print(f'{f:22} {os.path.getsize(f"{out}/{f}") / 1024:8.0f} Ko')
