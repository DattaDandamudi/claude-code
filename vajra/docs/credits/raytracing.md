# Ray tracing, reflections, ambient occlusion, global illumination

All code in `src/render/rt/**` and `src/render/passes/{gtao,ssr,rtreflect,rtshadow,rtgi,denoise}.js` was written for this game. No third-party library, model, texture or data file is used.
Published methods it follows:

| Method | Source | Licence of the reference code (not copied) |
|---|---|---|
| Ray against capsule, closed form | Inigo Quilez, https://iquilezles.org/articles/intersectors/ | MIT |
| Ray against triangle | Moller, Trumbore 1997, "Fast, Minimum Storage Ray/Triangle Intersection" | paper |
| Binned SAH builds, wide BVHs | Wald 2007, "On fast Construction of SAH-based Bounding Volume Hierarchies"; Ylitie et al. 2017, "Efficient Incoherent Ray Traversal on GPUs Through Compressed Wide BVHs" | papers |
| Sampling visible normals with spherical caps | Dupuy, Benyoub 2023, https://arxiv.org/abs/2306.05044 | paper |
| Orthonormal basis without branches | Duff et al. 2017, JCGT 6(1) | paper |
| Ground-truth ambient occlusion | Jimenez et al. 2016, "Practical Real-Time Strategies for Accurate Indirect Occlusion"; Intel XeGTAO, https://github.com/GameTechDev/XeGTAO | MIT |
| Hierarchical screen-space tracing | Uludag 2014, GPU Pro 5; AMD FidelityFX SSSR, https://gpuopen.com/fidelityfx-sssr/ | MIT |
| Reusing neighbouring rays through the BRDF | Stachowiak 2015, "Stochastic Screen-Space Reflections", SIGGRAPH Advances | talk |
| Variance-guided filtering | Schied et al. 2017, "Spatiotemporal Variance-Guided Filtering" | paper |
| Light probes weighted by visibility moments | Majercik et al. 2019, "Dynamic Diffuse Global Illumination with Ray-Traced Irradiance Fields", JCGT 8(2) | paper |
| Irradiance from first-order harmonics | Geomerics 2015, "Reconstructing Diffuse Lighting from Spherical Harmonic Data" | talk |
| Golden-ratio animated noise | Roberts 2018, "The Unreasonable Effectiveness of Quasirandom Sequences" | article |
