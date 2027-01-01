// Coarser levels for kit pieces, made while a chapter is baked. The files stop at three levels, and the third of a carved elephant is still seven thousand triangles; seen from the next chapter it covers forty pixels.
// The files also jump: a plinth goes from 4000 triangles to 860, so a hundred of them stay at 4000 long after nobody could tell. Levels in between are put where the jump is wide; they take nothing from what is near, and make each change smaller.
//   await moreLods(pieces, bake)   gives every piece that is worth it up to three levels in between and two behind its last, in the baked form the instancer draws (pos nor uv col idx n). Each is made once per session.
// Kept vertices are the piece's own, with their texture coordinates and baked shadow, so the surface looks the same. The error allowed is about one pixel at the distance where the level takes over (see K in instancer.js).
import { MeshoptSimplifier as S } from '../../vendor/three/addons/libs/meshopt_simplifier.module.js';

export const LEVELS = 8; // what a piece may have at most, its own three included
const DONE = new WeakSet(), ENOUGH = 90, KEEP = 0.2, WIDE = 2.6, BETWEEN = 3, BEHIND = 2, HEAVY = 60000; // HEAVY: a part above this would take longer than a frame or two to thin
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
/** A whole level thinned, or null. */
function step(p, from, keep, err, baked) {
  const parts = []; let tris = 0; try { for (const q of from.parts) { const b = q.baked || baked(q, p), o = thin(b, keep, err); if (!o.idx.length) continue; tris += o.idx.length / 3; parts.push({ mesh: q.mesh, material: q.material, baked: o, made: true }); } } catch (e) { console.warn('[lodgen]', p.name, e.message); return null; }
  return parts.length ? { parts, tris, level: 0, made: true } : null;
}
/** pieces: the instancer's. baked(part, piece) -> the part in baked form. Works in slices, so nothing stutters while the next chapter is built in the background. */
export async function moreLods(pieces, baked) {
  if (!S.supported) return; await ready(); let t = performance.now();
  for (const p of pieces) {
    if (!p || DONE.has(p) || p.standIn || p.lods.length < 3) continue; DONE.add(p);
    for (let n = 0, skip = new Set(); n < BETWEEN; ) { // the widest jump first, weighed by what it costs
      let at = -1, best = 0; for (let i = 0; i + 1 < p.lods.length; i++) { const A = p.lods[i], q = A.tris / p.lods[i + 1].tris; if (q > WIDE && A.tris > 700 && !skip.has(A) && A.tris * q > best && A.parts.every((o) => (o.mesh.geometry.index?.count || 0) / 3 < HEAVY)) { best = A.tris * q; at = i; } } if (at < 0) break;
      const A = p.lods[at], q = A.tris / p.lods[at + 1].tris, L = step(p, A, q > 7.5 ? 1 / Math.cbrt(q) : 1 / Math.sqrt(q), p.radius / Math.sqrt(A.tris) * 0.7, baked); if (!L || L.tris > A.tris * 0.75 || L.tris < p.lods[at + 1].tris * 1.25) { skip.add(A); continue; } p.lods.splice(at + 1, 0, L); n++; if (performance.now() - t > 7) { await breathe(); t = performance.now(); }
    }
    for (let n = 0; n < BEHIND && p.lods.length < LEVELS; n++) {
      const last = p.lods[p.lods.length - 1], T = last.tris; if (T < ENOUGH) break; const L = step(p, last, KEEP, p.radius / Math.sqrt(T) * 1.2, baked); if (!L || L.tris > T * 0.62) break; p.lods.push(L); if (performance.now() - t > 7) { await breathe(); t = performance.now(); }
    }
    p.lods.forEach((l, i) => { l.level = i; });
  }
}
