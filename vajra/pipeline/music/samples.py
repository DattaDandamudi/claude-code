"""Sample access: VSCO-2-CE and VCSL (CC0), Sonic Pi tabla one-shots (CC0), FluidR3 GM (MIT). Root pitches are measured, not trusted from file names.
Get them with fetch_samples.sh; point VAJRA_SAMPLES at the folder (default: ./.samples next to this file or the scratch copy)."""
import os, re, struct, json, glob, numpy as np, soundfile as sf
from functools import lru_cache
from scipy import signal as ss
from dsp import SR, play_curve, yin, rng, db
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('VAJRA_SAMPLES') or HERE + '/.samples'
SF2 = os.environ.get('VAJRA_SF2', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
CACHE = ROOT + '/_pitch.json'
try: _pc = json.load(open(CACHE))
except Exception: _pc = {}
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def midi(n): m = re.match(r'([A-G])(#|b)?(-?\d)', n); return NOTE[m[1]] + (1 if m[2] == '#' else -1 if m[2] == 'b' else 0) + 12 * (int(m[3]) + 1)
def hz(m): return 440 * 2 ** ((m - 69) / 12)

@lru_cache(150)
def load(path, trim=True):
    x, sr = sf.read(path if os.path.isabs(path) else ROOT + '/' + path, always_2d=True, dtype='float64'); x = x.T
    if sr != SR: g = np.gcd(sr, SR); x = ss.resample_poly(x, SR // g, sr // g, axis=-1)
    if x.shape[0] == 1: x = np.repeat(x, 2, 0)
    if trim:
        m = np.abs(x).max(0); i = np.argmax(m > .02 * m.max()); i = max(0, i - int(.002 * SR)); x = x[:, i:]
    return np.ascontiguousarray(x, np.float32)
def find(pat): return sorted(glob.glob(ROOT + '/' + pat.replace('[', '[[]')))

def measure(path, guess):
    """true fundamental near a guessed note name in any octave"""
    k = os.path.relpath(path, ROOT)
    if k in _pc: return _pc[k]
    x = load(path).mean(0); n = len(x); a = int(min(.35 * SR, n * .3)); s = x[a:a + int(1.2 * SR)]; s = s / (np.abs(s).max() + 1e-9)
    t, f, r = yin(s, 30, 1800, hop=1600); f = f[f > 0]; out = 0.
    if len(f):
        md = np.median(f); pc = ((12 * np.log2(md / 440) + 69) - guess) % 12; pc = pc - 12 if pc > 6 else pc
        if abs(pc) < 1.2: out = float(md)
    _pc[k] = out; json.dump(_pc, open(CACHE, 'w')); return out

class Multi:
    """multisample with velocity layers and round robins. octave: added to the octave written in the file name when the measurement fails"""
    def __init__(self, files, rx, octave=0, loop=None, name=''):
        self.z = []; self.name = name; offs = []
        for f in files:
            m = re.search(rx, os.path.basename(f)); 
            if not m: continue
            g = midi(m['n']); v = int(m.groupdict().get('v') or 1); r = int(m.groupdict().get('r') or 1); self.z.append([f, g, v, r])
        for z in self.z:
            h = measure(z[0], z[1])
            if h: offs.append(round((12 * np.log2(h / 440) + 69 - z[1]) / 12))
        o = int(np.median(offs)) if offs else octave; self.octave = o
        for z in self.z:
            h = measure(z[0], z[1]); g = hz(z[1] + 12 * o); 
            if not h or abs(1200 * np.log2(h / g)) > 90: h = g
            z.append(h)
        self.vmax = max(z[2] for z in self.z); self.loop = loop; self.count = 0
    def pick(self, f, vel):
        v = 1 + vel * (self.vmax - 1); best = min(self.z, key=lambda z: abs(12 * np.log2(z[4] / f)) + 2.2 * abs(z[2] - v)); near = [z for z in self.z if z[4] == best[4] or (z[1] == best[1] and z[2] == best[2])]; self.count += 1
        near = [z for z in near if z[1] == best[1] and z[2] == best[2]]; return near[self.count % len(near)]
    def note(self, f, dur, vel=.7, a=.01, rel=.15, start=0.0, seed=0):
        """f: Hz or an array along the note; returns stereo"""
        fa = np.asarray(f, float); f0 = float(fa if fa.ndim == 0 else np.median(fa)); z = self.pick(f0, vel); x = load(z[0]); n = int((dur + rel) * SR)
        rate = np.full(n, f0 / z[4]) if fa.ndim == 0 else np.interp(np.arange(n), np.arange(len(fa)), fa) / z[4]
        lv = self._level(z[0]); ls = le = -1.; xf = 1.; need = rate.sum() + start * SR
        if self.loop and need > x.shape[1] - 2000:
            L = x.shape[1]; ls, le = self.loop[0] * L, self.loop[1] * L; xf = min(.25 * SR, (le - ls) * .45, ls - 2)
        out = np.stack([play_curve(np.ascontiguousarray(c[int(start * SR):]), rate, ls, le, xf) for c in x])
        na, nr = max(2, int(a * SR)), max(2, int(rel * SR)); out[:, :na] *= np.sin(np.linspace(0, np.pi / 2, na)) ** 2; out[:, -nr:] *= np.cos(np.linspace(0, np.pi / 2, nr)) ** 2
        return out * (.1 * (.35 + .65 * vel) / .8) / lv                                  # every note lands on the same reference level, then follows velocity
    def _level(self, path):
        k = 'L:' + os.path.relpath(path, ROOT)
        if k not in _pc:
            m = load(path).mean(0); e = np.array([np.sqrt((m[i:i + 2400] ** 2).mean()) for i in range(0, max(1, min(len(m) - 2400, int(4 * SR))), 2400)] or [np.sqrt((m ** 2).mean())]); e.sort(); _pc[k] = float(e[-max(1, len(e) // (4 if self.loop else 8)):].mean()) + 1e-6; json.dump(_pc, open(CACHE, 'w'))
        return _pc[k]

# ---------------------------------------------------------------- SoundFont 2 (just enough to read FluidR3 presets)
class SF2:
    def __init__(s, path=SF2):
        s.f = open(path, 'rb'); d = {}; s.f.seek(12); end = os.path.getsize(path)
        while s.f.tell() < end:
            h = s.f.read(8); 
            if len(h) < 8: break
            i, n = h[:4], struct.unpack('<I', h[4:])[0]; p = s.f.tell(); t = s.f.read(4)
            if i == b'LIST':
                while s.f.tell() < p + n:
                    h2 = s.f.read(8); j, m = h2[:4], struct.unpack('<I', h2[4:])[0]; q = s.f.tell(); d[j.decode()] = (q, m); s.f.seek(q + m + (m & 1))
            s.f.seek(p + n + (n & 1))
        s.d = d; rd = lambda k: (s.f.seek(d[k][0]), s.f.read(d[k][1]))[1]
        s.ph = [struct.unpack('<20sHHHIII', x) for x in s._cut(rd('phdr'), 38)]; s.pb = [struct.unpack('<HH', x) for x in s._cut(rd('pbag'), 4)]; s.pg = [struct.unpack('<HH', x) for x in s._cut(rd('pgen'), 4)]
        s.ih = [struct.unpack('<20sH', x) for x in s._cut(rd('inst'), 22)]; s.ib = [struct.unpack('<HH', x) for x in s._cut(rd('ibag'), 4)]; s.ig = [struct.unpack('<HH', x) for x in s._cut(rd('igen'), 4)]
        s.sh = [struct.unpack('<20sIIIIIBbHH', x) for x in s._cut(rd('shdr'), 46)]
    @staticmethod
    def _cut(b, n): return [b[i:i + n] for i in range(0, len(b) // n * n, n)]
    def zones(s, prog, bank=0):
        i = next(k for k, h in enumerate(s.ph) if h[1] == prog and h[2] == bank); out = []
        for b in range(s.ph[i][3], s.ph[i + 1][3]):
            g = dict(s.pg[s.pb[b][0]:s.pb[b + 1][0]])
            if 41 not in g: continue
            pk, pv = g.get(43, 0x7f00), g.get(44, 0x7f00); k = g[41]; glob_ = {}
            for c in range(s.ih[k][1], s.ih[k + 1][1]):
                z = dict(s.ig[s.ib[c][0]:s.ib[c + 1][0]])
                if 53 not in z: glob_ = z; continue
                z = {**glob_, **z}; kr, vr = z.get(43, 0x7f00), z.get(44, 0x7f00); H = s.sh[z[53]]; sg = lambda v: v - 65536 if v > 32767 else v
                root = z.get(58, H[6]); root = H[6] if root > 127 else root; tune = sg(z.get(51, 0)) + (sg(z.get(52, 0)) + H[7]) / 100
                out.append(dict(name=H[0].split(b'\0')[0].decode('latin1'), k=(max(kr & 255, pk & 255), min(kr >> 8, pk >> 8)), v=(max(vr & 255, pv & 255), min(vr >> 8, pv >> 8)), root=root - tune, sr=H[5], s=H[1], e=H[2], ls=H[3], le=H[4], loop=z.get(54, 0) & 1, pan=sg(z.get(17, 0)) / 500))
        return out
    @lru_cache(200)
    def data(s, a, b): s.f.seek(s.d['smpl'][0] + a * 2); return np.frombuffer(s.f.read((b - a) * 2), '<i2').astype(float) / 32768
_sf = None
class SFI:
    """FluidR3 preset with free pitch curves"""
    def __init__(self, prog, bank=0):
        global _sf; _sf = _sf or SF2(); self.sf = _sf; self.z = _sf.zones(prog, bank)
    def note(self, f, dur, vel=.7, a=.01, rel=.15):
        fa = np.asarray(f, float); f0 = float(fa if fa.ndim == 0 else np.median(fa)); m = 12 * np.log2(f0 / 440) + 69; v = int(1 + vel * 126); n = int((dur + rel) * SR); out = np.zeros((2, n))
        zs = [z for z in self.z if z['k'][0] <= round(m) <= z['k'][1] and z['v'][0] <= v <= z['v'][1]] or [min(self.z, key=lambda z: abs(z['root'] - m))]
        for z in zs:
            x = self.sf.data(z['s'], z['e']); r = (z['sr'] / SR) / hz(z['root']); rate = np.full(n, f0 * r) if fa.ndim == 0 else np.interp(np.arange(n), np.arange(len(fa)), fa) * r
            ls, le = (z['ls'] - z['s'], z['le'] - z['s']) if z['loop'] else (-1, -1); y = play_curve(x, rate, float(ls), float(le), 1e-9 if z['loop'] else 1.)
            p = np.clip(z['pan'], -1, 1); out[0] += y * np.cos((p + 1) * np.pi / 4); out[1] += y * np.sin((p + 1) * np.pi / 4)
        na, nr = max(2, int(a * SR)), max(2, int(rel * SR)); out[:, :na] *= np.sin(np.linspace(0, np.pi / 2, na)) ** 2; out[:, -nr:] *= np.cos(np.linspace(0, np.pi / 2, nr)) ** 2
        return out * 1.4 / max(1, len(zs)) ** .5
