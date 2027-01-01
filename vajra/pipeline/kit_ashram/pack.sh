#!/bin/bash
# pack.sh in_raw.glb out.glb   Meshopt (EXT, what three r180 decodes), names, materials, extras and unused attributes kept,
# float positions and uvs so nodes stay untransformed and uv0 stays in metres.
set -e
npx -y gltfpack@1.3.0 -i "$1" -o "$2" -cc -ce ext -kn -km -ke -kv -vpf -vtf -vn 8 -vp 12 -vt 11
ls -la "$2" | awk '{print $5, $9}'
