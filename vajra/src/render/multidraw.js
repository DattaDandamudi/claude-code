// Browsers without WEBGL_multi_draw (Firefox, older Safari). three would send every entry of a batch as a draw call of its own, thousands a frame.
//   multiDraw(renderer) -> true when the browser lacks it     three then gets a stand-in that turns every run of equal ranges in a list into one instanced draw.
// The lists have to be sorted so that equal ranges stand side by side (world/instancer.js does that when G.render.runs is set). Call again after a context restore: three makes its table of extensions anew.
// In the shader the number of a draw is then the first entry of the run plus the instance. Where the browser has the extension neither line below is compiled.
import { ShaderChunk } from 'three';

const NAME = 'WEBGL_multi_draw', CHUNK = '#define gl_DrawID _gl_DrawID';
if (ShaderChunk.batching_pars_vertex.includes(CHUNK + '\n')) ShaderChunk.batching_pars_vertex = ShaderChunk.batching_pars_vertex.replace(CHUNK, '#define gl_DrawID ( _gl_DrawID + gl_InstanceID )'); else console.warn('[render] three\'s batching chunk has changed: no instanced stand-in for multi-draw');

export function multiDraw(renderer) {
  const E = renderer.extensions, gl = renderer.getContext(); if (E.has(NAME)) return false; const get = E.get, at = new WeakMap(), info = renderer.info.render;
  const shim = { multiDrawElementsWEBGL(mode, counts, co, type, starts, so, n) {
    const p = gl.getParameter(gl.CURRENT_PROGRAM); let u = at.get(p); if (u === undefined) at.set(p, (u = gl.getUniformLocation(p, '_gl_DrawID')));
    for (let i = 0; i < n; ) { const s = starts[so + i], c = counts[co + i]; let k = i + 1; while (k < n && starts[so + k] === s && counts[co + k] === c) k++; gl.uniform1i(u, i); gl.drawElementsInstanced(mode, c, type, s, k - i); if (i) info.calls++; i = k; } // three counts the whole list as one call
  } };
  E.get = (n) => (n === NAME ? shim : get(n)); return true;
}
