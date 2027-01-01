// The single source of truth for where things are. North is -Z. Heights in metres.
// Everything walkable is described here; terrain, chapters, AI, camera and cinematics all read it.

export const ZONES = {
  ashram: { id: 'ashram', chapter: 1, x: 0, z: 0, r: 46, y: 0 },
  baori: { id: 'baori', chapter: 2, x: 0, z: -185, half: 30, rim: 38, y: 0, depth: 24, tiers: 6, tierDrop: 4, tierInset: 2.5, floorHalf: 15, poolHalf: 7 },
  temple: { id: 'temple', chapter: 3, x: 0, z: -325, halfX: 38, halfZ: 58, y: 12 },
  summit: { id: 'summit', chapter: 4, x: 0, z: -560, r: 40, y: 60 },
};

// Walkable corridors between pads: [x, y, z, halfWidth]
export const PATHS = {
  riverbed: [[0, 0, -40, 7], [-10, -1.5, -62, 9], [-18, -3, -84, 11], [2, -3, -108, 12], [10, -2, -126, 9], [0, 0, -148, 8]],
  avenue: [[0, 0, -221, 8], [0, 1.5, -234, 8], [0, 6, -250, 8], [0, 12, -268, 9]],
  windstair: [[0, 12, -381, 6], [14, 17, -400, 5], [22, 26, -430, 5], [4, 35, -456, 5], [-16, 44, -478, 5], [-8, 53, -502, 5], [0, 60, -524, 7]],
};

export const PEAKS = [ // Trikakud, "the three-horned"
  { x: -150, z: -690, h: 235, r: 190 }, { x: 5, z: -780, h: 300, r: 230 }, { x: 165, z: -700, h: 220, r: 185 },
];

// Temple plan, world coordinates. The courtyard is open sky; halls run along both sides; the forge is under the main shikhara.
export const TEMPLE = {
  gopuram: [0, 12, -271], courtyard: { x0: -20, x1: 20, z0: -283, z1: -335 }, hallWest: { x0: -36, x1: -22, z0: -283, z1: -340 }, hallEast: { x0: 22, x1: 36, z0: -283, z1: -340 },
  mahamandapa: { x0: -15, x1: 15, z0: -339, z1: -357, y: 13.5 }, forge: { x: 0, z: -367, half: 9, y: 13.5 }, northGate: [0, 12, -381], guardianArena: { x: 0, z: -311, r: 17 },
};

export const SUMMIT = { ringInner: 14, ringOuter: 32, mouthRadius: 36, mouths: 7, mouthAngles: [0, 1, 2, 3, 4, 5, 6].map((i) => -Math.PI * 0.5 + (i - 3) * (Math.PI * 1.55 / 6)), coilRadius: 58, sunAzimuth: Math.PI * 0.5 };

export const SPAWNS = {
  1: { pos: [0, 0, 34], yaw: Math.PI }, 2: { pos: [0, 0, -146], yaw: Math.PI }, 3: { pos: [0, 1.5, -226.2], yaw: Math.PI }, 4: { pos: [0, 12, -384], yaw: Math.PI },
  baoriFloor: { pos: [0, -24, -174], yaw: Math.PI }, templeCourt: { pos: [0, 12, -286], yaw: Math.PI }, forge: { pos: [0, 13.5, -358], yaw: Math.PI }, summit: { pos: [0, 60, -531], yaw: Math.PI },
}; // yaw: rotation about +Y of a model whose front is +Z, so PI faces north (-Z)

export const CHAPTER_BOUNDS = { 1: { z0: 60, z1: -146 }, 2: { z0: -146, z1: -224 }, 3: { z0: -224, z1: -383 }, 4: { z0: -383, z1: -620 } };
export const chapterAt = (z) => (z > -146 ? 1 : z > -224 ? 2 : z > -383 ? 3 : 4);

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const FALL = 16;

/** How strongly the designed ground overrides natural terrain at x,z. w is 1 on walkable ground and falls to 0 about 16 m outside it.
 *  Terrain height must be mix(natural, y, w). hole is true inside the stepwell opening: terrain has no surface there, the baori kit does. */
export function corridor(x, z, out = {}) {
  let wSum = 0, ySum = 0, wMax = 0, id = null, dist = 1e9;
  const add = (d, y, name) => { // d: signed distance outside the walkable edge
    const w = d <= 0 ? 1 : smooth(1 - d / FALL);
    if (d < dist) { dist = d; id = name; }
    if (w > 0) { const k = w * w * w * (d <= 0 ? 1 + Math.min(4, -d) : 1); wSum += k; ySum += k * y; if (w > wMax) wMax = w; }
  };
  const A = ZONES.ashram, B = ZONES.baori, T = ZONES.temple, S = ZONES.summit;
  add(Math.hypot(x - A.x, z - A.z) - A.r, A.y, 'ashram');
  add(Math.max(Math.abs(x - B.x), Math.abs(z - B.z)) - B.rim, B.y, 'baori');
  add(Math.max(Math.abs(x - T.x) - T.halfX, Math.abs(z - T.z) - T.halfZ), T.y, 'temple');
  add(Math.hypot(x - S.x, z - S.z) - S.r, S.y, 'summit');
  for (const name in PATHS) {
    const P = PATHS[name]; let bd = 1e9, by = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
      const t = clamp01(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - (a[3] + (b[3] - a[3]) * t);
      if (d < bd) { bd = d; by = a[1] + (b[1] - a[1]) * t; }
    }
    add(bd, by, name);
  }
  out.w = wMax; out.y = wSum > 0 ? ySum / wSum : 0; out.id = id; out.dist = dist;
  out.hole = Math.max(Math.abs(x - B.x), Math.abs(z - B.z)) < B.half;
  return out;
}
/** Point and heading at fraction u (0..1) of a path. */
export function pathPoint(name, u) {
  const P = PATHS[name]; let L = 0; const seg = [];
  for (let i = 0; i < P.length - 1; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]); seg.push(l); L += l; }
  let s = clamp01(u) * L, i = 0; while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
  const t = s / seg[i], a = P[i], b = P[i + 1];
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), half: a[3] + (b[3] - a[3]) * t };
}
