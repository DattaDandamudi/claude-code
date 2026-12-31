# Research notes

Five research agents each took one question on 30 December 2026. They were told to cite only
pages they had opened. This file keeps what changed a decision in Utter. "Secondary" marks a
claim taken from someone summarising the primary source.

## 1. Could this build GTA VI in under 100 MB? No.

| Fact | Value | Source |
|---|---|---|
| GTA VI install size | "minimum of 212GB" on PS5 | [PlayStation Blog](https://blog.playstation.com/2026/11/03/grand-theft-auto-vi-pre-download-begins-november-10/) |
| Animations | over 600,000 (RDR2: 300,000) | TechRadar, citing an NYT interview (secondary) |
| Rockstar staff | 4,711 in August 2026, 8+ years of work | Bloomberg, summarised by Fenix Bazaar (secondary) |
| Dialogue, RDR2 for scale | 500,000 lines, 700 voice actors | [80.lv](https://80.lv/articles/the-story-behind-red-dead-redemption-2) citing Vulture (secondary) |

- 212 GB to 100 MB is about 2,120:1. Measured asset codecs reach roughly 5:1 to 20:1:
  [RTXNTC textures](https://github.com/NVIDIA-RTX/RTXNTC) 4.8:1, [ACL animation](https://github.com/nfrechette/acl) 21.5:1.
- 100 MB spread over 600,000 animations is 167 bytes each.
- Ratios like 700,000:1 are real, but only for content that rules can describe:
  [51 KiB of code generates 34.8 GiB of trees](https://gpuopen.com/download/Real-Time_GPU_Tree_Generation.pdf).

**What Utter does with this.** World, geometry, materials, sky and weather come from rules, so they
cost kilobytes. Voice, performance capture, story and mission scripting are authored information. A
language cannot remove them. The size budget is a sentence in the program, and the build fails when it is broken.

## 2. Virtualized geometry

| Source | Used for |
|---|---|
| [Nanite, Karis et al. 2021](https://advances.realtimerendering.com/s2021/Karis_Nanite_SIGGRAPH_Advances_2021_final.pdf) | 128-triangle clusters, group simplification, visibility buffer, software raster |
| [Batched Multi-Triangulation, Cignoni et al. 2005](http://vcg.isti.cnr.it/Publications/2005/CGGMPS05/BatchedMT_Vis05.pdf) | a region and its replacement must share the same border |
| [clusterlod.h, Kapoulkine 2026](https://github.com/zeux/meshoptimizer/blob/master/demo/clusterlod.h) | groups of 16, simplify to 50 %, give up above 85 % |
| [Visibility Buffer, Burns & Hunt 2013](https://jcgt.org/published/0002/02/04/paper.pdf) | shade after visibility is known |
| [CuRast, Schütz et al. 2026](https://www.cg.tuwien.ac.at/research/publications/2026/SCHUETZ-2026-CURAST/SCHUETZ-2026-CURAST-paper.pdf) | different raster paths for small and large triangles |

Rules taken: lock only vertices shared between groups, found by position; group error is
`max(children, new)`; the group's sphere encloses its children's spheres; fall back to vertex
clustering when edge collapse is stuck. Known weak spot: foliage erodes at distance.

## 3. Light, fog, sky, post

| Source | Used for |
|---|---|
| [Volumetric Fog, Wronski 2014](https://advances.realtimerendering.com/s2014/wronski/bwronski_volumetric_fog_siggraph2014.pdf) | 160×90×64 froxel grid |
| [Unified Volumetrics, Hillaire 2015](https://advances.realtimerendering.com/s2015/Frostbite%20PB%20and%20unified%20volumetrics.pptx) | energy-conserving slice integration |
| [Scalable Sky, Hillaire 2020](https://diglib7.eg.org/bitstream/handle/10.1111/cgf14050/v39i4pp013-022.pdf) | transmittance, multi-scatter and sky-view tables. The paper's printed constants are wrong; the [author's code](https://raw.githubusercontent.com/sebh/UnrealEngineSkyAtmosphere/master/Application/SkyAtmosphereCommon.cpp) is right |
| [Next Generation Post Processing, Jimenez 2014](https://advances.realtimerendering.com/s2014/sledgehammer/Next-Generation-Post-Processing-in-Call-of-Duty-Advanced-Warfare-v17.pptx) | threshold-free bloom, 13-tap down, tent up, firefly weighting |
| [AgX in three.js](https://raw.githubusercontent.com/mrdoob/three.js/dev/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js) | tone curve that keeps saturated lights from turning purple |
| [Interior Mapping, van Dongen 2008](http://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf) | rooms behind windows with no geometry |
| [idTech 8 GI, Sousa 2025](https://advances.realtimerendering.com/s2025/content/SOUSA_SIGGRAPH_2025_Final.pdf) | **planned, not built**: probe cascades traced against a distance field |
| [MegaLights 2025](https://www.advances.realtimerendering.com/s2025/content/MegaLights_Stochastic_Direct_Lighting_2025.pdf) | **planned, not built**: shadowed many-light sampling |

No published CPU timings exist for these techniques. Every millisecond figure in the papers is a GPU figure.

## 4. Natural language as a programming language

Evidence against the idea, stated fairly:

- [Good & Howland 2017](http://sro.sussex.ac.uk/id/eprint/65897/): nine adults using Inform 7 "all found it very
  challenging". In their second study 64 pupils wrote rules in free English; 21 % were fully correct and 74 % of the errors were omissions.
- [Dijkstra, EWD667](https://www.cs.utexas.edu/~EWD/transcriptions/EWD06xx/EWD667.html): formal text rules out nonsense that prose hides.
- [Ranta et al. 2020](https://aclanthology.org/2020.cl-2.6): one shared tree for many languages creates spurious ambiguity.
- [Dasgupta & Hill 2017](https://doi.org/10.1145/3051457.3051464) found Scratch novices learn faster in their own language, but no controlled study was found for Hindi, Japanese or Chinese keywords, or for professionals.

| Decision | Reason |
|---|---|
| A fixed set of sentences, not free prose | Inform 7 users failed on synonyms and filler |
| The typed tree is the program; every tree prints back in every language | Ranta's abstract syntax; also catches omissions by reading rules back |
| Two readings are an error only if they *mean* different things | avoids Ranta's spurious ambiguity |
| Errors name the exact word where understanding stopped and what could follow | guide writing |
| Decimal commas, native digits, unspaced scripts; bidirectional control characters rejected | [Swidan & Hermans 2023](https://www.hedy.org/research/A_Framework_for_the_Localization_of_Programming_Languages_2023.pdf), [Trojan Source](https://arxiv.org/abs/2111.00169) |
| No language model inside the compiler | [ambiguity costs models 7 points on average](https://arxiv.org/abs/2604.21505); builds must be repeatable |

## 5. Determinism and speed

- [Catto 2024](https://box2d.org/posts/2024/08/determinism/): floats are reproducible across x64 and ARM with no fast-math, no fused multiply-add, own trigonometry, ordered merges and hash checks. Utter does exactly this.
- [Vulkan's SPIR-V environment](https://github.com/KhronosGroup/Vulkan-Docs/blob/main/appendices/spirvenv.adoc) allows division to be off by 2.5 ULP. So the CPU simulation is the authority, and GPU results must not feed gameplay.
- [ispc, Pharr & Mark 2012](https://www.pharr.org/matt/assets/ispc.pdf): auto-vectorisation is unpredictable. Utter emits code for 16 things at once directly.

## 6. Swarms

Agents that write code:

- [MAST 2025](https://arxiv.org/abs/2503.13657): multi-agent systems failed 41 to 87 % of tasks. [CooperBench 2026](https://arxiv.org/abs/2601.13295): two cooperating agents did about half as well as one. [Luyten et al. 2026](https://arxiv.org/abs/2612.28759): solo 66.2 % at $0.87, multi-agent 60.0 % at $1.29.
- [Passes Alone, Fails Together 2026](https://arxiv.org/abs/2609.25396): clean merges still broke in 105 of 108 runs.
- [GameLogicBench 2026](https://arxiv.org/abs/2609.21562): checks on the end state miss a third of the bugs that per-tick checks catch.

So: the swarm did the reading, one agent wrote the code, and Utter has `it must always be true that …`, checked every tick.

Agents inside the game: rules read a snapshot and write only themselves, neighbours come from a counting-sorted grid. That is the layout the literature converges on ([ORCA on GPU](https://arxiv.org/abs/1908.10107), [GPU traffic](https://arxiv.org/abs/2406.10661)). Characters driven by a language model cannot run per tick: a 3B model takes about 13 s per generation ([GARP](https://arxiv.org/abs/2611.11064)).
