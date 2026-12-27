# Shiva Puranam, Episode 1: production pipeline

Blender (the `bpy` module, Cycles on CPU) renders characters, props and sets as linear EXR layers with alpha.
`lib/fx.py` animates everything that moves (fire, ocean, sky, clouds, embers, light) and composites at 1920x804, 24 fps.

| file | purpose |
|---|---|
| `lib/human.py` | parametric posable human (CC0 MakeHuman data). `Human(muscle,weight,age,ethnic,ideal,targets)`, `aim`, `reach` (IK), `orient_hand`, `curl`, `rot`, `P(bone)` |
| `lib/kit.py` | scene, camera, lights, materials (`M` node helper, `skin`, `gold`, `cloth`, `hair_mat`, `iris_mat`), `mesh`, `tube`, `strands`, `matted_locks`, `drape`, `fuzz_on`, `render`, `depth_pass` |
| `lib/props.py` | `sweep`, `cobra`, `beads`, `mala`, `ring_on`, `crescent`, `trishula`, `damaru` |
| `lib/shiva.py` | the hero character, `build(pose=...)` |
| `lib/fx.py` | `Cam`, `pillar`, `ocean`, `nebula`, `stars`, `clouds`, `embers`, `dust`, `fog`, `rays`, `haze`, `bloom`, `grade`, `load`, `place`, `parallax`, `over` |
| `docs/` | screenplay, shot list, sources |

Units are metres, Z up, characters face -Y, x>0 is the character's own left. Human height is about 1.75 (feet near z=-0.82, eyes near z=0.73).

## Machine rules (4 CPU cores, shared by everyone)
* Every Blender render goes through `kit.render()`, which queues for a render slot. Never render around it and never use more than its default 2 threads.
* Look-dev renders: at most 900 px wide, 16-24 samples, about 40 s or less each. Judge with your own eyes: open the PNG with the Read tool. Aim for 6-10 test renders, not 30.
* `fx.py` tests: single frames, `FX_THREADS=2`.
* Test images and scripts go to your own folder under the scratch directory you are given, never into the repo.
* Write only the files you own. If a shared library lacks something, add it to your own module.
* No git commands, no installs, no network uploads, never stop processes you did not start.

## Look
Sacred, monumental, photographic. Warm fire (gold, amber) against deep blue-black night. Strong back and rim light, soft low key, real falloff.
Skin with pores and ash, metal with wear, cloth with weave and folds. Nothing flat, nothing evenly lit, no pure plastic, no floating objects.
Bodies and faces are calm and dignified. No gore, nothing sexualised, no comic exaggeration.
