# volumetrics

No third-party code, textures or data are included in `src/render/passes/{volumetrics,localfog}.js` or `src/render/volumetric/`. The 3D noise, the ground map and the sky-visibility map are generated at run time.

Published techniques, re-implemented from their descriptions:

- Froxel volumes: B. Wronski, *Volumetric Fog: Unified Compute Shader-Based Solution to Atmospheric Scattering*, SIGGRAPH 2014 Advances in Real-Time Rendering.
- Energy-conserving integration of a slice and temporal reprojection of the volume: S. Hillaire, *Physically Based and Unified Volumetric Rendering in Frostbite*, SIGGRAPH 2015 Advances in Real-Time Rendering.
- Phase function: L. G. Henyey and J. L. Greenstein, *Diffuse radiation in the Galaxy*, 1941 (two lobes).
- Closed-form in-scattering of a point light along a ray (the arctangent integral): the well-known "air light" integral, e.g. B. Sun et al., *A Practical Analytic Single Scattering Model for Real Time Rendering*, SIGGRAPH 2005.

Blue noise comes from the render core; see `render-core.md`.
