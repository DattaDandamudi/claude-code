// Chapter 3 in numbers. Everything that geometry, mechanics and story have to agree on. North is -Z. s = -1 is west, +1 is east.
export const AV = { // the processional stair: [front z, y at its foot]; each flight climbs 1.5 in 2.7 m
  flights: [[-222.0, 0], [-228.2, 1.5], [-230.9, 3], [-233.6, 4.5], [-236.3, 6], [-252.5, 7.5], [-255.2, 9], [-257.9, 10.5]],
  low: { y: 1.5, z0: -224.7, z1: -228.2, half: 9 }, terrace: { y: 7.5, z0: -239.0, z1: -252.5, half: 13.5 }, top: { y: 12.05, z0: -260.6, z1: -277.2, half: 13.5 },
  arena: { x: 0, y: 7.5, z: -245.7, r: 9.6 }, start: [0, 1.5, -226.2],
};
export const COURT = { y: 12.05, x: 20.9, z0: -277.2, z1: -339, arena: { shape: 'circle', x: 0, y: 12.05, z: -311, r: 17 } };
export const HALL = { y: 13.5, cols: [22.6, 28.6, 34.6], tiles: [25.6, 31.6], z0: -284, bays: 9, wall: 35.35, stairs: [1], drop: 6, part: -332, bell: [31.6, -334.9], stand: [31.6, -327.4], ceil: 19.2 };
export const bayZ = (k) => HALL.z0 - 3 - 6 * k; // centre of bay k
export const MANDAPA = { y: 13.5, x: 15, z0: -339.4, z1: -357.4, door: [0, -339.5], porchZ: -351.4 };
export const FORGE = { y: 13.5, x: 0, z: -367, face: -372.1, anvil: [1.35, -365.6], hearth: [-4.5, -367.2], stand: [1.5, -363.2] };
export const REAR = { y: 12.05, arena: { x: -24.5, y: 12.05, z: -362, r: 10.5 }, gate: [0, 12, -382] };
export const HAMMER = 4; // seconds between two strokes: the heartbeat of the chapter
/** What the builders, the stage and the story share while the chapter is loaded. */
export const ctx = {};
