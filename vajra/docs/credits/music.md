# Music credits

All music is original: composed as code in `pipeline/music/cues_*.py` and rendered by `pipeline/music/build.py`. No loops, no recordings of other music, no generative service.

| Source | Used for | Author | URL | Licence |
|---|---|---|---|---|
| VSCO 2 Community Edition | string sections, contrabass, horns, trombone, tuba, large hand drum, bass drum | Versilian Studios, Sam Gossner, Simon Dalzell | https://github.com/sgossner/VSCO-2-CE | CC0 1.0 |
| Versilian Community Sample Library | anvil, brake drum, gongs, suspended cymbal, darbuka (layer in the pakhawaj), didgeridoo (Vritra's drone), ocean drum (rain) | Versilian Studios and contributors | https://github.com/sgossner/VCSL | CC0 1.0 |
| Sonic Pi bundled samples `tabla_*` | tabla; layers in the pakhawaj | dio_333 (freesound.org), collected by Sam Aaron | https://github.com/sonic-pi-net/sonic-pi/tree/dev/etc/samples | CC0 1.0 (stated in that folder's README) |
| FluidR3 GM soundfont | choir "ahh" and "ooh", shehnai tone | Frank Wen | Debian/Ubuntu package `fluid-soundfont-gm` | MIT |

Everything else is synthesised by `pipeline/music/dsp.py` and `instruments.py`: tanpura, veena and sarod (finite-difference strings over a curved, buzzing bridge), bansuri, sarangi, solo voice, conch,
pakhawaj, dhol and dundubhi bodies, temple bells, manjira, ghungroo, jal tarang, bellows, rain, and all reverberation.

Tools (not shipped): numpy, scipy, numba (BSD), ffmpeg with LAME (LGPL).
