#!/bin/bash
# Run Blender headless behind a machine-wide lock (three at once, two threads each).  tools/bl.sh script.py [-- args]
mkdir -p /tmp/vajra-blender-locks
while :; do for i in 0 1 2; do exec 9>"/tmp/vajra-blender-locks/$i"; if flock -n 9; then nice -n 5 /opt/tools/blender/blender -b -t 2 --python-exit-code 1 -P "$@"; exit $?; fi; done; sleep 0.7; done
