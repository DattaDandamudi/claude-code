#!/bin/bash
# merge.sh workdir out.glb   Raw pieces -> one packed kit.
set -e
D=$(cd "$(dirname "$0")" && pwd); W=$1
python3 "$D/glb.py" "$W/all_raw.glb" $(ls "$W"/p/*.glb) $(ls "$W"/banyan_raw*.glb)
"$D/pack.sh" "$W/all_raw.glb" "$W/all.glb"; cp "$W/all.glb" "$2"
