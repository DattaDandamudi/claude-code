# Credits: render-core

No art, sound or fonts: every image in the test scene is generated in code.

| Item | Author | URL | Licence | Used for |
|---|---|---|---|---|
| three.js r180 (core) | three.js authors | https://github.com/mrdoob/three.js | MIT | renderer, scene graph; AgX colour matrices in `passes/output.js`; standard material chunks extended by `materials/patch.js` |
| AgX polynomial fit ("Minimal AgX") | Benjamin Wrensch, after Troy Sobotka's AgX | https://iolite-engine.com/blog_posts/minimal_agx_implementation | MIT | tone mapping |
| ACES fitted curve (RRT + ODT) | Stephen Hill | https://github.com/TheRealMJP/BakingLab | MIT | alternative tone mapping |
| Hash without Sine | Dave Hoskins | https://www.shadertoy.com/view/4djSRW | MIT | noise hashes in GLSL |

Methods re-implemented from published descriptions (no code copied): environment BRDF fit for mobile (Brian Karis, Dimitar Lazarov), GGX specular occlusion (Sebastien Lagarde), multi-bounce ambient occlusion (Jorge Jimenez et al.),
Chapman function approximation (Christian Schueler), void-and-cluster blue noise (Robert Ulichney), variance clipping (Marco Salvi), interleaved gradient noise (Jorge Jimenez), percentage-closer soft shadows (Randima Fernando),
fuzz and Oren-Nayar diffuse terms (Estevez and Kulla; Yasuhiro Fujii).
