// Keyboard + mouse + standard controller, one set of action names for both.
// G.input.update(rawDt) runs first in every frame.

const KEYS = {
  light: [], heavy: ['KeyF'], parry: ['KeyC'], dodge: ['Space'], sprint: ['ShiftLeft', 'ShiftRight'],
  lock: ['KeyQ', 'Tab'], heal: ['KeyR'], silver: ['KeyE'], pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter', 'Space'], back: ['Escape', 'Backspace'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
};
const MOUSE = { light: 0, lock: 1, parry: 2 };
// standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 BACK, 9 START, 10 LS, 11 RS, 12-15 dpad
const PAD = {
  light: [5], heavy: [7], parry: [4, 6], dodge: [1], sprint: [10], lock: [11], heal: [2], silver: [3], pause: [9],
  confirm: [0], back: [1], up: [12], down: [13], left: [14], right: [15],
};
const REPEATS = ['up', 'down', 'left', 'right'];
const ACTIONS = Object.keys(KEYS);
const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Quote', 'Slash']);

export function createInput(G) {
  const codes = new Set();          // keys that are down now
  const tapped = new Set();         // keys that went down since the last update (so a fast tap is never lost)
  const buttons = [false, false, false, false, false];
  const btnTapped = [false, false, false, false, false];
  const now = {}, was = {}, edge = {}, up = {}, repeat = {};
  for (const a of ACTIONS) { now[a] = was[a] = edge[a] = up[a] = false; repeat[a] = 0; }

  let mx = 0, my = 0;               // mouse movement since the last update
  let padIndex = -1, wantLock = false, pausePulse = false, lastPause = -1;

  const I = {
    move: { x: 0, y: 0 }, look: { x: 0, y: 0 },
    device: 'kbm', padConnected: false, pointerLocked: false,
    settings: { sens: 1, padSens: 1, invertY: false, rumble: true },
    pressed: a => !!edge[a],
    held: a => !!now[a],
    released: a => !!up[a],
    lockPointer, unlockPointer, rumble, update, reset, clear,
  };

  const canvas = () => G.renderer?.domElement || document.querySelector('canvas');
  const playing = () => (G.state === 'fight' || G.state === 'intro') && !G.paused;

  function setDevice(d) {
    if (I.device === d) return;
    I.device = d;
    G.emit?.('input:device', { device: d });
  }

  function lockPointer() {
    wantLock = true;
    const c = canvas();
    if (!c || document.pointerLockElement === c || I.device === 'pad') return;
    try {
      const p = c.requestPointerLock({ unadjustedMovement: true });
      p?.catch?.(() => { try { c.requestPointerLock()?.catch?.(() => {}); } catch { /* the mouse still works without the lock */ } });
    } catch { /* the mouse still works without the lock */ }
  }
  function unlockPointer() {
    wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  addEventListener('keydown', e => {
    if (PREVENT.has(e.code) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
    if (e.repeat) return;
    codes.add(e.code); tapped.add(e.code);
    setDevice('kbm');
  });
  addEventListener('keyup', e => { codes.delete(e.code); });
  addEventListener('mousedown', e => {
    if (e.button === 1) e.preventDefault();
    if (playing()) {
      buttons[e.button] = true; btnTapped[e.button] = true;
      if (!document.pointerLockElement) lockPointer();
    }
    setDevice('kbm');
  });
  addEventListener('mouseup', e => { buttons[e.button] = false; });
  addEventListener('mousemove', e => {
    if (!playing()) return;
    // some browsers report one absurd jump right after locking
    if (Math.abs(e.movementX) > 900 || Math.abs(e.movementY) > 900) return;
    mx += e.movementX; my += e.movementY;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) setDevice('kbm');
  });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('auxclick', e => e.preventDefault());
  addEventListener('blur', () => { clear(); if (playing() && G.state === 'fight') pausePulse = true; });
  document.addEventListener('pointerlockchange', () => {
    const locked = !!document.pointerLockElement;
    if (I.pointerLocked && !locked && wantLock && G.state === 'fight' && !G.paused) pausePulse = true;   // Esc is swallowed by the lock
    I.pointerLocked = locked;
  });
  addEventListener('gamepadconnected', e => { padIndex = e.gamepad.index; I.padConnected = true; });
  addEventListener('gamepaddisconnected', () => {
    padIndex = -1; I.padConnected = false;
    if (I.device === 'pad' && G.state === 'fight' && !G.paused) pausePulse = true;
  });

  function getPad() {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    if (padIndex >= 0 && pads[padIndex]?.connected) return pads[padIndex];
    for (const p of pads) if (p && p.connected && p.buttons.length >= 12) { padIndex = p.index; return p; }
    return null;
  }

  function rumble(strong = 0.5, weak = 0.5, ms = 120) {
    if (I.device !== 'pad' || !I.settings.rumble) return;
    const p = getPad();
    try {
      p?.vibrationActuator?.playEffect('dual-rumble', {
        duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak),
      })?.catch?.(() => {});
    } catch { /* no motors */ }
  }

  function clear() {
    codes.clear(); tapped.clear(); buttons.fill(false); btnTapped.fill(false);
    mx = my = 0;
  }
  function reset() { mx = my = 0; }

  // radial dead zone, rescaled so that the edge of it is 0
  function stick(x, y, dead, out) {
    const l = Math.hypot(x, y);
    if (l < dead) { out.x = out.y = 0; return 0; }
    const k = Math.min(1, (l - dead) / (0.95 - dead)) / l;
    out.x = x * k; out.y = y * k;
    return l * k;
  }
  const ls = { x: 0, y: 0 }, rs = { x: 0, y: 0 };

  function update(dt) {
    const pad = getPad();
    I.padConnected = !!pad;
    let lsl = 0, rsl = 0, any = false;
    if (pad) {
      lsl = stick(pad.axes[0] || 0, pad.axes[1] || 0, 0.17, ls);
      rsl = stick(pad.axes[2] || 0, pad.axes[3] || 0, 0.14, rs);
      for (const b of pad.buttons) if (b.pressed || b.value > 0.4) { any = true; break; }
      if (any || lsl > 0.3 || rsl > 0.3) setDevice('pad');
    } else { ls.x = ls.y = rs.x = rs.y = 0; }

    const S = G.settings || {};
    const fight = playing();
    for (const a of ACTIONS) {
      was[a] = now[a];
      let d = false, tap = false;
      for (const c of KEYS[a]) { if (codes.has(c)) d = true; if (tapped.has(c)) tap = true; }
      const mb = MOUSE[a];
      if (mb !== undefined) { if (buttons[mb]) d = true; if (btnTapped[mb]) tap = true; }
      if (pad) for (const i of PAD[a] || []) { const b = pad.buttons[i]; if (b && (b.pressed || b.value > 0.4)) d = true; }
      if (!fight && lsl > 0.55) {
        if (a === 'up' && ls.y < -0.55 || a === 'down' && ls.y > 0.55 || a === 'left' && ls.x < -0.55 || a === 'right' && ls.x > 0.55) d = true;
      }
      now[a] = d;
      edge[a] = (d && !was[a]) || (tap && !(was[a] && d));
      up[a] = (!d && was[a]) || (tap && !d);
      if (d) repeat[a] += dt; else repeat[a] = 0;
    }
    for (const a of REPEATS) if (repeat[a] > 0.42) { edge[a] = true; repeat[a] -= 0.13; }

    // one press of Esc must never count twice (key event + lost pointer lock)
    if (pausePulse) edge.pause = true;
    pausePulse = false;
    if (edge.pause) {
      const t = performance.now();
      if (t - lastPause < 220) edge.pause = false; else lastPause = t;
    }

    // move: y is forward
    let x = (codes.has('KeyD') || codes.has('ArrowRight') ? 1 : 0) - (codes.has('KeyA') || codes.has('ArrowLeft') ? 1 : 0);
    let y = (codes.has('KeyW') || codes.has('ArrowUp') ? 1 : 0) - (codes.has('KeyS') || codes.has('ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    if (!l && lsl > 0) { x = ls.x; y = -ls.y; }
    I.move.x = x; I.move.y = y;

    // look: radians in this frame
    const sens = (S.sens ?? S.sensitivity ?? 1) * I.settings.sens;
    const inv = (S.invertY ?? I.settings.invertY) ? -1 : 1;
    I.look.x = mx * 0.0021 * sens;
    I.look.y = my * 0.0019 * sens * inv;
    if (rsl > 0) {
      const curve = 0.35 + 0.65 * rsl;
      I.look.x += rs.x * curve * 3.5 * dt * sens * I.settings.padSens;
      I.look.y += rs.y * curve * 2.3 * dt * sens * I.settings.padSens * inv;
    }
    mx = my = 0;
    tapped.clear(); btnTapped.fill(false);
  }

  return I;
}
