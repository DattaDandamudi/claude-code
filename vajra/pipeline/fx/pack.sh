#!/bin/bash
# pipeline/fx/pack.sh <dir with the png sheets>: to KTX2 in assets/textures. Books: 2048 x 3072, motion at half size, marks 2048 x 1024. Linear data, UASTC with supercompression.
set -e; cd "$(dirname "$0")/../.."; export LD_LIBRARY_PATH=/opt/tools/ktx/lib; T=/opt/tools/ktx/bin/toktx; O=assets/textures
L="--assign_oetf linear --assign_primaries none"
for n in fx_book_a fx_book_b; do $T --t2 --encode uastc --uastc_quality 1 --threads 3 --uastc_rdo_l 1.2 --zcmp 18 --genmipmap $L $O/$n.ktx2 "$1/$n.png"; done
$T --t2 --encode uastc --uastc_quality 1 --threads 3 --uastc_rdo_l 1.5 --zcmp 18 $L $O/fx_book_m.ktx2 "$1/fx_book_m.png"
$T --t2 --encode uastc --uastc_quality 1 --threads 3 --uastc_rdo_l 1.0 --zcmp 18 --genmipmap $L $O/fx_decals.ktx2 "$1/fx_decals.png"
ls -la $O/fx_*
