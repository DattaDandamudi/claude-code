# boss framework, Shushna, Yantra-Dvarapala

No third-party code, models, textures or sounds are included in `src/game/boss/boss.js`, `common.js`, `shushna.js`, `yantra.js` or `tools/tests/boss-mid*.mjs`.

- The stand-in bodies, the halberd, shield, chakra, salt crystals, dust volumes and ground marks are generated in code. They are used only when `assets/models/boss_shushna.glb` or `boss_yantra.glb` cannot be loaded; those models are credited below.
- Bone names and rest positions of the stand-in skeleton follow the shared humanoid rig of this project, whose source is credited with the character models.
- Two-bone inverse kinematics (law of cosines) and the closest distance between segments (C. Ericson, *Real-Time Collision Detection*, 2005) are written from the mathematics.
- The crack pattern uses the two-pass Voronoi border distance described by Inigo Quilez (iquilezles.org, MIT for code samples), rewritten here.

# Boss models (`assets/models/boss_yantra.glb`, `assets/models/boss_shushna.glb`, `pipeline/bosses/`)

Both bodies, their ornament, wear and textures are original work, modelled in code: signed-distance clay (`clay.py`, `orn.py`, `beast.py`, shared with `pipeline/statues`), one script per demon (`yantra.py`, `shushna.py`), then meshes, charts and baking (`make.py`), procedural paint (`paint_yantra.py`, `paint_shushna.py`) and packing (`pack.py`). Two third-party sources are inside the files:

| Item | Used for | Author | URL | Licence |
|---|---|---|---|---|
| Universal Animation Library, 53-joint humanoid skeleton | bone names, hierarchy and rest rotations of both bodies (joints moved to the demons' own proportions) | Quaternius | https://quaternius.com/packs/universalanimationlibrary.html | CC0 1.0 |
| MakeHuman base mesh (hm08) and morph targets, as shipped with MPFB 2 | starting form of the yantra's face, re-sculpted afterwards (lids, brows, smile, ears, crown) | MakeHuman team (Manuel Bastioni, Joel Palmius, Jonas Hauquier, Marc Flerackers, Thomas Larsson and contributors) | https://static.makehumancommunity.org/mpfb.html | CC0 1.0 |

Tools used to build the files, none of which ships with the game: Blender 4.5 LTS with the MPFB 2 add-on (GPL), NumPy, SciPy, Numba, scikit-image, Pillow, xatlas, fast-simplification, meshoptimizer (MIT or BSD), Khronos KTX-Software (Apache 2.0).

Sources of the designs, nothing traced or copied: the mechanical guards (*yantra*) of the relics in the Pali *Lokapannatti* and the automata chapter of Bhoja's *Samarangana Sutradhara*; Chola and Hoysala bronzes and door guardians for crown, face, ear ornaments, sash and kirtimukha guards; Shushna, "the parcher", from the Rigveda hymns to Indra and Kutsa.
