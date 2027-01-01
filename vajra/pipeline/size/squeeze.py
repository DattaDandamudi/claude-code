"""Last step of packing: the same gzip format, packed harder (zopfli), 2 to 3 % smaller and just as quick to read. Needs: pip install zopfli
python3 pipeline/size/squeeze.py assets/models/*.glb assets/textures/terrain_*.bin"""
import gzip, os, sys; from concurrent.futures import ProcessPoolExecutor; import zopfli.gzip as z
def one(f):
    b = open(f, 'rb').read(); n = 4 + int.from_bytes(b[:4], 'little') if f.endswith('.bin') else 0; head, b = b[:n], b[n:]  # the terrain has a small header before its gzip part
    if b[:2] != b'\x1f\x8b': return f'{f}: not packed, left alone'
    raw = gzip.decompress(b); o = z.compress(raw, numiterations=5)
    if len(o) >= len(b): return f'{f}: {len(b)} stays'
    assert gzip.decompress(o) == raw; t = f'{f}.{os.getpid()}'; open(t, 'wb').write(head + o); os.replace(t, f); return f'{f}: {len(b)} -> {len(o)}'
if __name__ == '__main__':
    with ProcessPoolExecutor(2) as p:
        for r in p.map(one, sys.argv[1:]): print(r, flush=True)
