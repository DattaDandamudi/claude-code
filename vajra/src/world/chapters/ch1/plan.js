// Chapter 1 on paper: where everything stands. North is -Z, +X is east. The sun hangs 7 degrees over the west, so whatever should glow has the west open behind it.
export const PI = Math.PI;
export const ctx = { G: null, stage: null, live: [], rest: [], near: [], fish: [] };

// ------------------------------------------------------------------ the ashram
export const FIRE = { x: 0, z: 0 };
/** Where he was burned: outside the swept floor, left of the way in. Never in the altar: the yajna fire takes ghee and grain, not the dead. mark: where she kneels; from there the seat, the pyre and the altar behind it lie as the cutscene needs them. yaw: the long side of the bed. */
export const PYRE = { x: -3.6, z: 9.2, yaw: -0.42, top: 0.27 };
/** The banyan is set back from the fire; its open side (+Z of the model) looks at the fire. */
export const BAN = { x: -18, z: -7, yaw: 1.2 };
/** From the banyan's own axes to the world. */
export const inTree = (lx, lz) => { const c = Math.cos(BAN.yaw), s = Math.sin(BAN.yaw); return [BAN.x + lx * c + lz * s, BAN.z - lx * s + lz * c]; };
export const SEAT = { at: inTree(0, 6.35), yaw: BAN.yaw };
/** From the pyre's own axes to the world: -Z turned so that the seat lies as far to the left of it as it does of the altar. */
PYRE.turn = Math.atan2(SEAT.at[0] - PYRE.x, SEAT.at[1] - PYRE.z) - Math.atan2(SEAT.at[0], SEAT.at[1]);
export const byPyre = (lx, lz) => { const c = Math.cos(PYRE.turn), s = Math.sin(PYRE.turn); return [PYRE.x + lx * c + lz * s, PYRE.z - lx * s + lz * c]; };
PYRE.mark = byPyre(0.34, 1.52);
/** Bells on ropes from real limbs: limb = underside height, k = size. Near and low, then further, then among the roots. */
export const BELLS = [
  { at: inTree(5.5, 13.5), limb: 7.55, k: 1.7 },
  { at: inTree(10.1, 5.2), limb: 8.45, k: 1.85 },
  { at: inTree(14.6, 2.6), limb: 7.5, k: 1.5 },
];
export const THROW = { x: 1.6, z: -4.6, yaw: -2.3 };                     // where she stands to throw: from here every bell hangs against the haze, not the trunk
export const FIELD = { x: 17, z: -14, r: 9.5 };                          // the dead garden
export const ARENA = { x: 11.5, y: 0, z: -12.5, r: 14.5 };               // the field and the trodden ground before it
export const GATE = { x: 0, z: -38.6, lamp: [1.4, 2.02, -38.4] };
export const RING = 40;                                                  // thorn hedge round the clearing
export const START = { pos: [0, 0, 34], yaw: PI };

// ------------------------------------------------------------------ the dead Sarasvati: what the banks leave open. [x, z, height of the bank above the bed]
export const WEST = [[-5.2, -38.4, 0.5], [-6.6, -42, 1.7], [-9.2, -47.5, 2.9], [-14.5, -55, 3.7], [-21, -63, 3.9], [-27.5, -72, 2.9], [-32, -83, 2.0], [-32.5, -94, 1.8], [-27.5, -106, 1.9], [-18.5, -115.5, 2.3], [-8.5, -122.5, 2.9], [-3.8, -129.5, 2.7], [-6.2, -137, 1.9], [-9.5, -143.5, 1.2], [-12, -149, 0.8]];
export const EAST = [[5.4, -38.4, 0.5], [6.2, -42, 1.5], [5.2, -48, 2.5], [1.5, -55.5, 3.3], [-2, -62.5, 3.7], [-1.8, -69.5, 3.1], [4.2, -76.5, 2.3], [13, -83, 2.0], [21, -92, 1.8], [25, -104, 1.8], [24.5, -115, 2.0], [21.6, -125.5, 2.4], [15.5, -134, 2.2], [12, -141, 1.3], [13.5, -149, 0.8]];
export const REVEAL = { pos: [-15.5, -3, -79], r: 9 };
export const BOAT = { x: -21.5, z: -100.5, yaw: 0.34 };                  // from the bend it lies left of the mountain and points at it
export const POOL = { x: -24.4, z: -84.6, r: 5 };
export const A1 = { x: -3, y: -3, z: -101, r: 13 };
export const NICHE = { x: -3.6, z: -115.4, yaw: 2.3 };                   // the wayside lamp
export const A2 = { x: 9.6, y: -2.4, z: -122.4, r: 10.6 };
export const LAMPS = { pos: [3.6, 0, -135.5], r: 7 };
export const END = { z: -144 };
/** Where she may be at all: the clearing and the river between its banks. A last resort behind hedge and bank, never the thing that stops her first. */
export const inside = (x, z) => { if (Math.hypot(x, z) < RING + 0.4) return true; if (z > -38.4) return false; const at = (L) => { for (let i = 1; i < L.length; i++) if (z >= L[i][1]) { const a = L[i - 1], b = L[i], t = (z - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; } return L[L.length - 1][0]; }; return x > at(WEST) - 1.6 && x < at(EAST) + 1.6; };

/** Clearer air than the mood's own, so that the far side of the clearing and the far bank keep their own colours. The river has the same sun a quarter of an hour later. */
export const AIR = { fogDensity: 0.0016, haze: 0.24 }, RIVER_AIR = { ...AIR, fogDensity: 0.0013, haze: 0.24, sunDir: { azimuth: 264, elevation: 4.6 }, sunColor: { kelvin: 2850 }, sunIntensity: 6.2 };
