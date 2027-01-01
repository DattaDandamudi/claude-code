#!/bin/bash
# Builds vritra_head.glb and vritra_body.glb. Needs: VRITRA_OUT (work folder, 2 GB), VAJRA_TEX_CACHE (CC0 scans, see docs/credits/vritra-model.md), PY (python with numba scipy scikit-image pillow embreex xatlas), VRITRA_NODE (folder with meshoptimizer), /opt/tools/ktx.
# About 20 minutes on four cores; no step needs more than 3 GB.
set -e; cd "$(dirname "$0")"; PY=${PY:-python3}; step() { echo "== $*"; "$PY" "$@"; }
[ -s "$VRITRA_OUT/hide/m.npy" ] || step hide.py 4096
step form.py .026; step skin.py; step low.py 119000; step eyes.py; step bake.py 4096; step pack_head.py
step body.py; step pack_body.py
