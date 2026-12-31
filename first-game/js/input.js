// Keyboard, mouse and controller become the same set of actions.
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.keys = {}; this.mb = {}; this.dx = 0; this.dy = 0; this.edge = {}; this.pad = {}; this.padPrev = []; this.device = 'kb'; this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.held = {}; this.nav = []; this.sens = 1; this.invert = false; this.rumbleOn = true; this.want = false; this.t = 0; this.navT = 0;
    const map = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'roll', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyE: 'heavy', KeyF: 'coin', KeyR: 'bait', KeyQ: 'lock', Tab: 'lock' };
    addEventListener('keydown', e => { if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.device = 'kb'; if (e.repeat) return; this.any = true; const a = map[e.code]; if (a) { this.keys[a] = true; this.edge[a] = true; }
      const n = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'ok', Space: 'ok', Escape: 'back', KeyP: 'pause' }[e.code]; if (n) this.nav.push(n); });
    addEventListener('keyup', e => { const a = map[e.code]; if (a) this.keys[a] = false; });
    addEventListener('mousedown', e => { this.device = 'kb'; this.any = true; const a = ['light', 'heavy', 'guard'][e.button]; if (!a) return; if (this.want && document.pointerLockElement !== canvas) this.lock(); this.mb[a] = true; this.edge[a] = true; });
    addEventListener('mouseup', e => { const a = ['light', 'heavy', 'guard'][e.button]; if (a) this.mb[a] = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) { this.dx += Math.max(-300, Math.min(300, e.movementX)); this.dy += Math.max(-300, Math.min(300, e.movementY)); if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.device = 'kb'; } });
    addEventListener('blur', () => { this.keys = {}; this.mb = {}; });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && this.want && this.onUnlock) this.onUnlock(); });
  }
  lock() { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch { /* not allowed yet: the next click asks again */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  poll(dt) {
    this.t += dt; const e = this.edge; this.edge = {}; const gp = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected && p.buttons.length >= 12);
    let mx = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0), my = (this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0); let lx = this.dx * 0.0022 * this.sens, ly = this.dy * 0.0020 * this.sens * (this.invert ? -1 : 1); this.dx = this.dy = 0;
    const h = { light: this.mb.light, heavy: this.mb.heavy || this.keys.heavy, guard: this.mb.guard, sprint: this.keys.sprint, roll: this.keys.roll };
    if (gp) {
      this.gp = gp; const b = i => gp.buttons[i]?.pressed || (gp.buttons[i]?.value > 0.4), M = { 0: 'roll', 1: 'roll', 2: 'coin', 3: 'bait', 4: 'guard', 5: 'light', 6: 'guard', 7: 'heavy', 11: 'lock', 9: 'start', 8: 'select', 12: 'dup', 13: 'ddown', 14: 'dleft', 15: 'dright' };
      for (const i in M) { const d = b(i), was = this.padPrev[i]; if (d && !was) { this.device = 'pad'; this.any = true; const a = M[i]; e[a] = true; if (i == 0) this.nav.push('ok'); if (i == 1) this.nav.push('back'); if (a === 'start') this.nav.push('pause'); if (a[0] === 'd' && a !== 'down') this.nav.push(a.slice(1)); } this.padPrev[i] = d; if (d && (i == 4 || i == 6)) h.guard = true; if (d && i == 5) h.light = true; if (d && i == 7) h.heavy = true; if (d && (i == 1 || i == 0)) { h.roll = true; } }
      this.bT = b(1) || b(0) ? (this.bT || 0) + dt : 0; if (this.bT > 0.28) h.sprint = true;
      const dz = (x, y) => { const l = Math.hypot(x, y); return l < 0.18 ? [0, 0] : [x / l * Math.min(1, (l - 0.18) / 0.75), y / l * Math.min(1, (l - 0.18) / 0.75)]; };
      const [ax, ay] = dz(gp.axes[0] || 0, gp.axes[1] || 0), [bx, by] = dz(gp.axes[2] || 0, gp.axes[3] || 0); if (ax || ay) { mx = ax; my = -ay; this.device = 'pad'; } if (bx || by) { lx += bx * Math.abs(bx) * dt * 3.4 * this.sens; ly += by * Math.abs(by) * dt * 2.3 * this.sens * (this.invert ? -1 : 1); this.device = 'pad'; }
      this.navT -= dt; if (Math.abs(ay) > 0.6 || Math.abs(ax) > 0.6) { if (this.navT <= 0) { this.nav.push(Math.abs(ay) > Math.abs(ax) ? (ay < 0 ? 'up' : 'down') : (ax < 0 ? 'left' : 'right')); this.navT = 0.26; } } else this.navT = 0;
    }
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; } this.move.x = mx; this.move.y = my; this.look.x = lx; this.look.y = ly; this.held = h; this.now = e; return e;
  }
  rumble(a, b, ms) { if (this.device !== 'pad' || !this.rumbleOn) return; try { this.gp?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, a), weakMagnitude: Math.min(1, b) })?.catch?.(() => { }); } catch { /* controller without motors */ } }
}
