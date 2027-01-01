#!/bin/bash
# part_*.blend -> raw.glb -> assets/models/kit_baori.glb (meshopt, names, empties and COLOR_0 kept, float UVs because they run in metres)
set -e; here="$(cd "$(dirname "$0")" && pwd)"; S="${KIT_SCRATCH:-/tmp/claude-0/s/735038816255/scratchpad/kit-baori}"; "$here/run.sh" pack.py
npx -y gltfpack@1.3 -i "$S/raw.glb" -o "$S/kit_baori.glb" -cc -kn -km -kv -vpf -vtf -vn 10 -vc 8 | tail -3
node "$here/check_glb.mjs" "$S/kit_baori.glb" && O="$here/../../assets/models" && cp "$S/kit_baori.glb" "$O/.kit_baori.tmp" && mv "$O/.kit_baori.tmp" "$O/kit_baori.glb"   # atomic: others may be loading it
ls -la "$here/../../assets/models/kit_baori.glb"
