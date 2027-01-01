"""Reads src/world/layout.js (through node) so the pipeline never duplicates its numbers, and mirrors corridor() in numpy."""
import json, os, subprocess
import numpy as np
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
_js = "import('file://%s/src/world/layout.js').then(m=>console.log(JSON.stringify({ZONES:m.ZONES,PATHS:m.PATHS,PEAKS:m.PEAKS,SUMMIT:m.SUMMIT,TEMPLE:m.TEMPLE})))" % ROOT
L = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', _js]))
ZONES, PATHS, PEAKS, SUMMIT = L['ZONES'], L['PATHS'], L['PEAKS'], L['SUMMIT']
FALL = 16.0

def smooth(v):
    v = np.clip(v, 0, 1); return v * v * (3 - 2 * v)

def corridor(X, Z):
    """-> w, y, dist, hole (same maths as layout.corridor)"""
    ws = np.zeros_like(X, np.float64); ys = np.zeros_like(ws); wm = np.zeros_like(ws); dm = np.full_like(ws, 1e9)
    def add(d, y):
        w = np.where(d <= 0, 1.0, smooth(1 - d / FALL)); np.minimum(dm, d, out=dm)
        k = w ** 3 * np.where(d <= 0, 1 + np.minimum(4, -d), 1.0)
        ws[...] += k; ys[...] += k * y; np.maximum(wm, w, out=wm)
    A, B, T, S = ZONES['ashram'], ZONES['baori'], ZONES['temple'], ZONES['summit']
    add(np.hypot(X - A['x'], Z - A['z']) - A['r'], A['y'])
    add(np.maximum(np.abs(X - B['x']), np.abs(Z - B['z'])) - B['rim'], B['y'])
    add(np.maximum(np.abs(X - T['x']) - T['halfX'], np.abs(Z - T['z']) - T['halfZ']), T['y'])
    add(np.hypot(X - S['x'], Z - S['z']) - S['r'], S['y'])
    for P in PATHS.values():
        d, _, v = polyline(X, Z, P); add(d, v[..., 0])
    hole = np.maximum(np.abs(X - B['x']), np.abs(Z - B['z'])) < B['half']
    return wm, np.where(ws > 0, ys / np.maximum(ws, 1e-12), 0), dm, hole

def polyline(X, Z, P):
    """P rows [x, y, z, half, ...]. -> signed distance to the edge, arc length at the nearest point, stacked [y, half, cross-side]"""
    bd = np.full(X.shape, 1e9); ba = np.zeros(X.shape); by = np.zeros(X.shape); bh = np.zeros(X.shape); bs = np.zeros(X.shape); acc = 0.0
    for a, b in zip(P[:-1], P[1:]):
        dx, dz = b[0] - a[0], b[2] - a[2]; l = float(np.hypot(dx, dz))
        t = np.clip(((X - a[0]) * dx + (Z - a[2]) * dz) / (l * l), 0, 1)
        px, pz = X - a[0] - dx * t, Z - a[2] - dz * t
        half = a[3] + (b[3] - a[3]) * t; d = np.hypot(px, pz) - half; m = d < bd
        bd = np.where(m, d, bd); ba = np.where(m, acc + l * t, ba); by = np.where(m, a[1] + (b[1] - a[1]) * t, by); bh = np.where(m, half, bh); bs = np.where(m, (px * -dz + pz * dx) / l, bs); acc += l
    return bd, ba, np.stack([by, bh, bs], -1)
