# Statues (`assets/models/kit_statues.glb`, `pipeline/statues/`)

All ten sculptures, their ornament, their weathering and their textures are original work, modelled in code: signed-distance clay (`clay.py`, `orn.py`, `beast.py`), one script per statue, then `make.py` (meshes, charts, baking), `paint.py` (stone, ash and scorched rock, all procedural) and `pack.py` (the GLB). No scan, photograph, downloaded model or generated image was used.

One third-party source is inside the shapes. The four human figures (`dvarapala_relief`, `indra_relief`, `rishi_seated_embers`, `tvashtr_face`) start from the MakeHuman body, posed by our script and then re-sculpted, dressed and, for the reliefs, pressed flat:

| Item | Author | URL | Licence |
|---|---|---|---|
| MakeHuman base mesh (hm08), morph targets and default rig, as shipped with MPFB 2 | MakeHuman team (Manuel Bastioni, Joel Palmius, Jonas Hauquier, Marc Flerackers, Thomas Larsson and contributors) | https://static.makehumancommunity.org/mpfb.html and https://github.com/makehumancommunity/mpfb2 | CC0 1.0 (assets and everything exported from them) |

Tools used to build the file, none of which ships with the game: Blender 4.5 LTS with the MPFB 2 add-on (GPL, run only to pose the CC0 body), NumPy, SciPy, Numba, scikit-image, Pillow, xatlas, fast-simplification, pyfqmr, meshoptimizer and gltfpack (MIT or BSD), Khronos KTX-Software (Apache 2.0).

Proportion and dress follow well-known types, nothing was traced or copied: the door guardians of the Chola and Hoysala temples, the gaja-simha groups at Konark, the kirtimukha masks of the Chalukya temples, the makara spouts of Patan and the Indra on Airavata at Bhaja and Badami. All are ancient works in the public domain.
