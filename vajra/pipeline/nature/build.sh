#!/bin/sh
# Rebuild assets/models/nature.glb and nature_cliffs.glb from the Poly Haven scans. Needs node 20+, curl and the KTX-Software `ktx` tool on PATH.
#   NATURE_SCRATCH   work folder for packages, downloads, caches and previews
#   One set only, for iterating:  node build.mjs test trees   then   node view.mjs shots.json   (see view.mjs)
set -e
cd "$(dirname "$0")"; export NATURE_SCRATCH="${NATURE_SCRATCH:-/tmp/claude-0/s/735038816255/scratchpad/nature}"; OUT=../../assets/models
mkdir -p "$NATURE_SCRATCH/node" "$OUT"
[ -d "$NATURE_SCRATCH/node/node_modules/three-mesh-bvh" ] || (cd "$NATURE_SCRATCH/node" && npm init -y >/dev/null && npm i --no-audit --no-fund @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer@1 sharp@0.35 three@0.180.0 three-mesh-bvh@0.9.1)
node fetch.mjs
for f in nature nature_cliffs; do node build.mjs $f; cp "$NATURE_SCRATCH/www/glb/$f.glb" "$OUT/$f.glb"; done
echo "now run: node tools/manifest.mjs"
