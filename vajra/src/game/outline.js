// Enemies with a bright edge, for whoever asks for it (accessibility.enemyOutline): their own materials light up where they turn away from the eye, in every light and against every wall.
// One uniform for the husks, the brutes, the spitters, Shushna and the yantra; Vritra brings his own edge (boss/vritra/rim.js) and only takes the colour from here. Switched off it costs one comparison per pixel of an enemy.
//   outlined(material)   after patch(); safe to call twice      outlineAll(root)   every standard material below root      edge(G)   once per frame: follows the setting and the exposure
import * as THREE from 'three';
import { patch, isPatched } from '../render/materials/patch.js';

export const OUT = { value: new THREE.Vector4(0, 0, 0, 0) }; // colour, already divided by the exposure, and how much of it
const TINT = [0.66, 1.0, 1.08], POWER = 1.5, done = new WeakSet(), ANCHOR = '  float specOcc = specOcclusion'; // a cold light: nothing else in these places is that colour, and nobody confuses it with sand or ember, however he sees red and green

export function outlined(m) {
  if (!m || done.has(m)) return m; done.add(m); const base = m.onBeforeCompile, key = m.customProgramCacheKey; m.customProgramCacheKey = () => key.call(m) + '|edge';
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); if (!s.fragmentShader.includes(ANCHOR)) { console.warn('[outline] shader anchor missing in', m.name); return; } s.uniforms.uOutline = OUT;
    s.fragmentShader = s.fragmentShader.replace('void main() {', () => 'uniform vec4 uOutline;\nvoid main() {').replace(ANCHOR, () => `  if (uOutline.w > 0.0) { float e = 1.0 - saturate(mix(dot(N, V), dot(Ng, V), 0.6)); em += uOutline.rgb * (smoothstep(0.52, 0.80, e) + 0.05) * uOutline.w; }\n${ANCHOR}`);
  };
  m.needsUpdate = true; return m;
}
export function outlineAll(root) { root?.traverse?.((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { if (!m?.isMeshStandardMaterial || m.transparent) continue; if (!isPatched(m)) patch(m, m.userData?.vj || {}); outlined(m); } }); return root; }
let want = null;
export function edge(G) {
  if (want === null) { const read = () => { try { want = !!G.settings?.get?.('accessibility.enemyOutline'); } catch { want = false; } }; read(); G.events?.on?.('settings:changed', read); G.events?.on?.('settings:reset', read); }
  const X = want ? POWER / Math.max(0.05, G.render?.env?.exposureEstimate ?? 1) : 0; OUT.value.set(TINT[0] * X, TINT[1] * X, TINT[2] * X, want ? 1 : 0); return want;
}
