// Builds the ray-tracing BVH off the main thread. Module worker with relative imports only: import maps do not reach workers.
import { build } from './bvh.js';
postMessage({ type: 'ready' });
const jobs = new Map();
onmessage = async ({ data: m }) => {
  if (m.type === 'mesh') { let j = jobs.get(m.job); if (!j) jobs.set(m.job, (j = [])); j.push(m.mesh); return; }
  if (m.type === 'cancel') { jobs.delete(m.job); return; }
  if (m.type !== 'build') return;
  try {
    const t0 = performance.now(), g = build(jobs.get(m.job) || [], m.opts); jobs.delete(m.job); let r; do r = g.next(); while (!r.done); const b = r.value; b.ms = performance.now() - t0;
    delete b._f; delete b._nf; postMessage({ type: 'done', job: m.job, bvh: b }, [b.nodes.buffer, b.tris.buffer]);
  } catch (e) { postMessage({ type: 'error', job: m.job, message: String(e?.stack || e) }); }
};
