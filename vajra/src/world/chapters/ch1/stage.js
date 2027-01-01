// What changes: three bells on long ropes, the fire, the pyre and the bone in its ash, the lamp at the gate, the lamp by the road, and the shape on the mountain.
// One object, G.ch1. Geometry and story both go through it, and set({...}) puts it where a checkpoint needs it.
import * as THREE from 'three';
import { FIRE, PYRE, SEAT, BELLS, GATE, NICHE, END, inside, ctx } from './plan.js';
import { Bar } from '../bar.js';
import { createDistantCoil } from '../../../game/boss/vritra/distant.js';
import { MeshoptSimplifier as SIMP } from '../../../../vendor/three/addons/libs/meshopt_simplifier.module.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(), _p = new V3(), DROP = 2.62, MOUTH = 2.8;

/** The same vertices with fewer triangles, for a figure on the other side of a clearing. Swapped by update(). */
async function lean(list, root, keep, r, shadow = 1e9) {
  await SIMP.ready; root.traverse((o) => { const g = o.isMesh && o.geometry, p = g?.attributes?.position; if (!p || !g.index || g.index.count < 6000) return; const P = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { P[i * 3] = p.getX(i); P[i * 3 + 1] = p.getY(i); P[i * 3 + 2] = p.getZ(i); }
    const [ix] = SIMP.simplify(Uint32Array.from(g.index.array), P, 3, Math.round(g.index.count / 3 * keep) * 3, 0.02), f = new THREE.BufferGeometry(); for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); f.setIndex(new THREE.BufferAttribute(p.count > 65535 ? ix : Uint16Array.from(ix), 1)); f.boundingBox = g.boundingBox; f.boundingSphere = g.boundingSphere; list.push({ o, g, f, r, root, shadow, cast: o.castShadow }); });
}

export class Stage {
  constructor(G) { this.G = G; this.bells = []; this.t = 0; this.tweens = []; this.lit = { gate: false, niche: false }; this.k = 0.35; this.want = 0.35; this.live = false; this.glow = 1; this.lean = []; this.bars = { gate: new Bar(G, { id: 'ch1-gate', z: GATE.z, w: 14, chapter: 1 }), end: new Bar(G, { id: 'ch1-end', z: END.z + 3.2, y: -0.8, w: 34, chapter: 1 }) }; }
  build(K) {
    const W = K.W, G = this.G;
    BELLS.forEach((b, i) => { const [x, z] = b.at, y = K.y(x, z) + b.limb + 0.05, B = { i, k: b.k, pin: new V3(x, y, z), rung: false, ax: 0, az: 0, vx: 0, vz: 0, ph: i * 2.1, h: W.place('kit_ashram/bell_hang_c', { pos: [x, y, z], scale: b.k, rotY: i * 1.3, dynamic: true, collide: false, tint: [1, 1, 1] }) }; B.pos = new V3(x, y - MOUTH * b.k - 0.1, z); this.bells.push(B); });
    const F = (this.F = new V3(FIRE.x, K.y(FIRE.x, FIRE.z), FIRE.z)); this.fireAt = F.clone().setY(F.y + 0.78); this.light = W.light({ type: 'fire', pos: [F.x, F.y + 1.3, F.z], intensity: 14, radius: 22, size: 0.7, flame: false, priority: 2, shadow: true });
    const A = (this.boneAt = new V3(PYRE.x, (ctx.pyreY ?? K.y(PYRE.x, PYRE.z) + PYRE.top) + 0.055, PYRE.z)); this.ashLight = W.light({ type: 'fire', pos: [A.x, A.y + 0.28, A.z], intensity: 2.4, radius: 5.5, size: 0.5, flame: false, glow: 0, priority: 1.3, color: [1, 0.36, 0.11] }); this.ember1 = this.ember0 = 0.5;
    this.keep = { id: 'ch1-keep', fixedUpdate: (h) => this._keep(h) };
    this.gate = W.light({ type: 'diya', pos: GATE.lamp, intensity: 5, radius: 12, size: 0.085, priority: 1.4, on: false }); K.p('kit_temple/diya', GATE.lamp[0], GATE.lamp[2], 0.4, { y: GATE.lamp[1] - 0.14 - K.y(GATE.lamp[0], GATE.lamp[2]), scale: 2.6, tint: [1, 1, 1], collide: false });
    { const p = this.seatAt(), c = Math.cos(SEAT.yaw), q = Math.sin(SEAT.yaw); this.seatLight = W.light({ type: 'point', pos: [p.x + q * 1.15, p.y + 0.55, p.z + c * 1.15], color: [1, 0.50, 0.19], intensity: 1.5, radius: 6.5, size: 0.5, flicker: 0.25, glow: 0, flame: false, priority: 1.3 }); } // the warmth he still gives off, from the front: a lamp inside him would only bleach his beard
    const ny = K.y(NICHE.x, NICHE.z); this.nicheAt = new V3(NICHE.x, ny + 0.95, NICHE.z); this.niche = W.light({ type: 'diya', pos: [NICHE.x, ny + 1.02, NICHE.z], intensity: 3.2, radius: 10, size: 0.12, priority: 1.3, on: false });
  }
  /** The bone as it lies in the ash of the pyre, before it is hers: the same model the weapon uses. */
  async prop() {
    const G = this.G, g = (this.bone = new THREE.Group()); g.position.copy(this.boneAt); g.rotation.set(0.10, 0.5 + PYRE.turn, 1.47, 'YXZ'); G.world.add(g); try { const m = G.assets?.model?.('vajra'); const take = (r) => { if (g.children.length) return; let a = null; r?.traverse?.((c) => { if (!a && c !== r && (c.name === 'asthi' || c.userData?.name === 'asthi')) a = c; }); if (!a) return; const q = a.clone(true); q.visible = true; q.position.set(0, 0, 0); q.traverse((c) => { c.visible = true; if (c.isMesh) { c.castShadow = c.receiveShadow = true; c.layers?.set?.(0); } }); g.add(q); }; take(m); m?.then?.(() => take(m)); await (m?.ready || null); take(m); await lean(this.lean, g, 0.12, 9, 16); } catch (e) { console.warn('[ch1] bone', e.message); }
  }
  // ---------------------------------------------------------------- with the chapter
  enter() {
    const G = this.G, E = G.events, C = G.combat, fx = G.fx; if (this.live) return; this.live = true; this.offs = []; for (const k in this.bars) this.bars[k].enter();
    if (!this.coil && !G.params?.has?.('nocoil')) try { this.coil = G.coil ||= createDistantCoil(G, { radius: 7.5, speed: 0 }); } catch (e) { console.warn('[ch1] coil', e.message); } if (this.coil) { this.coil.visible = !(G.chapter > 3); this.coil.speed = this.moving ? 1.3 : 0; }
    for (const B of this.bells) if (C?.register && !B.d) B.d = C.register({ id: 'ch1.bell.' + B.i, team: 'prop', pos: B.pos, radius: 0.34 * B.k + 0.12, height: 0.62 * B.k + 0.2, hp: Infinity, maxHp: Infinity, alive: true, noTarget: true, vajra: 'bounce', surface: 'bronze', takeHit: (h) => this.struck(B, h) });
    if (C?.register && ctx.frame) { const f = ctx.frame, y = G.world.terrain?.heightAt?.(f.x, f.z) || 0; this.jingle = C.register({ id: 'ch1.frame', team: 'prop', pos: new V3(f.x, y + 1.5, f.z), radius: 1.0, height: 1.0, hp: Infinity, maxHp: Infinity, alive: true, noTarget: true, vajra: 'through', surface: 'bronze', takeHit: () => { if (this.t - (this.jt || -9) < 0.4) return {}; this.jt = this.t; for (let i = 0; i < 4; i++) this.after(i * 0.09, () => this.play('bell_small', [f.x, y + 1.9, f.z], 0.45, 1.1 + i * 0.13)); return {}; } }); }
    this.offs.push(E?.on?.('diya:lit', (e) => { if (e.handle === this.gate) this.gateLit(); if (e.handle === this.niche) this.lit.niche = true; }));
    if (!G.systems.includes(this.keep)) G.systems.push(this.keep);
    const at = (id, p, o) => { const h = fx?.attach?.(id, p, o); if (h) this.fx.push(h); return h; }; this.fx = []; this.cinders = at('ember_drift', this.boneAt, { scale: 0.5 }); this.flame = at('yajna_fire', this.fireAt, { scale: 0.72 }); this.smoke = at('smoke_soft', this.fireAt.clone().setY(this.fireAt.y + 0.5), { scale: 0.8 }); this.embers = at('ember_drift', this.fireAt, { scale: 1 }); this.body = at('ember_body', this.sit || (this.sit = this.seatAt()), { height: 1.15, radius: 0.34, rate: 0.3, light: false }); this._burn();
  }
  seatAt() { return new V3(SEAT.at[0], (this.G.world.terrain?.heightAt?.(...SEAT.at) ?? 0) + 0.52, SEAT.at[1]); }
  /** Dadhichi as the fire left him in the air above his seat: cinders, and light moving under them as if he still breathed. */
  async rishi() {
    const G = this.G, g = await G.world.spawn('kit_statues/rishi_seated_embers').catch(() => null); if (!g) return; g.position.copy(this.sit || (this.sit = this.seatAt())); g.rotation.y = SEAT.yaw; const u = (this.ember = { uEmber: { value: 1 }, uSeat: { value: this.sit.y } });
    g.traverse((o) => { if (!o.isMesh) return; const src = o.material, m = src.clone(); m.name = 'ch1 dadhichi'; m.color.setRGB(0.16, 0.13, 0.12); G.mat?.patch?.(m, { ...(src.userData?.vj || {}), dust: 0, detail: 0.1 }); const base = m.onBeforeCompile, key = m.customProgramCacheKey; m.customProgramCacheKey = () => key.call(m) + '|dadhichi';
      m.onBeforeCompile = (s, r) => { base.call(m, s, r); Object.assign(s.uniforms, u); const a = 'vec3 em = emissive * uMK.w;'; if (!s.fragmentShader.includes(a)) { console.warn('[ch1] ember anchor missing'); return; }
        s.fragmentShader = s.fragmentShader.replace('void main() {', () => 'uniform float uEmber, uSeat;\nvoid main() {').replace(a, () => `${a} { vec3 q = vRel + uCamPos; vec2 a1 = vec2(q.x + q.z * 0.7, q.y) , b1 = vec2(q.z - q.x * 0.7, q.y); float n = texture2D(tNoise, a1 * 0.55 + 0.13).r * 0.55 + texture2D(tNoise, b1 * 1.9 + 0.37).g * 0.45, w = texture2D(tNoise, vec2(q.x + q.z, q.y * 0.55 - uTime * 0.035) * 0.55).b, c = 1.0 - smoothstep(0.0, 0.016, abs(n - 0.5)), low = smoothstep(0.0, 0.22, q.y - uSeat), breath = 0.62 + 0.38 * sin(uTime * 0.9 - q.y * 2.2), rim = pow(1.0 - saturate(dot(normalize(vNw), V)), 2.4);
          float hot = c * (0.10 + 1.5 * smoothstep(0.42, 0.70, w)) * breath + smoothstep(0.58, 0.82, w) * 0.10 * breath; em += uEmber * low * (vec3(1.9, 0.36, 0.04) * hot + vec3(0.72, 0.22, 0.05) * rim * (0.35 + 0.65 * w)); }`); }; o.material = m; });
    G.world.add(g, 1); this.body3d = g; await lean(this.lean, g, 0.16, 14).catch(() => 0); }
  /** Nobody steps on the pyre, and nobody stands in the old man's lap or lands on his head: two places that push her out, gently, from whatever side she comes. Only her. */
  _keep(h) { const G = this.G, P = G.player, p = P?.pos; if (!p || P.alive === false || G.chapter !== 1 || G.cine?.playing) return; for (const [x, z, r, top] of [[PYRE.x, PYRE.z, 1.12, 0.8], [SEAT.at[0], SEAT.at[1], 1.05, 2.3]]) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d >= r || p.y > (this.F?.y || 0) + top) continue; const k = Math.min(r - d, 9 * h) / (d || 1), ux = d ? dx : 1, uz = d ? dz : 0; p.x += ux * k; p.z += uz * k; if (P.vel) { const v = (P.vel.x * ux + P.vel.z * uz) / (d * d || 1); if (v < 0) { P.vel.x -= v * ux; P.vel.z -= v * uz; } } } }
  leave() { if (!this.live) return; this.live = false; { const i = this.G.systems.indexOf(this.keep); if (i >= 0) this.G.systems.splice(i, 1); } for (const k in this.bars) this.bars[k].leave(); for (const f of this.offs || []) f?.(); for (const h of this.fx || []) try { h.stop?.(0.5); } catch { /* gone */ } this.fx = []; for (const B of this.bells) if (B.d) { this.G.combat?.unregister?.(B.d); B.d = null; } if (this.jingle) this.G.combat?.unregister?.(this.jingle); this.jingle = null; }
  /** The chapter is being taken down. What was swapped out for the distance is in no scene, so nobody else would free it. */
  dispose() { this.leave(); for (const q of this.lean) (q.o.geometry === q.f ? q.g : q.f).dispose(); this.lean.length = 0; this.coil = this.bone = this.body3d = null; }
  // ---------------------------------------------------------------- bells
  struck(B, hit) { const d = hit?.dir || { x: 0, z: -1 }; B.vx += (d.z || 0) * 1.5; B.vz -= (d.x || 0) * 1.5; if (B.rung) { this.play('bell_small', B.pos, 0.7, 0.8); return {}; } this.ring(B.i); return {}; }
  ring(i) { const B = this.bells[i]; if (!B || B.rung) return; B.rung = true; this.play('bell_large', B.pos, 0.95, 1.5 - i * 0.14); this.G.fx?.burst?.('bell_ring_wave', { pos: B.pos.clone().setY(B.pos.y + 0.5), scale: 0.9 }); this.G.events?.emit('ch1:bell', { bell: i, n: this.rung() }); }
  rung() { return this.bells.filter((b) => b.rung).length; }
  // ---------------------------------------------------------------- fire
  /** 0 embers, 0.25 somebody's supper, 1 Agni himself. */
  fire(k, sec = 2.5) { this.want = k; this.rate = sec > 0 ? Math.abs(k - this.k) / sec : 1e9; if (!(sec > 0)) { this.k = k; this._burn(); } }
  /** What is left of the pyre: 0.5 as she finds it, 1 when a hand stirs it, 0.3 afterwards, 0 cold (the epilogue). */
  ash(k, sec = 2) { if (!(k > 0)) this.cinders?.stop?.(0); this.ember1 = k; this.emberRate = sec > 0 ? Math.abs(k - this.ember0) / sec : 1e9; if (!(sec > 0)) this.ember0 = k; }
  _burn() { const k = this.k, f = this.far || 0; this.light?.set?.({ intensity: 7 + 28 * k, radius: 17 + 12 * k }); this.flame?.set?.({ scale: (0.72 + 0.52 * k) * (1 + 0.55 * f), height: (0.95 + 0.9 * k) * (1 + 1.0 * f) }); } // f: from across the clearing it burns higher, a thing to walk to
  gateLit() { if (this.lit.gate) return; this.lit.gate = true; this.G.events?.emit('ch1:gate', {}); }
  /** How far the road is open: 0 dust stands in the gate until Agni has answered, 1 as far as the lamps, 2 on to the well. */
  road(k, now = false) { this.bars.gate.set(k < 1, now); this.bars.end.set(k < 2, now); }
  lightGate(sec = 0.5) { this.gate.light(sec); this.gateLit(); }
  lightNiche(sec = 0.6) { this.niche.light(sec); this.lit.niche = true; }
  wakeCoil(k = 1, sec = 9) { this.moving = true; if (this.coil) { this.coil.speed = 1.3; this.coil.stir(k, sec); } }
  // ---------------------------------------------------------------- plumbing
  play(id, pos, gain = 1, rate = 1) { this.G.audio?.play?.(id, { pos: Array.isArray(pos) ? new V3(...pos) : pos.clone(), gain, rate }); }
  after(sec, fn) { this.tweens.push({ t: sec, fn }); }
  set({ bone = false, bells = false, fire = 0.35, gate = false, niche = false, coil = false, road = 0 } = {}) {
    this.road(road, true);
    this.tweens.length = 0; if (this.bone) this.bone.visible = !bone; this.ash(bone ? 0.3 : 0.5, 0); for (const B of this.bells) { B.rung = !!bells; B.ax = B.az = B.vx = B.vz = 0; } this.fire(fire, 0); this.lit.gate = gate; gate ? this.gate.light(0.01) : this.gate.douse(0.01); this.lit.niche = niche; niche ? this.niche.light(0.01) : this.niche.douse(0.01); this.moving = coil; if (this.coil) this.coil.speed = coil ? 1.3 : 0;
  }
  update(dt) {
    this.t += dt; for (let i = this.tweens.length - 1; i >= 0; i--) if ((this.tweens[i].t -= dt) <= 0) this.tweens.splice(i, 1)[0].fn(); this.coil?.update(dt); if (!(dt > 0)) return;
    { const c = this.G.camera?.position, d = c ? Math.hypot(c.x - this.F.x, c.z - this.F.z) : 0, f = clamp((d - 9) / 16, 0, 1); if (Math.abs(f - (this.far || 0)) > 0.02) { this.far = f; this._burn(); } }
    if (this.ember0 !== this.ember1) { const d = this.emberRate * dt; this.ember0 = this.ember0 < this.ember1 ? Math.min(this.ember1, this.ember0 + d) : Math.max(this.ember1, this.ember0 - d); } { const g = this.ember0 * (0.84 + 0.10 * Math.sin(this.t * 1.7) + 0.06 * Math.sin(this.t * 4.3)); this.ashLight?.set?.({ intensity: 4.2 * g }); if (ctx.coals) ctx.coals.emissiveIntensity = 1.5 * g; }
    if (this.k !== this.want) { this.k = this.k < this.want ? Math.min(this.want, this.k + this.rate * dt) : Math.max(this.want, this.k - this.rate * dt); this._burn(); }
    const h = Math.min(dt, 1 / 30), cam = this.G.camera?.position; for (const B of this.bells) { const w = 9.8 / (DROP * B.k), g = 0.05 * Math.sin(this.t * 0.31 + B.ph); B.vx += (-w * Math.sin(B.ax) - B.vx * 0.14 + g * 0.5) * h; B.vz += (-w * Math.sin(B.az) - B.vz * 0.14 + g) * h; B.ax += B.vx * h; B.az += B.vz * h; if (cam && cam.distanceToSquared(B.pin) > 8100) continue; _q.setFromEuler(_e.set(B.ax, 0, B.az)); B.h.setMatrix(_m.compose(B.pin, _q, _s.setScalar(B.k))); _p.set(0, -MOUTH * B.k, 0).applyQuaternion(_q).add(B.pin); B.pos.set(_p.x, _p.y - 0.1, _p.z); }
    const P = this.G.player; if (cam && ctx.plates) for (const q of ctx.plates) { const d = Math.hypot(q.x - cam.x, q.z - cam.z), k = clamp((d - 37) / 11, 0, 1); q.m.visible = k < 1; q.m.position.y = -0.14 * k * k * (3 - 2 * k); } // they rise out of the dust as she comes, so no tile ever appears
    if (cam) for (const q of ctx.near) { const d = Math.hypot(q.x - cam.x, q.z - cam.z); q.m.visible = d < q.r; if (q.far) q.far.visible = d >= q.r && d < q.end; } // small things, and only from where they can be seen
    if (cam) for (const q of ctx.fish) { if (Math.hypot(cam.x - q.x, cam.z - q.z) < 1.2) continue; q.x = cam.x; q.z = cam.z; let a = 0, b = 0; for (const M of q.L) { const e = M.elements, d = Math.hypot(e[12] - cam.x, e[14] - cam.z); if (d < 8) q.A.setMatrixAt(a++, M); else if (d < 46) q.Z.setMatrixAt(b++, M); } for (const [m, n] of [[q.A, a], [q.Z, b]]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } }
    ctx.fall?.(dt, cam); if (cam) for (const q of this.lean) { const d = Math.hypot(q.root.position.x - cam.x, q.root.position.z - cam.z), k = q.o.geometry === q.f ? q.r - 1 : q.r + 1; q.o.geometry = d > k ? q.f : q.g; q.o.castShadow = q.cast && d < q.shadow; }
    // over the hedge by some trick? The last pace is taken back.
    if (P?.pos && this.G.chapter === 1 && !this.G.cine?.playing && P.pos.z < 47 && P.pos.z > -146) { if (inside(P.pos.x, P.pos.z)) this.safe = [P.pos.x, P.pos.z]; else if (this.safe) { const [x, z] = this.safe, d = Math.hypot(P.pos.x - x, P.pos.z - z); if (d < 4) { P.pos.x = x; P.pos.z = z; if (P.vel) P.vel.x = P.vel.z = 0; } else this.safe = null; } }
  }
}
