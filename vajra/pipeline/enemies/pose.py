"""pose.py <husk|brute|spitter> <out.npz> <clip:time|bind> [parts=var_a,weapon] [lod=0] : the game mesh in a pose of the shared library, skinned here, for shot.py to light."""
import sys, importlib; from make import *; import rig
n, out, pz = sys.argv[1:4]; a = dict(x.split('=') for x in sys.argv[4:]); m = importlib.import_module(n); g = np.load(f'{OUT}/{n}.game.npz'); lod = a.get('lod', '0'); far_ = lod == '2'; show = a.get('parts', 'weapon').split(',') + ['body']
if n == 'spitter':
    c, t = ('Idle', 0) if pz == 'bind' else pz.split(':'); k = 'far_' if far_ and 'far_V' in g else ''; M = np.tile(np.eye(4), (19, 1, 1)) if pz == 'bind' else m.world(*m.solve(c, float(t))); V, N = rig.skin(g[k + 'V'].astype(float), g[k + 'W'], M, g[k + 'N'].astype(float)); np.savez(out, V=V.astype(np.float32), N=N.astype(np.float32), UV=g[k + 'UV'], I=g[f'I{lod}'], crumble=g[k + 'crumble'], tex=f'{OUT}/{n}' + ('_far' if k else '')); print('posed', V.min(0).round(2), V.max(0).round(2), len(g[f'I{lod}'])); sys.exit()
r = m.RIG; SZ = getattr(m, 'SIZE', 1.)
if pz == 'bind': M = np.tile(np.eye(4), (len(r.names), 1, 1)); J = np.array([rig.M4(r.restR[i], r.restP[i]) for i in range(len(r.names))])
else: c, t = pz.split(':'); t = float(t); t = t[1:] if isinstance(t, str) else t * r.u.dur(c) if 'rel' in a else t; M, J = r.clipM(c, t)
Vs, Ns, Us, Is, Cs, k = [], [], [], [], [], 0
for p in g['parts']:
    if p not in show: continue
    k_ = f'{p}_far' if far_ and f'{p}_far_V' in g else str(p); V, N = g[f'{k_}_V'], g[f'{k_}_N']; b = m.PARTS[str(p)].get('bone')
    if b:
        Q = M[r.ix[b]]
        if p == 'weapon': R, t0 = m.GRIP; V = V @ R.T + t0; N = N @ R.T
        V, N = V @ Q[:3, :3].T + Q[:3, 3], N @ Q[:3, :3].T
    else: V, N = rig.skin(V, g[f'{k_}_W'], M, N)
    Vs.append(V); Ns.append(N); Us.append(g[f'{k_}_UV']); Is.append(g[f'{p}_I{lod}'] + k); Cs.append(g[f'{k_}_crumble']); k += len(V)
V = np.concatenate(Vs) * SZ; np.savez(out, V=V.astype(np.float32), N=np.concatenate(Ns).astype(np.float32), UV=np.concatenate(Us), I=np.concatenate(Is), crumble=np.concatenate(Cs), tex=f'{OUT}/{n}' + ('_far' if far_ and 'body_far_V' in g else '')); print('posed', V.min(0).round(2), V.max(0).round(2), len(np.concatenate(Is)))
