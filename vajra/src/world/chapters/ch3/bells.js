// What moves: two great bells, the sluices they pull, the bellows, the river of slag, two gates, and the hammer that never stops. One object, `stage`, holds the state; geometry and story both go through it.
import * as THREE from 'three';
import { HALL, COURT, FORGE, MANDAPA, HAMMER } from './plan.js';
import { chain, rod, merge, boxUV } from './kit.js';
import { Bar } from '../bar.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (u) => u * u * (3 - 2 * u), SC = 1.7, DROP = 2.26, PIV = HALL.y + 5.05;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _x = new V3(1, 0, 0), _o = new V3(), _h = new V3(), _c = new V3(), _w = new V3();
const herm = (p0, t0, p1, t1, u, out) => { const u2 = u * u, u3 = u2 * u; return out.set(0, 0, 0).addScaledVector(p0, 2 * u3 - 3 * u2 + 1).addScaledVector(t0, u3 - 2 * u2 + u).addScaledVector(p1, 3 * u2 - 2 * u3).addScaledVector(t1, u3 - u2); };

export class Stage {
  constructor(G, ctx) { this.G = G; this.ctx = ctx; this.bells = [null, null]; this.bellows = []; this.gates = {}; this.strokes = 0; this.hammerOn = true; this.beat = 1.2; this.t = 0; this.pulse = 0; this.breath = 0; this.live = false; this.tweens = []; this.power = 0; this.back = new Bar(G, { id: 'ch3-back', z: -222.4, y: 0.3, w: 20, side: -1, chapter: 3 }); }
  // ---------------------------------------------------------------- built with the halls
  bell(K, w, s) {
    const [u, z] = HALL.bell, x = s * u, y = HALL.y, W = K.W, B = (this.bells[w] = { w, s, x, z, rung: false, a: 0, v: 0, ca: 0, cv: 0, pull: 0, lift: 0, pos: new V3(x, y + 0.72, z) });
    B.h = W.place('kit_temple/bell_large', { pos: [x, PIV - DROP - 1.2 * SC, z], scale: SC, dynamic: true, collide: false }); B.c = W.place('kit_temple/bell_large_clapper', { pos: [x, PIV - DROP - 0.4 * SC, z], scale: SC, dynamic: true, collide: false }); this._pose(B);
    B.hang = K.mesh(chain([0, 0, 0], [0, -DROP, 0], { link: 0.26, r: 0.032 }), 'iron', { pos: [x, PIV, z] }); K.mesh(boxUV(new THREE.BoxGeometry(0.5, 0.24, 1.5)), 'wood_old', { pos: [x, PIV + 0.02, z] });
    // the pull: from the yoke forward over a wheel on the lintel, along the beam, down to the sluice
    const P = [[x, PIV - 0.5, z + 0.2], [x, y + 4.72, HALL.part - 0.5], [s * 23.4, y + 4.72, HALL.part - 0.5], [s * 23.4, y + 4.5, -335]]; K.iron(merge([chain(P[0], P[1], { link: 0.2, sag: 0.05 }), chain(P[1], P[2], { link: 0.2, sag: 0.03 }), chain(P[2], P[3], { link: 0.2, sag: 0.02 })])); const wheel = merge([new THREE.TorusGeometry(0.24, 0.05, 8, 24).rotateY(Math.PI / 2), rod([0, 0, -0.2], [0, 0, 0.2], 0.02), rod([0, -0.2, 0], [0, 0.2, 0], 0.02)]); K.iron(wheel, [x, y + 4.72, HALL.part - 0.5]); K.iron(wheel.clone().rotateY(1.57), [s * 23.4, y + 4.72, HALL.part - 0.5]);
    const plate = merge([boxUV(new THREE.BoxGeometry(0.1, 0.95, 0.86)), ...[-0.28, 0, 0.28].map((q) => rod([0.055, -0.4, q], [0.055, 0.42, q], 0.03))]); B.sluice = K.mesh(plate, 'bronze_aged', { pos: [s * 23.4, y + 0.55, -335] }); B.rod = K.mesh(chain([0, 0.45, 0], [0, 3.95, 0], { link: 0.2 }), 'iron', { pos: [s * 23.4, y + 0.55, -335] });
    // the crucible and the bellows that should feed it
    K.p('kit_statues/lotus_pedestal', s * 33.1, y - 0.05, -336.4, 0.3, { scale: [1.35, 0.72, 1.35] }); W.water({ kind: 'slag', pos: [s * 33.1, y + 0.535, -336.4], radius: 0.78, heat: 7, crust: 0.35 }); B.glow = K.light({ type: 'slag', pos: [s * 32.9, y + 1.1, -336.2], intensity: 9, radius: 10, priority: 1.6, glow: 0.3 });
    for (const h of [B.h, B.c]) K.cells?.add(h, K.tag); this.bellows.push({ h: K.cells.add(W.place('kit_temple/bellows', { pos: [s * 27.4, y, -335.2], rotY: s * 1.25, scale: 0.95, dynamic: true, collide: false }), K.tag), pos: [s * 27.4, y, -335.2], yaw: s * 1.25, scale: 0.95, w, k: 0 }); K.solid([s * 27.4 - 1, s * 27.4 + 1, y, y + 2, -336.5, -333.9], { surface: 'wood' });
  }
  _pose(B) { _q.setFromAxisAngle(_x, B.a); _p.set(0, -DROP - 1.2 * SC, 0).applyQuaternion(_q).add(_o.set(B.x, PIV, B.z)); _m.compose(_p, _q, _s.setScalar(SC)); B.h.setMatrix(_m); _q.setFromAxisAngle(_x, B.a + B.ca); const k = _p.set(0, -DROP - 0.4 * SC, 0).applyAxisAngle(_x, B.a).add(_o); _m.compose(k, _q, _s.setScalar(SC)); B.c.setMatrix(_m); if (B.hang) B.hang.rotation.x = B.a; }

  /** Two bronze leaves. gate 'mandapa' | 'porch'. They close a doorway until the story opens them. */
  gate(K, id, { x, y, z, w, h, rotY = 0 }) {
    const leaf = (e) => { const L = [boxUV(new THREE.BoxGeometry(w / 2 - 0.02, h, 0.12))], n = Math.round(h / 0.62), c = Math.max(2, Math.round(w / 2 / 0.42)); for (let j = 0; j <= n; j++) { const yy = -h / 2 + 0.08 + j * (h - 0.16) / n; const b = new THREE.BoxGeometry(w / 2 - 0.03, 0.1, 0.16); b.translate(0, yy, 0); L.push(boxUV(b)); if (j < n) for (let i = 0; i < c; i++) { const q = new THREE.SphereGeometry(0.062, 10, 6, 0, 6.283, 0, 1.5708); q.rotateX(Math.PI / 2); q.scale(1, 1, 0.9); q.translate(-w / 4 + (i + 0.5) * (w / 2) / c, yy + (h - 0.16) / n / 2, 0.06); L.push(q); } } for (const q of [-1, 1]) { const b = new THREE.BoxGeometry(0.1, h, 0.17); b.translate(q * (w / 4 - 0.06), 0, 0); L.push(boxUV(b)); } const t = new THREE.TorusGeometry(0.15, 0.028, 8, 22); t.translate(-e * (w / 4 - 0.34), 0.1, 0.16); L.push(t); const g = merge(L); g.translate(e * w / 4, 0, 0); return g; };
    const root = new THREE.Group(); root.position.set(x, y + h / 2, z); root.rotation.y = rotY; const leaves = [-1, 1].map((e) => { const m = new THREE.Mesh(leaf(-e), K.G.mat?.get?.('bronze_aged') || new THREE.MeshStandardMaterial({ name: 'bronze_aged' })); m.position.x = e * w / 2; m.castShadow = m.receiveShadow = true; root.add(m); return m; }); K.W.add(root); root.updateMatrixWorld(true);
    const c = Math.abs(Math.cos(rotY)) > 0.5, hx = c ? w / 2 : 0.15, hz = c ? 0.15 : w / 2; K.solid([x - hx, x + hx, y, y + h, z - hz, z + hz], { surface: 'metal', id: 'ch3.gate.' + id }); this.gates[id] = { id, leaves, k: 0, to: 0, sec: 1, pos: [x, y + 1.5, z] };
  }
  /** Open or shut a gate. sec 0: at once, without a sound. */
  setGate(id, open, sec = 3) { const g = this.gates[id]; if (!g) return; g.to = open ? 1 : 0; g.sec = sec; this.G.physics?.setEnabled?.('ch3.gate.' + id, !open); if (!(sec > 0)) { g.k = g.to; this._leaf(g); } else { this._play('gate_stone', g.pos, 0.9); this.G.events?.emit('shake', { amp: 0.15, dur: sec * 0.7 }); this.G.fx?.burst?.('dust_land', { pos: new V3(...g.pos).setY(g.pos[1] - 1.4), scale: 1.2 }); } }
  _leaf(g) { const a = ease(g.k) * 1.5; g.leaves[0].rotation.y = a; g.leaves[1].rotation.y = -a; }

  // ---------------------------------------------------------------- the bells as the vajra sees them
  enter() {
    this.live = true; this.back.enter(); this.offRecall ||= this.G.events?.on?.('vajra:recall', () => this._guide()); const C = this.G.combat; if (!C?.register) return;
    for (const B of this.bells) { if (!B || B.d) continue; B.d = C.register({ id: 'ch3.bell.' + B.w, team: 'prop', pos: B.pos, radius: 0.72, height: 1.95, hp: Infinity, maxHp: Infinity, alive: true, noTarget: true, vajra: 'bounce', surface: 'bronze', takeHit: (h) => this.struck(B, h) }); }
  }
  leave() { this.live = false; this.back.leave(); this.offRecall?.(); this.offRecall = null; for (const B of this.bells) if (B?.d) { this.G.combat?.unregister?.(B.d); B.d = null; } for (const k of ['_fire', '_bellow']) { this[k]?.stop?.(0.5); this[k] = null; } }
  /** Called home from behind a bell, it goes home through the bell: of a few curves take the one that passes closest to the bronze. The player needs the idea, not the millimetre. */
  _guide() {
    const V = this.G.vajra, c = V?.curve, P = this.G.player; if (!c?.p0 || !c.t0 || V.state !== 'recall' || !P?.pos) return; const H = _h.copy(P.pos); H.y += 1.3;
    for (const B of this.bells) { if (!B || B.rung || c.p0.z > B.pos.z - 0.2 || c.p0.z < B.pos.z - 5 || Math.abs(c.p0.x - B.pos.x) > 3 || H.z < B.pos.z + 1) continue; const C = _c.copy(B.pos); C.y += 0.95;
      const miss = (t0, t1) => { let m = 1e9; for (let i = 1; i < 24; i++) m = Math.min(m, herm(c.p0, t0, H, t1, i / 24, _w).distanceTo(C)); return m; }; if (miss(c.t0, c.t1) < 0.7) return; let best = null, bm = 1e9;
      for (const a of [1.2, 1.8, 2.6, 3.6]) for (const b of [0.8, 1.2, 1.8]) { const t0 = new V3().subVectors(C, c.p0).multiplyScalar(a), t1 = new V3().subVectors(H, C).multiplyScalar(b), m = miss(t0, t1); if (m < bm) { bm = m; best = [t0, t1]; } }
      if (best && bm < 0.9) { c.t0.copy(best[0]); c.t1.copy(best[1]); let L = 0; const p = new V3().copy(c.p0); for (let i = 1; i <= 16; i++) { herm(c.p0, c.t0, H, c.t1, i / 16, _w); L += _w.distanceTo(p); p.copy(_w); } c.L = L; } return; }
  }
  /** From the front the stop catches it and it only clanks. From behind it swings free and takes the pin with it. */
  struck(B, hit) {
    const from = hit?.kind === 'recall' || (hit?.dir?.z ?? 0) > 0.2; if (from && !B.rung) { this.ring(B.w); return {}; } const f = from ? 1 : -1; B.v += f * (B.rung ? 0.9 : 0.35); B.cv -= f * 3; this._play(B.rung ? 'bell_large' : 'bell_touch', B.pos, B.rung ? 0.7 : 0.8); if (!B.rung) { this._play('hit_bronze', B.pos, 0.6); this.G.events?.emit('ch3:clank', { bell: B.w }); } return {};
  }
  ring(w) {
    const B = this.bells[w]; if (!B || B.rung) return; B.rung = true; B.v += 2.5; B.cv -= 5; this._play('bell_large', B.pos, 1.25); this._play('gate_stone', [B.s * 23.4, HALL.y + 1, -335], 0.6); this.G.fx?.burst?.('bell_ring_wave', { pos: B.pos.clone().setY(B.pos.y + 1), scale: 1.6 }); this.G.events?.emit('shake', { amp: 0.22, dur: 0.7 });
    this.tween(1.6, (k) => { B.lift = k; this._sluice(B); }, 0.35); this.flow(w, 13); this.G.events?.emit('ch3:bell', { bell: w, n: this.rungCount() });
  }
  rungCount() { return this.bells.filter((b) => b?.rung).length; }
  _sluice(B) { const y = HALL.y + 0.55 + 0.95 * ease(B.lift); B.sluice.position.y = y; B.rod.position.y = y; B.rod.scale.y = 1 - 0.24 * ease(B.lift); }
  /** Slag from hall w runs down its channel to the foot of the forge front. Resolves when it arrives. */
  flow(w, sec) { const b = this.ctx.court[w]; b?.fill?.(1, sec); for (const L of this.ctx.courtLights?.[w] || []) this.after(sec * L.at, () => L.h.light(1.6)); }
  // ---------------------------------------------------------------- the hammer
  /** While the forge music plays, its sledge and his are one: he strikes on its talis. */
  _score() { const A = this.G.audio, p = A?.music?.cur; return p?.c.id === 'forge' && A.ctx ? { t0: p.t0, now: A.ctx.currentTime, bar: p.c.bar } : null; }
  hammer(on) { if (on && !this.hammerOn) this.beat = 1; this.hammerOn = on; }
  _stroke() {
    this.strokes++; this.pulse = 1; const G = this.G, P = G.player?.pos || G.camera?.position, src = _p.set(FORGE.anvil[0], FORGE.y + 1, FORGE.anvil[1]); if (P) { const d = src.distanceTo(P), k = Math.min(1, 26 / Math.max(1, d)); _o.copy(src).sub(P).multiplyScalar(k).add(P); G.audio?.play?.('forge_hammer', { pos: _o.clone(), gain: clamp(1.15 - d * 0.0052, 0.3, 1) * (this._score() ? 0.45 : 1), rate: 0.97 + (this.strokes * 37 % 11) * 0.005 }); if (d < 45) G.fx?.burst?.('bronze_sparks', { pos: src.clone().setY(FORGE.y + 0.9), scale: 0.9 }); }
    G.events?.emit('ch3:stroke', { n: this.strokes });
  }
  /** One of the three blows that make the vajra. The third rings every bell in the temple. */
  blow(i) {
    const G = this.G, p = new V3(FORGE.anvil[0], FORGE.y + 1.05, FORGE.anvil[1]); this.pulse = 2.2; G.audio?.play?.('forge_hammer', { pos: p, gain: 1.5, rate: 0.9 - i * 0.03 }); G.fx?.burst?.('forge_strike', { pos: p, scale: 1 + i * 0.35 }); G.events?.emit('shake', { amp: 0.25 + i * 0.12, dur: 0.6 }); this.tween(2.5, (k) => { this.ctx.blown = (1 - k) * 0.8 * i; }); if (i >= 3) { G.fx?.burst?.('reforge_storm', { pos: p, scale: 1 }); this.blown(); }
  }
  /** Every bell in the temple. */
  blown() { this.forged = true; for (const B of this.bells) if (B) { B.v += 1.6; B.cv -= 4; this._play('bell_large', B.pos, 0.9); } for (let i = 0; i < 9; i++) this.after(0.12 + i * 0.21, () => { const P = this.G.player?.pos; if (P) this._play('bell_small', new V3(P.x + Math.cos(i * 2.4) * 7, P.y + 4, P.z + Math.sin(i * 2.4) * 7), 0.5); }); }
  // ---------------------------------------------------------------- plumbing
  _play(id, pos, gain = 1) { const p = Array.isArray(pos) ? new V3(...pos) : pos.clone?.() || pos; this.G.audio?.play?.(id, { pos: p, gain }); }
  tween(sec, fn, delay = 0) { this.tweens.push({ t: -delay, sec, fn }); } after(sec, fn) { this.tweens.push({ t: -sec, sec: 0, fn }); }
  /** Put everything where a checkpoint needs it: {bells, gate, porch, hammer, blown}. At once, no sound. */
  set({ bells = false, gate = false, porch = false, hammer = true } = {}) {
    this.tweens.length = 0; for (const B of this.bells) { if (!B) continue; const on = Array.isArray(bells) ? !!bells[B.w] : !!bells; B.rung = on; B.v = B.cv = B.a = B.ca = 0; B.lift = on ? 1 : 0; this._sluice(B); this._pose(B); const b = this.ctx.court[B.w]; b?.fill?.(on ? 1 : this.ctx.sluiceAt, 0); for (const L of this.ctx.courtLights?.[B.w] || []) on ? L.h.light(0.01) : L.h.douse(0.01); } this.power = this.rungCount() / 2; this.forged = false; this.setGate('mandapa', gate, 0); this.setGate('porch', porch, 0); this.hammer(hammer); this.ctx.blown = 0;
  }
  update(dt) {
    if (!this.back.on && this.G.player?.pos?.z < -225.2 && /^ch[34]/.test(this.G.quest?.cur?.beat?.id || '')) this.back.set(true); // the well lies behind her: whoever climbs down there again does not come up
    this.t += dt; if (this.hammerOn && (this.beat -= dt) <= 0) { const m = this._score(); this.beat += m ? m.bar / 4 - ((m.now - m.t0) % (m.bar / 4)) + 0.02 : HAMMER; this._stroke(); } this.pulse *= Math.exp(-dt * 3.2);
    for (let i = this.tweens.length - 1; i >= 0; i--) { const w = this.tweens[i]; w.t += dt; if (w.t < 0) continue; const k = w.sec > 0 ? Math.min(1, w.t / w.sec) : 1; w.fn(k); if (k >= 1) this.tweens.splice(i, 1); }
    for (const B of this.bells) { if (!B || Math.abs(B.a) + Math.abs(B.v) + Math.abs(B.ca) + Math.abs(B.cv) < 1e-3) continue; const h = Math.min(dt, 1 / 30); B.v += (-4.6 * Math.sin(B.a) - B.v * 0.16) * h; if (!B.rung && B.a < -0.05) { B.a = -0.05; B.v = Math.abs(B.v) * 0.3; } B.a += B.v * h; B.cv += (-16 * Math.sin(B.ca) - B.cv * 0.5 - B.v * 2.2) * h; B.ca += B.cv * h; if (Math.abs(B.ca) > 0.5) { B.ca = Math.sign(B.ca) * 0.5; if (B.rung && Math.abs(B.v) > 0.5 && this.t - (B.lt || 0) > 1) { B.lt = this.t; this._play('bell_large', B.pos, clamp(Math.abs(B.v) * 0.4, 0.1, 0.7)); } B.cv *= -0.35; } this._pose(B); }
    for (const g of Object.values(this.gates)) if (g.k !== g.to) { const s = dt / Math.max(0.01, g.sec); g.k = g.to > g.k ? Math.min(g.to, g.k + s) : Math.max(g.to, g.k - s); this._leaf(g); }
    // bellows breathe with the hammer: in on the lift, out on the blow
    const n = this.rungCount(); this.power += (n / 2 - this.power) * Math.min(1, dt * 0.5); for (const b of this.bellows) { const on = b.forge ? n === 2 : this.bells[b.w]?.rung; b.k += ((on ? 1 : 0) - b.k) * Math.min(1, dt * 0.8); if (b.k < 0.005 && b.still) continue; b.still = b.k < 0.005; const ph = (1 - this.beat / HAMMER) * Math.PI * 2 * 1 + (b.w || 0) * Math.PI, sq = 1 - 0.26 * b.k * (0.5 + 0.5 * Math.cos(ph)); _q.setFromAxisAngle(_o.set(0, 1, 0), b.yaw); _m.compose(_p.set(...b.pos), _q, _s.set(b.scale, b.scale * sq, b.scale)); b.h.setMatrix(_m); }
    const F = this.ctx; for (const B of this.bells) B?.glow?.set({ intensity: 15 + 16 * (this.bellows[B.w]?.k || 0) + 5 * this.pulse }); if (F.forgeGlow) { for (const L of F.forgeGlow) L.h.set({ intensity: L.I * (0.55 + 0.45 * this.power + 0.35 * this.pulse + (F.blown || 0)) }); }
  }
}
