// Triangle soup -> binned-SAH binary tree -> 4-wide tree with 8-bit boxes. Same node layout as render/rt/bvh.js (whose builder this follows), but triangles keep their
// texture coordinates, full normals and a colour, which the photo path tracer needs and the game's rays do not.
//   Node, 3 RGBA32UI texels: see render/rt/bvh.js.
//   Triangle, 4 RGBA32UI texels:
//     0  v0.xyz | material (11 bits) | cutout (bit 11) | colour r7 g7 b6 (bits 12..31)
//     1  v1 - v0 | uv0 (2 x half)      2  v2 - v0 | uv1      3  n0, n1, n2 (2 x snorm16 octahedral) | uv2
// A generator: it yields about every 4000 triangles of work, so a caller can spend a few milliseconds of each frame on it.
export const TEX_W = 2048, MAX_TRIS = 1 << 20;
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), bits = (v) => { f32[0] = v; return u32[0]; };
const rows = (texels) => Math.max(1, Math.ceil(texels / TEX_W));

/** soup: { n, V: Float32Array(9n) corners, N: Uint32Array(3n) packed normals, A: Uint32Array(4n) word 0 of texel 0, uv0, uv1, uv2 } */
export function* buildTree(soup, progress = () => {}) {
  const { n, V, N, A } = soup, lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), ce = new Float32Array(n * 3); let work = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = V[i * 9 + j], b = V[i * 9 + 3 + j], c = V[i * 9 + 6 + j], l = Math.min(a, b, c), h = Math.max(a, b, c); lo[i * 3 + j] = l; hi[i * 3 + j] = h; ce[i * 3 + j] = (l + h) * 0.5; }
  yield;
  const ord = new Uint32Array(n), nb = Math.max(1, 2 * n), bb = new Float32Array(nb * 6), L = new Int32Array(nb), R = new Int32Array(nb), S = new Int32Array(nb), K = new Int32Array(nb); for (let i = 0; i < n; i++) ord[i] = i; let nn = 1, done = 0; K[0] = n;
  const BINS = 12, bc = new Int32Array(BINS), bx = new Float64Array(BINS * 6), rA = new Float64Array(BINS), rN = new Int32Array(BINS), box = new Float64Array(6), cb = new Float64Array(6);
  const reset = (a, o = 0) => { a[o] = a[o + 1] = a[o + 2] = Infinity; a[o + 3] = a[o + 4] = a[o + 5] = -Infinity; };
  const half = (a, o = 0) => { const x = a[o + 3] - a[o], y = a[o + 4] - a[o + 1], z = a[o + 5] - a[o + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const grow = (a, b, k) => { for (let j = 0; j < 3; j++) { if (b[k + j] < a[j]) a[j] = b[k + j]; if (b[k + 3 + j] > a[3 + j]) a[3 + j] = b[k + 3 + j]; } };
  const stack = [0];
  while (stack.length) {
    const id = stack.pop(), s = S[id], c = K[id]; reset(box); reset(cb);
    for (let i = s; i < s + c; i++) { const t = ord[i] * 3; for (let j = 0; j < 3; j++) { const a = lo[t + j], b = hi[t + j], m = ce[t + j]; if (a < box[j]) box[j] = a; if (b > box[j + 3]) box[j + 3] = b; if (m < cb[j]) cb[j] = m; if (m > cb[j + 3]) cb[j + 3] = m; } }
    for (let j = 0; j < 6; j++) bb[id * 6 + j] = box[j]; work += c; if (work > 12000) { work = 0; progress(done / Math.max(1, n)); yield; }
    if (c <= 1) { L[id] = -1; done += c; continue; }
    let best = Infinity, ax = -1, at = 0; const area = half(box) || 1e-12;
    for (let j = 0; j < 3; j++) {
      const w = cb[j + 3] - cb[j]; if (!(w > 1e-7)) continue; const k = BINS * 0.9999 / w, c0 = cb[j]; bc.fill(0); for (let b = 0; b < BINS; b++) reset(bx, b * 6);
      for (let i = s; i < s + c; i++) { const t = ord[i] * 3, b = (ce[t + j] - c0) * k | 0, o = b * 6; bc[b]++; for (let a = 0; a < 3; a++) { const l = lo[t + a], h = hi[t + a]; if (l < bx[o + a]) bx[o + a] = l; if (h > bx[o + a + 3]) bx[o + a + 3] = h; } }
      reset(box); let m = 0; for (let b = BINS - 1; b > 0; b--) { grow(box, bx, b * 6); m += bc[b]; rA[b] = half(box); rN[b] = m; }
      reset(box); m = 0; for (let b = 0; b < BINS - 1; b++) { grow(box, bx, b * 6); m += bc[b]; if (!m || !rN[b + 1]) continue; const cost = half(box) * m + rA[b + 1] * rN[b + 1]; if (cost < best) { best = cost; ax = j; at = b; } }
      if (c > 60000) yield;
    }
    if (c <= 4 && (ax < 0 || 0.6 + best / area >= c)) { L[id] = -1; done += c; continue; }
    let mid;
    if (ax < 0) mid = s + (c >> 1);
    else { const k = BINS * 0.9999 / (cb[ax + 3] - cb[ax]), c0 = cb[ax]; let i = s, j = s + c - 1; while (i <= j) { if (((ce[ord[i] * 3 + ax] - c0) * k | 0) <= at) i++; else { const x = ord[i]; ord[i] = ord[j]; ord[j--] = x; } } mid = i; if (mid === s || mid === s + c) mid = s + (c >> 1); }
    const a = nn++, b = nn++; L[id] = a; R[id] = b; S[a] = s; K[a] = mid - s; S[b] = mid; K[b] = s + c - mid; stack.push(a, b);
  }
  // collapse to four children, breadth first, so that the inner children of a node are neighbours
  const tmp = new Uint32Array(nn * 12), tris = new Uint32Array(rows(n * 4) * TEX_W * 4), F = new Float32Array(tris.buffer), Q = new Int32Array(nn), lev = new Uint8Array(nn), ch = [0, 0, 0, 0]; let count = 1, nt = 0, depth = 1;
  for (let at = 0; at < count && n; at++) {
    const id = Q[at], o = at * 12; let m = 0; if (L[id] < 0) ch[m++] = id; else { ch[m++] = L[id]; ch[m++] = R[id]; }
    while (m < 4) { let b = -1, ba = -1; for (let i = 0; i < m; i++) if (L[ch[i]] >= 0) { const a = half(bb, ch[i] * 6); if (a > ba) { ba = a; b = i; } } if (b < 0) break; const c = ch[b]; ch[b] = L[c]; ch[m++] = R[c]; }
    const org = [bb[id * 6], bb[id * 6 + 1], bb[id * 6 + 2]], ex = [0, 0, 0], sc = [0, 0, 0];
    for (let j = 0; j < 3; j++) { const w = Math.max(bb[id * 6 + 3 + j] - org[j], 1e-6) * 1.0001 + Math.abs(org[j]) * 2e-7; ex[j] = Math.max(1, Math.min(254, Math.ceil(Math.log2(w / 254)) + 127)); sc[j] = 2 ** (ex[j] - 127); tmp[o + j] = bits(org[j]); }
    const triBase = nt, childBase = count; let meta = 0, kids = 0; const B = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      if (i >= m) { for (let j = 0; j < 3; j++) B[j] = (B[j] | (255 << (i * 8))) >>> 0; continue; } // inverted box: never hit
      const c = ch[i]; for (let j = 0; j < 3; j++) { const a = Math.max(0, Math.floor((bb[c * 6 + j] - org[j]) / sc[j] - 1e-3)), b = Math.min(255, Math.ceil((bb[c * 6 + 3 + j] - org[j]) / sc[j] + 1e-3)); B[j] = (B[j] | (a << (i * 8))) >>> 0; B[3 + j] = (B[3 + j] | (b << (i * 8))) >>> 0; }
      if (L[c] >= 0) { Q[count] = c; lev[count] = lev[at] + 1; if (lev[count] + 1 > depth) depth = lev[count] + 1; count++; meta = (meta | ((128 | kids++) << (i * 8))) >>> 0; }
      else { meta = (meta | ((((nt - triBase) << 3) | K[c]) << (i * 8))) >>> 0;
        for (let k = S[c]; k < S[c] + K[c]; k++) { const t = ord[k], v = t * 9, w = nt++ * 16; for (let j = 0; j < 3; j++) { F[w + j] = V[v + j]; F[w + 4 + j] = V[v + 3 + j] - V[v + j]; F[w + 8 + j] = V[v + 6 + j] - V[v + j]; tris[w + 12 + j] = N[t * 3 + j]; tris[w + 3 + j * 4] = A[t * 4 + j]; } tris[w + 15] = A[t * 4 + 3]; } }
    }
    tmp[o + 3] = (ex[0] | (ex[1] << 8) | (ex[2] << 16) | ((triBase >>> 12) << 24)) >>> 0; tmp[o + 4] = (childBase | ((triBase & 4095) << 20)) >>> 0; tmp[o + 5] = meta; for (let j = 0; j < 6; j++) tmp[o + 6 + j] = B[j];
    if ((at & 2047) === 0) yield;
  }
  const nodes = new Uint32Array(rows(count * 3) * TEX_W * 4); nodes.set(tmp.subarray(0, count * 12)); progress(1);
  return { nodes, tris, nNodes: count, nTris: n, depth };
}
