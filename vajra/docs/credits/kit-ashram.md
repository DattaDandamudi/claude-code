# kit_ashram: sources

Everything in `assets/models/kit_ashram.glb` (the hermitage and the banyan) was modelled and textured by the scripts in `pipeline/kit_ashram/`. No third-party meshes, photographs or textures are embedded in it.

| Item | Source | Licence |
|---|---|---|
| Geometry, colliders, baked occlusion and wear | own scripts (numpy, Blender 4.5 LTS with its bundled OpenVDB) | project |
| Leaf-cluster atlas `leaf_col`, `leaf_nrm` | own leaf models rendered in Blender (`leaf_atlas.py`) | project |
| Rope, bamboo, cane and deerskin textures | own procedural images (`kit_textures.py`) | project |
| Writing on the palm-leaf books | Rig Veda 1.32.1-4, the hymn to Indra and Vritra; ancient text | public domain |
| Letterforms used to draw that writing | GNU FreeSerif, installed on the build machine. Only the rendered image ships, not the font | GPL v3 with font exception |
| Plaster, thatch, wood, stone, metal, cloth on the pieces | shared material library, credited with the texture sets | see the texture credits |
| Mesh compression | `gltfpack` / meshoptimizer 1.3 (build tool) | MIT |
