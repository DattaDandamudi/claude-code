# Photo mode and path tracer

No third-party code, models, textures, fonts or sounds were added. `three-gpu-pathtracer` was considered and not used. Everything in `src/ui/photo.js` and `src/render/pathtrace/` was written for this game.

Published methods the shaders follow (formulae, not code):

| What | Source |
| --- | --- |
| Visible-normal sampling of GGX (from `src/render/rt/trace.glsl.js`) | E. Heitz 2018; J. Dupuy, A. Benyoub 2023 |
| Analytic fit of the environment BRDF, undone to recover the surface's reflectance | B. Karis, "Physically Based Shading on Mobile", 2014 |
| Multi-bounce ambient occlusion fit, undone to recover the surface's colour | J. Jimenez et al., "Practical Realtime Strategies for Accurate Indirect Occlusion", 2016 |
| Improved Oren-Nayar diffuse | Y. Fujii, 2012 |
| Ray and triangle test | T. Möller, B. Trumbore, 1997 |
| Binned surface-area tree building | I. Wald, 2007 |
| Choosing a lamp by resampling | J. Talbot et al. 2005 |
| Low-discrepancy sequences | J. Halton 1960; R. Cranley, T. Patterson 1976 |
| Edge-stopping wavelet filter steered by measured noise | H. Dammertz et al. 2010; C. Schied et al. 2017 |
| Air mass formula for the colour of low sun | F. Kasten, 1965 |

The blue-noise texture, the noise and the lens constants are the engine's own (see the credits of the render pipeline).
