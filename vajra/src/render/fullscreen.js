// Full-screen passes. Write only the interesting GLSL:
//
//   const mat = fsMaterial({ name: 'gtao', frag: `
//     void main() { float d = texture(tDepth, vUv).r; vec3 p = viewPosFromDepth(vUv, d); ... fragColor = vec4(ao); }`,
//     uniforms: { uRadius: { value: 0.6 } } });
//   ctx.fs(mat, target);        // target: WebGLRenderTarget | {rt, face, level} | null (canvas)
//
// What you get without asking: #version 300 es, highp, `in vec2 vUv`, `out vec4 fragColor` (set outputs: n for MRT: fragColor, fragColor1, ...),
// the frame uniform block (glsl/frame.js), COMMON + PHASE, and NOISE / ENV / SHADOW / BRDF / BLUE / WIND when you call something from them.
// Any sampler listed in AUTO below is declared and bound just by using its name. Your own uniforms: declare them in frag, pass values in `uniforms`.
import * as THREE from 'three';
import { FRAME_GLSL, COMMON, NOISE, BLUE, PHASE, ENV, SHADOW, BRDF, WIND } from './glsl/common.js';

/** sampler name -> [glsl type, getter(ctx)]. Missing textures bind three's black default. Prefer checking ctx.x in JS and setting a define. */
export const AUTO = {
  tColor: ['sampler2D', (c) => c.color], tNormalRough: ['sampler2D', (c) => c.normalRough], tVelocity: ['sampler2D', (c) => c.velocity], tSpecF: ['sampler2D', (c) => c.specF],
  tDepth: ['highp sampler2D', (c) => c.depth],             // device depth, nearest only
  tLinDepth: ['highp sampler2D', (c) => c.linDepth],       // R32F view distance in metres, nearest only
  tHdr: ['sampler2D', (c) => c.hdr],                       // the image so far, render size; a = reactive mask for TAA
  tHdrPrev: ['sampler2D', (c) => c.hdrPrev],               // last frame's resolved HDR at output size, before post
  tDepthPrev: ['highp sampler2D', (c) => c.depthPrev],     // last frame's linDepth
  tSceneColor: ['sampler2D', (c) => c.sceneColor], tSceneDepth: ['highp sampler2D', (c) => c.sceneDepth], // copies for refraction (stage water and later)
  tHdrOut: ['sampler2D', (c) => c.hdrOut],                 // post chain, output size
  tBlueNoise: ['highp sampler2D', (c) => c.blueNoise], tNoise: ['sampler2D', (c) => c.noiseTex],
  tEnv: ['highp samplerCube', (c) => c.env.tex],
  tShadow: ['highp sampler2DShadow', (c) => c.shadow.map], tShadowBlk: ['highp sampler2D', (c) => c.shadow.blockers], tHero: ['highp sampler2DShadow', (c) => c.shadow.heroMap],
  tAO: ['sampler2D', (c) => c.ao], tReflection: ['sampler2D', (c) => c.reflection], tGI: ['sampler2D', (c) => c.gi], tRtShadow: ['sampler2D', (c) => c.rtShadow],
  tBloom: ['sampler2D', (c) => c.bloom], tExposure: ['sampler2D', (c) => (c.exposure && c.exposure.isTexture ? c.exposure : null)],
};
const has = (src, re) => re.test(src);

const VERT = `precision highp float;\nin vec3 position;\nout vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, POSZ, 1.0); }\n`;

/** @param {{name?:string, frag:string, uniforms?:object, defines?:object, outputs?:number, blending?:number, z?:number, depthTest?:boolean, depthFunc?:number, head?:string}} o */
export function fsMaterial(o) {
  let body = (o.head || '') + '\n' + o.frag, lib = COMMON + PHASE;
  const wShadow = has(body, /\b(sunShadow|sunShadowFast|heroShadow|shadowCascade|shadowAtlas)\s*\(/), wEnvS = has(body, /\benvSpecular\s*\(/), wEnv = wEnvS || has(body, /\benvDiffuse\s*\(/);
  const wBlue = has(body, /\b(blue2|blueStatic)\s*\(/);
  let need = body; if (wShadow) need += ' tShadow tShadowBlk tHero '; if (wEnvS) need += ' tEnv '; if (wBlue) need += ' tBlueNoise ';
  const uniforms = { ...(o.uniforms || {}) }, auto = []; let decl = '';
  for (const n in AUTO) if (has(need, new RegExp(`\\b${n}\\b`)) && !uniforms[n]) { uniforms[n] = { value: null }; auto.push([uniforms[n], AUTO[n][1]]); decl += `uniform ${AUTO[n][0]} ${n};\n`; }
  if (has(body, /\b(hash\d\d|vnoise|pnoise|worley|fbm)\s*\(/)) lib += NOISE;
  if (wBlue) lib += BLUE;
  if (wEnv) lib += (wEnvS ? '' : '#define VJ_NO_ENVMAP\n') + ENV;
  if (has(body, /\b(D_ggx|V_smith|F_schlick|envBRDF|specOcclusion)\s*\(/)) lib += BRDF;
  if (wShadow) lib += SHADOW;
  if (has(body, /\bwindOffset\s*\(/)) lib += WIND;
  let outs = 'layout(location = 0) out highp vec4 fragColor;\n'; for (let i = 1; i < (o.outputs || 1); i++) outs += `layout(location = ${i}) out highp vec4 fragColor${i};\n`;
  let defs = ''; for (const k in o.defines || {}) if (o.defines[k] !== false) defs += `#define ${k} ${o.defines[k] === true ? '' : o.defines[k]}\n`;
  const m = new THREE.RawShaderMaterial({
    name: o.name || 'fs', glslVersion: THREE.GLSL3, uniforms, depthTest: !!o.depthTest, depthWrite: !!o.depthWrite, blending: o.blending ?? THREE.NoBlending, transparent: false,
    vertexShader: VERT.replace('POSZ', o.z !== undefined ? o.z.toFixed(7) : '0.0'),
    fragmentShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler3D;\n${defs}${FRAME_GLSL}in vec2 vUv;\n${outs}${decl}${lib}\n${body}`,
  });
  if (o.depthFunc !== undefined) m.depthFunc = o.depthFunc;
  m.toneMapped = false; m.__auto = auto; m.fog = false;
  return m;
}

export class FullScreen {
  constructor(renderer) {
    this.renderer = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
    this.mesh = new THREE.Mesh(g, null); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
  }
  /** Draw one full-screen triangle. target: null = canvas, WebGLRenderTarget, or {rt, face, level}. The target is not cleared. */
  draw(material, target, ctx) {
    const r = this.renderer, a = material.__auto; if (a && ctx) for (let i = 0; i < a.length; i++) a[i][0].value = a[i][1](ctx);
    if (target && target.rt) { const rt = target.rt, l = target.level || 0, w = Math.max(1, rt.width >> l), h = Math.max(1, rt.height >> l); rt.viewport.set(0, 0, w, h); rt.scissor.set(0, 0, w, h); r.setRenderTarget(rt, target.face || 0, 0); if (l > 0) this.bindLevel(rt, target.face || 0, l); }
    else r.setRenderTarget(target || null);
    this.mesh.material = material; r.render(this.scene, this.cam);
  }
  /** three keeps one framebuffer for mip levels for the whole life of the renderer, which is dead after a context loss; this one is ours. */
  bindLevel(rt, face, l) { const r = this.renderer, gl = r.getContext(); if (!this.fbo) this.fbo = gl.createFramebuffer(); r.state.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, rt.isWebGLCubeRenderTarget ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + face : gl.TEXTURE_2D, r.properties.get(rt.texture).__webglTexture, l); }
  restored() { this.fbo = null; }
}
