// Everything the player can change, kept between visits. game.settings is this object.
// settings.set(key, value) saves it and tells everyone: events 'settings' {key, value}.

const STORE = 'milkteeth.settings';

export const DEFAULTS = {
  quality: 'auto',      // 'auto' | 'low' | 'medium' | 'high'
  volume: 0.8,          // 0..1, master
  music: 0.8,
  sfx: 1,
  sens: 1,              // mouse, 0.2..3
  stickSens: 1,         // right stick, 0.2..3
  invertY: false,
  shake: 1,             // camera shake and screen kicks, 0..1
  rumble: true,
  showHints: true,
  bindings: null,       // only what differs from the defaults, see input.js
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    const out = {};
    for (const k in DEFAULTS) if (k in saved) out[k] = saved[k];
    return out;
  } catch { return {}; }          // private window or broken data: defaults
}

const listeners = new Set();

export const settings = {
  ...DEFAULTS,
  ...load(),
  set(key, value) {
    if (settings[key] === value && typeof value !== 'object') return;
    settings[key] = value;
    save();
    for (const fn of listeners) fn(key, value);
  },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  resetAll() { for (const k in DEFAULTS) settings.set(k, DEFAULTS[k]); },
};

function save() {
  try {
    const out = {};
    for (const k in DEFAULTS) out[k] = settings[k];
    localStorage.setItem(STORE, JSON.stringify(out));
  } catch { /* nothing to be done, the game works without it */ }
}
