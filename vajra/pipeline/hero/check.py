"""check.py : structure of the two shipped files against the contract (skeleton names, parents and rest rotations vs the Quaternius library, morphs, triangles, size)"""
import sys, glob; from geo import *; import struct
def glb(p):
    b = open(p, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; return json.loads(b[20:20 + n]), b
def tri(g, m): return sum(g['accessors'][p['indices']]['count'] // 3 for p in g['meshes'][m]['primitives'])
def main():
    import json as J; bad = []; g, b = glb(ROOT + '/assets/models/hero_arani.glb'); print('hero', round(len(b) / 1e6, 2), 'MB', g.get('extensionsUsed')); len(b) > 18e6 and bad.append('over 18 MB')
    N = g['nodes']; by = {n['name']: n for n in N}; par = {c: n['name'] for n in N for c in n.get('children', [])}; par = {N[c]['name']: p for c, p in par.items()}; f = sorted(glob.glob('/opt/tools/ual/glTF/*.gl*')); u = None
    for q in f:
        u = glb(q)[0] if q.endswith('.glb') else J.load(open(q))
        if 'skins' in u: print('library', q); break
    UN = u['nodes']; ub = {n['name']: n for n in UN}; upar = {UN[c]['name']: n['name'] for n in UN for c in n.get('children', [])}; js = [UN[i]['name'] for i in u['skins'][0]['joints']]; worst = 0
    for j in js:
        if j not in by: bad.append('missing joint ' + j); continue
        if upar.get(j) != par.get(j) and upar.get(j) in js: bad.append(f'parent of {j}: {par.get(j)} not {upar.get(j)}')
        a, c = np.array(by[j].get('rotation', [0, 0, 0, 1])), np.array(ub[j].get('rotation', [0, 0, 0, 1])); worst = max(worst, 2 * np.degrees(np.arccos(min(1, abs(a @ c)))))
    sk = [N[i]['name'] for i in g['skins'][0]['joints']]; print('joints', len(sk), 'library', len(js), 'worst rest rotation difference deg', round(worst, 4)); worst > .05 and bad.append('rest rotation differs'); print('extra', [s for s in sk if s not in js]); print('sockets', [n['name'] for n in N if n['name'].startswith('socket')])
    seen = set(); st = list(g['scenes'][g.get('scene', 0)]['nodes'])
    while st: i = st.pop(); seen.add(i); st += N[i].get('children', [])
    tot = [0, 0]
    for i, n in enumerate(N):
        if 'mesh' in n: t = tri(g, n['mesh']); tot[i not in seen] += t; m = g['meshes'][n['mesh']]; print(f"  {n['name']:20s} {t:6d} {'lod0' if i in seen else 'lod1'} {g['materials'][m['primitives'][0]['material']]['name']:14s}", (m.get('extras') or {}).get('targetNames', ''))
    print('tris', tot); tot[0] > 90000 and bad.append('over 90k'); print('Arani extras', by['Arani'].get('extras') if 'Arani' in by else None)
    for i, im in enumerate(g['images']): pass
    g, b = glb(ROOT + '/assets/models/vajra.glb'); print('vajra', round(len(b) / 1e6, 2), 'MB', [(n['name'], tri(g, n['mesh']) if 'mesh' in n else '') for n in g['nodes']])
    for m in g['meshes']: a = g['accessors'][m['primitives'][0]['attributes']['POSITION']]; print('  ', m['name'], a['min'], a['max'])
    print('PROBLEMS' if bad else 'all good', bad)
main()
