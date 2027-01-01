// Chapter 2 in numbers. Everything that geometry, lamps, mechanics and story have to agree on. North is -Z. The assembly rule is the kit builder's (pipeline/kit_baori/assembly.py), told in JS.
const PI = Math.PI;
export const CX = 0, CZ = -185;
export const SIDE = { N: 0, W: PI / 2, S: PI, E: -PI / 2 }; // turn of a wall piece; fronts look at the pool
/** World [x, z] of a point on a wall: u metres to the right as you stand facing that wall, d metres out from the middle of the well. */
export const at = (s, u, d) => { const t = typeof s === 'number' ? s : SIDE[s], c = Math.cos(t), n = Math.sin(t); return [CX + u * c - d * n, CZ - u * n - d * c]; };
export const wallD = (i) => 30 - 2.5 * (i + 0.5); // front of the wall of tier i. The ledge on top of it (level i) is 2.5 m deep, 1.25 m where a flight of the tier above comes down
export const Y = (k) => -4 * k; // height of level k: 0 rim, 1..5 ledges, 6 floor
export const FLOOR = -24, POOL = { half: 7.1, level: -24.62, depth: 2.4, top: -4.55 };
// left to right as you face the wall. H 2.5, P 5, F 10 m: the flights of one tier stand over the gaps of the next, which makes the diamonds
export const ROWS = ['HFFFFFH', 'PFFFFP', 'HPFFFPH', 'FFFF', 'HFFFH', 'PFFP'], WING = [null, 'HF', 'F', 'PH', 'P', 'H'], LEN = { H: 2.5, P: 5, F: 10 };
export const TINT = [[1, 1, 1], [0.97, 0.97, 0.95], [0.90, 0.91, 0.88], [0.80, 0.83, 0.78], [0.66, 0.71, 0.62], [0.52, 0.58, 0.47]];
/** Every module of the walls: {tier, side, kind, u, d, y}. */
export const MODULES = (() => {
  const out = []; for (let i = 0; i < 6; i++) { const d = wallD(i), y = -4 * (i + 1); for (const s of ['N', 'W', 'S', 'E']) {
    const row = (str, from, dir) => { let c = from; for (const k of str) { const w = LEN[k]; out.push({ tier: i, side: s, kind: k, u: c + dir * w / 2, d, y }); c += dir * w; } };
    if (s === 'N' && i > 0) { row(WING[i], 12.5, 1); row(WING[i], -12.5, -1); } else row(ROWS[i], -(d - 1.25), 1);
  } } return out; })();
export const flights = (i, s) => MODULES.filter((m) => m.tier === i && m.side === s && m.kind === 'F');
// The pavilion stands at the foot of the north wall. Storeys at -24 (arcade), -20, -16, -12, -8, terrace at -4. Galleries at -12 and -8 run through to the back wall and join the ledges on both sides.
export const PAV = { x: 0, z: -203.5, half: 12, front: -201.0, back12: -208.75, back8: -211.25, storey: [-24, -20, -16, -12, -8, -4] };
/** The four fires. corner of a level; `twin` is the lamp of the floor its oil runs down to. */
export const PILLARS = [
  { id: 'sw', level: 1, pos: [-27.35, -4, -157.65], twin: [-10.4, -174.6], wall: 'W', arena: { x: -25.6, z: -159.4, y: -4, r: 11.5 } },
  { id: 'nw', level: 3, pos: [-22.35, -12, -207.35], twin: [-10.4, -195.4], wall: 'N', arena: { x: -21.4, z: -203.6, y: -12, r: 12 } },
  { id: 'se', level: 4, pos: [19.85, -16, -165.15], twin: [10.4, -174.6], wall: 'E', arena: { x: 18.4, z: -166.6, y: -16, r: 11.5 } },
  { id: 'ne', level: 6, pos: [10.4, -24, -195.4], twin: null, wall: 'S', arena: { x: 0, z: -185, y: -24, r: 14.2 } },
];
export const FLOOR_LAMPS = [[-10.4, -174.6], [-10.4, -195.4], [10.4, -174.6], [10.4, -195.4]];
export const START = [0, 0, -147.2], GATE = { z: -150.9 }, EXIT = [0, 0.3, -222.4];
/** What builders, mechanics and story share while the chapter is loaded. */
export const ctx = {};
