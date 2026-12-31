# Credits: engine-core

No art, sound or fonts. Code used by settings, save, assets, input and physics:

| Item | Author | URL | Licence | Used for |
|---|---|---|---|---|
| three.js r180 (core, GLTFLoader, KTX2Loader, RGBELoader, SkeletonUtils, BufferGeometryUtils) | three.js authors | https://github.com/mrdoob/three.js | MIT | loading, geometry, cloning |
| Basis Universal transcoder (wasm, and its JavaScript glue) | Binomial LLC | https://github.com/BinomialLLC/basis_universal | Apache-2.0 | KTX2 textures |
| meshoptimizer decoder | Arseny Kapoulkine | https://github.com/zeux/meshoptimizer | MIT | compressed meshes |
| ktx-parse (inside vendor/three) | Don McCurdy | https://github.com/donmccurdy/KTX-Parse | MIT | KTX2 container |
| zstddec (inside vendor/three) | Don McCurdy; Zstandard by Meta Platforms | https://github.com/donmccurdy/zstddec | MIT, BSD-3-Clause | KTX2 supercompression |
| three-mesh-bvh 0.9.1 | Garrett Johnson | https://github.com/gkjohnson/three-mesh-bvh | MIT | node layout of our BVH, reference in the tests |

Changed files: `src/core/workers/basis_transcoder.js` is the Basis glue from three.js r180 with two functions rewritten so that it runs on pages that forbid
`eval` (marked `VAJRA` in the file). Its output was compared byte for byte with the original. The `.wasm` is untouched.

`cyrb53` in `src/core/save.js` is a public-domain string hash by bryc (https://github.com/bryc/code/blob/master/jshash/experimental/cyrb53.js).
