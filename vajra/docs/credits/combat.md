# combat, vajra, astra

No third-party code, models, textures or sounds are included in `src/game/combat.js`, `src/game/vajra.js`, `src/game/astra.js` or `tools/tests/combat*.mjs`.

- Segment-to-segment distance follows the standard closed form in C. Ericson, *Real-Time Collision Detection* (2005), written from the mathematics.
- Ray against capsule is the usual quadratic, as popularised by Inigo Quilez (iquilezles.org, MIT for code samples); rewritten here with end caps and an inside test.
- The stand-in weapon (used only until `assets/models/vajra.glb` loads) is generated in code.
