// Where she can go. Parapets, boulders and walls say it to the eye and stop most of it; this keeps her from hopping over a parapet and being lost behind the temple. Only the player is held, so a thrown
// vajra flies on over the edge. Same manner as the ring of an encounter: push back to the nearest allowed point, drop the speed that goes outwards, slide along.
export const R = [ // x0, x1, z0 (south), z1 (north)
  [-400, 400, 400, -223.6], [-8.3, 8.3, -223.0, -239.6], [-12.9, 12.9, -238.4, -252.9], [-10, 10, -252.3, -261], [-12.9, 12.9, -260.3, -266], [-3.2, 3.2, -265, -278.5], // avenue and gate
  [-36, 36, -276.9, -340.6], [-17.4, 17.4, -338.5, -358.8], [-8.6, 8.6, -357, -377.6], // court and halls, mandapa, forge
  [-37.4, 1.5, -339.6, -383.3], [-5, 5, -379, -388], [-8, 8, -386, -393], [-400, 400, -392, -900], // the rear court, its gate, the mountain
];
export class Rails {
  constructor(G) { this.G = G; this.inside = false; }
  update() {
    const P = this.G.player, p = P?.pos; if (!p || P.alive === false || this.G.cine?.playing) return; let bx = 0, bz = 0, bd = 1e9;
    for (const [x0, x1, z0, z1] of R) { const x = p.x < x0 ? x0 : p.x > x1 ? x1 : p.x, z = p.z > z0 ? z0 : p.z < z1 ? z1 : p.z, d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d === 0) { this.inside = true; return; } if (d < bd) { bd = d; bx = x; bz = z; } }
    if (!this.inside || bd > 9) { this.inside = false; return; } const l = Math.sqrt(bd), nx = (p.x - bx) / l, nz = (p.z - bz) / l, v = P.vel; p.x = bx; p.z = bz; if (v) { const o = v.x * nx + v.z * nz; if (o > 0) { v.x -= nx * o; v.z -= nz * o; } }
  }
}
