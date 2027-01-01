// Third-party packages live in the work folder, not in the repo; build.sh installs them.
import { createRequire } from 'node:module'; import { pathToFileURL, fileURLToPath } from 'node:url'; import path from 'node:path';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const S = process.env.NATURE_SCRATCH || '/tmp/claude-0/s/735038816255/scratchpad/nature';
const req = createRequire(path.join(S, 'node/x.js'));
const get = async (n) => { let p; try { p = req.resolve(n); } catch { p = path.join(S, 'node/node_modules', n); } const m = await import(pathToFileURL(p).href); return m; };
export const core = await get('@gltf-transform/core'), ext = await get('@gltf-transform/extensions'), fn = await get('@gltf-transform/functions');
export const mo = await get('meshoptimizer'); export const sharp = (await get('sharp')).default;
export const THREE = await import(pathToFileURL(path.join(S, 'node/node_modules/three/build/three.module.js')).href);
export const bvhLib = await import(pathToFileURL(path.join(S, 'node/node_modules/three-mesh-bvh/build/index.module.js')).href);
await mo.MeshoptSimplifier.ready; await mo.MeshoptEncoder.ready; await mo.MeshoptDecoder.ready;
