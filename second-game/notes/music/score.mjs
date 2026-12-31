// The score of ODONTIA. One tune: the taunt every child knows how to sing, bent into the minor
// (5-b3-b6-5-b3), as a waltz. Title: a worn music box. The fight: three keys, three tempi, one obsession.
// Victory: the same tune with the sun on it.
import * as S from './synth.mjs';
const { strings, choir, brass, organ, musicbox, bell, timpani, taiko, snare, clink, cymbal, pluck, drill, sub, gauss, rnd } = S;

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const n = s => { const m = /^([A-G])([#b]*)(-?\d)$/.exec(s); let v = PC[m[1]] + 12 * (+m[3] + 1); for (const c of m[2]) v += c === '#' ? 1 : -1; return v; };
export const mel = (s, tr = 0) => { let b = 0; const out = []; for (const t of s.split(/[\s|]+/)) { if (!t) continue; const [p, d] = t.split(':'); if (p !== 'r') out.push({ m: n(p) + tr, b, d: +d }); b += +d; } return out; };
const Q = { m: [0, 3, 7], M: [0, 4, 7], 7: [0, 4, 7, 10], d: [0, 3, 6], m7: [0, 3, 7, 10], s: [0, 5, 7] };
// 'Dm', 'Bb/D', 'A7', 'Edim' -> {pcs, root, bass}
const ch = (s, tr = 0) => { const m = /^([A-G][#b]?)(dim|m7|m|7|sus|)(?:\/([A-G][#b]?))?$/.exec(s), p = x => (((n(x + '4') + tr) % 12) + 12) % 12, q = Q[{ dim: 'd', m: 'm', m7: 'm7', 7: '7', sus: 's', '': 'M' }[m[2]]], r = p(m[1]); return { name: s, root: r, bass: m[3] ? p(m[3]) : r, pcs: q.map(x => (r + x) % 12), third: (r + q[1]) % 12, fifth: (r + q[2]) % 12 }; };
export const prog = (s, tr = 0) => s.split(/[\s|]+/).filter(Boolean).map(x => ch(x, tr));
const at = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;                 // first pitch of class pc at or above lo
const near = (c, target) => { let best = 0, bd = 99; for (let m = target - 9; m <= target + 9; m++) if (c.pcs.includes(((m % 12) + 12) % 12) && Math.abs(m - target) < bd) { bd = Math.abs(m - target); best = m; } return best; };
const hum = (ms = 5) => gauss() * ms / 1000;

export const THEME_A = 'A4:1 F4:1 Bb4:1 | A4:2 F4:1 | G4:1 Bb4:1 D5:1 | C#5:2 A4:1 | A4:1 F4:1 Bb4:1 | A4:1 D5:1 F5:1 | E5:1 D5:1 C#5:1 | D5:3';
export const THEME_B = 'F5:2 D5:1 | C5:2 A4:1 | Bb4:1 A4:1 G4:1 | A4:3 | F5:2 G5:1 | A5:2 F5:1 | Eb5:2 D5:1 | C#5:3';
const CH_A = 'Dm Dm/F Gm A Dm Bb A7 Dm', CH_B = 'Bb F Gm A Bb F/A Eb A7';
const THEME_MAJ = 'A4:1 F#4:1 B4:1 | A4:2 F#4:1 | G4:1 B4:1 D5:1 | C#5:2 A4:1 | A4:1 F#4:1 B4:1 | A4:1 D5:1 F#5:1 | E5:1 D5:1 C#5:1 | D5:3';
const CH_MAJ = 'D D/F# G A Bm G A7 D';

// ---------- building blocks, everything in beats ----------
function kit(bpm, tr) {
  const B = 60 / bpm, T = b => b * B;
  const line = (st, notes, bar, fn) => { for (const x of notes) fn(x.m, T(bar * 3 + x.b) + hum(), x.d * B, x); };
  const each = (chords, bar0, fn) => chords.forEach((c, i) => fn(c, T((bar0 + i) * 3), i));
  // low engine: eighths under everything
  const PAT = {
    prowl: [['b', 1, 0, 'r', .62, 'r', .7, '5', .82, 'r', .6], ['b', 1, 0, '5', .7, '8', .85, '5', .7, 'r', .62]],
    drive: [['b', 1, 'r', .6, 'r', .65, 'r', .9, 'r', .6, '5', .75], ['b', 1, 'r', .6, 'r', .65, '8', .92, '5', .7, '3', .72]],
    hunt: [['b', 1, 'r', .62, '8', .8, 'r', .62, '5', .85, 'r', .62], ['b', 1, 'r', .62, '8', .8, 'r', .62, '3', .85, '5', .7]],
  };
  const engine = (st, chords, bar0, pat, { vel = .7, lo = 36, gain = 1, cb = true, art = 'spic' } = {}) => each(chords, bar0, (c, t0, i) => {
    const p = PAT[pat][i % 2]; let k = 0;
    for (let e = 0; e < 6; e++) { const d = p[k++]; if (d === 0) continue; const v = p[k++] * vel, root = at(c.root, lo + 2), m = d === 'b' ? at(c.bass, lo) : d === 'r' ? root : d === '5' ? at(c.fifth, root) : d === '8' ? root + 12 : at(c.third, root), t = t0 + T(e / 2) + hum(3); strings(st, 'vc', m, t, B * .4, v, { art, gain, send: .25 }); if (cb && (e === 0 || e === 3)) strings(st, 'cb', m - 12 < 26 ? m : m - 12, t, B * .5, v, { art: 'marc', gain: gain * 1.1, send: .2 }); }
  });
  const arp = (st, sect, chords, bar0, lo, order, { vel = .5, gain = 1, div = 2, send = .35 } = {}) => each(chords, bar0, (c, t0) => { const r = at(c.pcs[0], lo), tones = [r, at(c.pcs[1], r), at(c.pcs[2], r), r + 12, at(c.pcs[1], r + 12), at(c.pcs[2], r + 12)]; for (let e = 0; e < 3 * div; e++) strings(st, sect, tones[order[e % order.length]], t0 + T(e / div) + hum(4), B / div * .8, vel * (e % (div * 3) === 0 ? 1.25 : e % div === 0 ? 1.05 : .85), { art: 'spic', gain, send }); });
  const pad = (st, chords, bar0, voices, fn) => { const last = voices.map(v => v[1]); let i = 0; while (i < chords.length) { let k = 1; while (i + k < chords.length && chords[i + k].name === chords[i].name) k++; voices.forEach(([part, center, o], vi) => { const m = last[vi] = part === 'B' || o?.bass ? at(chords[i].bass, center - 5) : near(chords[i], Math.round((last[vi] * 2 + center) / 3)); fn(part, m, T((bar0 + i) * 3) + hum(8), T(k * 3) * .98, i, o); }); i += k; } };
  // drums: pattern strings on an eighth grid. X big, x small, o rim side, . rest
  const drums = (st, bars, bar0, pats, { gain = 1, size = 1, vel = .8, grid = 2 } = {}) => { for (let b = 0; b < bars; b++) { const p = pats[b % pats.length]; for (let e = 0; e < p.length; e++) { const c = p[e]; if (c === '.') continue; const t = T((bar0 + b) * 3 + e / grid) + hum(3); if (c === 'X') { taiko(st, t, vel, { size: size * 1.15, gain, pan: -.1 }); taiko(st, t + .004, vel * .5, { size: size * .8, gain, pan: .3 }); } else if (c === 'x') taiko(st, t, vel * (.42 + rnd() * .12), { size: size * .75, gain, pan: .35 }); else if (c === 'o') taiko(st, t, vel * .5, { size: size * .55, gain, pan: -.45 }); else if (c === 's') snare(st, t, vel * .7, { gain }); else if (c === 'z') snare(st, t, vel * .35, { gain }); else if (c === 'k') clink(st, t, vel * .7, { gain, f: 1700 + 300 * (e % 3) }); } } };
  const roll = (st, m, bar, beats, v0, v1, gain = 1) => { const k = Math.round(beats * B / .062); for (let i = 0; i < k; i++) { const x = i / k; timpani(st, m, T(bar * 3 - beats) + i * beats * B / k + hum(3), (v0 + (v1 - v0) * x * x) * (.9 + rnd() * .2), { gain, len: .7 }); } };
  return { B, T, line, each, engine, arp, pad, drums, roll, tr };
}
const CHANT = [['den', 'tes', 'lak', 'te', 'i'], ['da', 'mi', 'hi', 'den', 'tes'], ['nu', 'mus', 'pro', 'den', 'te'], ['sub', 'pul', 'vi', 'no', '']];
// 'Dentes lactei, da mihi dentes, nummus pro dente, sub pulvino': milk teeth, give me teeth, a coin for a tooth, under the pillow
function chant(K, st, chords, bar0, { vel = .8, gain = 1, hi = false, all = true } = {}) {
  const voices = all ? [['B', 45], ['T', 57], ['A', 64], ['S', hi ? 74 : 70]] : [['B', 45], ['T', 57]], last = voices.map(v => v[1]);
  for (let b = 0; b < chords.length; b += 2) {
    const w = CHANT[(b / 2) % 4], ev = [[0, .55, w[0], 0], [1, .55, w[1], 0], [2, .6, w[2], 0], [3, w[4] ? 1.7 : 2.8, w[3], 1], [5, .7, w[4], 1]];
    for (const [beat, d, syl, k] of ev) { if (!syl) continue; const c = chords[Math.min(chords.length - 1, b + k)]; voices.forEach(([p, center], i) => { const m = last[i] = p === 'B' ? at(c.bass, 38) : near(c, Math.round((last[i] + center * 2) / 3)); choir(st, p, m, K.T((bar0 + b) * 3 + beat) + hum(5), d * K.B, vel * (beat === 0 || beat === 3 ? 1.1 : .9), { syl, art: d < 1 ? 'stac' : 'sus', gain: gain * (p === 'S' ? .75 : p === 'B' ? 1.1 : .95), send: .5 }); }); }
  }
}
const ORD = [2, 3, 4, 3, 2, 1], ORD2 = [0, 2, 3, 4, 3, 2], ORD3 = [3, 4, 5, 4, 3, 2];

// ---------- TITLE: the box under the pillow. 90 bpm, 24 bars, 48 s ----------
export function title(mk) {
  const bars = 24, K = kit(90, 0), st = mk('title', bars * 3 * K.B), box = mk('titleBox', bars * 3 * K.B);
  const P = prog(`${CH_A} ${CH_B} Dm Bb/D Gm/D Dm Eb/D Dm A7/D Dm`);
  K.line(box, mel(THEME_A), 0, (m, t, d, x) => { musicbox(box, m + 12, t, .62 + (x.b % 3 === 0 ? .12 : 0), { worn: .5 }); if (x.b % 3 === 0) musicbox(box, m, t + .01, .3, { worn: .5, pan: -.3 }); });
  K.line(box, mel(THEME_B), 8, (m, t, d, x) => { musicbox(box, m + 12, t, .66, { worn: .5 }); musicbox(box, m, t + .012, .34, { worn: .5, pan: -.3 }); });
  K.each(P.slice(0, 16), 0, (c, t, i) => { const r = at(c.root, 62); [r, at(c.pcs[1], r), at(c.pcs[2], r)].forEach((m, k) => { if (i % 2 === 1 || k) musicbox(box, m, t + K.T(k) + .004, .22, { worn: .4, pan: .35 }); }); });
  K.line(box, mel('A5:1 F5:1 Bb5:1 | A5:3 | r:3 | A5:1 F5:1 Bb5:1 | A5:2 r:1 | A5:1 F5:2'), 17, (m, t) => musicbox(box, m, t + hum(18), .38, { worn: .9, pan: .2 }));
  K.pad(st, P, 0, [['S', 69], ['A', 62], ['T', 57], ['B', 43]], (p, m, t, d, i) => choir(st, p, m, t, d, .34 + (i > 7 && i < 16 ? .12 : 0), { syl: 'u', to: i > 7 && i < 16 ? 'o' : null, gain: p === 'S' ? .6 : .9, send: .9, breath: .06 }));
  K.pad(st, P, 0, [['vla', 57], ['vc', 50], ['cb', 38, { bass: 1 }]], (p, m, t, d) => strings(st, p, m, t, d, .42, { gain: p === 'cb' ? 1 : .8, send: .5 }));
  K.line(st, mel('F5:6 | E5:3 D5:3 | D5:6 | F5:3 E5:3', 0), 8, (m, t, d) => strings(st, 'vln', m, t, d, .36, { art: 'trem', gain: .7, send: .6 }));
  [0, 8, 16, 20].forEach(b => { bell(st, 38, K.T(b * 3), .5, { gain: .55, send: .9, len: 7 }); sub(st, 26, K.T(b * 3), 3, .5); });
  for (let b = 0; b < bars; b += 4) timpani(st, 38, K.T(b * 3 + 9), .22, { gain: .7 });
  return { bpm: 90, bars, chords: P };
}

// ---------- PHASE I "The Collector". D minor, 150 bpm, 48 bars, 57.6 s ----------
export function p1(mk) {
  const bars = 48, L = bars * 3 * 60 / 150, K = kit(150, 0), bed = mk('p1_bed', L), me = mk('p1_mel', L), fu = mk('p1_fury', L);
  const P = prog(`Dm Dm Bb/D Bb/D Gm/D Gm/D Eb/D A7 ${CH_A} ${CH_B} Dm Eb/D Dm Eb/D Gm Eb A A7 Dm Bb Gm A Dm/F Bb A7 Dm ${CH_B}`), sl = (a, b) => P.slice(a, b);
  // bed: basses, celli, skins
  K.engine(bed, sl(0, 8), 0, 'prowl', { vel: .72 }); K.engine(bed, sl(8, 24), 8, 'drive', { vel: .72 }); K.engine(bed, sl(24, 32), 24, 'prowl', { vel: .85 }); K.engine(bed, sl(32, 48), 32, 'hunt', { vel: .8 });
  K.drums(bed, 8, 0, ['X..x..', 'x...xx'], { vel: .62, gain: .9 }); K.drums(bed, 16, 8, ['X..x.x', 'X.x.x.', 'X..x.x', 'X.xx.x'], { vel: .68, gain: .9 }); K.drums(bed, 8, 24, ['X.X.X.', 'X...x.'], { vel: .72, gain: .9 }); K.drums(bed, 16, 32, ['X.xx.x', 'X.x.xx'], { vel: .72, gain: .9 });
  K.each(P, 0, (c, t, i) => { sub(bed, at(c.bass, 26), t, K.T(2.6), .42); if (i % 2 === 0) timpani(bed, at(c.bass, 38), t, .55, { gain: .8 }); if (i % 8 === 7) { timpani(bed, at(c.fifth, 38), t + K.T(1), .5, { gain: .8 }); timpani(bed, at(c.root, 38), t + K.T(2), .62, { gain: .8 }); } });
  K.line(bed, mel('A3:1 F3:1 Bb3:1 | A3:3 | A3:1 F3:1 Bb3:1 | D4:3 | G3:1 Bb3:1 A3:1 | G3:3 | Eb3:1 G3:1 Bb3:1 | A3:3'), 0, (m, t, d) => { strings(bed, 'vc', m, t, d, .8, { art: 'marc', gain: 1 }); brass(bed, 'hn', m, t, d, .4, { gain: .7 }); });
  // melody: the lullaby, walked by violins with a music box in its pocket
  K.arp(me, 'vla', sl(8, 24), 8, 53, ORD, { vel: .5, gain: .85 }); K.arp(me, 'vln2', sl(32, 48), 32, 60, ORD2, { vel: .52, gain: .8 });
  K.arp(me, 'vln2', sl(24, 32), 24, 62, [0, 1, 2, 3, 2, 1], { vel: .45, gain: .75, div: 2 });
  K.line(me, mel(`${THEME_A} | ${THEME_B}`), 8, (m, t, d, x) => { strings(me, 'vln', m, t, d * .98, .74, { art: 'leg', gain: 1.15 }); strings(me, 'vla', m - 12, t, d * .98, .55, { art: 'leg', gain: .7 }); if (x.b < 24) musicbox(me, m + 12, t, .5, { gain: .8 }); });
  K.line(me, mel(`${THEME_A} | ${THEME_B}`), 32, (m, t, d) => { strings(me, 'vln', m + 12, t, d * .98, .82, { art: 'leg', gain: 1 }); strings(me, 'vln2', m, t, d * .98, .7, { art: 'leg', gain: .85 }); musicbox(me, m + 12, t, .42, { gain: .7 }); });
  K.line(me, mel('A5:1 F5:1 Bb5:1 | A5:3 | r:6 | A5:1 F5:1 Bb5:1 | D6:3 '), 0, (m, t) => musicbox(me, m, t, .55, { pan: .3 }));
  K.pad(me, sl(0, 8), 0, [['vln', 74], ['vln2', 69]], (p, m, t, d) => strings(me, p, m, t, d, .42, { art: 'trem', gain: .6, send: .5 }));
  K.pad(me, sl(24, 32), 24, [['vln', 77]], (p, m, t, d) => strings(me, p, m, t, d, .5, { art: 'trem', gain: .65, send: .5 }));
  // fury: latin, brass, iron
  chant(K, fu, sl(0, 8), 0, { vel: .62, gain: 1, all: false });
  K.pad(fu, sl(8, 24), 8, [['S', 74], ['A', 65], ['T', 57], ['B', 45]], (p, m, t, d, i) => choir(fu, p, m, t, d, .62, { syl: 'a', to: i % 2 ? 'o' : null, gain: p === 'S' ? .8 : 1, send: .6 }));
  chant(K, fu, sl(24, 32), 24, { vel: .95, gain: 1.15 });
  K.line(fu, mel(`${THEME_A} | ${THEME_B}`), 32, (m, t, d) => { choir(fu, 'S', m + (m < 70 ? 12 : 0), t, d * .95, .7, { syl: 'a', gain: .8 }); choir(fu, 'T', m - 12, t, d * .95, .75, { syl: 'a', gain: 1 }); brass(fu, 'hn', m - 12, t, d * .96, .78, { gain: .85 }); });
  K.pad(fu, sl(32, 48), 32, [['A', 65], ['B', 45]], (p, m, t, d) => choir(fu, p, m, t, d, .66, { syl: 'o', gain: 1 }));
  K.each(P, 0, (c, t, i) => { if (i < 8 && i % 2) return; const r = at(c.bass, 34), loud = i >= 24 ? .82 : .62; brass(fu, 'tbn', r + 12, t, i >= 24 && i < 32 ? K.B * .5 : K.T(1.6), loud, { gain: .8 }); brass(fu, 'tuba', r, t, K.T(1.4), loud, { gain: .8 }); if (i >= 8) brass(fu, 'tbn', at(c.fifth, r + 12), t, i >= 24 && i < 32 ? K.B * .5 : K.T(1.6), loud * .9, { gain: .65 }); if (i >= 24 && i < 32) for (const b of [1, 2]) { brass(fu, 'tbn', r + 12, t + K.T(b), K.B * .4, .7, { art: 'stac', gain: .7 }); brass(fu, 'tbn', at(c.fifth, r + 12), t + K.T(b), K.B * .4, .65, { art: 'stac', gain: .6 }); } });
  K.line(fu, mel('r:3 | D4:1 E4:1 F4:1 | r:3 | E4:1 F4:1 G4:1 | A4:2 F4:1 | D4:1 F4:1 A4:1 | G4:1 F4:1 E4:1 | F4:3 | D4:2 F4:1 | A4:2 C5:1 | D5:2 Bb4:1 | A4:1 G4:1 E4:1 | D4:1 F4:1 Bb4:1 | C5:2 A4:1 | G4:1 Bb4:1 Eb5:1 | E4:1 G4:1 A4:1'), 8, (m, t, d) => brass(fu, 'hn', m, t, d * .95, .66, { gain: .75 }));
  K.drums(fu, 8, 0, ['X.....', '......'], { vel: .8, size: 1.3 }); K.drums(fu, 16, 8, ['X.z.s.', 'z.z.sz'], { vel: .72 }); K.drums(fu, 8, 24, ['X.X.X.', 'X..xxx'], { vel: .9, size: 1.2 }); K.drums(fu, 16, 32, ['Xzzsz.', 'xzzszz'], { vel: .8, size: 1.1 });
  [0, 8, 24, 32, 40].forEach(b => cymbal(fu, K.T(b * 3) - (b ? 1.2 : 0), .6, { swell: b ? 1.2 : 0, len: 2.6, gain: .75 })); [8, 24, 32].forEach(b => K.roll(fu, b === 24 ? 45 : 38, b, 3, .15, .7, .8)); bell(fu, 50, K.T(72), .6, { gain: .7 }); bell(fu, 50, K.T(96), .7, { gain: .7 });
  return { bpm: 150, bars, chords: P };
}

// ---------- PHASE II "Wings". F minor, 160 bpm, 48 bars, 54 s. The organ wakes up. ----------
export function p2(mk) {
  const tr = 3, bars = 48, L = bars * 3 * 60 / 160, K = kit(160, tr), bed = mk('p2_bed', L), me = mk('p2_mel', L), fu = mk('p2_fury', L);
  const P = prog(`Dm Bb/D Dm A7/C# Dm Bb Eb A7 ${CH_A} ${CH_B} Dm Dm Eb Eb Dm/F Gm Edim A7 Dm Bb Gm A Dm/F Bb A7 Dm ${CH_B}`, tr), sl = (a, b) => P.slice(a, b);
  K.engine(bed, sl(0, 24), 0, 'hunt', { vel: .85 }); K.engine(bed, sl(24, 32), 24, 'prowl', { vel: .7 }); K.engine(bed, sl(32, 48), 32, 'drive', { vel: .9 });
  K.drums(bed, 24, 0, ['X.xX.x', 'X.xx.x', 'X.xX.x', 'XxX.xx'], { vel: .78 }); K.drums(bed, 8, 24, ['X.....', 'x...x.'], { vel: .6 }); K.drums(bed, 16, 32, ['X.xX.x', 'XxX.xx'], { vel: .82 });
  K.each(P, 0, (c, t, i) => { sub(bed, at(c.bass, 26), t, K.T(2.6), .45); if (i < 24 || i > 31) timpani(bed, at(c.bass, 38), t, .62, { gain: .8 }); if (i % 4 === 3) { timpani(bed, at(c.fifth, 38), t + K.T(1.5), .5, { gain: .8 }); timpani(bed, at(c.root, 38), t + K.T(2), .6, { gain: .8 }); timpani(bed, at(c.root, 38), t + K.T(2.5), .66, { gain: .8 }); } });
  // organ toccata: sixteenths turning on themselves like a wing beat
  K.each(sl(0, 48), 0, (c, t, i) => { const r = at(c.root, 65), a = [r + 12, at(c.pcs[2], r), at(c.pcs[1], r), at(c.pcs[2], r)], quiet = i >= 24 && i < 32; if (quiet) return; for (let e = 0; e < 12; e++) organ(me, a[e % 4] - (e >= 6 && i % 2 ? 12 : 0), t + K.T(e / 4), K.B * .2, .42 * (e % 4 === 0 ? 1.2 : .9), { gain: .62, bright: 1, send: .45 }); organ(me, at(c.bass, 41), t, K.T(2.9), .5, { gain: .55, bright: .5 }); });
  // harpsichord and box alone in the dark, bars 25-32: the eye of the storm
  K.each(sl(24, 32), 24, (c, t) => { const r = at(c.root, 53), a = [r, at(c.pcs[2], r), r + 12, at(c.pcs[1], r + 12), r + 12, at(c.pcs[2], r)]; a.forEach((m, e) => pluck(me, m, t + K.T(e / 2) + hum(3), K.B * .45, .6, { gain: .8 })); });
  K.line(me, mel('A5:1 F5:1 Bb5:1 | A5:2 F5:1 | G5:1 Bb5:1 Eb6:1 | D6:2 Bb5:1 | A5:1 F5:1 Bb5:1 | A5:1 D6:1 G5:1 | E5:1 G5:1 Bb5:1 | C#6:3', tr), 24, (m, t, d) => { musicbox(me, m, t, .75, { gain: 1.1 }); strings(me, 'vln', m - 12, t, d, .5, { art: 'leg', gain: .8, send: .5 }); });
  K.pad(me, sl(24, 32), 24, [['S', 76], ['A', 68]], (p, m, t, d) => choir(me, p, m, t, d, .4, { syl: 'u', gain: .8, send: .8, breath: .06 }));
  K.line(me, mel(`${THEME_A} | ${THEME_B}`, tr), 8, (m, t, d) => { strings(me, 'vln', m + 12, t, d * .98, .85, { art: 'leg', gain: 1.1 }); strings(me, 'vln2', m, t, d * .98, .75, { art: 'leg', gain: .95 }); brass(me, 'hn', m - 12, t, d * .95, .72, { gain: .75 }); });
  K.line(me, mel(`${THEME_A} | ${THEME_B}`, tr), 32, (m, t, d) => { strings(me, 'vln', m + 12, t, d * .98, .9, { art: 'leg', gain: 1.1 }); brass(me, 'tpt', m, t, d * .92, .72, { gain: .7 }); musicbox(me, m + 12, t, .4, { gain: .7 }); });
  K.arp(me, 'vln2', sl(0, 8), 0, 65, ORD3, { vel: .6, gain: .8 }); K.arp(me, 'vla', sl(32, 48), 32, 56, ORD2, { vel: .6, gain: .85 });
  // fury
  chant(K, fu, sl(0, 8), 0, { vel: .9, gain: 1.1, hi: true });
  K.pad(fu, sl(8, 24), 8, [['S', 77], ['A', 68], ['T', 60], ['B', 48]], (p, m, t, d) => choir(fu, p, m, t, d, .74, { syl: 'a', gain: p === 'S' ? .8 : 1.05, send: .55 }));
  chant(K, fu, sl(24, 32), 24, { vel: .6, gain: .9, all: false });
  K.line(fu, mel(`${THEME_A} | ${THEME_B}`, tr), 32, (m, t, d) => { choir(fu, 'S', m + (m < 72 ? 12 : 0), t, d * .95, .82, { syl: 'a', gain: .85 }); choir(fu, 'T', m - 12, t, d * .95, .85, { syl: 'a', gain: 1.05 }); brass(fu, 'tbn', m - 12, t, d * .95, .82, { gain: .7 }); });
  K.pad(fu, sl(32, 48), 32, [['A', 68], ['B', 48]], (p, m, t, d) => choir(fu, p, m, t, d, .75, { syl: 'a', gain: 1.05 }));
  K.each(P, 0, (c, t, i) => { if (i >= 24 && i < 31) return; const r = at(c.bass, 34); brass(fu, 'tuba', r, t, K.T(1.4), .85, { gain: .8 }); for (const [b, d] of i % 2 ? [[0, 1.3], [1.5, .4], [2, .8]] : [[0, 1.3], [2, .8]]) { brass(fu, 'tbn', r + 12, t + K.T(b), K.T(d), .8, { art: d < 1 ? 'stac' : 'sus', gain: .72 }); brass(fu, 'tbn', at(c.fifth, r + 12), t + K.T(b), K.T(d), .75, { art: d < 1 ? 'stac' : 'sus', gain: .6 }); } });
  K.line(fu, mel('r:3 | A4:1 F4:1 A4:1 | Bb4:1 D5:1 G4:1 | E4:2 G4:1 | F4:1 A4:1 D5:1 | D5:2 Bb4:1 | A4:1 G4:1 E4:1 | F4:1 E4:1 D4:1 | Bb4:1 D5:1 F5:1 | A4:1 C5:1 F5:1 | D5:2 Bb4:1 | A4:1 C#5:1 E5:1 | D5:3 | C5:1 A4:1 C5:1 | Bb4:2 G4:1 | A4:3', tr), 8, (m, t, d) => brass(fu, 'hn', m, t, d * .95, .8, { gain: .75 }));
  K.drums(fu, 8, 0, ['X.zXz.', 'Xzzszz'], { vel: .9, size: 1.2 }); K.drums(fu, 16, 8, ['XzzXzs', 'kzzszz'], { vel: .85, size: 1.1 }); K.drums(fu, 8, 24, ['k.....', '..k...'], { vel: .7 }); K.drums(fu, 16, 32, ['XzzXzs', 'Xzkszz'], { vel: .92, size: 1.15 });
  [0, 8, 16, 32, 40].forEach(b => { cymbal(fu, K.T(b * 3) - (b ? 1.1 : 0), .7, { swell: b ? 1.1 : 0, len: 2.6, gain: .75 }); bell(fu, 53, K.T(b * 3), .7, { gain: .7 }); }); [8, 24, 32].forEach(b => K.roll(fu, 41, b, 3, .2, .8, .85));
  drill(fu, K.T(30 * 3), K.T(6), .4, { f0: 350, f1: 1398, gain: .6 });
  return { bpm: 160, bars, chords: P };
}

// ---------- PHASE III "What is under the mask". G minor, 180 bpm, 48 bars, 48 s.
// The lullaby at half speed, sung by everyone she ever visited, over a stampede. ----------
export function p3(mk) {
  const tr = 5, bars = 48, L = bars * 3 * 60 / 180, K = kit(180, tr), bed = mk('p3_bed', L), me = mk('p3_mel', L), fu = mk('p3_fury', L);
  const half = s => s.split(/[\s|]+/).filter(Boolean).map(x => x.split(':')).map(([p, d]) => `${p}:${d * 2}`).join(' '), dbl = s => s.split(/\s+/).filter(Boolean).map(x => `${x} ${x}`).join(' ');
  const P = prog(`${dbl(CH_A)} ${dbl(CH_B)} Dm Eb/D Dm Eb/D Gm Eb Edim A7 Dm Bb Gm A Bb F/A Eb A7`, tr), sl = (a, b) => P.slice(a, b);
  K.engine(bed, sl(0, 32), 0, 'drive', { vel: .92 }); K.engine(bed, sl(32, 48), 32, 'hunt', { vel: .95 });
  K.drums(bed, 32, 0, ['X.xX.x', 'XxxXxx'], { vel: .85 }); K.drums(bed, 8, 32, ['X.X.X.', 'X.XxXx'], { vel: .92 }); K.drums(bed, 8, 40, ['XxxXxx', 'XxXxXx'], { vel: .9 });
  K.each(P, 0, (c, t, i) => { sub(bed, at(c.bass, 26), t, K.T(2.7), .5); timpani(bed, at(c.bass, 38), t, .7, { gain: .8 }); if (i % 4 === 3) [1.5, 2, 2.5].forEach((b, k) => timpani(bed, at(k ? c.root : c.fifth, 38), t + K.T(b), .55 + k * .08, { gain: .8 })); });
  K.arp(me, 'vla', sl(0, 32), 0, 55, [0, 2, 3, 4, 3, 2], { vel: .68, gain: .85 }); K.arp(me, 'vln2', sl(0, 48), 0, 67, [3, 2, 4, 3, 5, 4], { vel: .66, gain: .8 });
  K.line(me, mel(`${half(THEME_A)} ${half(THEME_B)}`, tr), 0, (m, t, d) => { strings(me, 'vln', m + 12, t, d * .98, .85, { art: 'trem', gain: 1 }); strings(me, 'vln', m, t, d * .98, .85, { art: 'leg', gain: .9 }); brass(me, 'hn', m - 12, t, d * .96, .82, { gain: .85 }); });
  K.line(me, mel(`A4:1 F4:1 Bb4:1 | A4:1 Bb4:1 G4:1 | A4:1 F4:1 Bb4:1 | D5:1 Bb4:1 G4:1 | A4:1 F4:1 Bb4:1 | A4:1 D5:1 F5:1 | E5:1 G5:1 Bb5:1 | A5:3 | ${THEME_A.split('|').slice(0, 4).join('|')} | ${THEME_B.split('|').slice(4).join('|')}`, tr), 32, (m, t, d) => { strings(me, 'vln', m + 12, t, d * .98, .9, { art: 'leg', gain: 1.05 }); strings(me, 'vln2', m, t, d * .98, .85, { art: 'leg', gain: .95 }); musicbox(me, m + 12, t, .5, { gain: .9 }); brass(me, 'tpt', m, t, d * .9, .7, { gain: .6 }); });
  K.each(P, 0, (c, t, i) => { if (i % 2 === 0) for (const m of [at(c.bass, 43), at(c.root, 55), at(c.third, 60), at(c.fifth, 62)]) organ(me, m, t, K.T(5.8), .5, { gain: .42, bright: .9 }); });
  K.line(fu, mel(`${half(THEME_A)} ${half(THEME_B)}`, tr), 0, (m, t, d) => { choir(fu, 'S', m + (m < 74 ? 12 : 0), t, d * .97, .85, { syl: 'a', gain: .85 }); choir(fu, 'A', m, t, d * .97, .8, { syl: 'a', gain: .95 }); choir(fu, 'T', m - 12, t, d * .97, .9, { syl: 'a', gain: 1.1 }); brass(fu, 'tbn', m - 12, t, d * .95, .85, { gain: .7 }); });
  K.pad(fu, sl(0, 32), 0, [['B', 48], ['A', 65]], (p, m, t, d) => choir(fu, p, m, t, d, .8, { syl: 'o', gain: 1.1 }));
  chant(K, fu, sl(32, 48), 32, { vel: 1, gain: 1.2, hi: true });
  K.each(P, 0, (c, t, i) => { const r = at(c.bass, 34); brass(fu, 'tuba', r, t, K.T(1.4), .9, { gain: .8 }); for (const [b, d] of i % 2 ? [[0, 1.2], [1.5, .4], [2, .45], [2.5, .4]] : [[0, 1.3], [1.5, 1.2]]) { brass(fu, 'tbn', r + 12, t + K.T(b), K.T(d), .85, { art: d < 1 ? 'stac' : 'sus', gain: .66 }); brass(fu, 'tbn', at(c.fifth, r + 12), t + K.T(b), K.T(d), .8, { art: d < 1 ? 'stac' : 'sus', gain: .56 }); } });
  K.line(fu, mel(`r:3 | F4:1 A4:1 D5:1 | r:3 | C#5:1 D5:1 F5:1 | r:3 | Bb4:1 D5:1 G5:1 | r:3 | E5:1 C#5:1 A4:1 | r:3 | F4:1 A4:1 D5:1 | r:3 | D5:1 F5:1 Bb5:1 | r:3 | A4:1 C#5:1 E5:1 | D5:1 C#5:1 D5:1 | F5:3`, tr), 0, (m, t, d) => brass(fu, 'tpt', m, t, d * .92, .85, { gain: .62 }));
  K.drums(fu, 32, 0, ['XzzXzs', 'kzzszz'], { vel: .95, size: 1.15 }); K.drums(fu, 8, 32, ['X.X.X.', 'Xzzsss'], { vel: 1, size: 1.3 }); K.drums(fu, 8, 40, ['XzzXzs', 'Xzsszs'], { vel: 1, size: 1.2 });
  [0, 8, 16, 24, 32, 40].forEach(b => { cymbal(fu, K.T(b * 3) - (b ? 1 : 0), .75, { swell: b ? 1 : 0, len: 2.6, gain: .75 }); bell(fu, 55, K.T(b * 3), .8, { gain: .75 }); }); [16, 32, 40].forEach(b => K.roll(fu, 43, b, 3, .25, .85, .85));
  return { bpm: 180, bars, chords: P };
}

// ---------- the joints ----------
const cluster = (st, t, d, v, base = 50, art = 'trem') => [0, 1, 6, 7, 12, 13].forEach((x, i) => strings(st, i < 2 ? 'vc' : i < 4 ? 'vla' : 'vln', base + x, t, d, v, { art, gain: .7, send: .6 }));
const stab = (st, t, root, { minor = true, v = 1, d = .5 } = {}) => { const th = minor ? 3 : 4; brass(st, 'tuba', root - 12, t, d, v, { gain: .9 }); [0, 7, 12].forEach(x => brass(st, 'tbn', root + x, t, d, v, { gain: .7 })); [12 + th, 19, 24].forEach(x => brass(st, 'hn', root + x, t, d, v, { gain: .6 })); [['B', 0], ['T', 12], ['A', 12 + th], ['A', 19], ['S', 24], ['S', 24 + th]].forEach(([p, x]) => choir(st, p, root + x, t, d * 1.6, v, { syl: 'da', gain: .75, send: .8 })); taiko(st, t, 1, { size: 1.4 }); timpani(st, root - 12 < 36 ? root : root - 12, t, 1); };
export function joints(mk) {
  // INTRO, 7.2 s: she lands at 3.4, opens her wings at 4.6, points the pliers at 5.4; then the waltz begins
  { const st = mk('intro', 10.5, false), sing = [['S', 74], ['A', 65], ['T', 57]]; sub(st, 26, 0, 7, .7, { atk: 1.5 }); strings(st, 'cb', 38, 0, 6.9, .6, { art: 'trem' }); strings(st, 'vc', 50, .5, 2.9, .4);
    mel('A5:1 F5:1 Bb5:1 A5:2').forEach(x => musicbox(st, x.m, .25 + x.b * .62 * (1 + x.b * .05), .6, { worn: 1 })); sing.forEach(([p, m], i) => choir(st, p, m + 3 - i, .4 + i * .3, 2.9 - i * .3, .5, { syl: 'u', to: 'a', gain: .9, send: 1 }));
    cymbal(st, 1.9, .5, { swell: 1.5, len: 2.5 }); stab(st, 3.4, 38, { v: .85, d: .7 }); bell(st, 38, 3.4, .9, { gain: .9, len: 6 });
    for (let i = 0; i < 14; i++) pluck(st, 50 + [0, 3, 7, 12, 15, 19, 24, 27, 31, 36, 39, 43, 48, 51][i], 4.35 + i * .035, .8, .5, { harp: true, gain: .8, send: .7 });
    [['S', 77], ['A', 70], ['T', 62], ['B', 50]].forEach(([p, m]) => choir(st, p, m, 4.55, 1.9, .75, { syl: 'o', to: 'a', gain: .9, send: .8 })); cluster(st, 5.2, 1.95, .5, 57); clink(st, 5.4, .9, { f: 1500, gain: 1.2, send: .8 }); clink(st, 5.43, .6, { f: 2300, gain: 1, send: .8 });
    for (let i = 0; i < 24; i++) timpani(st, 38, 5.7 + i * .0625, .12 + .6 * (i / 24) ** 2, { len: .7 }); cymbal(st, 6, .7, { swell: 1.2, len: 2 }); }
  // to II, 5.0 s: light through the cracks, burst at 2.6
  { const st = mk('to2', 8.2, false); sub(st, 29, 0, 2.6, .8, { atk: .4 }); cluster(st, 0, 2.55, .75, 53); drill(st, .1, 2.45, .75, { f0: 180, f1: 2790, gain: .9 }); for (let i = 0; i < 42; i++) timpani(st, 41, i * .061, .15 + .75 * (i / 42) ** 2, { len: .7 }); cymbal(st, 1, .8, { swell: 1.6, len: 3 }); ['S', 'A'].forEach((p, i) => choir(st, p, 77 - i * 9, .4, 2.15, .6, { syl: 'u', to: 'a', gain: 1 }));
    stab(st, 2.6, 41, { v: 1, d: 1.3 }); bell(st, 41, 2.6, 1, { len: 6 }); [29, 41, 53, 56, 60, 65, 68].forEach(m => organ(st, m, 2.62, 1.7, .7, { gain: .55, bright: 1 })); const B = .375; [0, 1, 2].forEach(k => { taiko(st, 5 - 3 * B + k * B, .8 + k * .08, { size: 1.2 }); taiko(st, 5 - 3 * B + k * B + B / 2, .5, {}); timpani(st, k === 2 ? 36 : 41, 5 - 3 * B + k * B, .8); }); cymbal(st, 3.9, .7, { swell: 1.1, len: 1.6 }); }
  // to III, 4.6 s: the mask breaks at 2.0, then nothing but a box, then everything
  { const st = mk('to3', 7.8, false); cluster(st, 0, 1.95, .85, 55); drill(st, 0, 1.95, .7, { f0: 240, f1: 3130, gain: .8 }); for (let i = 0; i < 32; i++) timpani(st, 43, i * .061, .2 + .7 * (i / 32) ** 2, { len: .7 }); cymbal(st, .8, .8, { swell: 1.2, len: 3 }); stab(st, 2, 43, { v: 1, d: .35 }); bell(st, 43, 2, 1, { len: 5 }); for (let i = 0; i < 9; i++) clink(st, 2 + i * .055 + rnd() * .03, .8 - i * .07, { f: 1200 + rnd() * 2600, gain: 1, send: .8, pan: rnd() * 2 - 1 });
    mel('A5:1 F5:1 Bb5:1', 5).forEach(x => musicbox(st, x.m, 2.75 + x.b * .4, .8, { worn: .8, send: .9 })); [['S', 79], ['A', 70], ['T', 62], ['B', 43]].forEach(([p, m]) => choir(st, p, m, 3.5, 1.1, .8, { syl: 'o', to: 'a', gain: 1 })); const B = 1 / 3; for (let k = 0; k < 6; k++) taiko(st, 3.6 + k * B / 2, .4 + k * .11, { size: 1.1 }); cymbal(st, 3.5, .8, { swell: 1.1, len: 1.6 }); }
  // you lost: the tune stops where it hurts
  { const st = mk('death', 6.5, false); stab(st, 0, 38, { v: .7, d: .25 }); [['B', 43], ['T', 55], ['A', 63], ['S', 70]].forEach(([p, m]) => choir(st, p, m, .1, 1.6, .7, { syl: 'o', send: .9 })); [['B', 38], ['T', 54], ['A', 62], ['S', 69]].forEach(([p, m]) => choir(st, p, m, 1.65, 1.9, .6, { syl: 'o', to: 'u', send: .9 })); bell(st, 38, .02, .9, { len: 6 }); sub(st, 26, 0, 3, .8); mel('A5:1 F5:1 Bb5:1').forEach(x => musicbox(st, x.m - 1, 1.5 + x.b * .5 * (1 + x.b * .12), .6 - x.b * .1, { worn: 1.2, send: .9 })); }
  // victory: 84 bpm. Two bars of the box alone, her taunt turned into a lullaby, and on the wide shot (6.6 s) the sun comes up
  { const K = kit(84, 0), st = mk('victory', 45, false), t1 = 6.6, t0 = t1 - K.T(6); stab(st, 0, 38, { v: .9, d: .5 }); bell(st, 38, 0, 1, { len: 7 });
    [['T', 62], ['A', 66], ['S', 74], ['B', 45]].forEach(([p, m]) => choir(st, p, m, .5, 5.4, .55, { syl: 'o', to: 'a', send: 1 }));
    const P = prog(`${CH_MAJ} Bm F#m G D/F# G D/F# A7 D`), M1 = mel(THEME_MAJ), M2 = mel('F#5:2 D5:1 | C#5:2 A4:1 | B4:1 A4:1 G4:1 | A4:3 | G5:2 E5:1 | F#5:1 D5:1 A4:1 | B4:1 E5:1 C#5:1 | D5:3').map(x => ({ ...x, b: x.b + 24 }));
    for (const x of M1) if (x.b < 6) { musicbox(st, x.m + 12, t0 + K.T(x.b), .9, { gain: 1.4 }); if (x.b % 3 === 0) musicbox(st, x.m, t0 + K.T(x.b), .5, { pan: -.3 }); }
    cymbal(st, t1 - 1.8, .8, { swell: 1.8, len: 3.4 }); for (let i = 0; i < 26; i++) timpani(st, i < 25 ? 45 : 38, t1 - (25 - i) * .064, i < 25 ? .12 + .55 * (i / 25) ** 2 : .95, { gain: .8 }); [38, 50, 57, 62, 66, 69, 74, 78, 81].forEach((m, i) => pluck(st, m, t1 - .2 + i * .024, 2, .6, { harp: true, send: .6 }));
    for (const x of [...M1, ...M2]) { const a = t1 + K.T(x.b), d = x.d * K.B, hush = x.b >= 24 && x.b < 36, v = hush ? .5 : .88;      // the second strain starts under its breath
      strings(st, 'vln', x.m, a, d, v, { art: 'leg', gain: 1.1, send: .5 }); strings(st, 'vla', x.m - 12, a, d, v, { art: 'leg', gain: .8 }); musicbox(st, x.m + 12, a, hush ? .7 : .55); if (!hush) { strings(st, 'vln', x.m + 12, a, d, .8, { art: 'leg', gain: .85, send: .6 }); brass(st, 'hn', x.m - 12, a, d, .62, { gain: .8, send: .6 }); } }
    const far = i => i >= 8 && i < 12;
    K.pad(st, P, 0, [['vla', 57], ['vc', 50], ['cb', 38, { bass: 1 }]], (p, m, t, d, i) => strings(st, p, m, t + t1, d, far(i) ? .45 : .8, { gain: .9, send: .5 }));
    K.pad(st, P, 0, [['S', 74], ['A', 66], ['T', 57], ['B', 45]], (p, m, t, d, i) => choir(st, p, m, t + t1, d, far(i) ? .35 : .72, { syl: far(i) ? 'o' : 'a', gain: .8, send: .8 }));
    K.pad(st, P, 0, [['tbn', 50], ['tuba', 38, { bass: 1 }]], (p, m, t, d, i) => { if (!far(i)) brass(st, p, m, t + t1, d, .5, { gain: .7, send: .5 }); });
    K.each(P, 0, (c, t) => { const r = at(c.root, 50); [r, at(c.pcs[2], r), r + 12, at(c.pcs[1], r + 12), r + 12, at(c.pcs[2], r)].forEach((m, e) => pluck(st, m, t + t1 + K.T(e / 2), 1, .5, { harp: true, gain: .85, send: .5 })); });
    K.each(P, 0, (c, t, i) => { if (!far(i)) { timpani(st, at(c.bass, 38), t + t1, i % 2 ? .4 : .62, { gain: .85 }); if (i % 4 === 0) cymbal(st, t + t1, .5, { len: 2.6 }); } });
    cymbal(st, t1 + K.T(36) - 1.8, .7, { swell: 1.8, len: 3 });
    [62, 66, 69, 74, 78, 81, 86, 90, 93].forEach((m, i) => musicbox(st, m, t1 + K.T(46) + i * .1, .6)); }
  // the small change: one-shots the runtime plays in the key of the moment. 3 s each, root D
  { const names = ['box', 'box2', 'bell', 'choirM', 'choirD', 'brassM', 'timp', 'lost', 'heart', 'swell', 'glass', 'riposte'], st = mk('kit', names.length * 3, false), at3 = i => i * 3 + .05;
    musicbox(st, 74, at3(0), 1, { send: .3 }); musicbox(st, 86, at3(1), 1, { send: .3 }); bell(st, 62, at3(2), 1, { len: 2.8, send: .35 });
    [['B', 50], ['T', 57], ['T', 62], ['A', 65], ['A', 69], ['S', 74]].forEach(([p, m]) => choir(st, p, m, at3(3), .32, .9, { syl: 'da', art: 'stac', send: .5 })); [['B', 50], ['T', 57], ['T', 62], ['A', 66], ['A', 69], ['S', 74], ['S', 78]].forEach(([p, m]) => choir(st, p, m, at3(4), 1.1, .9, { syl: 'da', send: .5 }));
    [38, 50, 57, 62].forEach(m => brass(st, m < 45 ? 'tuba' : 'tbn', m, at3(5), .3, .95, { art: 'stac', send: .4 })); brass(st, 'hn', 65, at3(5), .3, .95, { art: 'stac', send: .4 }); timpani(st, 38, at3(6), 1, { send: .35 });
    [50, 51, 56, 57].forEach(m => strings(st, 'vc', m, at3(7), .3, .9, { art: 'marc', send: .5 })); [74, 75].forEach(m => musicbox(st, m, at3(7), .5, { worn: 1 })); taiko(st, at3(8), .8, { size: 1.35, send: .1 }); taiko(st, at3(8) + .17, .5, { size: 1.2, send: .1 });
    [62, 69, 74, 77].forEach((m, i) => choir(st, i < 2 ? 'T' : 'S', m, at3(9), 1.6, .6, { syl: 'u', to: 'a', send: .5 })); cymbal(st, at3(9), .5, { swell: 1.5, len: .8 }); [86, 89, 93, 98].forEach((m, i) => musicbox(st, m, at3(10) + i * .045, .7, { send: .4 }));
    stab(st, at3(11), 38, { minor: false, v: .95, d: .5 }); return { kit: names, kitSlot: 3, kitLead: .05 }; }
}
