// Ray-tracing acceleration structure: triangle soup -> binned-SAH binary BVH -> 4-wide BVH with 8-bit boxes, packed for texelFetch.
// No imports, so the same file runs in a module worker (bvh.worker.js) and, sliced, on the main thread (scene.js) when workers are refused.
//
// Node, 3 RGBA32UI texels (48 bytes, four boxes per visit, half the fetches of a binary tree):
//   0: origin.xyz (float bits) | scale exponents x,y,z (8 bits each) + triBase bits 12..19
//   1: childBase (20 bits) + triBase bits 0..11 | meta (one byte per child) | lo.x of 4 children | lo.y
//   2: lo.z | hi.x | hi.y | hi.z          child box = origin + byte * 2^(e-127)
//   meta byte: 0 empty | 128 + k: inner node childBase + k | offset << 3 | count: leaf, triangles triBase + offset .. + count (count 1..4)
// Triangle, 3 RGBA32UI texels: v0.xyz | material (16) + normal 0 (oct 8+8);  v1 - v0 | normal 1 + normal 2 << 16;  v2 - v0 | sky visibility (8)
export const TEX_W = 2048, MAX_TRIS = 1 << 20;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const bits = (v) => { f32[0] = v; return u32[0]; };
const oct8 = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) { const t = a; a = (1 - Math.abs(b)) * (t < 0 ? -1 : 1); b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1); } return (Math.round((a * 0.5 + 0.5) * 255) | (Math.round((b * 0.5 + 0.5) * 255) << 8)) >>> 0; };

/** meshes: [{ pos:Float32Array(xyz), nor?:Float32Array(xyz), idx?:Uint16|Uint32Array, inst:Float32Array(16 * k) column-major world matrices, mats:[{start,count,id}] }]
 *  Generator: yields often, returns { nodes, tris, nNodes, nTris, depth, bounds, area }. */
export function* build(meshes, { maxTris = 600000, focus = null } = {}) {
  let cap = 0; for (const m of meshes) cap += ((m.idx ? m.idx.length : m.pos.length / 3) / 3 | 0) * (m.inst.length / 16); const all = cap; cap = Math.min(cap, maxTris, MAX_TRIS);
  // Over budget: what goes first is small and far from the walkable strip (focus {x half width, z0, z1}). Weight = size / distance^2 (size, not area, or the finely cut pieces next to the path would go before far hills); meshes with keep set, the ground, stay whole.
  let cut = -1, work0 = 0; const weigh = (x, y, z, ux, uy, uz, vx, vy, vz) => { const a = uy * vz - uz * vy, b = uz * vx - ux * vz, c = ux * vy - uy * vx; let d = 64; if (focus) { const dx = Math.max(0, Math.abs(x) - focus.x), dz = Math.max(0, focus.z0 - z, z - focus.z1); d += dx * dx + dz * dz; } return Math.max(0, Math.min(250, ((Math.log2(a * a + b * b + c * c + 1e-24) * 0.25 - Math.log2(d)) * 6 + 245) | 0)); };
  if (all > cap) {
    const H = new Float64Array(256); for (const m of meshes) { const { pos, idx } = m, total = idx ? idx.length : pos.length / 3; if (m.keep) { H[255] += total / 3; continue; } for (let k = 0; k < m.inst.length; k += 16) { const M = m.inst.subarray(k, k + 16); for (let t = 0; t + 2 < total; t += 3) { const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3, e = (i, j) => pos[i] * M[j] + pos[i + 1] * M[4 + j] + pos[i + 2] * M[8 + j] + M[12 + j], x = e(a, 0), y = e(a, 1), z = e(a, 2); H[weigh(x, y, z, e(b, 0) - x, e(b, 1) - y, e(b, 2) - z, e(c, 0) - x, e(c, 1) - y, e(c, 2) - z)]++; if ((++work0 & 2047) === 0) yield; } } }
    let sum = 0; for (let b = 255; b >= 0; b--) { sum += H[b]; if (sum > cap) { cut = b; break; } }
  }
  // ---- world-space soup
  const V = new Float32Array(cap * 9), NM = new Uint32Array(cap * 2), MT = new Uint16Array(cap), lo = new Float32Array(cap * 3), hi = new Float32Array(cap * 3); let n = 0, work = 0;
  const p = new Float64Array(9), q = new Float64Array(9);
  for (const m of meshes) {
    const { pos, nor, idx } = m, total = idx ? idx.length : pos.length / 3;
    for (let k = 0; k < m.inst.length; k += 16) {
      const M = m.inst.subarray(k, k + 16), a = M[0], b = M[1], c = M[2], d = M[4], e = M[5], f = M[6], g = M[8], h = M[9], i = M[10], x = M[12], y = M[13], z = M[14], flip = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) < 0;
      const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = c * h - b * i, E = a * i - c * g, F = b * g - a * h, G = b * f - c * e, H = c * d - a * f, I = a * e - b * d; // cofactors: normal matrix
      for (const r of m.mats) for (let t = r.start; t + 2 < Math.min(r.start + r.count, total) && n < cap; t += 3) {
        for (let j = 0; j < 3; j++) { const w = t + (flip ? (j ? 3 - j : 0) : j), v = (idx ? idx[w] : w) * 3, X = pos[v], Y = pos[v + 1], Z = pos[v + 2]; p[j * 3] = a * X + d * Y + g * Z + x; p[j * 3 + 1] = b * X + e * Y + h * Z + y; p[j * 3 + 2] = c * X + f * Y + i * Z + z;
          if (nor) { const u = nor[v], s = nor[v + 1], o = nor[v + 2], S = flip ? -1 : 1; q[j * 3] = (A * u + D * s + G * o) * S; q[j * 3 + 1] = (B * u + E * s + H * o) * S; q[j * 3 + 2] = (C * u + F * s + I * o) * S; } }
        const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (!(l > 1e-10)) continue; if (cut >= 0 && !m.keep && weigh(p[0], p[1], p[2], ux, uy, uz, vx, vy, vz) <= cut) { if ((++work & 511) === 0) yield; continue; } nx /= l; ny /= l; nz /= l;
        // shared vertices of low-poly proxies carry averaged normals: keep them only where the surface really is smooth
        let n0 = 0, n1 = 0, n2 = 0; for (let j = 0; j < 3; j++) { let u = nx, s = ny, o = nz; if (nor) { const L = Math.hypot(q[j * 3], q[j * 3 + 1], q[j * 3 + 2]) || 1, U = q[j * 3] / L, S = q[j * 3 + 1] / L, O = q[j * 3 + 2] / L; if (U * nx + S * ny + O * nz > 0.8) { u = U; s = S; o = O; } } const e8 = oct8(u, s, o); if (j === 0) n0 = e8; else if (j === 1) n1 = e8; else n2 = e8; }
        for (let j = 0; j < 9; j++) V[n * 9 + j] = p[j]; NM[n * 2] = (r.id | (n0 << 16)) >>> 0; NM[n * 2 + 1] = (n1 | (n2 << 16)) >>> 0; MT[n] = r.id;
        for (let j = 0; j < 3; j++) { lo[n * 3 + j] = Math.min(V[n * 9 + j], V[n * 9 + 3 + j], V[n * 9 + 6 + j]); hi[n * 3 + j] = Math.max(V[n * 9 + j], V[n * 9 + 3 + j], V[n * 9 + 6 + j]); }
        n++; if ((++work & 511) === 0) yield;
      }
    }
  }
  // ---- binary tree, 12-bin SAH. Leaves of up to 4.
  const ord = new Uint32Array(n); for (let i = 0; i < n; i++) ord[i] = i; const nb = Math.max(1, 2 * n), bb = new Float32Array(nb * 6), L = new Int32Array(nb), R = new Int32Array(nb), S = new Int32Array(nb), K = new Int32Array(nb); let nn = 1; S[0] = 0; K[0] = n;
  const BINS = 12, bc = new Int32Array(BINS), bbx = new Float64Array(BINS * 6), rA = new Float64Array(BINS), rN = new Int32Array(BINS), box = new Float64Array(6), cb = new Float64Array(6);
  const reset = (a, o = 0) => { a[o] = a[o + 1] = a[o + 2] = Infinity; a[o + 3] = a[o + 4] = a[o + 5] = -Infinity; }, half = (a, o = 0) => { const x = a[o + 3] - a[o], y = a[o + 4] - a[o + 1], z = a[o + 5] - a[o + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const grow = (a, o, b, k) => { for (let j = 0; j < 3; j++) { if (b[k + j] < a[o + j]) a[o + j] = b[k + j]; if (b[k + 3 + j] > a[o + 3 + j]) a[o + 3 + j] = b[k + 3 + j]; } };
  const stack = [0];
  while (stack.length) {
    const id = stack.pop(), s = S[id], c = K[id]; reset(box); reset(cb);
    for (let i = s; i < s + c; i++) { const t = ord[i] * 3; for (let j = 0; j < 3; j++) { const a = lo[t + j], b = hi[t + j], m = (a + b) * 0.5; if (a < box[j]) box[j] = a; if (b > box[j + 3]) box[j + 3] = b; if (m < cb[j]) cb[j] = m; if (m > cb[j + 3]) cb[j + 3] = m; } }
    for (let j = 0; j < 6; j++) bb[id * 6 + j] = box[j]; work += c; if (work > 4096) { work = 0; yield; }
    if (c <= 1) { L[id] = -1; continue; }
    let best = Infinity, ax = -1, at = 0; const area = half(box) || 1e-12;
    for (let j = 0; j < 3; j++) {
      const w = cb[j + 3] - cb[j]; if (!(w > 1e-7)) continue; const k = BINS * 0.9999 / w; bc.fill(0); for (let b = 0; b < BINS; b++) reset(bbx, b * 6);
      for (let i = s; i < s + c; i++) { const t = ord[i] * 3, b = ((lo[t + j] + hi[t + j]) * 0.5 - cb[j]) * k | 0, o = b * 6; bc[b]++; for (let a = 0; a < 3; a++) { if (lo[t + a] < bbx[o + a]) bbx[o + a] = lo[t + a]; if (hi[t + a] > bbx[o + a + 3]) bbx[o + a + 3] = hi[t + a]; } }
      reset(box); let m = 0; for (let b = BINS - 1; b > 0; b--) { grow(box, 0, bbx, b * 6); m += bc[b]; rA[b] = half(box); rN[b] = m; }
      reset(box); m = 0; for (let b = 0; b < BINS - 1; b++) { grow(box, 0, bbx, b * 6); m += bc[b]; if (!m || !rN[b + 1]) continue; const cost = half(box) * m + rA[b + 1] * rN[b + 1]; if (cost < best) { best = cost; ax = j; at = b; } }
    }
    if (c <= 4 && (ax < 0 || 0.6 + best / area >= c)) { L[id] = -1; continue; }
    let mid;
    if (ax < 0) mid = s + (c >> 1);
    else { const k = BINS * 0.9999 / (cb[ax + 3] - cb[ax]); let i = s, j = s + c - 1; while (i <= j) { const t = ord[i] * 3; if (((lo[t + ax] + hi[t + ax]) * 0.5 - cb[ax]) * k <= at + 1 && (((lo[t + ax] + hi[t + ax]) * 0.5 - cb[ax]) * k | 0) <= at) i++; else { const x = ord[i]; ord[i] = ord[j]; ord[j--] = x; } } mid = i; if (mid === s || mid === s + c) mid = s + (c >> 1); }
    const a = nn++, b = nn++; L[id] = a; R[id] = b; S[a] = s; K[a] = mid - s; S[b] = mid; K[b] = s + c - mid; stack.push(a, b);
  }
  // ---- collapse to four children, breadth first so that the inner children of a node are neighbours
  const rows = (texels) => Math.max(1, Math.ceil(texels / TEX_W)), nMax = Math.max(1, nn), nodesTmp = new Uint32Array(nMax * 12), tris = new Uint32Array(rows(n * 3) * TEX_W * 4), F = new Float32Array(tris.buffer); let count = 1, nt = 0, depth = 1; const Q = new Int32Array(nMax), lev = new Uint8Array(nMax), ch = [0, 0, 0, 0]; Q[0] = 0;
  for (let at = 0; at < count; at++) {
    const id = Q[at], o = at * 12; let m = 0; if (L[id] < 0) ch[m++] = id; else { ch[m++] = L[id]; ch[m++] = R[id]; }
    while (m < 4) { let b = -1, ba = -1; for (let i = 0; i < m; i++) if (L[ch[i]] >= 0) { const a = half(bb, ch[i] * 6); if (a > ba) { ba = a; b = i; } } if (b < 0) break; const c = ch[b]; ch[b] = L[c]; ch[m++] = R[c]; }
    let ox = bb[id * 6], oy = bb[id * 6 + 1], oz = bb[id * 6 + 2]; const org = [ox, oy, oz], ex = [0, 0, 0], sc = [0, 0, 0]; if (!n) { nodesTmp[o + 5] = 0; break; }
    for (let j = 0; j < 3; j++) { const w = Math.max(bb[id * 6 + 3 + j] - org[j], 1e-6) * 1.0001 + Math.abs(org[j]) * 2e-7; ex[j] = Math.max(1, Math.min(254, Math.ceil(Math.log2(w / 254)) + 127)); sc[j] = 2 ** (ex[j] - 127); nodesTmp[o + j] = bits(org[j]); }
    const triBase = nt, childBase = count; let meta = 0, kids = 0; const B = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      if (i >= m) { for (let j = 0; j < 3; j++) B[j] = (B[j] | (255 << (i * 8))) >>> 0; continue; } // inverted box: never hit
      const c = ch[i]; for (let j = 0; j < 3; j++) { const a = Math.max(0, Math.floor((bb[c * 6 + j] - org[j]) / sc[j] - 1e-3)), b = Math.min(255, Math.ceil((bb[c * 6 + 3 + j] - org[j]) / sc[j] + 1e-3)); B[j] = (B[j] | (a << (i * 8))) >>> 0; B[3 + j] = (B[3 + j] | (b << (i * 8))) >>> 0; }
      if (L[c] >= 0) { Q[count] = c; lev[count] = lev[at] + 1; if (lev[count] + 1 > depth) depth = lev[count] + 1; count++; meta = (meta | ((128 | kids++) << (i * 8))) >>> 0; }
      else { meta = (meta | ((((nt - triBase) << 3) | K[c]) << (i * 8))) >>> 0;
        for (let k = S[c]; k < S[c] + K[c]; k++) { const t = ord[k], v = t * 9, w = nt++ * 12; F[w] = V[v]; F[w + 1] = V[v + 1]; F[w + 2] = V[v + 2]; tris[w + 3] = NM[t * 2]; F[w + 4] = V[v + 3] - V[v]; F[w + 5] = V[v + 4] - V[v + 1]; F[w + 6] = V[v + 5] - V[v + 2]; tris[w + 7] = NM[t * 2 + 1]; F[w + 8] = V[v + 6] - V[v]; F[w + 9] = V[v + 7] - V[v + 1]; F[w + 10] = V[v + 8] - V[v + 2]; tris[w + 11] = 255; } }
    }
    nodesTmp[o + 3] = (ex[0] | (ex[1] << 8) | (ex[2] << 16) | ((triBase >>> 12) << 24)) >>> 0; nodesTmp[o + 4] = (childBase | ((triBase & 4095) << 20)) >>> 0; nodesTmp[o + 5] = meta; nodesTmp[o + 6] = B[0]; nodesTmp[o + 7] = B[1]; nodesTmp[o + 8] = B[2]; nodesTmp[o + 9] = B[3]; nodesTmp[o + 10] = B[4]; nodesTmp[o + 11] = B[5];
    if ((at & 1023) === 0) yield;
  }
  const nodes = new Uint32Array(rows(count * 3) * TEX_W * 4); nodes.set(nodesTmp.subarray(0, count * 12));
  return { nodes, tris, nNodes: count, nTris: n, depth, bounds: n ? Array.from(bb.subarray(0, 6)) : [0, 0, 0, 0, 0, 0] };
}

/** CPU traversal of the packed tree, the same walk as the shader (trace.glsl.js). For tests, tools and the probe bake. Returns distance or -1; hit.tri / hit.back are filled in. */
const _st = new Uint32Array(64), hitInfo = { tri: -1, back: false, steps: 0 };
export function raycast(b, ox, oy, oz, dx, dy, dz, tMax, any = false, info = hitInfo, backMin = 0) {
  const N = b.nodes, F = b._f || (b._f = new Float32Array(b.tris.buffer, b.tris.byteOffset, b.tris.length)), NF = b._nf || (b._nf = new Float32Array(N.buffer, N.byteOffset, N.length)), ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), st = _st; let sp = 0, cur = 0, best = tMax; info.tri = -1; info.steps = 0;
  if (!b.nTris) return -1;
  for (;;) {
    info.steps++;
    if (cur >= 0x80000000) {
      const c = (cur >>> 20) & 7, f = cur & 0xfffff;
      for (let k = f; k < f + c; k++) {
        const w = k * 12, ax = F[w + 4], ay = F[w + 5], az = F[w + 6], bx = F[w + 8], by = F[w + 9], bz = F[w + 10], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-14) continue;
        const inv = 1 / det, sx = ox - F[w], sy = oy - F[w + 1], sz = oz - F[w + 2], u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue; const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv; if (t <= (det < 0 ? backMin : 0) || t >= best) continue; best = t; info.tri = k; info.back = det < 0; if (any) return t;
      }
    } else {
      const o = cur * 12, e = N[o + 3], X = NF[o] - ox, Y = NF[o + 1] - oy, Z = NF[o + 2] - oz, sx = 2 ** ((e & 255) - 127), sy = 2 ** (((e >>> 8) & 255) - 127), sz = 2 ** (((e >>> 16) & 255) - 127), cb = N[o + 4] & 0xfffff, tb = (N[o + 4] >>> 20) | ((e >>> 24) << 12), meta = N[o + 5];
      for (let i = 3; i >= 0; i--) {
        const s = i * 8, m = (meta >>> s) & 255; if (!m) continue; const x0 = (X + ((N[o + 6] >>> s) & 255) * sx) * ix, x1 = (X + ((N[o + 9] >>> s) & 255) * sx) * ix, y0 = (Y + ((N[o + 7] >>> s) & 255) * sy) * iy, y1 = (Y + ((N[o + 10] >>> s) & 255) * sy) * iy, z0 = (Z + ((N[o + 8] >>> s) & 255) * sz) * iz, z1 = (Z + ((N[o + 11] >>> s) & 255) * sz) * iz;
        const t0 = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), t1 = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best); if (t0 > t1) continue;
        st[sp++] = m & 128 ? cb + (m & 3) : (0x80000000 | ((m & 7) << 20) | (tb + (m >> 3))) >>> 0;
      }
    }
    if (!sp) break; cur = st[--sp];
  }
  return info.tri >= 0 ? best : -1;
}
