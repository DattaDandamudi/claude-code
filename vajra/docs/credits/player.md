# Player, animation, camera

| Item | Author | URL | Licence | Use |
| --- | --- | --- | --- | --- |
| Universal Animation Library (Standard) | Quaternius | https://quaternius.com/packs/universalanimationlibrary.html | CC0 1.0 | Clip names and measured timings in `src/game/anim.js` (stand-in table), rest-pose joint positions in `src/game/character/figure.js`. The clips themselves ship with the character assets and are credited there. |

Everything else in `src/game/anim.js`, `src/game/player.js`, `src/game/camera.js` and `src/game/character/` is original code for this project. Published methods used: two-bone inverse kinematics, position-based dynamics with follow-the-leader tension correction for hair and cloth chains, trauma-style camera shake.
