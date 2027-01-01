// What a fight leaves behind and what stands around it: falling weapons, mounds of clay, the light that goes up, globs of venom sand, and the wall of dust round a sealed arena.
// Everything is pooled; motes, mounds and globs are one draw call each.
import * as THREE from 'three';
import { FRAME_GLSL } from '../../render/glsl/common.js';
const { sin, cos, min, max, abs, exp, PI } = Math, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), M = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), g0 = { y: 0, normal: new THREE.Vector3() }, box = new THREE.Box3(), S1 = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const MOUNDS = 24, MOTES = 12, GLOBS = 8;

/** Crumbled clay seen from above: mottled, and thinning to single grains towards the rim. */
function dustTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), h = (x, y) => { const v = sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); }, n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x / N - 0.5) * 2, v = (y / N - 0.5) * 2, big = n2(x / 23, y / 23), mid = n2(x / 7 + 40, y / 7), fine = h(x, y), rr = Math.hypot(u, v) / 0.84, clod = n2(x / 2.6 + 9, y / 2.6), edge = 1 - smooth((rr - 0.5 - big * 0.14) / 0.5), a = 0.5 + (edge - 0.5 + (clod - 0.5) * 1.25 * (edge < 0.999 ? 1 : 0) + (fine - 0.5) * 0.3 * (1 - edge)) * 2.2, c = 168 + 46 * big + 26 * mid + 15 * (fine - 0.5), o = (y * N + x) * 4; d[o] = c; d[o + 1] = c * 0.985; d[o + 2] = c * (0.94 + 0.05 * big); d[o + 3] = 255 * max(0, min(1, a)); }
  const t = new THREE.DataTexture(d, N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function moundGeometry() { // a low heap with a few larger sherds, 0.62 m across at scale 1
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), parts = [], g = new THREE.CircleGeometry(0.6, 26, 0, PI * 2), ring = new THREE.RingGeometry(0.001, 0.6, 26, 6), P = ring.attributes.position; g.dispose();
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getY(i), d = Math.hypot(x, z) / 0.6, a = Math.atan2(z, x), n = sin(a * 3 + 1) * 0.5 + sin(a * 5 + d * 7) * 0.3 + sin(x * 31) * sin(z * 27) * 0.35, k = 1 + n * 0.12 * d; P.setXYZ(i, x * k, max(-0.02, max(0, 1 - d * d) ** 2.2 * 0.13 * (1 + n * 0.45 * smooth(d * 1.8)) + (0.011 * sin(x * 17 + 2) * sin(z * 15) + 0.006 * sin(x * 63 + z * 41)) * max(0, 1 - d) - 0.014 * d), -z * k); } ring.deleteAttribute('uv'); ring.computeVertexNormals(); parts.push(ring.toNonIndexed());
  for (let i = 0; i < 13; i++) { const c = new THREE.DodecahedronGeometry(0.035 + r() * 0.055, 0), Q = c.attributes.position; for (let j = 0; j < Q.count; j++) { const h = 1 + 0.25 * sin(Q.getX(j) * 91 + i) * cos(Q.getZ(j) * 77); Q.setXYZ(j, Q.getX(j) * h, Q.getY(j) * 0.5 * h, Q.getZ(j) * h * 1.2); } const a = r() * 6.28, d = 0.12 + r() * 0.46; c.scale(1, 0.55, 1).rotateX((r() - 0.5) * 0.7).rotateY(a * 3).translate(cos(a) * d, 0.13 * max(0, 1 - (d / 0.6) ** 2) ** 2.2 + 0.006, sin(a) * d); c.deleteAttribute('uv'); c.computeVertexNormals(); parts.push(c); }
  const n = parts.reduce((a, p) => a + p.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0; for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; } const heap = parts[0].attributes.position.count; for (let i = 0; i < n; i++) { const k = i < heap ? 1 / 1.4 : 0.25; uv[i * 2] = 0.5 + pos[i * 3] * k; uv[i * 2 + 1] = 0.5 + pos[i * 3 + 2] * k; } // the heap thins out to grains at its rim; the sherds stay whole
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return out;
}
const glslMat = (o) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, ...o, vertexShader: `${FRAME_GLSL}\n${o.vertexShader}`, fragmentShader: `precision highp float;\n${FRAME_GLSL}\nlayout(location=0) out vec4 outColor;\n${o.fragmentShader}` });
/** The wall of dust that rises where the way is shut. along: metres along the wall, in GLSL. */
export const dustMat = (along = 'atan(vL.x, vL.z) * uK.y', face = 'vec3(vL.x, 0.0, vL.z)') => glslMat({ side: THREE.DoubleSide, uniforms: { uP: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector4() } },
      vertexShader: 'out vec3 vW; out vec3 vL; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; gl_Position = uProjJ * uView * w; }',
      fragmentShader: `in vec3 vW; in vec3 vL; uniform vec4 uP; uniform vec4 uK; // uP player xyz, w: how deep the foot stands in the ground (0: a hard foot), uK: strength, radius, height, metres further that it shows
        float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        void main() { float y = vL.y * uK.z, s = ${along}; float d = distance(vW, uP.xyz + vec3(0.0, 1.0, 0.0)), near = 1.0 - smoothstep(1.5 + uK.w * 0.5, 7.5 + uK.w, d); if (near <= 0.0) discard;
          vec2 q = vec2(s * 0.55 + uTime * 0.7, y * 0.5 - uTime * 0.35); float n = n2(q) * 0.55 + n2(q * 2.3 + 7.0) * 0.3 + n2(q * 5.1 - uTime * 0.6) * 0.15; float veil = smoothstep(0.34, 0.86, n + 0.32 * (1.0 - y / uK.z)) * (1.0 - smoothstep(0.35, 1.0, y / uK.z)); float cam = smoothstep(0.25, 1.6, distance(vW, uCamPos)); veil *= smoothstep(0.04, 0.62, abs(dot(normalize(${face}), normalize(vW - uCamPos)))); /* seen along its face a sheet shows its edge */ if (uP.w > 0.0) veil *= smoothstep(uP.w - 0.1, uP.w + 0.9, y + 0.5 * n); // no hard line where a long straight wall meets the ground
          vec3 amb = max(uSH[0].rgb, vec3(0.0)), sun = uSunColor * (0.16 + 0.35 * pow(max(dot(normalize(vW - uCamPos), uSunDir), 0.0), 4.0)); vec3 c = vec3(0.62, 0.47, 0.32) * (amb + sun) * 0.55; outColor = vec4(c, veil * near * cam * uK.x * 0.62); }` });

export class Remains {
  constructor(G, rng, onClatter) {
    this.rng = rng;
    this.G = G; this.onClatter = onClatter; this.drops = []; this.mounds = Array.from({ length: MOUNDS }, () => ({ on: false, t: 0, grow: 2, x: 0, y: 0, z: 0, s: 1, r: 0, life: 40 })); this.next = 0; this.motes = Array.from({ length: MOTES }, () => ({ t: 9, x: 0, y: 0, z: 0, s: 1, seed: 0 })); this.mi = 0; this.globs = Array.from({ length: GLOBS }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, r: 0.24, mine: false })); this.seal = null; this.built = false;
  }
  build(scene) {
    if (this.built) return; this.built = true; const root = (this.root = new THREE.Group()); root.name = 'enemies'; scene.add(root);
    const m = (this.moundMesh = new THREE.InstancedMesh(moundGeometry(), new THREE.MeshStandardMaterial({ name: 'clay_mound', color: 0xc4b191, roughness: 0.96, map: dustTexture(), alphaTest: 0.5 }), MOUNDS)); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; for (let i = 0; i < MOUNDS; i++) m.setMatrixAt(i, ZERO); m.visible = false; root.add(m);
    const gg = new THREE.SphereGeometry(1, 36, 24), gp = gg.attributes.position; for (let i = 0; i < gp.count; i++) { v0.fromBufferAttribute(gp, i); const n = 1 + 0.1 * sin(v0.x * 4 + 1) * sin(v0.y * 5) + 0.07 * sin(v0.z * 7 + v0.x * 5); gp.setXYZ(i, v0.x * n, v0.y * n, v0.z * n); } gg.computeVertexNormals();
    const g = (this.globMesh = new THREE.InstancedMesh(gg, new THREE.MeshStandardMaterial({ name: 'venom_sand', color: 0x86703a, roughness: 0.66, emissive: 0x6a4a08, emissiveIntensity: 0.1 }), GLOBS)); g.frustumCulled = false; g.castShadow = true; for (let i = 0; i < GLOBS; i++) g.setMatrixAt(i, ZERO); g.visible = false; root.add(g);
    // the light that goes up: one instanced ribbon that always faces the camera round the vertical
    const q = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0); q.index = pl.index; q.setAttribute('position', pl.attributes.position); this.mA = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 4), 4).setUsage(THREE.DynamicDrawUsage); this.mB = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 2), 2).setUsage(THREE.DynamicDrawUsage); q.setAttribute('aA', this.mA); q.setAttribute('aB', this.mB); q.instanceCount = MOTES;
    const w = (this.moteMesh = new THREE.Mesh(q, glslMat({ blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: 'in vec4 aA; in vec2 aB; out vec2 vU; out float vT; out float vS; void main() { float t = aA.w, h = (0.7 + 1.5 * t) * aB.x; vec3 b = aA.xyz + vec3(0.0, t * t * 2.6 * aB.x, 0.0); vec2 to = normalize(uCamPos.xz - b.xz + 1e-4); float y = position.y; vec3 p = b + vec3(0.0, y * h, 0.0); p.xz += vec2(to.y, -to.x) * position.x * (0.75 - 0.3 * t) * aB.x + to * 0.25; p.xz += uWind.xz * 0.06 * (p.y - aA.y) * t; vU = vec2(position.x * 2.0, y); vT = t; vS = aB.y; gl_Position = t >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uProjJ * uView * vec4(p, 1.0); }',
      fragmentShader: 'in vec2 vU; in float vT; in float vS; void main() { float y = vU.y, w = sin(y * 6.0 - uTime * 2.6 + vS * 40.0) * 0.34 + sin(y * 13.0 - uTime * 4.1 + vS * 17.0) * 0.13; float q = vU.x - w * y, c1 = q * mix(7.0, 2.6, y), c2 = q * 2.6, core = exp(-c1 * c1), halo = exp(-c2 * c2) * 0.3; float a = (core * 0.8 + halo) * smoothstep(0.0, 0.3, y) * pow(1.0 - y, 1.5) * smoothstep(0.0, 0.08, vT) * pow(1.0 - vT, 1.3); float edge = smoothstep(1.0, 0.7, abs(vU.x)); outColor = vec4(mix(vec3(1.0, 0.34, 0.08), vec3(1.0, 0.62, 0.3), core) * a * edge * 1.25 / max(uExposure, 0.02), 0.0); }' }))); w.layers.set(1); w.frustumCulled = false; w.renderOrder = 6; w.visible = false; root.add(w);
  }

  // ---------------------------------------------------------------- weapons that fall
  drop(body, vel) {
    if (!body.drop || !body.weapon) return; this.root.add(body.drop); const o = body.drop, w = body.weapon; w.updateWorldMatrix(true, false); w.matrixWorld.decompose(o.position, o.quaternion, S1); body.weapon.visible = false; o.scale.setScalar(1); o.visible = true; body.dropSkin.dissolve = 0;
    if (!body.dropBox) { const inv = q0.copy(o.quaternion), p = v0.copy(o.position); o.position.set(0, 0, 0); o.quaternion.identity(); o.updateMatrixWorld(true); box.setFromObject(o); body.dropBox = { c: box.getCenter(new THREE.Vector3()), s: box.getSize(new THREE.Vector3()) }; o.quaternion.copy(inv); o.position.copy(p); }
    const s = body.dropBox.s, thin = s.x <= s.y && s.x <= s.z ? 0 : s.y <= s.z ? 1 : 2, d = this.drops.find((k) => k.body === body) || (this.drops.push({}), this.drops[this.drops.length - 1]); // grows to the number of bodies, then never again
    d.body = body; d.o = o; d.c = body.dropBox.c; d.axis ??= new THREE.Vector3(); d.axis.set(thin === 0 ? 1 : 0, thin === 1 ? 1 : 0, thin === 2 ? 1 : 0); d.h = s.getComponent(thin) * 0.5; d.v ??= new THREE.Vector3(); d.v.set((vel?.x || 0) * 0.5 + (this.rng() - 0.5) * 1.2, 1.1, (vel?.z || 0) * 0.5 + (this.rng() - 0.5) * 1.2); d.w ??= new THREE.Vector3(); d.w.set((this.rng() - 0.5) * 7, (this.rng() - 0.5) * 5, (this.rng() - 0.5) * 7); d.t = 0; d.hits = 0; d.rest = false; d.on = true; d.floor = o.position.y - 4;
  }
  _fall(d, h) {
    d.t += h; const o = d.o; if (!d.rest) {
      d.v.y -= 16 * h; o.position.addScaledVector(d.v, h); const a = d.w.length() * h; if (a > 1e-5) o.quaternion.premultiply(q0.setFromAxisAngle(v0.copy(d.w).normalize(), a)); v1.copy(d.c).applyQuaternion(o.quaternion).add(o.position); const g = this.G.physics?.ground(v1.x, v1.z, v1.y + 0.4, g0), y = (g ? g.y : d.floor) + d.h + 0.008;
      if (d.hits) { v0.copy(d.axis).applyQuaternion(o.quaternion); const n = g ? g.normal : Y; if (v0.dot(n) < 0) v0.negate(); q1.setFromUnitVectors(v0, n); q0.identity().slerp(q1, 1 - exp(-h * (5 + d.hits * 5))); const cx = v1.x, cy = v1.y, cz = v1.z; o.quaternion.premultiply(q0); v0.copy(d.c).applyQuaternion(o.quaternion); o.position.set(cx - v0.x, cy - v0.y, cz - v0.z); }
      if (v1.y < y) { o.position.y += y - v1.y; if (d.v.y < 0) { const k = -d.v.y; if (k > 0.8 && d.hits < 4) this.onClatter(v1, clamp(k / 6, 0.1, 1), d.body.type); d.v.y = k * (d.hits ? 0.22 : 0.34); d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.35); d.hits++; if (k < 0.7 && d.hits > 2) { d.rest = true; } } }
      if (d.t > 6) d.rest = true;
    }
    const k = (d.t - 6.5) / 2.2; if (k > 0) { d.body.dropSkin.dissolve = min(1, k); if (k >= 1) { o.visible = false; d.on = false; } }
  }
  /** True while a body's weapon still lies about; the body can be reused regardless, its weapon just goes early. */
  recall(body) { const d = this.drops.find((k) => k.body === body); if (d) { d.on = false; if (d.o) d.o.visible = false; } }

  // ---------------------------------------------------------------- mounds, motes, globs
  mound(x, y, z, s, grow = 1.9) { const m = this.mounds[this.next]; this.next = (this.next + 1) % MOUNDS; m.on = true; m.t = 0; m.grow = grow; m.x = x; m.y = y; m.z = z; m.s = s; m.r = this.rng() * 6.28; m.life = 45; this.moundMesh.visible = true; }
  mote(x, y, z, s) { const m = this.motes[this.mi]; this.mi = (this.mi + 1) % MOTES; m.t = 0; m.x = x; m.y = y; m.z = z; m.s = s; m.seed = this.rng(); }
  glob() { for (const g of this.globs) if (!g.on) { g.on = true; g.t = 0; g.mine = false; return g; } return null; }

  fixed(h) { for (const d of this.drops) if (d.on) this._fall(d, h); }
  update(dt, player) {
    if (!this.built) return; let any = false; for (let i = 0; i < MOUNDS; i++) { const m = this.mounds[i]; if (!m.on) continue; any = true; const t0 = m.t; m.t += dt; if (m.t < m.grow + 0.1 || m.t > m.life || t0 === 0) { const g = smooth(m.t / m.grow), f = smooth((m.t - m.life) / 6); if (f >= 1) { m.on = false; this.moundMesh.setMatrixAt(i, ZERO); } else { v0.set(m.x, m.y - f * 0.12 * m.s, m.z); S1.set(m.s * (0.4 + 0.6 * g), m.s * g * (1 - 0.7 * f), m.s * (0.4 + 0.6 * g)); this.moundMesh.setMatrixAt(i, M.compose(v0, q0.setFromAxisAngle(Y, m.r), S1)); } this.moundMesh.instanceMatrix.needsUpdate = true; } } this.moundMesh.visible = any;
    let live = false; for (let i = 0; i < MOTES; i++) { const m = this.motes[i]; if (m.t < 1) { live = true; m.t += dt / 2.4; } this.mA.setXYZW(i, m.x, m.y, m.z, min(1, m.t)); this.mB.setXY(i, m.s, m.seed); } if (live || this.moteMesh.visible) { this.mA.needsUpdate = this.mB.needsUpdate = true; } this.moteMesh.visible = live;
    let fly = false; for (let i = 0; i < GLOBS; i++) { const g = this.globs[i]; if (g.on) { fly = true; g.t += dt; const sp = g.v.length(), st = 1 + min(0.45, sp * 0.028), wob = 1 + 0.09 * sin(g.t * 31); q0.setFromUnitVectors(v0.set(0, 0, 1), v1.copy(g.v).normalize()); q0.multiply(q1.setFromAxisAngle(v0, g.t * 9)); S1.set(g.r * wob / Math.sqrt(st), g.r / wob / Math.sqrt(st), g.r * st); this.globMesh.setMatrixAt(i, M.compose(g.p, q0, S1)); g.was = true; } else if (g.was) { g.was = false; this.globMesh.setMatrixAt(i, ZERO); fly = true; } } if (fly) this.globMesh.instanceMatrix.needsUpdate = true; this.globMesh.visible = fly;
    this._sealing(dt, player);
  }

  // ---------------------------------------------------------------- the wall of dust
  raise(x, y, z, r) {
    if (!this.wall) { const g = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0); this.wall = new THREE.Mesh(g, dustMat()); this.wall.layers.set(1); this.wall.frustumCulled = false; this.wall.renderOrder = 4; this.root.add(this.wall); }
    this.wall.position.set(x, y - 0.6, z); this.wall.scale.set(r, 4.2, r); this.wall.material.uniforms.uK.value.set(0, r, 4.2, 0); this.wall.visible = true; this.want = 1;
  }
  lower() { this.want = 0; }
  _sealing(dt, p) { const w = this.wall; if (!w?.visible) return; const u = w.material.uniforms; u.uK.value.x += clamp(this.want - u.uK.value.x, -dt * 0.8, dt * 0.8); if (p) u.uP.value.set(p.pos.x, p.pos.y, p.pos.z, 0.6); if (!this.want && u.uK.value.x < 0.01) w.visible = false; }
  clear() { for (const d of this.drops) { d.on = false; if (d.o) d.o.visible = false; } if (!this.built) return; for (let i = 0; i < MOUNDS; i++) { this.mounds[i].on = false; this.moundMesh.setMatrixAt(i, ZERO); } this.moundMesh.instanceMatrix.needsUpdate = true; for (const m of this.motes) m.t = 9; this.lower(); }
}
void abs;
