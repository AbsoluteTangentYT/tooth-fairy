// The players: string section, choir, brass, organ, music box, harp, drums, teeth. And the desk that balances them by measured loudness.
import * as D from './dsp.mjs';
import * as K from './kit.mjs';
const { SR, TAU, N, buf, white, pink, env, decay, mul, amp, add, copy, rev, drive, fade, lp, hp, bp, eq, modal, thump, saw, sine, wander, clamp, lerp, rng, mtof } = D;

const cache = new Map();
const memo = (k, f) => { let v = cache.get(k); if (!v) cache.set(k, v = f()); return v; };
const rms = (st) => { let e = 0; for (const c of st) for (let i = 0; i < c.length; i += 3) e += c[i] * c[i]; return Math.sqrt(e / (st.length * st[0].length / 3)); };
const even = (st, to = 0.1) => { const g = to / (rms(st) + 1e-9); for (const c of st) amp(c, g); return st; };

// one player's pitch: tuning, vibrato, and a hand that is never quite still
function hand(s, f, r, { cents = 6, vib = 10, rate = 5.5, drift = 4 }) {
  const out = buf(s), det = r.pm(cents), vr = rate * r.in(0.9, 1.12), ph = r() * TAU, vd = vib * r.in(0.6, 1.3), w = wander(s, 2.1, r), step = 24;
  let a = f, b = f;
  for (let i = 0; i < out.length; i++) {
    const k = i % step;
    if (k === 0) { a = b; const j = Math.min(out.length - 1, i + step); b = f * 2 ** ((det + vd * Math.sin(TAU * vr * j / SR + ph) + drift * w[j]) / 1200); if (i === 0) a = b; }
    out[i] = a + (b - a) * k / step;
  }
  return out;
}
function spread(s, m, seed, players, opt, voice) {
  const L = buf(s), R = buf(s), r = rng(seed * 131 + m);
  for (let p = 0; p < players; p++) {
    const x = voice(hand(s, mtof(m), r, opt), r), aw = wander(s, 1.7, r), a = (((p + 0.5) / players * 2 - 1) * (opt.wide ?? 0.8) + 1) * Math.PI / 4, l = Math.cos(a), q = Math.sin(a);
    for (let i = 0; i < x.length; i++) { const v = x[i] * (0.85 + 0.15 * aw[i]); L[i] += v * l; R[i] += v * q; }
  }
  return [L, R];
}

// ---------------------------------------------------------------- banks: five seconds of everybody holding one note
const LONG = 5.2;
const strBank = (m) => memo(`str${m}`, () => {
  const st = spread(LONG, m, 3, m < 45 ? 6 : 9, { cents: 7, vib: m < 48 ? 6 : 12, rate: 5.6, drift: 5 }, (f, r) => saw(LONG, f, r()));
  st.forEach((x, c) => {
    add(x, bp(white(LONG, rng(m + c * 50)), clamp(mtof(m) * 6, 1500, 5200), 0.8), 0, 0.22);
    eq(x, 'peak', m < 50 ? 180 : 290, 3, 1.2); eq(x, 'peak', 560, 2, 1.4); eq(x, 'peak', 1300, -3, 1); eq(x, 'peak', 2700, 3.5, 1.1); eq(x, 'high', 6500, -5);
    hp(x, mtof(m) * 0.7, 0.7);
  });
  return even(st);
});
const VOWEL = { // formants: frequency, gain dB, bandwidth. low = men, high = women and children
  low: { a: [[620, 0, 70], [1060, -6, 80], [2400, -9, 110], [2750, -10, 120], [3200, -18, 130]], o: [[400, 0, 50], [760, -10, 70], [2400, -20, 100], [2700, -21, 130], [3000, -30, 135]], u: [[340, 0, 45], [620, -16, 60], [2300, -30, 100], [2700, -30, 120], [3100, -36, 120]], e: [[420, 0, 60], [1650, -11, 80], [2450, -13, 100], [2850, -14, 120], [3300, -24, 120]] },
  high: { a: [[800, 0, 85], [1180, -5, 95], [2850, -18, 130], [3800, -18, 140], [4950, -32, 160]], o: [[470, 0, 70], [840, -9, 80], [2800, -22, 110], [3700, -24, 130], [4950, -40, 140]], u: [[350, 0, 60], [720, -13, 75], [2650, -30, 160], [3700, -34, 180], [4950, -46, 200]], e: [[500, 0, 80], [1950, -12, 110], [2850, -14, 120], [3700, -17, 150], [4900, -32, 200]] },
};
export function formant(x, set, mis = 1) {
  const out = new Float32Array(x.length);
  for (const [f, g, w] of set) { const fr = f * mis; if (fr > 14000) continue; add(out, bp(copy(x), fr, Math.max(1.2, fr / (w * 1.25))), 0, D.db(g)); }
  return out;
}
const choirBank = (m, v) => memo(`cho${m}${v}`, () => {
  const st = spread(LONG, m, 5, 9, { cents: 11, vib: 24, rate: 5.3, drift: 9, wide: 0.9 }, (f, r) => { const x = saw(LONG, f, r()); lp(x, 1500 + r.in(-200, 500), 0.6); return x; });
  const set = VOWEL[m < 60 ? 'low' : 'high'][v];
  return even(st.map((x, c) => {
    add(x, lp(white(LONG, rng(m * 3 + c)), 5000), 0, 0.09);
    const y = add(formant(x, set, c ? 1.025 : 0.985), formant(x, set, c ? 0.955 : 1.05), 0, 0.7);
    add(y, x, 0, 0.012); return hp(y, mtof(m) * 0.75, 0.7);
  }));
});
const brassBank = (m) => memo(`bra${m}`, () => even(spread(LONG, m, 7, 4, { cents: 5, vib: 3, rate: 4.8, drift: 5, wide: 0.45 }, (f, r) => { const x = saw(LONG, f, r()); return x; }).map((x, c) => add(x, bp(pink(LONG, rng(m + c)), 1500, 0.6), 0, 0.12))));
const organBank = (m) => memo(`org${m}`, () => {
  const L = buf(LONG), R = buf(LONG), f = mtof(m), r = rng(m + 9);
  for (const [k, g] of [[0.5, 0.8], [1, 1], [1.5, 0.32], [2, 0.75], [3, 0.42], [4, 0.5], [5, 0.2], [6, 0.26], [8, 0.3], [10, 0.1], [12, 0.12], [16, 0.09]]) {
    if (f * k > 11000) continue;
    for (const [ch, d] of [[L, 1 + r.pm(0.0016)], [R, 1 + r.pm(0.0016)]]) { const w = wander(LONG, 3, r), a = r() * TAU; let p = a; for (let i = 0; i < ch.length; i++) { p += TAU * f * k * d / SR; ch[i] += Math.sin(p) * g * (1 + 0.06 * w[i]); } }
  }
  for (const x of [L, R]) { drive(D.norm(x), 1.6); add(x, bp(pink(LONG, r), 2400, 0.5), 0, 0.03); }
  return even([L, R]);
});

// ---------------------------------------------------------------- playing a held note out of a bank
const dice = rng(77);
function hold(bank, dur, { att = 0.12, rel = 0.3, cut = 3000, cut0, cutT = 0.1, swellTo = 1, shape = 0, q = 0.6 } = {}) {
  const s = Math.min(LONG, dur + rel), off = Math.floor(dice() * Math.max(0, bank[0].length - N(s) - 1)), n = N(s), A = Math.min(att, dur * 0.8);
  const e = env(s, [[0, 0], [A, 1, shape], [Math.max(A + 0.001, s - rel), swellTo], [s, 0, 2.5]]);
  const c = cut0 ? env(s, [[0, cut0], [cutT, cut, 1.5], [Math.max(cutT + 0.01, s - rel), cut * lerp(0.8, 1, swellTo > 1 ? 1 : 0.4)], [s, cut * 0.3, 2]]) : cut;
  return bank.map((b) => mul(lp(lp(b.slice(off, off + n), c, q), c, q), e));
}
const NV = (v) => clamp(v, 0.05, 1.4);
export const strings = (m, dur, v = 0.7, o = {}) => amps(hold(strBank(m), dur, { att: 0.09, rel: 0.28, cut: 900 + 5200 * NV(v) ** 1.6, ...o }), v);
export const spicc = (m, v = 0.7, dur = 0.12) => {
  const st = hold(strBank(m), dur, { att: 0.006, rel: 0.13, cut: 1200 + 6500 * NV(v) ** 1.4, cut0: 7000, cutT: 0.05 }), r = dice;
  const bow = mul(bp(white(0.05, r), 3200, 0.8), decay(0.05, 0.011)); st.forEach((x) => { mul(x, decay(x.length / SR, 0.11, 0.004)); add(x, bow, 0, 0.16 * v); }); return amps(st, v * 1.7);
};
export const trem = (m, dur, v = 0.6, o = {}) => {
  const st = strings(m, dur, v, { att: 0.15, ...o }), hz = 13.5 + dice.pm(0.8);
  st.forEach((x, c) => { const ph = c * 1.7 + dice() * 6; for (let i = 0; i < x.length; i++) x[i] *= 0.45 + 0.55 * Math.abs(Math.sin(TAU * hz / 2 * i / SR + ph)); }); return amps(st, 1.4);
};
export const choir = (m, dur, v = 0.7, vowel = 'a', o = {}) => amps(hold(choirBank(m, vowel), dur, { att: 0.16, rel: 0.4, cut: 1800 + 7000 * NV(v), ...o }), v);
export const chant = (m, dur, v = 0.8, vowel = 'a') => {
  const st = hold(choirBank(m, vowel), dur, { att: 0.022, rel: 0.12, cut: 7500, cut0: 1500, cutT: 0.05 });
  const t = mul(bp(white(0.05, dice), 3600, 0.7), decay(0.05, 0.012)); st.forEach((x) => add(x, t, 0, 0.12)); return amps(st, v * 1.15);
};
export const brass = (m, dur, v = 0.8, o = {}) => {
  const f = mtof(m), top = clamp(f * (2.5 + 13 * NV(v) ** 1.7), 300, 8500);
  const st = hold(brassBank(m), dur, { att: 0.045, rel: 0.16, cut: top, cut0: f * 1.6, cutT: 0.09 + 0.08 * (1 - v), ...o });
  st.forEach((x) => { amp(x, 5); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 0.9 + 0.12) - 0.1194; amp(x, 0.24); eq(x, 'peak', 480, 3, 1.1); eq(x, 'peak', 1500, 2.5, 1.2); hp(x, f * 0.6, 0.7); });
  return amps(st, v);
};
export const organ = (m, dur, v = 0.7, o = {}) => amps(hold(organBank(m), dur, { att: 0.012, rel: 0.09, cut: 2200 + 7000 * v, ...o }), v);
export function amps(st, g) { for (const c of st) amp(c, g); return st; }

// ---------------------------------------------------------------- struck and plucked
export const box = (m, v = 0.8) => memo(`box${m}`, () => {
  const f = mtof(m), t = clamp(2.6 * (700 / f) ** 0.45, 0.8, 3.6), r = rng(m * 5), d = 1 + r.pm(0.0012);
  const x = modal(t * 1.05, [[f * d, 1, t, 1.5], [f * d * 1.0022, 0.35, t * 0.8, 0.5], [f * 2.005, 0.05, t * 0.4], [f * 6.27, 0.24, t * 0.2, 1], [f * 17.55, 0.09, 0.07, 2]], 0.0008);
  add(x, mul(bp(white(0.03, r), 4200, 1.2), decay(0.03, 0.004)), 0, 0.12); add(x, thump(0.05, 260, 180, 0.01, 0.012), 0, 0.1);
  return even([copy(x), copy(x)], 0.09);
}).map((c) => amp(copy(c), v));
export const celesta = (m, v = 0.7) => memo(`cel${m}`, () => {
  const f = mtof(m), t = clamp(1.8 * (600 / f) ** 0.4, 0.5, 2.6), r = rng(m * 9);
  const x = modal(t * 1.05, [[f, 1, t, 1.5], [f * 1.0015, 0.5, t, 0.2], [f * 2.0, 0.16, t * 0.6], [f * 4.01, 0.22, t * 0.3, 1], [f * 7.1, 0.05, 0.12]], 0.002);
  return even([copy(x), copy(x)], 0.09);
}).map((c) => amp(copy(c), v));
export const pluck = (m, v = 0.8, { t = 1.6, pos = 0.22, bright = 1, body = 0.3 } = {}) => memo(`plk${m}_${t}_${pos}_${bright}`, () => {
  const f = mtof(m), r = rng(m * 3 + 1), md = [];
  for (let k = 1; k < 22 && f * k < 9000; k++) md.push([f * k * (1 + 0.00007 * k * k), Math.abs(Math.sin(k * Math.PI * pos)) / k ** (1.35 - 0.35 * bright), t / (1 + 0.32 * (k - 1)) * (180 / f) ** 0.25, r() * 0.4 + 1.4]);
  const x = modal(Math.min(3, t * 1.2 + 0.1), md, 0.0012); add(x, thump(0.12, f * 1.02, f * 0.98, 0.02, 0.03), 0, body); add(x, mul(bp(white(0.02, r), 2600, 0.8), decay(0.02, 0.003)), 0, 0.2);
  return even([copy(x), copy(x)], 0.1);
}).map((c) => amp(copy(c), v));
export const harp = (m, v = 0.7) => pluck(m, v, { t: 2.2, pos: 0.32, bright: 0.7, body: 0.15 });
export const pizz = (m, v = 0.8) => pluck(m, v, { t: m < 48 ? 0.75 : 0.42, pos: 0.18, bright: 0.55, body: 0.9 });
export const glock = (m, v = 0.6) => memo(`glo${m}`, () => { const f = mtof(m), t = 2.2; const x = modal(t, [[f, 1, t, 1.5], [f * 2.756, 0.34, t * 0.5], [f * 5.404, 0.2, t * 0.2], [f * 8.9, 0.08, 0.1]], 0.0006); return even([copy(x), copy(x)], 0.08); }).map((c) => amp(copy(c), v));
export const tubular = (m, v = 0.8) => memo(`tub${m}`, () => {
  const f = mtof(m) / 2, r = rng(m), t = 5, md = []; // the ear hears a bell an octave below its loudest partials
  for (const [k, a, q] of [[1, 0.25, 0.9], [2, 1, 1], [2.4, 0.18, 0.6], [3.01, 0.75, 0.8], [4.16, 0.55, 0.6], [5.43, 0.4, 0.45], [6.79, 0.28, 0.33], [8.21, 0.2, 0.25], [9.7, 0.1, 0.2]]) for (const d of [1, 1.0013]) md.push([f * k * d, a * 0.6, t * q, r() * 6]);
  const x = modal(t, md, 0.001); add(x, mul(bp(white(0.03, r), 3000, 0.8), decay(0.03, 0.005)), 0, 0.3); return even([copy(x), copy(x)], 0.09);
}).map((c) => amp(copy(c), v));

// ---------------------------------------------------------------- drums
const kinds = (name, count, make) => (v = 1) => { const st = memo(`${name}${Math.floor(dice() * count)}`, () => make(rng(name.length * 977 + Math.floor(dice() * 1e6)))); return st.map((c) => amp(copy(c), v)); };
const both = (f) => (r) => { const [a, b] = [f(r), f(r)]; const L = copy(a), R = copy(b); for (let i = 0; i < L.length; i++) { const m = (a[i] + b[i]) * 0.5; L[i] = m * 0.75 + a[i] * 0.4; R[i] = m * 0.75 + b[i] * 0.4; } return [L, R]; };
export const taiko = kinds('taiko', 5, both((r) => {
  const x = thump(1.1, r.in(125, 140), r.in(56, 60), 0.028, 0.2, 1.8);
  add(x, thump(0.4, 210, 150, 0.02, 0.05), 0, 0.35); add(x, mul(lp(hp(white(0.12, r), 250), 2600), decay(0.12, 0.016)), 0, 0.5); return D.norm(x);
}));
export const taikoHi = kinds('taikh', 5, both((r) => { const x = thump(0.6, r.in(260, 290), r.in(128, 140), 0.018, 0.09, 1.6); add(x, mul(lp(hp(white(0.1, r), 500), 4200), decay(0.1, 0.012)), 0, 0.6); return D.norm(x); }));
export const cassa = kinds('cassa', 3, both((r) => { const x = K.boom(r, { s: 2.4, f0: 82, f1: 34, tf: 0.05, ta: 0.55, drv: 1.6, dirt: 0.35, dirtF: 420 }); return D.norm(x); }));
export const timp = (m, v = 0.8) => memo(`timp${m}_${Math.floor(dice() * 3)}`, () => both((r) => {
  const f = mtof(m), x = modal(1.9, [[f, 1, 1.5, 1.5], [f * 1.504, 0.6, 1.1, 1], [f * 1.742, 0.25, 0.7], [f * 2.0, 0.42, 0.8, 2], [f * 2.494, 0.25, 0.5], [f * 2.98, 0.16, 0.4]], 0.0015);
  add(x, thump(0.3, f * 1.5, f, 0.015, 0.06), 0, 0.7); add(x, mul(lp(white(0.09, r), 1500), decay(0.09, 0.012)), 0, 0.45); return D.norm(x);
})(rng(m * 31 + Math.floor(dice() * 999)))).map((c) => amp(copy(c), v));
export const snare = kinds('snare', 6, both((r) => { const x = mul(hp(lp(white(0.24, r), 9000), 900), decay(0.24, 0.045)); add(x, thump(0.12, 250, 185, 0.01, 0.03), 0, 0.7); return D.norm(x); }));
export const clack = kinds('clack', 8, (r) => { const x = K.enamel(r, r.in(0.8, 1.3), 1), y = K.enamel(r, r.in(1.1, 1.7), 1), out = [buf(0.2), buf(0.2)], p = r.in(0.2, 0.8); add(out[0], x, 0, 1 - p); add(out[1], x, 0, p); add(out[0], y, 0.006, p * 0.7); add(out[1], y, 0.006, (1 - p) * 0.7); return out; });
export const anvil = kinds('anvil', 3, both((r) => { const x = modal(1.4, K.steel(r, 620, { n: 13, t: 1.1, tilt: 0.35 }), 0.0004); add(x, K.click(r, 2500, 0.004, 0.03), 0, 0.6); return D.norm(x); }));
function brassPlate(r, s, t) { const md = []; for (let i = 0; i < 90; i++) { const f = 280 * (1 + i * 0.62 + r() * 0.6) ** 1.02; if (f < 15000) md.push([f, r.in(0.3, 1) * (f < 900 ? 0.3 : 1), t * (900 / Math.max(900, f)) ** 0.35 * r.in(0.6, 1.2), r() * 6]); } return modal(s, md); }
export const crash = kinds('crash', 2, both((r) => { const s = 3.6, x = D.norm(brassPlate(r, s, 3)); add(x, D.norm(mul(hp(white(s, r), 3200), decay(s, 0.75))), 0, 0.8); mul(x, env(s, [[0, 0], [0.004, 1], [s, 0.1, 2]])); return fade(D.norm(x), 0, 0.5); }));
export const cymSwell = (dur, v = 0.8) => { const st = both((r) => { const s = dur + 1.8, x = brassPlate(r, s, 30); D.norm(x); add(x, D.norm(hp(white(s, r), 3600)), 0, 0.7); lp(x, env(s, [[0, 900], [dur, 11000, -2], [s, 2500, 2]]), 0.6); return fade(D.norm(mul(x, env(s, [[0, 0], [dur, 1, -3.2], [s, 0, 3.5]]))), 0.01, 0.3); })(rng(Math.floor(dur * 100))); return amps(st, v); };
export const tick = kinds('tick', 4, (r) => { const x = modal(0.12, [[r.in(1700, 1900), 1, 0.03], [r.in(3100, 3500), 0.7, 0.02], [5200, 0.4, 0.015]]); add(x, K.click(r, 4000, 0.0008), 0, 0.6); D.norm(x); return [copy(x), copy(x)]; });
// air rushing towards a beat
export const riser = (dur, v = 0.8, { f0 = 200, f1 = 5000, tone = 0 } = {}) => { const r = rng(Math.floor(dur * 77)); const st = [0, 1].map(() => { const x = D.norm(bp(pink(dur + 0.12, r), env(dur + 0.12, [[0, f0], [dur, f1, -2], [dur + 0.12, f1 * 0.6]]), 1.4)); if (tone) add(x, sine(dur + 0.12, env(dur + 0.12, [[0, tone], [dur, tone * 4, -1.5]])), 0, 0.25); return mul(x, env(dur + 0.12, [[0, 0], [dur, 1, -3], [dur + 0.12, 0, 3]])); }); return amps(st, v); };

// one voice that never lets go of the line. notes: [[seconds, seconds, midi, velocity]]
export function solo(notes, { vowel = 'u', to = 'a', glide = 0.09, vib = 26, breath = 0.12, seed = 4 } = {}) {
  const r = rng(seed), t0 = notes[0][0], end = notes.at(-1), s = end[0] + end[1] - t0 + 0.6, f = buf(s), a = buf(s), w = wander(s, 3, r);
  let k = 0, p = Math.log2(mtof(notes[0][2])), lev = 0, since = 0;
  for (let i = 0; i < f.length; i++) {
    const t = i / SR + t0;
    while (k < notes.length - 1 && t >= notes[k + 1][0]) { k++; since = 0; }
    const [at, dur, m, v = 0.8] = notes[k], on = t >= at && t < at + dur - 0.02;
    p += (Math.log2(mtof(m)) - p) * (1 - Math.exp(-1 / (glide * 0.35 * SR)));
    lev += ((on ? v * (0.72 + 0.28 * Math.min(1, since / 0.35)) : 0) - lev) * (1 - Math.exp(-1 / ((on ? 0.05 : 0.09) * SR)));
    since += 1 / SR;
    f[i] = 2 ** (p + (vib * clamp((since - 0.18) / 0.4, 0, 1) * Math.sin(TAU * 5.4 * i / SR + w[i]) + 6 * w[i]) / 1200); a[i] = lev;
  }
  const x = saw(s, f); lp(x, 1700, 0.6); add(x, lp(white(s, r), 5500), 0, breath);
  const A = formant(x, VOWEL.high[vowel]), B = formant(x, VOWEL.high[to]);
  for (let i = 0; i < x.length; i++) { const k2 = clamp(a[i] * 1.1 - 0.15, 0, 1); x[i] = (A[i] * (1 - k2) + B[i] * k2 * 0.9) * a[i]; }
  return [even([copy(x), copy(x)]), t0];
}

// ---------------------------------------------------------------- harmony
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
const Q = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], m7b5: [0, 3, 6, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], '7b9': [0, 4, 7, 10, 13], sus: [0, 5, 7], '7sus': [0, 5, 7, 10], add9: [0, 4, 7, 14], m6: [0, 3, 7, 9] };
export function chord(name, up = 0) {
  const [, root, q, bass] = /^([A-G][#b]?)([^/]*)(?:\/(.+))?$/.exec(name), r = PC[root];
  return { name, pcs: Q[q].map((x) => (r + x + up) % 12), bass: ((bass ? PC[bass] : r) + up) % 12 };
}
export const chords = (text, up = 0) => text.trim().split(/[\s|]+/).map((c) => chord(c, up));
// n neighbouring chord tones between lo and hi, as close as possible to `near`
export function voicing(ch, lo, hi, n, near = (lo + hi) / 2) {
  const all = []; for (let m = lo; m <= hi; m++) if (ch.pcs.includes(m % 12)) all.push(m);
  let best = all.slice(0, n), bd = 1e9;
  for (let i = 0; i + n <= all.length; i++) { const v = all.slice(i, i + n), d = Math.abs(v.reduce((a, b) => a + b, 0) / n - near); if (d < bd) { bd = d; best = v; } }
  return best;
}
export const low = (pc, from) => { let m = from; while (m % 12 !== pc) m++; return m; };
// how the game asks for chord tones: semitones above D, rising
export const tones = (ch) => [...new Set(ch.pcs.slice(0, 4).map((p) => (p + 10) % 12))].sort((a, b) => a - b);

// ---------------------------------------------------------------- the desk
const halls = new Map();
export class Piece {
  constructor(name, { bpm, beats = 3, bars, len, loop = true, tail = 5, seed = 1 }) {
    Object.assign(this, { name, bpm, beats, loop, tail, parts: new Map(), r: rng(seed) });
    this.beat = 60 / bpm; this.bar = this.beat * beats; this.len = len ?? bars * this.bar;
  }
  at(bar, beat = 0) { return bar * this.bar + beat * this.beat; }
  // lufs = how loud this part is while it plays. The desk measures and sets the fader
  part(name, stem, lufs, { send = 0.3, pan = 0, fx = null } = {}) { this.parts.set(name, { name, stem, lufs, send, pan, fx, b: [buf(this.len + this.tail), buf(this.len + this.tail)] }); return this; }
  put(name, st, t, g = 1, pan = 0, loose = 0.004) {
    const p = this.parts.get(name); if (!p) throw new Error(`no part ${name}`);
    t += this.r.pm(loose); if (t < 0) t = this.loop ? t + this.len : 0;
    const a = (clamp(pan + p.pan, -1, 1) + 1) * Math.PI / 4; add(p.b[0], st[0], t, g * Math.cos(a) * 1.414); add(p.b[1], st[1], t, g * Math.sin(a) * 1.414);
  }
  finish({ target = -17, chords: harmony = null, hall = { rt: 2.8, pre: 0.026, bright: 6200, high: 0.34, seed: 21, build: 0.035 }, q = 5, edge = 0.1, solo: only = null, glue = null } = {}) {
    const stems = {}, total = N(this.len + this.tail), key = JSON.stringify(hall); if (!halls.has(key)) halls.set(key, D.hall(hall));
    const lines = [];
    for (const p of this.parts.values()) {
      if (only && !only.includes(p.name)) continue;
      if (p.fx) p.fx(p.b);
      const m = active(p.b); if (m < -90) continue;
      const g = D.db(p.lufs - m); lines.push(`${p.name} ${(20 * Math.log10(g)).toFixed(1)}`);
      const s = stems[p.stem] ||= { dry: [new Float32Array(total), new Float32Array(total)], wet: [new Float32Array(total), new Float32Array(total)] };
      for (let c = 0; c < 2; c++) { add(s.dry[c], p.b[c], 0, g); add(s.wet[c], p.b[c], 0, g * p.send); }
      p.b = null;
    }
    const n = N(this.len), out = {}, mix = [new Float32Array(this.loop ? n : total), new Float32Array(this.loop ? n : total)];
    for (const [k, s] of Object.entries(stems)) {
      const w = D.convolve(s.wet, halls.get(key)); let st = s.dry.map((x, c) => { const y = new Float32Array(Math.max(w[c].length, x.length)); y.set(w[c]); add(y, x); return y; });
      if (this.loop) st = st.map((x) => { const y = x.slice(0, n); for (let i = n; i < x.length; i++) y[i % n] += x[i]; return y; });
      else st = st.map((x) => fade(x.slice(0, total), 0, 1.2));
      st.forEach((x) => hp(x, 32, 0.7)); if (glue) D.squash(st, glue);
      out[k] = st; st.forEach((x, c) => add(mix[c], x));
    }
    const g = D.db(target - integrated(mix)); let pk = 0; for (const c of mix) pk = Math.max(pk, D.peak(c) * g);
    console.log(this.name, this.len.toFixed(2) + 's', 'faders:', lines.join(', '), '| sum peak', pk.toFixed(2));
    const info = { stems: {}, bpm: this.bpm, beats: this.beats, len: this.len, edge: this.loop ? edge : 0, loop: this.loop, chords: harmony ? harmony.map(tones) : undefined };
    for (const [k, st] of Object.entries(out)) {
      for (const c of st) amp(c, g); D.limit(st, 0.92, 0.12, 0.004);
      const e = N(edge), final = this.loop ? st.map((x) => { const y = new Float32Array(n + 2 * e); y.set(x.subarray(n - e), 0); y.set(x, e); y.set(x.subarray(0, e), e + n); return y; }) : st;
      const file = `m_${this.name}${Object.keys(out).length > 1 ? '_' + k : ''}`; D.encode(file, final, q); info.stems[k] = file;
    }
    return info;
  }
}
const weigh = (c) => eq(hp(copy(c), 60, 0.6), 'high', 1700, 4);
function blocks(chs) { const w = N(0.4), h = N(0.1), xs = chs.map(weigh), out = []; for (let i = 0; i + w <= xs[0].length; i += h) { let e = 0; for (const x of xs) for (let k = i; k < i + w; k += 2) e += x[k] * x[k]; out.push(e * 2 / w); } return out; }
// loudness while it is playing: the louder half of the windows that are not silent
function active(chs) { const b = blocks(chs).filter((e) => e > 1e-9).sort((x, y) => y - x); if (!b.length) return -99; const top = b.slice(0, Math.max(1, Math.floor(b.filter((e) => e > b[0] * 0.02).length * 0.5))); return -0.69 + 10 * Math.log10(top.reduce((a, c) => a + c, 0) / top.length); }
export function integrated(chs) { const b = blocks(chs).filter((e) => e > 1e-7); if (!b.length) return -99; const mean = (l) => l.reduce((a, c) => a + c, 0) / l.length, gate = mean(b) * 0.1; return -0.69 + 10 * Math.log10(mean(b.filter((e) => e > gate))); }
