// Every pose Odontia takes, clip by clip, on the clock of bossMoves.js: [seconds, {what changes}, ease].
// Each key keeps everything the key before it set. The blade is aimed as an angle around her (az, + = her left),
// an elevation (el) or, with ht = 1, the height its point should pass at (th). Angles are degrees, lengths metres.

export const IDLE_POSE = {
  hx: 0, hy: 0, hz: 0, spin: 0, pitch: 3, yaw: -6, roll: 0,          // hips
  sp: 1, sy: -6, sr: 0, hp: 3, hw: 4, hr: 0, look: 1,                 // spine, head, how much she looks at you
  az: -52, el: 64, r: 0.78, tw: 8, gs: 0.62, gx: -0.12, gy: -0.98, gz: 0, gfollow: 0, ht: 0, th: 1.05, lh: -0.75, rg: 1, lg: 0,
  rx: -0.6, ry: -0.6, rz: 0.5, rb: 0, lx: 0.6, ly: -0.62, lz: 0.62, lb: 0,       // free hands, from between her shoulders
  pl: 1, plo: 0.2, plr: 0, wsp: 0.6, wfl: 0.26, wup: 0.2, wrate: 0,   // pliers, wings: spread, beat, lift
  kneel: 0, tuck: 0, mask: 0, glow: 0, dust: 0, drop: 0, lift: 0, calm: 1, shake: 0,
};
export const CH = Object.keys(IDLE_POSE);
export const NCH = CH.length;
export const IX = Object.fromEntries(CH.map((k, i) => [k, i]));
export const IDLE = Float32Array.from(CH.map(k => IDLE_POSE[k]));
const REST = { ...IDLE_POSE };

// one flat sweep between two angles; dir +1 = right to left
const coil = (d, deep = 1) => ({ lg: 1, pl: 0, lh: d > 0 ? 0.75 : 0.72, gs: -0.55, r: 0.62, gx: 0, gy: -0.35, tw: d > 0 ? 0 : 180, calm: 0, sy: -44 * d * deep, yaw: -20 * d * deep, hw: 34 * d * deep, hr: -9 * d, sp: 8, pitch: 5, hy: -0.24, hz: -0.22, roll: 4 * d, wsp: 0.86, wup: 0.42, wfl: 0.05, ht: 0 });
const cut = (d, h) => ({ az: h.to, ht: 1, th: 1.05, sy: 42 * d, yaw: 24 * d, hw: -30 * d, hr: 6 * d, sp: 15, pitch: 15, hy: -0.52, hz: 0.42, roll: -5 * d, wsp: 0.35, wup: 0.05 });
const mid = (d, h) => ({ az: (h.from + h.to) / 2, ht: 1, th: 1.0, sy: 2 * d, yaw: 2 * d, hw: 0, sp: 17, pitch: 18, hy: -0.55, hz: 0.4, r: 0.86, roll: 0, wsp: 0.55 });
const sweep = (d, h, back = 42) => [
  [h.t0 - 0.12, { az: h.from - back * d }, 'l'],
  [h.t0, { az: h.from, ht: 0.8, th: 1.3 }, 'i'],
  [(h.t0 + h.t1) / 2, mid(d, h), 'l'],
  [h.t1, cut(d, h), 'l'],
];

export const CLIPS = {
  idle: () => [[1, REST]],

  sweepR: m => { const h = m.hits[0]; return [
    [h.t0 * 0.6, { ...coil(1), az: h.from - 26, el: 9 }, 'io'],
    ...sweep(1, h),
    [h.t1 + 0.24, { az: h.to + 34, ht: 0.3, el: 4, sy: 54, yaw: 28, hy: -0.4, hz: 0.3 }, 'oo'],
    [h.t1 + 0.42, { az: h.to + 30, el: 12, ht: 0, hy: -0.3 }, 'io'],
    [m.dur, REST, 'io']]; },

  sweepL: m => { const h = m.hits[0]; return [
    [h.t0 * 0.6, { ...coil(-1), az: h.from + 24, el: 8 }, 'io'],
    ...sweep(-1, h),
    [h.t1 + 0.24, { az: h.to - 34, ht: 0.3, el: 4, sy: -54, yaw: -28, hy: -0.4, hz: 0.3 }, 'oo'],
    [h.t1 + 0.4, { az: h.to - 30, el: 14, ht: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  overhead: m => { const h = m.hits[0], s = m.stuck; return [
    [h.t0 * 0.5, { lg: 1, pl: 0, lh: -0.7, gs: 0, calm: 0, az: 0, el: 96, r: 0.62, gx: 0, gy: 0.1, tw: 90, sp: -14, pitch: -6, hy: 0.25, wsp: 0.9, wup: 0.5, sy: 0, yaw: 0, hw: 0, tuck: 0.3 }, 'io'],
    [h.t0 - 0.14, { el: 138, r: 0.7, gy: 0.3, sp: -30, pitch: -12, hy: 0.55, hp: 20, wsp: 1, wup: 0.7, tuck: 0.7, hz: -0.3 }, 'o'],
    [h.t0, { el: 118, sp: -14, hy: 0.4, gy: 0.3 }, 'i'],
    [h.t0 + 0.07, { el: 30, sp: 14, pitch: 14, gy: 0, r: 0.95, hy: -0.1, hz: 0.4, wsp: 0.5, wup: 0.1, tuck: 0.1 }, 'l'],
    [h.t1, { el: -24, ht: 1, th: -0.32, sp: 34, pitch: 30, gy: -0.3, r: 1.0, hy: -0.72, hz: 0.62, hp: -14, wsp: 0.25, wup: -0.1, kneel: 0.3 }, 'o'],
    [s[0] + 0.12, { hy: -0.8, sp: 38, shake: 0.3 }, 'o'],
    [lerp(s[0], s[1], 0.45), { sp: 22, pitch: 20, hy: -0.6, hz: 0.3, shake: 0.6 }, 'io'],
    [lerp(s[0], s[1], 0.65), { sp: 34, pitch: 28, hy: -0.72, hz: 0.5 }, 'io'],
    [s[1], { sp: 8, pitch: 10, hy: -0.4, hz: 0.05, shake: 1, th: -0.1 }, 'io'],
    [s[1] + 0.12, { ht: 0, el: 34, sp: -12, pitch: -2, hy: 0, shake: 0, kneel: 0 }, 'oo'],
    [m.dur, REST, 'io']]; },

  hook: m => { const h = m.hits[0]; return [
    [0.7, { ...coil(-1, 0.8), az: h.from + 6, el: 3, gs: -0.3, hr: 16, hw: -34, hy: -0.1, wsp: 0.95, wup: 0.5, sp: 2 }, 'io'],
    [1.3, { az: h.from + 14, el: 5, hr: 24, sy: 40, hy: -0.14, mask: 0.12 }, 'l'],
    [h.t0, { az: h.from, ht: 0.8, th: 1.2, hr: 6, mask: 0 }, 'i'],
    [(h.t0 + h.t1) / 2, { ...mid(-1, h), r: 0.95 }, 'l'],
    [h.t1, { ...cut(-1, h), r: 0.55, hz: 0 }, 'o'],
    [h.t1 + 0.25, { az: h.to - 26, ht: 0.4, el: 0, sy: -50, r: 0.6 }, 'oo'],
    [m.dur - 0.25, { ht: 0, el: 30 }, 'io'],
    [m.dur, REST, 'io']]; },

  thrust: m => { const h = m.hits[0]; return [
    [h.t0 * 0.55, { lg: 1, pl: 0, lh: 0.85, gs: -0.1, calm: 0, az: 3, el: -3, r: -0.5, gx: -0.5, gy: -0.75, gz: 0.1, tw: 90, sy: -34, yaw: -24, hw: 38, sp: 12, pitch: 8, hy: -0.55, hz: -0.35, wsp: 0.4, wup: 0.3, tuck: 0.3 }, 'io'],
    [h.t0 - 0.08, { r: -0.62, hy: -0.68, hz: -0.5, sy: -40, wsp: 0.2 }, 'l'],
    [h.t0 + 0.1, { r: 0.95, gx: -0.2, gs: -0.75, ht: 1, th: 1.75, az: 0, sy: 26, yaw: 10, hw: -14, sp: 26, pitch: 30, hz: 0.7, hy: -0.5, wsp: 0.75, wup: -0.1, wfl: 0.5, tuck: 0 }, 'oo'],
    [h.t1 + 0.12, { hz: 0.75, pitch: 26 }, 'l'],
    [h.t1 + 0.42, { r: 0.7, ht: 0.5, el: 10, sp: 10, pitch: 8, hz: 0.2, hy: -0.3 }, 'io'],
    [m.dur, REST, 'io']]; },

  spin: m => { const a = m.hits[0], b = m.hits[1]; return [
    [a.t0 * 0.75, { ...coil(1, 1.15), az: -128, el: 6, lift: 0, wsp: 0.3, wup: 0.1, hy: -0.4, spin: -24 }, 'io'],
    [a.t0, { az: -120, ht: 0.9, th: 1.0, spin: 0, hy: -0.35, gs: -0.6 }, 'i'],
    [a.t1, { spin: 360, ht: 1, th: 1.0, sy: -20, hw: 10, sp: 10, lift: 0.8, wsp: 0.15, r: 0.85, pitch: 6 }, 'l'],
    [b.t0, { spin: 360, th: 0.95 }, 'l'],
    [b.t1, { spin: 720, gs: -0.8, lift: 1, hy: -0.25 }, 'l'],
    [b.t1 + 0.3, { spin: 760, lift: 0.2, az: -100, ht: 0.4, el: -4, sr: 8 }, 'oo'],
    [m.dur - 0.2, { spin: 720, ht: 0, el: 40, lift: 0, sr: -4, hr: 14 }, 'io'],
    [m.dur, { ...REST, spin: 720 }, 'io']]; },

  swat: m => { const h = m.hits[0]; return [
    [h.t0 - 0.06, { lx: 1.15, ly: -0.1, lz: -0.35, sy: 40, yaw: 16, hw: -30, sp: 4, hy: -0.2, pl: 1, plo: 0.1, calm: 0, wsp: 0.75 }, 'io'],
    [(h.t0 + h.t1) / 2, { lx: 0.62, ly: -0.95, lz: 1.15, sy: -4, yaw: 0, hw: 0, sp: 26, pitch: 16, hy: -0.75 }, 'i'],
    [h.t1, { lx: -0.45, ly: -0.85, lz: 1.0, sy: -36, yaw: -14, hw: 24 }, 'l'],
    [h.t1 + 0.18, { lx: -0.6, ly: -0.6, lz: 0.75, hy: -0.4, sp: 12 }, 'oo'],
    [m.dur, REST, 'io']]; },

  snatch: m => { const h = m.hits[0], c = [0.35, 0.6]; return [
    [0.3, { pl: 1.15, plo: 1, lx: 0.95, ly: -0.05, lz: -0.2, sy: 30, yaw: 14, hw: -26, sp: -4, hy: 0.05, az: -96, el: 20, tw: 0, wsp: 0.95, wup: 0.5, calm: 0 }, 'io'],
    [c[0] + 0.05, { plo: 0 }, 'ii'], [c[0] + 0.16, { plo: 1 }, 'o'], [c[1] + 0.02, { plo: 0 }, 'ii'], [c[1] + 0.14, { plo: 1.2 }, 'o'],
    [h.t0 - 0.07, { lx: 1.0, lz: -0.45, sy: 42, hy: -0.35, hz: -0.35, mask: 0.3 }, 'io'],
    [h.t0 + 0.08, { lx: 0.12, ly: -0.62, lz: 1.45, sy: -34, yaw: -10, hw: 26, sp: 30, pitch: 30, hy: -0.85, hz: 0.75, wsp: 0.35, wup: -0.1 }, 'oo'],
    [h.t1 - 0.05, { hy: -0.95 }, 'l'],
    [h.t1, { plo: 0 }, 'ii'],
    [h.t1 + 0.35, { sp: 22, pitch: 18, hy: -0.6, mask: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  snatchHit: m => [
    [0.6, { pl: 1.15, plo: 0.22, lx: 0.3, ly: 0.02, lz: 1.35, sy: 8, yaw: 4, sp: -6, pitch: -4, hy: 0.1, hz: -0.1, hw: 0, hp: -4, look: 0, az: -92, el: 26, wsp: 1, wup: 0.5, calm: 0.3, mask: 0.25 }, 'io'],
    [1.2, { hr: 22, hp: 4, lz: 1.2, mask: 0.55 }, 'io'],
    [m.takeAt - 0.12, { hr: -14, mask: 0.95, glow: 0.7, shake: 0.4 }, 'io'],
    [m.takeAt + 0.06, { lx: 0.95, ly: 0.12, lz: 1.0, sy: 30, plo: 0.05, shake: 0, hr: 0 }, 'oo'],
    [m.releaseAt - 0.08, { lx: 0.7, lz: 0.5, sy: 36, mask: 0.4, glow: 0.2 }, 'io'],
    [m.releaseAt + 0.06, { lx: 0.2, ly: -0.2, lz: 1.45, sy: -20, sp: 20, pitch: 12, plo: 1 }, 'oo'],
    [m.dur - 0.2, { lx: 0.4, ly: 0.1, lz: 0.8, sy: 4, sp: -4, pitch: 0, plo: 0.05, mask: 0, glow: 0, hp: -10, look: 0.4 }, 'io'],
    [m.dur, REST, 'io']],

  flurry: m => { const [a, b, c, d, e] = m.hits, s = m.stuck; return [
    [a.t0 * 0.6, { ...coil(1), az: a.from - 26, el: 9, glow: 0.3 }, 'io'],
    [a.t0, { az: a.from, ht: 0.9, th: 1.2 }, 'i'], [(a.t0 + a.t1) / 2, mid(1, a), 'l'], [a.t1, cut(1, a), 'l'],
    [a.t1 + 0.12, { az: a.to + 30, tw: 90, hz: 0.1, th: 1.7 }, 'oo'], [b.t0, { az: b.from, tw: 180, th: 1.2 }, 'i'], [(b.t0 + b.t1) / 2, mid(-1, b), 'l'], [b.t1, cut(-1, b), 'l'],
    [b.t1 + 0.12, { az: b.to - 30, tw: 90, hz: 0.1, th: 1.7 }, 'oo'], [c.t0, { az: c.from, tw: 0, th: 1.2 }, 'i'], [(c.t0 + c.t1) / 2, mid(1, c), 'l'], [c.t1, cut(1, c), 'l'],
    [c.t1 + 0.12, { az: c.to + 30, tw: 90, hz: 0.1, th: 1.7 }, 'oo'], [d.t0, { az: d.from, tw: 180, th: 1.2 }, 'i'], [(d.t0 + d.t1) / 2, mid(-1, d), 'l'], [d.t1, cut(-1, d), 'l'],
    [d.t1 + 0.34, { ht: 0, az: 0, el: 112, tw: 90, lh: -0.7, gs: 0, r: 0.66, gy: 0.2, sp: -18, pitch: -8, hy: 0.4, sy: 0, yaw: 0, hw: 0, hr: 0, roll: 0, wsp: 1, wup: 0.6, tuck: 0.6, hz: -0.2 }, 'io'],
    [e.t0 - 0.1, { el: 140, sp: -30, hy: 0.7, glow: 0.8, wup: 0.75 }, 'o'],
    [e.t0 + 0.04, { el: 60, sp: 4, hy: 0.2, gy: 0.1 }, 'i'],
    [e.t1, { el: -24, ht: 1, th: -0.32, sp: 34, pitch: 30, gy: -0.3, r: 1, hy: -0.75, hz: 0.65, hp: -14, wsp: 0.25, wup: -0.1, tuck: 0, kneel: 0.3, glow: 0.2 }, 'o'],
    [lerp(s[0], s[1], 0.35), { shake: 0.5, sp: 26, pitch: 22, hz: 0.35 }, 'io'],
    [lerp(s[0], s[1], 0.65), { sp: 34, pitch: 28, hz: 0.5 }, 'io'],
    [s[1], { sp: 8, pitch: 10, hy: -0.4, hz: 0, shake: 1, glow: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  coinFan: m => { const c = m.cast; return [
    [0.25, { pl: 0, lx: 0.12, ly: -0.42, lz: 0.62, lb: -30, sy: 16, yaw: 8, hp: 14, look: 0.5, calm: 0.3, wsp: 0.45 }, 'io'],
    [c - 0.12, { lx: 0.5, ly: -0.75, lz: -0.1, sy: 44, yaw: 16, hw: -26, hy: -0.25, sp: 6, look: 1, lb: 10, hp: 0 }, 'io'],
    [c, { lx: 0.55, ly: -0.55, lz: 1.2, sy: 0, yaw: 0, hw: 0, sp: 14, pitch: 10 }, 'i'],
    [c + 0.14, { lx: 0.2, ly: 0.25, lz: 1.3, sy: -32, yaw: -12, hw: 22, lb: -30, wsp: 0.9, wup: 0.4 }, 'oo'],
    [c + 0.4, { lx: 0.3, ly: 0.05, lz: 1.2 }, 'io'],
    [m.dur, REST, 'io']]; },

  gust: m => { const c = m.cast; return [
    [c * 0.55, { calm: 0, wsp: 0.05, wup: 0.75, wfl: 0, az: -100, el: 10, gy: -1.1, sp: -12, pitch: -6, hy: 0.35, hz: -0.25, pl: 0, lx: 0.85, ly: -0.3, lz: -0.2, lb: 20, hp: -8, tuck: 0.35 }, 'io'],
    [c - 0.1, { wsp: -0.1, wup: 0.95, sp: -22, hy: 0.55, hz: -0.4 }, 'o'],
    [c + 0.05, { wsp: 1.5, wup: 0.1, sp: 18, pitch: 16, hy: 0, hz: 0.5, lx: 0.95, ly: -0.2, lz: 0.9, hp: 0, tuck: 0, glow: 0.5 }, 'oo'],
    [c + 0.35, { wsp: 1.62, wup: -0.1, glow: 0.2 }, 'o'],
    [m.dur - 0.2, { wsp: 0.8, wup: 0.2, sp: 4, pitch: 4, hz: 0.1, glow: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  floss: m => { const c = m.cast, k = m.cut; return [
    [c, { calm: 0, pl: 0, rg: 0, rx: -0.95, ry: 0.62, rz: 0.55, lx: 0.95, ly: 0.62, lz: 0.55, rb: -35, lb: -35, sp: -10, hy: 0.55, hp: 10, wsp: 1, wup: 0.6, tuck: 0.4, drop: 0, az: -120, el: 78, gx: -0.75, gy: -1.1, gz: -0.9, r: 0.2, glow: 0.4 }, 'io'],
    [k - 0.2, { rx: -1.02, ry: 0.72, lx: 1.02, ly: 0.72, shake: 0.7, sp: -16, hy: 0.7, glow: 0.8 }, 'l'],
    [k, { rx: -0.95, ry: 0.7, lx: 0.95, ly: 0.7 }, 'l'],
    [k + 0.12, { rx: -1.2, ry: -0.75, rz: 0.15, lx: 1.2, ly: -0.75, lz: 0.15, rb: 10, lb: 10, sp: 26, pitch: 14, hy: -0.35, shake: 0, wsp: 0.4, wup: 0, hp: -10, tuck: 0 }, 'oo'],
    [k + 0.45, { sp: 20, glow: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  toothfall: m => { const c = m.cast; return [
    [c * 0.6, { calm: 0, pl: 0, az: -20, el: 84, r: 0.9, gy: 0.05, gs: 0.2, gx: -0.3, lx: 0.95, ly: -0.1, lz: 0.4, lb: -30, sp: -14, hp: -22, look: 0.2, hy: 0.45, wsp: 1.05, wup: 0.6, tuck: 0.3, glow: 0.5 }, 'io'],
    [c - 0.1, { gy: 0.2, hy: 0.6, sp: -20, glow: 0.9 }, 'o'],
    [c, { gy: -1.6, hy: -0.2, sp: 10, gs: 0.5, wsp: 0.7 }, 'ii'],
    [c + 0.2, { gy: -1.5, hy: -0.1, shake: 0.4 }, 'oo'],
    [m.dur - 0.5, { lx: 0.9, ly: 0.35, lz: 0.5, hp: -16, sp: -6, shake: 0, glow: 0.6, wsp: 1 }, 'io'],
    [m.dur, REST, 'io']]; },

  dive: m => { const [h0, h1] = m.hover, f = m.fall, s = m.stuck; return [
    [m.rise.t0, { calm: 0, lg: 1, pl: 0, lh: -0.7, gs: 0.3, hy: -0.95, pitch: 14, sp: 24, kneel: 0.6, wsp: 0.5, wup: 0.95, az: -40, el: 40, gx: 0, gy: -0.5, tw: 60 }, 'io'],
    [m.rise.t0 + 0.2, { hy: 0.3, kneel: 0, tuck: 0.1, sp: -8, pitch: 0, wsp: 1.1, wup: -0.6, az: 0, el: 60, tw: 90 }, 'oo'],
    [h0, { el: -70, gy: 0.1, r: 0.5, gz: 0.35, sp: 6, wup: 0.9, wsp: 1.05, wfl: 0.7, wrate: 9, tuck: 0.8 }, 'io'],
    [h1 - 0.25, { el: -84, gy: 0.35, sp: 14, hp: 24, tuck: 1, glow: 0.7 }, 'io'],
    [f.t0, { gy: 0.55, sp: -14, wup: 1.15, wsp: 0.9, wfl: 0, wrate: 0 }, 'o'],
    [f.t0 + 0.1, { gy: 0.2, wsp: 0.02, wup: 0.7, sp: 12, tuck: 0.3, lift: 1 }, 'io'],
    [f.t1, { gy: 0, el: -78, gz: 0.45 }, 'l'],
    [f.t1 + 0.07, { hy: -1.25, kneel: 1, tuck: 0, sp: 32, pitch: 16, gy: -0.1, ht: 1, th: -0.4, r: 0.9, el: -60, gz: 0.2, lift: 0, wsp: 0.7, wup: 0.3, hp: 6, glow: 0.2, gs: 0.9 }, 'oo'],
    [lerp(s[0], s[1], 0.3), { shake: 0.4, sp: 28, wsp: 0.4, wup: 0 }, 'io'],
    [lerp(s[0], s[1], 0.6), { sp: 14, hy: -1.1, shake: 0.7 }, 'io'],
    [lerp(s[0], s[1], 0.8), { sp: 26, hy: -1.2 }, 'io'],
    [s[1], { sp: 0, hy: -0.7, kneel: 0.5, shake: 1, glow: 0 }, 'io'],
    [m.dur, REST, 'io']]; },

  backhop: m => [
    [0.1, { hy: -0.3, sp: 10, wsp: 0.75, wup: 0.7, calm: 0.2 }, 'o'],
    [0.32, { hy: 0.5, pitch: 26, sp: -10, hp: -10, wsp: 1.3, wup: -0.35, tuck: 0.5, hz: 0.3 }, 'oo'],
    [0.62, { hy: 0, pitch: -4, sp: 4, wsp: 0.8, wup: 0.2, tuck: 0, hz: 0 }, 'io'],
    [m.dur, REST, 'io']],
  sidestepL: m => [[0.12, { roll: -20, sr: -6, hy: 0.12, wsp: 0.95, wup: 0.6, calm: 0.2 }, 'o'], [0.4, { roll: -14, wsp: 0.4, wup: -0.1, hy: 0.2, tuck: 0.4 }, 'oo'], [m.dur, REST, 'io']],
  sidestepR: m => [[0.12, { roll: 20, sr: 6, hy: 0.12, wsp: 0.95, wup: 0.6, calm: 0.2 }, 'o'], [0.4, { roll: 14, wsp: 0.4, wup: -0.1, hy: 0.2, tuck: 0.4 }, 'oo'], [m.dur, REST, 'io']],

  collect: m => { const k = m.takeAt; return [
    [k * 0.55, { calm: 0.2, hy: -1.25, kneel: 1, sp: 30, pitch: 26, hz: 0.1, lx: 0.4, ly: -0.8, lz: 1.0, pl: 1, plo: 0.8, az: -72, el: 58, gy: -0.6, wsp: 0.12, wup: -0.35, wfl: 0.08, hp: 16, look: 0, tw: 0 }, 'io'],
    [k - 0.08, { sp: 44, pitch: 34, lx: 0.3, ly: -1.05, lz: 1.05, hp: 6 }, 'io'],
    [k, { plo: 0.08 }, 'ii'],
    [k + 0.55, { sp: 4, pitch: 6, hy: -0.85, kneel: 0.75, lx: 0.32, ly: 0.35, lz: 0.95, hp: -20, hr: 14, mask: 0.15, wsp: 0.5, wup: 0.2 }, 'io'],
    [m.dur - 0.25, { hr: -10, mask: 0.2 }, 'io'],
    [m.dur, REST, 'io']]; },

  taunt: () => [
    [0.35, { lx: 0.42, ly: 0.1, lz: 0.68, pl: 1, plo: 1, hr: 18, sy: 12, hw: -6, wsp: 0.8, wup: 0.4 }, 'io'],
    [0.5, { plo: 0 }, 'ii'], [0.68, { plo: 1, hr: 20 }, 'o'], [0.82, { plo: 0 }, 'ii'], [1.0, { plo: 1, hr: -16 }, 'o'], [1.14, { plo: 0, mask: 0.2 }, 'ii'],
    [1.5, { hr: -20, plo: 0.5 }, 'io'], [2.0, REST, 'io']],

  parried: m => [
    [0.1, { calm: 0, lg: 0, pl: 0, az: -150, el: 46, gs: 0.1, r: 0.95, gy: -0.1, sy: -46, sp: -24, pitch: -16, hz: -0.55, hy: 0.05, hp: -14, lx: 1.15, ly: 0.1, lz: 0.2, lb: -30, wsp: 1.15, wup: 0.7, shake: 0.6, tw: 0 }, 'oo'],
    [0.4, { az: -162, el: 30, sp: -18, hz: -0.75, sr: -10, lx: 1.05, ly: -0.2, shake: 0.2 }, 'o'],
    [0.85, { az: -130, el: 14, sp: 12, pitch: 8, hy: -0.35, sr: 6, wsp: 0.5, wup: 0.1, lx: 0.8, ly: -0.6, lz: 0.6, shake: 0 }, 'io'],
    [m.dur, REST, 'io']],

  stagger: m => [
    [0.14, { calm: 0, lg: 0, pl: 0, sp: -26, pitch: -10, hz: -0.4, az: -120, el: 60, hp: -20, lx: 1.1, ly: 0.1, lz: 0, wsp: 1.1, wup: 0.8, look: 0, shake: 0.6 }, 'oo'],
    [m.kneelAt, { hy: -1.42, kneel: 1, sp: 40, pitch: 30, hz: 0.1, az: -34, el: 66, r: 0.72, gs: 0.9, gy: -0.05, gx: -0.1, gz: 0.45, tw: 0, lx: 0.55, ly: -1.15, lz: 0.55, hp: 24, hr: 10, wsp: 0.05, wup: -0.55, wfl: 0.03, shake: 0 }, 'i'],
    [m.kneelAt + 0.7, { sp: 36, hy: -1.36, hr: 14 }, 'io'], [m.kneelAt + 1.4, { sp: 42, hy: -1.42, hr: 6 }, 'io'], [m.kneelAt + 2.1, { sp: 36, hy: -1.36, hr: 12 }, 'io'], [m.kneelAt + 2.8, { sp: 42, hy: -1.42 }, 'io'],
    [m.riseAt, { sp: 38, shake: 0.3 }, 'io'],
    [m.riseAt + 0.4, { hy: -0.4, kneel: 0.3, sp: 6, pitch: 6, hp: 0, look: 1, shake: 0, wsp: 0.8, wup: 0.4, wfl: 0.3 }, 'io'],
    [m.dur, REST, 'io']],

  critHit: m => [
    [0.09, { calm: 0, lg: 0, pl: 0, kneel: 0.8, hy: -1.1, sp: -40, pitch: -14, hz: -0.35, hp: -34, hr: 18, look: 0, lx: 1.2, ly: 0.3, lz: 0.1, wsp: 1.2, wup: 0.9, mask: 0.6, glow: 1, shake: 1 }, 'oo'],
    [0.5, { sp: -28, hy: -1.0, hz: -0.5, shake: 0.5, mask: 0.45 }, 'io'],
    [1.05, { sp: 26, pitch: 20, hy: -0.8, hp: 10, lx: 0.3, ly: -0.1, lz: 0.55, wsp: 0.4, wup: 0, mask: 0.1, glow: 0.2, shake: 0.2, hr: -8 }, 'io'],
    [m.dur, REST, 'io']],

  greedHurt: m => [
    [0.1, { calm: 0, hy: -1.0, kneel: 0.7, sp: 6, pitch: 8, hz: -0.4, lx: 0.5, ly: -0.2, lz: 0.35, hp: -8, hr: -16, look: 0.3, plo: 1, wsp: 1.05, wup: 0.7, shake: 0.6 }, 'oo'],
    [0.6, { hy: -0.8, sp: 22, lx: 0.25, ly: -0.35, lz: 0.4, hr: 14, look: 1, plo: 0.1, wsp: 0.7, wup: 0.4, shake: 0.2 }, 'io'],
    [m.dur, REST, 'io']],

  intro: m => [
    [0.02, { calm: 0.2, lg: 1, pl: 0, lh: -0.95, gs: 0.35, az: 62, el: 24, r: 0.55, gx: 0, gy: -0.75, gz: 0.12, tw: 90, hp: 30, look: 0, sp: 10, tuck: 0.4, wsp: 0.75, wup: 0.75, wfl: 0.5, wrate: -0.6, lift: 0.5 }, 'l'],
    [m.land - 0.5, { sp: 12, wup: 0.5, lift: 0.3 }, 'io'],
    [m.land, { hy: -0.28, tuck: 0, sp: 20, wup: 0.1, wsp: 0.4, lift: 0, wfl: 0.1 }, 'io'],
    [4.3, { hy: 0.1, sp: 2, hp: 24, wsp: 0.12, wup: 0, wrate: 0 }, 'io'],
    [4.85, { lg: 0, wsp: 1.12, wup: 0.7, sp: -12, hp: -8, look: 1, hy: 0.3, lx: 0.9, ly: -0.5, lz: 0.4, az: -50, el: 58, gy: -0.9, tw: 0, r: 0.8, gs: 0.6, glow: 0.4 }, 'oo'],
    [5.35, { pl: 1, plo: 0.3, lx: 0.55, ly: -0.2, lz: 0.4, sy: 14, hy: 0.1, sp: 0 }, 'io'],
    [5.6, { lx: 0.25, ly: -0.12, lz: 1.42, sy: -22, hw: 14, hp: 4, plo: 0.8, wsp: 0.95 }, 'oo'],
    [5.95, { plo: 0, hr: 12 }, 'ii'], [6.4, { hr: 14 }, 'l'],
    [m.dur, REST, 'io']],

  phase2: m => { const b = m.burst; return [
    [0.5, { calm: 0, lg: 0, pl: 0, look: 0, hy: -1.3, kneel: 1, sp: 34, pitch: 24, az: -70, el: 70, gy: -0.35, gs: 0.9, gz: 0.2, lx: 0.14, ly: 0.12, lz: 0.52, lb: 60, hp: 26, wsp: 0.05, wup: -0.3, wfl: 0.02, shake: 0.3 }, 'io'],
    [b - 0.5, { sp: 42, shake: 0.9, glow: 1.0, mask: 0.12, lx: 0.1, ly: 0.1 }, 'l'],
    [b - 0.08, { sp: 48, hy: -1.42, shake: 1.2, wup: -0.5 }, 'l'],
    [b + 0.12, { hy: 1.1, kneel: 0, tuck: 0.5, sp: -44, pitch: -12, hp: -34, lx: 1.25, ly: 0.25, lz: -0.05, lb: -40, az: -100, el: 24, gy: 0.1, r: 0.95, gz: 0, wsp: 1.25, wup: 0.75, mask: 1, glow: 1.6, lift: 1, shake: 1 }, 'oo'],
    [b + 1.2, { hy: 1.5, sp: -38, shake: 0.8, lift: 0.8 }, 'io'],
    [b + 1.9, { hy: 0.2, sp: 4, pitch: 4, hp: 10, look: 1, mask: 0.3, glow: 0.3, lift: 0, shake: 0, tuck: 0, wsp: 0.8, wup: 0.4, lx: 0.7, ly: -0.5, lz: 0.4 }, 'io'],
    [m.dur, REST, 'io']]; },

  phase3: m => { const b = m.burst; return [
    [0.4, { calm: 0, look: 0, rg: 0, lg: 0, pl: 0, drop: 0, az: -120, el: 78, gx: -0.75, gy: -1.1, gz: -0.9, r: 0.2, rx: -0.15, ry: 0.12, rz: 0.52, lx: 0.15, ly: 0.12, lz: 0.52, rb: 60, lb: 60, sp: 24, pitch: 10, hy: -0.5, hz: -0.5, hp: 22, wsp: 0.9, wup: 0.5, shake: 0.7 }, 'io'],
    [1.1, { hz: -0.2, roll: 8, sr: 10, sp: 32, hy: -0.7, shake: 1, glow: 0.9 }, 'io'],
    [b - 0.06, { roll: -6, sr: -8, sp: 40, hy: -0.95, shake: 1.4, glow: 1.4 }, 'io'],
    [b + 0.12, { roll: 0, sr: 0, sp: -36, hp: -30, hy: 0.7, rx: -1.25, ry: 0.1, rz: -0.1, lx: 1.25, ly: 0.1, lz: -0.1, rb: -30, lb: -30, mask: 1, glow: 2, lift: 1, wsp: 1.3, wup: 0.8, tuck: 0.4 }, 'oo'],
    [b + 0.9, { hy: 0.9, shake: 0.7 }, 'io'],
    [b + 1.6, { hy: -0.2, sp: 22, hp: 34, rx: -0.75, ry: -1.05, rz: 0.2, lx: 0.75, ly: -1.05, lz: 0.2, rb: 0, lb: 0, shake: 0, lift: 0, glow: 0.5, tuck: 0, wsp: 0.5, wup: 0.1 }, 'io'],
    [b + 2.2, { hp: -4, look: 1, sp: 4 }, 'io'],
    [m.dur, { ...REST, mask: 1 }, 'io']]; },

  death: Object.assign(m => [
    [0.3, { calm: 0, lg: 0, pl: 0, sp: -30, hp: -26, hz: -0.4, lx: 1.1, ly: 0.2, lz: 0.1, wsp: 1.2, wup: 0.8, glow: 1.6, shake: 1, look: 0, mask: 1 }, 'oo'],
    [0.8, { sp: 10, shake: 0.4, rg: 0, rx: -0.8, ry: -0.8, rz: 0.4, drop: 0.05 }, 'io'],
    [1.5, { drop: 1, hy: -0.9, kneel: 0.7, sp: 22, wsp: 0.6, wup: 0.1, glow: 1 }, 'i'],
    [2.6, { hy: -1.42, kneel: 1, sp: 42, pitch: 30, lx: 0.3, ly: -0.95, lz: 1.15, lb: -20, hp: -6, hr: 10, shake: 0.2, wsp: 0.3, wup: -0.4, wfl: 0.03, dust: 0.05 }, 'io'],
    [4.6, { sp: 48, pitch: 38, lz: 1.3, hr: 16, dust: 0.62, wsp: 0.1, wup: -0.6 }, 'io'],
    [6.0, { hy: -1.75, sp: 58, pitch: 52, hp: 20, hr: 24, dust: 1.0, lift: 0.9, glow: 2 }, 'io'],
    [m.dur, { hy: -2.1, pitch: 66, dust: 1.4, lift: 1 }, 'io']], { hold: true }),

  gloat: Object.assign(m => [
    [1.3, { calm: 0.3, hy: -1.2, kneel: 1, sp: 30, pitch: 24, lx: 0.4, ly: -0.8, lz: 1.0, pl: 1, plo: 0.7, az: -72, el: 58, gy: -0.6, wsp: 0.3, wup: 0, hp: 14, look: 0, hr: 12 }, 'io'],
    [m.takeAt - 0.1, { sp: 44, pitch: 34, lx: 0.3, ly: -1.05, lz: 1.1 }, 'io'],
    [m.takeAt, { plo: 0.05 }, 'ii'],
    [2.8, { sp: 10, pitch: 10, lx: 0.3, ly: 0.1, lz: 0.9, hp: -10 }, 'io'],
    [3.1, { pl: 0 }, 'l'],
    [3.6, { sp: 42, pitch: 32, lx: 0.3, ly: -1.05, lz: 1.1, hp: 8 }, 'io'], [3.9, { ly: -0.95 }, 'o'], [4.05, { ly: -1.05 }, 'i'], [4.25, { ly: -0.95 }, 'o'], [4.4, { ly: -1.05 }, 'i'],
    [m.dur, { sp: 26, hr: 16, look: 0.6 }, 'io']], { hold: true }),
};

function lerp(a, b, t) { return a + (b - a) * t; }
