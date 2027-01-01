// Render passes, one line each: [id, path]. Imported in their own try/catch: a broken or missing file is logged and skipped, the rest of the frame still renders.
// A pass: static id, stage ('pre' | 'shadow' | 'opaque' | 'water' | 'lighting' | 'atmosphere' | 'transparent' | 'taa' | 'post'), order (ascending inside its stage; core passes: composite 1000, basicsky -100, output 1000).
// static provides = ['sky'] and/or ['fog'] switches the built-in fallback off while that pass is enabled.  See docs/ARCHITECTURE.md and render/pipeline.js.
export const PASSES = [
  ['shadow', './shadow.js'], ['composite', './composite.js'], ['basicsky', './basicsky.js'], ['taa', './taa.js'], ['output', './output.js'],
  ['water', './water.js'],
  ['volumetrics', './volumetrics.js'], ['localfog', './localfog.js'],
  ['rtscene', './../rt/scene.js'], ['rtprobe', './../rt/probes.js'], ['gtao', './gtao.js'], ['rtshadow', './rtshadow.js'], ['rtgi', './rtgi.js'], ['ssr', './ssr.js'], ['rtreflect', './rtreflect.js'],
  ['clouds', './clouds.js'], ['sky', './sky.js'],
  ['exposure', './exposure.js'], ['dof', './dof.js'], ['motionblur', './motionblur.js'], ['heat', './heat.js'], ['bloom', './bloom.js'], ['flare', './flare.js'], ['sharpen', './sharpen.js'], ['grade', './grade.js'],
];
