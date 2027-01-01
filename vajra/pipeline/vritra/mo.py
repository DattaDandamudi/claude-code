import os, subprocess, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); NODE = os.environ.get('VRITRA_NODE') or os.path.join(os.environ.get('S', '/tmp/vritra'), 'node')
def simplify(V, F, targets, A=None, w=(), tmp=None):
    """meshoptimizer: index lists over the same vertices. targets: ['tris:error:flags', ...]"""
    b = tmp or os.path.join(os.environ['VRITRA_OUT'], 'simp'); np.ascontiguousarray(V, np.float32).tofile(b + '.v.bin'); np.ascontiguousarray(F, np.uint32).tofile(b + '.i.bin'); j = b + '.a.json'
    if A is not None: np.ascontiguousarray(A, np.float32).tofile(b + '.a.bin'); json.dump(list(w), open(j, 'w'))
    elif os.path.exists(j): os.remove(j)
    r = subprocess.run(['node', f'{HERE}/simp.mjs', b, *targets], capture_output=True, text=True, env={**os.environ, 'VRITRA_NODE': NODE}); assert r.returncode == 0, r.stderr; print(r.stdout.strip(), flush=True)
    return [np.fromfile(f'{b}.{k}.i.bin', np.uint32).reshape(-1, 3).astype(np.int64) for k in range(len(targets))]
