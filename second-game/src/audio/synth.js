// Every sound effect in the game is computed here, sample by sample: struck modes for metal, glass and enamel,
// filtered noise for air, cloth and rubble, falling sines for weight. Pure functions, no DOM, so a worker can do it.

export const SR = 44100;
const TAU = Math.PI * 2;

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ building blocks
const buf = s => new Float32Array(Math.max(8, Math.round(s * SR)));
const val = (x, p) => (typeof x === 'function' ? x(p) : x);
const mixTo = (a, b, p) => a + (b - a) * p;
const expTo = (a, b, p) => a * Math.pow(b / a, p);
const bell = (p, peak = 0.5, sharp = 2) => { const x = p < peak ? p / peak : (1 - p) / (1 - peak); return Math.pow(Math.max(0, Math.sin(x * Math.PI / 2)), sharp); };

// something that was struck and rings: modes = [frequency, amplitude, seconds to silence]
function ring(out, t0, modes, g = 1) {
  const i0 = Math.max(0, Math.round(t0 * SR));
  for (const [f, a, d] of modes) {
    if (f > SR * 0.46 || f < 15) continue;
    const w = TAU * f / SR, r = Math.exp(-6.91 / (d * SR)), c = 2 * r * Math.cos(w), rr = r * r;
    let y1 = 0, y2 = -Math.sin(w) * a * g / r;
    const n = Math.min(out.length, i0 + Math.ceil(d * 1.25 * SR));
    for (let i = i0; i < n; i++) { const y = c * y1 - rr * y2; y2 = y1; y1 = y; out[i] += y; }
  }
}

// noise through a filter that can move. f, g may be functions of progress 0..1
function hiss(out, t0, dur, { f = 1000, q = 0.7, g = 1, type = 'bp', rnd = Math.random } = {}) {
  const i0 = Math.round(t0 * SR), n = Math.round(dur * SR);
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0, k = 1 / q, amp = 0;
  for (let i = 0; i < n; i++) {
    const j = i0 + i; if (j >= out.length) break;
    if ((i & 31) === 0) {
      const p = i / n, w = Math.tan(Math.PI * Math.min(0.45, Math.max(0.0004, val(f, p) / SR)));
      k = 1 / val(q, p); a1 = 1 / (1 + w * (w + k)); a2 = w * a1; a3 = w * a2; amp = val(g, p);
    }
    const x = rnd() * 2 - 1, v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    const y = type === 'lp' ? v2 : type === 'hp' ? x - k * v1 - v2 : v1 * k;
    if (j >= 0) out[j] += y * amp;
  }
}

// weight: a sine that falls
function thump(out, t0, { f0 = 160, f1 = 45, sweep = 0.05, dur = 0.4, g = 1, drive = 1.5, attack = 0.0015 } = {}) {
  const i0 = Math.round(t0 * SR), n = Math.round(dur * 1.15 * SR), norm = 1 / Math.tanh(drive);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const j = i0 + i; if (j >= out.length) break;
    const t = i / SR;
    ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / sweep)) / SR;
    const e = Math.min(1, t / attack) * Math.exp(-6.0 * t / dur);
    if (j >= 0) out[j] += Math.tanh(Math.sin(ph) * drive) * norm * e * g;
  }
}

// a tone with a moving pitch: f and g are functions of progress
function tone(out, t0, dur, f, g, { h = [1], vib = 0, vibF = 5.5, fold = 0 } = {}) {
  const i0 = Math.round(t0 * SR), n = Math.round(dur * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const j = i0 + i; if (j >= out.length) break;
    const p = i / n, t = i / SR;
    ph += TAU * val(f, p) * (1 + vib * Math.sin(TAU * vibF * t)) / SR;
    let s = 0;
    for (let k = 0; k < h.length; k++) if (h[k]) s += h[k] * Math.sin(ph * (k + 1));
    if (fold) s = Math.sin(s * fold);
    if (j >= 0) out[j] += s * val(g, p);
  }
}

// a very short knock: the first millisecond of two hard things meeting
function click(out, t0, g = 1, len = 0.0016, rnd = Math.random) {
  const i0 = Math.round(t0 * SR), n = Math.round(len * SR);
  for (let i = 0; i < n && i0 + i < out.length; i++) if (i0 + i >= 0) out[i0 + i] += (rnd() * 2 - 1) * g * (1 - i / n);
}

// many little pieces: porcelain, enamel, rubble. Dense at first, thinning out.
function shards(out, t0, { n = 40, spread = 0.4, f0 = 1800, f1 = 8000, d0 = 0.015, d1 = 0.09, g = 0.3, curve = 2.4, rnd }) {
  for (let i = 0; i < n; i++) {
    const p = Math.pow(rnd(), curve), t = t0 + p * spread, f = expTo(f0, f1, rnd()), a = g * (0.25 + 0.75 * rnd()) * (1 - p * 0.75);
    const d = mixTo(d0, d1, rnd() ** 2);
    ring(out, t, [[f, a, d], [f * (1.52 + rnd() * 0.25), a * 0.55, d * 0.7], [f * (2.3 + rnd() * 0.4), a * 0.3, d * 0.5]]);
    click(out, t, a * 0.7, 0.0008, rnd);
  }
}

// silver, bell metal, glass
const COIN = [[1, 1, 1], [1.483, 0.62, 0.8], [2.03, 0.5, 0.62], [2.71, 0.42, 0.5], [3.42, 0.25, 0.35]];
const BLADE = [[1, 0.8, 1], [1.41, 0.7, 0.9], [1.93, 0.75, 0.95], [2.42, 0.55, 0.7], [2.98, 0.6, 0.62], [3.67, 0.45, 0.5], [4.41, 0.42, 0.42], [5.27, 0.32, 0.34], [6.31, 0.26, 0.27], [7.6, 0.2, 0.2], [9.1, 0.14, 0.15]];
const BELL = [[0.5, 0.6, 1.2], [1, 0.9, 1], [1.19, 0.7, 0.85], [1.5, 0.45, 0.7], [2, 0.8, 0.75], [2.51, 0.35, 0.5], [2.67, 0.3, 0.45], [3.01, 0.32, 0.4], [4.02, 0.26, 0.3], [5.3, 0.16, 0.2]];
function strike(out, t0, table, f, g, d, rnd, spread = 0.006) {
  const m = [];
  for (const [r, a, k] of table) {
    const x = 1 + (rnd() - 0.5) * spread;
    m.push([f * r * x, a * g, d * k], [f * r * x * (1 + 0.0016 + rnd() * 0.002), a * g * 0.45, d * k * 0.9]); // doubled, so it beats
  }
  ring(out, t0, m);
}
const coin = (out, t0, f, g, d, rnd) => { strike(out, t0, COIN, f, g * 0.45, d, rnd, 0.012); click(out, t0, g * 0.5, 0.0007, rnd); };

// enamel on marble
function tooth(out, t0, g, rnd, big = 1) {
  const f = (2300 + rnd() * 1500) / big;
  ring(out, t0, [[f, g * 0.8, 0.022 * big], [f * 1.62, g * 0.6, 0.016 * big], [f * 2.45, g * 0.4, 0.011], [f * 0.37, g * 0.5, 0.02 * big]]);
  click(out, t0, g * 0.6, 0.0009, rnd);
}
function bounce(out, t0, fn, { n = 5, first = 0.17, ratio = 0.66, g = 1, fall = 0.6, rnd }) {
  let t = t0, dt = first, a = g;
  for (let i = 0; i < n; i++) { fn(t, a); t += dt * (0.94 + rnd() * 0.12); dt *= ratio; a *= fall; if (dt < 0.012) break; }
  return t;
}

// air moving round a blade
function whoosh(out, t0, dur, lo, hi, g, rnd, { peak = 0.45, q = 1.1, tail = 0.6, sharp = 2.4 } = {}) {
  const sweep = p => (p < peak ? expTo(lo, hi, p / peak) : expTo(hi, lo * (1 + tail), (p - peak) / (1 - peak)));
  hiss(out, t0, dur, { f: sweep, q, g: p => g * bell(p, peak, sharp), rnd });
  hiss(out, t0, dur, { f: p => sweep(p) * 2.1, q: 5, g: p => g * 0.22 * bell(p, peak, sharp * 1.4), rnd });
  hiss(out, t0, dur, { f: p => sweep(p) * 0.4, q: 0.8, g: p => g * 0.5 * bell(p, peak, sharp), rnd });
}

function drive(out, k) { const n = 1 / Math.tanh(k); for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * k) * n; return out; }
function reverse(out) { out.reverse(); return out; }
function copyIn(out, src, t0, g = 1) { const i0 = Math.round(t0 * SR); for (let i = 0; i < src.length && i + i0 < out.length; i++) out[i + i0] += src[i] * g; }
function wide(fn, rnd) { return [fn(rnd), fn(rnd)]; }                        // the same recipe with two rolls of the dice: stereo

// ------------------------------------------------------------------ the recipes
// name: { n: variants, g: loudness 0..1, make(rnd, variant) }
export const SOUNDS = {
  // ---- menu
  uiMove: { n: 3, g: 0.34, make: r => { const o = buf(0.12); tooth(o, 0, 0.7, r, 1.25); thump(o, 0, { f0: 420, f1: 240, sweep: 0.01, dur: 0.04, g: 0.5 }); return o; } },
  uiSelect: { n: 1, g: 0.6, make: r => { const o = buf(1.7); coin(o, 0, 1568, 0.7, 1.4, r); coin(o, 0.07, 2349, 0.5, 1.2, r); thump(o, 0, { f0: 170, f1: 70, dur: 0.22, g: 0.6 }); return o; } },
  uiBack: { n: 1, g: 0.42, make: r => { const o = buf(0.3); tooth(o, 0, 0.8, r, 1.2); tooth(o, 0.07, 0.6, r, 1.6); thump(o, 0.07, { f0: 220, f1: 120, dur: 0.08, g: 0.5 }); return o; } },
  uiStart: {
    n: 1, g: 0.95, make: r => wide(() => {
      const o = buf(4.2), s = buf(0.9); coin(s, 0, 1175, 0.5, 0.85, r); coin(s, 0, 1760, 0.4, 0.8, r); copyIn(o, reverse(s), 0, 0.9);
      thump(o, 0.88, { f0: 95, f1: 31, sweep: 0.12, dur: 1.7, g: 1.1, drive: 2.2 }); strike(o, 0.88, BELL, 147, 0.5, 3.4, r);
      hiss(o, 0.88, 1.6, { type: 'lp', f: p => expTo(1800, 90, p), g: p => 0.5 * Math.exp(-5 * p), rnd: r });
      return o;
    }, r)
  },

  // ---- the knight
  step: {
    n: 6, g: 0.3, make: r => {
      const o = buf(0.3); thump(o, 0, { f0: 150 + r() * 40, f1: 74, sweep: 0.018, dur: 0.085, g: 0.8 });
      hiss(o, 0, 0.05, { f: 1900 + r() * 900, q: 0.8, g: p => 0.5 * (1 - p) ** 2, rnd: r });
      tooth(o, 0.001, 0.22, r, 1.5); hiss(o, 0.045 + r() * 0.015, 0.06, { f: 2700, q: 0.7, g: p => 0.24 * bell(p, 0.3), rnd: r });
      for (let i = 0; i < 3; i++) ring(o, 0.01 + r() * 0.09, [[3300 + r() * 3600, 0.045, 0.05 + r() * 0.05], [5200 + r() * 3000, 0.03, 0.04]]);
      return o;
    }
  },
  land: { n: 2, g: 0.6, make: r => { const o = buf(0.5); thump(o, 0, { f0: 170, f1: 52, dur: 0.24, g: 1 }); hiss(o, 0, 0.2, { f: 1200, g: p => 0.6 * (1 - p) ** 3, rnd: r }); shards(o, 0.01, { n: 9, spread: 0.18, g: 0.12, rnd: r }); return o; } },
  roll: {
    n: 3, g: 0.5, make: r => {
      const o = buf(0.62); hiss(o, 0, 0.46, { type: 'lp', f: p => 500 + 1500 * bell(p, 0.35), g: p => 1.1 * bell(p, 0.35, 1.6), rnd: r });
      whoosh(o, 0, 0.34, 300, 900, 0.5, r); thump(o, 0.13, { f0: 120, f1: 55, dur: 0.15, g: 0.6 }); thump(o, 0.3 + r() * 0.03, { f0: 140, f1: 60, dur: 0.12, g: 0.45 });
      for (let i = 0; i < 9; i++) { const t = 0.05 + r() * 0.36, f = 1500 + r() * 3200; ring(o, t, [[f, 0.09, 0.06], [f * 1.57, 0.07, 0.05], [f * 2.3, 0.04, 0.04]]); }
      return o;
    }
  },
  swing1: { n: 3, g: 0.55, make: r => { const o = buf(0.34); whoosh(o, 0, 0.29, 380, 1500 + r() * 300, 1.5, r); ring(o, 0.05, [[2350, 0.03, 0.2], [3710, 0.025, 0.16]]); return o; } },
  swing2: { n: 3, g: 0.58, make: r => { const o = buf(0.36); whoosh(o, 0, 0.31, 450, 1850 + r() * 300, 1.5, r, { peak: 0.5 }); ring(o, 0.05, [[2620, 0.03, 0.2], [4110, 0.025, 0.16]]); return o; } },
  swing3: { n: 2, g: 0.7, make: r => { const o = buf(0.5); whoosh(o, 0, 0.44, 260, 1500 + r() * 200, 1.8, r, { peak: 0.55 }); ring(o, 0.1, [[1950, 0.04, 0.3], [3120, 0.03, 0.22]]); return o; } },
  swingHeavy: { n: 2, g: 0.85, make: r => { const o = buf(0.7); whoosh(o, 0, 0.6, 130, 1050 + r() * 150, 2.0, r, { peak: 0.6 }); thump(o, 0.12, { f0: 70, f1: 40, dur: 0.4, g: 0.35, attack: 0.09 }); ring(o, 0.2, [[1480, 0.05, 0.4], [2360, 0.04, 0.3], [3790, 0.03, 0.2]]); return o; } },
  charge: { n: 1, g: 0.42, make: r => { const o = buf(1.3); tone(o, 0, 1.25, p => expTo(110, 330, p), p => 0.28 * p * (p > 0.97 ? (1 - p) / 0.03 : 1), { h: [1, 0.5, 0.33, 0.2, 0.12], vib: 0.012, vibF: 13 }); hiss(o, 0, 1.25, { f: p => expTo(500, 5200, p), q: 3, g: p => 0.5 * p * p * (p > 0.97 ? (1 - p) / 0.03 : 1), rnd: r }); return o; } },
  chargeFull: { n: 1, g: 0.6, make: r => { const o = buf(1.3); strike(o, 0, BLADE, 1174.7, 0.28, 0.9, r); coin(o, 0, 2349.3, 0.4, 0.9, r); thump(o, 0, { f0: 240, f1: 90, dur: 0.14, g: 0.6 }); return o; } },

  // ---- steel into porcelain
  hit: {
    n: 5, g: 0.78, make: r => {
      const o = buf(0.6); click(o, 0, 1.4, 0.003, r); thump(o, 0, { f0: 230, f1: 62, sweep: 0.03, dur: 0.17, g: 1.25, drive: 2.4 });
      hiss(o, 0, 0.11, { f: p => expTo(4200, 1400, p), q: 0.8, g: p => 1.5 * (1 - p) ** 2.2, rnd: r });
      shards(o, 0.002, { n: 14, spread: 0.07, f0: 1500, f1: 6000, d0: 0.01, d1: 0.06, g: 0.26, rnd: r }); shards(o, 0.07, { n: 9, spread: 0.36, f0: 2600, f1: 8000, g: 0.09, rnd: r });
      ring(o, 0, [[830 + r() * 90, 0.24, 0.11], [1370 + r() * 120, 0.2, 0.09], [2210 + r() * 200, 0.14, 0.07]]); return drive(o, 1.6);
    }
  },
  hitHeavy: {
    n: 3, g: 0.98, make: r => {
      const o = buf(1.2); click(o, 0, 2, 0.004, r); thump(o, 0, { f0: 210, f1: 38, sweep: 0.055, dur: 0.46, g: 1.7, drive: 3 });
      hiss(o, 0, 0.2, { f: p => expTo(3600, 500, p), q: 0.7, g: p => 2 * (1 - p) ** 2.4, rnd: r });
      shards(o, 0.004, { n: 42, spread: 0.16, f0: 1100, f1: 6500, d0: 0.012, d1: 0.1, g: 0.3, rnd: r }); shards(o, 0.12, { n: 26, spread: 0.8, f0: 2200, f1: 9000, d1: 0.12, g: 0.13, rnd: r });
      strike(o, 0, BLADE, 540, 0.1, 0.7, r); return drive(o, 2);
    }
  },
  hitWing: { n: 3, g: 0.62, make: r => { const o = buf(0.45); thump(o, 0, { f0: 180, f1: 80, dur: 0.12, g: 0.8 }); let a = 0; hiss(o, 0, 0.32, { type: 'hp', f: 1700, g: p => { a = 0.6 * a + 0.4 * (r() < 0.45 ? 1 : 0.1); return 0.9 * a * (1 - p) ** 1.6; }, rnd: r }); hiss(o, 0, 0.12, { f: 900, g: p => 1.0 * (1 - p) ** 2, rnd: r }); return drive(o, 1.4); } },
  crit: {
    n: 2, g: 1, make: r => wide(() => {
      const o = buf(2.6); click(o, 0, 2.2, 0.005, r); thump(o, 0, { f0: 240, f1: 32, sweep: 0.07, dur: 0.85, g: 1.9, drive: 3.2 });
      hiss(o, 0, 0.34, { f: p => expTo(5200, 380, p), q: 0.6, g: p => 2.2 * (1 - p) ** 2.4, rnd: r });
      shards(o, 0.004, { n: 70, spread: 0.3, f0: 900, f1: 7500, d0: 0.015, d1: 0.16, g: 0.32, rnd: r }); shards(o, 0.25, { n: 60, spread: 1.7, f0: 2400, f1: 9500, d1: 0.2, g: 0.13, curve: 1.6, rnd: r });
      strike(o, 0, BELL, 233, 0.32, 2.2, r); return drive(o, 1.9);
    }, r)
  },
  // the best sound in the game: her steel, stopped
  parry: {
    n: 3, g: 1, make: r => wide(() => {
      const o = buf(2.9), f = 588 * (1 + (r() - 0.5) * 0.01); click(o, 0, 2.6, 0.003, r);
      strike(o, 0, BLADE, f, 0.34, 1.7, r); strike(o, 0, BLADE, f * 2.76, 0.2, 1.1, r); strike(o, 0.004, COIN, 3520, 0.22, 1.9, r);
      thump(o, 0, { f0: 330, f1: 58, sweep: 0.03, dur: 0.34, g: 1.5, drive: 2.6 });
      hiss(o, 0, 0.09, { type: 'hp', f: 3500, g: p => 1.5 * (1 - p) ** 2, rnd: r });
      hiss(o, 0.02, 0.9, { f: p => expTo(7600, 3000, p), q: 4, g: p => 0.28 * (1 - p) ** 2, rnd: r });
      return drive(o, 1.7);
    }, r)
  },
  parryRaise: { n: 2, g: 0.32, make: r => { const o = buf(0.35); whoosh(o, 0, 0.2, 700, 2300, 0.9, r); ring(o, 0.03, [[2790, 0.08, 0.2], [4310, 0.06, 0.16], [6120, 0.04, 0.1]]); return o; } },
  guard: { n: 2, g: 0.75, make: r => { const o = buf(0.8); click(o, 0, 1.4, 0.003, r); thump(o, 0, { f0: 220, f1: 70, dur: 0.2, g: 1.2, drive: 2.4 }); strike(o, 0, BLADE, 370, 0.22, 0.4, r); return drive(o, 1.6); } },
  // a dodge that was exactly right: the hall breathes in
  perfectDodge: {
    n: 1, g: 0.85, make: r => wide(() => {
      const o = buf(2.2), s = buf(0.55); hiss(s, 0, 0.5, { type: 'hp', f: 2600, g: p => 0.7 * (1 - p) ** 3, rnd: r }); strike(s, 0, COIN, 1760, 0.28, 0.5, r); copyIn(o, reverse(s), 0);
      for (const [k, f] of [[0, 880], [1, 1174.7], [2, 1760], [3, 2349.3]]) strike(o, 0.42 + k * 0.035, [[1, 1, 1], [2.76, 0.3, 0.4], [5.4, 0.12, 0.2]], f, 0.2, 1.5, r, 0.004);
      hiss(o, 0.5, 1.3, { f: p => expTo(6400, 900, p), q: 1.6, g: p => 0.36 * (1 - p) ** 2.2, rnd: r }); thump(o, 0.5, { f0: 90, f1: 36, sweep: 0.2, dur: 0.9, g: 0.8, attack: 0.02 });
      return o;
    }, r)
  },
  hurt: {
    n: 4, g: 0.95, make: r => {
      const o = buf(0.9); click(o, 0, 1.6, 0.004, r); thump(o, 0, { f0: 190, f1: 46, sweep: 0.04, dur: 0.34, g: 1.6, drive: 3 }); hiss(o, 0, 0.16, { f: p => expTo(1900, 420, p), q: 0.7, g: p => 1.6 * (1 - p) ** 2, rnd: r });
      ring(o, 0.004, [[1240 + r() * 200, 0.5, 0.05], [2080 + r() * 300, 0.45, 0.035], [3300 + r() * 400, 0.3, 0.025]]);   // enamel letting go
      ring(o, 0.018, [[610, 0.4, 0.06], [980, 0.3, 0.05]]); strike(o, 0, BLADE, 260, 0.08, 0.4, r); return drive(o, 1.9);
    }
  },
  hurtHeavy: {
    n: 2, g: 1, make: r => {
      const o = buf(1.5); click(o, 0, 2, 0.005, r); thump(o, 0, { f0: 170, f1: 34, sweep: 0.07, dur: 0.75, g: 1.9, drive: 3.4 }); hiss(o, 0, 0.3, { f: p => expTo(2400, 260, p), q: 0.7, g: p => 1.9 * (1 - p) ** 2.2, rnd: r });
      for (let i = 0; i < 4; i++) ring(o, 0.004 + i * 0.022, [[900 + r() * 700, 0.5, 0.05], [1900 + r() * 700, 0.4, 0.04], [3100 + r() * 900, 0.3, 0.025]]);
      strike(o, 0, BLADE, 190, 0.12, 0.7, r); return drive(o, 2.1);
    }
  },
  teethFall: { n: 5, g: 0.42, make: r => { const o = buf(1.3), k = 1 + Math.floor(r() * 2); for (let i = 0; i <= k; i++) bounce(o, 0.02 + r() * 0.14, (t, a) => tooth(o, t, a, r), { n: 7, first: 0.2 + r() * 0.08, ratio: 0.64, g: 0.9, fall: 0.62, rnd: r }); return o; } },
  toothBack: { n: 1, g: 0.6, make: r => { const o = buf(0.8); tooth(o, 0, 0.8, r, 1.3); ring(o, 0.004, [[880, 0.5, 0.42], [1760, 0.22, 0.3], [2640, 0.12, 0.2], [4400, 0.05, 0.1]]); thump(o, 0, { f0: 300, f1: 150, dur: 0.07, g: 0.5 }); return o; } },
  toothLost: { n: 1, g: 0.6, make: r => { const o = buf(1.4), s = buf(0.4); hiss(s, 0, 0.4, { f: p => expTo(5200, 1200, p), q: 2, g: p => 0.6 * (1 - p) ** 2, rnd: r }); copyIn(o, reverse(s), 0); tooth(o, 0.4, 0.8, r); ring(o, 0.41, [[1046, 0.22, 0.8], [1108.7, 0.2, 0.8], [2093, 0.08, 0.5]]); return o; } },
  coin: { n: 5, g: 0.5, make: (r, v) => { const o = buf(1.5); coin(o, 0, 2349.3 * (1 + (r() - 0.5) * 0.008), 0.9, 1.1, r); coin(o, 0.055, 3520, 0.45, 0.8, r); return o; } },
  coinDrop: {
    n: 3, g: 0.45, make: r => {
      const o = buf(2.2), f = 2250 + r() * 500; bounce(o, 0, (t, a) => coin(o, t, f * (1 + (r() - 0.5) * 0.01), a, 0.5, r), { n: 4, first: 0.24, ratio: 0.62, g: 0.8, fall: 0.6, rnd: r });
      let t = 0.72, dt = 0.075, a = 0.3; while (t < 1.75) { coin(o, t, f, a, 0.12, r); t += dt; dt *= 0.93; a *= 0.93; } return o;                                                  // spins down on its rim
    }
  },
  coinsJingle: { n: 2, g: 0.42, make: r => { const o = buf(1); for (let i = 0; i < 16; i++) coin(o, 0.02 + r() * 0.55, 2100 + r() * 1900, 0.2 + r() * 0.3, 0.2 + r() * 0.2, r); return o; } },
  silverReady: { n: 1, g: 0.6, make: r => wide(() => { const o = buf(2.6); [1174.7, 1568, 1760, 2349.3, 3136].forEach((f, i) => coin(o, i * 0.065, f, 0.5, 1.9, r)); hiss(o, 0, 1.2, { f: p => expTo(2000, 8000, p), q: 3, g: p => 0.18 * bell(p, 0.35), rnd: r }); return o; }, r) },
  silverCast: {
    n: 1, g: 0.9, make: r => wide(() => {
      const o = buf(1.5); whoosh(o, 0, 0.85, 180, 2400, 1.6, r, { peak: 0.72 }); for (let i = 0; i < 26; i++) { const p = i / 26; coin(o, p * 0.62, expTo(1300, 4400, p) * (0.97 + r() * 0.06), 0.18 + 0.25 * p, 0.35, r); }
      tone(o, 0, 0.7, p => expTo(146.8, 587, p), p => 0.3 * p * (1 - p) * 3, { h: [1, 0.6, 0.4, 0.3, 0.2] }); return o;
    }, r)
  },
  silverHit: {
    n: 1, g: 1, make: r => wide(() => {
      const o = buf(3.4); click(o, 0, 2.6, 0.006, r); thump(o, 0, { f0: 260, f1: 29, sweep: 0.09, dur: 1.15, g: 2, drive: 3.4 }); hiss(o, 0, 0.5, { f: p => expTo(6500, 300, p), q: 0.6, g: p => 2.2 * (1 - p) ** 2.6, rnd: r });
      for (let i = 0; i < 70; i++) coin(o, 0.01 + r() ** 1.9 * 1.9, 1900 + r() * 2600, 0.1 + r() * 0.26, 0.3 + r() * 0.5, r);
      strike(o, 0, BELL, 293.7, 0.45, 2.9, r); strike(o, 0, BELL, 440, 0.26, 2.3, r); shards(o, 0.01, { n: 40, spread: 0.6, g: 0.2, rnd: r }); return drive(o, 1.6);
    }, r)
  },
  gulp: { n: 1, g: 0.6, make: r => { const o = buf(1.1); hiss(o, 0, 0.1, { f: 3200, q: 2, g: p => 0.25 * (1 - p), rnd: r }); ring(o, 0.01, [[1870, 0.2, 0.09], [2930, 0.12, 0.07]]); for (let i = 0; i < 3; i++) { const t = 0.2 + i * 0.24; tone(o, t, 0.12, p => 170 + 260 * p + 30 * i, p => 0.75 * bell(p, 0.3), { h: [1, 0.35, 0.12] }); hiss(o, t, 0.13, { f: p => 420 + 700 * p, q: 5, g: p => 0.8 * bell(p, 0.4), rnd: r }); } return o; } },
  healed: { n: 1, g: 0.62, make: r => wide(() => { const o = buf(2.8); [293.7, 440, 587.3, 659.3, 880].forEach((f, i) => tone(o, i * 0.05, 2.5, f * (1 + (r() - 0.5) * 0.006), p => 0.13 * bell(p, 0.12, 1.4) * (1 - p), { h: [1, 0.3, 0.12, 0.05], vib: 0.003 })); hiss(o, 0, 1.6, { f: p => expTo(900, 4000, p), q: 1.2, g: p => 0.13 * bell(p, 0.25), rnd: r }); for (let i = 0; i < 6; i++) ring(o, 0.1 + i * 0.08, [[1760 * (1 + i * 0.25), 0.05, 0.6]]); return o; }, r) },
  flaskEmpty: { n: 1, g: 0.5, make: r => { const o = buf(0.6); ring(o, 0, [[1480, 0.5, 0.18], [2310, 0.3, 0.13], [3890, 0.2, 0.09]]); ring(o, 0.13, [[1410, 0.35, 0.16], [2260, 0.2, 0.1]]); thump(o, 0, { f0: 300, f1: 160, dur: 0.06, g: 0.4 }); return o; } },
  noStamina: { n: 2, g: 0.5, make: r => { const o = buf(0.4); thump(o, 0, { f0: 130, f1: 62, dur: 0.14, g: 0.9 }); hiss(o, 0.02, 0.28, { f: 760, q: 1.4, g: p => 0.6 * bell(p, 0.3), rnd: r }); return o; } },
  heartbeat: { n: 1, g: 0.8, make: r => { const o = buf(0.7); thump(o, 0, { f0: 78, f1: 40, sweep: 0.03, dur: 0.2, g: 1.1, attack: 0.006 }); thump(o, 0.21, { f0: 66, f1: 36, sweep: 0.03, dur: 0.24, g: 0.8, attack: 0.008 }); return o; } },
  death: {
    n: 1, g: 1, make: r => wide(() => {
      const o = buf(5.5); thump(o, 0, { f0: 120, f1: 24, sweep: 0.25, dur: 2.6, g: 1.7, drive: 3 }); hiss(o, 0, 1.4, { type: 'lp', f: p => expTo(2200, 60, p), g: p => 1.1 * (1 - p) ** 2.4, rnd: r });
      for (let i = 0; i < 20; i++) bounce(o, 0.25 + r() ** 1.3 * 1.8, (t, a) => tooth(o, t, a, r), { n: 7, first: 0.16 + r() * 0.12, ratio: 0.66, g: 0.12 + r() * 0.24, fall: 0.66, rnd: r });
      strike(o, 0.1, BELL, 98, 0.42, 4.6, r); return o;
    }, r)
  },
  lockOn: { n: 1, g: 0.34, make: r => { const o = buf(0.3); ring(o, 0, [[1174.7, 0.4, 0.09], [2349.3, 0.2, 0.06]]); ring(o, 0.06, [[1760, 0.4, 0.14], [3520, 0.16, 0.08]]); return o; } },
  lockOff: { n: 1, g: 0.3, make: r => { const o = buf(0.3); ring(o, 0, [[1760, 0.4, 0.08]]); ring(o, 0.06, [[1174.7, 0.4, 0.12]]); return o; } },

  // ---- Odontia
  scythe: { n: 4, g: 0.95, make: r => { const o = buf(1.0); whoosh(o, 0, 0.72, 95, 760 + r() * 160, 2.4, r, { peak: 0.48, q: 0.9 }); thump(o, 0.12, { f0: 64, f1: 38, dur: 0.6, g: 0.5, attack: 0.12 }); const m = []; for (const [k, a] of [[1, 1], [2.13, 0.8], [3.41, 0.7], [4.9, 0.5], [6.6, 0.4]]) m.push([330 * k * (1 + (r() - 0.5) * 0.02), a * 0.06, 0.6]); ring(o, 0.18, m); return drive(o, 1.3); } },
  scytheHeavy: { n: 2, g: 1, make: r => { const o = buf(1.3); whoosh(o, 0, 0.9, 65, 520 + r() * 90, 2.9, r, { peak: 0.6, q: 0.8 }); thump(o, 0.2, { f0: 52, f1: 33, dur: 0.8, g: 0.8, attack: 0.2 }); return drive(o, 1.5); } },
  // drawn back: what you hear first is always the same thing, and it always means "now watch her"
  draw: { n: 3, g: 0.52, make: r => { const o = buf(0.95); let j = 0; hiss(o, 0, 0.62, { f: p => expTo(1500, 4300, p), q: 5, g: p => { j = 0.7 * j + 0.3 * r(); return 1.5 * j * bell(p, 0.7, 1.2); }, rnd: r }); for (const f of [1210, 1933, 2870, 4120]) tone(o, 0.05, 0.85, p => f * (1 + 0.03 * p), p => 0.05 * bell(p, 0.66, 1.4), { vib: 0.002, vibF: 21 }); return o; } },
  glintGold: { n: 2, g: 0.6, make: r => { const o = buf(1.1); strike(o, 0, [[1, 1, 1], [1.5, 0.7, 0.8], [2.51, 0.3, 0.4]], 2349.3, 0.4, 0.8, r); hiss(o, 0, 0.22, { type: 'hp', f: 6000, g: p => 0.25 * (1 - p) ** 2, rnd: r }); return o; } },
  glintRed: { n: 1, g: 0.92, make: r => { const o = buf(1.25); for (const f of [73.4, 77.8, 110, 155.6]) tone(o, 0, 1.05, p => f * (1 - 0.05 * p), p => 0.3 * bell(p, 0.1, 1) * (1 - p), { h: [1, 0.8, 0.7, 0.6, 0.45, 0.35, 0.3, 0.2] }); strike(o, 0, [[1, 1, 1], [1.414, 0.9, 0.9], [2.12, 0.5, 0.5]], 1480, 0.3, 0.8, r); return drive(o, 2); } },
  windup: { n: 2, g: 0.55, make: r => { const o = buf(1.1); tone(o, 0, 1.0, p => expTo(62, 128, p), p => 0.55 * p ** 1.5 * (p > 0.94 ? (1 - p) / 0.06 : 1), { h: [1, 0.7, 0.45, 0.3, 0.2], vib: 0.01, vibF: 17 }); hiss(o, 0, 1.0, { f: p => expTo(200, 1500, p), q: 1.5, g: p => 0.7 * p ** 2 * (p > 0.94 ? (1 - p) / 0.06 : 1), rnd: r }); return o; } },
  pliers: { n: 3, g: 0.72, make: r => { const o = buf(0.5); click(o, 0, 1.5, 0.002, r); strike(o, 0, BLADE, 860 + r() * 60, 0.24, 0.24, r); ring(o, 0, [[410, 0.4, 0.06]]); click(o, 0.034, 0.8, 0.002, r); strike(o, 0.034, BLADE, 1190, 0.12, 0.2, r); return drive(o, 1.5); } },
  snap: { n: 2, g: 1, make: r => { const o = buf(1.1); click(o, 0, 2.2, 0.004, r); thump(o, 0, { f0: 260, f1: 66, dur: 0.24, g: 1.4, drive: 2.6 }); strike(o, 0, BLADE, 640, 0.36, 0.8, r); return drive(o, 1.9); } },
  yank: { n: 1, g: 1, make: r => { const o = buf(1.4); let j = 0; hiss(o, 0, 0.34, { f: p => 700 + 900 * p, q: 3, g: p => { j = r() < 0.3 ? 1 : j * 0.8; return 1.4 * j * (0.3 + p); }, rnd: r }); ring(o, 0.34, [[760, 0.9, 0.07], [1310, 0.8, 0.05], [2260, 0.6, 0.04], [3700, 0.4, 0.03]]); thump(o, 0.34, { f0: 320, f1: 60, dur: 0.3, g: 1.5, drive: 3 }); hiss(o, 0.35, 0.3, { f: 900, q: 1, g: p => 0.9 * (1 - p) ** 2, rnd: r }); ring(o, 0.36, [[1567, 0.2, 0.9], [2217, 0.18, 0.8]]); return drive(o, 1.6); } },
  slam: {
    n: 3, g: 1, make: r => wide(() => {
      const o = buf(2.8); click(o, 0, 2, 0.006, r); thump(o, 0, { f0: 150, f1: 27, sweep: 0.08, dur: 1.25, g: 2.1, drive: 3.6 }); hiss(o, 0, 0.7, { type: 'lp', f: p => expTo(4200, 110, p), g: p => 1.8 * (1 - p) ** 2.6, rnd: r });
      strike(o, 0, BLADE, 205, 0.22, 0.9, r); shards(o, 0.01, { n: 46, spread: 0.35, f0: 500, f1: 3600, d0: 0.012, d1: 0.07, g: 0.34, rnd: r }); shards(o, 0.2, { n: 46, spread: 1.9, f0: 1100, f1: 6500, g: 0.13, curve: 1.8, rnd: r }); return drive(o, 1.9);
    }, r)
  },
  stuckTug: { n: 2, g: 0.6, make: r => { const o = buf(0.5); let j = 0; hiss(o, 0, 0.36, { f: p => 900 + 800 * p, q: 3, g: p => { j = r() < 0.25 ? 1 : j * 0.86; return 1.2 * j * bell(p, 0.5); }, rnd: r }); strike(o, 0.02, BLADE, 330, 0.12, 0.35, r); return o; } },
  ripFree: { n: 1, g: 0.8, make: r => { const o = buf(1); hiss(o, 0, 0.2, { f: 1500, q: 1, g: p => 1.2 * (1 - p) ** 1.5, rnd: r }); strike(o, 0.02, BLADE, 480, 0.24, 0.8, r); shards(o, 0.02, { n: 22, spread: 0.5, f0: 700, f1: 4000, g: 0.2, rnd: r }); return o; } },
  flap: { n: 4, g: 0.62, make: r => { const o = buf(0.5); hiss(o, 0, 0.36, { type: 'lp', f: p => 160 + 750 * bell(p, 0.32, 1.5), q: 0.9, g: p => 1.8 * bell(p, 0.32, 1.8), rnd: r }); hiss(o, 0.02, 0.22, { f: 2300, q: 0.8, g: p => 0.2 * bell(p, 0.35, 2), rnd: r }); thump(o, 0.05, { f0: 82, f1: 50, dur: 0.2, g: 0.6, attack: 0.03 }); return o; } },
  gust: { n: 1, g: 1, make: r => wide(() => { const o = buf(2.4); hiss(o, 0, 2.2, { type: 'lp', f: p => 220 + 2600 * bell(p, 0.14, 1.6), q: 1.2, g: p => 1.9 * bell(p, 0.1, 1.2) * (1 - p) ** 1.2, rnd: r }); hiss(o, 0, 1.8, { f: p => 500 + 1500 * bell(p, 0.18), q: 5, g: p => 0.5 * bell(p, 0.14) * (1 - p), rnd: r }); thump(o, 0, { f0: 100, f1: 36, dur: 0.8, g: 1.3, attack: 0.01 }); return o; }, r) },
  inhale: { n: 1, g: 0.7, make: r => { const o = buf(1.1); hiss(o, 0, 1.0, { f: p => expTo(420, 2700, p), q: 1.8, g: p => 1.0 * p ** 1.4 * (p > 0.92 ? (1 - p) / 0.08 : 1), rnd: r }); return o; } },
  dive: { n: 1, g: 0.9, make: r => { const o = buf(0.6); tone(o, 0, 0.42, p => expTo(1500, 260, p), p => 0.22 * p * (p > 0.94 ? (1 - p) / 0.06 : 1), { h: [1, 0.4, 0.2], vib: 0.01, vibF: 30 }); hiss(o, 0, 0.42, { f: p => expTo(700, 2600, p), q: 1.2, g: p => 1.8 * p ** 1.6 * (p > 0.95 ? (1 - p) / 0.05 : 1), rnd: r }); return o; } },
  coinThrow: { n: 2, g: 0.75, make: r => { const o = buf(1.1); whoosh(o, 0, 0.32, 500, 2600, 1.2, r); for (let i = 0; i < 12; i++) coin(o, 0.02 + r() * 0.22, 2300 + r() * 2300, 0.36, 0.4, r); return o; } },
  coinHit: { n: 3, g: 0.6, make: r => { const o = buf(0.9); click(o, 0, 1.2, 0.002, r); coin(o, 0, 1850 + r() * 500, 0.9, 0.4, r); thump(o, 0, { f0: 240, f1: 90, dur: 0.09, g: 0.8 }); shards(o, 0.002, { n: 9, spread: 0.12, g: 0.18, rnd: r }); return o; } },
  flossTight: { n: 1, g: 0.8, make: r => wide(() => { const o = buf(1.4); for (const f of [392, 415.3, 587.3, 622.3, 932.3]) { const k = 1 + (r() - 0.5) * 0.01; tone(o, 0, 1.3, p => f * k * expTo(0.5, 1.12, Math.min(1, p * 1.25)), p => 0.13 * p ** 0.8 * (p > 0.97 ? (1 - p) / 0.03 : 1) * (0.75 + 0.25 * Math.sin(p * 90)), { h: [1, 0.7, 0.55, 0.42, 0.33, 0.26, 0.2, 0.15], vib: 0.004, vibF: 7 }); } hiss(o, 0, 1.3, { f: p => expTo(2000, 6500, p), q: 6, g: p => 0.5 * p, rnd: r }); return o; }, r) },
  flossCut: { n: 1, g: 1, make: r => wide(() => { const o = buf(1.8); click(o, 0, 2, 0.002, r); for (let i = 0; i < 7; i++) { const t = i * 0.012 + r() * 0.01, f = 480 + r() * 1500; click(o, t, 1.2, 0.0012, r); ring(o, t, [[f, 0.4, 0.5], [f * 2.003, 0.3, 0.36], [f * 3.01, 0.24, 0.27], [f * 4.03, 0.18, 0.2], [f * 6.1, 0.1, 0.1]]); } whoosh(o, 0, 0.35, 900, 5200, 1.6, r, { peak: 0.2 }); thump(o, 0, { f0: 300, f1: 60, dur: 0.24, g: 1.2 }); return drive(o, 1.4); }, r) },
  bellTap: { n: 1, g: 0.95, make: r => wide(() => { const o = buf(4.4); click(o, 0, 1.2, 0.003, r); strike(o, 0, BELL, 174.6, 0.5, 3.8, r); strike(o, 0, BELL, 370, 0.18, 2.6, r); thump(o, 0, { f0: 150, f1: 50, dur: 0.4, g: 1 }); return o; }, r) },
  molarFall: { n: 2, g: 0.42, make: r => { const o = buf(1.1); tone(o, 0, 1.05, p => expTo(1250 + r() * 2, 520, p), p => 0.4 * p ** 1.4 * (p > 0.97 ? (1 - p) / 0.03 : 1), { h: [1, 0.15], vib: 0.006, vibF: 9 }); hiss(o, 0, 1.05, { f: p => expTo(2600, 900, p), q: 2, g: p => 0.6 * p ** 2 * (p > 0.97 ? (1 - p) / 0.03 : 1), rnd: r }); return o; } },
  molarHit: { n: 4, g: 0.8, make: r => { const o = buf(1.1); thump(o, 0, { f0: 190, f1: 46, dur: 0.36, g: 1.6, drive: 2.8 }); tooth(o, 0, 1.2, r, 3.4); hiss(o, 0, 0.2, { f: 1300, q: 0.7, g: p => 1.2 * (1 - p) ** 2.4, rnd: r }); shards(o, 0.01, { n: 28, spread: 0.6, f0: 900, f1: 5200, g: 0.24, rnd: r }); return drive(o, 1.7); } },
  shockRing: { n: 1, g: 0.8, make: r => wide(() => { const o = buf(1.6); hiss(o, 0, 1.4, { type: 'lp', f: p => expTo(2600, 160, p), q: 1.4, g: p => 1.3 * (1 - p) ** 1.6, rnd: r }); tone(o, 0, 1.2, p => expTo(150, 48, p), p => 0.55 * (1 - p) ** 2, { h: [1, 0.5, 0.25] }); return o; }, r) },
  moths: { n: 2, g: 0.5, make: r => wide(() => { const o = buf(1.2); let a = 0; hiss(o, 0, 1.1, { f: p => 900 + 1200 * p, q: 0.9, g: p => { a = 0.5 * a + 0.5 * r(); return 1.6 * a * a * bell(p, 0.3) * (0.6 + 0.4 * Math.sin(p * 160)); }, rnd: r }); return o; }, r) },
  crack: { n: 4, g: 0.72, make: r => { const o = buf(0.8); click(o, 0, 1.6, 0.003, r); shards(o, 0, { n: 24, spread: 0.13, f0: 900, f1: 5200, d0: 0.01, d1: 0.05, g: 0.4, curve: 1.2, rnd: r }); shards(o, 0.12, { n: 9, spread: 0.5, f0: 2600, f1: 8000, g: 0.12, rnd: r }); return drive(o, 1.5); } },
  stagger: {
    n: 1, g: 1, make: r => wide(() => {
      const o = buf(4.2); click(o, 0, 2, 0.005, r); shards(o, 0, { n: 90, spread: 0.5, f0: 700, f1: 7000, d0: 0.015, d1: 0.15, g: 0.32, curve: 1.8, rnd: r }); thump(o, 0, { f0: 200, f1: 30, sweep: 0.1, dur: 1.3, g: 1.9, drive: 3 });
      strike(o, 0.01, BELL, 110, 0.7, 3.8, r); strike(o, 0.01, BELL, 164.8, 0.4, 3.2, r); tone(o, 0.05, 1.7, p => expTo(420, 105, p), p => 0.16 * (1 - p) ** 1.4, { h: [1, 0.7, 0.5, 0.35, 0.25], vib: 0.015, vibF: 6 }); return drive(o, 1.6);
    }, r)
  },
  shatter: {
    n: 1, g: 1, make: r => wide(() => {
      const o = buf(4.6); click(o, 0, 2.4, 0.006, r); hiss(o, 0, 0.6, { f: p => expTo(7200, 900, p), q: 0.6, g: p => 2.2 * (1 - p) ** 2.6, rnd: r }); shards(o, 0, { n: 160, spread: 0.7, f0: 900, f1: 9500, d0: 0.02, d1: 0.28, g: 0.3, curve: 2, rnd: r }); shards(o, 0.5, { n: 120, spread: 3.4, f0: 2200, f1: 10500, d1: 0.24, g: 0.12, curve: 1.5, rnd: r });
      thump(o, 0, { f0: 240, f1: 26, sweep: 0.13, dur: 2, g: 1.9, drive: 3.2 }); return drive(o, 1.6);
    }, r)
  },
  riser: { n: 1, g: 0.85, make: r => wide(() => { const o = buf(2.45); for (const f of [82.4, 123.5, 164.8, 233, 311]) tone(o, 0, 2.4, p => f * expTo(1, 2.05, p) * (1 + (r() - 0.5) * 0.002), p => 0.16 * p ** 1.8 * (p > 0.985 ? (1 - p) / 0.015 : 1), { h: [1, 0.7, 0.5, 0.4, 0.3, 0.2], vib: 0.01, vibF: 8 }); hiss(o, 0, 2.4, { f: p => expTo(300, 7000, p), q: 1.3, g: p => 1.1 * p ** 2.4 * (p > 0.985 ? (1 - p) / 0.015 : 1), rnd: r }); return o; }, r) },
  wingsOpen: { n: 1, g: 1, make: r => wide(() => { const o = buf(3); hiss(o, 0, 2.6, { type: 'lp', f: p => 160 + 3400 * bell(p, 0.08, 1.4), q: 1, g: p => 2 * bell(p, 0.06, 1) * (1 - p) ** 1.5, rnd: r }); thump(o, 0, { f0: 130, f1: 26, sweep: 0.12, dur: 1.9, g: 2, drive: 3 }); strike(o, 0, BELL, 116.5, 0.5, 2.8, r); return drive(o, 1.5); }, r) },
  bossDeath: {
    n: 1, g: 1, make: r => wide(() => {
      const o = buf(9.5); strike(o, 0.0, BELL, 146.8, 0.5, 5, r); shards(o, 0.1, { n: 60, spread: 1.6, g: 0.2, curve: 1.2, rnd: r });
      let a = 0; hiss(o, 1.6, 4.2, { f: p => 700 + 1700 * p, q: 0.8, g: p => { a = 0.6 * a + 0.4 * r(); return 1.0 * a * bell(p, 0.6, 1.3) * (0.7 + 0.3 * Math.sin(p * 260)); }, rnd: r });
      for (let i = 0; i < 110; i++) { const t = 4.8 + r() ** 1.5 * 3.6; if (r() < 0.55) bounce(o, t, (x, g) => tooth(o, x, g, r), { n: 5, first: 0.14 + r() * 0.12, g: 0.1 + r() * 0.2, rnd: r }); else coin(o, t, 1900 + r() * 2400, 0.12 + r() * 0.16, 0.5, r); }
      thump(o, 4.8, { f0: 90, f1: 26, sweep: 0.3, dur: 2.6, g: 1.4, drive: 2 }); [293.7, 440, 587.3, 880].forEach((f, i) => strike(o, 5.6 + i * 0.34, BELL, f, 0.2, 3.2, r)); return o;
    }, r)
  },
  jawSnap: { n: 1, g: 1, make: r => wide(() => { const o = buf(2.6); for (let i = 0; i < 26; i++) { const t = i * 0.017 + r() * 0.02; tooth(o, t, 0.4 + r() * 0.4, r, 3 + r()); thump(o, t, { f0: 160, f1: 60, dur: 0.14, g: 0.3 }); } thump(o, 0.44, { f0: 130, f1: 27, sweep: 0.09, dur: 1.5, g: 2, drive: 3.4 }); hiss(o, 0.44, 0.6, { type: 'lp', f: p => expTo(3000, 90, p), g: p => 1.4 * (1 - p) ** 2.4, rnd: r }); return drive(o, 1.6); }, r) },
  toothTick: { n: 6, g: 0.3, make: r => { const o = buf(0.16); tooth(o, 0, 0.9, r, 0.95 + r() * 0.3); tooth(o, 0.05 + r() * 0.03, 0.3, r); return o; } },
  jawTooth: { n: 5, g: 0.6, make: r => { const o = buf(0.5); let j = 0; hiss(o, 0, 0.09, { f: 700, q: 2, g: p => { j = r() < 0.4 ? 1 : j * 0.8; return 0.8 * j * p; }, rnd: r }); tooth(o, 0.09, 1.1, r, 3.2 + r()); thump(o, 0.09, { f0: 170, f1: 52, dur: 0.24, g: 1.2, drive: 2.4 }); shards(o, 0.1, { n: 6, spread: 0.2, f0: 700, f1: 3000, g: 0.12, rnd: r }); return drive(o, 1.4); } },
  coinLaid: { n: 1, g: 0.75, make: r => { const o = buf(2.4); coin(o, 0, 1975, 0.8, 1.8, r); tooth(o, 0, 0.4, r, 1.6); coin(o, 0.17, 1975, 0.3, 1.0, r); return o; } },
  victory: { n: 1, g: 0.9, make: r => wide(() => { const o = buf(6); [146.8, 220, 293.7, 370, 440, 587.3].forEach((f, i) => { strike(o, i * 0.11, BELL, f, 0.24, 4.6, r); tone(o, 0.2, 5, f * (1 + (r() - 0.5) * 0.004), p => 0.07 * bell(p, 0.2, 1.3), { h: [1, 0.4, 0.2, 0.1], vib: 0.003 }); }); for (let i = 0; i < 30; i++) coin(o, 0.4 + r() * 3, 2300 + r() * 2200, 0.08 + r() * 0.1, 0.7, r); return o; }, r) },

  // ---- the room (these two loop)
  wind: {
    n: 1, g: 0.5, loop: true, make: r => wide(() => {
      const L = 14, X = 2, o = buf(L + X), w = [r() * 6, r() * 6, r() * 6];
      hiss(o, 0, L + X, { type: 'lp', f: p => 260 + 190 * Math.sin(p * 11 + w[0]) + 90 * Math.sin(p * 27 + w[1]), q: 1.1, g: p => 0.8 + 0.4 * Math.sin(p * 17 + w[2]), rnd: r });
      hiss(o, 0, L + X, { f: p => 820 + 330 * Math.sin(p * 13 + w[1]), q: 9, g: p => 0.26 * (0.5 + 0.5 * Math.sin(p * 19 + w[0])) ** 2, rnd: r });
      for (let i = 0; i < 9; i++) { const t = 0.4 + r() * (L - 2.6), f = [1174.7, 1318.5, 1568, 1760, 2349.3][Math.floor(r() * 5)]; ring(o, t, [[f, 0.045 * r(), 1.7], [f * 2.76, 0.012, 0.8]]); }
      const n = Math.round(L * SR), x = Math.round(X * SR), out = o.slice(0, n);
      for (let i = 0; i < x; i++) { const p = i / x; out[i] = o[i] * Math.sqrt(p) + o[n + i] * Math.sqrt(1 - p); }
      return out;
    }, r)
  },
  flutter: {
    n: 1, g: 0.5, loop: true, make: r => {
      const beats = 22, B = 0.092, o = buf(beats * B + 0.1);
      for (let i = 0; i <= beats; i++) { const a = 0.7 + r() * 0.5; hiss(o, i * B, 0.085, { type: 'lp', f: 420 + r() * 260, q: 0.8, g: p => a * bell(p, 0.4, 1.6), rnd: r }); hiss(o, i * B, 0.05, { f: 2600, q: 0.8, g: p => 0.13 * a * bell(p, 0.4, 2), rnd: r }); }
      return o.slice(0, Math.round(beats * B * SR));
    }
  },
};

// ------------------------------------------------------------------ finishing: level, no clicks at the ends
export function finish(ch, peak, loop) {
  let m = 1e-9;
  for (const c of ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; }
  const k = peak / m;
  for (const c of ch) {
    for (let i = 0; i < c.length; i++) c[i] *= k;
    if (!loop) { const f = Math.min(c.length, 700); for (let i = 0; i < f; i++) c[c.length - 1 - i] *= i / f; }
  }
  return ch;
}

export function renderSound(name, variant) {
  const s = SOUNDS[name]; let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const out = s.make(rng((h % 100000) + variant * 7919 + 1), variant);
  return finish(Array.isArray(out) ? out : [out], 0.97, s.loop);
}
