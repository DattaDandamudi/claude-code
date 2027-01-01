"""PNG -> KTX2 with measured rate/distortion.   python3 pipeline/textures/encode.py measure [name ...]   |   pack [budgetMB]
measure: encodes every map with several settings, decodes them again and records bytes and error in <cache>/enc/table.json (skips what is up to date).
pack:    picks one setting per map so that total bytes stay under the budget and the weighted error is least, then writes assets/textures/<name>_<map>.ktx2."""
import sys, os, json, subprocess, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from fetch import CACHE
Image.MAX_IMAGE_PIXELS = None
SRC, TMP = os.path.join(CACHE, 'out'), os.path.join(CACHE, 'enc'); TAB = os.path.join(TMP, 'table.json')
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/textures')
KTX = '/opt/tools/ktx/bin/ktx'; ENV = {**os.environ, 'LD_LIBRARY_PATH': '/opt/tools/ktx/lib'}
E = lambda q: ['--encode', 'basis-lz', '--clevel', '1', '--qlevel', str(q)]
U = lambda l: ['--encode', 'uastc', '--uastc-quality', '1', '--uastc-rdo', '--uastc-rdo-l', str(l), '--uastc-rdo-d', '8192', '--zstd', '18']
SETS = {'col': {'e128': E(128), 'e210': E(210)}, 'nrm': {'e80': E(80), 'e160': E(160)}, 'arm': {'e60': E(60)}}; MORE = {'col': {'e64': E(64)}, 'nrm': {'e255': E(255)}, 'arm': {'e130': E(130)}}  # MORE for the 4K and hero sets
SMOOTH = {'gold': (2,), 'brass': (2,), 'copper': (2,), 'cloth_silk': (4,)}  # block patterns show in the highlights of smooth surfaces: UASTC allowed, and always used on polished metal
WEIGHT = {'sandstone_buff': 2, 'granite_dark': 2, 'cracked_mud': 1.8, 'sandstone_blocks': 1.4, 'sandstone_red': 1.3, 'dust_ground': 1.4, 'gneiss_cliff': 1.3, 'serpent_scales': 1.4, 'skin_ash_crack': 1.3, 'bronze_aged': 1.3, 'schist_carved': 1.2, 'gold': 1.3, 'bone': 1.3}

def run(*a):
    r = subprocess.run([KTX, *a], env=ENV, capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stdout + r.stderr)
def encode(png, out, m, args):
    f = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if m == 'col' else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none']
    if m == 'nrm': f += ['--normalize']
    f += ['--convert-texcoord-origin', 'bottom-left']  # bottom row first: v up = image up = green, see library.js
    run('create', '--generate-mipmap', '--mipmap-wrap', 'wrap', '--threads', '3', *f, *args, png, out)
def error(png, ktx, m):
    """Mean error of the central 2048 px at full and half resolution, in roughly comparable perceptual units."""
    d = os.path.join(TMP, f'd{os.getpid()}.png'); run('extract', '--transcode', 'rgba8', '--level', '0', ktx, d)
    a = np.asarray(Image.open(png).convert('RGB')); b = np.asarray(Image.open(d).convert('RGB'))[::-1]; a, b = (x[:2048, :2048].astype(np.float32) / 255 for x in (a, b)); os.remove(d); n = a.shape[0]
    h = lambda x: x.reshape(n // 2, 2, n // 2, 2, 3).mean((1, 3))
    if m == 'nrm':
        u = lambda x: x / np.linalg.norm(x, axis=-1, keepdims=True); e = lambda x, y: np.degrees(np.arccos(np.clip((u(x) * u(y)).sum(-1), -1, 1))).mean()
        a, b = a * 2 - 1, b * 2 - 1; return float(.4 * e(a, b) + .6 * e(h(a), h(b)))  # degrees
    w = np.array([.3, .5, .2]) if m == 'col' else np.array([.35, .5, .15]); e = lambda x, y: (np.abs(x - y) * w).sum(-1).mean() * 100
    return float(.4 * e(a, b) + .6 * e(h(a), h(b)))  # percent
def table(): return json.load(open(TAB)) if os.path.exists(TAB) else {}
def names(): return sorted(f[:-8] for f in os.listdir(SRC) if f.endswith('_col.png'))

def measure(only):
    os.makedirs(TMP, exist_ok=True)
    for n in only or names():
        for m in ('col', 'nrm', 'arm'):
            png = f'{SRC}/{n}_{m}.png'; mt = os.path.getmtime(png); key = f'{n}_{m}'; sets = {**SETS[m], **(MORE[m] if WEIGHT.get(n, 1) >= 1.8 else {})}
            if m == 'nrm' and n in SMOOTH: sets.update({f'u{l}': U(l) for l in SMOOTH[n]})
            for s, args in sets.items():
                t = table(); row = t.get(key, {}).get(s); out = f'{TMP}/{key}.{s}.ktx2'
                if row and row['mt'] == mt and os.path.exists(out): continue
                encode(png, out, m, args); t = table(); t.setdefault(key, {})[s] = dict(mt=mt, bytes=os.path.getsize(out), err=round(error(png, out, m), 3)); json.dump(t, open(TAB, 'w'))
            print(key, {s: (round(r['bytes'] / 1e6, 2), r['err']) for s, r in table()[key].items()}, flush=True)

def pack(budget):
    t = table(); t = {k: ({s: r for s, r in v.items() if s[0] == 'u'} if k[:-4] in ('gold', 'brass', 'copper') and k.endswith('nrm') else v) for k, v in t.items()}; keys = [k for k in (f'{n}_{m}' for n in names() for m in ('col', 'nrm', 'arm')) if t.get(k)]; K = {'col': 1., 'nrm': .55, 'arm': .45}
    cost = lambda k, r, lam: r['err'] * K[k[-3:]] * WEIGHT.get(k[:-4], 1) + lam * r['bytes'] / 1e6
    lo, hi = 1e-3, 1e3
    for _ in range(60):
        lam = (lo * hi) ** .5; pick = {k: min(t[k], key=lambda s: cost(k, t[k][s], lam)) for k in keys}; tot = sum(t[k][pick[k]]['bytes'] for k in keys)
        if tot > budget * 1e6: lo = lam
        else: hi = lam
    pick = {k: min(t[k], key=lambda s: cost(k, t[k][s], hi)) for k in keys}
    for k in keys: shutil.copyfile(f'{TMP}/{k}.{pick[k]}.ktx2', f'{DST}/{k}.ktx2'); print(f"{k:22s} {pick[k]:5s} {t[k][pick[k]]['bytes']/1e6:5.2f} MB  err {t[k][pick[k]]['err']}")
    print('total %.1f MB in %d files' % (sum(t[k][pick[k]]['bytes'] for k in keys) / 1e6, len(keys)))
if __name__ == '__main__': measure(sys.argv[2:]) if sys.argv[1] == 'measure' else pack(float(sys.argv[2]) if len(sys.argv) > 2 else 41.)
