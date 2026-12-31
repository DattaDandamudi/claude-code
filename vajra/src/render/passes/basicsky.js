// Fallback background: analytic atmosphere, sun disc, moon, stars. Steps aside when a pass with `static provides = ['sky']` is enabled.
import { fsMaterial } from '../fullscreen.js';
import { SKY } from '../glsl/sky.js';
export default class BasicSkyPass {
  static id = 'basicsky'; static stage = 'atmosphere'; static order = -100;
  constructor(p) { this.p = p; this.mat = fsMaterial({ name: 'basicsky', head: SKY, frag: 'void main() { if (!isSky(texture(tDepth, vUv).r)) discard; vec3 d = normalize(viewRay(vUv)); vec3 c = skyRadiance(d) + sunDisc(d); if (uSkyC.w > 0.0) c += vjStars(d) * uSkyC.w * 0.6; fragColor = vec4(min(c, vec3(6000.0)), 0.0); }' }); }
  render(ctx) { if (!this.p.provides.sky) ctx.fs(this.mat, ctx.hdrRT); }
}
