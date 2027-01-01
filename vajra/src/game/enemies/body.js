// The visible half of an enemy: model (or stand-in), motion, skin, part variants, and the weapon it will drop. Bodies are pooled per type and lent to agents.
import { Group, Vector3 } from 'three';
import { TYPES, ELITE } from './tuning.js';
import { Motion } from './motion.js';
import { SerpentMotion } from './serpent.js';
import { Skin } from './skin.js';
import { makeBody, makeSerpent } from './placeholder.js';

const NOBODY = { pos: new Vector3(), vel: new Vector3(), yaw: 0, scale: 1, stepOffset: 0, seed: 0.5, groundAt: () => NaN };
/** Does the shared animation file carry this type's own clips? The generic library stand-ins look like a healthy person walking: the hand-keyed poses are better than those. */
async function library(G, set) { try { const lib = G.assets?.model ? await G.assets.model('anim_humanoid') : null; return lib && !lib.placeholder && lib.clip?.(`${set}_Idle`) ? lib : null; } catch { return null; } }
async function animator(G, root) {
  try { const { default: Animator } = await import('../anim.js'); return new Animator(G, root); } catch (e) { console.warn('[enemies] animator', e.message); return null; }
}
export class Body {
  static async build(G, type) {
    const T = TYPES[type]; let model = null; try { model = G.assets?.model ? await G.assets.model(T.model) : null; } catch { /* stand-in below */ }
    const stand = !model || model.placeholder, lib = T.rig === 'serpent' ? null : await library(G, T.set); if (stand) model = T.rig === 'serpent' ? makeSerpent() : makeBody(type, lib); const b = new Body(); b.type = type; b.stand = stand; const root = (b.root = new Group()); root.name = `enemy_${type}`; root.add(model); root.updateMatrixWorld(true);
    b.vars = []; b.weapon = null; b.shins = []; root.traverse((o) => { if (/^var_[a-z]$/i.test(o.name)) b.vars.push(o); else if (/^weapon$/i.test(o.name) && !b.weapon) b.weapon = o; if (o.isBone && /shin/i.test(o.name)) b.shins.push(o); });
    // the copy that falls when the hand is gone: own skin, so it can outlive the body and turn to dust in its own time
    if (b.weapon) { const s = new Vector3(), d = (b.drop = new Group()), w = b.weapon.clone(true); b.weapon.getWorldScale(s); w.position.set(0, 0, 0); w.quaternion.identity(); w.scale.copy(s); w.name = 'weapon'; d.add(w); d.name = 'dropped_weapon'; d.updateMatrixWorld(true); b.dropSkin = new Skin(G, d, { ember: 0, seed: 0.3, height: 1 }); d.visible = false; }
    const an = lib ? await animator(G, model) : null; b.motion = new (T.rig === 'serpent' ? SerpentMotion : Motion)(NOBODY, root, an, T.set, Math.random()); b.skin = new Skin(G, root, { ember: 1, seed: Math.random(), proc: stand, height: T.height, length: T.rig === 'serpent' ? T.length : 0 }); b.motion.unit = stand && lib && type === 'brute' ? 2.6 / 1.72 : 1; root.visible = false; return b;
  }
  /** A new owner: other parts, whole again. */
  reset(e) {
    const s = this.skin; this.lod(0); e.lodK = e.lodM = 0; s.dissolve = 1; s.ember = 0; s.flare = s.dry = s.wet = s.flash = 0; s.A.value.w = e.seed; this.legs(true); if (this.weapon) this.weapon.visible = true; const m = this.motion; m.e = e; m.seed = e.seed; m.fl.x = m.fl.z = m.fl.vx = m.fl.vz = 0; m.placed = false; m.laid = false; m.lookYaw = m.lookPitch = 0; m.ly = m.lp = 0; m.speed = 0; m.mode = null; m.gait(0, 0, 0);
    const r = Math.floor(e.seed * 7.99); this.vars.forEach((v, i) => { v.visible = e.elite || !!((r + 1) & (1 << i)); }); if (e.elite) s.ember = ELITE.ember;
  }
  /** Without legs: the shins fold away to nothing at the knee. */
  legs(on) { for (const b of this.shins) b.scale.setScalar(on ? 1 : 1e-3); }
  lod(k) { this.motion.setLod(k); this.skin.setLod(k); }
  dispose() { this.skin.dispose(); this.dropSkin?.dispose(); this.root.removeFromParent(); this.drop?.removeFromParent(); }
}
