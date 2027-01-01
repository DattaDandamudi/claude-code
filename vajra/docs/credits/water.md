# Credits: water

Files: `src/world/water.js`, `src/world/rivers.js`, `src/render/passes/water.js`.

## Third-party assets

None. No texture, model or data file ships for water. The foam, strand, noise and crust textures, the wave tile and the caustics are drawn on the GPU at start-up or per frame; the lotus, lily pads and leaf boats are built from code.

## River courses

The seven plan lines in `src/world/rivers.js` are least-cost paths computed for this project on the game's own terrain and baked as numbers.

## Techniques

Written for this project from published ideas. No code was copied.

- Ripples: explicit finite-difference wave equation on a grid, as in M. Müller-Fischer, "Fast Water Simulation for Games Using Height Fields" (GDC 2008).
- Flowing surfaces: two-phase flow mapping, as described by A. Vlachos, "Water Flow in Portal 2" (SIGGRAPH 2010 courses).
- Caustics: a grid displaced by the refracted light and weighted by the change of cell area, as in E. Wallace's WebGL Water write-up (2011).
- Deep-water dispersion relations: J. Tessendorf, "Simulating Ocean Water" (SIGGRAPH course notes).
- Absorption: Beer-Lambert law; coefficients were chosen by eye, starting from clear-water values.
