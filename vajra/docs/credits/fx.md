# Effects: sources

No third-party images, footage, models or code. Everything in `src/fx/fx.js`, `particles.js`, `lightning.js`, `trails.js`, `decals.js`, `fire.js`, `library/` and `pipeline/fx/` was made for this project.

| Asset | Made with | Third-party content |
| --- | --- | --- |
| `assets/textures/fx_book_a.ktx2`, `fx_book_b.ktx2`, `fx_book_m.ktx2` (six flipbooks: dust, smoke, wisps, flame, fireball, splash) | `pipeline/fx/solver.py`, `flow.py` (own fluid solvers in numpy), `books.py`, `pack.sh` | none |
| `assets/textures/fx_decals.ktx2` (cracks, scorch, lightning figure, mud, water, dust, slag, salt) | `pipeline/fx/decals.py`, procedural | none |

Tools used to build them, not shipped: numpy (BSD-3-Clause), SciPy (BSD-3-Clause), Pillow (MIT-CMU), KTX-Software `toktx` (Apache-2.0), Blender with Mantaflow (GPL, only for `pipeline/fx/sim.py`, whose output is not used in the shipped sheets).

Published ideas the code builds on: six-way lightmaps for smoke sprites (Realtime VFX community, Unity blog), motion-vector flipbook blending (Klemen Lozar), curl noise (Bridson et al. 2007), vorticity confinement (Fedkiw et al. 2001).
