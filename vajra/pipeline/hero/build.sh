#!/bin/bash
# Rebuild Arani and the vajra from nothing. Needs /opt/tools (Blender with MPFB, mhassets.zip, ual, ktx), python3 with numpy, scipy and pillow, gcc and node. Painting and KTX2 encoding take most of the time and up to 6 GB of memory.
#   HERO_SCRATCH=/some/folder pipeline/hero/build.sh [fast]      fast: quicker, lower quality texture compression
#   Only the hair: python3 hair.py && python3 rehair.py      needs the same folder; swaps hair and braid into the hero that ships and leaves the rest bit for bit
set -e; cd "$(dirname "$0")"; export HERO_SCRATCH="${HERO_SCRATCH:-${TMPDIR:-/tmp}/vajra-hero}"; S="$HERO_SCRATCH"; mkdir -p "$S/tex" "$S/r" "$S/ktx" "$S/mh"
[ -d "$S/mh/skins" ] || unzip -qo /opt/tools/mhassets.zip -d "$S/mh"
[ -e "$S/node/node_modules/meshoptimizer" ] || { mkdir -p "$S/node"; (cd "$S/node" && npm init -y >/dev/null && npm i --silent meshoptimizer@1.3.0); }
../../tools/bl.sh "$PWD/body.py"                                   # MakeHuman base body -> base.npz
python3 shape.py; python3 costume.py; python3 drape.py; python3 drape.py tails; python3 hair.py; python3 assemble.py; python3 textures.py; python3 hairline.py; python3 export.py $1
python3 vajra.py $1; python3 check.py
