// Dadhichi tells it as he would tell it to children: a hot point runs over palm leaves, and what it draws goes cold. The last line is no longer a story. He is talking to her.
import * as draw from '../pictures.js';
import { embers, W, H as HH } from '../ink.js';
const PI = Math.PI, START = [0, 0, 34], sm = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
// key, silence after it, drawing, seconds of drawing before he speaks, view from -> to [x, y, zoom]
const PAGES = [
  ['pro.dad.01', 1.6, 'daughters', 2.6, [1130, 430, 1.34], [880, 545, 1.02]], ['pro.dad.02', 1.2, 'fire', 0.5, [560, 400, 1.36], [900, 655, 1.06]], ['pro.dad.03', 1.4, 'eyes', 0.3, [880, 600, 1.02], [880, 530, 1.16]],
  ['pro.dad.04', 2.0, 'lies', 0.5, [880, 500, 1.3], [880, 548, 1.02]], ['pro.dad.05', 1.4, 'storm', 0.5, [1150, 430, 1.16], [860, 510, 1.02]], ['pro.dad.06', 1.6, 'rishi', 0.4, [880, 520, 0.95], [950, 462, 1.1]],
];

export default {
  id: 'prologue', dur: 72, out: 2,
  *run(C) {
    const G = C.G, H = C.hero, still = C.still_; C.black(1); C.music('silence', { fade: 0.2 }); C.bars(true); G.player?.setControl?.(false); const river = C.loop('amb_river', { gain: 0.9, fade: 1.2 }); H.mark(START, PI); H.show(true);
    yield 2.2; river.stop(0.5); yield 1.6; const fire = C.loop('fire_loop', { gain: 0.22, fade: 2 });
    let A = null, B = null, turn = 1, all = 0; const page = (p, k, dy, g, w, h) => { const u = sm(Math.min(1, p.t / p.len) * 0.9 + 0.05), q = still ? 0.6 : u, [a, b] = [p.from, p.to], drift = still ? 0 : 6; p.L.draw(g, w, h, still ? Math.max(p.t, 30) : p.t, { x: mix(a[0], b[0], q) + drift * Math.sin(C.t * 0.3), y: mix(a[1], b[1], q) + dy * (HH / a[2]) + drift * 0.6 * Math.cos(C.t * 0.23), z: mix(a[2], b[2], q), k }); };
    C.every((dt) => { if (!B) return; all += dt; B.t += dt; if (A) A.t += dt; if (turn < 1) turn = Math.min(1, turn + dt / 0.9); else A = null; C.still((g, w, h) => { const k = sm(turn); if (A && k < 0.5) page(A, 1 - 2 * k, 0, g, w, h); else page(B, (A ? 2 * k - 1 : 1) * sm(all / 1.2), 0, g, w, h); embers(g, w, h, all, 34, sm(all / 3)); }, 1); }); // one leaf is laid down in the dark, the next is held to the fire
    for (const [key, hush, name, lead, from, to] of PAGES) {
      const len = lead + C.len(key) + hush + 1.2; A = B; B = { L: draw[name](), t: 0, len, from, to }; turn = A ? 0 : 1; if (A) { C.sfx('foley_cloth', { gain: 0.25, rate: 0.7 }); } if (all === 0) C.black(0, 0.8); yield A ? 0.55 : 0; if (name === 'fire') C.after(6.3, () => C.sfx('fire_ignite', { gain: 0.5 })); if (name === 'storm') C.after(4.7, () => C.sfx('thunder_mid', { gain: 0.35, rate: 0.8 })); if (name === 'rishi') fire.set({ gain: 0.35 });
      yield lead; yield* C.say(key, hush);
    }
    // the fire goes out. Dusk; dry leaves; she is asleep with her face to the last of the sun
    yield C.black(1, 0.7); B = null; C.still(null); fire.stop(1.2); C.loop('amb_insects', { gain: 0.5, fade: 2 }); C.mood('ch1_dusk', 0); H.mark([0, 0, 34], PI); const up = H.clip('GetUp', { fade: 0, speed: 0.001 }); yield 0.35; H.face('dead', 0.9);
    C.shot({ pos: [[0.95, 0.42, 34.9], [0.85, 0.46, 34.55]], look: H.frame(0.06), fov: [32, 30], sec: 6, stop: 2, focus: (o) => H.head(o), hand: 0.35, lag: 0.3 }); C.black(0, 1.6); yield 0.9; const L = C.line('pro.dad.07'); yield Math.max(1.4, C.len('pro.dad.07') * 0.52); H.face('calm'); yield 0.4; H.clip('GetUp', { fade: 0.3, speed: 0.62, hold: false }); void up; yield 1.5;
    C.shot({ pos: [[1.7, 0.8, 37.2], [0.8, 1.45, 37.4]], look: [[-0.2, 0.9, 32], [-0.4, 1.4, 24]], fov: [42, 48], sec: 4.5, stop: 5.6, focus: (o) => H.head(o), hand: 0.5, ease: 'inout' }); yield L; yield 1.7; H.rest(0.6); H.look([-2, 1.4, 10]); yield 1;
  },
  end(C) { if (!C.opts.fast) C.settle(START, PI, 0.4); C.music('explore', { fade: 5 }); },
};
