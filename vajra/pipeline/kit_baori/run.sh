#!/bin/bash
# run one generator in Blender with quiet output:  run.sh tiers.py [args]
here="$(cd "$(dirname "$0")" && pwd)"; s="$1"; shift
"$here/../../tools/bl.sh" "$here/$s" -- "$@" 2>&1 | grep -v -E 'mpfb|MakeHuman|locationservice|Fra:|^$|Blender (4|quit)|Saved|Sampl|Time:|INFO:|Draco' 
