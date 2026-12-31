// Bounding volume hierarchy builder. One self-contained function, so it can be stringified into a blob worker: a module worker could not
// resolve the import map, and blob workers also run inside a sandboxed frame. Output uses three-mesh-bvh's packed node layout
// (32 bytes: 6 floats min/max; leaf: u32 offset, u16 count, u16 0xFFFF; inner: u32 right child in words, u32 axis; left child follows its parent),
// so MeshBVH.deserialize can adopt it.

/** tris: Float32Array, 9 floats per triangle. tag: Uint32Array, one per triangle. Both come back reordered so a leaf is a contiguous run. */
export function buildBVH(tris, tag, leafMax = 4) {
  const n = (tris.length / 9) | 0, BINS = 14;
  const f32 = new Float32Array(Math.max(1, 2 * n - 1) * 8), u32 = new Uint32Array(f32.buffer), u16 = new Uint16Array(f32.buffer);
  const box = new Float32Array(n * 6), order = new Uint32Array(n);
  for (let i = 0, t = 0, b = 0; i < n; i++, t += 9, b += 6) {
    order[i] = i;
    for (let a = 0; a < 3; a++) { const p = tris[t + a], q = tris[t + 3 + a], r = tris[t + 6 + a]; box[b + a] = Math.min(p, q, r); box[b + 3 + a] = Math.max(p, q, r); }
  }
  const binN = new Int32Array(BINS), binB = new Float64Array(BINS * 6), right = new Float64Array(BINS);
  const area = (x0, y0, z0, x1, y1, z1) => { const x = x1 - x0, y = y1 - y0, z = z1 - z0; return x < 0 ? 0 : x * y + y * z + z * x; };
  const stack = [0, n, -1, 0]; let used = 0;
  while (stack.length) {
    const depth = stack.pop(), parent = stack.pop(), count = stack.pop(), start = stack.pop(), node = used++ * 8;
    if (parent >= 0) u32[parent + 6] = node;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = start; i < start + count; i++) {
      const b = order[i] * 6, ax = box[b], ay = box[b + 1], az = box[b + 2], bx = box[b + 3], by = box[b + 4], bz = box[b + 5], cx = ax + bx, cy = ay + by, cz = az + bz;
      if (ax < x0) x0 = ax; if (ay < y0) y0 = ay; if (az < z0) z0 = az; if (bx > x1) x1 = bx; if (by > y1) y1 = by; if (bz > z1) z1 = bz;
      if (cx < cx0) cx0 = cx; if (cy < cy0) cy0 = cy; if (cz < cz0) cz0 = cz; if (cx > cx1) cx1 = cx; if (cy > cy1) cy1 = cy; if (cz > cz1) cz1 = cz;
    }
    f32[node] = x0; f32[node + 1] = y0; f32[node + 2] = z0; f32[node + 3] = x1; f32[node + 4] = y1; f32[node + 5] = z1;
    if (count <= leafMax) { u32[node + 6] = start; u16[node * 2 + 14] = count; u16[node * 2 + 15] = 0xffff; continue; }
    // binned surface-area heuristic on the widest centroid axis; a plain median when that cannot separate them or the tree gets deep
    const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0, axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2, lo = axis === 0 ? cx0 : axis === 1 ? cy0 : cz0, ext = axis === 0 ? ex : axis === 1 ? ey : ez;
    let mid = start + (count >> 1);
    if (ext > 1e-6 && depth < 40) {
      const k = (BINS * 0.99999) / ext; binN.fill(0); for (let i = 0; i < BINS * 6; i += 6) { binB[i] = binB[i + 1] = binB[i + 2] = Infinity; binB[i + 3] = binB[i + 4] = binB[i + 5] = -Infinity; }
      for (let i = start; i < start + count; i++) {
        const b = order[i] * 6, q = ((box[b + axis] + box[b + 3 + axis] - lo) * k) | 0, o = q * 6; binN[q]++;
        for (let a = 0; a < 3; a++) { if (box[b + a] < binB[o + a]) binB[o + a] = box[b + a]; if (box[b + 3 + a] > binB[o + 3 + a]) binB[o + 3 + a] = box[b + 3 + a]; }
      }
      let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity, c = 0;
      for (let q = BINS - 1; q > 0; q--) { const o = q * 6; ax = Math.min(ax, binB[o]); ay = Math.min(ay, binB[o + 1]); az = Math.min(az, binB[o + 2]); bx = Math.max(bx, binB[o + 3]); by = Math.max(by, binB[o + 4]); bz = Math.max(bz, binB[o + 5]); c += binN[q]; right[q] = area(ax, ay, az, bx, by, bz) * c; }
      ax = ay = az = Infinity; bx = by = bz = -Infinity; c = 0; let best = Infinity, cut = -1;
      for (let q = 0; q < BINS - 1; q++) { const o = q * 6; ax = Math.min(ax, binB[o]); ay = Math.min(ay, binB[o + 1]); az = Math.min(az, binB[o + 2]); bx = Math.max(bx, binB[o + 3]); by = Math.max(by, binB[o + 4]); bz = Math.max(bz, binB[o + 5]); c += binN[q]; const cost = area(ax, ay, az, bx, by, bz) * c + right[q + 1]; if (c > 0 && c < count && cost < best) { best = cost; cut = q; } }
      if (cut >= 0) {
        let i = start, j = start + count - 1;
        while (i <= j) { const b = order[i] * 6; if ((((box[b + axis] + box[b + 3 + axis] - lo) * k) | 0) <= cut) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; } }
        mid = i;
      }
    }
    u32[node + 7] = axis;
    stack.push(mid, start + count - mid, node, depth + 1, start, mid - start, -1, depth + 1); // left is popped next, so it lands right after its parent
  }
  const outT = new Float32Array(n * 9), outG = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const s = order[i] * 9, d = i * 9; for (let a = 0; a < 9; a++) outT[d + a] = tris[s + a]; outG[i] = tag[order[i]]; }
  return { nodes: f32.buffer.slice(0, used * 32), tris: outT, tag: outG };
}

let worker, seq = 0; const waiting = new Map();
/** Same result, off the main thread when a blob worker is allowed; resolves on this thread otherwise. Takes ownership of both arrays. */
/** Set to false by assets.js when a test worker never answered, so nobody waits for one again. */
export const workers = { ok: null };
export function buildBVHAsync(tris, tag) {
  if (workers.ok === false) return new Promise((r) => setTimeout(() => r(buildBVH(tris, tag))));
  if (worker === undefined) {
    try {
      const url = URL.createObjectURL(new Blob([`${buildBVH.toString()}\nonmessage=(e)=>{const{id,tris,tag}=e.data;try{const r=buildBVH(tris,tag);postMessage({id,r},[r.nodes,r.tris.buffer,r.tag.buffer])}catch(x){postMessage({id,error:String(x)})}}`], { type: 'text/javascript' }));
      worker = new Worker(url); URL.revokeObjectURL && setTimeout(() => URL.revokeObjectURL(url), 10000);
      worker.onmessage = (e) => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (w) e.data.r ? w.ok(e.data.r) : w.fail(); };
      worker.onerror = () => { worker = null; for (const w of waiting.values()) w.fail(); waiting.clear(); };
    } catch { worker = null; }
  }
  if (!worker) return Promise.resolve(buildBVH(tris, tag));
  return new Promise((ok) => { // structured clone, not transfer: the originals stay here in case the worker is refused later
    const id = ++seq, local = () => ok(buildBVH(tris, tag)); let done = false; const timer = setTimeout(() => { if (!done) { waiting.delete(id); done = true; local(); } }, 8000);
    const once = (f) => (r) => { if (done) return; done = true; clearTimeout(timer); f(r); };
    waiting.set(id, { ok: once(ok), fail: once(local) }); worker.postMessage({ id, tris, tag });
  });
}
