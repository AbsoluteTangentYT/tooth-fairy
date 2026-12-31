// One event bus for the whole game. bus.on(name, fn) returns a function that unsubscribes. '*' hears everything.
const handlers = new Map();

export const bus = {
  on(name, fn) {
    if (!handlers.has(name)) handlers.set(name, []);
    handlers.get(name).push(fn);
    return () => bus.off(name, fn);
  },
  off(name, fn) {
    const list = handlers.get(name);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  },
  emit(name, data = {}) {
    const list = handlers.get(name);
    if (list) for (const fn of list.slice()) call(fn, data, name);
    const all = handlers.get('*');
    if (all) for (const fn of all.slice()) call(fn, data, name);
  },
};

function call(fn, data, name) {
  // a broken listener must never stop the fight
  try { fn(data, name); } catch (e) { console.error(`[bus] listener for "${name}" failed:`, e); }
}

export const on = bus.on;
export const off = bus.off;
export const emit = bus.emit;
