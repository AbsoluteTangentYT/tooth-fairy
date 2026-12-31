// The orchestra of ODONTIA: every instrument is built from oscillators, noise and filters.
// Notes are rendered offline (node) into circular buffers, so loops are seamless by construction.
export const SR = 48000;

// ---------- random ----------
let seed = 7;
export const setSeed = s => { seed = s | 0; };
export function rnd() {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
export const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) * 1.4142; };
export const mtof = m => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

// ---------- stem: a circular (or one-shot) stereo buffer with a reverb send ----------
export class Stem {
  constructor(seconds, circular = true) {
    this.len = Math.round(seconds * SR); this.circ = circular;
    this.L = new Float32Array(this.len); this.R = new Float32Array(this.len);
    this.sL = new Float32Array(this.len); this.sR = new Float32Array(this.len);
  }
  mix(n, at, gain, send) {
    const { len, L, R, sL, sR, circ } = this;
    let p = Math.round(at * SR), i = 0;
    if (circ) p = ((p % len) + len) % len; else if (p < 0) { i = -p; p = 0; }
    const s = gain * send;
    for (; i < n; i++, p++) {
      if (p >= len) { if (!circ) break; p = 0; }
      const l = TL[i], r = TR[i];
      L[p] += l * gain; R[p] += r * gain; sL[p] += l * s; sR[p] += r * s;
    }
  }
}

// scratch
const MAXN = SR * 24;
const TL = new Float32Array(MAXN), TR = new Float32Array(MAXN), TM = new Float32Array(MAXN);
let used = 0; const clear = n => { used = n; TL.fill(0, 0, n); TR.fill(0, 0, n); };

// ---------- filters ----------
export function biquad(type, f, q, dB = 0) {
  const w = TAU * Math.min(f, SR * 0.48) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (dB / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'hs') { const q2 = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * c + q2); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - q2); a0 = (A + 1) - (A - 1) * c + q2; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - q2; }
  else { const q2 = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * c + q2); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - q2); a0 = (A + 1) + (A - 1) * c + q2; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - q2; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
export function filt(x, n, co) {
  const [b0, b1, b2, a1, a2] = co; let z1 = 0, z2 = 0;
  for (let i = 0; i < n; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; x[i] = y; }
}
const eq = (n, ...cs) => { for (const c of cs) { filt(TL, n, c); filt(TR, n, c); } };
// level a note by its first n samples, and turn all of it down, release included
function rmsNorm(n, target) {
  let s = 0, c = 0; for (let i = 0; i < n; i += 3) { s += TL[i] * TL[i] + TR[i] * TR[i]; c += 2; }
  const g = target / Math.sqrt(s / Math.max(1, c) + 1e-12);
  for (let i = 0; i < used; i++) { TL[i] *= g; TR[i] *= g; }
}
function peakNorm(n, target) {
  let m = 1e-9; for (let i = 0; i < n; i++) { const a = Math.abs(TL[i]), b = Math.abs(TR[i]); if (a > m) m = a; if (b > m) m = b; }
  const g = target / m; for (let i = 0; i < n; i++) { TL[i] *= g; TR[i] *= g; }
}

// one bowed/blown player: polyBLEP saw, control-rate pitch, amp and brightness, into TL/TR
const CR = 32;
function sawPlayer(n, off, freq, amp, bright, pan, dst2pole = false) {
  let ph = rnd(), lp = 0, lp2 = 0;
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = Math.max(0, off); i < n; i += CR) {
    const t = (i - off) / SR, dt = freq(t) / SR, a0 = amp(t), a1 = amp(t + CR / SR), da = (a1 - a0) / CR;
    if (a0 < 1e-5 && a1 < 1e-5 && t > 0.1) { if (t > 0.3) break; }
    const k = 1 - Math.exp(-TAU * bright(t) / SR), m = Math.min(CR, n - i); let a = a0;
    for (let j = 0; j < m; j++) {
      ph += dt; if (ph >= 1) ph -= 1;
      let s = 2 * ph - 1;
      if (ph < dt) { const x = ph / dt; s -= x + x - x * x - 1; } else if (ph > 1 - dt) { const x = (ph - 1) / dt; s -= x * x + x + x + 1; }
      lp += k * (s - lp); let v = lp;
      if (dst2pole) { lp2 += k * (lp - lp2); v = lp2; }
      v *= a; a += da; TL[i + j] += v * gl; TR[i + j] += v * gr;
    }
  }
}
function noiseInto(n, off, amp, co, pan) {
  let z1 = 0, z2 = 0; const [b0, b1, b2, a1, a2] = co;
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = Math.max(0, off); i < n; i += CR) {
    const t = (i - off) / SR, a = amp(t), m = Math.min(CR, n - i);
    for (let j = 0; j < m; j++) { const v = rnd() * 2 - 1, y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; TL[i + j] += y * a * gl; TR[i + j] += y * a * gr; }
  }
}
const drift = (depth) => { const r1 = 0.3 + rnd() * 0.5, r2 = 0.9 + rnd() * 0.9, p1 = rnd() * TAU, p2 = rnd() * TAU; return t => depth * (Math.sin(TAU * r1 * t + p1) * 0.7 + Math.sin(TAU * r2 * t + p2) * 0.5); };

// ---------- STRINGS ----------
const SECT = {
  vln: { n: 7, pan: -0.45, w: 0.4, br: 3400, eq: [['hp', 190, 0.7], ['pk', 290, 1.6, 3], ['pk', 480, 1.8, 3], ['pk', 1250, 1.2, -3], ['pk', 2900, 1.1, 4], ['hs', 7000, 0.7, -5]] },
  vln2: { n: 6, pan: -0.15, w: 0.4, br: 3000, eq: [['hp', 180, 0.7], ['pk', 300, 1.6, 3], ['pk', 520, 1.8, 3], ['pk', 1300, 1.2, -3], ['pk', 2700, 1.1, 3], ['hs', 7000, 0.7, -5]] },
  vla: { n: 5, pan: 0.2, w: 0.35, br: 2300, eq: [['hp', 120, 0.7], ['pk', 230, 1.6, 3], ['pk', 380, 1.8, 2], ['pk', 1000, 1.2, -2], ['pk', 2300, 1.1, 3], ['hs', 6000, 0.7, -5]] },
  vc: { n: 5, pan: 0.45, w: 0.3, br: 2300, eq: [['hp', 58, 0.7], ['pk', 110, 1.4, 2], ['pk', 220, 1.6, 3], ['pk', 620, 1.4, -2], ['pk', 1900, 1.1, 4], ['hs', 5500, 0.7, -5]] },
  cb: { n: 4, pan: 0.35, w: 0.25, br: 1200, eq: [['hp', 34, 0.7], ['pk', 70, 1.2, 3], ['pk', 140, 1.4, 2], ['pk', 1100, 1.1, 3], ['hs', 4000, 0.7, -6]] },
};
// art: sus | leg | spic | marc | trem
export function strings(stem, sect, midi, at, dur, vel = 0.7, { art = 'sus', send = 0.35, gain = 1, n: np } = {}) {
  const S = SECT[sect], f0 = mtof(midi), short = art === 'spic' || art === 'marc';
  const tail = art === 'spic' ? 0.35 : art === 'marc' ? 0.5 : 0.7;
  const n = Math.min(MAXN, Math.ceil(((art === 'spic' ? 0.16 : dur) + tail) * SR)); clear(n);
  const cnt = np || S.n, br0 = (S.br * (0.45 + vel * 0.9) + f0 * 0.8);
  for (let i = 0; i < cnt; i++) {
    const det = gauss() * (short ? 5 : 7), off = Math.round(Math.abs(gauss()) * (short ? 0.006 : 0.018) * SR);
    const vr = 5 + rnd() * 1.4, vd = (short ? 0 : 9 + rnd() * 9), vp = rnd() * TAU, dr = drift(short ? 2 : 4), g = 0.85 + rnd() * 0.3;
    const pan = Math.max(-1, Math.min(1, S.pan + (i / Math.max(1, cnt - 1) - 0.5) * 2 * S.w));
    const freq = t => f0 * 2 ** ((det + dr(t) + vd * Math.min(1, Math.max(0, (t - 0.12) / 0.4)) * Math.sin(TAU * vr * t + vp)) / 1200);
    let amp, bright;
    if (art === 'spic') { const tau = 0.075 + 0.05 * rnd() + (midi < 55 ? 0.05 : 0); amp = t => g * Math.min(1, t / 0.007) * Math.exp(-Math.max(0, t - 0.03) / tau); bright = t => br0 * (0.7 + 1.6 * Math.exp(-t / 0.04)); }
    else if (art === 'marc') { const at0 = 0.012, h = dur * 0.8; amp = t => g * Math.min(1, t / at0) * (0.55 + 0.45 * Math.exp(-t / 0.12)) * (t < h ? 1 : Math.exp(-(t - h) / 0.09)); bright = t => br0 * (0.9 + 1.3 * Math.exp(-t / 0.07)); }
    else {
      const atk = art === 'leg' ? 0.07 : 0.14 + rnd() * 0.08, rel = art === 'leg' ? 0.09 : 0.18, tr = art === 'trem' ? 11.5 + rnd() * 3 : 0, tp = rnd() * TAU;
      amp = t => { let a = t < atk ? Math.sin(t / atk * Math.PI / 2) : 1; if (t > dur) a *= Math.exp(-(t - dur) / rel); a *= 0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, t / dur)); if (tr) a *= 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * tr * t + tp)); return a * g; };
      bright = t => br0 * (0.75 + 0.35 * Math.sin(Math.PI * Math.min(1, t / dur)));
    }
    sawPlayer(n, off, freq, amp, bright, pan);
    noiseInto(n, off, t => amp(t) * (short ? 0.10 * Math.exp(-t / 0.03) + 0.012 : 0.013), biquad('bp', Math.min(6500, 1800 + f0 * 2), 0.7), pan);
  }
  eq(n, ...S.eq.map(e => biquad(...e)));
  rmsNorm(Math.min(n, Math.ceil((short ? 0.12 : dur) * SR)), 0.10); stem.mix(n, at, vel * gain, send);
}

// ---------- CHOIR (glottal ensemble through moving formants) ----------
const VOW = {
  S: { a: [[800, 1150, 2900, 3900, 4950], [0, -6, -26, -20, -46]], e: [[350, 2000, 2800, 3600, 4950], [0, -17, -15, -36, -50]], i: [[270, 2140, 2950, 3900, 4950], [0, -12, -24, -26, -44]], o: [[450, 800, 2830, 3800, 4950], [0, -9, -22, -22, -48]], u: [[325, 700, 2700, 3800, 4950], [0, -14, -33, -38, -58]] },
  A: { a: [[800, 1150, 2800, 3500, 4950], [0, -4, -20, -32, -56]], e: [[400, 1600, 2700, 3300, 4950], [0, -18, -24, -32, -56]], i: [[350, 1700, 2700, 3700, 4950], [0, -18, -26, -34, -56]], o: [[450, 800, 2830, 3500, 4950], [0, -8, -16, -28, -52]], u: [[325, 700, 2530, 3500, 4950], [0, -12, -28, -38, -60]] },
  T: { a: [[650, 1080, 2650, 2900, 3250], [0, -6, -7, -8, -22]], e: [[400, 1700, 2600, 3200, 3580], [0, -13, -12, -14, -20]], i: [[290, 1870, 2800, 3250, 3540], [0, -15, -18, -20, -30]], o: [[400, 800, 2600, 2800, 3000], [0, -10, -12, -12, -26]], u: [[350, 600, 2700, 2900, 3300], [0, -16, -17, -14, -26]] },
  B: { a: [[600, 1040, 2250, 2450, 2750], [0, -7, -9, -9, -20]], e: [[400, 1620, 2400, 2800, 3100], [0, -12, -9, -12, -18]], i: [[250, 1750, 2600, 3050, 3340], [0, -22, -16, -22, -28]], o: [[400, 750, 2400, 2600, 2900], [0, -11, -21, -20, -40]], u: [[350, 600, 2400, 2675, 2950], [0, -16, -28, -26, -34]] },
};
const BW = [90, 110, 150, 170, 200];
const LIFT = [0, 3, 7, 8, 8];                          // the saw source already falls 6 dB per octave; give the upper formants back
const PARTPAN = { S: -0.4, A: 0.3, T: -0.2, B: 0.35 };
// syl like 'a', 'den', 'tes', 'lak', 'te', 'i': [consonant][vowel][coda]
export function choir(stem, part, midi, at, dur, vel = 0.7, { syl = 'a', to = null, art = 'sus', send = 0.6, gain = 1, singers = 3, groups = 3, breath = 0.03 } = {}) {
  const m = /^([^aeiou]*)([aeiou])(.*)$/.exec(syl), on = m[1], v = m[2], coda = m[3], f0 = mtof(midi), T = VOW[part];
  const v2 = to || v, stac = art === 'stac', rel = stac ? 0.07 : 0.22, atk = stac ? 0.022 : 0.13;
  const n = Math.min(MAXN, Math.ceil((dur + (stac ? 0.45 : 1.0)) * SR)); clear(n);
  const F = (vv, k) => k === 0 ? Math.max(T[vv][0][0], f0 * 1.02) : T[vv][0][k];
  for (let g = 0; g < groups; g++) {
    TM.fill(0, 0, n);
    const gp = groups > 1 ? g / (groups - 1) * 2 - 1 : 0, scale = 1 + gauss() * 0.03;
    for (let s = 0; s < singers; s++) {
      const det = gauss() * 9, off = Math.round(Math.abs(gauss()) * (stac ? 0.007 : 0.03) * SR), vr = 4.9 + rnd() * 1.2, vd = stac ? 10 : 18 + rnd() * 16, vp = rnd() * TAU, dr = drift(5), sg = 0.8 + rnd() * 0.4;
      let ph = rnd(), lp = 0; const k = 1 - Math.exp(-TAU * Math.min(9000, (2400 + f0 * 2) * (0.35 + vel * 1.15)) / SR);
      for (let i = off; i < n; i += CR) {
        const t = (i - off) / SR;
        const env = x => { let a = x < atk ? x / atk : 1; if (stac) a *= 0.7 + 0.3 * Math.exp(-x / 0.1); else a *= 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, x / dur)); if (x > dur) a *= Math.exp(-(x - dur) / rel); return a * sg; };
        const a0 = env(t), a1 = env(t + CR / SR), da = (a1 - a0) / CR;
        const scoop = stac ? -40 * Math.exp(-t / 0.03) : -25 * Math.exp(-t / 0.06);
        const dt = f0 * 2 ** ((det + dr(t) + scoop + vd * Math.min(1, Math.max(0, t - 0.15) / 0.5) * Math.sin(TAU * vr * t + vp)) / 1200) / SR;
        let a = a0; const e = Math.min(CR, n - i);
        for (let j = 0; j < e; j++) {
          ph += dt; if (ph >= 1) ph -= 1; let y = 2 * ph - 1;
          if (ph < dt) { const x = ph / dt; y -= x + x - x * x - 1; } else if (ph > 1 - dt) { const x = (ph - 1) / dt; y -= x * x + x + x + 1; }
          lp += k * (y - lp); TM[i + j] += (lp + (rnd() * 2 - 1) * breath) * a; a += da;
        }
      }
    }
    // five parallel formants, vowel can morph v -> v2 across the note; 'l','n','m','d' start with a closed mouth
    const close = /[lnmdr]/.test(on) ? 0.055 : 0.0, pan = Math.max(-1, Math.min(1, PARTPAN[part] + gp * 0.45));
    const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
    for (let q = 0; q < 5; q++) {
      const fa = F(v, q) * scale, fb = F(v2, q) * scale, ga = 10 ** ((T[v][1][q] + LIFT[q]) / 20), gb = 10 ** ((T[v2][1][q] + LIFT[q]) / 20), bw = BW[q] * (part === 'S' || part === 'A' ? 1.25 : 1.1);
      let z1 = 0, z2 = 0;
      for (let i = 0; i < n; i += 64) {
        const t = i / SR, x = Math.min(1, t / Math.max(0.05, dur)), mo = v === v2 ? 0 : x * x * (3 - 2 * x), c0 = close ? Math.min(1, t / close) : 1;
        const f = (fa + (fb - fa) * mo) * (q === 0 ? 0.45 + 0.55 * c0 : q === 1 ? 0.8 + 0.2 * c0 : 1), G = (ga + (gb - ga) * mo) * (q ? c0 : 0.5 + 0.5 * c0);
        const w = TAU * f / SR, al = Math.sin(w) / (2 * f / bw), a0 = 1 / (1 + al), b0 = al * a0 * G, a1 = -2 * Math.cos(w) * a0, a2 = (1 - al) * a0, e = Math.min(64, n - i);
        for (let j = 0; j < e; j++) { const u = TM[i + j], y = b0 * u + z1; z1 = -a1 * y + z2; z2 = -b0 * u - a2 * y; TL[i + j] += y * gl; TR[i + j] += y * gr; }
      }
    }
  }
  rmsNorm(Math.min(n, Math.ceil((stac ? Math.min(dur, 0.2) : dur) * SR)), 0.10);
  // consonants are breath and tongue: shaped noise bursts
  const burst = (f, q, t0, len, g) => { const co = biquad('bp', f, q); for (const p of [-0.4, 0, 0.4]) noiseInto(Math.min(n, Math.ceil((t0 + len * 6) * SR)), Math.round((t0 + rnd() * 0.006) * SR), t => g * Math.min(1, t / 0.003) * Math.exp(-t / len), co, p); };
  if (/t/.test(on)) burst(4600, 1, 0, 0.014, 0.35); if (/d/.test(on)) burst(3300, 1, 0, 0.009, 0.22); if (/[kc]/.test(on)) burst(1900, 1.6, 0, 0.016, 0.4);
  if (/s/.test(on)) burst(6800, 1.2, 0, 0.045, 0.22); if (/p/.test(on)) burst(900, 0.8, 0, 0.01, 0.3);
  if (/s/.test(coda)) burst(6800, 1.2, dur * 0.92, 0.05, 0.2); if (/[ktc]/.test(coda)) burst(2600, 1, dur, 0.012, 0.25);
  stem.mix(n, at - (on ? 0.012 : 0), vel * gain, send);
}

// ---------- BRASS ----------
const BR = {
  hn: { n: 4, pan: -0.3, k: 5.2, eq: [['pk', 420, 1.1, 4], ['pk', 1100, 1, -2], ['hs', 4000, 0.7, -8]] },
  tbn: { n: 3, pan: 0.35, k: 9, eq: [['pk', 520, 1.1, 3], ['pk', 1300, 1.1, 3], ['hs', 6000, 0.7, -5]] },
  tpt: { n: 3, pan: 0.1, k: 8, eq: [['hp', 180, 0.7], ['pk', 1200, 1, 4], ['pk', 2500, 1.2, 2], ['hs', 8000, 0.7, -4]] },
  tuba: { n: 2, pan: 0.2, k: 4.5, eq: [['pk', 230, 1, 3], ['hs', 2500, 0.7, -6]] },
};
export function brass(stem, type, midi, at, dur, vel = 0.7, { art = 'sus', send = 0.4, gain = 1 } = {}) {
  const B = BR[type], f0 = mtof(midi), stac = art === 'stac', n = Math.min(MAXN, Math.ceil((dur + 0.6) * SR)); clear(n);
  for (let i = 0; i < B.n; i++) {
    const det = gauss() * 5, off = Math.round(Math.abs(gauss()) * 0.01 * SR), dr = drift(3), g = 0.85 + rnd() * 0.3, vr = 4.8 + rnd(), vp = rnd() * TAU, atk = stac ? 0.022 : 0.05 + 0.04 * (1 - vel);
    const env = t => { let a = Math.min(1, t / atk); a *= stac ? 0.6 + 0.4 * Math.exp(-t / 0.09) : 0.82 + 0.18 * Math.exp(-t / 0.18) + 0.12 * Math.min(1, t / dur); if (t > dur) a *= Math.exp(-(t - dur) / 0.07); return a; };
    sawPlayer(n, off, t => f0 * 2 ** ((det + dr(t) - 45 * Math.exp(-t / 0.025) + 5 * Math.min(1, t) * Math.sin(TAU * vr * t + vp)) / 1200), t => g * env(t), t => f0 * (0.9 + B.k * (env(t) ** 1.7) * (0.25 + vel * 0.95)), Math.max(-1, Math.min(1, B.pan + (i / (B.n - 1) - 0.5) * 0.4)), true);
  }
  eq(n, ...B.eq.map(e => biquad(...e)));
  rmsNorm(Math.min(n, Math.ceil(dur * SR)), 0.10);
  if (vel > 0.75) for (let i = 0; i < n; i++) { TL[i] = Math.tanh(TL[i] * 4) / 3.6; TR[i] = Math.tanh(TR[i] * 4) / 3.6; }
  stem.mix(n, at, vel * gain, send);
}

// ---------- PIPE ORGAN ----------
export function organ(stem, midi, at, dur, vel = 0.7, { send = 0.6, gain = 1, bright = 0.6 } = {}) {
  const f0 = mtof(midi), n = Math.min(MAXN, Math.ceil((dur + 0.25) * SR)); clear(n);
  const ranks = [[0.5, 0.5], [1, 1], [1.003, 0.6], [2, 0.7], [3, 0.3 * bright], [4, 0.45 * bright], [6, 0.25 * bright], [8, 0.28 * bright], [12, 0.12 * bright], [16, 0.09 * bright]];
  for (const [r, g] of ranks) {
    const f = f0 * r; if (f > 9000) continue; const ph = rnd() * TAU, ph2 = rnd() * TAU, p = (rnd() - 0.5) * 0.9, gl = Math.cos((p + 1) * Math.PI / 4) * g, gr = Math.sin((p + 1) * Math.PI / 4) * g, w = TAU * f * (1 + gauss() * 0.0007) / SR, sp = 0.012 + 0.03 / Math.sqrt(r);
    for (let i = 0; i < n; i++) { const t = i / SR, a = Math.min(1, t / sp) * (t > dur ? Math.exp(-(t - dur) / 0.04) : 1); const s = Math.sin(w * i + ph) + 0.33 * Math.sin(2 * w * i + ph2) + 0.16 * Math.sin(3 * w * i); TL[i] += s * a * gl; TR[i] += s * a * gr; }
  }
  noiseInto(n, 0, t => 0.25 * Math.exp(-t / 0.02), biquad('bp', Math.min(7000, f0 * 5), 1), 0);
  rmsNorm(Math.min(n, Math.ceil(dur * SR)), 0.10); stem.mix(n, at, vel * gain, send);
}

// ---------- struck and plucked ----------
function modes(n, list, pan = 0, w = 0.3) {
  for (const [f, a, d] of list) {
    if (f > 16000) continue; const ph = rnd() * 0.5, p = Math.max(-1, Math.min(1, pan + (rnd() - 0.5) * 2 * w)), gl = Math.cos((p + 1) * Math.PI / 4) * a, gr = Math.sin((p + 1) * Math.PI / 4) * a;
    const c = 2 * Math.cos(TAU * f / SR), dec = Math.exp(-6.91 / (d * SR)); // two-pole resonator
    let y1 = Math.sin(ph), y2 = Math.sin(ph - TAU * f / SR), e = 1; const m = Math.min(n, Math.ceil(d * 1.25 * SR));
    for (let i = 0; i < m; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; e *= dec; const v = y * e; TL[i] += v * gl; TR[i] += v * gr; }
  }
}
export function musicbox(stem, midi, at, vel = 0.7, { send = 0.45, gain = 1, pan = 0, worn = 0 } = {}) {
  const f = mtof(midi) * 2 ** (gauss() * (3 + worn * 14) / 1200), n = Math.ceil(2.6 * SR); clear(n);
  const d = 2.1 * Math.min(1.3, Math.sqrt(700 / f));
  modes(n, [[f, 1, d], [f * 1.0016, 0.35, d * 0.8], [f * 2.003, 0.22, d * 0.5], [f * 3.02, 0.09, d * 0.3], [f * 5.41, 0.16 * vel, 0.18], [f * 6.27, 0.2 * vel, 0.35], [f * 9.1, 0.05 * vel, 0.08]], pan, 0.25);
  noiseInto(2400, 0, t => 0.12 * Math.exp(-t / 0.002), biquad('bp', 5200, 1.2), pan);
  peakNorm(n, 0.35); stem.mix(n, at, vel * gain, send);
}
export function bell(stem, midi, at, vel = 0.7, { send = 0.5, gain = 1, pan = 0, len = 5 } = {}) {
  const f = mtof(midi), n = Math.ceil(len * SR); clear(n);
  modes(n, [[f * 0.5, 0.55, len], [f, 0.8, len * 0.75], [f * 1.002, 0.4, len * 0.7], [f * 1.19, 0.6, len * 0.55], [f * 1.5, 0.35, len * 0.42], [f * 2, 0.75, len * 0.5], [f * 2.51, 0.3, len * 0.3], [f * 2.66, 0.25, len * 0.28], [f * 3.01, 0.28, len * 0.22], [f * 4.03, 0.22, len * 0.16], [f * 5.43, 0.14, len * 0.1], [f * 6.8, 0.1, len * 0.06]], pan, 0.4);
  noiseInto(4800, 0, t => 0.3 * Math.exp(-t / 0.004), biquad('bp', 3000, 0.8), pan);
  peakNorm(n, 0.5); stem.mix(n, at, vel * gain, send);
}
export function timpani(stem, midi, at, vel = 0.8, { send = 0.45, gain = 1, len = 1.6 } = {}) {
  const f = mtof(midi), n = Math.ceil(len * 1.2 * SR); clear(n);
  modes(n, [[f, 1, len], [f * 1.504, 0.65, len * 0.75], [f * 1.99, 0.4, len * 0.55], [f * 2.44, 0.25, len * 0.4], [f * 2.89, 0.16, len * 0.3], [f * 0.86, 0.3, 0.2], [f * 3.4, 0.1 * vel, 0.2]], 0.1, 0.2);
  noiseInto(9600, 0, t => 0.9 * vel * Math.exp(-t / 0.012), biquad('lp', 900 + 1600 * vel, 0.7), 0.1);
  peakNorm(n, 0.6); stem.mix(n, at, vel * gain, send);
}
export function taiko(stem, at, vel = 0.8, { size = 1, send = 0.4, gain = 1, pan = 0 } = {}) {
  const n = Math.ceil(1.1 * SR); clear(n); const f = 62 / size * (1 + gauss() * 0.01), gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  let ph = 0; const tau = 0.2 * size;
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * f * (1 + 1.3 * vel * Math.exp(-t / 0.022)) / SR; const s = (Math.sin(ph) + 0.35 * Math.sin(ph * 1.59 + 1) * Math.exp(-t / 0.09) + 0.2 * Math.sin(ph * 2.3) * Math.exp(-t / 0.05)) * Math.exp(-t / tau) * Math.min(1, t / 0.0015); TL[i] += s * gl; TR[i] += s * gr; }
  noiseInto(9600, 0, t => (0.5 + vel) * Math.exp(-t / 0.011), biquad('bp', 1100 / size + 700 * vel, 0.6), pan);
  noiseInto(14400, 0, t => 0.25 * Math.exp(-t / 0.05), biquad('lp', 420, 0.7), pan);
  for (let i = 0; i < n; i++) { TL[i] = Math.tanh(TL[i] * 1.6); TR[i] = Math.tanh(TR[i] * 1.6); }
  peakNorm(n, 0.7); stem.mix(n, at, vel * gain, send);
}
export function snare(stem, at, vel = 0.6, { send = 0.35, gain = 1, pan = -0.1 } = {}) {
  const n = Math.ceil(0.4 * SR); clear(n);
  modes(n, [[185, 0.6, 0.16], [330, 0.4, 0.1], [510, 0.2, 0.07]], pan, 0.1);
  noiseInto(n, 0, t => 0.8 * Math.exp(-t / (0.05 + vel * 0.04)), biquad('hp', 1800, 0.6), pan); noiseInto(n, 0, t => 0.4 * Math.exp(-t / 0.03), biquad('bp', 900, 0.7), pan);
  peakNorm(n, 0.45); stem.mix(n, at, vel * gain, send);
}
// dentist's tray: steel on steel
export function clink(stem, at, vel = 0.5, { f = 1900, send = 0.4, gain = 1, pan = 0.3 } = {}) {
  const n = Math.ceil(0.9 * SR); clear(n); const j = () => 1 + gauss() * 0.01;
  modes(n, [[f * j(), 1, 0.35], [f * 1.51 * j(), 0.7, 0.5], [f * 2.32 * j(), 0.6, 0.3], [f * 3.17 * j(), 0.5, 0.22], [f * 4.12 * j(), 0.35, 0.15], [f * 5.6 * j(), 0.2, 0.1]], pan, 0.3);
  noiseInto(1500, 0, t => 0.5 * Math.exp(-t / 0.0015), biquad('hp', 5000, 0.7), pan); peakNorm(n, 0.35); stem.mix(n, at, vel * gain, send);
}
export function cymbal(stem, at, vel = 0.7, { len = 3, swell = 0, send = 0.4, gain = 1, pan = 0 } = {}) {
  const n = Math.ceil((len + swell) * SR); clear(n);
  const env = t => t < swell ? (t / swell) ** 2.5 : Math.exp(-(t - swell) / (len * 0.22));
  noiseInto(n, 0, t => env(t) * 0.7, biquad('hp', 5200, 0.6), pan - 0.35); noiseInto(n, 0, t => env(t) * 0.7, biquad('hp', 6100, 0.6), pan + 0.35);
  noiseInto(n, 0, t => env(t) * 0.6, biquad('bp', 2700, 0.5), pan);
  for (let k = 0; k < 34; k++) { const f = 420 * 2 ** (rnd() * 4.3), a = 0.05 * (0.5 + rnd()), w = TAU * f / SR, p = rnd() * TAU, pp = rnd() * 2 - 1, gl = Math.cos((pp + 1) * Math.PI / 4), gr = Math.sin((pp + 1) * Math.PI / 4); for (let i = 0; i < n; i += 1) { const s = Math.sin(w * i + p) * a * (i % 64 ? env.v : (env.v = env(i / SR))); TL[i] += s * gl; TR[i] += s * gr; } }
  peakNorm(n, 0.4); stem.mix(n, at, vel * gain, send);
}
// Karplus-Strong double string: harpsichord / harp
export function pluck(stem, midi, at, dur, vel = 0.7, { harp = false, send = 0.35, gain = 1, pan = 0 } = {}) {
  const n = Math.ceil(Math.min(3, dur + (harp ? 1.6 : 0.25)) * SR); clear(n);
  for (const [cents, p, oct] of harp ? [[0, pan, 1]] : [[-3, pan - 0.25, 1], [3, pan + 0.25, 1], [1, pan, 2]]) {
    const f = mtof(midi) * oct * 2 ** (cents / 1200), P = SR / f - 0.5, N = Math.floor(P), fr = P - N, D = new Float32Array(N + 2); let lp = 0; const br = harp ? 0.25 : 0.85;
    for (let i = 0; i <= N; i++) { lp += br * ((rnd() * 2 - 1) - lp); D[i] = lp; }
    const L = N + 1, pos = Math.floor(N * 0.13); const c = new Float32Array(L); for (let i = 0; i < L; i++) c[i] = D[i] - 0.8 * D[(i + pos) % L];
    let w = 0, prev = 0; const t60 = harp ? 3.2 * Math.sqrt(220 / f) : 2.2 * Math.sqrt(300 / f), fb = 10 ** (-3 / (f * t60)), damp = harp ? 0.5 : 0.22;
    const gl = Math.cos((Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4) * (oct === 2 ? 0.45 : 1), gr = Math.sin((Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4) * (oct === 2 ? 0.45 : 1), end = dur * SR;
    for (let i = 0; i < n; i++) { const r = (w + 1) % L, x = c[w] * (1 - 0) , y2 = c[r]; const v = x * (1 - fr) + y2 * fr; const o = (v * (1 - damp * 0.5) + prev * damp * 0.5) * fb * (!harp && i > end ? 0.985 : 1); prev = v; c[w] = o; w = r; TL[i] += v * gl; TR[i] += v * gr; }
  }
  if (!harp) eq(n, biquad('hp', 140, 0.7), biquad('pk', 2600, 0.8, 3));
  peakNorm(n, harp ? 0.4 : 0.35); stem.mix(n, at, vel * gain, send);
}
// drill: the dentist's own riser
export function drill(stem, at, dur, vel = 0.5, { f0 = 300, f1 = 2400, send = 0.5, gain = 1 } = {}) {
  const n = Math.min(MAXN, Math.ceil((dur + 0.4) * SR)); clear(n);
  for (const [r, p, g] of [[1, -0.5, 1], [1.011, 0.5, 1], [2.003, 0, 0.5]]) sawPlayer(n, 0, t => { const x = Math.min(1, t / dur); return r * f0 * (f1 / f0) ** (x * x * (3 - 2 * x)) * (1 + 0.006 * Math.sin(TAU * 23 * t)) * (t > dur ? Math.exp(-(t - dur) * 3) : 1); }, t => g * (Math.min(1, t / dur) ** 1.8) * (t > dur ? Math.exp(-(t - dur) / 0.1) : 1), t => 1200 + 5000 * Math.min(1, t / dur), p);
  noiseInto(n, 0, t => 0.5 * (Math.min(1, t / dur) ** 2) * (t > dur ? Math.exp(-(t - dur) / 0.1) : 1), biquad('bp', 3400, 0.8), 0);
  rmsNorm(n, 0.10); stem.mix(n, at, vel * gain, send);
}
export function sub(stem, midi, at, dur, vel = 0.6, { send = 0.1, gain = 1, atk = 0.02 } = {}) {
  const f = mtof(midi), n = Math.min(MAXN, Math.ceil((dur + 0.3) * SR)); clear(n);
  for (let i = 0; i < n; i++) { const t = i / SR, a = Math.min(1, t / atk) * (t > dur ? Math.exp(-(t - dur) / 0.08) : 1); const s = (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * 2 * f * t) + 0.1 * Math.sin(TAU * 3 * f * t)) * a * 0.14; TL[i] = s; TR[i] = s; }
  stem.mix(n, at, vel * gain, send);
}

// ---------- hall reverb: decaying noise, darker as it dies ----------
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(TAU * i / n); sn[i] = (inv ? 1 : -1) * Math.sin(TAU * i / n); }
  for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, st = n / s; for (let i = 0; i < n; i += s) for (let k = 0, a = i, b = i + h; k < h; k++, a++, b++) { const c = cs[k * st], q = sn[k * st], xr = re[b] * c - im[b] * q, xi = re[b] * q + im[b] * c; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export function makeIR(sec = 3.4) {
  const n = Math.round(sec * SR), out = [new Float32Array(n), new Float32Array(n)], T = [3.3, 2.9, 1.9, 0.9], fc = [350, 2000, 6000], pre = Math.round(0.022 * SR);
  for (const h of out) {
    const lp = [0, 0, 0], k = fc.map(f => 1 - Math.exp(-TAU * f / SR)); let e = 0;
    for (let i = pre; i < n; i++) { const t = (i - pre) / SR, w = gauss(); let r = w, s = 0; for (let b = 0; b < 3; b++) { lp[b] += k[b] * (r - lp[b]); s += lp[b] * 10 ** (-3 * t / T[b]) * (b === 0 ? 0.75 : 1); r -= lp[b]; } s += r * 10 ** (-3 * t / T[3]) * 0.7; s *= Math.min(1, 0.25 + t / 0.05) * Math.min(1, (n - i) / 4800); h[i] = s; }
    for (let q = 0; q < 14; q++) h[Math.round((0.009 + rnd() * 0.07) * SR)] += (rnd() < 0.5 ? -1 : 1) * (0.9 - q * 0.04) * 3;
    for (let i = 0; i < n; i++) e += h[i] * h[i]; e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) h[i] *= e;
  }
  return out;
}
export function finish(stem, ir, wet = 1) {
  const L = stem.len, m = ir[0].length; let N = 1; while (N < L + m) N <<= 1;
  const re = new Float64Array(N), im = new Float64Array(N), hr = new Float64Array(N), hi = new Float64Array(N);
  re.set(stem.sL); im.set(stem.sR); hr.set(ir[0]); hi.set(ir[1]); fft(re, im); fft(hr, hi);
  const yr = new Float64Array(N), yi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const j = (N - k) % N;
    const xlr = (re[k] + re[j]) / 2, xli = (im[k] - im[j]) / 2, xrr = (im[k] + im[j]) / 2, xri = (re[j] - re[k]) / 2;
    const hlr = (hr[k] + hr[j]) / 2, hli = (hi[k] - hi[j]) / 2, hrr = (hi[k] + hi[j]) / 2, hri = (hr[j] - hr[k]) / 2;
    const ar = xlr * hlr - xli * hli, ai = xlr * hli + xli * hlr, br = xrr * hrr - xri * hri, bi = xrr * hri + xri * hrr;
    yr[k] = ar - bi; yi[k] = ai + br;
  }
  fft(yr, yi, true);
  for (let i = 0; i < N; i++) { let p = i; if (p >= L) { if (!stem.circ) break; p %= L; } stem.L[p] += yr[i] * wet; stem.R[p] += yi[i] * wet; }
  // DC / rumble cleanup (run twice around the loop so the filter state is periodic too)
  for (const x of [stem.L, stem.R]) { let a = 0, b = 0; const r = 1 - TAU * 24 / SR; for (let pass = 0; pass < (stem.circ ? 2 : 1); pass++) { const src = pass || !stem.circ ? x : x.slice(); for (let i = 0; i < src.length; i++) { const v = src[i]; b = r * (b + v - a); a = v; if (pass || !stem.circ) x[i] = b; } } }
  return stem;
}
export function stats(stem) {
  let p = 0, s = 0; for (let i = 0; i < stem.len; i++) { const l = Math.abs(stem.L[i]), r = Math.abs(stem.R[i]); if (l > p) p = l; if (r > p) p = r; s += l * l + r * r; }
  return { peak: +(20 * Math.log10(p + 1e-9)).toFixed(1), rms: +(10 * Math.log10(s / 2 / stem.len + 1e-12)).toFixed(1) };
}
