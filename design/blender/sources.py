"""Télécharge les ressources CC0 utilisées par lieu.py et mere.py (voir docs/ressources.md).

Usage : python3 sources.py <dossier>
"""
import json, os, sys, urllib.request, zipfile

dest = os.path.abspath(sys.argv[1])
AGENT = {'User-Agent': 'cc0-asset-download/1.0'}
MODELS = ['painted_wooden_nightstand', 'throw_pillows_01']
TEXTURES = ['herringbone_parquet', 'rough_linen']
BODY = 'human-base-meshes-bundle-v1.4.1'


def get(url, path):
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT)) as r, open(path, 'wb') as f:
        f.write(r.read())


def files(name):
    with urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{name}', headers=AGENT)) as r:
        return json.load(r)


for name in MODELS:
    g = files(name)['gltf']['1k']['gltf']
    base = f'{dest}/{name}'
    get(g['url'], f'{base}/{name}.gltf')
    for rel, item in g['include'].items():
        path = os.path.normpath(f'{base}/{rel}')
        assert path.startswith(base + os.sep)
        get(item['url'], path)
for name in TEXTURES:
    get(files(name)['Diffuse']['2k']['jpg']['url'], f'{dest}/{name}.jpg')
get(f'https://download.blender.org/demo/asset-bundles/human-base-meshes/{BODY}.zip', f'{dest}/{BODY}.zip')
with zipfile.ZipFile(f'{dest}/{BODY}.zip') as z:
    z.extract(f'{BODY}/human_base_meshes_bundle.blend', dest)
