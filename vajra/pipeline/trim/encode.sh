#!/bin/bash
# PNG in scratch/out -> KTX2 in assets/textures, top row first (glTF UVs). Normal and ARM as UASTC + zstd, colours as ETC1S/BasisLZ. usage: encode.sh [name ...]
D="${TRIM_SCRATCH:-/tmp/claude-0/s/735038816255/scratchpad/trimsheet}/out"; O="${TRIM_OUT:-$(cd "$(dirname "$0")/../../assets/textures" && pwd)}"; T="${TRIM_THREADS:-3}"
export LD_LIBRARY_PATH=/opt/tools/ktx/lib; K="nice -n 5 /opt/tools/ktx/bin/ktx create --generate-mipmap --mipmap-wrap wrap --threads $T"
L="--format R8G8B8_UNORM --assign-tf linear --assign-primaries none"; U="--encode uastc --uastc-quality 1 --uastc-rdo --uastc-rdo-d 8192 --zstd 19 --uastc-rdo-l"
for n in ${@:-trim_nrm trim_arm trim_sandstone_col trim_red_col trim_granite_col trim_bronze_col trim_height}; do t=$(mktemp -u "$O/.$n.XXXX"); case $n in
  trim_nrm) $K $L --normalize $U ${NRM_L:-3.5} "$D/$n.png" "$t";;
  trim_arm) $K $L $U ${ARM_L:-3.5} "$D/$n.png" "$t";;
  trim_height) $K $L --encode basis-lz --clevel 3 --qlevel 230 "$D/$n.png" "$t";;
  *) $K --format R8G8B8_SRGB --assign-tf srgb --assign-primaries bt709 --encode basis-lz --clevel 2 --qlevel ${COL_Q:-225} "$D/$n.png" "$t";; esac && mv -f "$t" "$O/$n.ktx2" || { echo "FAILED $n"; rm -f "$t"; exit 1; }; ls -l "$O/$n.ktx2" | awk '{print $5, $9}'; done
