// Keyboard, mouse and controller, folded into one set of actions.
//
//   input.update()             once per drawn frame, before anything reads it
//   input.move {x, y, mag}     x right, y forward, dead zone already taken out, mag 0..1
//   input.look {x, y}          radians to turn this frame, x right, y down, sensitivity applied
//   input.pressed(a)           went down this frame            input.released(a)
//   input.held(a)              is down now                     input.heldTime(a)  seconds
//   input.buffered(a, sec)     went down in the last sec seconds and nobody consumed it yet
//   input.consume(a)           take that press, so it does nothing twice
//   input.device               'kbm' | 'pad', whichever was touched last
//   input.context              'ui' | 'game', set by the UI: menus and the knight never share a press
//   input.rumble(strong, weak, sec)
//   input.glyph(a)             HTML for the key or button on the current device
import { settings } from './settings.js';

// Keys are KeyboardEvent.code, the place on the keyboard: WASD sits in the same spot on every layout.
// Mouse0 left, Mouse1 middle, Mouse2 right. Pad numbers are the W3C standard layout.
export const DEFAULT_BINDINGS = {
  light:  ['Mouse0', 'KeyJ'],            // the second key is for hands on a trackpad
  heavy:  ['KeyE', 'KeyK'],
  guard:  ['Mouse2', 'KeyL', 'KeyC'],
  dodge:  ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  bait:   ['KeyR'],
  coin:   ['KeyF'],
  lock:   ['KeyQ', 'Tab', 'Mouse1'],
  forward: ['KeyW', 'ArrowUp'],
  back_:   ['KeyS', 'ArrowDown'],
  left_:   ['KeyA', 'ArrowLeft'],
  right_:  ['KeyD', 'ArrowRight'],
};

const PAD_BINDINGS = {
  light:  [5, 2],        // RB, X
  heavy:  [7],           // RT
  guard:  [4],           // LB
  dodge:  [1, 0],        // B, A
  sprint: [1, 10],       // B held, LS
  bait:   [3],           // Y
  coin:   [6],           // LT
  lock:   [11],          // RS
};

// Menus are not rebindable, so nobody can lock themselves out.
const UI_KEYS = {
  confirm: ['Enter', 'NumpadEnter', 'Space'],
  back:    ['Escape', 'Backspace'],
  up:      ['ArrowUp', 'KeyW'],
  down:    ['ArrowDown', 'KeyS'],
  left:    ['ArrowLeft', 'KeyA'],
  right:   ['ArrowRight', 'KeyD'],
  pause:   ['Escape', 'KeyP'],
};
const UI_PAD = { confirm: [0], back: [1], up: [12], down: [13], left: [14], right: [15], pause: [9] };

const ALIAS = { parry: 'guard' };
const MOUSE_RAD = 0.0021;                    // radians per pixel at sensitivity 1
const STICK_YAW = 3.5, STICK_PITCH = 2.1;    // radians per second, stick pushed all the way
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
const PS_NAMES = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'SHARE', 'OPTIONS', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT'];

const actions = {};                          // name -> state
function action(name) {
  name = ALIAS[name] || name;
  return actions[name] || (actions[name] = { down: false, queued: false, up: false, pressed: false, released: false, since: 0, at: -1e9, ui: false });
}
for (const a in DEFAULT_BINDINGS) action(a);
for (const a in UI_KEYS) action(a).ui = true;

const keysDown = new Set();
const muted = new Set();                     // held while the context changed: silent until let go
let padButtons = [], padMuted = new Set(), stickMuted = false, padAxes = [0, 0, 0, 0], pad = null;
let keyToActions = {}, layout = null, events = null, now = performance.now() / 1000, last = now;
let anyQueued = false;
let mx = 0, my = 0, mouseTravel = 0, lastBig = 0, wantLock = false, lockLostAt = -1e9, canvas = null, uiRepeat = {};

function rebuild() {
  keyToActions = {};
  const b = bindings();
  for (const a in b) for (const k of b[a]) (keyToActions[k] || (keyToActions[k] = [])).push(a);
}
function bindings() { return { ...DEFAULT_BINDINGS, ...(settings.bindings || {}) }; }
rebuild();
settings.onChange((k) => { if (k === 'bindings') rebuild(); });

export const input = {
  move: { x: 0, y: 0, mag: 0 },
  look: { x: 0, y: 0 },
  device: 'kbm',
  padStyle: 'xbox',
  context: 'ui',
  locked: false,
  any: false,                  // something, anything, went down this frame


  pressed(a) { return action(a).pressed; },
  released(a) { return action(a).released; },
  held(a) { return action(a).down; },
  heldTime(a) { const s = action(a); return s.down ? now - s.since : 0; },
  buffered(a, sec = 0.2) { return now - action(a).at <= sec; },
  consume(a) { const s = action(a); s.at = -1e9; s.pressed = false; },
  clear() { for (const a in actions) { const s = actions[a]; s.at = -1e9; s.pressed = s.queued = s.released = s.up = false; } },

  setContext(c) {
    if (c === input.context) return;
    input.context = c;
    // What is down now belongs to the old screen. It counts again after it was let go.
    for (const k of keysDown) muted.add(k);
    padButtons.forEach((v, i) => v && padMuted.add(i));
    stickMuted = true;
    for (const a in actions) { const s = actions[a]; s.down = false; }
    input.clear();
    mx = my = 0;
  },

  update() {
    now = performance.now() / 1000;
    const dt = Math.min(0.1, now - last);
    last = now;
    readPad(dt);
    input.any = anyQueued;
    anyQueued = false;

    const inGame = input.context === 'game';
    for (const a in actions) {
      const s = actions[a];
      const codes = s.ui ? UI_KEYS[a] : (bindingsCache[a] || EMPTY);
      const btns = (s.ui ? UI_PAD[a] : PAD_BINDINGS[a]) || EMPTY;
      let down = false;
      if (s.ui ? (!inGame || a === 'pause') : inGame) {
        for (const c of codes) if (keysDown.has(c) && !muted.has(c)) down = true;
        for (const b of btns) if (padButtons[b] && !padMuted.has(b)) down = true;
        if (s.ui && !inGame) down = down || stickAsKeys(a);
      }
      s.pressed = (down && !s.down) || (s.queued && !s.down);
      s.released = (!down && s.down) || (s.queued && !down);
      if (s.pressed) { s.since = now; s.at = now; }
      s.queued = false;
      s.down = down;
    }

    // Held arrows walk through a menu at a steady pace.
    if (!inGame) for (const a of ['up', 'down', 'left', 'right']) {
      const s = actions[a];
      if (!s.down) { uiRepeat[a] = 0; continue; }
      if (s.pressed) uiRepeat[a] = now + 0.38;
      else if (now > uiRepeat[a]) { s.pressed = true; uiRepeat[a] = now + (a === 'left' || a === 'right' ? 0.06 : 0.11); }
    }

    // Walking. Keys and stick add up, whoever pushes harder wins.
    let x = 0, y = 0;
    if (inGame) {
      x = (actions.right_.down ? 1 : 0) - (actions.left_.down ? 1 : 0);
      y = (actions.forward.down ? 1 : 0) - (actions.back_.down ? 1 : 0);
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      const p = dead(padAxes[0], padAxes[1], 0.18, 0.92);
      if (p.m > Math.hypot(x, y)) { x = p.x; y = -p.y; }
    }
    input.move.x = x; input.move.y = y; input.move.mag = Math.min(1, Math.hypot(x, y));

    // Looking. A slow start on the stick for aiming, full speed at the rim.
    const inv = settings.invertY ? -1 : 1;
    let lx = 0, ly = 0;
    if (inGame) {
      lx = mx * MOUSE_RAD * settings.sens;
      ly = my * MOUSE_RAD * settings.sens * inv;
      const r = dead(padAxes[2], padAxes[3], 0.14, 0.95);
      if (r.m > 0) {
        const curve = Math.pow(r.m, 1.7) / r.m;
        lx += r.x * curve * STICK_YAW * settings.stickSens * dt;
        ly += r.y * curve * STICK_PITCH * settings.stickSens * inv * dt;
      }
    }
    input.look.x = lx; input.look.y = ly;
    mx = my = 0;
  },

  // ---- mouse capture ------------------------------------------------------
  // Call from a click or key press. Without the lock the mouse still turns the camera.
  capture(el) {
    if (el) canvas = el;
    wantLock = true;
    tryLock();
  },
  release() {
    wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock();
  },

  rumble(strong, weak, sec) {
    if (!settings.rumble || input.device !== 'pad' || !pad) return;
    const act = pad.vibrationActuator;
    if (act && act.playEffect) {
      act.playEffect('dual-rumble', { duration: Math.min(5000, sec * 1000), strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak) }).catch(() => {});
    }
  },

  // ---- names for prompts --------------------------------------------------
  keyName, padName,
  glyph(a, device = input.device) {
    a = ALIAS[a] || a;
    if (device === 'pad') {
      if (a === 'move') return padGlyph('L');
      if (a === 'look') return padGlyph('R');
      const b = (PAD_BINDINGS[a] || UI_PAD[a] || EMPTY)[0];
      return b === undefined ? '' : padGlyph(b);
    }
    if (a === 'move') return ['forward', 'left_', 'back_', 'right_'].map((k) => keyGlyph(bindingsCache[k][0])).join('');
    if (a === 'look') return '<i class="key mouse"><b class="m-move"></b></i>';
    const k = (bindingsCache[a] || UI_KEYS[a] || EMPTY)[0];
    return k === undefined ? '' : keyGlyph(k);
  },
  keysOf: (a) => (bindingsCache[a] || UI_KEYS[a] || EMPTY),
  padOf: (a) => (PAD_BINDINGS[a] || UI_PAD[a] || EMPTY),
  keyGlyph, padGlyph,

  // ---- changing a key -----------------------------------------------------
  // The next key or mouse button goes to done(code), Escape gives null.
  listen(done) { listening = done; },
  bind(a, code) {
    const b = {};
    const all = bindings();
    for (const k in all) b[k] = all[k].filter((c) => c !== code);
    b[a] = [code, ...b[a].slice(1)];
    settings.set('bindings', b);
  },
  resetBindings() { settings.set('bindings', null); },
};

const EMPTY = [];
let bindingsCache = bindings();
settings.onChange((k) => { if (k === 'bindings') bindingsCache = bindings(); });
let listening = null;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const deadOut = { x: 0, y: 0, m: 0 };
function dead(x, y, inner, outer) {
  const m = Math.hypot(x || 0, y || 0);
  if (m < inner) { deadOut.x = deadOut.y = deadOut.m = 0; return deadOut; }
  const k = clamp01((m - inner) / (outer - inner));
  deadOut.x = x / m * k; deadOut.y = y / m * k; deadOut.m = k;
  return deadOut;
}

function stickAsKeys(a) {
  if (stickMuted) {
    if (Math.hypot(padAxes[0] || 0, padAxes[1] || 0) > 0.35) return false;
    stickMuted = false;
  }
  const x = padAxes[0] || 0, y = padAxes[1] || 0;
  if (a === 'left') return x < -0.55 && Math.abs(x) > Math.abs(y);
  if (a === 'right') return x > 0.55 && Math.abs(x) > Math.abs(y);
  if (a === 'up') return y < -0.55 && Math.abs(y) > Math.abs(x);
  if (a === 'down') return y > 0.55 && Math.abs(y) > Math.abs(x);
  return false;
}

function readPad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : EMPTY;
  let active = null, first = null;
  for (const g of list) {
    if (!g || !g.connected) continue;
    first = first || g;
    if (g.buttons.some((b) => b.pressed || b.value > 0.4) || g.axes.some((v, i) => i < 4 && Math.abs(v) > 0.4)) active = active || g;
  }
  pad = active || (pad && list[pad.index]) || first;
  if (!pad) { padButtons = []; padAxes = [0, 0, 0, 0]; return; }
  const was = padButtons;
  padButtons = pad.buttons.map((b) => b.pressed || b.value > 0.35);
  if (padButtons.some((v, i) => v && !was[i])) anyQueued = true;
  for (const b of padMuted) if (!padButtons[b]) padMuted.delete(b);
  padAxes[0] = pad.axes[0]; padAxes[1] = pad.axes[1]; padAxes[2] = pad.axes[2] || 0; padAxes[3] = pad.axes[3] || 0;
  if (active) {
    input.padStyle = /054c|sony|dualsense|dualshock|playstation/i.test(pad.id) ? 'ps' : 'xbox';
    setDevice('pad');
  }
}

function setDevice(d) {
  if (input.device === d) return;
  input.device = d;
  document.documentElement.dataset.device = d;
  if (events) events.emit('device', { device: d });
}

// A tap that begins and ends between two frames still counts.
function press(code) {
  keysDown.add(code);
  const inGame = input.context === 'game';
  if (muted.has(code)) return;
  if (inGame) for (const a of keyToActions[code] || EMPTY) actions[a].queued = !actions[a].down;
  for (const a in UI_KEYS) if ((!inGame || a === 'pause') && UI_KEYS[a].includes(code)) actions[a].queued = !actions[a].down;
}

function onKey(e) {
  if (e.type === 'keyup') { keysDown.delete(e.code); muted.delete(e.code); return; }
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range') return;
  // Leave the browser its own shortcuts (F5, F11, F12, Ctrl+R ...).
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !/^F\d+$/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  setDevice('kbm');
  if (listening) { const l = listening; listening = null; muted.add(e.code); keysDown.add(e.code); l(e.code === 'Escape' ? null : e.code); return; }
  anyQueued = true;
  press(e.code);
  if (wantLock) tryLock();
}

function onMouse(e) {
  const code = 'Mouse' + e.button;
  if (e.type === 'mouseup') { keysDown.delete(code); muted.delete(code); return; }
  setDevice('kbm');
  if (e.button === 1) e.preventDefault();
  if (listening) { const l = listening; listening = null; e.preventDefault(); e.stopPropagation(); muted.add(code); keysDown.add(code); l(code); return; }
  anyQueued = true;
  press(code);
  if (wantLock) tryLock();
}

function onMove(e) {
  let dx = e.movementX || 0, dy = e.movementY || 0;
  // Chrome on Windows sometimes reports one huge jump while the pointer is locked.
  const big = Math.abs(dx) + Math.abs(dy);
  if (input.locked && big > 600 && lastBig < 120) { lastBig = big; return; }
  lastBig = big;
  mouseTravel = mouseTravel * 0.9 + big;
  if (mouseTravel > 12) setDevice('kbm');
  if (input.context === 'game') { mx += dx; my += dy; }
}

function tryLock() {
  if (document.pointerLockElement || !canvas || !canvas.requestPointerLock) return;
  if (performance.now() - lockLostAt < 1300) return;      // the browser refuses right after Escape, the next click works
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch((err) => { if (err && err.name === 'NotSupportedError') { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } });
  } catch { /* no lock: the mouse works without it */ }
}

function letGo() {
  keysDown.clear(); muted.clear();
  for (const a in actions) actions[a].queued = false;
}

function install() {
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('mousedown', onMouse, true);
  addEventListener('mouseup', onMouse, true);
  addEventListener('mousemove', onMove);
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('auxclick', (e) => e.preventDefault());
  addEventListener('blur', letGo);
  addEventListener('gamepaddisconnected', () => { if (input.device === 'pad' && events) events.emit('padlost', {}); });
  document.addEventListener('pointerlockchange', () => {
    const was = input.locked;
    input.locked = !!document.pointerLockElement;
    if (was && !input.locked) {
      lockLostAt = performance.now();
      mx = my = 0;
      if (wantLock && events) events.emit('unlocked', {});   // Escape while the mouse was caught: the UI pauses
    }
  });
  document.documentElement.dataset.device = input.device;
  // Real key names on the player's own keyboard, where the browser tells us.
  if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
    navigator.keyboard.getLayoutMap().then((m) => { layout = m; if (events) events.emit('device', { device: input.device }); }).catch(() => {});
  }
}

// ---- how a key looks ------------------------------------------------------
const KEY_NAMES = {
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', NumpadEnter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
};
function keyName(code) {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (layout && layout.get(code)) return layout.get(code).toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
function padName(b) { return (input.padStyle === 'ps' ? PS_NAMES : PAD_NAMES)[b] || 'B' + b; }

function keyGlyph(code) {
  if (/^Mouse[012]$/.test(code)) return `<i class="key mouse"><b class="m-${code.slice(-1)}"></b></i>`;
  const n = keyName(code);
  return `<i class="key${n.length > 1 ? ' wide' : ''}">${n}</i>`;
}
function padGlyph(b) {
  if (b === 'L' || b === 'R') return `<i class="pad stick">${b}</i>`;
  const n = padName(b);
  if (b < 4) return `<i class="pad face f${b} ${input.padStyle}">${n}</i>`;
  if (b === 10 || b === 11) return `<i class="pad stick click">${b === 10 ? 'L' : 'R'}</i>`;
  if (b >= 12) return `<i class="pad dpad">${['↑', '↓', '←', '→'][b - 12]}</i>`;
  return `<i class="pad ${b < 8 ? 'shoulder' : 'menu'}">${n}</i>`;
}

let installed = false;
export function createInput(game) {
  events = (game && game.events) || events;
  canvas = (game && (game.canvas || (game.renderer && game.renderer.domElement))) || canvas;
  if (!installed) { installed = true; install(); }
  return input;
}
