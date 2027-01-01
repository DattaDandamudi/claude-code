import test from 'node:test'; import assert from 'node:assert/strict';
import Events from '../../src/core/events.js'; import Input, { REMAPPABLE } from '../../src/core/input.js'; import Settings from '../../src/core/settings.js';
const make = (set = {}) => { const G = { events: new Events(), harness: true, params: new URLSearchParams(), time: { real: 0 }, paused: false }; G.settings = new Settings(G); G.input = new Input(G); G.input.init(); for (const k in set) G.settings.set(k, set[k]); return G; };
/** One rendered frame as main.js runs it: poll, n fixed steps, update. Returns how often fn('fixed') and fn('frame') saw true. */
const frame = (G, n, fn, dt = 1 / 60) => { const r = { fixed: 0, frame: 0 }; G.input.poll(); G.time.real += dt; for (let i = 0; i < n; i++) { G.input.fixedUpdate(1 / 60); if (fn?.()) r.fixed++; } G.input.update(dt); if (fn?.()) r.frame++; return r; };
const key = (I, k, on) => { if (on) { I.keys.add(k); I.hits.add(k); } else I.keys.delete(k); };

test('a press is seen by exactly one fixed step and one frame at any frame rate', () => {
  const G = make(), I = G.input, p = () => I.pressed('light'); key(I, 'Mouse0', true); // 144 Hz: the first two frames have no fixed step
  const seq = [0, 0, 1, 0, 1].map((n) => frame(G, n, p)); assert.equal(seq.reduce((s, r) => s + r.fixed, 0), 1); assert.equal(seq.reduce((s, r) => s + r.frame, 0), 1); key(I, 'Mouse0', false); frame(G, 1); key(I, 'Mouse0', true); const r = frame(G, 3, p); assert.deepEqual(r, { fixed: 1, frame: 1 });
  key(I, 'Mouse0', false); frame(G, 1); key(I, 'KeyR', true); key(I, 'KeyR', false); assert.equal(frame(G, 1, () => I.pressed('recall')).fixed, 1, 'a tap shorter than a frame still counts');
});
test('buffer consumes, peek does not, a pause menu does not leak presses', () => {
  const G = make(), I = G.input; I.script({ press: 'dodge' }); frame(G, 1); I.script(null); for (let i = 0; i < 5; i++) frame(G, 1); assert.equal(I.peek('dodge', 200), true); assert.equal(I.buffer('dodge', 200), true); assert.equal(I.buffer('dodge', 200), false);
  I.press('heavy'); frame(G, 1); I.release('heavy'); for (let i = 0; i < 30; i++) frame(G, 1); assert.equal(I.buffer('heavy', 200), false);
  G.paused = true; key(I, 'KeyR', true); frame(G, 0); key(I, 'KeyR', false); G.paused = false; assert.equal(frame(G, 1, () => I.pressed('recall')).fixed, 0);
});
test('toggles, roll, throw, hold and hold-to-tap', () => {
  const G = make({ 'controls.guardMode': 'toggle', 'controls.sprintMode': 'toggle' }), I = G.input; key(I, 'KeyF', true); frame(G, 1); key(I, 'KeyF', false); frame(G, 1); assert.equal(I.down('guard'), true); key(I, 'KeyF', true); frame(G, 1); assert.equal(I.down('guard'), false); key(I, 'KeyF', false);
  key(I, 'KeyW', true); key(I, 'ShiftLeft', true); frame(G, 1); key(I, 'ShiftLeft', false); for (let i = 0; i < 60; i++) frame(G, 1); assert.equal(I.down('sprint'), true); key(I, 'KeyW', false); for (let i = 0; i < 30; i++) frame(G, 1); assert.equal(I.down('sprint'), false, 'standing still ends a sprint toggle');
  const tap = () => { key(I, 'Space', true); const r = frame(G, 1, () => I.pressed('roll')); key(I, 'Space', false); frame(G, 1); return r.fixed; }; assert.deepEqual([tap(), tap(), tap()], [0, 1, 0]);
  key(I, 'Mouse2', true); frame(G, 1); key(I, 'Mouse0', true); assert.equal(frame(G, 1, () => I.pressed('throw')).fixed, 1); key(I, 'Mouse0', false); key(I, 'Mouse2', false);
  key(I, 'KeyE', true); for (let i = 0; i < 32; i++) frame(G, 1); const h = I.hold('interact', 1); assert.ok(h > 0.45 && h < 0.6, `${h}`); G.settings.set('accessibility.holdToTap', true); assert.equal(I.hold('interact', 1), 1);
});
test('axes: diagonal is not faster, scripts play in sequence, look follows settings', () => {
  const G = make(), I = G.input; key(I, 'KeyW', true); key(I, 'KeyD', true); frame(G, 1); const m = I.axis('move'); assert.ok(Math.abs(Math.hypot(m.x, m.y) - 1) < 1e-9 && m.x > 0 && m.y > 0); I.keys.clear();
  I._mx = 100; frame(G, 1); const a = I.axis('look').x; assert.ok(a > 0); G.settings.set('controls.sensitivity', 2); G.settings.set('controls.invertX', true); I._mx = 100; frame(G, 1); assert.ok(Math.abs(I.axis('look').x + 2 * a) < 1e-9);
  let light = 0; I.script([{ move: [0, 1], t: 0.1 }, { press: 'light', t: 0.1 }, { hold: 'guard', t: 0.1 }]); let fwd = 0, g = 0; for (let i = 0; i < 40; i++) { light += frame(G, 1, () => I.pressed('light')).fixed; if (I.axis('move').y === 1) fwd++; if (I.down('guard')) g++; } assert.equal(light, 1); assert.ok(fwd >= 5 && fwd <= 8, `fwd ${fwd}`); assert.ok(g >= 5 && g <= 8, `guard ${g}`); assert.equal(I.scripting, false);
});
test('contexts silence the right actions', () => {
  const G = make(), I = G.input; G.events.emit('game:state', { state: 'paused' }); key(I, 'Mouse0', true); key(I, 'Enter', true); frame(G, 0); assert.equal(I.down('light'), false); assert.equal(I.down('ui_ok'), true); assert.equal(I.axis('move').x, 0); I.keys.clear(); G.events.emit('game:state', { state: 'playing' }); key(I, 'Enter', true); frame(G, 1); assert.equal(I.down('ui_ok'), false);
});
test('remapping steals the key from its old action and persists as overrides', () => {
  const G = make(), I = G.input; assert.deepEqual(I.conflicts('light', 'KeyR'), ['recall']); I.rebind('light', 'KeyR', 1); assert.deepEqual(I.bindings('light').keys, ['Mouse0', 'KeyR']); assert.deepEqual(I.bindings('recall').keys, []); I.rebind('dodge', 1); assert.deepEqual(I.bindings('dodge').pad, [1]); assert.deepEqual(I.bindings('interact').pad, []); assert.equal(I.glyph('dodge').label, 'Space'); I.resetBindings(); assert.deepEqual(I.bindings('recall').keys, ['KeyR']); for (const a of REMAPPABLE) assert.ok(I.bindings(a), a);
});
test('pad: one button is a hand when something is in reach and a leap when nothing is', () => {
  const G = make(), I = G.input, B = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, mapping: 'standard', index: 0, id: 'pad', axes: [0, 0, 0, 0], buttons: B }; I._pad = () => pad; const b = (on) => { B[1].pressed = on; B[1].value = on ? 1 : 0; };
  const see = () => { const r = { jump: 0, interact: 0 }; I.poll(); G.time.real += 1 / 60; I.fixedUpdate(); for (const k in r) r[k] = +I.pressed(k); I.update(); return r; };
  see(); b(true); assert.deepEqual(see(), { jump: 1, interact: 1 }); assert.equal(I.down('jump'), true, 'held: the height of the leap follows the thumb'); b(false); see();
  G.events.emit('interact:prompt', { key: 'act.light', action: 'interact' }); b(true); assert.deepEqual(see(), { jump: 0, interact: 1 }); G.events.emit('interact:prompt', {}); assert.deepEqual(see(), { jump: 0, interact: 0 }, 'still the same press'); b(false); see(); b(true); assert.equal(see().jump, 1);
  assert.deepEqual(I.conflicts('jump', 1), []); assert.deepEqual(I.conflicts('light', 1).sort(), ['interact', 'jump']);
});
test('every action a lesson can name has a button on each device', () => {
  const G = make(), I = G.input, glass = new Set(I.touch.buttons.map((b) => b.action)); for (const a of ['light', 'heavy', 'aim', 'recall', 'guard', 'dodge', 'jump', 'interact', 'astra', 'lockOn', 'rudra', 'pause']) { assert.ok(I.bindings(a).keys.length, `key for ${a}`); assert.ok(I.bindings(a).pad.length, `pad button for ${a}`); assert.ok(glass.has(a), `touch button for ${a}`); }
  for (const [w, h] of [[844, 390], [667, 375], [390, 844], [1180, 820]]) { globalThis.innerWidth = w; globalThis.innerHeight = h; I._layout(); const L = I.touch.buttons; for (const p of L) { assert.ok(p.x - p.r >= 0 && p.x + p.r <= w && p.y - p.r >= 0 && p.y + p.r <= h, `${p.action} on ${w}x${h}`); for (const q of L) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r, `${p.action} and ${q.action} on ${w}x${h}`); } } delete globalThis.innerWidth; delete globalThis.innerHeight;
});

test('the mouse is kept through a death and a scene, let go of for a menu, and asked for again when Esc dropped it in a scene', () => {
  const G = make(), I = G.input; let asked = 0, freed = 0; I.lock = () => { asked++; I.locked = true; }; I.unlock = () => { freed++; I.locked = false; }; const go = (state) => G.events.emit('game:state', { state }); go('playing'); I.device = 'kbm'; I.lookMode = 'lock'; I.locked = true; asked = freed = 0;
  go('dead'); assert.deepEqual([freed, I.locked], [0, true]); go('playing'); assert.deepEqual([freed, asked, I.locked], [0, 0, true]); go('cinematic'); assert.equal(I.locked, true); go('playing'); assert.equal(asked, 0);
  go('cinematic'); I.locked = false; go('playing'); assert.equal(asked, 1, 'asked for again'); go('dead'); go('paused'); assert.deepEqual([freed, I.locked], [1, false], 'a menu over the death needs the pointer'); go('playing'); go('paused'); assert.ok(freed >= 2);
});
test('swapping a button gives the other action the one it frees, on keys and on the pad', () => {
  const G = make(), I = G.input, dodge = I.bindings('dodge').keys[0]; I.swap('dodge', 'KeyR'); assert.deepEqual([I.bindings('dodge').keys[0], I.bindings('recall').keys], ['KeyR', [dodge]]); I.resetBindings();
  const before = Object.fromEntries(REMAPPABLE.map((a) => [a, I.bindings(a).pad.length])), light = I.bindings('light').pad[0], jump = I.bindings('jump').pad[0]; I.swap('light', jump); assert.deepEqual([I.bindings('light').pad[0], I.bindings('jump').pad[0], I.bindings('interact').pad[0]], [jump, light, light]); for (const a of REMAPPABLE) assert.ok(I.bindings(a).pad.length >= Math.min(1, before[a]), `${a} still has a button`);
  I.resetBindings(); I.swap('jump', light); assert.deepEqual([I.bindings('jump').pad[0], I.bindings('interact').pad[0], I.bindings('light').pad[0]], [light, light, jump], 'the hand goes where the leap goes'); I.swap('dodge', I.bindings('pause').pad[0]); assert.ok(I.bindings('pause').pad.length, 'nobody takes the way to the menu');
});
test('on glass a tap on Aim holds it up until the throw, a long press is a plain hold, and a mouse never latches', () => {
  const G = make(), I = G.input, press = (sec) => { key(I, 'Mouse2', true); for (let i = 0; i < sec * 60; i++) frame(G, 1); key(I, 'Mouse2', false); frame(G, 1); }; press(0.1); assert.equal(I.down('aim'), false); I.device = 'touch'; press(0.1); assert.equal(I.down('aim'), true); for (let i = 0; i < 120; i++) frame(G, 1); assert.equal(I.down('aim'), true);
  G.events.emit('vajra:throw', {}); frame(G, 1); assert.equal(I.down('aim'), false); press(0.1); press(0.1); assert.equal(I.down('aim'), false, 'the second tap lowers it'); press(0.6); assert.equal(I.down('aim'), false); press(0.1); G.events.emit('game:state', { state: 'paused' }); G.events.emit('game:state', { state: 'playing' }); frame(G, 1); assert.equal(I.down('aim'), false); G.vajra = { canAim: () => false }; press(0.1); assert.equal(I.down('aim'), false, 'nothing in her hand to throw');
});
test('held upright the buttons leave the left half to the stick, and each way of holding keeps its own places', () => {
  const G = make(), I = G.input, at = (w, h) => { globalThis.innerWidth = w; globalThis.innerHeight = h; I._layout(); return Object.fromEntries(I.touch.buttons.map((b) => [b.action, [Math.round(b.x), Math.round(b.y), b.r]])); }; const up = at(390, 844); for (const a in up) assert.ok(up[a][0] - up[a][2] >= 390 * 0.45, `${a} at ${up[a][0]}`); assert.equal(I.touch.home, 'offsetsTall'); const side = at(844, 390); assert.equal(I.touch.home, 'offsets');
  G.settings.set('controls.touchLayout', { ...G.settings.get('controls.touchLayout'), offsetsTall: { light: [0.5, 0.5] } }); assert.deepEqual(at(844, 390), side); assert.notDeepEqual(at(390, 844).light, up.light); assert.deepEqual(at(390, 844).heavy, up.heavy); delete globalThis.innerWidth; delete globalThis.innerHeight;
});
