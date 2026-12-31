// Every effect that is not her voice. node notes/audio/sfx.mjs [name filter] writes raw sounds for pack.mjs
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as D from './dsp.mjs';
import * as K from './kit.mjs';
const { SR, TAU, N, buf, white, pink, env, decay, swell, mul, amp, add, copy, rev, drive, fade, lp, hp, bp, eq, modal, thump, sine, saw, pulse, wander, clamp, lerp, rng, norm, mtof } = D;
const { whoosh, steel, porcelain, enamel, silver, crunch, cloth, jingle, boom, click, lay, wide, room } = K;

const list = [];
// name, variants, loudness (dB, loudest 60 ms), recipe(r, i) -> mono or stereo
const def = (name, count, db, make, opt = {}) => list.push({ name, count, db, make, ...opt });
const bubble = (r, f, t = 0.06) => mul(sine(t + 0.02, env(t + 0.02, [[0, f], [t, f * r.in(1.5, 2.4), -1]])), decay(t + 0.02, t * 0.4, 0.003));
const wet = (r, s, n, lo = 250, hi = 1100) => { const x = buf(s); for (let i = 0; i < n; i++) add(x, bubble(r, r.in(lo, hi), r.in(0.025, 0.07)), (s - 0.1) * r() ** 1.3, r.in(0.25, 1)); return x; };

// ================================================================ the knight
for (const [name, run] of [['step', 0], ['step_run', 1]]) def(name, 7, -20, (r) => lay(0.36, [
  [thump(0.14, 120 + r.pm(14), 58, 0.02, run ? 0.045 : 0.034), 0, 0.9],
  [mul(lp(pink(0.1, r), 420), decay(0.1, 0.03)), 0, 1.4],
  [cloth(r, { s: 0.13, f: 1900, p: 0.18, k: 1.1, grain: 90 }), 0.004, 0.24 + run * 0.06],
  [jingle(r, { s: 0.1, n: run ? 5 : 3, t: 0.06, tin: 0.25 }), 0.015 + r() * 0.02, 0.075 + run * 0.035],
]));
def('roll', 4, -17, (r) => lay(0.75, [
  [whoosh(r, { s: 0.42, f0: 220, fp: 760, f1: 240, q: 0.8, p: 0.4, k: 1.5, air: 0.2, flutter: 0.6 }), 0, 0.8],
  [cloth(r, { s: 0.4, f: 1500, p: 0.3, grain: 40 }), 0.02, 0.4],
  [thump(0.16, 130, 52, 0.025, 0.05), 0.13, 0.7], [thump(0.2, 105, 46, 0.03, 0.06), 0.31, 0.8],
  [jingle(r, { s: 0.34, n: 12, t: 0.07, tin: 0.5 }), 0.1, 0.2],
]));
def('swing_light', 5, -17, (r, i) => { const m = lay(0.42, [
  [whoosh(r, { s: 0.24 + r() * 0.04, f0: 500, fp: 1700 + r.pm(250), f1: 620, q: 1.5, p: 0.46, k: 2.4, air: 0.5, sing: [[2350 + r.pm(80), 0.5], [3910, 0.35]] }), 0, 1, i % 2 ? 0.2 : -0.2],
  [cloth(r, { s: 0.16, f: 2600, p: 0.3 }), 0, 0.1]]); return m; });
def('swing_heavy', 4, -14.5, (r) => lay(0.62, [
  [whoosh(r, { s: 0.42, f0: 190, fp: 820 + r.pm(90), f1: 230, q: 1.1, p: 0.48, k: 2, air: 0.4, body: 0.5, sing: [[1180, 0.4], [2260, 0.5], [3700, 0.3]] }), 0, 1],
  [whoosh(r, { s: 0.3, f0: 700, fp: 2400, f1: 800, q: 1.4, p: 0.5, k: 3, air: 0.6 }), 0.07, 0.4],
  [jingle(r, { s: 0.15, n: 4, tin: 0.4 }), 0, 0.12]]));
def('swing_coin', 1, -11, (r) => room(lay(1.5, [
  [whoosh(r, { s: 0.75, f0: 130, fp: 900, f1: 160, q: 0.9, p: 0.55, k: 2.2, air: 0.7, body: 0.8 }), 0, 1],
  [rev(modal(0.5, silver(r, 2349, 0.8))), 0, 0.16], [modal(1.3, silver(r, 2349, 1.6)), 0.36, 0.2],
  [whoosh(r, { s: 0.4, f0: 1200, fp: 5200, f1: 1400, q: 0.8, p: 0.6, k: 3, air: 1 }), 0.18, 0.4]]), 'mid', 0.3));
def('charge', 1, -21, (r) => { const s = 0.95, f = env(s, [[0, 146.8], [s, 293.7, -2]]);
  const x = add(sine(s, f), sine(s, Float32Array.from(f, (v) => v * 3.01)), 0, 0.3); add(x, sine(s, Float32Array.from(f, (v) => v * 4.02)), 0, 0.16);
  const w = wander(s, 22, r); for (let i = 0; i < x.length; i++) x[i] *= 0.75 + 0.25 * w[i];
  mul(x, env(s, [[0, 0], [s * 0.96, 1, -1.5], [s, 0]]));
  const sh = bp(white(s, r), env(s, [[0, 900], [s, 6500, -2]]), 3); mul(sh, env(s, [[0, 0], [s * 0.97, 0.5, -2.5], [s, 0]]));
  return lay(s, [[norm(x), 0, 0.7], [norm(sh), 0, 0.3], [cloth(r, { s: 0.3, f: 1700 }), 0, 0.15]]); });
def('charged', 1, -17, (r) => room(lay(1.1, [[modal(1, steel(r, 1174.7, { n: 6, t: 0.7, tilt: 0.7 })), 0, 0.35], [modal(1, [[1174.7, 1, 0.9], [2349.3, 0.6, 0.7], [3520, 0.4, 0.5], [7040, 0.2, 0.3]]), 0, 0.5], [click(r), 0, 0.4]]), 'mid', 0.35));
def('guard', 3, -21, (r) => lay(0.4, [[modal(0.35, steel(r, 620 + r.pm(60), { n: 9, t: 0.22 })), 0.02, 0.35], [cloth(r, { s: 0.12, f: 2200 }), 0, 0.3], [jingle(r, { s: 0.06, n: 4, tin: 0.6 }), 0.01, 0.3], [click(r, 2500), 0.02, 0.4]]));
def('parry_miss', 2, -21, (r) => lay(0.4, [[whoosh(r, { s: 0.2, f0: 800, fp: 2600, f1: 900, q: 2, k: 2.6, air: 0.5, sing: [[2700, 0.5]] }), 0, 1], [jingle(r, { s: 0.08, n: 3, tin: 0.4 }), 0, 0.25]]));

// the sound you play the game for
def('parry', 3, -7, (r, i) => { const f = 1046 * [1, 1.06, 0.94][i];
  const clang = modal(1.6, steel(r, f, { n: 13, t: 1.0, tilt: 0.28, twin: 0.8 })), high = modal(0.5, steel(r, f * 2.9, { n: 7, t: 0.3, tilt: 0.1 }));
  const st = lay(2.4, [
    [click(r, 3000, 0.0022, 0.02), 0, 1.0], [mul(bp(white(0.09, r), 5200, 0.7), decay(0.09, 0.016)), 0, 0.9],
    [clang, 0, 0.30, -0.25], [modal(1.6, steel(r, f * 1.013, { n: 13, t: 0.9, tilt: 0.3 })), 0.0015, 0.26, 0.3], [high, 0, 0.2],
    [thump(0.3, 240, 62, 0.022, 0.075, 2.2), 0, 0.85], [crunch(r, { s: 0.05, n: 10, f: [2500, 9000] }), 0.002, 0.3],
    // the bell inside: D and A, always in tune with the waltz
    [modal(2.2, [[587.3, 0.8, 2.0], [589.2, 0.5, 1.9, 1], [880, 0.45, 1.6], [1174.7, 0.5, 1.4], [1762, 0.3, 1.0], [2637, 0.2, 0.7]], 0.004), 0.004, 0.34],
  ]);
  return room(st, 'big', 0.26); });
def('block', 3, -11, (r) => room(lay(0.8, [
  [click(r, 2200, 0.002, 0.014), 0, 0.8], [modal(0.5, steel(r, 520 + r.pm(50), { n: 11, t: 0.32, tilt: 0.45 })), 0, 0.42],
  [thump(0.22, 170, 58, 0.02, 0.06, 2), 0, 1], [jingle(r, { s: 0.1, n: 7, tin: 1 }), 0.005, 0.35], [cloth(r, { s: 0.25, f: 1300, p: 0.15 }), 0.03, 0.25]]), 'small', 0.25));
def('guard_break', 1, -9, (r) => room(lay(1.4, [
  [click(r, 1800, 0.004, 0.02), 0, 0.9], [modal(1.1, steel(r, 330, { n: 14, t: 0.75, tilt: 0.3 })), 0, 0.42], [boom(r, { s: 0.6, f0: 170, f1: 44, ta: 0.16 }), 0, 1],
  [jingle(r, { s: 0.5, n: 22, tin: 1 }), 0.03, 0.4], [whoosh(r, { s: 0.4, f0: 900, fp: 1500, f1: 260, p: 0.2 }), 0.04, 0.4]]), 'mid', 0.3));

// her body is lace over porcelain
for (const [name, count, h, db] of [['hit_light', 5, 0, -11.5], ['hit_heavy', 4, 1, -8.5]]) def(name, count, db, (r) => room(lay(0.9, [
  [click(r, 2600, 0.0018, 0.012), 0, 0.75],
  [mul(bp(white(0.07, r), 3400 + r.pm(500), 0.9), decay(0.07, 0.014)), 0, 0.8],
  [thump(0.32, h ? 230 : 210, h ? 48 : 64, 0.018, h ? 0.085 : 0.045, 2.4), 0, h ? 1.15 : 0.9],
  [crunch(r, { s: h ? 0.16 : 0.08, n: h ? 34 : 18, f: [1300, 7000] }), 0.003, h ? 0.62 : 0.5],
  [modal(0.4, porcelain(r, 1500 + r.pm(260), { t: h ? 0.16 : 0.1 })), 0.001, h ? 0.3 : 0.24],
  [modal(0.4, steel(r, 1450 + r.pm(150), { n: 7, t: 0.22, tilt: 0.3 })), 0, 0.12],
  [cloth(r, { s: 0.2, f: 3000, p: 0.12, grain: 120 }), 0.01, h ? 0.32 : 0.24],
  ...(h ? [[boom(r, { s: 0.6, f0: 120, f1: 40, ta: 0.13 }), 0.004, 0.55], [porceBits(r, 0.5, 9), 0.06, 0.16]] : []),
]), 'small', 0.22));
function porceBits(r, s, n) { const x = buf(s + 0.15); for (let i = 0; i < n; i++) add(x, modal(0.12, porcelain(r, r.in(2200, 4800), { n: 5, t: 0.07 })), s * r() ** 0.8, r.in(0.2, 1) * (1 - 0.5 * i / n)); return norm(x); }
def('hit_coin', 1, -6.5, (r) => room(lay(2.6, [
  [click(r, 1800, 0.004, 0.02), 0, 1], [boom(r, { s: 1.4, f0: 190, f1: 34, ta: 0.32, drv: 3 }), 0, 1.3], [crunch(r, { s: 0.3, n: 70, f: [900, 7000] }), 0.004, 0.7],
  [modal(2, silver(r, 2349.3, 2.0)), 0, 0.22], [modal(1.6, steel(r, 587.3, { n: 13, t: 1.3, tilt: 0.35 })), 0, 0.26], [porceBits(r, 0.9, 26), 0.08, 0.26]]), 'big', 0.3));
def('hit_wing', 4, -12, (r) => lay(0.6, [
  [click(r, 1500, 0.002), 0, 0.5], [cloth(r, { s: 0.3, f: 2100, p: 0.1, grain: 150, depth: 1 }), 0, 0.9], [thump(0.2, 180, 70, 0.02, 0.05, 1.5), 0, 0.7],
  [crunch(r, { s: 0.14, n: 24, f: [700, 3400], q: 3 }), 0.004, 0.5], [whoosh(r, { s: 0.35, f0: 500, fp: 900, f1: 260, p: 0.2, flutter: 0.9 }), 0.03, 0.35]]));
def('hit_mask', 4, -9.5, (r) => room(lay(0.9, [
  [click(r, 3200, 0.0018, 0.012), 0, 0.9], [modal(0.7, porcelain(r, 1150 + r.pm(140), { n: 10, t: 0.34, tilt: 0.2 })), 0, 0.55], [crunch(r, { s: 0.1, n: 20, f: [2200, 8800], q: 8 }), 0.004, 0.55],
  [thump(0.25, 230, 70, 0.02, 0.06, 2), 0, 0.8], [porceBits(r, 0.45, 8), 0.06, 0.22]]), 'small', 0.3));
def('hit_stone', 3, -13, (r) => room(lay(1.0, [
  [click(r, 1800, 0.002), 0, 0.6], [thump(0.2, 180, 70, 0.02, 0.05, 2), 0, 0.8], [crunch(r, { s: 0.2, n: 34, f: [900, 5200] }), 0, 0.7], [porceBits(r, 0.6, 14), 0.05, 0.3]]), 'small', 0.25));
def('riposte_in', 1, -7, (r) => room(lay(1.6, [
  [whoosh(r, { s: 0.2, f0: 900, fp: 3000, f1: 800, p: 0.8 }), 0, 0.4], [click(r, 2000, 0.003, 0.016), 0.15, 1], [boom(r, { s: 0.9, f0: 200, f1: 38, ta: 0.2, drv: 2.6 }), 0.15, 1.2],
  [crunch(r, { s: 0.42, n: 80, f: [700, 6000] }), 0.155, 0.85], [modal(1.0, steel(r, 740, { n: 12, t: 0.6 })), 0.15, 0.26], [modal(0.5, porcelain(r, 900, { t: 0.3 })), 0.152, 0.3]]), 'mid', 0.28));
def('riposte_out', 1, -6, (r) => room(lay(2.2, [
  [crunch(r, { s: 0.16, n: 40, f: [1500, 7000] }), 0, 0.6], [whoosh(r, { s: 0.45, f0: 300, fp: 1900, f1: 400, p: 0.4, air: 0.8, sing: [[1480, 0.7], [2960, 0.5]] }), 0.05, 0.7],
  [boom(r, { s: 1.2, f0: 150, f1: 30, ta: 0.32, drv: 2.6 }), 0.1, 1.2], [click(r, 1500, 0.004, 0.02), 0.1, 0.8], [modal(1.6, steel(r, 587, { n: 12, t: 1.2, tilt: 0.3 })), 0.1, 0.2], [porceBits(r, 0.8, 24), 0.16, 0.35]]), 'big', 0.25));

// a tin knight: dent, rattle, and something small that breaks
def('hurt', 5, -8.5, (r) => room(lay(0.9, [
  [click(r, 1600, 0.003, 0.016), 0, 0.8], [thump(0.35, 170, 46, 0.03, 0.09, 2.6), 0, 1.2],
  [modal(0.5, [[r.in(300, 360), 1, 0.2], [r.in(520, 640), 0.9, 0.16, 1], [r.in(830, 980), 0.8, 0.13, 2], [r.in(1350, 1600), 0.7, 0.1, 3], [r.in(2100, 2500), 0.5, 0.08, 4]]), 0, 0.42],
  [enamel(r, 1.4), 0.012, 0.6], [crunch(r, { s: 0.07, n: 14, f: [1800, 6500] }), 0.006, 0.55], [jingle(r, { s: 0.4, n: 14, tin: 0.4 }), 0.04, 0.24]]), 'small', 0.2));
def('knock', 2, -10, (r) => room(lay(1.1, [[thump(0.35, 130, 40, 0.04, 0.1, 2.4), 0, 1.2], [thump(0.25, 110, 44, 0.03, 0.07, 2), 0.19, 0.7], [jingle(r, { s: 0.5, n: 26, tin: 1 }), 0, 0.5], [cloth(r, { s: 0.6, f: 1400, p: 0.2, grain: 40 }), 0.02, 0.4]]), 'small', 0.2));
def('land', 3, -16, (r) => lay(0.5, [[thump(0.22, 120, 50, 0.03, 0.06, 1.6), 0, 1], [cloth(r, { s: 0.22, f: 1700, p: 0.15 }), 0, 0.35], [jingle(r, { s: 0.16, n: 7, tin: 0.6 }), 0.01, 0.25]]));
def('no_stamina', 2, -22, (r) => lay(0.4, [[thump(0.12, 90, 60, 0.03, 0.04), 0, 0.6], [mul(bp(pink(0.3, r), 700, 1.2), swell(0.3, 0.3, 1.5)), 0.02, 1.2], [jingle(r, { s: 0.05, n: 2, tin: 0.8 }), 0, 0.3]]));
def('perfect', 1, -13, (r) => { const s = 1.4; return room(lay(s, [
  [rev(modal(0.3, [[1174.7, 1, 0.3], [1760, 0.7, 0.3], [2637, 0.5, 0.25]])), 0, 0.4], [whoosh(r, { s: 0.8, f0: 1800, fp: 900, f1: 120, q: 0.8, p: 0.3, k: 1.6, air: 0.5 }), 0.1, 0.8],
  [thump(0.9, 130, 38, 0.2, 0.3), 0.28, 0.7], [modal(1.0, [[1174.7, 1, 1.1], [1760, 0.7, 0.9], [2349, 0.4, 0.7]]), 0.3, 0.3]]), 'mid', 0.35); });
def('collapse', 1, -12, (r) => { const L = []; let t = 0.05; for (const g of [1, 0.8, 0.95, 0.5, 0.35, 0.22]) { L.push([thump(0.3, 120, 44, 0.035, 0.08, 1.8), t, g], [jingle(r, { s: 0.22, n: 12, tin: 1 }), t, 0.45 * g], [cloth(r, { s: 0.35, f: 1300, p: 0.15 }), t, 0.35 * g]); t += r.in(0.16, 0.42); }
  // the breath that leaves him
  L.push([mul(bp(pink(1.8, r), env(1.8, [[0, 700], [0.5, 900], [1.8, 300]]), 1.6), env(1.8, [[0, 0], [0.35, 1], [1.8, 0, 2]])), 1.5, 0.5]); return room(lay(3.6, L), 'mid', 0.22); });
def('wake', 1, -16, (r) => room(lay(1.2, [[mul(bp(pink(0.45, r), env(0.45, [[0, 500], [0.45, 1500]]), 1.5), env(0.45, [[0, 0], [0.33, 1, -2], [0.45, 0]])), 0, 1.1], [jingle(r, { s: 0.25, n: 12, tin: 1 }), 0.3, 0.4], [modal(0.9, [[1174.7, 1, 0.9], [7360, 0.25, 0.2], [2349, 0.2, 0.5]]), 0.4, 0.28]]), 'mid', 0.3));
def('draw', 1, -15, (r) => room(lay(1.2, [[mul(bp(white(0.5, r), env(0.5, [[0, 2500], [0.5, 6500]]), 2.2), env(0.5, [[0, 0], [0.05, 0.6], [0.45, 1], [0.5, 0]])), 0, 0.5], [modal(0.9, steel(r, 1320, { n: 9, t: 0.7, tilt: 0.3 })), 0.44, 0.3], [jingle(r, { s: 0.3, n: 8, tin: 0.8 }), 0, 0.2]]), 'mid', 0.25));
def('heart', 1, -13, (r) => lay(0.75, [[thump(0.3, 74, 38, 0.05, 0.08, 1.8, 0.006), 0, 1], [thump(0.26, 64, 34, 0.05, 0.07, 1.6, 0.006), 0.25, 0.7], [mul(lp(pink(0.12, r), 260), decay(0.12, 0.03, 0.006)), 0, 0.8]]));

// ================================================================ teeth and silver
def('tooth_out', 4, -14, (r) => room(lay(0.6, [[enamel(r, 1.5, 1.4), 0, 1], [modal(0.4, porcelain(r, 2093, { n: 5, t: 0.25 })), 0, 0.3], [whoosh(r, { s: 0.2, f0: 1200, fp: 2600, f1: 1500, p: 0.3, air: 0.3 }), 0.02, 0.25]]), 'small', 0.3));
def('tooth_land', 5, -20, (r) => { const L = []; let t = 0, d = r.in(0.1, 0.16), g = 1; for (let k = 0; k < 6; k++) { L.push([enamel(r, 1.05, 0.7), t, g], [thump(0.06, 190, 90, 0.01, 0.014), t, g * 0.35]); t += d; d *= r.in(0.55, 0.72); g *= r.in(0.4, 0.62); } return room(lay(0.7, L), 'small', 0.2); });
def('tooth_in', 3, -13, (r, i) => room(lay(1.3, [ // click, and one warm note: D
  [enamel(r, 1.5, 1.2), 0, 0.7], [crunch(r, { s: 0.03, n: 6, f: [1500, 4500] }), 0, 0.25], [thump(0.14, 210, 90, 0.02, 0.035), 0.004, 0.5],
  [modal(1.2, [[587.33, 1, 1.0], [588.6, 0.5, 0.9], [1174.7, 0.55, 0.8], [1762, 0.25, 0.5], [3681, 0.22, 0.22]], 0.003), 0.035, 0.5],
  [modal(1, [[880, 1, 0.8], [1760, 0.4, 0.5], [5517, 0.15, 0.12]], 0.003), 0.11, 0.3]]), 'mid', 0.3));
def('tooth_pull', 2, -12, (r) => lay(0.75, [ // it hurts to listen, that is the point
  [mul(saw(0.24, Float32Array.from(wander(0.24, 34, r), (v, i) => 150 + 70 * v + i * 0.006)), swell(0.24, 0.6, 1)), 0, 0.10], [crunch(r, { s: 0.22, n: 26, f: [600, 2600], curve: 0.8, q: 7 }), 0, 0.6],
  [enamel(r, 2.2, 1.5), 0.245, 1], [thump(0.12, 420, 160, 0.02, 0.03), 0.245, 0.7], [mul(bp(white(0.1, r), 1100, 2), decay(0.1, 0.02)), 0.245, 0.5]]));
def('tooth_throw', 1, -17, (r) => room(lay(1.1, [[whoosh(r, { s: 0.34, f0: 700, fp: 1700, f1: 800, p: 0.35, air: 0.3 }), 0, 0.7], ...[0, 1, 2, 3, 4].map((k) => [modal(0.6, [[[1174.7, 1396.9, 1760, 2349.3, 2793.8][k], 1, 0.5], [[1174.7, 1396.9, 1760, 2349.3, 2793.8][k] * 6.27, 0.2, 0.08]], 0.001), 0.05 + k * 0.07, 0.2])]), 'mid', 0.4));
def('tooth_steal', 2, -14, (r) => room(lay(1.6, [[enamel(r, 1.6), 0, 0.8], [jingle(r, { s: 0.35, n: 9, f: [2600, 7000], t: 0.2 }), 0.02, 0.3],
  ...[0, 1, 2].map((k) => [modal(1.1, [[[1108.7, 932.3, 698.5][k], 1, 0.9], [[1108.7, 932.3, 698.5][k] * 6.27, 0.25, 0.1]], 0.001), 0.06 + k * 0.1, 0.3])]), 'mid', 0.4));
def('coin_drop', 4, -15, (r) => { const L = [], f = r.in(3000, 3700); let t = 0, d = r.in(0.13, 0.19), g = 1; for (let k = 0; k < 5; k++) { L.push([modal(0.7, silver(r, f * (1 + r.pm(0.01)), 0.65 * g + 0.12)), t, g * 0.5], [click(r, 5000, 0.0008), t, g * 0.3]); t += d; d *= 0.62; g *= 0.62; }
  // then it spins down
  for (let k = 0; k < 22; k++) { L.push([modal(0.12, silver(r, f, 0.1, 5)), t, 0.12 * (1 - k / 26)]); t += 0.05 * (1 - k / 30) + 0.006; } return room(lay(1.9, L), 'small', 0.25); });
def('coin_get', 3, -14, (r, i) => room(lay(1.2, [[modal(1, silver(r, 2637, 0.7)), 0, 0.4], [click(r, 5000, 0.001), 0, 0.4], [modal(1, silver(r, 3520, 0.95)), 0.075, 0.5], [click(r, 5000, 0.001), 0.075, 0.4]]), 'small', 0.3));
def('coin_flip', 1, -13, (r) => { const L = [[click(r, 3000, 0.001), 0, 0.5]], s = 0.9; const x = modal(s, silver(r, 2793.8, 1.6)); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] *= 0.35 + 0.65 * Math.abs(Math.sin(TAU * (9 + t * 12) * t)); } L.push([x, 0, 0.7]); return room(lay(1.0, L), 'mid', 0.3); });
def('coin_throw', 2, -12, (r) => room(lay(1.0, [[whoosh(r, { s: 0.4, f0: 500, fp: 1900, f1: 700, p: 0.35, air: 0.6 }), 0, 0.8], ...[0, 1, 2, 3, 4, 5, 6].map((k) => [modal(0.6, silver(r, r.in(2600, 4200), 0.5)), k * 0.028 + r() * 0.01, 0.22, r.pm(0.7)])]), 'small', 0.3));
def('coin_hit', 3, -14, (r) => lay(0.7, [[modal(0.6, silver(r, r.in(2800, 3800), 0.5)), 0, 0.6], [click(r, 3000, 0.0014), 0, 0.7], [thump(0.12, 200, 80, 0.015, 0.03), 0, 0.6], [cloth(r, { s: 0.1, f: 2600 }), 0, 0.3]]));
def('coin_tower', 2, -11, (r) => { const L = []; for (let k = 0; k < 64; k++) { const t = r() ** 1.5 * 1.5; L.push([modal(0.35, silver(r, r.in(2500, 4600), 0.3, 6)), t, r.in(0.05, 0.28) * (1 - t * 0.45), r.pm(0.8)]); } L.push([thump(0.3, 130, 50, 0.03, 0.08), 0, 0.6]); return room(lay(2.1, L), 'small', 0.25); });

// ================================================================ her
def('flap', 5, -15, (r) => { const s = r.in(0.42, 0.52); const a = (ch) => { const x = lp(pink(s, r), env(s, [[0, 160], [s * 0.35, 640], [s, 130]]), 0.8); mul(x, swell(s, 0.33, 1.5)); add(x, mul(bp(white(s, r), 1900, 0.6), swell(s, 0.3, 3)), 0, 0.045); return x; };
  return lay(s + 0.05, [[wide(a), 0, 1.6], [thump(0.3, 84, 40, 0.06, 0.07, 0, 0.03), s * 0.2, 0.7], [cloth(r, { s: s * 0.9, f: 3000, grain: 130, p: 0.4 }), 0, 0.10]]); });
def('rustle', 5, -23, (r) => lay(0.9, [[cloth(r, { s: 0.75, f: 2700, p: 0.4, k: 1.2, grain: 26 }), 0, 0.8, -0.3], [cloth(r, { s: 0.7, f: 1700, p: 0.5, k: 1.2, grain: 20 }), 0.05, 0.7, 0.3], ...Array.from({ length: 5 }, () => [enamel(r, 0.8, 0.4), r.in(0.1, 0.6), 0.12, r.pm(0.6)])]));
for (const [name, count, db, s, fp, k, high] of [['scythe', 5, -10, 0.62, 330, 2.2, 0], ['scythe_fast', 5, -12, 0.38, 520, 2.4, 1], ['scythe_heavy', 3, -8.5, 0.9, 230, 2.0, 0]])
  def(name, count, db, (r, i) => { const pan = i % 2 ? 1 : -1, one = (o) => whoosh(r, { s, f0: fp * 0.32, fp: fp * o, f1: fp * 0.3, q: 0.85, p: 0.52, k, air: 0.42, airF: 3300, body: high ? 0.4 : 0.85, sing: [[fp * 2.7, 0.55], [fp * 4.32, 0.5], [fp * 7.9, 0.3]] });
    return lay(s + 0.35, [[one(1), 0, 0.9, -0.5 * pan], [one(1.12), 0.03, 0.9, 0.5 * pan], [whoosh(r, { s: s * 0.6, f0: 1200, fp: 3600, f1: 1100, q: 0.9, p: 0.55, k: 3.2, air: 0.8 }), s * 0.24, 0.3], [thump(s * 0.8, 62, 34, 0.2, 0.18, 0, 0.12), s * 0.18, 0.6]]); });
def('tell', 3, -15, (r, i) => room(lay(1.0, [ // the glint: thin, high, unmistakable
  [modal(0.9, [[2793.8, 0.9, 0.55], [2799, 0.6, 0.5, 1], [4186, 0.7, 0.4, 2], [5588, 0.5, 0.32, 3], [8372, 0.35, 0.2, 4], [11175, 0.2, 0.14]], 0.004), 0.05, 0.5],
  [rev(modal(0.09, steel(r, 2200, { n: 6, t: 0.1 }))), 0, 0.2], [whoosh(r, { s: 0.22, f0: 3000, fp: 7500, f1: 5000, q: 1.5, p: 0.4, air: 0.6 }), 0, 0.3]]), 'mid', 0.3));
def('tell_red', 2, -11.5, (r, i) => { const s = 0.62; // the drill. no one has to be told what it means
  const f = env(s, [[0, 380], [0.3, 1050 + i * 40, 1.5], [s, 1180 + i * 40]]), w = wander(s, 60, r); for (let k = 0; k < f.length; k++) f[k] *= 1 + 0.012 * w[k];
  const m = bp(add(saw(s, f), pulse(s, Float32Array.from(f, (v) => v * 2.007), 0.3), 0, 0.6), Float32Array.from(f, (v) => v * 4.2), 1.1), air = bp(white(s, r), Float32Array.from(f, (v) => v * 6), 2.4);
  const e = env(s, [[0, 0], [0.03, 0.7], [0.32, 1], [s, 0, 1.5]]); mul(m, e); mul(air, e);
  return room(lay(1.2, [[norm(m), 0, 0.5], [norm(air), 0, 0.28], [modal(1, [[415.3, 1, 0.9], [587.3, 0.9, 0.9, 1], [622.3, 0.5, 0.7, 2], [1661, 0.4, 0.5, 3]], 0.006), 0.02, 0.42], [thump(0.5, 110, 52, 0.08, 0.16, 1.5), 0, 0.7]]), 'mid', 0.28); });
def('slam', 4, -7.5, (r) => room(lay(1.6, [
  [click(r, 1200, 0.004, 0.02), 0, 0.6], [boom(r, { s: 1.0, f0: 150, f1: 32, ta: 0.24, drv: 2.6, dirt: 0.7 }), 0, 1.3], [modal(1.0, steel(r, 260 + r.pm(24), { n: 14, t: 0.8, tilt: 0.4 })), 0.002, 0.3],
  [cloth(r, { s: 0.7, f: 1200, p: 0.08, k: 1, grain: 50 }), 0.01, 0.5], [crunch(r, { s: 0.2, n: 26, f: [400, 3000], q: 2.5 }), 0.01, 0.4]]), 'mid', 0.26));
def('slam_big', 2, -5.5, (r) => room(lay(2.6, [
  [click(r, 900, 0.006, 0.03), 0, 0.6], [boom(r, { s: 1.9, f0: 130, f1: 25, tf: 0.13, ta: 0.5, drv: 3, dirt: 0.8 }), 0, 1.4], [wide(() => mul(lp(pink(1.5, r), env(1.5, [[0, 3000], [0.2, 900, 2], [1.5, 130, 2]])), decay(1.5, 0.35, 0.01))), 0.01, 1.5],
  [cloth(r, { s: 1.1, f: 1000, p: 0.08, k: 1, grain: 34 }), 0.02, 0.6], [thump(1.4, 60, 24, 0.3, 0.5), 0.03, 0.9]]), 'big', 0.22));
def('stuck', 1, -10, (r) => room(lay(1.4, [[thump(0.3, 160, 50, 0.03, 0.08, 2), 0, 1], [mul(modal(1.2, steel(r, 210, { n: 12, t: 1.0, tilt: 0.4 })), env(1.2, [[0, 1], [1.2, 1]])), 0, 0.5], [cloth(r, { s: 0.5, f: 1500, p: 0.1, grain: 160, depth: 1 }), 0, 0.7]]), 'small', 0.25));
def('rip', 3, -13, (r) => { const s = 0.55, x = buf(s); let t = 0; while (t < s - 0.03) { const l = 0.006; add(x, mul(bp(white(l, r), r.in(1500, 5200), 1.5), decay(l, 0.0018)), t, r.in(0.4, 1)); t += r.in(0.002, 0.0065) * (1 + t); } return lay(0.7, [[norm(x), 0, 0.9], [cloth(r, { s: 0.6, f: 2200, grain: 120 }), 0, 0.5]]); });
def('gust', 2, -8, (r) => { const s = 1.3, f = env(s, [[0, 140], [0.28, 1100, -1], [s, 160, 2]]); return room(lay(1.7, [[wide(() => mul(bp(pink(s, r), f, 0.55), env(s, [[0, 0], [0.22, 1, -1.5], [s, 0, 2.5]]))), 0, 2.2], [boom(r, { s: 0.9, f0: 90, f1: 30, ta: 0.25, dirt: 0.2 }), 0.18, 0.9], [cloth(r, { s: 1, f: 2600, grain: 50, p: 0.25 }), 0.05, 0.2]]), 'mid', 0.2); });
def('dive', 1, -9, (r) => { const s = 1.0, f = env(s, [[0, 260], [0.86, 1500, -2.2], [s, 500]]); return lay(1.15, [[wide(() => mul(bp(pink(s, r), f, 0.8), env(s, [[0, 0], [0.84, 1, -2.4], [s, 0, 1]]))), 0, 1.6], [mul(sine(s, Float32Array.from(f, (v) => v * 0.33)), env(s, [[0, 0], [0.84, 1, -3], [s, 0]])), 0, 0.3], [cloth(r, { s, f: 2800, grain: 60, p: 0.8 }), 0, 0.3]]); });
def('takeoff', 1, -10, (r) => room(lay(1.2, [[whoosh(r, { s: 0.8, f0: 130, fp: 520, f1: 900, q: 0.7, p: 0.35, k: 1.4, flutter: 0.5 }), 0, 1], [boom(r, { s: 0.7, f0: 100, f1: 34, ta: 0.18, dirt: 0.3 }), 0.05, 0.9], [cloth(r, { s: 0.8, f: 2400, grain: 60 }), 0, 0.3]]), 'small', 0.25));
def('extract', 1, -8, (r) => room(lay(1.6, [ // pliers, root, pop
  [modal(0.3, steel(r, 1900, { n: 8, t: 0.2 })), 0, 0.3], [crunch(r, { s: 0.5, n: 60, f: [350, 2200], curve: 0.75, q: 5 }), 0.02, 0.8],
  [mul(bp(saw(0.5, Float32Array.from(wander(0.5, 26, r), (v, i) => 95 + 40 * v + i * 0.003)), 900, 1.4), swell(0.5, 0.75, 1)), 0.02, 0.4],
  [enamel(r, 2.6, 1.6), 0.54, 1.1], [thump(0.25, 380, 90, 0.025, 0.06, 2), 0.54, 1], [mul(bp(white(0.16, r), 900, 1.6), decay(0.16, 0.03)), 0.54, 0.7], [jingle(r, { s: 0.4, n: 12, t: 0.2 }), 0.6, 0.25]]), 'mid', 0.25));
def('grab', 1, -9, (r) => lay(0.6, [[thump(0.25, 150, 60, 0.03, 0.07, 2), 0, 1], [jingle(r, { s: 0.2, n: 14, tin: 1 }), 0, 0.5], [crunch(r, { s: 0.15, n: 16, f: [500, 2200] }), 0, 0.4], [cloth(r, { s: 0.3, f: 1500 }), 0, 0.4]]));
def('bite', 4, -8, (r) => room(lay(0.8, [ // a hundred teeth meet at once
  ...Array.from({ length: 16 }, () => [enamel(r, r.in(1.6, 3.6), 1), r() * 0.022, r.in(0.2, 0.6), r.pm(0.6)]), [thump(0.3, 260, 60, 0.02, 0.07, 2.4), 0.004, 1.1], [click(r, 1400, 0.003, 0.016), 0, 0.7], [mul(bp(pink(0.35, r), 700, 1), decay(0.35, 0.09)), 0.01, 0.6]]), 'small', 0.3));
def('chatter', 3, -17, (r) => { const L = []; let t = 0; for (let k = 0; k < 15; k++) { const g = r.in(0.4, 1); L.push([enamel(r, r.in(1.3, 2.1), 0.8), t, g, r.pm(0.5)], [enamel(r, r.in(1.3, 2.4), 0.8), t + 0.008, g * 0.6, r.pm(0.5)]); t += r.in(0.055, 0.1); } return room(lay(1.6, L), 'small', 0.3); });
def('tooth_big', 4, -9, (r) => room(lay(1.1, [[enamel(r, 4.5, 1.2), 0, 0.8], [thump(0.35, 170, 44, 0.03, 0.09, 2.4), 0, 1.2], [crunch(r, { s: 0.16, n: 24, f: [800, 4200] }), 0.004, 0.5], [cloth(r, { s: 0.35, f: 1400, p: 0.1 }), 0.01, 0.4]]), 'small', 0.28));
def('whistle', 4, -19, (r) => { const s = 0.75, f = env(s, [[0, r.in(1900, 2300)], [s, 620, 0.6]]); return lay(s, [[mul(bp(pink(s, r), f, 9), env(s, [[0, 0], [s * 0.8, 1, -2], [s, 0]])), 0, 2.4], [mul(bp(pink(s, r), Float32Array.from(f, (v) => v * 0.6), 1.5), env(s, [[0, 0], [s * 0.86, 1, -2], [s, 0]])), 0, 0.6]]); });
def('spike', 4, -9, (r) => room(lay(1.0, [[whoosh(r, { s: 0.22, f0: 300, fp: 1600, f1: 700, p: 0.7, air: 0.5 }), 0, 0.5], [enamel(r, 5, 1), 0.09, 0.9], [boom(r, { s: 0.6, f0: 170, f1: 42, ta: 0.13 }), 0.08, 1.1], [crunch(r, { s: 0.2, n: 30, f: [500, 3200] }), 0.08, 0.6], [cloth(r, { s: 0.3, f: 1900, p: 0.1, grain: 170, depth: 1 }), 0.07, 0.6]]), 'small', 0.25));
def('drill', 1, -13, (r) => { const s = 1.5, f = env(s, [[0, 300], [0.35, 820, 1], [1.2, 760], [s, 300]]), w = wander(s, 18, r); for (let k = 0; k < f.length; k++) f[k] *= 1 + 0.06 * w[k];
  const m = bp(add(saw(s, f), saw(s, Float32Array.from(f, (v) => v * 1.51)), 0, 0.5), Float32Array.from(f, (v) => v * 3.2), 0.9), g = lp(pink(s, r), 260); const e = env(s, [[0, 0], [0.1, 1], [1.25, 1], [s, 0]]); mul(m, e); mul(g, e);
  return room(lay(s, [[norm(m), 0, 0.34], [norm(g), 0, 0.9], [crunch(r, { s: 1.3, n: 90, f: [400, 2600], curve: 1 }), 0.05, 0.4]]), 'small', 0.2); });
def('ring', 2, -8, (r) => { const s = 1.4; return room(lay(s, [[boom(r, { s: 1.1, f0: 120, f1: 30, ta: 0.3 }), 0, 1], [wide(() => mul(bp(pink(s, r), env(s, [[0, 300], [0.5, 1300], [s, 200]]), 0.8), env(s, [[0, 0], [0.05, 1], [s, 0, 2.6]]))), 0, 1.3], [modal(1.2, [[293.7, 1, 0.9], [311.1, 0.9, 0.9, 1], [440, 0.6, 0.7], [466.2, 0.5, 0.7]], 0.02), 0, 0.2]]), 'mid', 0.25); });
def('stagger', 1, -5.5, (r) => room(lay(3.4, [ // her balance goes: everything drops out but one bell
  [click(r, 1500, 0.004, 0.02), 0, 1], [boom(r, { s: 1.6, f0: 170, f1: 28, ta: 0.4, drv: 3 }), 0, 1.4], [crunch(r, { s: 0.4, n: 80, f: [900, 7500] }), 0, 0.7], [porceBits(r, 1.1, 30), 0.05, 0.3],
  [modal(3.2, [[146.8, 0.7, 3.4], [293.7, 1, 3.0], [294.6, 0.6, 2.9, 1], [349.2, 0.8, 2.4, 2], [440, 0.55, 2.0], [587.3, 0.8, 1.9], [880, 0.4, 1.3], [1174.7, 0.35, 1.0], [1568, 0.2, 0.7]], 0.004), 0, 0.42]]), 'big', 0.3));
def('mask_crack', 3, -10, (r) => room(lay(1.0, [[modal(0.6, porcelain(r, 900 + r.pm(90), { n: 10, t: 0.3 })), 0, 0.5], [crunch(r, { s: 0.35, n: 40, f: [2000, 9000], curve: 1.2, q: 9 }), 0, 0.7], [click(r, 2500, 0.002), 0, 0.8], [porceBits(r, 0.5, 8), 0.15, 0.2]]), 'mid', 0.3));
def('mask_break', 1, -5.5, (r) => room(lay(3.2, [
  [click(r, 1500, 0.004, 0.02), 0, 1], [boom(r, { s: 1.4, f0: 180, f1: 30, ta: 0.32, drv: 2.6 }), 0, 1.1], [modal(0.9, porcelain(r, 520, { n: 10, t: 0.5, tilt: 0.1 })), 0, 0.7], [modal(0.9, porcelain(r, 790, { n: 10, t: 0.4, tilt: 0.1 })), 0.01, 0.5],
  [crunch(r, { s: 0.5, n: 120, f: [1500, 9500], q: 8 }), 0, 0.9], [porceBits(r, 2.0, 70), 0.04, 0.5], [rev(modal(0.0201, [[1, 0, 1]])), 0, 0]]), 'big', 0.28));
def('wing_break', 1, -6.5, (r) => { const s = 0.9, x = buf(s); let t = 0; while (t < s - 0.05) { const l = 0.01; add(x, mul(bp(white(l, r), r.in(700, 3800), 1.2), decay(l, 0.003)), t, r.in(0.4, 1)); t += r.in(0.003, 0.012) * (1 + t); }
  return room(lay(2.4, [[norm(x), 0, 0.9], [boom(r, { s: 1.1, f0: 150, f1: 34, ta: 0.24 }), 0, 1.1], [crunch(r, { s: 0.5, n: 60, f: [500, 3500], q: 3 }), 0.02, 0.8], [porceBits(r, 1.2, 20), 0.2, 0.2], [whoosh(r, { s: 0.9, f0: 900, fp: 600, f1: 120, p: 0.15, flutter: 0.9 }), 0.1, 0.5]]), 'mid', 0.28); });
def('step_boss', 4, -14, (r) => room(lay(0.8, [[thump(0.4, 90, 34, 0.05, 0.11, 1.6, 0.004), 0, 1.2], [cloth(r, { s: 0.5, f: 1500, p: 0.2, grain: 30 }), 0, 0.4], ...Array.from({ length: 4 }, () => [enamel(r, 0.9, 0.5), r.in(0.02, 0.3), 0.1, r.pm(0.5)])]), 'small', 0.2));
def('dissolve', 1, -11, (r) => { const L = [], s = 4.6; for (let k = 0; k < 190; k++) { const t = r() ** 0.8 * 3.9; L.push([r() < 0.6 ? enamel(r, r.in(0.7, 1.8), 0.6) : modal(0.5, silver(r, r.in(2500, 4600), 0.45, 6)), t, r.in(0.05, 0.3) * (1 - t * 0.17), r.pm(0.9)]); }
  L.push([wide(() => mul(bp(pink(s, r), env(s, [[0, 300], [2, 1600], [s, 5000]]), 0.8), env(s, [[0, 0], [0.8, 1], [s, 0, 1.4]]))), 0, 0.8]); return room(lay(s, L), 'big', 0.35); });

// ================================================================ menus, answers
const box = (f, t = 1.1) => modal(t, [[f, 1, t], [f * 1.0015, 0.4, t * 0.9, 1], [f * 6.27, 0.24, 0.16, 2], [f * 2.0, 0.12, t * 0.5], [f * 17.5, 0.06, 0.03]], 0.0008);
def('ui_move', 3, -25, (r, i) => lay(0.2, [[enamel(r, 1.15, 0.8), 0, 0.8]]));
def('ui_ok', 1, -18, (r) => room(lay(0.9, [[enamel(r, 1.4), 0, 0.5], [box(880, 0.8), 0.005, 0.4], [box(1174.7, 0.8), 0.07, 0.45]]), 'mid', 0.3));
def('ui_back', 1, -20, (r) => room(lay(0.8, [[enamel(r, 1.6), 0, 0.5], [box(880, 0.6), 0.005, 0.35], [box(698.5, 0.7), 0.07, 0.4]]), 'mid', 0.3));
def('ui_tick', 2, -26, (r) => lay(0.1, [[enamel(r, 0.95, 0.5), 0, 1]]));
def('ui_start', 1, -9, (r) => room(lay(3.4, [[boom(r, { s: 1.6, f0: 110, f1: 36, ta: 0.42, dirt: 0.3 }), 0, 1.1], ...[293.7, 440, 587.3, 698.5, 880, 1174.7].map((f, k) => [box(f, 2.2), 0.02 + k * 0.05, 0.3, r.pm(0.5)]), [modal(2.6, [[73.4, 1, 2.6], [146.8, 0.9, 2.4], [220, 0.5, 2], [293.7, 0.5, 1.8]], 0.01), 0, 0.5], [enamel(r, 2.4), 0, 0.5]]), 'big', 0.35));
def('ui_pause', 1, -18, (r) => room(lay(1.2, [[box(587.3, 1), 0, 0.5], [box(440, 1), 0.06, 0.45], [mul(lp(pink(0.4, r), 500), decay(0.4, 0.1)), 0, 0.4]]), 'mid', 0.35));
def('note', 1, -15, () => room(lay(1.6, [[box(1174.7, 1.4), 0, 1]]), 'mid', 0.3));      // D6 of the music box, played in the chord of the moment
def('bell', 1, -13, () => room(lay(3.2, [[modal(3, [[146.8, 0.5, 3], [293.7, 1, 2.8], [294.5, 0.5, 2.7, 1], [349.2, 0.5, 2.2], [440, 0.45, 1.8], [587.3, 0.7, 1.7], [735, 0.25, 1.2], [881, 0.3, 1.1], [1174.7, 0.3, 0.9], [1580, 0.15, 0.6]], 0.003), 0, 1]]), 'big', 0.4));
def('lock', 1, -23, (r) => lay(0.3, [[box(1760, 0.25), 0, 0.4], [enamel(r, 1), 0, 0.5]]));

// ================================================================ the world. loops: the end is folded over the beginning
const looped = (st, x) => { const n = N(x), m = st[0].length - n; return st.map((c) => { const o = c.slice(0, m); for (let i = 0; i < n; i++) { const t = i / n; o[i] = c[i] * Math.sin(t * Math.PI / 2) + c[m + i] * Math.cos(t * Math.PI / 2); } return o; }); };
def('amb_night', 1, -27, (r) => { const s = 26; const x = wide((c) => { const a = lp(pink(s, r), Float32Array.from(wander(s, 0.28, r), (v) => 420 + 260 * v), 0.8), g = wander(s, 0.2, r); for (let i = 0; i < a.length; i++) a[i] *= 0.6 + 0.4 * g[i];
  const h = bp(pink(s, r), Float32Array.from(wander(s, 0.4, r), (v) => 1500 + 700 * v), 5), gh = wander(s, 0.33, r); for (let i = 0; i < h.length; i++) h[i] *= Math.max(0, gh[i]) * 0.5; return add(a, h); });
  add(x[0], sine(s, 36.7), 0, 0.05); add(x[1], sine(s, 36.75), 0, 0.05); return looped(x, 5); }, { loop: true });
def('amb_sleeper', 1, -24, (r) => { const s = 13; // the child asleep above it all: two slow breaths, felt more than heard
  const one = (ch) => { const x = buf(s); for (const [t0, k] of [[0.2, 1], [6.6, 0.92]]) { const inn = mul(bp(pink(2.2, r), env(2.2, [[0, 260], [2.2, 520]]), 1.1), swell(2.2, 0.6, 1.4)), out = mul(bp(pink(3.0, r), env(3, [[0, 430], [3, 170]]), 1.0), env(3, [[0, 0], [0.35, 1], [3, 0, 2]])); add(x, inn, t0, 0.55 * k); add(x, out, t0 + 2.6, 0.9 * k);
    add(x, mul(sine(3, 41), env(3, [[0, 0], [0.4, 1], [3, 0, 2]])), t0 + 2.6, 0.05 * k); } return lp(x, 700); }; return room(wide(one), 'big', 0.6).map((c) => c.slice(0, N(s))); }, { loop: true });
def('creak', 3, -20, (r) => { const s = r.in(1.1, 1.7), x = buf(s); let t = 0, d = r.in(0.018, 0.03); while (t < s - 0.1) { add(x, modal(0.1, [[r.in(210, 250), 1, 0.07], [r.in(390, 460), 0.8, 0.05], [r.in(820, 980), 0.4, 0.03], [r.in(1500, 1900), 0.2, 0.02]]), t, r.in(0.5, 1) * Math.sin(Math.PI * t / s)); t += d * r.in(0.8, 1.25); d *= r.in(0.94, 1.08); } return room(lay(s + 0.4, [[norm(x), 0, 1]]), 'big', 0.6); });
def('last_string', 1, -21, (r) => { // one tooth left: a single high string over everything, on A, bright and a little afraid
  const s = 9, X = [buf(s), buf(s)];
  for (const [f, g, q] of [[1760, 1, 0], [1763, 0.8, 1], [1757.5, 0.8, 0], [2637, 0.22, 1], [3520, 0.3, 0], [880, 0.35, 1]]) {
    const w = wander(s, 5.5, r), a = wander(s, 1.3, r), y = sine(s, Float32Array.from(w, (v, i) => f * (1 + 0.0022 * v + 0.0016 * Math.sin(TAU * 5.6 * i / SR + f)))); for (let i = 0; i < y.length; i++) y[i] *= g * (0.75 + 0.25 * a[i]); add(X[q], y, 0, 0.7); add(X[1 - q], y, 0, 0.4);
  }
  X.forEach((x) => add(x, bp(pink(s, r), 3600, 1.4), 0, 0.5)); return looped(X, 1.5); }, { loop: true });
def('breath', 1, -20, (r) => { // what is left of her lungs: in, a rattle, out, and something bubbles at the bottom
  const s = 12, one = (c) => {
    const x = buf(s), w = wander(s, 31, r);
    for (let t = 0.2, k = 0; t < s - 2.7; t += 2.75, k++) {
      const a = mul(bp(pink(1.0, r), env(1.0, [[0, 520], [0.9, 1500 + 120 * k], [1, 1300]]), 2.4), env(1.0, [[0, 0], [0.75, 1, -1.2], [1, 0]])), b = mul(bp(pink(1.35, r), env(1.35, [[0, 980], [1.35, 380]]), 1.8), env(1.35, [[0, 0], [0.12, 1], [1.35, 0, 1.6]]));
      add(x, a, t, 0.8); add(x, b, t + 1.15, 1); add(x, mul(bp(saw(1.2, env(1.2, [[0, 92 + 6 * c], [1.2, 58]])), 640, 2), env(1.2, [[0, 0], [0.2, 0.5], [1.2, 0]])), t + 1.18, 0.35); add(x, wet(r, 1.1, 12, 140, 520), t + 1.2, 0.35);
    }
    for (let i = 0; i < x.length; i++) x[i] *= 0.72 + 0.4 * w[i]; return x; };
  return looped(wide(one), 0.8); }, { loop: true });
def('wing_loop', 1, -22, (r) => { const s = 5; const x = wide(() => { const a = bp(pink(s, r), 260, 0.9); let ph = 0; const w = wander(s, 2, r); for (let i = 0; i < a.length; i++) { ph += (11.5 + w[i]) / SR; a[i] *= 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * ph)) ** 1.5; } const b = mul(bp(white(s, r), 2600, 0.8), Float32Array.from(a, (v, i) => 0.06)); return add(a, b); }); return looped(x, 1); }, { loop: true });
def('flies', 1, -23, (r) => { // where it is rotten. they hum around A, so that they belong to the score
  const s = 11, X = [buf(s), buf(s)];
  for (let k = 0; k < 6; k++) {
    const f = [220, 233, 208, 440 / 2.03, 262, 196][k], a = wander(s, 0.9, r), b = wander(s, 0.7, r), c = wander(s, 0.5, r); let ph = r();
    for (let i = 0; i < X[0].length; i++) {
      ph += f * (1 + 0.045 * a[i] + 0.012 * Math.sin(i / SR * 6.283 * (6 + k))) / SR; if (ph > 1) ph -= 1;
      const g = Math.max(0, Math.min(1, b[i] * 1.7 + 0.25)) ** 1.5, v = (2 * ph - 1 + 0.5 * (4 * ph % 2 - 1)) * g, p = 0.5 + 0.48 * c[i];
      X[0][i] += v * Math.cos(p * 1.571); X[1][i] += v * Math.sin(p * 1.571);
    }
  }
  return looped(X.map((x) => lp(hp(x, 170), 2100, 0.7)), 1); }, { loop: true });
def('birds', 1, -21, (r) => { const s = 15, L = []; // morning
  for (let b = 0; b < 5; b++) { const base = r.in(2300, 4300), pan = r.pm(0.85), g = r.in(0.25, 0.9), kind = b % 3; let t = r.in(0.2, 2.2); while (t < s - 1.6) { const n = 1 + Math.floor(r() * 5); for (let k = 0; k < n; k++) { const l = kind === 0 ? r.in(0.05, 0.1) : r.in(0.09, 0.2), f0 = base * r.in(0.9, 1.15), f1 = f0 * (kind === 1 ? r.in(1.2, 1.5) : r.in(0.7, 0.9)), f = env(l, [[0, f0], [l * 0.4, f0 * 1.12], [l, f1]]); if (kind === 2) for (let i = 0; i < f.length; i++) f[i] *= 1 + 0.05 * Math.sin(TAU * 38 * i / SR); L.push([mul(sine(l, f), swell(l, 0.35, 0.8)), t, g * r.in(0.5, 1) * 0.5, pan]); t += l + r.in(0.03, 0.09); } t += r.in(0.7, 2.6); } }
  const x = room(lay(s, L), 'big', 0.55).map((c) => c.slice(0, N(s))); return looped(x, 1.2); }, { loop: true });

// ---------------------------------------------------------------- rot: everything here is dull, wet and a little flat
def('rot_turn', 3, -19, (r, i) => room(lay(1.4, [[crunch(r, { s: 0.7, n: 46, f: [2600, 9000], t: [0.001, 0.006], q: 7, curve: 0.9 }), 0, 0.5], [wet(r, 0.8, 11, 500, 1600), 0.05, 0.5], [modal(1.1, [[587 * 0.965, 0.6, 0.5, 1], [622 * 0.97, 0.5, 0.45, 2], [1174 * 0.94, 0.2, 0.25]], 0.12), 0.08, 0.5 + i * 0.05], [enamel(r, 0.8, 0.3), 0.02, 0.4]]), 'small', 0.35));
def('rot_tick', 5, -13, (r, i) => room(lay(0.3, [[enamel(r, 1.75 + i * 0.05, 0.5), 0, 1], [crunch(r, { s: 0.09, n: 8, f: [2600, 7500], t: [0.001, 0.005], q: 6 }), 0.004, 0.55], [wet(r, 0.18, 3, 700, 1900), 0.01, 0.35]]), 'small', 0.18)); // hurry, it is going
def('rot_in', 2, -14, (r) => room(lay(1.0, [[thump(0.18, 260, 105, 0.02, 0.05, 2), 0, 0.9], [wet(r, 0.3, 7, 180, 600), 0.02, 0.7], [crunch(r, { s: 0.1, n: 9, f: [500, 2200] }), 0, 0.45], [modal(0.7, [[293.7 * 0.955, 1, 0.26, 1], [293.7 * 1.02, 0.6, 0.2, 2], [587 * 0.93, 0.25, 0.12]], 0.004), 0.05, 0.55]]), 'small', 0.2));
def('rot_out', 3, -13, (r) => room(lay(0.7, [[crunch(r, { s: 0.16, n: 22, f: [400, 2600], t: [0.004, 0.016] }), 0, 0.9], [wet(r, 0.35, 9, 200, 800), 0.01, 0.7], [thump(0.12, 210, 90, 0.015, 0.04, 2), 0, 0.7], [enamel(r, 1.7, 0.4), 0, 0.4]]), 'small', 0.25));
def('rot_crumble', 3, -11, (r) => room(lay(2.0, [[thump(0.4, 130, 48, 0.04, 0.12, 2), 0, 0.8], [crunch(r, { s: 0.9, n: 80, f: [300, 3200], t: [0.004, 0.02], curve: 1.6 }), 0, 0.9], [crunch(r, { s: 1.3, n: 60, f: [1800, 7000], curve: 1.3 }), 0.1, 0.3], [mul(lp(hp(pink(1.4, r), 250), 2600), decay(1.4, 0.35, 0.03)), 0.02, 0.5], [wet(r, 0.7, 9, 160, 500), 0.05, 0.45], ...[0, 1, 2, 3, 4].map((k) => [enamel(r, r.in(1.6, 2.6), 0.6), 0.12 + k * r.in(0.09, 0.2), 0.35 - k * 0.05])]), 'mid', 0.35));
def('rot_spread', 2, -16, (r) => { // it creeps from one side to the other
  const s = 3.2, one = (c) => { const x = buf(s), e = env(s, c ? [[0, 0.1], [2.2, 1], [s, 0, 2]] : [[0, 0], [0.4, 1], [2.2, 0.15], [s, 0]]); add(x, crunch(r, { s: 2.6, n: 150, f: [500, 5200], t: [0.002, 0.014], q: 6, curve: 0.8 }), 0, 0.8); add(x, wet(r, 2.7, 34, 150, 700), 0, 0.6); mul(x, e); const g = saw(s, env(s, [[0, 49], [1.4, 43], [s, 36]])); add(x, mul(bp(g, env(s, [[0, 240], [1.3, 520], [s, 180]]), 3), env(s, [[0, 0], [1.1, 1], [s, 0, 2]])), 0, 1.2); return x; };
  return room([one(0), one(1)], 'big', 0.5); });
def('gulp', 2, -12, (r) => room(lay(0.8, [[mul(sine(0.14, env(0.14, [[0, 240], [0.07, 420], [0.14, 130]])), decay(0.14, 0.05, 0.01)), 0, 0.8], [bubble(r, 190, 0.1), 0.13, 1], [mul(lp(white(0.2, r), 900), decay(0.2, 0.04, 0.02)), 0.02, 0.6], [wet(r, 0.35, 6, 160, 420), 0.15, 0.6]]), 'small', 0.25));
def('spit', 2, -11, (r) => room(lay(1.2, [[mul(bp(white(0.3, r), 1900, 0.6), decay(0.3, 0.05, 0.004)), 0, 1], [wet(r, 0.6, 14, 220, 1200), 0.02, 0.8], [thump(0.1, 180, 80, 0.01, 0.03), 0, 0.7], [enamel(r, 1.5, 0.8), 0.24, 0.8], [enamel(r, 1.5, 0.5), 0.41, 0.4], [enamel(r, 1.4, 0.4), 0.5, 0.22]]), 'small', 0.3));
def('clash', 3, -5.5, (r, i) => { const f = [523, 494, 554][i]; return room(lay(3.2, [ // two blades that both mean it
  [click(r, 2200, 0.003, 0.016), 0, 1], [boom(r, { s: 1.1, f0: 190, f1: 34, ta: 0.24, drv: 2.6 }), 0, 1.1], [modal(2.8, steel(r, f, { n: 16, t: 2.2, tilt: 0.25 })), 0, 0.5], [modal(2.4, steel(r, f * 1.498, { n: 12, t: 1.6, tilt: 0.3 })), 0.004, 0.38],
  [mul(bp(white(0.5, r), env(0.5, [[0, 6800], [0.5, 2600]]), 2.4), env(0.5, [[0, 0], [0.01, 1], [0.35, 0.5], [0.5, 0]])), 0.02, 0.4], [crunch(r, { s: 0.3, n: 40, f: [2600, 8500], t: [0.001, 0.006] }), 0.01, 0.4], [whoosh(r, { s: 0.7, f0: 1600, fp: 600, f1: 150, p: 0.1, air: 0.7 }), 0.03, 0.5]]), 'big', 0.3); });
def('ring_clean', 1, -14, (r) => room(lay(3.6, [ // over the parry when it was perfect: pure and long, in the key of the night
  [modal(3.4, [[1174.7, 1, 2.6, 1], [1176.2, 0.5, 2.4, 0], [1760, 0.7, 2.1, 2], [2349.3, 0.55, 1.6, 0], [3520, 0.3, 1.1, 1], [4698.6, 0.16, 0.7]], 0.002), 0, 0.8], [rev(modal(0.12, [[2349, 1, 0.08]])), 0, 0.2]]), 'big', 0.45));
def('parry_late', 2, -9, (r) => room(lay(0.9, [ // it held, barely
  [click(r, 1200, 0.003, 0.014), 0, 0.8], [thump(0.3, 200, 60, 0.02, 0.07, 2.4), 0, 1.1], [modal(0.5, steel(r, 392, { n: 9, t: 0.22, tilt: 0.7 })), 0, 0.6], [crunch(r, { s: 0.12, n: 14, f: [900, 3600] }), 0, 0.4], [jingle(r, { s: 0.35, n: 18, tin: 1 }), 0.03, 0.45]]), 'small', 0.2));
def('graze', 3, -14, (r) => lay(0.6, [
  [whoosh(r, { s: 0.26, f0: 900, fp: 3100, f1: 700, q: 1.6, p: 0.4, k: 2.8, air: 0.8, sing: [[3300, 0.4]] }), 0, 1], [mul(bp(white(0.2, r), env(0.2, [[0, 1900], [0.2, 4400]]), 1.5), env(0.2, [[0, 0], [0.01, 1], [0.2, 0]])), 0.08, 0.7], [crunch(r, { s: 0.16, n: 34, f: [1500, 5200], t: [0.001, 0.004] }), 0.08, 0.6]]));
def('spit_back', 2, -8, (r, i) => room(lay(1.4, [ // she drags it up and lets fly
  [mul(bp(pink(0.4, r), env(0.4, [[0, 380], [0.36, 1500, -1]]), 2.2), env(0.4, [[0, 0], [0.34, 0.8, -1.5], [0.4, 0]])), 0, 0.9], [wet(r, 0.36, 12, 160, 520), 0.02, 0.8],
  [click(r, 1500, 0.003, 0.014), 0.36, 0.7], [thump(0.3, 260, 62, 0.02, 0.08, 2.4), 0.36, 1.1], [mul(bp(white(0.3, r), 1700, 0.6), decay(0.3, 0.05, 0.003)), 0.36, 0.9], [wet(r, 0.5, 14, 240, 1300), 0.38, 0.7],
  [whoosh(r, { s: 0.7, f0: 900, fp: 520, f1: 210, q: 1.4, p: 0.2, k: 1.4, air: 0.3, flutter: 0.9 }), 0.4, 0.8]]), 'mid', 0.3));
def('bat', 3, -7, (r, i) => { const f = [205, 222, 190][i]; return room(lay(1.0, [ // dry and wooden, with a crack in it
  [click(r, 2600, 0.002, 0.01), 0, 0.9], [modal(0.3, [[f, 1, 0.05], [f * 2.76, 0.9, 0.035, 1], [f * 5.4, 0.7, 0.022, 2], [f * 8.9, 0.4, 0.012, 3]], 0.0004), 0, 1.1], [thump(0.22, 190, 70, 0.015, 0.05, 2.4), 0, 0.9],
  [crunch(r, { s: 0.12, n: 20, f: [1400, 5200], t: [0.001, 0.006] }), 0.004, 0.6], [whoosh(r, { s: 0.5, f0: 1900, fp: 1100, f1: 300, q: 1.6, p: 0.15, k: 1.5, air: 0.4, flutter: 0.8 }), 0.03, 0.55]]), 'small', 0.25); });
def('splat', 3, -7, (r) => room(lay(1.3, [ // and a wet one
  [click(r, 900, 0.004, 0.012), 0, 0.6], [thump(0.35, 170, 45, 0.03, 0.09, 2.6), 0, 1.1], [mul(lp(white(0.4, r), env(0.4, [[0, 5200], [0.12, 1500], [0.4, 500]])), decay(0.4, 0.07, 0.002)), 0, 1], [crunch(r, { s: 0.2, n: 26, f: [350, 2400], t: [0.004, 0.018] }), 0, 0.8],
  [wet(r, 0.55, 18, 180, 900), 0.03, 0.9], [wet(r, 1.0, 7, 500, 1700), 0.3, 0.35]]), 'small', 0.28));
def('wing_clap', 2, -8, (r) => room(lay(1.2, [
  [whoosh(r, { s: 0.24, f0: 300, fp: 1500, f1: 700, p: 0.85, k: 2.4, air: 0.8 }), 0, 0.8], [click(r, 1300, 0.004, 0.02), 0.2, 1], [thump(0.35, 210, 58, 0.02, 0.08, 2.4), 0.2, 1.1], [modal(0.5, porcelain(r, 760, { t: 0.2 })), 0.2, 0.35],
  [cloth(r, { s: 0.4, f: 2400, p: 0.1, grain: 60 }), 0.2, 0.6], [whoosh(r, { s: 0.5, f0: 1500, fp: 1800, f1: 400, p: 0.2, air: 0.5, flutter: 0.8 }), 0.23, 0.6]]), 'mid', 0.3));
def('grave', 1, -11, (r) => { // his own stone comes up through the linen, and somebody cuts four words into it
  const g = mul(lp(pink(1.7, r), env(1.7, [[0, 160], [1.3, 520], [1.7, 200]])), env(1.7, [[0, 0], [0.9, 0.7], [1.45, 1], [1.7, 0]])), w = wander(1.7, 26, r); for (let i = 0; i < g.length; i++) g[i] *= 0.55 + 0.45 * w[i];
  return room(lay(4.6, [[norm(g), 0, 0.9], [crunch(r, { s: 1.5, n: 90, f: [250, 2200], t: [0.004, 0.02], curve: 0.6 }), 0.1, 0.5], [cloth(r, { s: 1.4, f: 1500, p: 0.7, grain: 30 }), 0.1, 0.5], [thump(0.6, 92, 34, 0.05, 0.18, 2), 1.5, 1.1], [enamel(r, 0.6, 1), 1.5, 0.5],
    ...[0, 1, 2, 3].flatMap((k) => [[enamel(r, 1.9 + r.pm(0.15), 0.35), 1.95 + k * 0.21, 0.5], [crunch(r, { s: 0.06, n: 7, f: [2600, 7000], t: [0.001, 0.005] }), 1.955 + k * 0.21, 0.35]]),
    [modal(1.7, [[146.8, 1, 1.5, 1], [174.6 * 1.003, 0.6, 1.2, 2], [293.7, 0.5, 0.9], [440 * 0.985, 0.35, 0.6], [881, 0.12, 0.3]], 0.004), 2.85, 0.55]]), 'big', 0.4); });
def('loosen', 2, -10, (r) => { // a tooth as big as a door lets go of the jaw, high up
  const w = wander(0.9, 38, r), g = mul(bp(saw(0.9, Float32Array.from(w, (v, i) => 62 + 26 * v + i * 0.0009)), env(0.9, [[0, 300], [0.9, 760]]), 2.2), env(0.9, [[0, 0], [0.2, 0.7], [0.8, 1], [0.9, 0]]));
  return room(lay(2.0, [[norm(g), 0, 0.8], [crunch(r, { s: 0.85, n: 60, f: [300, 2200], t: [0.004, 0.02], curve: 0.6 }), 0, 0.7], [wet(r, 0.8, 14, 160, 700), 0.05, 0.6], [thump(0.5, 150, 44, 0.03, 0.14, 2.4), 0.82, 1.1], [enamel(r, 0.55, 1.2), 0.82, 0.8], [crunch(r, { s: 0.9, n: 40, f: [1600, 6500], curve: 1.4 }), 0.9, 0.35]]), 'big', 0.4); });
def('plunge', 1, -12, (r) => { const s = 1.1, x = sine(s, env(s, [[0, 620], [s, 150, 0.6]])); mul(x, env(s, [[0, 0], [0.9, 1, -1.5], [s, 0]])); // ends when it lands
  return lay(s, [[norm(x), 0, 0.35], [whoosh(r, { s, f0: 260, fp: 700, f1: 300, q: 1.2, p: 0.9, k: 2.2, air: 0.4, body: 0.6 }), 0, 1]]); });
def('grind', 3, -20, (r, i) => { // far above, the child grinds its teeth in its sleep
  const s = 2.6, L = []; for (let k = 0; k < 3 + (i % 2); k++) { const d = r.in(0.45, 0.65), w = wander(d, 60, r), g = mul(bp(saw(d, Float32Array.from(w, (v) => 95 + 50 * v)), env(d, [[0, 900], [d * 0.5, 1700], [d, 1000]]), 2.5), swell(d, 0.45, 1.2)), t = 0.1 + k * 0.62; L.push([norm(g), t, 0.5], [mul(crunch(r, { s: d, n: 70, f: [1200, 4200], t: [0.001, 0.005], q: 6, curve: 1 }), swell(d, 0.45, 1)), t, 0.9]); }
  return room(lay(s, L), 'big', 0.6); });
def('roll_out', 2, -15, (r) => { const L = [[modal(0.35, [[310, 1, 0.09], [545, 0.7, 0.06], [890, 0.5, 0.04]], 0.001), 0, 1], [crunch(r, { s: 0.2, n: 18, f: [500, 2600] }), 0, 0.6]]; let t = 0.14, d = 0.05; for (let k = 0; k < 13; k++) { L.push([enamel(r, r.in(0.95, 1.2), 0.5), t, 0.75 * 0.88 ** k], [thump(0.05, 210, 110, 0.01, 0.012), t, 0.3 * 0.88 ** k]); t += d; d *= 1.13; } return room(lay(1.6, L), 'small', 0.3); });
def('slide', 3, -15, (r) => lay(1.0, [ // tin on linen, low and long
  [mul(bp(pink(0.75, r), env(0.75, [[0, 900], [0.15, 2100], [0.75, 700]]), 0.9), env(0.75, [[0, 0], [0.05, 1], [0.45, 0.7], [0.75, 0]])), 0, 1], [cloth(r, { s: 0.7, f: 2600, p: 0.25, grain: 90 }), 0.02, 0.8],
  [thump(0.2, 125, 50, 0.025, 0.06), 0.02, 0.8], [mul(modal(0.7, steel(r, 1450, { n: 8, t: 0.5, tilt: 0.6 })), env(0.7, [[0, 0], [0.1, 1], [0.7, 0]])), 0.05, 0.14], [jingle(r, { s: 0.5, n: 16, tin: 0.6 }), 0.05, 0.22], [thump(0.14, 140, 60, 0.02, 0.04), 0.62, 0.45]]));
def('snap', 2, -8, (r) => room(lay(0.8, [ // ten small teeth and a big finger
  [enamel(r, 1.2, 1), 0, 1], [enamel(r, 1.5, 1), 0.006, 0.8], [crunch(r, { s: 0.22, n: 34, f: [500, 3000], t: [0.003, 0.014] }), 0.01, 0.9], [thump(0.16, 230, 80, 0.015, 0.04, 2.4), 0, 0.9], [porceBits(r, 0.4, 10), 0.03, 0.3]]), 'small', 0.2));
def('silk', 5, -17, (r) => lay(0.5, [ // every cut stays in the dress
  [mul(bp(white(0.26, r), env(0.26, [[0, 2300], [0.26, 5200 + r.pm(700)]]), 1.4), env(0.26, [[0, 0], [0.01, 1], [0.18, 0.55], [0.26, 0]])), 0, 0.8], [crunch(r, { s: 0.22, n: 60, f: [1800, 6500], t: [0.0008, 0.004], curve: 0.9 }), 0, 0.8], [cloth(r, { s: 0.3, f: 1900, p: 0.2 }), 0.08, 0.5]]));
def('cleanse', 1, -13, (r) => { // light pours in and everything is white again
  const s = 7, one = (c) => { const x = buf(s), M = [62, 69, 74, 78, 81, 86, 90, 93, 98, 102, 105, 110]; M.forEach((m, i) => { const f = 440 * 2 ** ((m - 69) / 12); for (let k = 0; k < 2; k++) add(x, modal(2.6, [[f * (1 + r.pm(0.002)), 1, 1.8, r() * 6], [f * 2.76, 0.2, 0.5]], 0.004), 0.15 + i * 0.13 + k * 0.9 + r() * 0.05, 0.26 * 0.94 ** i * (k ? 0.5 : 1)); });
    add(x, mul(bp(white(s, r), env(s, [[0, 600], [1.8, 6500, -1], [s, 2600]]), 0.7), env(s, [[0, 0], [1.6, 1, -2], [2.4, 0.75], [s, 0, 2]])), 0, 0.42); for (let i = 0; i < 90; i++) { const f = r.in(3200, 9500), t = 0.4 + 4.6 * r() ** 1.2; add(x, mul(sine(0.12, f), decay(0.12, 0.022, 0.001)), t, r.in(0.02, 0.09)); } void c; return x; };
  return room([one(0), one(1)], 'big', 0.6); });

def('wash', 1, -16, (r) => { // the first light comes across the linen, and wherever it touches a tooth it goes ting. only D and A: they fit every chord of the ending
  const s = 7, L = [[wide(() => { const e = env(s, [[0, 0], [4.6, 1, -1.6], [s, 0, 1.6]]), x = mul(bp(pink(s, r), env(s, [[0, 220], [4.8, 4200, -1.4], [s, 1800]]), 0.7), e); for (const [m, g] of [[50, 0.5], [57, 0.4], [62, 0.35], [69, 0.25]]) { const f = mtof(m) * (1 + r.pm(0.0015)); add(x, mul(sine(s, f), e), 0, g * 0.32); } return x; }), 0, 0.8]];
  for (let k = 0; k < 15; k++) { const t = 0.7 + 4.4 * (k / 14) ** 0.8 + r.pm(0.07), f = mtof([86, 93, 98, 105][Math.floor(r() * 4)]); L.push([modal(1.4, [[f, 1, 0.9], [f * 2.003, 0.35, 0.5], [f * 2.76, 0.2, 0.2], [f * 5.4, 0.12, 0.06]], 0.0008), t, r.in(0.1, 0.24), 0.85 - 1.7 * k / 14]); L.push([enamel(r, r.in(0.8, 1.3), 1), t, 0.1, 0.85 - 1.7 * k / 14]); }
  return room(lay(s, L), 'big', 0.5); });

// she holds the shaft across. wood, not steel: a light cut has nothing to bite on
const pole = (r, f, t) => modal(0.5, [[f, 1, t], [f * 2.71, 0.55, t * 0.6], [f * 5.15, 0.3, t * 0.35], [f * 8.2, 0.14, t * 0.2]], 0.0006);
def('ward_up', 2, -16, (r) => lay(0.7, [[pole(r, 310 + r.pm(20), 0.05), 0, 0.7], [pole(r, 262 + r.pm(15), 0.06), 0.09, 0.9], [thump(0.14, 150, 80, 0.015, 0.035), 0.09, 0.6], [cloth(r, { s: 0.35, f: 1700, p: 0.15 }), 0, 0.5], [mul(modal(0.5, steel(r, 1250, { n: 8, t: 0.3, tilt: 0.4 })), env(0.5, [[0, 1], [0.5, 0]])), 0.1, 0.16]]));
def('ward_turn', 3, -10, (r, i) => { const f = [236, 252, 222][i]; return room(lay(0.9, [[click(r, 1500, 0.002, 0.01), 0, 0.8], [pole(r, f, 0.11), 0, 1], [pole(r, f * 1.34, 0.07), 0.004, 0.5], [thump(0.2, 180, 70, 0.02, 0.05, 1.8), 0, 0.8], [lp(modal(0.6, steel(r, 690, { n: 9, t: 0.3, tilt: 0.7 })), 2600), 0.002, 0.3], [whoosh(r, { s: 0.3, f0: 700, fp: 1200, f1: 300, p: 0.2 }), 0.04, 0.3]]), 'small', 0.25); });
def('ward_break', 2, -6.5, (r) => room(lay(1.6, [[click(r, 1700, 0.004, 0.02), 0, 1], [crunch(r, { s: 0.3, n: 46, f: [500, 3600], t: [0.002, 0.012] }), 0, 1], [pole(r, 190, 0.14), 0, 0.9], [pole(r, 330, 0.08), 0.03, 0.6], [boom(r, { s: 0.8, f0: 200, f1: 40, ta: 0.2, drv: 2.4 }), 0, 1.1], [modal(1.3, steel(r, 440, { n: 12, t: 0.8, tilt: 0.35 })), 0.01, 0.32], [whoosh(r, { s: 0.5, f0: 1300, fp: 700, f1: 200, p: 0.12 }), 0.05, 0.5]]), 'mid', 0.3));
// the blade goes by where his head was: from one ear to the other
def('pass', 4, -15, (r, i) => { const s = 0.42, side = i % 2, one = (c) => { const late = c === side ? 0 : 0.05, f = env(s, [[0, 900], [0.12 + late, 2600], [0.2 + late, 1300], [s, 420]]), x = mul(bp(white(s, r), f, 2), env(s, [[0, 0], [0.12 + late, c === side ? 1 : 0.5, -2.2], [0.24 + late, c === side ? 0.25 : 0.8], [s, 0, 2]])); add(x, mul(sine(s, Float32Array.from(f, (v) => v * 1.31)), env(s, [[0, 0], [0.13 + late, 0.1, -2], [s, 0, 2]]))); return x; }; return [one(0), one(1)]; });

// a lock of her hair comes off: two blades close, and something that was very well looked after slides down
def('shorn', 2, -14, (r) => lay(1.1, [[click(r, 5200, 0.001, 0.006), 0, 0.7], [mul(bp(white(0.09, r), env(0.09, [[0, 3200], [0.09, 7200]]), 2), env(0.09, [[0, 0], [0.06, 1, -2], [0.09, 0]])), 0, 1], [modal(0.5, steel(r, 2450, { n: 7, t: 0.28, tilt: 0.3 })), 0.075, 0.3], [click(r, 4300, 0.001, 0.008), 0.08, 1], [mul(bp(white(0.75, r), env(0.75, [[0, 5200], [0.75, 2100]]), 1.1), env(0.75, [[0, 0], [0.16, 0.55], [0.4, 0.3], [0.75, 0]])), 0.12, 0.45], [cloth(r, { s: 0.4, f: 3600, p: 0.3 }), 0.5, 0.35]]));
// steps through what has soaked into the linen
def('step_wet', 5, -22, (r) => lay(0.4, [[thump(0.12, 150, 70, 0.012, 0.03), 0, 0.7], [wet(r, 0.16, 6, 240, 1300), 0.005, 0.9], [mul(bp(white(0.1, r), env(0.1, [[0, 900], [0.1, 2600]]), 1.6), decay(0.1, 0.03, 0.01)), 0.07, 0.35]]));

// a tin man hits the floor all at once, and everything on him has its say
def('fall_flat', 2, -8, (r) => room(lay(2, [[thump(0.45, 130, 36, 0.04, 0.12, 2.4), 0, 1.2], [thump(0.2, 210, 90, 0.015, 0.05, 1.8), 0.05, 0.6], [modal(1.2, steel(r, 290, { n: 13, t: 0.55, tilt: 0.5 })), 0, 0.5], [modal(0.6, steel(r, 610, { n: 9, t: 0.25, tilt: 0.5 })), 0.055, 0.35], [jingle(r, { s: 0.5, n: 26, tin: 1 }), 0.01, 0.6], [mul(bp(pink(0.8, r), env(0.8, [[0, 1100], [0.8, 340]]), 0.7), env(0.8, [[0, 0], [0.03, 1], [0.8, 0, 2]])), 0.02, 0.6], [thump(0.2, 140, 60, 0.02, 0.05), 0.34, 0.4], [jingle(r, { s: 0.3, n: 9, tin: 1 }), 0.36, 0.3], [jingle(r, { s: 0.2, n: 4, tin: 1 }), 0.8, 0.14]]), 'small', 0.25));
// and one hand, a moment later
def('hand_down', 2, -20, (r) => lay(0.5, [[thump(0.14, 190, 90, 0.012, 0.035), 0, 0.8], [modal(0.3, steel(r, 780 + r.pm(60), { n: 7, t: 0.13, tilt: 0.5 })), 0, 0.4], [jingle(r, { s: 0.12, n: 5, tin: 1 }), 0.01, 0.5], [cloth(r, { s: 0.2, f: 1300 }), 0.02, 0.3]]));

// thunder behind the nursery window: a few big doors falling shut, one after the other, further and further away
def('thunder', 3, -9, (r) => { const s = 4.2, hits = [[0, 1]]; let t = 0; for (let k = 0; k < 7; k++) { t += r.in(0.12, 0.5); hits.push([t, r.in(0.35, 0.95) * (1 - t / 4)]); }
  const e = env(s, [[0, 0], [0.04, 0.6], [1.2, 0.5], [s, 0, 2]]); for (const [at, g] of hits) { const i0 = Math.floor(at * SR); for (let i = i0; i < e.length; i++) { const u = (i - i0) / SR; e[i] += g * Math.min(1, u / 0.012) * Math.exp(-u / 0.28); } }
  return room(lay(s, [[wide(() => mul(D.drive(norm(lp(lp(pink(s, r), 420), 700)), 2.2), e)), 0, 1.3], [wide(() => mul(bp(white(s, r), env(s, [[0, 1800], [0.5, 700], [s, 240]]), 0.6), env(s, [[0, 0], [0.01, 0.5], [0.3, 0.18], [1.6, 0.06], [s, 0]]))), 0, 0.5], [boom(r, { s: 2.2, f0: 70, f1: 26, ta: 0.5, dirt: 0.4 }), 0, 1]]), 'big', 0.4); });

// ----------------------------------------------------------------
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null, dir = path.join(D.TMP, 'raw');
mkdirSync(dir, { recursive: true });
let seed = 100;
for (const d of list) {
  seed += 37;
  if (filter && !filter.test(d.name)) continue;
  for (let i = 0; i < d.count; i++) {
    let st = d.make(rng(seed + i * 7), i);
    if (!Array.isArray(st)) st = [copy(st), copy(st)];
    if (!d.loop) st = D.trimEnd(st, 0.0006);
    for (const c of st) { hp(c, 24, 0.7); if (!d.loop) fade(c, 0.0004, 0.012); }
    D.level(st, d.db, d.db > -8 ? 0.97 : 0.9);
    D.wav(path.join(dir, `${d.name}.${i}.wav`), st);
    if (process.argv.includes('-v')) console.log(d.name, i, (st[0].length / SR).toFixed(2) + 's', 'peak', D.peak(st[0]).toFixed(2), 'loud', D.loud(st).toFixed(1));
  }
}
writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify(list.filter((d) => existsSync(path.join(dir, `${d.name}.0.wav`))).map(({ name, count, loop }) => ({ name, count, loop }))));
