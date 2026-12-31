// The per-frame uniform block. Every patched material, every full-screen pass and any custom ShaderMaterial that includes FRAME_GLSL
// reads it for free: it is uploaded once per frame and stays bound to binding point 0 (GLSL ES 3.00's default for every block).
// All matrices are column-major. "prev" always means the previously rendered frame. Projection is unjittered unless the name says otherwise.
export const MAX_POINT = 16, MAX_SPOT = 2;
const FIELDS = [
  ['mat4', 'uView'], ['mat4', 'uProj'], ['mat4', 'uProjJ'], ['mat4', 'uInvProj'], ['mat4', 'uInvView'], ['mat4', 'uViewProj'], ['mat4', 'uInvViewProj'],
  ['mat4', 'uPrevViewProj'], ['mat4', 'uPrevInvViewProj'], ['mat4', 'uPrevView'],
  ['vec4', 'uRes'],        // render size: w, h, 1/w, 1/h
  ['vec4', 'uOutRes'],     // output size: w, h, 1/w, 1/h
  ['vec4', 'uJitter'],     // xy: this frame's sample offset in uv units (true uv of a pixel = pixel uv + uJitter.xy), zw: previous frame's
  ['vec4', 'uClip'],       // near, far, tan(fovY/2)*aspect, tan(fovY/2)
  ['vec3', 'uCamPos'], ['float', 'uTime'],
  ['vec3', 'uPrevCamPos'], ['float', 'uPrevTime'],
  ['vec3', 'uWind'], ['float', 'uGust'],           // wind: direction x strength (m/s-ish, 1 = breeze, 6 = storm)
  ['float', 'uWetness'], ['float', 'uRainRipple'], ['float', 'uSnow'], ['float', 'uDust'],
  ['float', 'uFrame'], ['float', 'uDt'], ['float', 'uExposure'], ['float', 'uCut'],
  ['vec3', 'uSunDir'], ['float', 'uIsMoon'],        // direction TO the key light
  ['vec3', 'uSunColor'], ['float', 'uSunSoft'],     // colour x intensity (irradiance at normal incidence); tangent of the penumbra half angle
  ['vec3', 'uFogColor'], ['float', 'uFogDensity'],
  ['float', 'uHaze'], ['float', 'uCloudCover'], ['float', 'uFogHeight'], ['float', 'uFogBase'],
  ['vec4', 'uSkyA'], ['vec4', 'uSkyB'], ['vec4', 'uSkyC'], // basic sky: sun dir + strength, moon dir + strength, night glow rgb + star strength
  ['vec4', 'uSkyD'],       // sun disc colour rgb, sky strength
  ['vec4', 'uSH', 9],      // irradiance SH, cosine convolved: envDiffuse(n)
  ['mat4', 'uShadowMat', 4], // world -> cascade local 0..1 cube
  ['vec4', 'uShadowInfo', 4], // texel size in metres, depth range in metres, split far distance, 1 if live
  ['vec4', 'uShadowCfg'],  // taps, atlas texel (1/size), cascade count, strength
  ['mat4', 'uHeroMat'], ['vec4', 'uHeroCfg'],        // hero light: world -> 0..1 clip (xyz/w); x: 1 + spot index (0 none), y: 1/size, z: near, w: far
  ['vec4', 'uLightN'],     // point count, spot count, 0, 0
  ['vec4', 'uPointPos', MAX_POINT], ['vec4', 'uPointCol', MAX_POINT], // xyz + radius; rgb candela + source radius
  ['vec4', 'uSpotPos', MAX_SPOT], ['vec4', 'uSpotDir', MAX_SPOT], ['vec4', 'uSpotCol', MAX_SPOT], // xyz + radius; dir + cosOuter; rgb + cosInner
];
const SIZE = { float: [4, 4], vec3: [16, 12], vec4: [16, 16], mat4: [16, 64] };
const layout = {}; let bytes = 0, body = '';
for (const [t, n, c] of FIELDS) {
  const [al, sz] = SIZE[t]; bytes = Math.ceil(bytes / al) * al; layout[n] = bytes / 4; bytes += sz * (c || 1);
  body += `  highp ${t} ${n}${c ? `[${c}]` : ''};\n`;
}
bytes = Math.ceil(bytes / 16) * 16;

/** Declare once per shader stage (needs #version 300 es). */
export const FRAME_GLSL = `#ifndef VJ_FRAME\n#define VJ_FRAME\nlayout(std140) uniform VajraFrame {\n${body}};\n#endif\n`;

export class FrameUBO {
  constructor() { this.data = new Float32Array(bytes / 4); this.at = layout; this.bytes = bytes; this.gl = null; this.buf = null; }
  init(gl) { this.gl = gl; this.buf = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this.buf); gl.bufferData(gl.UNIFORM_BUFFER, this.bytes, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.buf); }
  f(n, v, k = 0) { this.data[layout[n] + k] = v; }
  v3(n, v) { const o = layout[n], d = this.data; d[o] = v.x; d[o + 1] = v.y; d[o + 2] = v.z; }
  a3(n, a) { const o = layout[n], d = this.data; d[o] = a[0]; d[o + 1] = a[1]; d[o + 2] = a[2]; }
  v4(n, x, y, z, w, i = 0) { const o = layout[n] + i * 4, d = this.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = w; }
  m4(n, m, i = 0) { this.data.set(m.elements, layout[n] + i * 16); }
  arr(n, a) { this.data.set(a, layout[n]); }
  upload() { const gl = this.gl; gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.buf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data); }
  dispose() { if (this.buf) this.gl.deleteBuffer(this.buf); this.buf = null; }
}
