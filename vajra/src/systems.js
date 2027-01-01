// Update order. Each module is imported in its own try/catch by main.js; missing modules are skipped with a log line.
export const SYSTEMS = [
  ['settings', './core/settings.js'], ['save', './core/save.js'], ['assets', './core/assets.js'], ['input', './core/input.js'],
  ['mat', './render/materials/library.js'], ['render', './render/pipeline.js'], ['physics', './core/physics.js'],
  ['farcoil', './world/farcoil.js'], ['world', './world/world.js'], ['weather', './fx/weather.js'], ['fx', './fx/fx.js'], ['audio', './audio/audio.js'],
  ['combat', './game/combat.js'], ['player', './game/player.js'], ['vajra', './game/vajra.js'], ['astra', './game/astra.js'],
  ['enemies', './game/enemies/enemies.js'], ['boss', './game/boss/boss.js'],
  ['dialogue', './game/dialogue.js'], ['quest', './game/quest.js'], ['cine', './cinematics/cinematics.js'], ['cam', './game/camera.js'],
  ['ui', './ui/ui.js'], ['photo', './ui/photo.js'], ['state', './game/state.js'],
];
