# Credits: animation

Ships in `assets/models/anim_humanoid.glb` (skeleton and 97 clips, no mesh) and `assets/models/anim_events.json`. Built by `pipeline/anim/build.py`.

## Third-party sources

**Universal Animation Library (Standard)** by Quaternius. https://quaternius.com. Licence: CC0 1.0 Universal.
- Used: the skeleton and 36 clips under their own names. The dance, driving, pistol and swim clips were left out. Loops were re-closed at the seam, keys were reduced and quantised.
- Obtained from the glTF mirror github.com/J-Ponzo/gltf-universal-animation-library, commit e24c23c. The library's mannequin is used only to draw check sheets and does not ship in this file.

**CMU Graphics Lab Motion Capture Database**, Carnegie Mellon University. http://mocap.cs.cmu.edu.
- Acknowledgement in CMU's requested wording: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."
- Terms: "This data is free for use in research and commercial projects worldwide." This is CMU's paragraph as reproduced in `READMEFIRST.txt` of the BVH conversion. CMU's own site did not answer (503) when this was built, so the terms were not read there.
- To confirm before a commercial release: CMU's site is remembered to add that the data may be included in products that are sold but not resold directly as data, even converted. That sentence is not in `READMEFIRST.txt`.
- BVH conversion by Bruce Hahne (cgspeed.com), who places "no additional restrictions on the use of this particular BVH conversion". Fetched from https://github.com/una-dinosauria/cmu-mocap.
- Used as the base layer of eight clips, each one cycle cut out, retargeted, retimed, foot-locked and re-posed:

| Take | Clips |
|---|---|
| 127_07 | `Run_Fwd`, the running part of `Brute_Charge` |
| 09_01 | `Strafe_L`, `Strafe_R`, `Husk_Run` |
| 143_39 | `Walk_Back` |
| 120_22 | `Husk_Walk` |
| 17_08 | `Brute_Walk` |

The raw captures are not in this repository. `pipeline/anim/mocap.py` fetches the takes it needs into `~/.cache/vajra/cmu-bvh` (or `$CMU_BVH`) on a rebuild.

## Original work

All other clips were keyed for this project in `pipeline/anim/clips_*.py`, along with the control rig, hand shapes, check renderer and exporter. Python libraries used to build, none of which ship: NumPy and SciPy (BSD), Pillow (MIT-CMU).
