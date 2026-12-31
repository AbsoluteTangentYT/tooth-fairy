// Small synthesis kit used by the render scripts next to it. Plain arrays, 48 kHz, no libraries.
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const SR = 48000, TAU = Math.PI * 2;
export const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/audio');
export const TMP = process.env.TMPDIR ? process.env.TMPDIR.replace(/^\/([a-z])\//, '$1:/') : path.resolve('.');
mkdirSync(OUT, { recursive: true });
export const N = (s) => Math.max(1, Math.round(s * SR));
export const db = (d) => 10 ** (d / 20);
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed = 1) {
  let a = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.pm = (x = 1) => (f() * 2 - 1) * x;
  f.in = (a0, b0) => a0 + (b0 - a0) * f();
  f.pick = (l) => l[Math.floor(f() * l.length)];
  return f;
}

// ---------------------------------------------------------------- buffers
export const buf = (s) => new Float32Array(N(s));
export const white = (s, r) => { const b = buf(s); for (let i = 0; i < b.length; i++) b[i] = r() * 2 - 1; return b; };
export function pink(s, r) {
  const b = buf(s); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < b.length; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    b[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return b;
}
// piecewise envelope: [[time, value, curve]], curve >0 = fast start, <0 = slow start, 0 = straight
export function env(s, pts) {
  const b = buf(s); let k = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    while (k < pts.length - 2 && t >= pts[k + 1][0]) k++;
    const [t0, v0] = pts[k], [t1, v1, c = 0] = pts[Math.min(k + 1, pts.length - 1)];
    let x = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 1;
    if (c) x = (1 - Math.exp(-c * x)) / (1 - Math.exp(-c));
    b[i] = v0 + (v1 - v0) * x;
  }
  return b;
}
export const decay = (s, tau, att = 0.0005) => { const b = buf(s); for (let i = 0; i < b.length; i++) { const t = i / SR; b[i] = Math.min(1, t / att) * Math.exp(-t / tau); } return b; };
// a bell-shaped swell, peak at p (0..1), k = how pointed
export const swell = (s, p = 0.5, k = 2) => { const b = buf(s), n = b.length; for (let i = 0; i < n; i++) { const x = i / n; const u = x < p ? x / p : (1 - x) / (1 - p); b[i] = Math.sin(u * Math.PI / 2) ** (2 * k); } return b; };
export const mul = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) a[i] *= b[i]; for (let i = n; i < a.length; i++) a[i] = 0; return a; };
export const amp = (a, g) => { for (let i = 0; i < a.length; i++) a[i] *= g; return a; };
export const add = (dst, src, at = 0, g = 1) => { const o = Math.round(at * SR), n = Math.min(src.length, dst.length - o); for (let i = Math.max(0, -o); i < n; i++) dst[o + i] += src[i] * g; return dst; };
export const copy = (a) => Float32Array.from(a);
export const rev = (a) => Float32Array.from(a).reverse();
export const peak = (a) => { let m = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } return m; };
export const norm = (a, p = 1) => { const m = peak(a); return m > 1e-9 ? amp(a, p / m) : a; };
export const drive = (a, g = 2) => { const k = 1 / Math.tanh(g); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * g) * k; return a; };
export function fade(a, inS = 0.002, outS = 0.01) {
  const ni = Math.min(a.length, N(inS)), no = Math.min(a.length, N(outS));
  if (inS > 0) for (let i = 0; i < ni; i++) a[i] *= i / ni;
  if (outS > 0) for (let i = 0; i < no; i++) a[a.length - 1 - i] *= i / no;
  return a;
}
export function resample(a, rate) {
  const n = Math.floor(a.length / rate), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * rate, k = Math.floor(x), f = x - k;
    const p0 = a[k - 1] || 0, p1 = a[k] || 0, p2 = a[k + 1] || 0, p3 = a[k + 2] || 0;
    b[i] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  }
  return b;
}

// ---------------------------------------------------------------- filters
// state variable filter (trapezoidal), cutoff may be a number, an array or f(i)
export function svf(x, type, fc, q = 0.707, out = x) {
  let s1 = 0, s2 = 0, g = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0;
  const arr = typeof fc === 'object', fn = typeof fc === 'function', qa = typeof q === 'object';
  const set = (f) => { g = Math.tan(Math.PI * clamp(f, 5, SR * 0.47) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; };
  if (qa) k = 1 / q[0];
  if (!arr && !fn) set(fc);
  const m = type === 'lp' ? 0 : type === 'bp' ? 1 : type === 'hp' ? 2 : 3;
  for (let i = 0; i < x.length; i++) {
    if ((arr || fn) && (i & 15) === 0) { if (qa) k = 1 / q[Math.min(i, q.length - 1)]; set(arr ? fc[Math.min(i, fc.length - 1)] : fc(i)); }
    const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    out[i] = m === 0 ? v2 : m === 1 ? v1 * k : m === 2 ? x[i] - k * v1 - v2 : x[i] - k * v1;
  }
  return out;
}
export const lp = (x, f, q) => svf(x, 'lp', f, q);
export const hp = (x, f, q) => svf(x, 'hp', f, q);
export const bp = (x, f, q = 1) => svf(x, 'bp', f, q);
// peaking / shelving equaliser
export function eq(x, type, f, gain, q = 0.8) {
  const A = 10 ** (gain / 40), w = TAU * f / SR, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q), sA = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0, a1, a2;
  if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else if (type === 'low') { b0 = A * (A + 1 - (A - 1) * cs + sA); b1 = 2 * A * (A - 1 - (A + 1) * cs); b2 = A * (A + 1 - (A - 1) * cs - sA); a0 = A + 1 + (A - 1) * cs + sA; a1 = -2 * (A - 1 + (A + 1) * cs); a2 = A + 1 + (A - 1) * cs - sA; }
  else { b0 = A * (A + 1 + (A - 1) * cs + sA); b1 = -2 * A * (A - 1 + (A + 1) * cs); b2 = A * (A + 1 + (A - 1) * cs - sA); a0 = A + 1 - (A - 1) * cs + sA; a1 = 2 * (A - 1 - (A + 1) * cs); a2 = A + 1 - (A - 1) * cs - sA; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}

// ---------------------------------------------------------------- sources
// struck things: sum of ringing partials [freq, amp, t60, phase?]
export function modal(s, modes, att = 0) {
  const b = buf(s), n = b.length;
  for (const [f, a, t60, ph = 0] of modes) {
    if (f > SR * 0.46 || f < 10) continue;
    const r = Math.exp(-6.9078 / (t60 * SR)), w = TAU * f / SR, c = 2 * r * Math.cos(w), r2 = r * r;
    let y1 = Math.sin(ph - w) * a / r, y2 = Math.sin(ph - 2 * w) * a / r2;
    const end = Math.min(n, Math.ceil(t60 * 1.25 * SR));
    for (let i = 0; i < end; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; b[i] += y; }
  }
  if (att > 0) { const k = N(att); for (let i = 0; i < k && i < n; i++) b[i] *= i / k; }
  return b;
}
// falling sine, the body of every blow
export function thump(s, f0, f1, tauF, tauA, drv = 0, att = 0.001) {
  const b = buf(s); let ph = 0;
  for (let i = 0; i < b.length; i++) { const t = i / SR; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / tauF)) / SR; b[i] = Math.sin(ph) * Math.exp(-t / tauA) * Math.min(1, t / att); }
  if (drv) drive(b, drv);
  return fade(b, 0, Math.min(0.02, s / 4));
}
const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
export function saw(s, f, ph = 0) {
  const b = buf(s), arr = typeof f !== 'number'; let p = ph;
  for (let i = 0; i < b.length; i++) { const d = (arr ? f[i] : f) / SR; p += d; if (p >= 1) p -= 1; b[i] = 2 * p - 1 - blep(p, d); }
  return b;
}
export function pulse(s, f, w = 0.5, ph = 0) {
  const b = buf(s), arr = typeof f !== 'number'; let p = ph;
  for (let i = 0; i < b.length; i++) { const d = (arr ? f[i] : f) / SR; p += d; if (p >= 1) p -= 1; b[i] = (p < w ? 1 : -1) + blep(p, d) - blep((p + 1 - w) % 1, d); }
  return b;
}
export function sine(s, f, ph = 0) { const b = buf(s), arr = typeof f !== 'number'; let p = ph; for (let i = 0; i < b.length; i++) { p += TAU * (arr ? f[i] : f) / SR; b[i] = Math.sin(p); } return b; }
// slow random curve between -1 and 1, hz = how fast it wanders
export function wander(s, hz, r) {
  const b = buf(s), step = SR / hz; let a = r.pm(), c = r.pm(), k = 0;
  for (let i = 0; i < b.length; i++) { if ((i - k * step) / step >= 1) { k++; a = c; c = r.pm(); } const u = clamp((i - k * step) / step, 0, 1), m = u * u * (3 - 2 * u); b[i] = a + (c - a) * m; }
  return b;
}

// ---------------------------------------------------------------- space
const tables = new Map();
function table(n) {
  if (!tables.has(n)) {
    const c = new Float64Array(n / 2), s = new Float64Array(n / 2), r = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(TAU * i / n); s[i] = -Math.sin(TAU * i / n); }
    for (let i = 0; i < n; i++) { let x = i, y = 0; for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1; } r[i] = y >>> 0; }
    tables.set(n, { c, s, r });
  }
  return tables.get(n);
}
export function fft(re, im) {
  const n = re.length, { c, s, r } = table(n);
  for (let i = 0; i < n; i++) { const j = r[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, st = n / len;
    for (let i = 0; i < n; i += len) for (let j = 0, k = 0; j < h; j++, k += st) {
      const a = i + j, b = a + h, xr = re[b] * c[k] - im[b] * s[k], xi = re[b] * s[k] + im[b] * c[k];
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}
// both channels at once: left travels as the real part, right as the imaginary part
export function convolve([L, R], [hL, hR], tail = true) {
  const m = hL.length; let n = 1 << 12;
  if (L.length + m <= 1 << 18) { while (n < L.length + m) n <<= 1; } else { n = 1 << 15; while (n < m * 3) n <<= 1; }
  const hop = n - m, total = L.length + (tail ? m : 0), oL = new Float32Array(total), oR = new Float32Array(total);
  const Hr = new Float64Array(n), Hi = new Float64Array(n); Hr.set(hL); Hi.set(hR); fft(Hr, Hi);
  const re = new Float64Array(n), im = new Float64Array(n), g = 1 / n;
  for (let o = 0; o < L.length; o += hop) {
    re.fill(0); im.fill(0);
    re.set(L.subarray(o, Math.min(L.length, o + hop))); im.set(R.subarray(o, Math.min(R.length, o + hop)));
    fft(re, im);
    for (let k = 0; k <= n / 2; k++) {
      const j = (n - k) % n;
      const xlr = (re[k] + re[j]) / 2, xli = (im[k] - im[j]) / 2, xrr = (im[k] + im[j]) / 2, xri = (re[j] - re[k]) / 2;
      const hlr = (Hr[k] + Hr[j]) / 2, hli = (Hi[k] - Hi[j]) / 2, hrr = (Hi[k] + Hi[j]) / 2, hri = (Hr[j] - Hr[k]) / 2;
      const ylr = xlr * hlr - xli * hli, yli = xlr * hli + xli * hlr, yrr = xrr * hrr - xri * hri, yri = xrr * hri + xri * hrr;
      re[j] = ylr + yri; im[j] = yrr - yli; re[k] = ylr - yri; im[k] = yli + yrr;
    }
    for (let i = 0; i < n; i++) im[i] = -im[i];   // inverse through conjugation
    fft(re, im);
    const e = Math.min(n, total - o);
    for (let i = 0; i < e; i++) { oL[o + i] += re[i] * g; oR[o + i] -= im[i] * g; }
  }
  return [oL, oR];
}
// a hall: early reflections, then noise that loses its highs while it dies. rt = seconds to -60 dB
export function hall({ rt = 2.4, pre = 0.02, low = 1.15, high = 0.35, bright = 7000, early = 0.5, seed = 5, build = 0.03 } = {}) {
  const r = rng(seed), s = rt * 1.05 + pre, out = [];
  for (let ch = 0; ch < 2; ch++) {
    const bands = [[0, 250, rt * low], [250, 2000, rt], [2000, bright, rt * lerp(high, 1, 0.35)], [bright, 16000, rt * high]];
    const h = buf(s);
    for (const [a, b, t] of bands) {
      const x = white(s, r); if (a) hp(hp(x, a, 0.6), a, 0.9); if (b < 16000) lp(lp(x, b, 0.6), b, 0.9);
      const g = b > 10000 ? 0.35 : a >= 2000 ? 0.7 : 1;
      for (let i = 0; i < x.length; i++) { const tt = i / SR - pre; if (tt > 0) h[i] += x[i] * g * Math.exp(-6.9 * tt / t) * (1 - Math.exp(-tt / build)); }
    }
    let e = 0; for (let i = 0; i < h.length; i++) e += h[i] * h[i];
    amp(h, 1 / Math.sqrt(e));
    for (let k = 0; k < 14; k++) { const t = pre * 0.5 + 0.004 + r() ** 1.4 * 0.085, i = N(t); h[i] += (r() > 0.5 ? 1 : -1) * early * 0.28 * Math.exp(-t * 14); }
    out.push(h);
  }
  return out;
}
export const mono2 = (x, pan = 0) => { const a = (pan + 1) * Math.PI / 4; return [amp(copy(x), Math.cos(a) * 1.414), amp(copy(x), Math.sin(a) * 1.414)]; };
export function reverb(st, ir, wet = 0.3, dry = 1) { const w = convolve(st, ir); for (let c = 0; c < 2; c++) for (let i = 0; i < w[c].length; i++) w[c][i] = w[c][i] * wet + (i < st[c].length ? st[c][i] * dry : 0); return w; }

// ---------------------------------------------------------------- level
export function limit(chs, ceil = 0.95, rel = 0.08, look = 0.003) {
  const n = chs[0].length, L = N(look), k = Math.exp(-1 / (rel * SR)); let g = 1;
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (const c of chs) m = Math.max(m, Math.abs(c[i])); need[i] = m > ceil ? ceil / m : 1; }
  // smallest gain within the look-ahead window (monotonic queue)
  const q = new Int32Array(n + L + 2); let h = 0, t = 0; const att = 1 - Math.exp(-3 / L);
  const push = (j) => { while (t > h && need[q[t - 1]] >= need[j]) t--; q[t++] = j; };
  for (let z = 0; z < Math.min(L, n); z++) push(z);
  for (let i = 0; i < n; i++) {
    if (i + L < n) push(i + L);
    while (h < t - 1 && q[h] < i) h++;
    const goal = need[q[h]];
    g = goal < g ? g + (goal - g) * att : goal + (g - goal) * k;
    for (const c of chs) { c[i] *= g; const v = c[i]; if (v > ceil) c[i] = ceil; else if (v < -ceil) c[i] = -ceil; }
  }
  return chs;
}
// glue: soft-knee compressor on both channels together
export function squash(chs, { thr = -18, ratio = 3, att = 0.01, rel = 0.15, gain = 0, knee = 6 } = {}) {
  const n = chs[0].length, ka = Math.exp(-1 / (att * SR)), kr = Math.exp(-1 / (rel * SR)); let e = 0;
  for (let i = 0; i < n; i++) {
    let m = 0; for (const c of chs) m = Math.max(m, Math.abs(c[i]));
    e = m > e ? m + (e - m) * ka : m + (e - m) * kr;
    const d = 20 * Math.log10(e + 1e-7) - thr;
    const over = d < -knee / 2 ? 0 : d > knee / 2 ? d : (d + knee / 2) ** 2 / (2 * knee);
    const g = 10 ** ((over * (1 / ratio - 1) + gain) / 20);
    for (const c of chs) c[i] *= g;
  }
  return chs;
}
// loudness of the loudest 60 ms, roughly how the ear weighs it
export function loud(chs) {
  const w = N(0.06); let best = 0; const xs = chs.map((c) => eq(hp(copy(c), 90, 0.7), 'high', 2200, 4));
  const n = xs[0].length; let e = 0;
  for (let i = 0; i < n; i++) { for (const x of xs) { e += x[i] * x[i]; if (i >= w) e -= x[i - w] * x[i - w]; } if (e > best) best = e; }
  return 10 * Math.log10(best / w / xs.length + 1e-12);
}
export function level(chs, target = -14, ceil = 0.93) { const g = db(target - loud(chs)); for (const c of chs) amp(c, g); return limit(chs, ceil, 0.05); }
export function trimEnd(chs, floor = 0.0004, tail = 0.02) { let e = 0; for (const c of chs) for (let i = c.length - 1; i > e; i--) if (Math.abs(c[i]) > floor) { e = i; break; } const n = Math.min(chs[0].length, e + N(tail)); return chs.map((c) => fade(c.slice(0, n), 0, Math.min(0.03, n / SR / 4))); }

// ---------------------------------------------------------------- files
export function wav(file, chs) {
  const n = chs[0].length, c = chs.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) { b.writeInt16LE(Math.round(clamp(chs[k][i], -1, 1) * 32767), o); o += 2; }
  writeFileSync(file, b);
}
export function encode(name, chs, q = 5) {
  const w = path.join(TMP, `${name}.wav`); wav(w, chs);
  for (const [ext, args] of [['ogg', ['-c:a', 'libvorbis', '-q:a', String(q)]], ['mp3', ['-c:a', 'libmp3lame', '-b:a', q >= 5 ? '160k' : '128k']]]) {
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-map_metadata', '-1', ...args, path.join(OUT, `${name}.${ext}`)]);
    if (r.status !== 0) console.error(String(r.stderr));
  }
  return w;
}
