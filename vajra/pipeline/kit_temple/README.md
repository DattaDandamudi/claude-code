# kit_temple

Generates `assets/models/kit_temple.glb`. Plain Python makes and bakes the geometry; Blender is only used for look-dev renders.

```
python -m venv venv && venv/bin/pip install numpy scipy pillow embreex scikit-image fast-simplification numba
export KIT_CACHE=/some/folder                        # baked pieces (npz), default pipeline/kit_temple/.cache (ignored by git)
python pipeline/kit_temple/build.py all k=32         # or piece names; k = rays per vertex. About 4 minutes on 4 cores
python pipeline/kit_temple/pack.py                   # writes the GLB through gltfpack
node   pipeline/kit_temple/verify.mjs                # loads it with three's GLTFLoader, exits 1 on a fault
node   pipeline/kit_temple/view.mjs "piece=pillar_turned,plinth_3" out.png 1200 700     # shipped GLB with the shipped KTX2 textures
python pipeline/kit_temple/pv.py torana 0,1,2        # quick preview; magenta = back faces, i.e. holes
KIT_TEX=... tools/bl.sh pipeline/kit_temple/render.py -- hall out.png 24 960 540 in     # Cycles
```

| File | Holds |
| --- | --- |
| `tk.py` | toolkit: profiles, mitred sweep, lathe, extrude, clip, trim-sheet UVs |
| `bake.py` | weld, normals, buried-face cull, AO / edge wear / cavity into COLOR_0, preview |
| `parts.py` | shared ornament: kudu, bud, petals, amalaka, kalasha, eaves |
| `sdf.py` | sculpted figures (distance fields, marching cubes, decimation) |
| `pieces_a/b/c.py`, `towers.py` | the pieces |
| `colliders.py`, `registry.py` | `_COL` meshes; piece list and empties |
