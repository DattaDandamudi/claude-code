"""terrain.npz -> assets/textures/terrain_core.bin, terrain_far.bin and terrain_meta.json.
Container: u32 little endian header length, JSON header, gzip stream of planes. u16 planes are (left + up - upleft) residuals, zigzagged, low bytes then high bytes; u8 planes are left residuals."""
import gzip, json, os, struct, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'assets', 'textures')); SCR = os.environ.get('VAJRA_SCRATCH', '/tmp/vajra-terrain')
d = np.load(os.path.join(SCR, 'terrain.npz'))
def u16(a, lo, step):
    q = np.round((a - lo) / step).astype(np.int64); assert q.min() >= 0 and q.max() < 65536, (q.min(), q.max()); p = np.zeros_like(q); p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]; p[0, 1:] = q[0, :-1]; p[1:, 0] = q[:-1, 0]
    r = (q - p + 32768) % 65536 - 32768; z = np.where(r >= 0, 2 * r, -2 * r - 1).astype(np.uint16); return (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()
def u8(a, bits=6): m = (1 << bits) - 1; q = np.round(np.clip(a, 0, 1) * m).astype(np.int16); r = np.diff(q, axis=1, prepend=0) % 256; return r.astype(np.uint8).tobytes()
def write(name, head, planes):
    body = gzip.compress(b''.join(planes), 9, mtime=0); h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); open(os.path.join(OUT, name), 'wb').write(struct.pack('<I', len(h)) + h + body); print(name, round((len(h) + len(body)) / 1e6, 2), 'MB', head)
nat = d['nat'].astype(np.float64); lo = float(np.floor(nat.min() - 1)); step = 0.01 # natural ground: the runtime lays layout.corridor() over it, so the two can never disagree
write('terrain_core.bin', dict(v=1, w=nat.shape[1], h=nat.shape[0], x0=-640, z0=-1280, cell=1, lo=lo, step=step, masks=['flow', 'deposit', 'cavity', 'river', 'sky'], bits=[6, 6, 6, 5, 6]),
      [u16(nat, lo, step), u8(d['flow']), u8(d['dep']), u8(d['cav']), u8(d['river'], 5), u8(d['ao'])])
far = d['far'].astype(np.float64); lo = float(np.floor(far.min() - 1))
write('terrain_far.bin', dict(v=1, w=far.shape[1], h=far.shape[0], x0=-4096, z0=-4608, cell=8, lo=lo, step=.04, masks=[], bits=[]), [u16(far, lo, .04)])
import design as D
r = lambda a: [[round(float(v), 2) for v in p] for p in a]
json.dump(dict(river=r(D.RIVER_S), tributary=r(D.TRIB_S)), open(os.path.join(OUT, 'terrain_meta.json'), 'w'), separators=(',', ':'))
