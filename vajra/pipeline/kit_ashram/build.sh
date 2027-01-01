#!/bin/bash
# build.sh workdir [out.glb]   Everything, from nothing: textures -> leaf atlas -> banyan -> pieces -> merge -> Meshopt.
set -e
D=$(cd "$(dirname "$0")" && pwd); W=${1:?workdir}; OUT=${2:-$D/../../assets/models/kit_ashram.glb}; BL="$D/../../tools/bl.sh"
mkdir -p "$W/tex" "$W/leaf" "$W/p"
[ -f "$W/tex/rope_col.webp" ] || python3 "$D/kit_textures.py" "$W/tex"
[ -f "$W/leaf/leaf_col.webp" ] || { "$BL" "$D/leaf_atlas.py" -- "$W/leaf" 2048; python3 "$D/leaf_post.py" "$W/leaf"; }
[ -f "$W/banyan_raw.glb" ] || "$BL" "$D/banyan_build.py" -- "$W" "$W/banyan_raw.glb"
[ -f "$W/p/hut_a.glb" ] || "$BL" "$D/kit_build.py" -- "$W" "$W/p"
"$D/merge.sh" "$W" "$OUT"
