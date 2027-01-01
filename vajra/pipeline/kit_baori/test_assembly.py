"""Assembly test: puts every piece where assembly.json says and looks for holes, overlaps and broken walkways.  run.sh test_assembly.py"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); reset(); src = {}
for f in sorted(os.listdir(SCRATCH)):
    if f.startswith('part_') and f.endswith('.blend'):
        with bpy.data.libraries.load(SCRATCH + '/' + f) as (a, b): b.objects = [o for o in a.objects if '_LOD' in o or o.endswith('_COL')]
        for o in b.objects: src.setdefault(o.name, o.data)
asm = json.load(open(HERE + '/assembly.json')); C = (0, 0, -185); bad = 0
def soup(kind, items, c):
    V, F, own, n = [], [], [], 0
    for k, it in enumerate(items):
        me = src.get(it['piece'] + kind)
        if me is None: print('MISSING', it['piece'] + kind); continue
        v, vi, ls, lt, pn = mesh_arrays(me); g = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1); w = xf(g, [it['pos'][i] - c[i] for i in range(3)], it['rotY']); V.append(w); F += [(vi[s:s + m] + n).tolist() for s, m in zip(ls, lt)]; own += [k] * len(ls); n += len(w)
    return BVHTree.FromPolygons(np.concatenate(V).tolist(), F), own
items = asm['baori']; bvh, own = soup('_LOD0', items, C); col, cown = soup('_COL', items, C)
# 1. holes: from many points in the open well, every ray that does not climb must land on a front face
rng = np.random.default_rng(1); miss = back = n = 0; where = {}; holes = {}
for _ in range(60000):
    y = rng.uniform(-23.5, 1.5); lim = 14 + (y + 24) / 24 * 12; p = Vector((rng.uniform(-lim, lim), y, rng.uniform(-min(lim, 13), lim))); d = rng.normal(size=3); d[1] = -abs(d[1]) * rng.uniform(0, 1.2); d = Vector(d).normalized()
    if y > 0: d = Vector((d.x * .4, -abs(d.y) - .5, d.z * .4)).normalized()
    if bvh.ray_cast(p, Vector((0, 1, 0)), 60)[0] is not None: continue
    h = bvh.ray_cast(p, d, 200); n += 1
    if h[0] is None:
        # how wide is the hole?  a ring of parallel rays: if none of them escapes, it is an edge crack narrower than the ring
        u = d.orthogonal().normalized(); w = d.cross(u); wide = 0; near = None
        for r_ in (.0002, .001, .002, .01):
            hh = [bvh.ray_cast(p + (u * math.cos(q) + w * math.sin(q)) * r_, d, 200) for q in np.arange(0, 6.28, .524)]; near = near or next((x for x in hh if x[0] is not None), None)
            if any(x[0] is None for x in hh): wide = r_
        miss += 1; k = 'opening' if wide >= .002 else 'crack<2mm' if wide else 'edge<0.2mm'; holes[k] = holes.get(k, 0) + 1
        if near: print('  ', k, 'beside', items[own[near[2]]]['piece'], 'at', tuple(round(v, 2) for v in near[0]), 'dir', tuple(round(v, 2) for v in d))
        continue
    if h[1].dot(d) > .02: back += 1; back % 60 == 1 and print('  back', items[own[h[2]]]['piece'], 'at', tuple(round(v, 2) for v in h[0]), 'n', tuple(round(v, 1) for v in h[1]), 'd', tuple(round(v, 1) for v in d)); k = items[own[h[2]]]['piece'] + ' %s' % (tuple(round(v) for v in h[0]),); where[k] = where.get(k, 0) + 1
print(f'holes: {n} rays, {miss} escaped, {back} hit a back face ({100 * back / n:.3f}%)', holes); print('  worst', sorted(where.items(), key=lambda t: -t[1])[:14]); bad += holes.get('opening', 0)
# 1a. straight down over the whole plan, rim included, and slanting looks into the well, for every LOD
for lod in (0, 1, 2):
    T_, O_ = (bvh, own) if lod == 0 else soup(f'_LOD{lod}', items, C); dn = en = lk = le = 0; where3 = {}
    def lost(o, d):
        u = d.orthogonal().normalized(); w = d.cross(u); return max((r_ for r_ in (.001, .002, .01, .05) if any(T_.ray_cast(o + (u * math.cos(q) + w * math.sin(q)) * r_, d, 200)[0] is None for q in np.arange(0, 6.28, .2618))), default=0)
    for x in np.arange(-32.4, 32.45, .11) + .013:
        for z in np.arange(-32.4, 32.45, .31) + .007:
            o = Vector((x, 40, z)); d = Vector((0, -1, 0))
            if T_.ray_cast(o, d, 90)[0] is None: r_ = lost(o, d); dn += r_ >= .002; en += r_ < .002; r_ >= .002 and dn < 6 and print('  LOD', lod, 'nothing under', round(x, 2), round(z, 2), 'width up to', r_)
    rg = np.random.default_rng(8)
    for _ in range(40000):  # from the rim and above it, down at any point of the floor and tiers
        o = Vector((rg.uniform(-31, 31), rg.uniform(1.5, 20), rg.uniform(-31, 31))); q = rg.uniform(-29.5, 29.5, 2); m_ = max(abs(q[0]), abs(q[1])); y = -4 * min(6, math.ceil((30 - m_) / 2.5)) if m_ > 15 else -24; d = (Vector((q[0], y, q[1])) - o).normalized()
        if T_.ray_cast(o, d, 200)[0] is None: r_ = lost(o, d); lk += r_ >= .002; le += r_ < .002; r_ >= .002 and lk < 6 and print('  LOD', lod, 'sees through toward', [round(float(v), 2) for v in (q[0], y, q[1])], 'width up to', r_)
    up = cnt_ = 0; rg = np.random.default_rng(5)
    for _ in range(90000):  # from anywhere a player can stand, in any direction: a ray that leaves the well below the rim went through the stone
        y = rg.uniform(-23.6, -.5); lim = 14.5 + (y + 24) / 24 * 14; o = Vector((rg.uniform(-lim, lim), y, rg.uniform(-min(lim, 13), lim))); d = Vector(rg.normal(size=3)).normalized()
        if T_.ray_cast(o, Vector((0, 1, 0)), 60)[0] is not None: continue  # inside a flight or under a roof
        g_ = col.ray_cast(o, Vector((0, -1, 0)), 60)
        if g_[0] is None or g_[1].y < 0: continue  # inside the stone behind a wall
        cnt_ += 1; h = T_.ray_cast(o, d, 300)
        if h[0] is not None: continue
        t_ = min((((31. if d[i] > 0 else -31.) - o[i]) / d[i]) for i in (0, 2) if abs(d[i]) > 1e-6); y1 = o.y + d.y * t_
        if y1 > -.15: continue
        r_ = lost(o, d)
        if r_ < .002: le += 1; continue
        up += 1
        if up < 9:
            u = d.orthogonal().normalized(); w = d.cross(u); near = next((x for x in (T_.ray_cast(o + (u * math.cos(q) + w * math.sin(q)) * e_, d, 300) for e_ in (.02, .05, .1, .2, .4) for q in np.arange(0, 6.28, .524)) if x[0] is not None), None)
            print('  LOD', lod, 'leak beside', near and items[O_[near[2]]]['piece'], near and tuple(round(v, 2) for v in near[0]), 'from', tuple(round(v, 1) for v in o), 'width up to', r_)
    print(f'LOD{lod}: {dn} openings straight down, {lk} on slanting looks, {up} of {cnt_} from inside the well; {en + le} rays lost on an edge thinner than 2 mm'); bad += dn + lk + up
# 1b. every piece on its own: the first thing a ray from outside meets must face the ray
import collections
def inside_out(me):
    v, vi, ls, lt, pn = mesh_arrays(me); F = [vi[s:s + m].tolist() for s, m in zip(ls, lt)]; t = BVHTree.FromPolygons(v.tolist(), F); lo, hi = v.min(0), v.max(0); c, r = (lo + hi) / 2, np.linalg.norm(hi - lo) * .6; rg = np.random.default_rng(3); b = n = 0; ex = []
    for _ in range(2500):
        o = rg.normal(size=3); o[2] = abs(o[2]) + .1; o = o / np.linalg.norm(o) * r * 1.6 + c; q = lo + rg.random(3) * (hi - lo); d = Vector(q - o).normalized(); h = t.ray_cast(Vector(o), d, 500)
        if h[0] is None: continue
        n += 1
        if h[1].dot(d) > .02: b += 1; ex.append((round(h[0].x, 2), round(h[0].z, 2), round(-h[0].y, 2)))
    return b, n, ex[:4]
for n in sorted(src):
    if n.endswith('_LOD0') or n.endswith('_LOD2') or n.endswith('_COL'):
        b, k, ex = inside_out(src[n])
        if b > k * .004: print('  back faces', n, f'{b}/{k}', ex)
# 1c. the shrines must be open holes, not pictures, at LOD0 and LOD1
shut = 0
for n_, z_, y_ in (('tier_flight', 1.185, 1.3), ('tier_plain', 0., 2.5), ('tier_plain_half', 0., 1.5)):
    for w_ in ('', '_wet'):
        for lod in (0, 1):
            me = src[f'{n_}{w_}_LOD{lod}']; v, vi, ls, lt, pn = mesh_arrays(me); t = BVHTree.FromPolygons(v.tolist(), [vi[s:s + m].tolist() for s, m in zip(ls, lt)]); h = t.ray_cast(Vector((.2, -6, y_)), Vector((0, 1, 0)), 20); deep = None if h[0] is None else round(z_ + h[0].y, 2)
            if deep is None or deep < .4: shut += 1; print('  niche closed', n_ + w_, lod, deep)
print(f'niches: {shut} closed'); bad += shut
# 1d. dense scan of each wall module between its neighbours: every sight line that crosses the wall plane must end on stone
slits = 0
for n_, W_ in (('tier_flight', 10.), ('tier_plain', 5.), ('tier_plain_half', 2.5)):
    for lod in (0, 1, 2):
        row = [dict(piece=n_, pos=(i * W_, 0, 0), rotY=0) for i in (-2, -1, 0, 1, 2)] + [dict(piece=n_, pos=(i * W_, 4, -2.5), rotY=0) for i in (-2, -1, 0, 1, 2)] + [dict(piece=n_, pos=(i * W_, -4, 2.5), rotY=0) for i in (-2, -1, 0, 1, 2)]
        t, _o = soup(f'_LOD{lod}', row, (0, 0, 0)); seen = {}; tot_ = 0
        for eye in ((0, -14, 24), (7, -9, 12), (-9, -5, 7), (0, 1.7, 8), (5, 9, 14), (-12, 1, 5)):
            e = Vector(eye)
            for x in np.arange(-W_ / 2, W_ / 2, .04) + .003:
                for y in np.arange(.02, 3.98, .01) + .003:
                    q = Vector((x, y, 0.)); d = (q - e).normalized()
                    h = t.ray_cast(e, d, 200); tot_ += 1; n_cull = 0
                    while h[0] is not None and h[1].dot(d) > 0 and n_cull < 12: last = h; n_cull += 1; h = t.ray_cast(h[0] + d * .0005, d, 200)  # the engine culls back faces: look on through them
                    if h[0] is None:
                        h = last if n_cull else h
                        key = (round(float(h[0].x if h[0] else x), 1), round(float(h[0].y if h[0] else y), 1), round(float(h[0].z if h[0] else 0), 1)); seen[key] = seen.get(key, 0) + 1
        f_ = sum(seen.values()); print(f'  {n_} LOD{lod}: {f_} of {tot_} sight lines see through or inside ({100 * f_ / tot_:.3f}%)', sorted(seen.items(), key=lambda a: -a[1])[:7]); slits += f_ > tot_ * .0002
print(f'walls: {slits} of 9 modules fail (more than 0.02% of sight lines)'); bad += slits
# 2. walkways on the collider
err = 0; cnt = 0
for k in range(0, 7):
    d = 30 - 2.5 * k - (.6 if k < 6 else 1.); y = -4 * k; d = 31 if k == 0 else d
    for s in range(4):
        for t in np.arange(-d, d, .25):
            x, z = [(t, -d), (-d, t), (t, d), (d, t)][s]; h = col.ray_cast(Vector((x, y + 1.7, z)), Vector((0, -1, 0)), 30); cnt += 1
            if h[0] is None or abs(h[0].y - y) > .13:
                under = [a for a in (h[0].y if h[0] else None,)]; err += 1; where2 = (round(x, 1), y, round(z, 1), under)
                if err < 12: print('  walkway', where2, items[cown[h[2]]]['piece'] if h[0] else None)
print(f'walkways: {cnt} samples, {err} off level (lamp pillars and pavilion piers are expected)')
# 3. overlaps of tier modules
T = [it for it in items if it['piece'].startswith('tier_')]; W = dict(tier_flight=10, tier_plain=5, tier_plain_half=2.5, tier_corner=2.5); box = []
for it in T: w = W[it['piece'].replace('_wet', '')]; c, s = abs(math.cos(it['rotY'])), abs(math.sin(it['rotY'])); hx, hz = (w * c + 2.5 * s) / 2, (w * s + 2.5 * c) / 2; p = it['pos']; box.append((p[0] - hx, p[0] + hx, p[1], p[2] - hz, p[2] + hz))
ov = sum(1 for i in range(len(box)) for j in range(i) if box[i][2] == box[j][2] and min(box[i][1], box[j][1]) - max(box[i][0], box[j][0]) > .001 and min(box[i][4], box[j][4]) - max(box[i][3], box[j][3]) > .001); area = {}
for b in box: area[b[2]] = area.get(b[2], 0) + (b[1] - b[0]) * (b[4] - b[3])
for i in range(6): full = (2 * (30 - 2.5 * i)) ** 2 - (2 * (27.5 - 2.5 * i)) ** 2 - (25 * 2.5 if i else 0); a = area[-4. * (i + 1)]; print(f'  tier {i}: footprint {a:.3f} of {full:.3f} m2'); bad += abs(a - full) > .01
print('tier overlaps', ov); bad += ov
# 4. climb: rim to floor over the collider ramps
def walk(a, b, col=col):
    p = Vector(a); st = (Vector(b) - p); L = st.length; k = int(L / .05); hmax = 0; y = a[1]
    for i in range(k + 1):
        q = p + st * (i / k); h = col.ray_cast(Vector((q.x, y + .9, q.z)), Vector((0, -1, 0)), 3)
        if h[0] is None: return 99., round(y, 3), 'fell at %s' % (tuple(round(v, 2) for v in q),)
        hmax = max(hmax, abs(h[0].y - y)); y = h[0].y
    return round(hmax, 3), round(y, 3), ''
nf = ng = 0; worst = 0
for it in items:  # every flight, both arms, from the landing at its head down to the foot
    if not it['piece'].startswith('tier_flight'): continue
    for s in (-1, 1):
        A, B = xf(np.array([(s * .3, 4., .6), (s * 4.97, 0., .6)]), [it['pos'][i] - C[i] for i in range(3)], it['rotY']); nf += 1; r = walk(tuple(A), tuple(B)); ok = r[0] < .3 and abs(r[1] - B[1]) < .12; ng += not ok; worst = max(worst, r[0])
        if not ok and ng < 8: print('  flight', it['pos'], s, r)
print(f'flights: {nf} arms walked, {ng} broken, largest step {worst}'); bad += ng
# 5. summit: seams of the ring, its level, and a chain of wind stairs
su = [it for it in asm['summit'] if it['piece'] in ('ring_segment', 'ring_center')]; c0 = su[0]['pos']; rb, ro = soup('_LOD0', su, c0); rc, rco = soup('_COL', su, c0); gaps = lev = m = 0; hi = lo = .8
for r_ in np.arange(.1, 31.95, .37):
    for t in np.linspace(0, 2 * math.pi, 161):
        o = Vector((r_ * math.sin(t), 6, r_ * math.cos(t))); d = Vector((0, -1, 0)); h = rb.ray_cast(o, d, 20); g = rc.ray_cast(o, d, 20); m += 1
        if h[0] is None or h[0].y < .5: gaps += 1; continue
        hi, lo = max(hi, h[0].y), min(lo, h[0].y); lev += g[0] is None or abs(g[0].y - .8) > .03
print(f'ring: {m} drops, {gaps} through a seam, relief {lo:.3f}..{hi:.3f}, collider off level {lev}'); bad += gaps + lev
st = [dict(piece='stair_wind_5', pos=(0, 3 * i, -5.4 * i), rotY=0) for i in range(5)]; sb, so = soup('_COL', st, (0, 0, 0)); vis, vo = soup('_LOD0', st, (0, 0, 0))
for x in (-1.6, 0, 1.6): r = walk((x, .15, 2.6), (x, 15, -5.4 * 4 - 2.6), sb); ok = r[0] < .3; bad += not ok; print('  wind stair x', x, r)
hole = sum(vis.ray_cast(Vector((x, 30, z)), Vector((0, -1, 0)), 60)[0] is None for x in np.linspace(-2.3, 2.3, 30) for z in np.linspace(2.6, -24.2, 400)); print('  wind stair holes from above', hole, 'of 12000'); bad += hole
tri = {k: sum(tri_count(src[it['piece'] + f'_LOD{k}']) for it in items if it['piece'] + f'_LOD{k}' in src) for k in (0,)}; print('stepwell LOD0 triangles', tri); print('RESULT', 'FAIL' if bad else 'PASS')
