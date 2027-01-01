"""A small GLB writer: named node tree, COLOR_0 as data, materials by name, embedded images. No third-party code."""
import json
import struct
import numpy as np

FT, U16, U32, U8 = 5126, 5123, 5125, 5121


class GLB:
    def __init__(s):
        s.j = dict(asset=dict(version='2.0', generator='vajra kit_ashram'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[])
        s.b = bytearray()
        s.mats = {}
        s.matdefs = {}

    def _view(s, data, target=None):
        while len(s.b) % 4:
            s.b.append(0)
        v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(data))
        if target:
            v['target'] = target
        s.b += data
        s.j['bufferViews'].append(v)
        return len(s.j['bufferViews']) - 1

    def _acc(s, a, ct, ty, target, mm=False, normalized=False):
        d = dict(bufferView=s._view(a.tobytes(), target), componentType=ct, count=len(a) if ty != 'SCALAR' else a.size, type=ty)
        if mm:
            d['min'] = [float(x) for x in a.min(0)]
            d['max'] = [float(x) for x in a.max(0)]
        if normalized:
            d['normalized'] = True
        s.j['accessors'].append(d)
        return len(s.j['accessors']) - 1

    def image(s, data, mime='image/png', name=None):
        s.j.setdefault('images', []).append(dict(bufferView=s._view(data), mimeType=mime, **({'name': name} if name else {})))
        s.j.setdefault('samplers', [dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)])
        src = len(s.j['images']) - 1
        if mime == 'image/webp':
            for k in ('extensionsUsed', 'extensionsRequired'):
                if 'EXT_texture_webp' not in s.j.setdefault(k, []):
                    s.j[k].append('EXT_texture_webp')
            s.j.setdefault('textures', []).append(dict(sampler=0, name=name or '', extensions=dict(EXT_texture_webp=dict(source=src))))
        else:
            s.j.setdefault('textures', []).append(dict(sampler=0, source=src))
        return len(s.j['textures']) - 1

    def material(s, name):
        if name not in s.mats:
            d = dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[0.5, 0.45, 0.38, 1], metallicFactor=0.0, roughnessFactor=0.9))
            d.update(s.matdefs.get(name, {}))
            s.j['materials'].append(d)
            s.mats[name] = len(s.j['materials']) - 1
        return s.mats[name]

    def mesh(s, name, prims, attrs=True):
        """prims: dicts with P N U C(uint8 rgba) T mat."""
        out = []
        for p in prims:
            P = p['P'].astype('<f4')
            a = dict(POSITION=s._acc(P, FT, 'VEC3', 34962, True))
            if p.get('N') is not None:
                a['NORMAL'] = s._acc(p['N'].astype('<f4'), FT, 'VEC3', 34962)
            if p.get('U') is not None:
                u = p['U'].astype('<f4').copy()
                u[:, 1] = 1 - u[:, 1]          # author in v-up, glTF is v-down
                a['TEXCOORD_0'] = s._acc(u, FT, 'VEC2', 34962)
            if p.get('C') is not None:
                a['COLOR_0'] = s._acc(p['C'].astype('u1'), U8, 'VEC4', 34962, normalized=True)
            T = p['T'].reshape(-1)
            t = T.astype('<u2') if len(P) < 65535 else T.astype('<u4')
            d = dict(attributes=a, indices=s._acc(t, U16 if len(P) < 65535 else U32, 'SCALAR', 34963))
            if p.get('mat'):
                d['material'] = s.material(p['mat'])
            out.append(d)
        s.j['meshes'].append(dict(name=name, primitives=out))
        return len(s.j['meshes']) - 1

    def node(s, name, parent=None, mesh=None, t=None, q=None, extras=None):
        d = dict(name=name)
        if mesh is not None:
            d['mesh'] = mesh
        if t is not None and any(abs(x) > 1e-9 for x in t):
            d['translation'] = [float(x) for x in t]
        if q is not None:
            d['rotation'] = [float(x) for x in q]
        if extras:
            d['extras'] = extras
        s.j['nodes'].append(d)
        i = len(s.j['nodes']) - 1
        if parent is None:
            s.j['scenes'][0]['nodes'].append(i)
        else:
            s.j['nodes'][parent].setdefault('children', []).append(i)
        return i

    def write(s, path):
        while len(s.b) % 4:
            s.b.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.b))]
        js = json.dumps({k: v for k, v in s.j.items() if v != []}, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(s.b)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
            f.write(struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))


def read(path):
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n]); m = struct.unpack('<I', d[20 + n:24 + n])[0]
    return j, d[28 + n:28 + n + m]


def merge(paths, out, keep=None):
    """Several raw GLBs -> one. Materials are shared by name, images by name, unused ones dropped."""
    J = dict(asset=dict(version='2.0', generator='vajra kit_ashram'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)])
    B = bytearray(); mats, imgs, ext = {}, {}, set()
    for path in paths:
        j, b = read(path); vmap = {}
        def view(i):
            if i not in vmap:
                v = dict(j['bufferViews'][i]); o = v.get('byteOffset', 0); data = b[o:o + v['byteLength']]
                while len(B) % 4:
                    B.append(0)
                v['byteOffset'] = len(B); B.extend(data); J['bufferViews'].append(v); vmap[i] = len(J['bufferViews']) - 1
            return vmap[i]
        def tex(i):
            t = j['textures'][i]; src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')); im = j['images'][src]; k = im['name']
            if k not in imgs:
                J['images'].append(dict(name=k, mimeType=im['mimeType'], bufferView=view(im['bufferView']))); n = len(J['images']) - 1
                if im['mimeType'] == 'image/webp':
                    ext.add('EXT_texture_webp'); J['textures'].append(dict(sampler=0, name=k, extensions=dict(EXT_texture_webp=dict(source=n))))
                else:
                    J['textures'].append(dict(sampler=0, name=k, source=n))
                imgs[k] = len(J['textures']) - 1
            return imgs[k]
        def mat(i):
            m = json.loads(json.dumps(j['materials'][i]))
            if m['name'] not in mats:
                for h in (m, m.get('pbrMetallicRoughness', {})):
                    for k, v in h.items():
                        if k.endswith('Texture'):
                            v['index'] = tex(v['index'])
                J['materials'].append(m); mats[m['name']] = len(J['materials']) - 1
            return mats[m['name']]
        def acc(i):
            a = dict(j['accessors'][i]); a['bufferView'] = view(a['bufferView']); J['accessors'].append(a); return len(J['accessors']) - 1
        def node(i):
            n = dict(j['nodes'][i])
            if 'mesh' in n:
                m = j['meshes'][n['mesh']]; pr = []
                for p in m['primitives']:
                    q = dict(attributes={k: acc(v) for k, v in p['attributes'].items()}, indices=acc(p['indices']))
                    if 'material' in p:
                        q['material'] = mat(p['material'])
                    pr.append(q)
                J['meshes'].append(dict(name=m.get('name', ''), primitives=pr)); n['mesh'] = len(J['meshes']) - 1
            ch = n.pop('children', None); J['nodes'].append(n); me = len(J['nodes']) - 1
            if ch:
                n['children'] = [node(c) for c in ch]
            return me
        for r in j['scenes'][0]['nodes']:
            if keep is None or keep(j['nodes'][r]['name']):
                J['scenes'][0]['nodes'].append(node(r))
    if ext:
        J['extensionsUsed'] = sorted(ext); J['extensionsRequired'] = sorted(ext)
    g = GLB(); g.j, g.b = J, B; g.write(out)


if __name__ == '__main__':
    import sys
    merge(sys.argv[2:], sys.argv[1])
