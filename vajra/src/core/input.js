// G.input: keyboard and mouse, gamepad, touch and a script source behind one set of actions.
//
//   down(a) pressed(a) released(a)     pressed/released are true for exactly one fixedUpdate AND one update, whatever the frame rate, never lost, never doubled
//   axis('move') -> {x: right, y: forward} length <= 1        axis('look') -> {x: turn right, y: look up} in radians for THIS FRAME (read it in update/lateUpdate)
//   buffer(a, ms=180)    pressed within the last ms? True once per press: it consumes, so test your own conditions first.   peek(a, ms) does not consume   consume(a)
//   held(a) seconds held   tapped(a, ms=220) released quickly   hold(a, sec) -> 0..1 progress of a hold (a tap completes it when 'hold to tap' is on)   value(a) analogue 0..1
//   device 'kbm'|'pad'|'touch'   padType 'xbox'|'ps'|'switch'   rumble(strength 0..1, ms=120, weak=strength)
//   glyph(a) -> {device, code, label}   bindings(a) rebind(a, code, slot=0) resetBindings() conflicts(a, code) capture() -> Promise<code|null>   for the remapping screen
//   press(a) release(a)       virtual buttons, for the UI     script({move:[x,y], look:[x,y] (radians/s), press:['light'], hold:['guard']})   stays until the next script(); null ends it
//   script([{...,t:0.5},...]) plays steps in sequence, t seconds each; .scripting is true meanwhile
//   swap(a, code, slot)  rebind, and whoever loses the code gets the one this frees; null, and nothing done, if that is the pause button
//   lock() unlock()  pointer lock; locked, lookMode 'lock'|'free'. It is kept through a death and a cutscene, and asked for again if Esc let go of it there   touch: {active, stick, buttons:[{action,x,y,r,down,shown}]} in CSS px, for the UI to draw (it must not take pointer events)
//   context 'game'|'ui'|'cine'|'photo' follows game:state. Game actions are silent outside 'game', ui_* actions are silent inside it.
// Actions: light heavy aim recall guard dodge roll (dodge twice) throw (light while aiming) jump sprint interact astra astra1 astra2 astra3 lockOn rudra pause photo journal hud skip
//          ui_up ui_down ui_left ui_right ui_ok ui_back ui_prev ui_next
// Emits: input:device {device,padType}   input:touch {visible,buttons,stick}   input:lock {locked}   input:blur   input:pad {connected,id}   input:bindings
const KEYS = {
  moveF: ['KeyW', 'ArrowUp'], moveB: ['KeyS', 'ArrowDown'], moveL: ['KeyA', 'ArrowLeft'], moveR: ['KeyD', 'ArrowRight'],
  light: ['Mouse0'], heavy: ['KeyV', 'Mouse1'], aim: ['Mouse2'], recall: ['KeyR'], guard: ['KeyF', 'Mouse4'], dodge: ['Space'], jump: ['KeyX'], sprint: ['ShiftLeft', 'ShiftRight'], interact: ['KeyE'],
  astra: ['KeyQ'], astra1: ['Digit1'], astra2: ['Digit2'], astra3: ['Digit3'], lockOn: ['Tab'], rudra: ['KeyC'], pause: ['Escape'], photo: ['KeyP'], journal: ['KeyJ'], hud: ['KeyH'], skip: ['Space', 'Enter'],
  ui_up: ['ArrowUp', 'KeyW'], ui_down: ['ArrowDown', 'KeyS'], ui_left: ['ArrowLeft', 'KeyA'], ui_right: ['ArrowRight', 'KeyD'], ui_ok: ['Enter', 'Space'], ui_back: ['Escape', 'Backspace'], ui_prev: ['KeyQ'], ui_next: ['KeyE'],
};
const PAD = { // interact and jump share a button: it leaps unless there is something in reach to use (see _shared)
  // standard mapping: 0 A 1 B 2 X 3 Y 4 LB 5 RB 6 LT 7 RT 8 back 9 start 10 L3 11 R3 12-15 up down left right
  light: [5], heavy: [7], aim: [6], recall: [3], guard: [4], dodge: [0], jump: [1], sprint: [10], interact: [1], astra: [2], astra1: [14], astra2: [12], astra3: [15], lockOn: [11], rudra: [13], pause: [9], photo: [8], journal: [], hud: [], skip: [0],
  ui_up: [12], ui_down: [13], ui_left: [14], ui_right: [15], ui_ok: [0], ui_back: [1], ui_prev: [4], ui_next: [5],
};
export const REMAPPABLE = ['moveF', 'moveB', 'moveL', 'moveR', 'light', 'heavy', 'aim', 'recall', 'guard', 'dodge', 'jump', 'sprint', 'interact', 'astra', 'astra1', 'astra2', 'astra3', 'lockOn', 'rudra', 'photo', 'journal', 'hud'];
const TOGGLES = { sprint: 'controls.sprintMode', guard: 'controls.guardMode', aim: 'controls.aimMode' }, ANYWHERE = new Set(['pause', 'skip', 'photo', 'hud']);
// Touch buttons: offsets from the bottom right corner (x, y) and radius, in units of a thumb (64 px at 100 %). `look`: dragging from the button also turns the camera.
const TOUCH = [['light', 1.35, 1.35, 0.72, 1], ['dodge', 2.85, 0.95, 0.5, 0], ['heavy', 1.0, 2.85, 0.48, 1], ['guard', 2.55, 2.2, 0.5, 1], ['aim', 3.75, 2.15, 0.44, 1], ['recall', 2.2, 3.35, 0.42, 0], ['astra', 3.5, 3.3, 0.42, 1], ['rudra', 1.0, 4.1, 0.4, 0], ['jump', 4.1, 0.95, 0.44, 0], ['lockOn', 2.85, 4.35, 0.38, 0], ['interact', 4.7, 1.87, 0.46, 0], ['pause', 0.6, -0.6, 0.34, 0]];
// Held upright the glass is narrow: everything is stacked over the right thumb, so that the left half belongs to the stick.
const TALL = { light: [1.2, 1.35], dodge: [2.5, 0.85], guard: [2.45, 1.95], heavy: [1, 2.7], interact: [2.6, 3.05], aim: [1.85, 3.7], recall: [0.85, 3.75], jump: [2.65, 4.1], astra: [0.85, 4.75], lockOn: [1.8, 4.75], rudra: [2.7, 5] };
const NAMES = { Space: 'Space', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Backspace: 'Backspace', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'M4', Mouse4: 'M5', WheelUp: 'Wheel ↑', WheelDown: 'Wheel ↓' };
const PADNAMES = { xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→'], ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D↑', 'D↓', 'D←', 'D→'], switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→'] };
const BLOCKED = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Slash', 'Quote', 'AltLeft']);
const PX = 0.0022, PAD_YAW = 3.4, PAD_PITCH = 2.3, TOUCH_PX = 0.0058;

export default class Input {
  static id = 'input';
  constructor(G) {
    this.G = G; this.device = 'kbm'; this.padType = 'xbox'; this.context = 'game'; this.locked = false; this.lookMode = 'lock'; this.scripting = false;
    this.act = {}; for (const n of [...Object.keys(KEYS), 'roll', 'throw']) this.act[n] = { name: n, raw: false, on: false, value: 0, fp: false, fr: false, sp: false, sr: false, qp: false, qr: false, t0: -1e9, tPress: -1e9, used: true, heldFor: 0, lastHold: 0, tog: false, keys: KEYS[n] || [], pad: PAD[n] || [], virt: false, tap: false };
    this.list = Object.values(this.act); this.keys = new Set(); this.hits = new Set(); this.phase = 'frame'; this.now = 0; this._move = { x: 0, y: 0 }; this._look = { x: 0, y: 0 }; this._zero = { x: 0, y: 0 }; this._mx = this._my = 0; this._cursor = { x: 0.5, y: 0.5, inside: false }; this._script = null; this._steps = null; this._idle = 0; this._want = false; this._padSeen = 0;
    this.touch = { active: false, stick: { on: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, r: 58 }, buttons: TOUCH.map(([action, ox, oy, r, look]) => ({ action, ox, oy, ur: r, look: !!look, x: 0, y: 0, r: 0, id: -1, down: false, shown: action !== 'interact' && action !== 'rudra' })), look: { id: -1, x: 0, y: 0 } }; this._tx = this._ty = 0;
    this.touch.home = 'offsets'; this._cap = null; this._offs = []; this._bind(); this._cfg();
  }
  _s(k, d) { const v = this.G.settings?.get(k); return v === undefined ? d : v; }
  _cfg() { // settings are read on change, not per frame
    const s = (k, d) => this._s('controls.' + k, d); this.c = { sens: s('sensitivity', 1), pad: s('padSensitivity', 1), touch: s('touchSensitivity', 1), aim: s('aimSensitivity', 0.65), ix: s('invertX', false) ? -1 : 1, iy: s('invertY', false) ? -1 : 1, dead: s('deadZone', 0.14), curve: { linear: 1, smooth: 1.7, sharp: 2.6 }[s('responseCurve', 'smooth')] || 1.7, swap: s('swapSticks', false), vib: s('vibration', 1), tap: this._s('accessibility.holdToTap', false) };
    for (const a in TOGGLES) { this.act[a].toggles = this._s(TOGGLES[a], 'hold') === 'toggle'; if (!this.act[a].toggles) this.act[a].tog = false; }
    const km = s('keyMap', {}) || {}, pm = s('padMap', {}) || {}; for (const a of Object.keys(KEYS)) { this.act[a].keys = Array.isArray(km[a]) ? km[a].filter(Boolean) : KEYS[a]; this.act[a].pad = Array.isArray(pm[a]) ? pm[a].filter(Number.isInteger) : PAD[a] || []; }
    this._ctrl = REMAPPABLE.some((a) => this.act[a].keys.some((k) => /^Control/.test(k))); // then Ctrl is a key like any other and not the start of a shortcut
    this._layout();
  }

  // ---- reading ------------------------------------------------------------------------------------------------------------------------------------
  _ok(a) { return a.name.startsWith('ui_') ? this.context !== 'game' : this.context === 'game' || ANYWHERE.has(a.name) || (this.context === 'photo' && a.name === 'sprint'); }
  _a(n) { const a = this.act[n]; if (!a) { if (!this._bad?.has(n)) { (this._bad ||= new Set()).add(n); console.warn(`[input] unknown action "${n}"`); } return null; } return this._ok(a) ? a : null; }
  down(n) { return !!this._a(n)?.on; }
  pressed(n) { const a = this._a(n); return !!a && (this.phase === 'fixed' ? a.sp : a.fp); }
  released(n) { const a = this._a(n); return !!a && (this.phase === 'fixed' ? a.sr : a.fr); }
  value(n) { const a = this._a(n); return a?.on ? a.value : 0; }
  held(n) { const a = this._a(n); return a?.on ? this.now - a.t0 : 0; }
  tapped(n, ms = 220) { const a = this._a(n); return !!a && this.released(n) && a.lastHold * 1000 <= ms; }
  hold(n, sec) { const a = this._a(n); if (!a) return 0; if (this.c.tap) return a.on ? 1 : 0; return a.on ? Math.min(1, (this.now - a.t0) / Math.max(1e-3, sec)) : 0; }
  peek(n, ms = 180) { const a = this._a(n); return !!a && !a.used && (this.now - a.tPress) * 1000 <= ms; }
  buffer(n, ms = 180) { if (!this.peek(n, ms)) return false; this.act[n].used = true; return true; }
  consume(n) { const a = this.act[n]; if (a) { a.used = true; a.sp = a.fp = a.qp = false; } }
  axis(n) { if (this.context !== 'game' && this.context !== 'photo') return this._zero; return n === 'move' ? this._move : n === 'look' ? this._look : this._zero; }
  press(n) { const a = this.act[n]; if (a) a.virt = a.tap = true; }
  release(n) { const a = this.act[n]; if (a) a.virt = false; }

  // ---- per frame ------------------------------------------------------------------------------------------------------------------------------------
  poll() {
    const G = this.G, real = Math.max(0, (G.time?.real ?? 0)), dt = Math.min(0.1, Math.max(0, real - this.now)); this.now = real; this.phase = 'frame'; const pad = this._pad(), c = this.c;
    let sc = this._script; if (this._steps) { const st = this._steps; st.left -= dt; if (st.left <= 0) { st.i++; if (st.i >= st.list.length) { this._steps = null; this._apply(null); } else { st.left += st.list[st.i].t ?? 0.1; this._apply(st.list[st.i]); } } sc = this._script; }
    let mx = 0, my = 0, lx = this._mx * PX * c.sens + this._tx * TOUCH_PX * c.touch, ly = -(this._my * PX * c.sens + this._ty * TOUCH_PX * c.touch); this._mx = this._my = this._tx = this._ty = 0;
    for (const a of this.list) {
      let v = 0; for (const k of a.keys) if (this.keys.has(k) || this.hits.has(k)) { v = 1; break; }
      if (pad) for (const b of a.pad) { const g = pad.buttons[b]; if (g) { const p = typeof g === 'object' ? g.value || (g.pressed ? 1 : 0) : g; if (p > (a.raw ? 0.3 : 0.5)) v = Math.max(v, p); } }
      if (a.virt || a.tap) v = 1; a.tap = false; if (sc && (sc.hold?.includes(a.name) || sc._press?.includes(a.name))) v = 1; a.next = v;
    }
    if (sc?._press) sc._press = null; if (pad) this._shared(pad);
    for (const b of this.touch.buttons) if (b.down || b.tap) { this.act[b.action].next = 1; b.tap = false; }
    const A = this.act; if (this.context === 'game' || this.context === 'photo') { mx = (A.moveR.next ? 1 : 0) - (A.moveL.next ? 1 : 0); my = (A.moveF.next ? 1 : 0) - (A.moveB.next ? 1 : 0); }
    if (pad) {
      const L = c.swap ? 2 : 0, Rr = c.swap ? 0 : 2; stick(pad.axes[L] || 0, pad.axes[L + 1] || 0, c.dead, 1); mx += out[0]; my -= out[1]; if (Math.hypot(out[0], out[1]) > 0.3) this._device('pad');
      stick(pad.axes[Rr] || 0, pad.axes[Rr + 1] || 0, c.dead, c.curve); lx += out[0] * PAD_YAW * c.pad * dt; ly -= out[1] * PAD_PITCH * c.pad * dt; if (Math.hypot(out[0], out[1]) > 0.3) this._device('pad');
      if (this.context !== 'game' && this.context !== 'photo') { const x = pad.axes[0] || 0, y = pad.axes[1] || 0; if (x > 0.55) A.ui_right.next = 1; if (x < -0.55) A.ui_left.next = 1; if (y > 0.55) A.ui_down.next = 1; if (y < -0.55) A.ui_up.next = 1; }
    }
    const S = this.touch.stick; if (S.on) { mx += S.x; my -= S.y; if (Math.hypot(S.x, S.y) > 1.3) A.sprint.next = 1; }
    if (this.lookMode === 'free' && this.context === 'game' && this._cursor.inside && this.device === 'kbm') { const e = 0.05, u = this._cursor.x, w = this._cursor.y; lx += (Math.max(0, u - 1 + e) - Math.max(0, e - u)) / e * 2.2 * dt * c.sens; ly -= (Math.max(0, w - 1 + e) - Math.max(0, e - w)) / e * 1.2 * dt * c.sens; } // no pointer lock: resting on the edge keeps turning
    if (sc) { if (sc.move) { mx = sc.move.x ?? sc.move[0] ?? 0; my = sc.move.y ?? sc.move[1] ?? 0; } if (sc.look) { lx += (sc.look.x ?? sc.look[0] ?? 0) * dt; ly += (sc.look.y ?? sc.look[1] ?? 0) * dt; } }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; } this._move.x = mx; this._move.y = my;
    // a sprint toggle ends when the player stops
    if (A.sprint.toggles && A.sprint.tog) { this._idle = ml < 0.15 ? this._idle + dt : 0; if (this._idle > 0.25) A.sprint.tog = false; }
    for (const a of this.list) if (a.name !== 'roll' && a.name !== 'throw') {
      const raw = a.next > 0, edge = raw && !a.raw; a.raw = raw; a.value = a.next; let on = raw; if (a.toggles) { if (edge) a.tog = !a.tog; on = a.tog; if (on && !raw) a.value = 1; } else if (a === A.aim) on = this._latch(a, raw, edge);
      this._edge(a, on);
    }
    const dg = A.dodge, roll = dg.fp && this.now - (this._lastDodge ?? -1e9) < 0.32; if (dg.fp) this._lastDodge = roll ? -1e9 : this.now; this._edge(A.roll, roll); this._edge(A.throw, A.aim.on && A.light.fp);
    const k = A.aim.on ? c.aim : 1; this._look.x = lx * c.ix * k; this._look.y = ly * c.iy * k;
    if (G.paused) for (const a of this.list) a.qp = a.qr = false; // presses made in a menu must not reach the game when it resumes
    this.hits.clear();
  }
  /** One pad button for two things: with a prompt on the screen it is a hand, and it stays one until the thumb comes up, so that nobody leaps off the lamp she has just lit. */
  _shared(pad) {
    const J = this.act.jump, b = J.pad.find((c) => this.act.interact.pad.includes(c)); if (b === undefined) return; const g = pad.buttons[b], on = !!g && (typeof g === 'object' ? g.pressed || g.value > 0.5 : g > 0.5); if (!on) this._hand = false; else if (this._prompt && !J.raw) this._hand = true; if (this._hand && !J.virt && !J.keys.some((k) => this.keys.has(k))) J.next = 0;
  }
  /** On glass one thumb has to aim and throw: a tap on Aim keeps it raised until the throw or the next tap. A long press is the plain hold. */
  _latch(a, raw, edge) {
    if (this.device !== 'touch') { a.tog = false; return raw; } if (edge) { a.ends = a.tog; a.tog = false; a.since = this.now; } else if (!raw && a.was && !a.ends && this.now - a.since < 0.3 && this.G.vajra?.canAim?.() !== false) a.tog = true; a.was = raw; if (a.tog && !raw) a.value = 1; return raw || a.tog;
  }
  _edge(a, on) {
    a.fp = on && !a.on; a.fr = !on && a.on; if (a.fp) { a.t0 = a.tPress = this.now; a.used = false; a.qp = true; } if (a.fr) { a.lastHold = this.now - a.t0; a.qr = true; } a.on = on;
  }
  // Input is updated before every game system: these two switch what pressed()/released() mean for the code that runs after them.
  fixedUpdate() { this.phase = 'fixed'; for (const a of this.list) { a.sp = a.qp; a.sr = a.qr; a.qp = a.qr = false; } }
  update() { this.phase = 'frame'; }

  // ---- script source ------------------------------------------------------------------------------------------------------------------------------------
  script(s) { if (Array.isArray(s)) { if (!s.length) { this._steps = null; this._apply(null); return; } this._steps = { list: s, i: 0, left: s[0].t ?? 0.1 }; this._apply(s[0]); } else { this._steps = null; this._apply(s); } }
  _apply(s) { const l = (v) => (v ? [].concat(v) : null); this._script = s ? { move: s.move, look: s.look, hold: l(s.hold), _press: l(s.press) } : null; this.scripting = !!s; }

  // ---- devices --------------------------------------------------------------------------------------------------------------------------------------------
  _device(d) { if (this.device === d) return; this.device = d; if (d !== 'touch') this._touchReset(); this._touchShow(); this.G.events?.emit('input:device', { device: d, padType: this.padType }); }
  _pad() {
    let list; try { list = navigator.getGamepads?.(); } catch { return null; } if (!list) return null; let best = null;
    for (const p of list) if (p && p.connected && p.buttons.length >= 10 && (!best || (p.mapping === 'standard' && best.mapping !== 'standard'))) { let busy = false; for (const b of p.buttons) if (b.pressed) busy = true; if (busy) { this._activePad = p.index; } if (!best || p.index === this._activePad) best = p; if (busy) this._device('pad'); }
    if (best && best.id !== this._padId) { this._padId = best.id; this.padType = /054c|sony|dualshock|dualsense|playstation/i.test(best.id) ? 'ps' : /057e|nintendo|pro controller|joy-con/i.test(best.id) ? 'switch' : 'xbox'; } this._padNow = best; return best;
  }
  rumble(strong = 0.5, ms = 120, weak = strong) {
    const v = this.c.vib; if (v <= 0 || this.G.harness) return; try {
      if (this.device === 'pad') { const p = this._padNow, m = p?.vibrationActuator; m?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * v), weakMagnitude: Math.min(1, weak * v) })?.catch?.(() => {}); p?.hapticActuators?.[0]?.pulse?.(strong * v, ms); }
      else if (this.device === 'touch' && strong * v > 0.25) navigator.vibrate?.(Math.min(60, ms * 0.35 * v));
    } catch { /* haptics are a bonus */ }
  }
  /** Ask for pointer lock; call inside a click or key press. A refusal switches to free look and is tried again on the next click. */
  lock() {
    const cv = this.G.canvas; if (!cv?.requestPointerLock || this.G.harness || this.locked || this.device === 'touch') return; this._want = true;
    const no = () => { if (!this.locked) { this.lookMode = 'free'; this._cursorStyle(); } }; const ask = (o) => { try { const p = cv.requestPointerLock(o); return p?.then ? p : null; } catch { no(); return null; } };
    const p = ask({ unadjustedMovement: true }); p?.catch((e) => { if (e?.name === 'NotSupportedError') ask()?.catch(no); else no(); });
  }
  unlock() { this._want = false; try { if (document.pointerLockElement) document.exitPointerLock(); } catch { /* already gone */ } }
  _cursorStyle() { const cv = this.G.canvas; if (cv?.style) cv.style.cursor = this.context === 'game' && !this.G.harness && this.device === 'kbm' ? 'none' : ''; }
  releaseAll() { this.keys.clear(); this.hits.clear(); this._mx = this._my = 0; for (const a of this.list) { a.virt = false; a.tog = false; } this._touchReset(); }

  _bind() {
    if (typeof window === 'undefined' || !window.addEventListener) return; const on = (t, type, fn, o) => { t?.addEventListener?.(type, fn, o); this._offs.push(() => t?.removeEventListener?.(type, fn, o)); }, cv = this.G.canvas, typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') && !/^(range|checkbox|radio|button)$/.test(e.target.type || ''), game = () => this.context === 'game' || this.context === 'photo';
    on(window, 'keydown', (e) => { if (this._cap) { e.preventDefault(); this._captured(e.code === 'Escape' ? null : e.code); return; } if (typing(e)) return; if (game() && BLOCKED.has(e.code)) e.preventDefault(); if (e.repeat) return; if ((e.metaKey || (e.ctrlKey && !(this._ctrl && game()))) && !/^(Control|Meta)/.test(e.code)) return; if (e.ctrlKey && game()) e.preventDefault(); /* Ctrl is a game key here: no bookmark, no find */ this._device('kbm'); this.keys.add(e.code); this.hits.add(e.code); });
    on(window, 'keyup', (e) => { this.keys.delete(e.code); if (/^Meta/.test(e.code)) this.keys.clear(); }); // macOS sends no keyup for keys held together with Cmd
    on(window, 'blur', () => { this.releaseAll(); this.G.events?.emit('input:blur', {}); });
    on(window, 'beforeunload', (e) => { if (this._ctrl && game() && (this.keys.has('ControlLeft') || this.keys.has('ControlRight'))) { e.preventDefault(); e.returnValue = ''; } }); // Ctrl+W cannot be taken from the browser: with Ctrl as a game key it asks before it closes
    if (typeof document !== 'undefined') {
      on(document, 'visibilitychange', () => { if (document.hidden) { this.releaseAll(); this.G.events?.emit('input:blur', {}); } });
      on(document, 'pointerlockchange', () => { const was = this.locked; this.locked = !!cv && document.pointerLockElement === cv; if (this.locked) this.lookMode = 'lock'; else if (was && this._want && this.context !== 'ui') { this.hits.add('Escape'); this._want = false; } else if (was && this._want && this._dead) this.hits.add('Escape'); this.G.events?.emit('input:lock', { locked: this.locked }); }); // the browser swallows Esc while locked: leaving the lock is the pause key
      on(document, 'pointerlockerror', () => { if (!this.locked) { this.lookMode = 'free'; this._cursorStyle(); } });
    }
    const own = (e) => { const t = e.target; return t === cv || t === this.G.uiRoot || (t?.closest && !t.closest('button,a,input,select,textarea,label,[role=button],[data-ui],[tabindex]')); }; // the game gets what no control wanted
    on(window, 'pointerdown', (e) => {
      if (this._cap && e.pointerType !== 'touch') { e.preventDefault(); this._captured('Mouse' + e.button); return; } if (!own(e)) return;
      if (e.pointerType === 'touch') { this._device('touch'); if (game()) { e.preventDefault(); this._touchStart(e); } return; }
      this._device('kbm'); const wasFree = game() && !this.locked && this.lookMode === 'lock' && !this.G.harness; if (game()) { e.preventDefault(); if (!this.locked) this.lock(); if (this.lookMode === 'free') try { cv?.setPointerCapture(e.pointerId); } catch { /* not ours */ } }
      if (!wasFree) { this.keys.add('Mouse' + e.button); this.hits.add('Mouse' + e.button); } // the click that takes the pointer is not an attack
    });
    on(window, 'pointerup', (e) => { if (e.pointerType === 'touch') this._touchEnd(e); else this.keys.delete('Mouse' + e.button); }); on(window, 'pointercancel', (e) => { if (e.pointerType === 'touch') this._touchEnd(e); else for (const k of [...this.keys]) if (k.startsWith('Mouse')) this.keys.delete(k); });
    on(window, 'mousedown', (e) => { const k = 'Mouse' + e.button; if (e.buttons !== 1 << [0, 2, 1, 3, 4][e.button] && own(e) && !this.keys.has(k)) { this.keys.add(k); this.hits.add(k); } }); on(window, 'mouseup', (e) => this.keys.delete('Mouse' + e.button)); // pointer events only report the first button of a chord
    on(window, 'pointermove', (e) => {
      if (e.pointerType === 'touch') { this._touchMove(e); return; } if (this.context !== 'game' && this.context !== 'photo') return; const x = e.movementX || 0, y = e.movementY || 0; if (Math.abs(x) + Math.abs(y) > 2) this._device('kbm');
      const w = window.innerWidth || 1, hh = window.innerHeight || 1; this._cursor.x = e.clientX / w; this._cursor.y = e.clientY / hh; this._cursor.inside = true; if (!this.locked && this.lookMode === 'lock') return; if (Math.abs(x) > 500 || Math.abs(y) > 500) return; this._mx += x; this._my += y; // some drivers report one absurd jump
    });
    on(document?.documentElement, 'mouseleave', () => { this._cursor.inside = false; });
    on(window, 'wheel', (e) => { const k = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'; if (this._cap) { this._captured(k); return; } if (game() && own(e)) { e.preventDefault(); this.hits.add(k); } }, { passive: false });
    on(window, 'contextmenu', (e) => { if (own(e)) e.preventDefault(); }); on(window, 'resize', () => this._layout());
    on(window, 'gamepadconnected', (e) => this.G.events?.emit('input:pad', { connected: true, id: e.gamepad?.id })); on(window, 'gamepaddisconnected', (e) => { this.G.events?.emit('input:pad', { connected: false, id: e.gamepad?.id }); if (this.device === 'pad') this.G.events?.emit('input:blur', {}); });
  }
  init() {
    const ev = this.G.events; navigator?.keyboard?.getLayoutMap?.().then((m) => { this._keymap = m; this.G.events?.emit('input:bindings', {}); }).catch(() => {}); this._cfg();
    ev?.on('settings:changed', ({ key }) => { if (/^controls\.|holdToTap/.test(key)) this._cfg(); });
    ev?.on('game:state', ({ state }) => this.setContext(state === 'playing' ? 'game' : state === 'cinematic' ? 'cine' : state === 'photo' ? 'photo' : 'ui', state === 'dead'));
    ev?.on('vajra:throw', () => { const a = this.act.aim; if (!a.toggles) a.tog = false; });
    ev?.on('interact:prompt', (p) => { this._prompt = !!p?.key || !!p?.action; this._show('interact', this._prompt); }); ev?.on('stats', (s) => { if (s.maxOjas) this._show('rudra', s.ojas >= s.maxOjas); });
    ev?.on('player:parry', () => this.rumble(0.35, 90, 0.9)); ev?.on('player:dodge', (p) => { if (p?.perfect) this.rumble(0.15, 70, 0.5); }); ev?.on('vajra:catch', (p) => this.rumble(p?.perfect ? 0.9 : 0.5, 110)); ev?.on('player:land', (p) => { if (p?.speed > 7) this.rumble(Math.min(0.8, p.speed / 22), 130); });
    ev?.on('combat:hit', (p) => { if (p?.tick) return; if (p?.source === 'player' || p?.source?.team === 'player') this.rumble(p.crit ? 0.7 : 0.35, p.killed ? 140 : 70); }); ev?.on('boss:roar', () => this.rumble(0.6, 700, 0.9));
  }
  /** `dead`: she is on the ground for a second. Nothing is shown that needs a pointer, so the mouse stays hers. */
  setContext(c, dead = false) {
    const from = this.context, was = this._dead; this._dead = dead; if (from === c) { if (c === 'ui' && was && !dead) this.unlock(); return; } this.context = c; for (const a of this.list) { a.fp = a.fr = a.qp = a.qr = a.sp = a.sr = false; a.used = true; } if (c !== 'game') this.act.aim.tog = false; if (c === 'ui') { for (const a of this.list) a.tog = false; if (!dead) this.unlock(); this._touchReset(); }
    if (c === 'game' && (from === 'cine' || was) && !this.locked && this.lookMode === 'lock' && this.device === 'kbm') this.lock(); // let go of in a scene: take it again, or look freely if the browser wants a click first
    this._cursorStyle(); this._touchShow();
  }

  // ---- touch ----------------------------------------------------------------------------------------------------------------------------------------------
  _layout() {
    const w = globalThis.innerWidth || 1280, h = globalThis.innerHeight || 720, L = this._s('controls.touchLayout', {}) || {}, u = Math.min(64, Math.min(w, h) / 5.6) * (L.scale || 1), flip = !!L.leftHanded; this.touch.unit = u; this.touch.stick.r = u * 0.95; this.touch.flip = flip; this.touch.opacity = L.opacity ?? 0.7;
    const tall = h > w, T = (this.touch.home = tall ? 'offsetsTall' : 'offsets'); // each way of holding the phone keeps its own places
    for (const b of this.touch.buttons) { const o = L[T]?.[b.action] || [0, 0], at = (tall && TALL[b.action]) || [b.ox, b.oy], x = (at[0] + o[0]) * u, y = (at[1] + o[1]) * u; b.r = b.ur * u; b.x = flip ? x : w - x; b.y = b.oy < 0 ? -y : h - y; } this._touchShow();
  }
  _touchShow() { const t = this.touch, v = this.device === 'touch' && this.context === 'game' && this._s('controls.touchAuto', true) !== false; t.active = v; this.G.events?.emit('input:touch', { visible: v, buttons: t.buttons, stick: t.stick, opacity: t.opacity }); }
  _show(action, on) { const b = this.touch.buttons.find((q) => q.action === action); if (b && b.shown !== on) { b.shown = on; if (this.touch.active) this._touchShow(); } }
  _touchReset() { const t = this.touch; if (!t) return; t.stick.on = false; t.stick.id = t.look.id = -1; t.stick.x = t.stick.y = 0; for (const b of t.buttons) { b.down = false; b.id = -1; } }
  _touchStart(e) {
    const t = this.touch, x = e.clientX, y = e.clientY; let best = null, bd = 1e9; for (const b of t.buttons) if (b.shown) { const d = Math.hypot(x - b.x, y - b.y); if (d < b.r * 1.25 + 6 && d / b.r < bd) { bd = d / b.r; best = b; } } // a little larger than drawn
    if (best) { best.down = best.tap = true; best.id = e.pointerId; best.lx = x; best.ly = y; return; }
    const left = (x < (globalThis.innerWidth || 1) * 0.45) !== t.flip; if (left && !t.stick.on) { const s = t.stick; s.on = true; s.id = e.pointerId; s.ox = x; s.oy = y; s.x = s.y = 0; } else if (t.look.id < 0) { t.look.id = e.pointerId; t.look.x = x; t.look.y = y; }
  }
  _touchMove(e) {
    const t = this.touch, x = e.clientX, y = e.clientY, s = t.stick;
    if (s.id === e.pointerId) { let dx = (x - s.ox) / s.r, dy = (y - s.oy) / s.r; const l = Math.hypot(dx, dy); if (l > 1.6) { s.ox += (dx - (dx / l) * 1.6) * s.r; s.oy += (dy - (dy / l) * 1.6) * s.r; dx = (dx / l) * 1.6; dy = (dy / l) * 1.6; } const dead = 0.12; s.x = l < dead ? 0 : dx; s.y = l < dead ? 0 : dy; return; } // the base follows the thumb
    if (t.look.id === e.pointerId) { this._tx += x - t.look.x; this._ty += y - t.look.y; t.look.x = x; t.look.y = y; return; }
    for (const b of t.buttons) if (b.id === e.pointerId && b.look) { this._tx += x - b.lx; this._ty += y - b.ly; b.lx = x; b.ly = y; }
  }
  _touchEnd(e) { const t = this.touch; if (t.stick.id === e.pointerId) { t.stick.on = false; t.stick.id = -1; t.stick.x = t.stick.y = 0; } if (t.look.id === e.pointerId) t.look.id = -1; for (const b of t.buttons) if (b.id === e.pointerId) { b.down = false; b.id = -1; } }

  // ---- bindings -------------------------------------------------------------------------------------------------------------------------------------------------
  bindings(n) { const a = this.act[n]; return a ? { keys: a.keys.slice(), pad: a.pad.slice() } : null; }
  label(code) { if (typeof code === 'number') return PADNAMES[this.padType][code] || 'B' + code; if (!code) return '—'; const m = this._keymap?.get?.(code); return NAMES[code] || (m ? m.toUpperCase() : code.replace(/^(Key|Digit|Numpad)/, '')); }
  glyph(n) { const a = this.act[n]; if (!a) return { device: this.device, code: null, label: '' }; const code = this.device === 'pad' ? a.pad[0] : a.keys[0]; return { device: this.device, code: code ?? null, label: this.device === 'touch' ? '' : this.label(code) }; }
  /** Other game actions already using a key or pad button. */
  conflicts(n, code) { const pair = (o) => typeof code === 'number' && ((n === 'jump' && o === 'interact') || (n === 'interact' && o === 'jump')); /* these two may share a pad button */ return REMAPPABLE.concat('pause').filter((o) => o !== n && !pair(o) && ((typeof code === 'number' ? this.act[o]?.pad : this.act[o]?.keys) || []).includes(code)); }
  rebind(n, code, slot = 0) {
    const pad = typeof code === 'number' || (typeof code === 'string' && /^Pad\d+$/.test(code)); if (typeof code === 'string' && pad) code = +code.slice(3); if (!this.act[n]) return; const key = pad ? 'controls.padMap' : 'controls.keyMap', map = { ...this._s(key, {}) }, cur = (pad ? this.act[n].pad : this.act[n].keys).slice(); cur[slot] = code;
    for (const o of this.conflicts(n, code)) map[o] = (pad ? this.act[o].pad : this.act[o].keys).filter((c) => c !== code); map[n] = cur.filter((c) => c !== null && c !== undefined); this.G.settings?.set(key, map); this._cfg(); this.G.events?.emit('input:bindings', {}); // a key can only do one thing: it is taken from whatever had it
  }
  /** rebind, and everyone who had that code gets the one this frees. Jump and Interact share a pad button: when one of them takes somebody else's, both move, or the other would end up with nothing. */
  swap(n, code, slot = 0) {
    const pad = typeof code === 'number', of = (a) => (pad ? this.act[a].pad : this.act[a].keys), old = of(n)[slot], lost = this.conflicts(n, code); if (lost.includes('pause')) return null; /* nobody takes the way to the menu */ const mate = pad && lost.length ? { jump: 'interact', interact: 'jump' }[n] : null, at = mate && old !== undefined ? of(mate).indexOf(old) : -1;
    this.rebind(n, code, slot); if (at >= 0) this.rebind(mate, code, at); if (old !== undefined && old !== null && old !== code) for (const a of lost) this.rebind(a, old, of(a).length); return lost;
  }
  resetBindings() { this.G.settings?.set('controls.keyMap', {}); this.G.settings?.set('controls.padMap', {}); this._cfg(); this.G.events?.emit('input:bindings', {}); }
  /** Wait for the next key, mouse button or pad button. Resolves to a code ('KeyF', 'Mouse2', 5) or null after Esc or 8 s. */
  capture() { this._cap?.(null); return new Promise((ok) => { let raf = 0; const end = performance.now() + 8000, held = new Set((this._pad()?.buttons || []).map((b, i) => (b.pressed ? i : -1))); const tick = () => { if (performance.now() > end) { this._captured(null); return; } const p = this._pad(); if (p) p.buttons.forEach((b, i) => { if (b.pressed && !held.has(i)) this._captured(i); else if (!b.pressed) held.delete(i); }); if (this._cap) raf = setTimeout(tick, 30); }; this._cap = (c) => { clearTimeout(raf); this._cap = null; ok(c); }; raf = setTimeout(tick, 30); }); }
  _captured(c) { this._cap?.(c); this.hits.clear(); this.keys.clear(); }
  dispose() { for (const f of this._offs) f(); this._offs.length = 0; }
  debugState() { return { device: this.device, context: this.context, look: this.lookMode, move: [+this._move.x.toFixed(2), +this._move.y.toFixed(2)], on: this.list.filter((a) => a.on).map((a) => a.name) }; }
}

const out = new Float64Array(2);
/** Radial dead zone, outer saturation at 95 %, then a power curve on the length. */
function stick(x, y, dead, pow) { const l = Math.hypot(x, y); if (l <= dead) { out[0] = out[1] = 0; return; } const m = Math.pow(Math.min(1, (l - dead) / (0.95 - dead)), pow) / l; out[0] = x * m; out[1] = y * m; }
