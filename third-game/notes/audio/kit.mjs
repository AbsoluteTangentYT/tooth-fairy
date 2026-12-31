// Building blocks for the effects: moving air, struck metal, porcelain, enamel, silver, linen.
import * as D from './dsp.mjs';
const { SR, TAU, N, buf, white, pink, env, decay, swell, mul, amp, add, copy, drive, fade, lp, hp, bp, eq, modal, thump, sine, wander, clamp, lerp, rng } = D;

// air cut by an edge. f0 -> fp -> f1 is where the hiss sits, p where it is loudest
export function whoosh(r, { s = 0.3, f0 = 400, fp = 1500, f1 = 500, q = 1.3, p = 0.5, k = 2, air = 0.35, airF = 5200, body = 0, flutter = 0, sing = null } = {}) {
  const n = N(s), f = env(s, [[0, f0], [s * p, fp, -1.5], [s, f1, 1.5]]), sw = swell(s, p, k);
  const x = add(bp(pink(s, r), f, q), bp(pink(s, r), Float32Array.from(f, (v) => v * 1.9), q * 1.2), 0, 0.5);
  mul(x, sw);
  const a = bp(white(s, r), Float32Array.from(f, (v) => airF * (0.55 + 0.45 * v / fp)), 0.9);
  mul(a, swell(s, p, k * 1.8)); add(x, a, 0, air * 0.25);
  if (body) { const w = wander(s, 30, r), b = sine(s, Float32Array.from(f, (v, i) => v * 0.42 * (1 + 0.05 * w[i]))); mul(b, swell(s, p, k * 1.3)); add(x, b, 0, body * 0.35); }
  if (flutter) { const w = wander(s, 46, r); for (let i = 0; i < n; i++) x[i] *= 1 - flutter * (0.5 + 0.5 * w[i]); }
  if (sing) { // the blade itself hums along
    const ex = mul(white(s, r), swell(s, p, k * 1.4)), out = buf(s);
    for (const [fr, g] of sing) add(out, bp(copy(ex), env(s, [[0, fr * 0.985], [s * p, fr * 1.012], [s, fr * 0.97]]), 60), 0, g * 6);
    add(x, out, 0, 0.5);
  }
  return fade(D.norm(x), 0.004, 0.02);
}

// steel: bending modes of a bar plus a few twisting ones, each with a slightly detuned twin so that it shimmers
export function steel(r, f0, { n = 14, t = 1, tilt = 0.5, twin = 0.6, spread = 0.03 } = {}) {
  const m = [];
  for (let i = 0; i < n; i++) {
    const bend = ((2 * i + 3) / 3.0112) ** 2 * 1.0, f = f0 * (i % 3 === 2 ? 1.37 * (i + 1) * 0.92 : bend) * (1 + r.pm(spread));
    if (f > 17000) continue;
    const a = r.in(0.45, 1) * (i + 1) ** -tilt, t60 = t * (f / f0) ** -0.42 * r.in(0.75, 1.2);
    m.push([f, a, t60, r() * 6]);
    if (twin) m.push([f * (1 + r.in(0.0012, 0.0055)), a * twin, t60 * 0.92, r() * 6]);
  }
  return m;
}
// fired clay: few, high, short
export function porcelain(r, f0, { n = 9, t = 0.16, tilt = 0.35 } = {}) {
  const ratios = [1, 1.62, 2.32, 2.9, 4.25, 5.1, 6.63, 8.1, 9.38, 11.7], m = [];
  for (let i = 0; i < n; i++) m.push([f0 * ratios[i % 10] * (1 + r.pm(0.05)), r.in(0.4, 1) * (i + 1) ** -tilt, t * (i + 1) ** -0.45 * r.in(0.6, 1.3), r() * 6]);
  return m;
}
export function enamel(r, size = 1, hard = 1) {
  const f0 = r.in(2300, 3100) / size, s = 0.09 * Math.sqrt(size) + 0.03;
  const x = modal(s, [1, 1.47, 2.12, 2.9, 3.7].map((k, i) => [f0 * k * (1 + r.pm(0.06)), r.in(0.5, 1) * (i + 1) ** -0.5, r.in(0.014, 0.034) * Math.sqrt(size) * (1.3 - i * 0.12), r() * 6]));
  add(x, mul(hp(white(0.004, r), 2500), decay(0.004, 0.0009)), 0, 0.7 * hard);
  add(x, thump(0.03, f0 * 0.32, f0 * 0.22, 0.01, 0.007), 0, 0.35 * size);
  return D.norm(x);
}
export function silver(r, f0 = 3400, t = 1.1, n = 9) {
  const ratios = [1, 1.73, 2.33, 2.91, 3.91, 4.11, 5.2, 6.3, 6.71], m = [];
  for (let i = 0; i < n; i++) { const f = f0 * ratios[i] * (1 + r.pm(0.012)), a = r.in(0.5, 1) * (i + 1) ** -0.55; m.push([f, a, t * (i + 1) ** -0.5, r() * 6], [f * (1 + r.in(0.001, 0.004)), a * 0.7, t * (i + 1) ** -0.5, r() * 6]); }
  return m;
}
// many tiny breaks close together
export function crunch(r, { s = 0.12, n = 26, f = [1200, 6500], t = [0.004, 0.02], q = 5, curve = 1.8 } = {}) {
  const x = buf(s + 0.06);
  for (let i = 0; i < n; i++) {
    const at = s * r() ** curve, len = r.in(t[0], t[1]) * 4, g = r.in(0.25, 1) * (1 - 0.6 * at / s);
    add(x, mul(bp(white(len, r), r.in(f[0], f[1]), q), decay(len, len / 4)), at, g * 2.2);
  }
  return D.norm(x);
}
// cloth: noise that catches on itself
export function cloth(r, { s = 0.25, f = 2400, q = 0.6, p = 0.35, k = 1.4, grain = 60, depth = 0.8 } = {}) {
  const x = bp(white(s, r), f, q), g = wander(s, grain, r), g2 = wander(s, grain * 0.23, r); mul(x, swell(s, p, k));
  for (let i = 0; i < x.length; i++) x[i] *= Math.max(0, 1 - depth * (0.5 + 0.5 * g[i])) * (0.7 + 0.3 * g2[i]);
  return D.norm(lp(x, 7000));
}
// little plates knocking on each other
export function jingle(r, { s = 0.25, n = 6, f = [2200, 6800], t = 0.09, tin = 0 } = {}) {
  const x = buf(s + 0.2);
  for (let i = 0; i < n; i++) {
    const f0 = r.in(f[0], f[1]);
    add(x, modal(0.2, [[f0, 1, t * r.in(0.6, 1.3), r() * 6], [f0 * r.in(1.4, 1.7), 0.7, t * 0.7, r() * 6], [f0 * r.in(2.1, 2.9), 0.45, t * 0.5, r() * 6]]), s * r(), r.in(0.2, 1));
  }
  // hollow tin body behind it
  if (tin) add(x, modal(0.2, [[r.in(420, 560), 1, 0.07], [r.in(900, 1100), 0.8, 0.06, 2], [r.in(1500, 1900), 0.6, 0.05, 4]]), 0, tin);
  return D.norm(x);
}
// a low explosion of air and ground
export function boom(r, { s = 1.2, f0 = 110, f1 = 30, tf = 0.09, ta = 0.35, drv = 2, dirt = 0.5, dirtF = 900 } = {}) {
  const x = thump(s, f0, f1, tf, ta, drv);
  const d = lp(pink(s, r), env(s, [[0, dirtF * 3], [0.05, dirtF, 2], [s, 90, 3]]), 0.6); mul(d, decay(s, ta * 0.7, 0.002));
  add(x, D.norm(d), 0, dirt);
  return drive(D.norm(x), 1.3);
}
export const click = (r, f = 3500, t = 0.0012, s = 0.008) => D.norm(mul(hp(white(s, r), f), decay(s, t, 0.0001)));

// layers: [[sound, at, gain, pan?], ...] -> stereo
export function lay(s, layers) {
  const L = buf(s), R = buf(s);
  for (const [x, at = 0, g = 1, pan = 0] of layers) {
    if (Array.isArray(x)) { add(L, x[0], at, g); add(R, x[1], at, g); continue; }
    const a = (pan + 1) * Math.PI / 4; add(L, x, at, g * Math.cos(a) * 1.414); add(R, x, at, g * Math.sin(a) * 1.414);
  }
  return [L, R];
}
// same recipe twice with different noise = wide
export const wide = (f) => [f(0), f(1)];

const halls = new Map();
export function room(st, kind = 'small', wet = 0.3, dry = 1) {
  if (!halls.has(kind)) halls.set(kind, D.hall({
    small: { rt: 0.7, pre: 0.006, bright: 6000, high: 0.4, seed: 11, build: 0.008 },
    mid: { rt: 1.5, pre: 0.014, bright: 6500, high: 0.4, seed: 12, build: 0.015 },
    big: { rt: 3.4, pre: 0.028, bright: 6000, high: 0.32, seed: 13, build: 0.03 },
  }[kind]));
  return D.reverb(Array.isArray(st) ? st : [copy(st), copy(st)], halls.get(kind), wet, dry);
}
