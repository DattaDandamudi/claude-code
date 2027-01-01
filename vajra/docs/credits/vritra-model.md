# Credits: Vritra, the model

Covers `assets/models/vritra_head.glb`, `assets/models/vritra_body.glb` and `pipeline/vritra/**`.

## Third-party sources

| Source | Author | URL | Licence | Used for |
|---|---|---|---|---|
| Marble Cliff 05 (Poly Haven) | Amal Kumar | https://polyhaven.com/a/marble_cliff_05 | CC0 1.0 | Colour and relief of the stone in scales, brow, horns and wounds |
| Worn Rock Natural 01 (Poly Haven) | Rob Tuytel, Dimitrios Savva | https://polyhaven.com/a/worn_rock_natural_01 | CC0 1.0 | Grain of the stone, belly scutes |
| Ganges River Pebbles (Poly Haven) | Amal Kumar | https://polyhaven.com/a/ganges_river_pebbles | CC0 1.0 | Grit between the scales (height only) |
| Bark Platanus (Poly Haven) | Dimitrios Savva | https://polyhaven.com/a/bark_platanus | CC0 1.0 | Bark of the roots on his crown |

The scans are resampled, cut up per scale and mixed with generated relief; the original images do not ship.

Build tools, no code of which ships: meshoptimizer (Arseny Kapoulkine, MIT, https://github.com/zeux/meshoptimizer), xatlas (Jonathan Young and contributors, MIT, https://github.com/jpcy/xatlas), Embree through embreex (Intel, Apache 2.0, https://github.com/embree/embree), KTX-Software (Khronos, Apache 2.0, https://github.com/KhronosGroup/KTX-Software), NumPy, SciPy, Numba, scikit-image, Pillow (BSD and HPND).

## Made for this project

- The head is a sculpture in code: a distance volume (`form.py`, on the project's own `clay.py`), a layered skin of 4.5 million triangles (`skin.py`), teeth, lids, tongue and tree (`parts.py`), then game meshes and baked maps (`low.py`, `bake.py`).
- The hide (`hide.py`), the body pieces and the wound (`body.py`), the eye and the water in the throat (`eyes.py`) are generated.
- No model library, generated image or paid service was used.

## Rebuilding

`pipeline/vritra/build.sh` (its head lists what it needs). `check.py` tests joints and sizes, `view.mjs` shows the shipped files in the game's own three.js, `render.py` makes the beauty pictures in Cycles.
