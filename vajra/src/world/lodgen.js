// Coarser levels for kit pieces, made while a chapter is baked. The files stop at three levels, and the third of a carved elephant is still seven thousand triangles; seen from the next chapter it covers forty pixels.
//   await moreLods(pieces, bake)   gives every piece whose last level is heavier than it needs to be one or two more, in the baked form the instancer draws (pos nor uv col idx n). Each is made once per session.
// Kept vertices are the piece's own, with their texture coordinates and baked shadow, so the surface looks the same. The error allowed is about one pixel at the distance where the level takes over (see K in instancer.js).
import { MeshoptSimplifier as S } from '../../vendor/three/addons/libs/meshopt_simplifier.module.js';

export const LEVELS = 5; // what a piece may have at most, its own three included
const DONE = new WeakSet(), ENOUGH = 90, KEEP = 0.2;
/** One part with about `keep` of its triangles, error at most `err` metres; null when there is nothing to win. */
export function thin(b, keep, err) {
  const n = b.n, N = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) N[i * 3 + c] = b.nor[i * 4 + c] / 32767;
  const want = Math.min(b.idx.length, Math.max(4, Math.round(b.idx.length / 3 * keep)) * 3), [ix] = S.simplifyWithAttributes(Uint32Array.from(b.idx), b.pos, 3, N, 3, [0.08, 0.08, 0.08], null, want, err, ['ErrorAbsolute', 'Permissive', 'Prune']);
  const map = new Int32Array(n).fill(-1), idx = new Uint32Array(ix.length); let m = 0; for (let i = 0; i < ix.length; i++) { const v = ix[i]; if (map[v] < 0) map[v] = m++; idx[i] = map[v]; }
  const o = { pos: new Float32Array(m * 3), nor: new Int16Array(m * 4), uv: new Float32Array(m * 2), col: new Uint8Array(m * 4), idx, n: m };
  for (let v = 0; v < n; v++) { const k = map[v]; if (k < 0) continue; for (let c = 0; c < 3; c++) o.pos[k * 3 + c] = b.pos[v * 3 + c]; for (let c = 0; c < 4; c++) { o.nor[k * 4 + c] = b.nor[v * 4 + c]; o.col[k * 4 + c] = b.col[v * 4 + c]; } o.uv[k * 2] = b.uv[v * 2]; o.uv[k * 2 + 1] = b.uv[v * 2 + 1]; }
  return o;
}
export const ready = () => S.ready;
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** pieces: the instancer's. baked(part, piece) -> the part in baked form. Works in slices, so nothing stutters while the next chapter is built in the background. */
export async function moreLods(pieces, baked) {
  if (!S.supported) return; await ready(); let t = performance.now();
  for (const p of pieces) {
    if (!p || DONE.has(p) || p.standIn || p.lods.length < 3) continue; DONE.add(p);
    while (p.lods.length < LEVELS) {
      const last = p.lods[p.lods.length - 1], T = last.tris; if (T < ENOUGH) break; const err = p.radius / Math.sqrt(T) * 1.2, parts = []; let tris = 0;
      try { for (const q of last.parts) { const b = baked(q, p), o = thin(b, KEEP, err); if (!o.idx.length) continue; tris += o.idx.length / 3; parts.push({ mesh: q.mesh, material: q.material, baked: o, made: true }); } } catch (e) { console.warn('[lodgen]', p.name, e.message); break; }
      if (!parts.length || tris > T * 0.62) break; p.lods.push({ parts, tris, level: p.lods.length, made: true }); if (performance.now() - t > 7) { await breathe(); t = performance.now(); }
    }
  }
}
