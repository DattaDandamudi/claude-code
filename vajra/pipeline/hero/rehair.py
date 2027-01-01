"""Only the hair. Takes S/hair.pkl and S/tex/hair_*.png from hair.py, and the skeleton from S/final.pkl, and puts them into a hero that is already built; every other mesh and map stays bit for bit (splice.mjs checks it).   python3 hair.py && python3 rehair.py [in.glb] [out.glb] [fast]"""
import sys, pickle, shutil, subprocess; import export as EX; from export import *; from hair import weights
a = [x for x in sys.argv[1:] if x != 'fast']; src = a[0] if a else OUT; out = a[1] if len(a) > 1 else src; fast = 'fast' in sys.argv
ps, bones, far, sb, _ = pickle.load(open(S + '/hair.pkl', 'rb')); rig = pickle.load(open(S + '/final.pkl', 'rb'))['rig']; near = [p for p in ps if p.mat in ('hair', 'braid')]; far = far + [p for p in near if p.name == 'tuft']
for p in {id(p): p for p in near + far}.values(): p.W = weights(p, rig, [b[0] for b in bones], sb); p.atlas = p.UV
g = Glb(); base, sk = skeleton(g, rig); G = g.g; G['materials'] = [dict(name='arani_' + m, normalTexture=dict(index=0)) for m in ('hair', 'braid')]; ch = [base]
for lod, set_ in enumerate((near, far)):
    for i, m in enumerate(('hair', 'braid')): d = merge_mat(set_, rig, m); nm = MESH[m] + ('_LOD1' if lod else ''); G['meshes'].append(dict(name=nm, primitives=[prim(g, i, d)])); G['nodes'].append(dict(name=nm, mesh=len(G['meshes']) - 1, skin=sk)); ch.append(len(G['nodes']) - 1); print(nm, len(d[0]), 'vertices', len(d[5]), 'triangles')
G['textures'] = []; G['scenes'] = [dict(nodes=ch)]; w = S + '/rehair'; os.makedirs(w, exist_ok=True); g.save(w + '/raw.glb'); subprocess.run(['node', HERE + '/compress.mjs', w + '/raw.glb', w + '/mo.glb'], check=True)
for n in ('hair_col', 'hair_nrm', 'hair_orm'): open(f'{w}/{n}.ktx2', 'wb').write(ktx(n, fast))
subprocess.run(['node', HERE + '/splice.mjs', src, w + '/mo.glb', w, w + '/out.glb'], check=True); shutil.copy(w + '/out.glb', out); print(out, os.path.getsize(out))
