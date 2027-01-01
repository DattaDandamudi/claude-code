// Third-party packages live in the scratch folder, not in the repo; build.sh installs them.
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
export const S = process.env.HERO_SCRATCH || '/tmp/claude-0/s/735038816255/scratchpad/hero';
const req = createRequire(path.join(S, 'node/x.js')); const get = async (n) => { let p; try { p = req.resolve(n); } catch { p = path.join(S, 'node/node_modules', n); } return import(pathToFileURL(p).href); };
export const mo = await get('meshoptimizer');
await mo.MeshoptSimplifier.ready; await mo.MeshoptEncoder.ready; await mo.MeshoptDecoder.ready;
