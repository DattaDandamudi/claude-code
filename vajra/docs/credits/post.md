# Camera: exposure, bloom, lens, motion blur, film

No third-party files are shipped by this part. The lens dust, the grain and the film tables are computed at run time.

Methods written from scratch after published descriptions, except where noted:

| Used in | Source | Licence |
|---|---|---|
| `src/render/post/film.js`, AgX tone curve (constants taken over, as in `passes/output.js`) | Troy Sobotka, AgX; polynomial fit by Benjamin Wrensch, https://iolite-engine.com/blog_posts/minimal_agx_implementation ; Rec.2020 form as in three.js | MIT |
| `src/render/post/film.js`, optional ACES curve (constants taken over) | Stephen Hill, fit of the ACES RRT and ODT, https://github.com/TheRealMJP/BakingLab | MIT |
| `src/render/post/sharpen.js`, the lobe limit of RCAS re-derived for GLSL | AMD FidelityFX Super Resolution 1, https://github.com/GPUOpen-Effects/FidelityFX-FSR | MIT |
| `src/render/post/cvd.js`, cone-space projections | F. Vienot, H. Brettel, J. D. Mollon, "Digital video colourmaps for checking the legibility of displays by dichromats", Color Research and Application 24, 1999; error redistribution after O. Fidaner, P. Lin, N. Ozguven, "Analysis of Color Blindness", Stanford 2005 | published coefficients |
| `src/render/post/cvd.js`, tritan matrix | G. M. Machado, M. M. Oliveira, L. A. F. Fernandes, "A Physiologically-based Model for Simulation of Color Vision Deficiency", IEEE TVCG 15(6), 2009 | published coefficients |

Ideas, no code copied:

- J. Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare", SIGGRAPH 2014 course. 13-tap downsample, tent upsample, weights and mirroring of the motion-blur gather.
- B. Karis, "Tone mapping", 2013. Luminance-weighted averaging against fireflies.
- M. McGuire, P. Hennessy, M. Bukowski, B. Osman, "A Reconstruction Filter for Plausible Motion Blur", I3D 2012. Tile and neighbour maxima.
- L. McIntosh, B. E. Riecke, S. DiPaola, "Efficiently Simulating the Bokeh of Polygonal Apertures in a Post-Process Depth of Field Shader", 2012, and T. Sousa, "CryENGINE 3 Graphics Gems", SIGGRAPH 2013. Gather depth of field with separate near and far layers.
- M. Kawase, "Frame Buffer Postprocessing Effects in DOUBLE-S.T.E.A.L", GDC 2003. Repeated wide filters for light streaks.
- W3C, WCAG 2.2, success criterion 2.3.1, for the thresholds of the flash limiter.
