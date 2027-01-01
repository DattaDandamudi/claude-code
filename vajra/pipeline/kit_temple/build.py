"""Generate and bake pieces to an npz cache: python build.py [piece ...|all] [k=32]. Geometry comes from pieces_*.py and towers.py, colliders from colliders.py."""
import sys, os, time, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, tk, bake, registry, colliders
OUT = os.environ.get('KIT_CACHE', os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')); os.makedirs(OUT, exist_ok=True)
X3 = [tk.T(s * 3, 0, 0) for s in (-1, 1)]; X6 = [tk.T(s * 6, 0, 0) for s in (-1, 1)]
GH = {**{n: X3 for n in 'beam_3 plinth_3 wall_3 wall_niche_3 wall_jali_3 door_3 cornice_3 parapet_3 kakshasana_3 stair_3'.split()}, **{n: [tk.T(x * 3, 0, z * 3) for x in (-1, 0, 1) for z in (-1, 0, 1) if x or z] for n in ('floor_3a', 'floor_3b', 'floor_3c')}, 'beam_6': X6, 'roof_slab_6': [tk.T(x * 6, 0, z * 6) for x, z in ((1, 0), (-1, 0), (0, 1), (0, -1))], 'ceiling_lotus': []}
STAND = set('pillar_square pillar_turned pillar_yali plinth_3 plinth_corner wall_3 wall_niche_3 wall_jali_3 door_3 door_grand parapet_3 kakshasana_3 stair_3 stair_grand_9 torana gopuram shikhara_main shikhara_small deepa_stambha dhvaja_stambha forge_hearth bellows anvil diya rubble_a rubble_b rubble_c broken_pillar_a broken_pillar_b'.split())
RAD = {'gopuram': 4., 'shikhara_main': 5., 'shikhara_small': 3., 'diya': .10, 'bell_small': .3, 'bell_large': .8, 'lamp_hanging': .4, 'anvil': .8, 'bell_large_clapper': .3, 'bell_small_clapper': .1, 'forge_hearth': 3.}
DIRT = {n: .7 for n in 'plinth_3 plinth_corner stair_3 stair_grand_9 torana gopuram shikhara_main shikhara_small deepa_stambha'.split()}
def build(n, k):
    t0 = time.time(); D = {}; info = []
    for l in (0, 1, 2):
        g = registry.gen(n, l); big = n in ('gopuram', 'shikhara_main'); pr = bake.finish(g, k=(max(12, k // 2) if big else k) if l == 0 else k, R=RAD.get(n, 2.5), ghosts=GH.get(n, ()), ground=n in STAND, cull=l < 2 or big, dirt=DIRT.get(n, 0.)); info.append(sum(len(p['idx']) for p in pr))
        D[f'L{l}_m'] = np.array([p['mat'] for p in pr])
        for i, p in enumerate(pr):
            for q in ('pos', 'nrm', 'uv', 'col', 'idx'): D[f'L{l}_{i}_{q}'] = p[q]
    c = getattr(colliders, n)().flat(); V = np.round(c['v'], 4); u, iv = np.unique(V, axis=0, return_inverse=True); t = iv.ravel()[c['t']]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]; D['C_pos'], D['C_idx'] = u.astype(np.float32), t.astype(np.uint32); D['E'] = np.array(json.dumps(registry.empties(n)))
    np.savez(f'{OUT}/{n}.npz', **D); print(f'{n:18s} {info[0]:7d}{info[1]:7d}{info[2]:7d}  col {len(t):5d}  {time.time() - t0:.1f}s', flush=True)
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if '=' not in x]; o = dict(x.split('=') for x in sys.argv[1:] if '=' in x)
    for n in (registry.ORDER if not a or a == ['all'] else a):
        try: build(n, int(o.get('k', 32)))
        except Exception as e: import traceback; traceback.print_exc(); print('FAILED', n, flush=True)
