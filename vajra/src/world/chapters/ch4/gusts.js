// The wind on the stair, and the bells that announce it. A gust is never a surprise: the bells of the next rope start to ring, dust comes streaming over the edge it will come from, and a second and a half later it is here.
// In the lee of anything solid it does nothing. On open stone it carries her sideways; with the guard up she leans into it and gives little ground.
//   ropes: a line across the stair with five bells and strips of red cloth, where a windy stretch begins       zones: stretches of the stair      on(b)   calm the wind for good (after the release it only plays)
// Emits ch4:gust {zone, stage:'warn'|'blow'|'over', dir}
import * as THREE from 'three';
import { LEG, at, ctx } from './plan.js';
import { rgb } from './kit.js';

const V3 = THREE.Vector3, _a = new V3(), _b = new V3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _s = new V3(1, 1, 1);
const FROM_WEST = [0.92, 0.39]; // where the mood's wind goes: to the east and a little back down the stair
export const ZONES4 = [
  { id: 'slope', leg: 1, s0: 1.5, s1: 25.5, dir: FROM_WEST, v: 2.0, rest: [5.5, 8.5], warn: 1.7, blow: 1.5 },
  { id: 'crest', leg: 4, s0: 3.2, s1: 22.5, dir: FROM_WEST, v: 3.9, rest: [3.6, 5.4], warn: 1.6, blow: 1.9 },
  { id: 'last', leg: 5, s0: 3.2, s1: 18.0, dir: FROM_WEST, v: 2.9, rest: [4.2, 6.6], warn: 1.6, blow: 1.6 },
];
/** leg, s, half span, height of the floor there, height of the rope, zone */
const ROPES = [[1, 2.2, 4.1, 17.72, 4.5, 0], [4, 2.5, 4.5, 45.08, 4.6, 1], [4, 15.9, 4.0, 50.95, 4.5, 1], [5, 2.6, 4.1, 53.93, 4.5, 2]];
const SWAY = { amp: 0.17, freq: 2.3, flutter: 0.03, stiff: 1.3, height: -0.62 };

export class Gusts {
  constructor(G) { this.G = G; this.bells = []; this.live = true; this.zone = null; this.t = 3; this.stage = 'rest'; this.k = 0; this.puffT = 0; this.ringT = 0; this.rng = G.rng?.fork ? G.rng.fork(440) : Math.random; }
  // ------------------------------------------------------------------------------------------------ ropes
  build(K) {
    const W = K.W, strips = [], ropes = []; for (const [i, s, w, y, h, z] of ROPES) {
      const [ax, az] = at(i, s, -w), [bx, bz] = at(i, s, w), A = new V3(ax, y + h, az), B = new V3(bx, y + h, bz), F = LEG[i], sag = 0.62, p = (u) => new V3().lerpVectors(A, B, u).setY(A.y - sag * 4 * u * (1 - u));
      for (const u of [-1, 1]) { const [x, zz] = at(i, s, u * (w + 0.06)), g = Math.min(y, K.y(x, zz)) - 0.3; K.p('pillar_turned', x, g, zz, F.yaw + u * 0.06, { scale: [0.46, (y + h + 0.35 - g) / 4.5, 0.46], tint: K.tone(0.06, [0.60, 0.62, 0.68]) }); } // the posts are old temple pillars, split lengthwise
      ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map(p)), 24, 0.017, 5));
      for (let k = 0; k < 5; k++) { const q = p((k + 1) / 6), b = { h: W.place('kit_ashram/bell_hang_a', { pos: [q.x, q.y, q.z], scale: [1, 0.78, 1], rotY: F.yaw + k, dynamic: true, collide: false, tint: [1, 1, 1] }), pin: q, zone: z, ax: 0, az: 0, vx: 0, vz: 0, ph: k * 1.7 + i, rest: 0 }; this.bells.push(b); }
      for (let k = 0; k < 26; k++) { const u = (k + 0.5 + (K.r() - 0.5) * 0.7) / 26, q = p(u); if ([1, 2, 3, 4, 5].some((v) => Math.abs(u - v / 6) < 0.022)) continue; strips.push({ q, yaw: F.yaw + (K.r() - 0.5) * 0.7, l: 0.6 + K.r() * 0.75, w: 0.7 + K.r() * 0.7, c: K.r() }); }
    }
    const pos = [], idx = []; for (const g of ropes) { const o = pos.length / 3; pos.push(...g.attributes.position.array); for (const v of g.index.array) idx.push(v + o); } const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); rg.setIndex(idx); rg.computeVertexNormals();
    K.mesh(rg, this.G.mat?.get?.('cloth_cotton', { use: 'ch4rope', color: rgb(0.34, 0.27, 0.20), side: THREE.DoubleSide }) || new THREE.MeshStandardMaterial({ color: 0x4a3a2a }), { name: 'ch4 bell ropes', rt: false });
    // strips of cloth tied on by everybody who ever turned back here
    const g = new THREE.PlaneGeometry(0.15, 0.62, 2, 7); g.translate(0, -0.31, 0); for (let i = 0, P = g.attributes.position; i < P.count; i++) P.setZ(i, 0.018 * Math.sin(P.getX(i) * 30 + P.getY(i) * 7)); g.computeVertexNormals();
    const m = this.G.mat?.get?.('cloth_cotton', { use: 'ch4strip', side: THREE.DoubleSide, sway: SWAY, unique: true }) || new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), I = new THREE.InstancedMesh(g, m, strips.length), c = new THREE.Color(); strips.forEach((t, i) => { _q.setFromAxisAngle(new V3(0, 1, 0), t.yaw); I.setMatrixAt(i, _m.compose(t.q, _q, _s.set(t.w, t.l, 1))); const v = 0.55 + 0.5 * ((t.c * 7) % 1); t.c < 0.62 ? c.setRGB(0.62 * v, 0.045 * v, 0.035 * v) : t.c < 0.82 ? c.setRGB(0.85 * v, 0.34 * v, 0.06 * v) : c.setRGB(0.8 * v, 0.76 * v, 0.68 * v); I.setColorAt(i, c); }); _s.set(1, 1, 1);
    I.name = 'ch4 cloth strips'; I.castShadow = true; I.receiveShadow = true; I.userData.noRT = true; I.frustumCulled = true; I.computeBoundingSphere(); K.W.add(I);
  }
  on(b) { this.live = b; if (!b) { this.stage = 'rest'; this.k = 0; } }
  // ------------------------------------------------------------------------------------------------ the gust
  _where(p) { for (const Z of ZONES4) { const F = LEG[Z.leg], dx = p.x - F.o[0], dz = p.z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = dx * F.r[0] + dz * F.r[1]; if (s > Z.s0 && s < Z.s1 && Math.abs(u) < 9) return Z; } return null; }
  /** With the clock of the game: this moves her. */
  fixed(h) {
    const G = this.G, P = G.player, p = P?.pos; if (!p || !this.live || G.chapter !== 4 || G.cine?.playing) { this.k = 0; return; } const Z = this._where(p); this.t -= h;
    if (this.stage === 'rest') { this.k = 0; if (!Z) { this.t = Math.max(this.t, 1.2); return; } if (this.t <= 0 && P.control !== false) this._warn(Z); return; }
    const z = this.zone; if (this.stage === 'warn') { if (this.t <= 0) this._blow(z); return; }
    const u = 1 - this.t / z.blow; if (this.t <= 0) { this.stage = 'rest'; this.t = z.rest[0] + (z.rest[1] - z.rest[0]) * this.rng(); this.k = 0; G.events?.emit('ch4:gust', { zone: z.id, stage: 'over' }); return; }
    this.k = Math.min(1, u * 6) * Math.min(1, (1 - u) * 2.6); if (!Z || P.alive === false) return; if ((this.leeT = (this.leeT || 0) - h) <= 0) { this.leeT = 0.08; this.lee = this.sheltered(p); } if (this.lee) return;
    const D = G.settings?.get?.('gameplay.difficulty'), hard = D === 'katha' ? 0.6 : D === 'tapas' ? 1.2 : 1, lean = P.guarding || P.state === 'guard' ? 0.25 : P.onGround === false ? 1.25 : P.state === 'dodge' || P.state === 'roll' ? 0.6 : 1, v = z.v * this.k * hard * lean * h; p.x += z.dir[0] * v; p.z += z.dir[1] * v;
  }
  /** Is there stone between her and the wind? */
  sheltered(p) { const Ph = this.G.physics, d = this.zone.dir; if (!Ph?.blocked) return false; for (const y of [0.75, 1.15]) { _a.set(p.x, p.y + y, p.z); _b.set(p.x - d[0] * 3.4, p.y + y + 0.25, p.z - d[1] * 3.4); if (!Ph.blocked(_a, _b)) return false; } return true; }
  _warn(z) {
    const G = this.G; this.zone = z; this.stage = 'warn'; this.t = z.warn; this.ringT = 0; this.lee = false; this.leeT = 0; for (const b of this.bells) if (ZONES4[b.zone] === z) { b.rest = 0.05 + this.rng() * 0.8; b.vx += (this.rng() - 0.3) * 1.6; b.vz += (this.rng() - 0.5) * 1.6; }
    const p = G.player.pos; this._play('gust', _a.set(p.x - z.dir[0] * 9, p.y + 1, p.z - z.dir[1] * 9), 0.55, 0.82); G.events?.emit('ch4:gust', { zone: z.id, stage: 'warn', dir: z.dir });
  }
  _blow(z) {
    const G = this.G, p = G.player.pos; this.stage = 'blow'; this.t = z.blow; this._play('gust', _a.set(p.x - z.dir[0] * 3, p.y + 1, p.z - z.dir[1] * 3), 0.5 + z.v * 0.12, 1.0); try { G.weather?.gust?.({ pos: new V3(p.x - z.dir[0] * 12, p.y, p.z - z.dir[1] * 12), dir: new V3(z.dir[0], 0, z.dir[1]), strength: 0.6 + z.v * 0.2, dur: z.blow }); } catch { /* no weather */ }
    G.events?.emit('shake', { amp: 0.05 * z.v, freq: 7, dur: z.blow * 0.8 }); G.events?.emit('ch4:gust', { zone: z.id, stage: 'blow', dir: z.dir });
  }
  _play(id, pos, gain, rate) { this.G.audio?.play?.(id, { pos: pos.clone(), gain, rate }); }
  // ------------------------------------------------------------------------------------------------ what one sees and hears of it
  update(dt) {
    if (!(dt > 0)) return; const G = this.G, wx = G.render?.env?.state?.wind, cam = G.camera?.position, z = this.zone, busy = this.stage !== 'rest' && z; const w0 = wx ? Math.min(9, Math.hypot(wx[0], wx[2])) : 3;
    for (const b of this.bells) {
      const far = cam ? cam.distanceToSquared(b.pin) : 0, near = far < 400, o = b.h.object; if (o && near !== b.near) { b.near = near; o.traverse((q) => { if (q.isMesh) q.castShadow = near; }); } // a bell's shadow is the size of a hand: past twenty metres nobody finds it, and there are forty-five of them
      if (far > 2500) continue; const mine = busy && ZONES4[b.zone] === z, air = (mine ? (this.stage === 'warn' ? 1.6 : 1.2 + 5 * this.k) : 0) + w0 * 0.14 * (1 + 0.8 * Math.sin(G.time.t * 0.9 + b.ph) * Math.sin(G.time.t * 0.37 + b.ph * 2)), dx = FROM_WEST[0] * air, dz = FROM_WEST[1] * air, n = Math.ceil(dt * 90), h = dt / n;
      for (let i = 0; i < n; i++) { b.vx += (dz * 1.7 - Math.sin(b.ax) * 10.2 - b.vx * 1.15) * h; b.vz += (-dx * 1.7 - Math.sin(b.az) * 10.2 - b.vz * 1.15) * h; b.ax += b.vx * h; b.az += b.vz * h; } b.ax = Math.max(-1.25, Math.min(1.25, b.ax)); b.az = Math.max(-1.25, Math.min(1.25, b.az));
      if (o) { _e.set(b.ax, 0, b.az, 'XZY'); o.quaternion.setFromEuler(_e); } if (mine && (b.rest -= dt) <= 0) { b.rest = this.stage === 'warn' ? 0.34 + this.rng() * 0.55 : 0.5 + this.rng() * 0.6; this._play('bell_small', b.pin, this.stage === 'warn' ? 0.55 : 0.34, 0.9 + ((b.ph * 7) % 1) * 0.5); }
    }
    if (!busy || (this.puffT -= dt) > 0) return; this.puffT = 0.055; const F = G.render?.fog, p = G.player?.pos; if (!F?.puff || !p) return; // dust comes over the windward edge, then past her, then out into the air
    const r = this.rng, warn = this.stage === 'warn', k = warn ? 0.35 + 0.65 * (1 - this.t / z.warn) : this.k, c = [-z.dir[1], z.dir[0]], off = (r() - 0.5) * 15, back = warn ? 9 - 4 * r() : 7 - 5 * r(), x = p.x - z.dir[0] * back + c[0] * off, y0 = p.z - z.dir[1] * back + c[1] * off, v = (warn ? 4 : 9) * (0.8 + 0.5 * r());
    F.puff({ pos: [x, p.y + 0.15 + r() * (warn ? 0.9 : 1.9), y0], vel: [z.dir[0] * v, 0.35, z.dir[1] * v], radius: 0.45 + 0.5 * r(), density: 0.20 * k, life: 1.5, grow: 1.5, color: [0.80, 0.78, 0.82] }); if (r() < 0.3) G.fx?.burst?.('dust_slide', { pos: _a.set(x, p.y + 0.1, y0), dir: _b.set(z.dir[0], 0.06, z.dir[1]), scale: 1.1 });
  }
}
void ctx;
