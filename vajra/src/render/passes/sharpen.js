// Decides how much contrast-adaptive sharpening the frame gets; the filter itself (post/sharpen.js) runs inside the final pass. Order 980 of stage 'post'.
//   ctx.sharpen = 0..1. The setting is the base. Upscaling asks for more (a 0.67 image has lost about a third of its detail), native resolution and cinematic depth of field for less.
import { clamp } from '../post/util.js';
export default class SharpenPass {
  static id = 'sharpen'; static stage = 'post'; static order = 980;
  enabled(q) { return q.sharpen > 0; }
  render(ctx) { const up = ctx.outRes.y / ctx.res.y, k = 0.72 + 0.9 * (up - 1); ctx.sharpen = clamp(ctx.q.sharpen * 1.5 * clamp(k, 0.6, 1.7) * (ctx.dofOn ? 0.75 : 1), 0, 1); }
}
