// What lies round the horns of the mountain, seen from chapters 1 to 3. One object, G.coil, for whoever needs it: chapter 1 wakes it, chapter 4 keeps it until he rises. Here it is made when the game starts in
// a later chapter, and kept moving while nobody else does. ?nocoil=1 leaves it out.
import { createDistantCoil } from '../game/boss/vritra/distant.js';
export default class FarCoil {
  static id = 'farcoil';
  constructor(G) { this.G = G; this.t = 14; }
  onChapter(id) {
    const G = this.G; if (!G.coil && id < 4 && !G.params?.has?.('nocoil') && G.world?.terrain?.heightAt) try { G.coil = createDistantCoil(G, { radius: 7.5, speed: id > 1 ? 1.3 : 0 }); } catch (e) { console.warn('[coil]', e.message); }
    if (G.coil) { G.coil.visible = id < 4; if (id > 1) G.coil.speed = 1.3; }
  }
  /** Now and then he turns over, a mile away. */
  update(dt) { const G = this.G, c = G.coil; if (!c || !(G.chapter === 2 || G.chapter === 3)) return; c.update(dt); if (dt > 0 && (this.t -= dt) < 0) { this.t = 35 + 40 * (G.rng?.() ?? 0.5); if (!G.boss?.active) c.stir(0.35, 7); } }
  debugState() { const c = this.G.coil; return c ? { visible: c.visible, speed: c.speed } : null; }
}
