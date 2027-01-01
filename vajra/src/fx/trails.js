// Ribbons behind things that move fast. G.fx.trails
//
//   add(object3D, {a:[x,y,z], b:[x,y,z], width, dur, color, intensity, kind:'dust'|'lightning'|'water'|'light', bend})  -> handle { stop(fadeSeconds) }
//     a, b: the two ends of the edge in the object's own space (grip side, tip side). Without them: a strip `width` wide that faces the camera.
//     fly: the thing was thrown and tumbles, so the ribbon follows its path instead of its edge (found out by itself for the vajra).
// The edge is sampled once a frame where it was really drawn, smoothed with Catmull-Rom, and its newest sample is taken just before rendering, so the ribbon never lags behind the blade.
// 'dust' is what a swing does to air: a faint sheet of lit dust, and a bent background through the heat pass. 'lightning' adds the charge left in the air: a hot edge and filaments that break up.
import * as THREE from 'three';
import { fxMaterial, fxMesh } from './library/glsl.js';

const N = 10, H = 40, SUB = 3, COLS = 4, VS_MAX = (H * SUB + 1) * (COLS + 1);
const VS = /* glsl */`
in vec3 position; in vec4 aT; out vec4 vT; out vec3 vW; out vec3 vL; out float vFog;
void main() { vT = aT; vW = position; vec4 v = uView * vec4(position, 1.0), cp = uProjJ * v; gl_Position = cp; vec3 rd = normalize(position - uCamPos); vL = lightIso(position, rd, sunShadowFast(position)); vFog = fogAt(cp.xy / max(cp.w, 0.05) * 0.5 + 0.5, max(-v.z, 0.1)).a; }`;
const FS = /* glsl */`
in vec4 vT; in vec3 vW; in vec3 vL; in float vFog; uniform vec4 uCol; uniform vec2 uKind; // vT: age 0..1, across 0..1, metres along, life left
void main() {
  float u = vT.x, v = vT.y, born = smoothstep(0.0, 0.6, vT.z), e = smoothstep(0.0, 0.25, v) * smoothstep(1.0, 0.93, v), head = smoothstep(0.0, 0.04, u), fade = (1.0 - u) * (1.0 - u) * uCol.a * born, n = texture(tNoise, vec2(vT.z * 0.55, v * 0.22 + uKind.y)).r, g = texture(tNoise, vec2(vT.z * 0.9 - uFxT * 0.6, v * 0.5 + uKind.y)).g; vec3 c = vec3(0.0); float a = 0.0;
  if (uKind.x < 0.5) { float s = smoothstep(0.32, 0.8, n + 0.28 * v) * e; a = s * fade * 0.20; c = vL * uCol.rgb * a * 1.5; float ed = exp(-sq((v - 0.93) / 0.025)) * fade * head; c += vL * uCol.rgb * ed * 0.34; a += ed * 0.12; }
  else if (uKind.x > 3.5) { float w = (v - 0.5) * 2.0 + (n - 0.5) * 1.1 * smoothstep(0.02, 0.5, u), x = abs(w), rim = smoothstep(1.0, 0.7, abs(v - 0.5) * 2.0), core = exp(-sq(x / (0.055 + 0.03 * u))), fil = pow(smoothstep(0.42 + 0.25 * u, 0.85, g), 2.0) * exp(-x * 2.4) * smoothstep(0.0, 0.12, u), sheath = exp(-x * 4.0) * 0.07; c = mix(uCol.rgb, vec3(dot(uCol.rgb, vec3(0.34))), 0.45 * core) * ((core * 1.6 + fil * 0.95 + sheath) * fade * head * rim) * 6.5 * glare(); a = min(1.0, core + fil) * fade * rim * 0.45; }
  else if (uKind.x < 1.5) { float edge = exp(-sq((v - 0.9) / (0.03 + 0.1 * u))), fil = pow(smoothstep(0.55 + 0.3 * u, 1.0, g), 2.0) * e, sheet = e * pow(v, 2.0) * 0.06; c = uCol.rgb * ((edge * 1.9 + fil * 2.6 * (0.3 + v) + sheet) * fade * head) * 6.5 * glare(); a = min(1.0, edge + fil) * fade * 0.5; }
  else if (uKind.x < 2.5) { a = smoothstep(0.35, 0.75, n + 0.3 * v) * e * fade * 0.5; c = (envDiffuse(vec3(0.0, 1.0, 0.0)) * 0.3183 * 0.6 + vL) * uCol.rgb * a; }
  else { float core = exp(-sq((v - 0.5) / (0.16 * (1.0 - u) + 0.02))); c = uCol.rgb * core * fade * head * 2.0 * glare(); a = core * fade * 0.3; }
  outColor = vec4(c * vFog, a);
}`;
const BEND = 'uniform float uK; vec2 bend(vec2 uv) { float u = uv.x, v = uv.y, e = smoothstep(0.0, 0.3, v) * smoothstep(1.0, 0.85, v), r = sin(u * 21.0 + v * 9.0) * 0.5 + sin(u * 11.0 - v * 14.0); return vec2(r, cos(u * 15.0 + v * 6.0)) * e * (1.0 - u) * (1.0 - u) * uK; }';
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export default class Trails {
  constructor(G) { this.G = G; this.pool = []; this.on = []; }
  build(root) {
    this.root = root; 
    for (let i = 0; i < N; i++) {
      const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(VS_MAX * 3), 3), t = new THREE.BufferAttribute(new Float32Array(VS_MAX * 4), 4), ix = []; p.setUsage(THREE.DynamicDrawUsage); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', p); g.setAttribute('aT', t); g.setAttribute('uv', t); for (let r = 0; r < H * SUB; r++) for (let c = 0; c < COLS; c++) { const o = r * (COLS + 1) + c; ix.push(o, o + 1, o + COLS + 1, o + 1, o + COLS + 2, o + COLS + 1); } g.setIndex(ix); g.setDrawRange(0, 0);
      const m = fxMaterial({ name: 'fx-trail', vert: VS, frag: FS, uniforms: { uCol: { value: new THREE.Vector4() }, uKind: { value: new THREE.Vector2() } } }); const o = fxMesh(g, m, 66); o.visible = false; root.add(o);
      this.pool.push({ i, o, g, m, h: new Float32Array(H * 8), n: 0, head: 0, live: false, stop: null });
    }
  }
  add(obj, o = {}) {
    let T = this.pool.find((t) => !t.live); if (!T) { T = this.on[0]; this.end(T); } T.live = true; T.obj = obj; T.fn = typeof obj === 'function' ? obj : null; T.ab = !!(o.a && o.b); T.a = (T.a || new THREE.Vector3()).fromArray(o.a || [0, 0, 0]); T.b = (T.b || new THREE.Vector3()).fromArray(o.b || [0, 0, 0]); T.w = o.width ?? 0.3; T.dur = o.dur ?? 0.2; T.k = 1; T.off = 0; T.n = 0; T.head = 0; T.dist = 0; T.t = 0; const c = o.color || [1, 1, 1], I = o.intensity ?? 1, kind = { dust: 0, lightning: 1, water: 2, light: 3 }[o.kind] ?? 0;
    T.m.uniforms.uCol.value.set(c[0] * I, c[1] * I, c[2] * I, 1); T.fly = kind === 1 && (o.fly ?? (this.G.vajra?.away === true && this.G.vajra.object === obj)); T.m.uniforms.uKind.value.set(T.fly ? 4 : kind, T.i * 0.137 + 0.05); T.kind = kind; T.id = (T.id || 0) + 1; this.on.push(T); this.take(T, true);
    const heat = this.G.render?.get?.('heat'); if (heat?.material && o.bend !== 0 && kind < 2 && !this.calm) { if (!T.hm) { try { T.hm = heat.material(BEND, { uK: { value: 0 } }); T.ho = new THREE.Mesh(T.g, T.hm); T.ho.frustumCulled = false; T.ho.matrixAutoUpdate = false; T.ho.raycast = () => {}; this.root.add(T.ho); } catch (e) { T.hm = null; } } if (T.ho) { T.hk = (o.bend ?? (kind ? 0.016 : 0.010)); T.ho.visible = true; heat.add(T.ho); } }
    const id = T.id, self = this; return { stop(f = T.dur) { if (T.id === id && T.live && !T.off) { T.off = Math.max(f, 0.02); T.off0 = T.off; self.take(T, true); } }, get on() { return T.id === id && T.live; } };
  }
  end(T) { T.live = false; T.o.visible = false; const i = this.on.indexOf(T); if (i >= 0) this.on.splice(i, 1); if (T.ho) { T.ho.visible = false; this.G.render?.get?.('heat')?.remove?.(T.ho); } }
  edge(T, a, b) {
    if (T.fn) { const p = T.fn(); if (p) a.copy(p); b.copy(a); } else { T.obj.updateWorldMatrix(true, false); a.copy(T.a).applyMatrix4(T.obj.matrixWorld); b.copy(T.b).applyMatrix4(T.obj.matrixWorld); }
    if (!T.ab) { const cam = this.G.camera.matrixWorld.elements; _c.set(cam[12], cam[13], cam[14]).sub(a); const h = T.h, o = ((T.head + H - 2) % H) * 8; if (T.n > 1) _d.set(a.x - h[o], a.y - h[o + 1], a.z - h[o + 2]); else _d.set(0, 1, 0); _c.cross(_d); const l = _c.length(); if (l > 1e-5) _c.multiplyScalar(T.w * 0.5 / l); else _c.set(0, T.w * 0.5, 0); a.sub(_c); b.addScaledVector(_c, 1); }
  }
  /** keep: store the sample. Otherwise it only replaces the live head. */
  take(T, keep) { this.edge(T, _a, _b); const h = T.h; if (keep || !T.n) { T.head = (T.head + 1) % H; if (T.n < H) T.n++; } const o = T.head * 8; h[o] = _a.x; h[o + 1] = _a.y; h[o + 2] = _a.z; h[o + 3] = T.t; h[o + 4] = _b.x; h[o + 5] = _b.y; h[o + 6] = _b.z; if (T.n > 1) { const p = ((T.head + H - 1) % H) * 8; h[o + 7] = h[p + 7] + Math.hypot(_b.x - h[p + 4], _b.y - h[p + 5], _b.z - h[p + 6]); } else h[o + 7] = 0; }
  update(dt) { for (let i = this.on.length - 1; i >= 0; i--) { const T = this.on[i]; if (dt > 0 && !T.off) { const n = T.n, o = T.head * 8, h = T.h, x = h[o + 4], y = h[o + 5], z = h[o + 6]; this.take(T, true); const q = T.head * 8, j = Math.hypot(h[q + 4] - x, h[q + 5] - y, h[q + 6] - z); if (n && j > 3 && j / dt > 140) { T.n = 1; h[q + 7] = 0; } } /* carried off by a cut, not by flight */ T.t += dt; if (T.off) { T.off -= dt; if (T.off <= 0) this.end(T); } } }
  fill() {
    const cam = this.G.camera.matrixWorld.elements; for (const T of this.on) {
      if (!T.off) this.take(T, false); const h = T.h, pa = T.g.attributes.position, ta = T.g.attributes.aT, P = pa.array, A = ta.array, now = T.t; let rows = 0; this.tx = 0; this.ty = 1; this.tz = 0; const at = (i) => ((T.head + H * 2 - Math.min(T.n - 1, Math.max(0, i))) % H) * 8; const last = T.n - 1; if (last < 1) { T.g.setDrawRange(0, 0); T.o.visible = false; continue; }
      const k = T.off ? T.off / T.off0 : 1; T.m.uniforms.uCol.value.w = k; if (T.hm) T.hm.uniforms.uK.value = T.hk * k;
      for (let i = 0; i <= last; i++) {
        const i0 = at(i - 1), i1 = at(i), i2 = at(i + 1), i3 = at(i + 2), age = (now - h[i1 + 3]) / T.dur; if (age > 1) break; for (let s = 0; s < (i === last ? 1 : SUB); s++) {
          const t = s / SUB, t2 = t * t, t3 = t2 * t, w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2, u = Math.min(1, age + (now - h[i2 + 3] - (now - h[i1 + 3])) / T.dur * t), d = h[i1 + 7] + (h[i2 + 7] - h[i1 + 7]) * t; if (rows > H * SUB) break;
          let ax = w0 * h[i0] + w1 * h[i1] + w2 * h[i2] + w3 * h[i3], ay = w0 * h[i0 + 1] + w1 * h[i1 + 1] + w2 * h[i2 + 1] + w3 * h[i3 + 1], az = w0 * h[i0 + 2] + w1 * h[i1 + 2] + w2 * h[i2 + 2] + w3 * h[i3 + 2], bx = w0 * h[i0 + 4] + w1 * h[i1 + 4] + w2 * h[i2 + 4] + w3 * h[i3 + 4], by = w0 * h[i0 + 5] + w1 * h[i1 + 5] + w2 * h[i2 + 5] + w3 * h[i3 + 5], bz = w0 * h[i0 + 6] + w1 * h[i1 + 6] + w2 * h[i2 + 6] + w3 * h[i3 + 6];
          if (T.fly) { const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2, k2 = Math.min(1, s / SUB), px = (h[i2] + h[i2 + 4]) / 2, py = (h[i2 + 1] + h[i2 + 5]) / 2, pz = (h[i2 + 2] + h[i2 + 6]) / 2, ox = (h[i1] + h[i1 + 4]) / 2, oy = (h[i1 + 1] + h[i1 + 5]) / 2, oz = (h[i1 + 2] + h[i1 + 6]) / 2; let tx = ox - px, ty = oy - py, tz = oz - pz; if (i === last || tx * tx + ty * ty + tz * tz < 1e-8) { tx = this.tx; ty = this.ty; tz = this.tz; } else { const j1 = (h[i2] + h[i2 + 4] - h[i3] - h[i3 + 4]) / 2, j2 = (h[i2 + 1] + h[i2 + 5] - h[i3 + 1] - h[i3 + 5]) / 2, j3 = (h[i2 + 2] + h[i2 + 6] - h[i3 + 2] - h[i3 + 6]) / 2; tx += (j1 - tx) * k2; ty += (j2 - ty) * k2; tz += (j3 - tz) * k2; } this.tx = tx; this.ty = ty; this.tz = tz; const vx = cam[12] - mx, vy = cam[13] - my, vz = cam[14] - mz; let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx; const m = T.w * 0.5 * (0.22 + 0.78 * Math.min(1, u * 5)) * (1 - 0.45 * u) / (Math.hypot(sx, sy, sz) || 1); sx *= m; sy *= m; sz *= m; ax = mx - sx; ay = my - sy; az = mz - sz; bx = mx + sx; by = my + sy; bz = mz + sz; } else if (T.kind === 1) { const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2, tx = rows ? mx - this.mx : 1e-3, ty = rows ? my - this.my : 1, tz = rows ? mz - this.mz : 0, vx = cam[12] - mx, vy = cam[13] - my, vz = cam[14] - mz; this.mx = mx; this.my = my; this.mz = mz; let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx; const l = Math.hypot(sx, sy, sz); if (l > 1e-7) { const hx = bx - ax, hy = by - ay, hz = bz - az, g = 1 / l, dt2 = (hx * sx + hy * sy + hz * sz) * g, m = T.w * 0.16 * (1 - 0.6 * u) * (dt2 < 0 ? -g : g); ax -= sx * m; ay -= sy * m; az -= sz * m; bx += sx * m; by += sy * m; bz += sz * m; } } // a spinning edge is seen end-on half the time: never thinner than a third of its width
          for (let c = 0; c <= COLS; c++) { const q = (rows * (COLS + 1) + c), v = c / COLS; P[q * 3] = ax + (bx - ax) * v; P[q * 3 + 1] = ay + (by - ay) * v; P[q * 3 + 2] = az + (bz - az) * v; A[q * 4] = u; A[q * 4 + 1] = v; A[q * 4 + 2] = d; A[q * 4 + 3] = k; } rows++;
        }
      }
      T.g.setDrawRange(0, Math.max(0, rows - 1) * COLS * 6); T.o.visible = rows > 1; pa.clearUpdateRanges(); pa.addUpdateRange(0, rows * (COLS + 1) * 3); pa.needsUpdate = true; ta.clearUpdateRanges(); ta.addUpdateRange(0, rows * (COLS + 1) * 4); ta.needsUpdate = true;
    }
  }
  clear() { while (this.on.length) this.end(this.on[0]); }
}
