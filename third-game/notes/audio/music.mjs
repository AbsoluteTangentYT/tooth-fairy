// The score. node notes/audio/music.mjs phase1|phase2|title|intro|change|death|victory ...
// One tune runs through all of it: a playground taunt in D minor that she hums, and that only turns to major when the sun comes up.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as D from './dsp.mjs';
import * as O from './orchestra.mjs';
const { Piece, chords, voicing, low, tones, strings, spicc, trem, choir, chant, brass, organ, box, celesta, pluck, harp, pizz, glock, tubular, taiko, taikoHi, cassa, timp, snare, clack, anvil, crash, cymSwell, tick, riser, solo } = O;
const { clamp } = D;

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s) => NOTE[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12 * (+s.at(-1) + 1);
// 'A4:2 F4 | Bb4:2 A4 | r D4 E4'  -> [bar, beat, length in beats, midi]
function tune(text, from = 0) {
  const out = []; text.trim().split('|').forEach((b, i) => { let at = 0; for (const w of b.trim().split(/\s+/).filter(Boolean)) { const [n, l = '1'] = w.split(':'); if (n !== 'r' && n !== '-') out.push([from + i, at, +l, midi(n)]); if (n === '-' && out.length) out.at(-1)[2] += +l; at += +l; } }); return out;
}
const HER = 'A4:2 F4 | Bb4:2 A4 | F4:3 | r D4 E4 | F4:2 D4 | G4:2 F4 | E4:3 | C#4:3 | A4:2 F4 | Bb4:2 A4 | D5:3 | Eb5:2 D5 | C#5:2 A4 | Bb4 G4 E4 | F4:2 E4 | D4:3';
const HERS = 'Dm Gm/D Dm Dm/C Bb Gm Em7b5 A7 Dm Gm/D Bb Eb A7 A7b9 Dm/A Dm';
const H1 = [...chords(HERS), ...chords('Dm Dm A7/C# A7/C# Dm7/C F/C G/B Bdim7 Bb Bb Gm/Bb Gm6 A7sus A7 Bb A7'), ...chords(HERS), ...chords('Dm Dm Bb/D Bb/D Gm/D Gm/D C#dim7 A7 Dm F/C Gm/Bb Bb Em7b5 G#dim7 A7sus A7')];
const H2 = [...chords(HERS), ...chords('Dm Dm Gm Gm C7 C7 F F Bb Bb Em7b5 Em7b5 A7 A7 Dm A7b9 Dm Dm Bb/D Bb/D Eb/D Eb/D C#dim7 A7 Dm Ebdim Em7b5 F F#dim Gm G#dim7 Bb7'), ...chords(HERS, 1).slice(0, 15), ...chords('A7 Dm Dm/C G/B Bb Gm Em7b5 A7sus A7 Dm Dm/C G/B Bb Eb Eb A7 A7b9')];

const PIECES = {
  // ------------------------------------------------------------------ a waltz with a scythe
  phase1() {
    const p = new Piece('phase1', { bpm: 150, bars: 64, seed: 1 });
    p.part('bass', 'base', -21, { send: 0.16 }).part('pah', 'base', -25.5, { send: 0.3, pan: 0.2 }).part('pad', 'base', -28, { send: 0.4 }).part('clock', 'base', -35, { send: 0.25, pan: -0.35 }).part('harp', 'base', -27, { send: 0.4, pan: -0.4 })
      .part('box', 'mel', -21, { send: 0.34, pan: 0.12 }).part('hum', 'mel', -23.5, { send: 0.55, pan: -0.12 }).part('violins', 'mel', -19, { send: 0.34, pan: -0.25 }).part('horn', 'mel', -20, { send: 0.45, pan: 0.25 })
      .part('drive', 'pow', -21.5, { send: 0.2 }).part('choir', 'pow', -21, { send: 0.42 }).part('brass', 'pow', -20, { send: 0.34, pan: 0.15 }).part('high', 'pow', -23, { send: 0.3, pan: -0.3 })
      .part('drums', 'pow', -17, { send: 0.22 }).part('timp', 'pow', -22, { send: 0.26, pan: -0.1 }).part('metal', 'pow', -25, { send: 0.34, pan: 0.3 }).part('teeth', 'pow', -29, { send: 0.18, pan: 0.35 });
    const H = H1;
    const sect = (b) => (b < 16 ? 'A' : b < 32 ? 'B' : b < 48 ? 'T' : b < 56 ? 'C' : 'U');   // T = tutti, C = calm, U = up again

    for (let b = 0; b < 64; b++) {
      const h = H[b], s = sect(b), t = p.at(b), bass = low(h.bass, 33), root = low(h.bass, 38), vo = voicing(h, 53, 72, 3, 62), odd = b % 2, k = s === 'U' ? (b - 56) / 8 : 0;
      // oom
      p.put('bass', pizz(bass, 1), t, 1); if (bass > 35) p.put('bass', pizz(bass - 12 < 28 ? bass : bass - 12, 0.8), t, 0.5);
      if (s === 'B' || s === 'T') p.put('bass', strings(bass, p.bar * 0.94, 0.72, { att: 0.05 }), t, 0.8);
      if (s === 'U') p.put('bass', trem(bass, p.bar, 0.4 + 0.5 * k), t, 0.7);
      if (s === 'C') p.put('bass', strings(low(2, 26), p.bar, 0.35, { att: 0.3 }), t, 0.6);
      // pah pah
      if (s !== 'C') for (const beat of [1, 2]) for (const m of vo) p.put('pah', spicc(m, s === 'T' ? 0.62 : 0.5, 0.15), p.at(b, beat), beat === 1 ? 1 : 0.8, (m - 62) * 0.03, 0.006);
      else for (const beat of [1, 2]) for (const m of vo.slice(1)) p.put('harp', harp(m, 0.6), p.at(b, beat), 0.8, 0, 0.008);
      if (s === 'A' || s === 'C') for (const m of voicing(h, 57, 76, 3, 65)) p.put('pad', strings(m, p.bar * 1.02, 0.3, { att: 0.25, rel: 0.45 }), t, 1, (m - 65) * 0.05);
      if (s === 'A' && b % 4 === 3) voicing(h, 50, 86, 9, 68).forEach((m, i) => p.put('harp', harp(m, 0.55), p.at(b, 1.5) + i * 0.055, 0.7, -0.3 + i * 0.07));
      for (let i = 0; i < 3; i++) p.put('clock', tick(1), p.at(b, i), i === 0 ? 1 : 0.55);

      // the drive
      const run = [0, 2, 1, 2, 3, 2].map((i) => { const v = voicing(h, 45, 66, 3, 51); return i === 3 ? v[0] + 12 : v[i]; });
      if (s !== 'C') run.forEach((m, i) => { const a = i === 0 ? 1 : i % 2 ? 0.6 : 0.78; p.put('drive', spicc(m, 0.55 + 0.35 * a, 0.11), p.at(b, i / 2), a, i % 2 ? 0.25 : 0.1); if (s !== 'A' || b >= 8) p.put('drive', spicc(root, 0.8, 0.1), p.at(b, i / 2), a * 0.75, -0.2); });
      if (s === 'T' || s === 'U' || (s === 'B' && b >= 24)) { const v = voicing(h, 67, 88, 4, 76); [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1].forEach((i, j) => p.put('high', spicc(v[i], 0.5 + (j % 4 === 0 ? 0.25 : 0) + 0.2 * k, 0.07), p.at(b, j / 4), j % 4 === 0 ? 1 : 0.62, 0, 0.003)); }

      // voices
      if (s === 'A' && b >= 4) for (const m of voicing(h, 50, 69, 3, 58)) p.put('choir', choir(m, p.bar, 0.42, 'u', { att: 0.2, rel: 0.4 }), t, 0.7, (m - 58) * 0.05);
      if (s === 'B') { for (const m of voicing(h, 48, 69, 4, 58)) p.put('choir', choir(m, p.bar, 0.6, 'o', { att: 0.14 }), t, 0.8, (m - 58) * 0.05); }
      if (s === 'T') { for (const m of [...voicing(h, 45, 62, 3, 53), ...voicing(h, 62, 79, 3, 70)]) p.put('choir', choir(m, p.bar * 0.97, 0.85, 'a', { att: 0.06 }), t, 1, (m - 62) * 0.03); }
      if (s === 'U') for (const m of [...voicing(h, 50, 66, 3, 56 + k * 4), ...(k > 0.4 ? voicing(h, 64, 81, 3, 70 + k * 4) : [])]) p.put('choir', choir(m, p.bar, 0.45 + 0.45 * k, k > 0.5 ? 'a' : 'o', { swellTo: 1.15 }), t, 0.6 + 0.5 * k, (m - 62) * 0.04);

      // brass
      if (s === 'T') { for (const m of voicing(h, 43, 62, 3, 52)) { p.put('brass', brass(m, 0.34, 0.85), t, 0.9); if (odd) p.put('brass', brass(m, 0.16, 0.7), p.at(b, 2), 0.6); } p.put('brass', brass(low(h.bass, 33), 0.8, 0.8), t, 0.9); }
      if (s === 'B' && b >= 24) { p.put('brass', brass(low(h.bass, 33), 0.9, 0.62), t, 0.8); }
      if (s === 'A' && b % 8 === 0) for (const m of voicing(h, 38, 57, 3, 47)) p.put('brass', brass(m, 0.9, 0.55), t, 0.7);
      if (s === 'U') for (const m of voicing(h, 41, 60, 3, 48 + k * 5)) p.put('brass', brass(m, p.bar * 0.96, 0.3 + 0.5 * k, { att: 0.2, swellTo: 1.4 }), t, 0.4 + 0.6 * k);

      // drums
      const hit = (beat, v) => p.put('drums', taiko(v), p.at(b, beat), v, 0, 0.003), hi = (beat, v, q = 0.3) => p.put('drums', taikoHi(v), p.at(b, beat), v * 0.7, q, 0.003);
      if (s === 'A') { hit(0, 0.9); hit(1.5, 0.35); hit(2, 0.5); if (odd) hi(2.5, 0.5); if (b % 4 === 3) { hi(1, 0.5); hi(1.5, 0.6, -0.3); } }
      if (s === 'B') { hit(0, 1); hit(1, 0.4); hit(1.5, 0.55); hit(2.5, 0.6); hi(0.5, 0.35, -0.3); hi(2, 0.6); if (b % 4 === 3) { hi(2.25, 0.5, -0.3); hi(2.75, 0.7); } }
      if (s === 'T') { hit(0, 1.1); hit(0.5, 0.45); hit(1.5, 0.75); hit(2, 0.6); hit(2.5, 0.85); hi(1, 0.75, -0.3); hi(2, 0.75); hi(1.75, 0.4); if (odd) { hi(2.5, 0.7, -0.3); hi(2.75, 0.8); } if (b % 2 === 0) p.put('drums', cassa(1), t, 0.9); for (const x of [1, 2]) p.put('drums', snare(0.8), p.at(b, x), 0.4); }
      if (s === 'U') { hit(0, 0.4 + 0.6 * k); hit(1.5, 0.2 + 0.6 * k); hit(2.5, 0.2 + 0.7 * k); const n = k < 0.5 ? 6 : 12; for (let i = 0; i < n; i++) p.put('drums', snare(1), p.at(b, i * 3 / n), (0.08 + 0.34 * k * k) * (i % (n / 3) === 0 ? 1.3 : 0.8), -0.1); }
      if (s === 'A' && b % 4 === 0) p.put('timp', timp(low(h.bass, 38), 0.8), t, 0.9);
      if (s === 'B' || s === 'T') { p.put('timp', timp(low(h.bass, 38), 0.9), t, 1); if (odd) p.put('timp', timp(low(h.pcs[2] ?? h.bass, 38), 0.6), p.at(b, 2), 0.6); }
      if (s === 'U') for (let i = 0; i < 12; i++) p.put('timp', timp(b < 62 ? low(h.bass, 38) : 45, 0.7), p.at(b, i / 4), 0.12 + 0.5 * k * k + (i === 0 ? 0.25 : 0));
      if (s === 'T' && b % 4 === 0) p.put('metal', anvil(0.8), t, 0.7);
      for (let i = 0; i < 6; i++) if (s !== 'C' && (i !== 1 || odd)) p.put('teeth', clack(1), p.at(b, i / 2 + (i === 5 && odd ? 0.25 : 0)), [0.9, 0.35, 0.6, 0.4, 0.75, 0.5][i], (i % 2 ? 1 : -1) * 0.35);
    }
    for (const [b, v] of [[0, 1], [16, 0.7], [32, 1.1], [40, 0.9]]) p.put('metal', crash(1), p.at(b), v);
    p.put('metal', cymSwell(p.bar * 2, 0.9), p.at(30)); p.put('metal', cymSwell(p.bar * 3, 1), p.at(61)); p.put('metal', cymSwell(p.bar, 0.6), p.at(15));

    // who sings
    const her = tune(HER), hers = (from) => her.map(([b, x, l, m]) => [b + from, x, l, m]);
    for (const [b, x, l, m] of her) { p.put('box', box(m + 12, 0.95), p.at(b, x), 1); p.put('box', celesta(m + 24, 0.5), p.at(b, x), 0.3); if (l === 3) { const v = voicing(H[b], 74, 91, 3, 82); p.put('box', box(v[1], 0.4), p.at(b, 1), 0.55); p.put('box', box(v[2], 0.4), p.at(b, 2), 0.5); } }
    { const [st, t0] = solo(her.map(([b, x, l, m]) => [p.at(b, x), l * p.beat, m + 12, 0.8]), { vowel: 'u', to: 'o', breath: 0.16 }); p.put('hum', st, t0, 1, 0, 0); }
    const low2 = tune('D4:2 E4 | F4:3 | E4:3 | A3 C#4 E4 | F4:2 G4 | A4:3 | G4:2 A4 | B4:2 G#4 | Bb4:3 | D5:2 C5 | Bb4:2 A4 | G4:3 | A4:2 D5 | C#5:3 | D5:2 Bb4 | A4:2 G4', 16);
    for (const [b, x, l, m] of low2) { p.put('horn', brass(m, l * p.beat * 0.96, 0.58, { att: 0.06 }), p.at(b, x), 1); p.put('horn', brass(m - 12, l * p.beat * 0.96, 0.5), p.at(b, x), 0.5); p.put('violins', strings(m, l * p.beat, 0.55, { att: 0.07 }), p.at(b, x), 0.5); if (b >= 24) p.put('violins', strings(m + 12, l * p.beat, 0.7, { att: 0.06 }), p.at(b, x), 0.7); }
    for (const [b, x, l, m] of hers(32)) { for (const [o, g] of [[12, 1], [0, 0.6], [24, 0.45]]) p.put('violins', strings(m + o, l * p.beat * 0.98, 0.88, { att: 0.045 }), p.at(b, x), g); p.put('horn', brass(m, l * p.beat * 0.94, 0.72), p.at(b, x), 0.6); p.put('box', box(m + 24, 0.6), p.at(b, x), 0.35); }
    for (const [b, x, l, m] of tune('A5:2 F5 | r:3 | Bb5:2 A5 | r:3 | D6:2 Bb5 | G5:3 | E5 G5 Bb5 | C#6:3', 48)) { void l; p.put('box', box(m, 0.9), p.at(b, x), 0.95); p.put('box', box(m + 12, 0.4), p.at(b, x), 0.3); }
    { const [st, t0] = solo(tune('r:3 | r F4 A4 | r:3 | r D5 A4 | r:3 | r D5 G4 | r:3 | A4:3', 48).map(([b, x, l, m]) => [p.at(b, x), l * p.beat, m + 12, 0.6]), { vowel: 'u', to: 'u', breath: 0.2, seed: 9 }); p.put('hum', st, t0, 0.8, 0.3, 0); }
    for (const [b, x, l, m] of tune('D4 E4 F4 | F4 G4 A4 | G4 A4 Bb4 | Bb4 C5 D5 | D5:2 E5 | F5:3 | E5:2 D5 | C#5 E5 G5', 56)) { const k = (b - 56) / 8; p.put('horn', brass(m, l * p.beat * 0.96, 0.45 + 0.4 * k), p.at(b, x), 0.5 + 0.5 * k); p.put('violins', strings(m, l * p.beat, 0.5 + 0.4 * k), p.at(b, x), 0.4 + 0.5 * k); if (b >= 60) p.put('violins', strings(m + 12, l * p.beat, 0.8), p.at(b, x), 0.8 * k); }
    return p.finish({ target: -17, chords: H, glue: { thr: -16, ratio: 2, att: 0.02, rel: 0.18 } });
  },

  // ------------------------------------------------------------------ the mask is off: the same waltz with teeth in it
  phase2() {
    const p = new Piece('phase2', { bpm: 180, bars: 80, seed: 2 });
    p.part('bass', 'base', -20, { send: 0.12 }).part('organ', 'base', -23, { send: 0.4 }).part('drive', 'base', -21, { send: 0.18 }).part('heart', 'base', -24, { send: 0.2 }).part('pad', 'base', -25, { send: 0.45 })
      .part('choirhi', 'mel', -19, { send: 0.4 }).part('violins', 'mel', -19.5, { send: 0.32, pan: -0.25 }).part('horns', 'mel', -19, { send: 0.36, pan: 0.2 }).part('box', 'mel', -20, { send: 0.45 })
      .part('high', 'pow', -22, { send: 0.26, pan: -0.3 }).part('chant', 'pow', -19, { send: 0.32 }).part('brass', 'pow', -19, { send: 0.3, pan: 0.1 }).part('drums', 'pow', -15.5, { send: 0.18 }).part('timp', 'pow', -21, { send: 0.24 })
      .part('metal', 'pow', -23, { send: 0.3, pan: 0.25 }).part('teeth', 'pow', -26, { send: 0.14, pan: 0.3 }).part('drill', 'pow', -30, { send: 0.5, pan: -0.2 });
    const H = H2;
    const sect = (b) => (b < 16 ? 'A' : b < 32 ? 'B' : b < 40 ? 'C' : b < 48 ? 'U' : b < 64 ? 'T' : 'E');   // C = the music box alone, U = up again, T = a semitone higher, E = the end of it
    const VO = ['a', 'o', 'a', 'e'];
    const whine = (dur, f0, f1) => { const x = D.sine(dur, D.env(dur, [[0, f0], [dur, f1, -1]])), y = D.buf(dur); for (let i = 0; i < x.length; i++) y[i] = Math.tanh(x[i] * (1.4 + 0.8 * Math.sin(i * 0.0126)) + 0.2 * Math.sin(i * 0.0126)); D.hp(y, 500); D.fade(y, 0.4, 0.2); return [y, D.copy(y)]; };

    for (let b = 0; b < 80; b++) {
      const h = H[b], s = sect(b), t = p.at(b), odd = b % 2, bass = low(h.bass, 31), root = low(h.bass, 38), k = s === 'U' ? (b - 40) / 8 : 0, full = s === 'T' || s === 'E';
      // engine room: a riff that keeps slipping to the note next door
      const riff = b % 4 === 3 ? [0, 12, 0, 1, 0, -1] : odd ? [0, 0, 3, 0, 1, 0] : [0, 0, 12, 0, 1, 0];
      if (s !== 'C') riff.forEach((d, i) => {
        const third = d === 3 ? (h.pcs[1] - h.bass + 12) % 12 : d, a = (i === 0 ? 1 : i % 2 ? 0.62 : 0.8) * (s === 'U' ? 0.5 + 0.5 * k : 1), at = p.at(b, i / 2);
        p.put('drive', spicc(root + third, 0.7 + 0.25 * a, 0.09), at, a, i % 2 ? 0.2 : -0.1, 0.003); p.put('bass', spicc(bass + (d === 3 ? 0 : d), 0.9, 0.11), at, a, 0, 0.003);
        if (full || s === 'B') p.put('drive', brass(root + third, 0.1, 0.62), at, a * 0.3, 0.1, 0.003);
      });
      if (s !== 'C') p.put('bass', pluck(bass, 1, { t: 0.6, pos: 0.12, bright: 0.8, body: 0.9 }), t, 0.9);
      if (s === 'A' || full) for (const m of [low(h.bass, 38), ...voicing(h, 50, 67, 3, 58)]) p.put('organ', organ(m, p.bar * 0.96, 0.6), t, 0.8, (m - 56) * 0.02);
      if (s === 'B' || s === 'E') {
        const v = voicing(h, 60, 88, 5, 74), o = odd ? [4, 3, 2, 3, 1, 2, 0, 1, 2, 1, 3, 2] : [0, 1, 2, 1, 3, 2, 4, 3, 2, 3, 1, 2];
        o.forEach((i, j) => p.put('organ', organ(v[i], 0.075, 0.75), p.at(b, j / 4), j % 4 ? 0.55 : 0.85, 0.3, 0.002)); if (s === 'B') p.put('organ', organ(low(h.bass, 38), p.bar * 0.98, 0.5), t, 0.8);
      }
      if (s === 'C') { for (const m of [38, ...voicing(h, 55, 72, 3, 62)]) p.put('pad', trem(m, p.bar * 1.02, 0.35, { att: 0.3, rel: 0.4 }), t, 1, (m - 60) * 0.03); p.put('heart', cassa(0.8), t, 0.9); p.put('heart', cassa(0.8), t + 0.24, 0.55); }
      if (s === 'U') for (const m of voicing(h, 53 + k * 8, 74 + k * 8, 4, 62 + k * 10)) p.put('pad', trem(m, p.bar, 0.4 + 0.5 * k, { swellTo: 1.2 }), t, 0.6 + 0.6 * k, (m - 64) * 0.03);

      if (full || (s === 'A' && b >= 8)) { const v = voicing(h, 69, 91, 4, 79); [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 3, 2].forEach((i, j) => p.put('high', spicc(v[i], 0.6 + (j % 4 === 0 ? 0.25 : 0), 0.06), p.at(b, j / 4), j % 4 === 0 ? 1 : 0.62, 0, 0.003)); }
      // the choir spits: four blows over two bars, against the waltz
      const stabs = full || s === 'A' ? (odd ? [1, 2.5] : [0, 2]) : s === 'B' && !odd ? [0] : [];
      stabs.forEach((x, i) => {
        for (const m of [...voicing(h, 45, 62, 3, 54), ...(full ? voicing(h, 62, 79, 3, 70) : [])]) p.put('chant', chant(m, x === 2.5 ? 0.12 : 0.24, 0.9, VO[(b + i) % 4]), p.at(b, x), 1, (m - 60) * 0.035, 0.008);
        for (const m of voicing(h, 38, 57, 3, 48)) p.put('brass', brass(m, x === 2.5 ? 0.11 : 0.22, 0.95), p.at(b, x), 0.9);
        if (s !== 'A' || b >= 4) p.put('metal', anvil(0.8), p.at(b, x), 0.45);
      });
      if (s === 'B') { for (const m of voicing(h, 48, 69, 4, 58)) p.put('chant', choir(m, p.bar, 0.75, 'o'), t, 0.55, (m - 58) * 0.04); if (!odd) p.put('brass', brass(low(h.bass, 33), p.bar * 1.8, 0.7), t, 0.9); }
      if (full) p.put('brass', brass(low(h.bass, 33), p.bar * 0.9, 0.85), t, 0.7);
      if (s === 'U') { for (const m of voicing(h, 45, 64, 4, 52 + k * 7)) p.put('brass', brass(m, p.bar * 0.96, 0.3 + 0.6 * k, { att: 0.25, swellTo: 1.5 }), t, 0.4 + 0.7 * k); for (const m of voicing(h, 55, 80, 4, 62 + k * 9)) p.put('chant', choir(m, p.bar, 0.4 + 0.5 * k, k > 0.5 ? 'a' : 'o', { swellTo: 1.3 }), t, 0.3 + 0.6 * k, (m - 66) * 0.03); }

      const hit = (x, v) => p.put('drums', taiko(v), p.at(b, x), v, 0, 0.002), hi = (x, v, q = 0.3) => p.put('drums', taikoHi(v), p.at(b, x), v * 0.72, q, 0.002);
      if (s === 'A' || full) {
        (odd ? [[0, 0.7], [1, 1], [1.5, 0.45], [2.5, 0.95]] : [[0, 1.1], [0.5, 0.4], [1.25, 0.4], [2, 1], [2.75, 0.5]]).forEach(([x, v]) => hit(x, v * (full ? 1.12 : 1)));
        (odd ? [0.5, 0.75, 2, 2.25] : [1, 1.5, 1.75, 2.5]).forEach((x, i) => hi(x, 0.5 + 0.2 * (i % 2), i % 2 ? -0.35 : 0.35));
        if (b % 4 === 3) for (let i = 6; i < 12; i++) hi(i / 4, 0.45 + i * 0.045, i % 2 ? -0.4 : 0.4);
        if (!odd) p.put('drums', cassa(1), t, 0.85); if (full) for (const x of [1, 2]) p.put('drums', snare(1), p.at(b, x), 0.42);
      }
      if (s === 'B') { hit(0, 1); hit(1.5, 0.6); hi(0.5, 0.4); hi(1, 0.55, -0.3); hi(2, 0.6); hi(2.5, 0.5, -0.3); if (odd) { hit(2.5, 0.8); hi(2.75, 0.7); } if (b % 4 === 0) p.put('drums', cassa(1), t, 0.9); }
      if (s === 'U') { const n = b < 44 ? 3 : b < 46 ? 6 : 12; for (let i = 0; i < n; i++) { p.put('drums', taiko(1), p.at(b, i * 3 / n), (0.3 + 0.5 * k) * (i ? 0.75 : 1), 0, 0.002); if (n > 3) p.put('drums', snare(1), p.at(b, i * 3 / n), 0.12 + 0.36 * k * k); } }
      if (s !== 'C') { p.put('timp', timp(low(h.bass, 38), 1), t, s === 'U' ? 0.4 + 0.6 * k : 1); if (odd && s !== 'U') p.put('timp', timp(low(h.pcs[2] ?? h.bass, 38), 0.8), p.at(b, 1), 0.7); }
      if (s !== 'C') for (let i = 0; i < 12; i++) { const v = [1, 0.2, 0.45, 0.3, 0.75, 0.2, 0.5, 0.35, 0.85, 0.25, 0.5, 0.45][i] * (s === 'U' ? k : 1); if (v > 0.22) p.put('teeth', clack(1), p.at(b, i / 4), v, i % 2 ? 0.4 : -0.4, 0.002); }
      else for (const x of odd ? [0.5, 0.75, 1] : [1.5]) p.put('teeth', clack(1), p.at(b, x), 0.6, odd ? 0.5 : -0.6);
    }
    for (const [b, v] of [[0, 1.1], [8, 0.8], [16, 1], [24, 0.7], [48, 1.2], [56, 0.9], [64, 1.1], [72, 0.9]]) p.put('metal', crash(1), p.at(b), v * 0.9);
    p.put('metal', cymSwell(p.bar * 4, 1), p.at(44)); p.put('metal', cymSwell(p.bar * 1.5, 0.8), p.at(78.5)); p.put('metal', cymSwell(p.bar, 0.6), p.at(15)); p.put('metal', cymSwell(p.bar, 0.6), p.at(63));
    p.put('drill', whine(p.bar * 6, 740, 880), p.at(33), 0.45); p.put('drill', whine(p.bar * 5, 880, 2500), p.at(43), 1); p.put('drill', whine(p.bar * 2, 1760, 1864), p.at(12), 0.5); p.put('drill', whine(p.bar * 2, 2349, 2489), p.at(76), 0.7);

    // her tune, shouted
    const sing = (list, from, up, how) => { for (const [b, x, l, m] of list) how(p.at(b + from, x), l * p.beat, m + up, b); };
    const shout = (g) => (t, d, m) => {
      p.put('horns', brass(m, d * 0.94, 0.9), t, g); p.put('horns', brass(m - 12, d * 0.94, 0.85), t, 0.7 * g);
      p.put('violins', strings(m + 12, d * 0.98, 0.95, { att: 0.03 }), t, g); p.put('violins', strings(m + 24, d * 0.98, 0.9, { att: 0.03 }), t, 0.5 * g);
      p.put('choirhi', choir(m + 12, d * 0.98, 0.95, 'a', { att: 0.05, rel: 0.25 }), t, g); p.put('choirhi', choir(m, d * 0.98, 0.95, 'a', { att: 0.05, rel: 0.25 }), t, 0.8 * g);
    };
    sing(tune(HER), 0, 0, shout(0.9)); sing(tune(HER).slice(0, -1), 48, 1, shout(1.05)); sing(tune('C#5:2 E5'), 63, 0, shout(1.05));
    sing(tune('D5:3 | F5:2 E5 | D5:3 | Bb4:2 D5 | E5:3 | G5:2 F5 | F5:3 | A4 C5 F5 | D5:3 | F5:2 D5 | E5:3 | G5:2 E5 | C#5:3 | E5 G5 Bb5 | A5:3 | G5 E5 C#5'), 16, 0, (t, d, m) => { p.put('choirhi', choir(m, d, 0.8, 'a', { att: 0.09 }), t, 0.9); p.put('violins', strings(m, d, 0.85), t, 0.8); p.put('violins', strings(m + 12, d, 0.8), t, 0.6); p.put('horns', brass(m - 12, d * 0.96, 0.7), t, 0.7); });
    sing(tune('A5:3 | F5:3 | Bb5:3 | A5:3 | Bb5:2 G5 | Eb6:3 | E6:2 Bb5 | C#6:3'), 32, 0, (t, d, m) => { p.put('box', box(m, 0.95), t, 1); p.put('box', glock(m + 12, 0.4), t, 0.25); });
    { const [st, t0] = solo(tune('A5:3 | F5:3 | Bb5:3 | A5:3 | Bb5:2 G5 | Eb5:3 | E5:2 G5 | A5:3', 32).map(([b, x, l, m]) => [p.at(b, x), l * p.beat, m, 0.7]), { vowel: 'u', to: 'o', breath: 0.25, seed: 6 }); p.put('choirhi', st, t0, 0.5, 0.2, 0); }
    sing(tune('A4:3 | A4:2 C5 | Bb4:2 D5 | C5:2 F5 | C5:2 Eb5 | D5:2 G5 | F5:2 G#5 | F5 Ab5 Bb5'), 40, 0, (t, d, m, b) => { const g = 0.45 + b * 0.08; p.put('horns', brass(m, d * 0.96, 0.5 + b * 0.05), t, g); p.put('violins', strings(m + 12, d, 0.6 + b * 0.04), t, g); p.put('choirhi', choir(m, d, 0.6 + b * 0.04, 'a'), t, g * 0.8); });
    sing(tune('A5:3 | A5:2 G5 | G5:2 F5 | F5:2 D5 | Bb5:3 | Bb5:2 A5 | A5:2 D5 | C#5 E5 G5 | F5:2 A5 | A5:2 D6 | B5:2 G5 | Bb5:2 F5 | G5:2 Bb5 | Eb6:3 | C#6:2 G5 | Bb5 G5 E5'), 64, 0, (t, d, m) => { p.put('choirhi', choir(m, d, 0.95, 'a', { att: 0.05 }), t, 1); p.put('choirhi', choir(m - 12, d, 0.95, 'a', { att: 0.05 }), t, 0.7); p.put('violins', strings(m, d, 0.95, { att: 0.03 }), t, 0.8); p.put('violins', strings(m + 12, d, 0.9, { att: 0.03 }), t, 0.8); p.put('horns', brass(m - 12, d * 0.95, 0.9), t, 1); });
    return p.finish({ target: -16.2, chords: H, glue: { thr: -15, ratio: 2.2, att: 0.015, rel: 0.14 }, hall: { rt: 2.4, pre: 0.02, bright: 6800, high: 0.36, seed: 22, build: 0.03 } });
  },

  // ------------------------------------------------------------------ the menu: somebody left the music box open. The stem mel is the box alone: it also plays while she kneels
  title() {
    const p = new Piece('title', { bpm: 84, bars: 16, seed: 3, tail: 6 });
    p.part('pad', 'base', -26, { send: 0.6 }).part('sub', 'base', -29, { send: 0.3 }).part('harp', 'base', -29, { send: 0.55, pan: -0.35 }).part('hum', 'base', -25, { send: 0.75, pan: -0.15 }).part('clock', 'base', -41, { send: 0.3, pan: 0.4 }).part('box', 'mel', -20, { send: 0.45, pan: 0.08 });
    const H = chords(HERS);
    for (let b = 0; b < 16; b++) {
      const h = H[b], t = p.at(b);
      for (const m of voicing(h, 50, 72, 4, 60)) p.put('pad', strings(m, p.bar * 1.05, 0.26, { att: 0.7, rel: 0.9 }), t, 0.8, (m - 60) * 0.05);
      for (const m of voicing(h, 57, 76, 2, 66)) p.put('pad', choir(m, p.bar * 1.05, 0.28, 'u', { att: 0.7, rel: 0.9 }), t, 0.6, (m - 66) * -0.06);
      p.put('sub', strings(low(h.bass, 33), p.bar * 1.02, 0.3, { att: 0.5, rel: 0.7 }), t, 1);
      voicing(h, 55, 79, 4, 67).forEach((m, i) => { if (b % 2 || i < 2) p.put('harp', harp(m, 0.5), p.at(b, 1 + i * 0.5), 0.7, 0, 0.02); });
      for (let i = 0; i < 3; i++) p.put('clock', tick(1), p.at(b, i), i ? 0.6 : 1);
    }
    for (const [b, x, l, m] of tune(HER)) {
      const late = b % 4 === 3 ? 0.05 : 0, v = voicing(H[b], 62, 78, 3, 69); p.put('box', box(m + 12, 0.9), p.at(b, x) + late, x === 0 ? 1 : 0.8, 0, 0.012);
      if (l >= 2) p.put('box', box(v[0], 0.35), p.at(b, x + 1), 0.45, 0, 0.015); if (l === 3) p.put('box', box(v[2], 0.35), p.at(b, 2), 0.4, 0, 0.015); if (x === 0) p.put('box', box(low(H[b].bass, 50), 0.4), p.at(b), 0.5, 0, 0.01);
    }
    const [st, from] = solo(tune(HER).filter((n) => n[0] >= 8).map(([b, x, l, m]) => [p.at(b, x), l * p.beat, m + 12, 0.7]), { vowel: 'u', to: 'u', breath: 0.22, glide: 0.14, seed: 3 }); p.put('hum', st, from, 1, 0, 0);
    return p.finish({ target: -20, chords: H, hall: { rt: 4, pre: 0.03, bright: 5200, high: 0.3, seed: 23, build: 0.05 } });
  },

  // ------------------------------------------------------------------ she comes down (lands at 1.8 s), curtsies, and the waltz begins at 6.6 s
  intro() {
    const p = new Piece('intro', { bpm: 150, len: 6.6, loop: false, tail: 3, seed: 4 });
    p.part('air', 'all', -24, { send: 0.4 }).part('harp', 'all', -23, { send: 0.5 }).part('hit', 'all', -14, { send: 0.4 }).part('low', 'all', -21, { send: 0.35 }).part('str', 'all', -21, { send: 0.4 }).part('box', 'all', -21, { send: 0.45 }).part('choir', 'all', -22, { send: 0.5 }).part('roll', 'all', -22, { send: 0.3 });
    p.put('air', riser(1.8, 1, { f0: 300, f1: 6500 }), 0); p.put('air', cymSwell(1.8, 0.8), 0, 0.5);
    [94, 93, 89, 86, 82, 81, 77, 74, 70, 69, 65, 62].forEach((m, i) => p.put('harp', harp(m, 0.8), 0.25 + i * 0.12, 0.5 + i * 0.04, 0.6 - i * 0.1));
    for (const m of [50, 57, 62, 65, 69]) p.put('str', trem(m, 1.75, 0.6, { att: 1.4, rel: 0.1, swellTo: 1.6 }), 0, 0.6, (m - 60) * 0.04);
    p.put('hit', cassa(1), 1.8, 1); p.put('hit', timp(38, 1), 1.8, 0.8); p.put('hit', tubular(62, 1), 1.8, 0.5); p.put('hit', crash(1), 1.8, 0.4);
    const H = chords('Dm Dm Bb Em7b5 A7'), at = (b, x = 0) => 1.8 + (b * 3 + x) * p.beat;
    for (let b = 0; b < 4; b++) {
      const h = H[b + 1]; for (const m of [low(h.bass, 33), low(h.bass, 45)]) p.put('low', strings(m, p.bar * 1.02, 0.55, { att: 0.05 }), at(b), 0.8); p.put('low', pizz(low(h.bass, 33), 1), at(b), 0.9);
      for (const m of voicing(h, 55, 74, 4, 63)) { p.put('str', trem(m, p.bar, 0.35 + b * 0.13, { swellTo: 1.2 }), at(b), 0.5 + b * 0.14, (m - 63) * 0.05); p.put('choir', choir(m, p.bar, 0.5 + b * 0.1, b < 2 ? 'u' : 'o', { swellTo: 1.2 }), at(b), 0.5 + b * 0.15, (m - 63) * -0.05); }
      for (const x of [1, 2]) for (const m of voicing(h, 57, 74, 3, 64)) p.put('str', pizz(m, 0.7), at(b, x), 0.7);
    }
    for (const [b, x, , m] of tune('A5:2 F5 | Bb5:2 A5 | E5 G5 Bb5 | C#6:2 E6')) { p.put('box', box(m, 0.95), at(b, x), 1); p.put('box', box(m + 12, 0.5), at(b, x), 0.4); }
    for (let i = 0; i < 24; i++) p.put('roll', timp(45, 1), at(2) + i * 0.1, 0.1 + 0.9 * (i / 24) ** 2); for (let i = 0; i < 12; i++) p.put('roll', snare(1), at(3) + i * 0.1, 0.05 + 0.3 * (i / 12) ** 2);
    p.put('air', cymSwell(2.4, 0.9), 4.2, 0.8);
    return Object.assign(p.finish({ target: -17.5, chords: H }), { zero: 0.6 });
  },

  // ------------------------------------------------------------------ the mask cracks (it falls at 2.9 s), she roars (3.27 s), and at 6.0 s phase two
  change() {
    const p = new Piece('change', { bpm: 180, len: 6, loop: false, tail: 3, seed: 5 });
    p.part('box', 'all', -21, { send: 0.5 }).part('str', 'all', -20, { send: 0.4 }).part('heart', 'all', -22, { send: 0.25 }).part('hit', 'all', -12, { send: 0.45 }).part('roar', 'all', -15.5, { send: 0.45 }).part('drums', 'all', -16, { send: 0.22 }).part('air', 'all', -22, { send: 0.3 });
    // the music box runs down while the strings pile up next to each other
    [[0.25, 81], [0.75, 77], [1.3, 82], [1.95, 81], [2.65, 77]].forEach(([t, m], i) => p.put('box', box(m, 0.9).map((c) => D.resample(c, 1 - i * 0.035)), t, 1));
    [62, 63, 65, 66, 69, 70, 74, 75, 78, 81].forEach((m, i) => p.put('str', trem(m, 2.78 - i * 0.22, 0.75, { att: 0.5, rel: 0.06, swellTo: 1.7 }), i * 0.22, 0.6, (i % 2 ? 1 : -1) * 0.08 * i));
    for (const m of [28, 38]) p.put('str', trem(m, 2.8, 0.7, { att: 0.8, rel: 0.05, swellTo: 1.8 }), 0, 0.9);
    for (const t of [0, 0.7, 1.3, 1.8, 2.2, 2.55]) { p.put('heart', cassa(1), t, 0.8); p.put('heart', cassa(1), t + 0.2, 0.45); }
    p.put('air', riser(2.85, 1, { f0: 200, f1: 7500, tone: 220 }), 0);
    const R = 3.27;
    p.put('hit', cassa(1), R, 1.1); p.put('hit', taiko(1), R, 1); p.put('hit', crash(1), R, 0.7); p.put('hit', anvil(1), R, 0.5); p.put('hit', tubular(50, 1), R, 0.6);
    for (const m of [26, 38, 45, 50, 51, 57, 62, 63]) p.put('roar', brass(m, 2.4, 1.1, { att: 0.02, swellTo: 1.2 }), R, 0.7, (m - 45) * 0.02);
    for (const m of [50, 51, 57, 62, 63, 69, 74, 75]) p.put('roar', choir(m, 2.5, 1.1, 'a', { att: 0.03, swellTo: 1.2 }), R, 0.9, (m - 62) * 0.04);
    for (const m of [38, 50, 57, 62, 63]) p.put('roar', organ(m, 2.5, 0.9), R, 0.5);
    for (let i = 0; i < 12; i++) { const t = 4 + i / 6, k = i / 12; p.put('drums', taiko(1), t, 0.5 + 0.6 * k); if (i > 3) p.put('drums', snare(1), t, 0.2 + 0.4 * k); if (i > 5) p.put('drums', taikoHi(1), t + 1 / 12, 0.3 + 0.5 * k, i % 2 ? 0.4 : -0.4); }
    p.put('air', cymSwell(2, 1), 4, 1); p.put('air', riser(1.95, 1, { f0: 300, f1: 9000 }), 4, 0.8);
    return p.finish({ target: -15.5 });
  },

  // ------------------------------------------------------------------ you fell asleep
  death() {
    const p = new Piece('death', { bpm: 60, len: 11, loop: false, tail: 3, seed: 6 });
    p.part('box', 'all', -20, { send: 0.55 }).part('pad', 'all', -23, { send: 0.6 }).part('low', 'all', -20, { send: 0.4 }).part('hum', 'all', -24, { send: 0.7 });
    let t = 0.1;
    [[81, 0.62], [77, 0.36], [82, 0.72], [81, 0.45], [77, 0.85], [74, 0.6], [76, 0.7], [77, 1.0], [74, 1.5], [69, 1.9]].forEach(([m, d], i) => { p.put('box', box(m, 1 - i * 0.05).map((c) => D.resample(c, 1 - i * 0.004)), t, 1); if (i % 3 === 0) p.put('box', box(m - 12, 0.4), t + 0.02, 0.5); t += d; });
    p.put('low', cassa(1), 0.05, 0.8); p.put('low', tubular(50, 1), 0.05, 0.6); for (const m of [28, 38]) p.put('low', strings(m === 28 ? 26 : m, 3.7, 0.5, { att: 0.3, rel: 1.4 }), 0, 0.8);
    for (const [at, ms] of [[0, [50, 57, 62, 65]], [3, [46, 58, 62, 65, 69]], [6, [50, 57, 60, 65, 76]]]) for (const m of ms) { p.put('pad', strings(m, 3.2, 0.3, { att: 0.7, rel: 1.2 }), at, 0.8, (m - 60) * 0.05); p.put('pad', choir(m, 3.2, 0.35, 'u', { att: 0.8, rel: 1.3 }), at, 0.7, (m - 60) * -0.05); }
    const [st, t0] = solo([[4.4, 1.2, 77, 0.6], [5.7, 1, 76, 0.6], [6.8, 2.6, 74, 0.6]], { vowel: 'u', to: 'u', breath: 0.3, glide: 0.2, seed: 8 }); p.put('hum', st, t0, 1);
    return p.finish({ target: -20, hall: { rt: 4, pre: 0.03, bright: 5000, high: 0.3, seed: 23, build: 0.05 } });
  },

  // ------------------------------------------------------------------ morning: the same tune, and now the third is a major one (the sun is up at 4.6 s). The stem her only plays if you paid her
  victory() {
    const p = new Piece('victory', { bpm: 80, len: 44, loop: false, tail: 4, seed: 7 });
    p.part('box', 'all', -21, { send: 0.5, pan: 0.1 }).part('str', 'all', -20, { send: 0.45 }).part('choir', 'all', -23, { send: 0.55 }).part('harp', 'all', -26, { send: 0.45, pan: -0.35 }).part('bass', 'all', -23, { send: 0.25 }).part('horn', 'all', -23, { send: 0.55, pan: 0.25 }).part('swell', 'all', -27, { send: 0.4 }).part('glow', 'all', -27, { send: 0.5, pan: 0.3 })
      .part('hum', 'her', -21, { send: 0.6, pan: -0.15 }).part('bells', 'her', -26, { send: 0.6, pan: 0.2 });
    const T = 4.6, at = (b, x = 0) => T + (b * 3 + x) * p.beat;
    p.put('str', strings(81, 4.4, 0.25, { att: 1.2, rel: 0.6 }), 0, 0.5); p.put('str', strings(69, 4.4, 0.25, { att: 1.6, rel: 0.6 }), 0, 0.5);
    [[0.6, 81], [1.5, 77], [2.5, 82], [3.5, 81]].forEach(([t, m]) => p.put('box', box(m, 0.8), t, 0.8)); p.put('swell', cymSwell(2.6, 0.8), T - 2.6, 1);
    voicing(chords('A7')[0], 57, 93, 9, 75).forEach((m, i) => p.put('harp', harp(m, 0.7), T - 0.95 + i * 0.1, 0.8, -0.4 + i * 0.1));
    const H = chords('D G/D D D/C# Bm G Em7 A7 D G/D Bm7 G Em7 A7 D D'), morning = 'A4:2 F#4 | B4:2 A4 | F#4:3 | r D4 E4 | F#4:2 D4 | G4:2 F#4 | E4:3 | C#4:3 | A4:2 F#4 | B4:2 A4 | D5:3 | E5:2 D5 | C#5:2 A4 | B4 G4 E4 | D4:3';
    H.forEach((h, b) => {
      const t = at(b), g = b < 8 ? 0.8 : b < 14 ? 1.1 : 0.8;
      p.put('bass', strings(low(h.bass, 38), p.bar * 1.03, 0.45, { att: 0.15, rel: 0.6 }), t, g); p.put('bass', pizz(low(h.bass, 38), 0.8), t, 0.6); if (b >= 8) p.put('bass', strings(low(h.bass, 26), p.bar * 1.03, 0.45, { att: 0.2, rel: 0.6 }), t, 0.8);
      for (const m of voicing(h, 54, 76, 4, 64)) { p.put('str', strings(m, p.bar * 1.05, b < 8 ? 0.42 : 0.58, { att: b === 0 ? 0.08 : 0.3, rel: 0.8 }), t, g * 0.6, (m - 64) * 0.05); p.put('choir', choir(m, p.bar * 1.05, 0.5, b < 8 ? 'u' : 'a', { att: 0.4, rel: 0.8 }), t, g * 0.7, (m - 64) * -0.05); }
      if (b < 14) { const v = voicing(h, 57, 88, 6, 70); [0, 2, 1, 3, 2, 4].forEach((i, j) => p.put('harp', harp(v[i], 0.55), at(b, j / 2), 0.7, 0, 0.012)); }
      if (b < 15) p.put('bells', tubular(low(h.pcs[0], 62), 0.6), t, b % 4 ? 0.35 : 0.8);
    });
    for (const [b, x, l, m] of tune(morning)) {
      const t = at(b, x) + (b >= 13 ? 0.06 : 0); p.put('box', box(m + 12, 0.9), t, 1, 0, 0.01); p.put('glow', celesta(m + 24, 0.5), t, 0.6, 0, 0.01);
      if (b >= 8) { p.put('str', strings(m + 12, l * p.beat * 1.02, 0.6, { att: 0.12, rel: 0.4 }), t, 0.9, -0.2); p.put('horn', brass(m, l * p.beat * 0.98, 0.34, { att: 0.12, rel: 0.3 }), t, 0.8); }
    }
    const [st, t0] = solo(tune(morning).map(([b, x, l, m]) => [at(b, x), l * p.beat, m + 12, 0.65 + (b >= 8 ? 0.15 : 0)]), { vowel: 'u', to: 'a', breath: 0.2, glide: 0.13, seed: 12 }); p.put('hum', st, t0, 1);
    // the last thing you hear is the music box stopping
    [[14, 1, 81], [14, 2, 86], [15, 0.2, 90], [15, 1.6, 93], [16, 0.6, 98]].forEach(([b, x, m], i) => p.put('box', box(m, 0.7 - i * 0.07), at(b, x), 0.7));
    return Object.assign(p.finish({ target: -18.5, chords: chords('Dm D').concat(H), hall: { rt: 3.6, pre: 0.03, bright: 7000, high: 0.36, seed: 24, build: 0.045 } }), { zero: T - 2 * p.bar });
  },
};

// ------------------------------------------------------------------ what grows in both of them
// A third hand for the two fights, a stem of its own that comes up with the rot: her tune on a music box that is losing its teeth,
// flies in the violins, and a cello that cannot hold its note.
const DULL = (r) => { const x = D.modal(0.22, [[r.in(170, 230), 1, 0.05], [r.in(410, 520), 0.6, 0.03], [r.in(900, 1250), 0.3, 0.012]], 0.0006), y = D.mul(D.bp(D.white(0.09, r), 900, 0.8), D.decay(0.09, 0.012)); D.add(x, y, 0.004, 0.8); return [x, D.copy(x)]; };
function decay(of, { bpm, bars, seed, H, lines, sect, up }) {
  const p = new Piece(`${of}_rot`, { bpm, bars, seed }), r = D.rng(seed * 77);
  p.part('box', 'rot', -19, { send: 0.3, pan: 0.3 }).part('stuck', 'rot', -25, { send: 0.12, pan: 0.3 }).part('flies', 'rot', -24.5, { send: 0.3, pan: -0.35 }).part('sag', 'rot', -22.5, { send: 0.3, pan: -0.1 }).part('wet', 'rot', -29, { send: 0.25 });
  // the box runs a third of a semitone flat, limps, drops notes and sticks on others
  lines.forEach(([b, x, l, m], i) => {
    const flat = m + up - 0.36 - 0.1 * r(), late = 0.02 + 0.05 * r(), t = p.at(b, x) + late, gone = i % 5 === 3 || r() < 0.1;
    if (gone) { p.put('stuck', DULL(r), t, 1); return; }
    p.put('box', box(Math.round(flat * 10) / 10, 0.9), t, 1); p.put('box', box(m + up - 11, 0.5), t + 0.012, 0.42);      // and a wrong one hangs on to it
    if (l >= 2 && i % 3 !== 1) for (let k = 1; k <= (l === 3 ? 5 : 3); k++) { const at = t + k * p.beat / 3; if (k % 3 === 2) p.put('stuck', DULL(r), at, 0.6); else p.put('box', box(Math.round((flat - 0.14 * k) * 10) / 10, 0.8), at, 0.6 - 0.07 * k); }
  });
  for (let b = 0; b < bars; b++) {
    const h = H[b], s = sect(b), root = low(h.bass, 38);
    // the cello lets go of every other bass note and slides into the crack below it
    if (b % 2 === 0) {
      const d = p.bar * 1.9, f0 = D.mtof(root), f = D.env(d, [[0, f0], [d * 0.35, f0], [d, f0 * 2 ** (-(b % 8 === 6 ? 3 : 1.4) / 12), 0.6]]), st = [0, 1].map((c) => {
        const w = D.wander(d, 4.5, r), g = D.copy(f); for (let i = 0; i < g.length; i++) g[i] *= 1 + 0.006 * w[i] + (c ? 0.0035 : 0);
        const y = D.saw(d, g); D.add(y, D.saw(d, D.amp(D.copy(g), 1.0595)), 0, 0.45); D.lp(y, 950, 0.8); D.drive(y, 1.6); return D.mul(y, D.swell(d, 0.3, 1.2));
      });
      p.put('sag', st, p.at(b), s === 'C' ? 0.6 : 1);
    }
    // the flies: up and down in half steps, never quite on the note, thicker towards the end of every eight bars
    if (b % 4 >= 2 || s === 'T' || s === 'E') {
      const mid = voicing(h, 74, 90, 3, 81)[b % 3], n = 24, d = p.bar / n;
      for (const [v, q] of [[0, -0.4], [1, 0.5]]) {
        const len = p.bar * 1.05, w = D.wander(len, 7, r), f = D.buf(len), y0 = r() * 6;
        for (let i = 0; i < f.length; i++) { const t = i / D.SR, z = Math.round(2.6 * Math.sin(y0 + t / d * 0.55 + v) + 1.2 * Math.sin(t / d * 0.21 + y0)); f[i] = D.mtof(mid - v * 5 + z + 0.35 * w[i]); }
        const y = D.saw(len, f); for (let i = 0; i < y.length; i++) y[i] *= 0.55 + 0.45 * Math.sin(D.TAU * (27 + 5 * v) * i / D.SR + y0); D.bp(y, 2300, 0.7); D.fade(y, 0.2, 0.25); D.mul(y, D.swell(len, 0.55, 1.4));
        p.put('flies', [y, D.copy(y)], p.at(b), 1, q);
      }
    }
    // something drips on the offbeats, and a soft tooth gives way before the end of a phrase
    for (const x of b % 2 ? [0.5, 1.75] : [1.5]) { const f = r.in(520, 1150), y = D.sine(0.13, D.env(0.13, [[0, f], [0.13, f * 1.9]])); D.mul(y, D.decay(0.13, 0.022, 0.003)); p.put('wet', [y, D.copy(y)], p.at(b, x), r.in(0.5, 1), r.in(-0.8, 0.8)); }
    if (b % 4 === 3) { const y = D.mul(D.lp(D.white(0.4, r), 1500), D.decay(0.4, 0.07, 0.01)); for (let i = 0; i < y.length; i++) y[i] *= Math.sin(i * 0.0031 + 9 * Math.sin(i * 0.00043)) > 0 ? 1 : 0.1; p.put('wet', [y, D.copy(y)], p.at(b, 2), 1.4, r.in(-0.5, 0.5)); }
  }
  return p.finish({ target: of === 'phase1' ? -20.5 : -19.5, q: 4, hall: { rt: 1.9, pre: 0.02, bright: 4200, high: 0.28, seed: 31, build: 0.03 } });
}
const shift = (list, from, up = 0) => list.map(([b, x, l, m]) => [b + from, x, l, m + up]);
// And the other way round: a stem that has to be earned. As long as nothing touches the knight a trumpet of his own climbs over the waltz,
// it sings where her tune holds still and holds where her tune moves.
function hero(of, { bpm, bars, seed, H, lift, target }) {
  const p = new Piece(`${of}_hero`, { bpm, bars, seed }), line = [];
  p.part('trumpet', 'hero', -18, { send: 0.36, pan: 0.1 }).part('strings', 'hero', -21, { send: 0.36, pan: -0.25 }).part('voice', 'hero', -22, { send: 0.5, pan: -0.1 }).part('bells', 'hero', -25, { send: 0.45, pan: 0.3 }).part('sparks', 'hero', -28, { send: 0.4, pan: 0.35 });
  const inside = (h, lo, hi, all) => { const set = new Set(h.pcs.map((x) => (x + 120) % 12)); if (all) for (const x of [2, 4, 5, 7, 9, 10, 0]) if (!set.has((x + 1) % 12) && !set.has((x + 11) % 12)) set.add(x); const out = []; for (let m = lo; m <= hi; m++) if (set.has(m % 12)) out.push(m); return out; };
  const near = (list, to, not) => list.filter((m) => m !== not).reduce((a, m) => (Math.abs(m - to) < Math.abs(a - to) ? m : a), 999);
  const aim = (b) => 68 + lift(b) + 8 * Math.sin(Math.PI * ((b % 8) + 0.5) / 8), top = Array.from({ length: bars }, (_, b) => 0);
  let last = 0; for (let b = 0; b < bars; b++) last = top[b] = near(inside(H[b], 60, 84), aim(b) * 0.7 + (last || aim(b)) * 0.3, b % 2 ? last : -1);
  for (let b = 0; b < bars; b++) {
    const a = top[b], z = top[(b + 1) % bars], way = inside(H[b], 58, 86, true);
    if (b % 4 === 2) { const m1 = near(way, a + (z - a) / 3, a), m2 = near(way, a + (z - a) * 0.7 + Math.sign(z - a || 1), m1); line.push([b, 0, 1, a], [b, 1, 1, m1], [b, 2, 1, m2]); }
    else if (b % 4 === 1) line.push([b, 0, 2, a], [b, 2, 0.5, near(way, (a + z) / 2, a)], [b, 2.5, 0.5, near(way, z + (z > a ? -2 : 2), z)]);
    else line.push([b, 0, b % 8 === 7 ? 2.5 : 3, a]);
  }
  for (const [b, x, l, m] of line) {
    const t = p.at(b, x), d = l * p.beat;
    p.put('trumpet', brass(m, d * 0.95, 0.9, { att: 0.035 }), t, 1); if (l >= 2) p.put('trumpet', brass(near(inside(H[b], 52, 80), m - 5, m), d * 0.95, 0.75, { att: 0.05 }), t, 0.55);
    p.put('strings', strings(m + 12, d, 0.85, { att: 0.05 }), t, 1); p.put('strings', strings(m, d, 0.8, { att: 0.05 }), t, 0.6);
    p.put('bells', glock(m + 12, 0.6), t, x === 0 ? 1 : 0.6);
  }
  const [st, t0] = solo(line.map(([b, x, l, m]) => [p.at(b, x), l * p.beat, m + 12 > 88 ? m : m + 12, 0.85]), { vowel: 'a', to: 'o', breath: 0.14, seed: seed + 3 }); p.put('voice', st, t0, 1, 0, 0);
  for (let b = 0; b < bars; b++) { if (b % 4 === 0) p.put('bells', tubular(low(H[b].bass, 50), 0.8), p.at(b), 1.1); const v = voicing(H[b], 76, 98, 5, 86); [0, 1, 2, 3, 4, 3].forEach((k, j) => p.put('sparks', celesta(v[k] ?? v[0], 0.6), p.at(b, j / 2), j ? 0.6 : 0.9, (j - 2.5) * 0.12)); }
  return p.finish({ target, q: 4 });
}
// Everything she has left: triplets on the low drums that never let go, a bell on every other bar, and a choir that climbs over four bars and starts again a step too high
function rage(of, { bpm, bars, seed, H, target }) {
  const p = new Piece(`${of}_storm`, { bpm, bars, seed }), r = D.rng(seed * 77);
  p.part('drums', 'storm', -16, { send: 0.2 }).part('timp', 'storm', -20, { send: 0.26, pan: -0.15 }).part('roll', 'storm', -25, { send: 0.24, pan: 0.15 }).part('choir', 'storm', -18.5, { send: 0.46 }).part('low', 'storm', -21, { send: 0.3 }).part('bell', 'storm', -22, { send: 0.5, pan: 0.2 });
  for (let b = 0; b < bars; b++) {
    const h = H[b], t = p.at(b), q = b % 4, root = low(h.bass, 38);
    for (let i = 0; i < 9; i++) { const v = i === 0 ? 1.1 : i % 3 === 0 ? 0.8 : 0.4 + 0.1 * (i % 3); p.put('drums', i % 3 === 2 && b % 2 ? taikoHi(v) : taiko(v), p.at(b, i / 3), v, (i % 3 - 1) * 0.35, 0.003); }
    if (b % 2 === 0) p.put('drums', cassa(1), t, 1);
    for (const [x, v] of q === 3 ? [[0, 1], [1, 0.8], [2, 0.8], [2.5, 0.9]] : [[0, 1], [1.5, 0.7]]) p.put('timp', timp(root, v), p.at(b, x), v);
    if (q >= 2) for (let i = 0; i < 12; i++) p.put('roll', snare(0.9), p.at(b, i / 4), 0.25 + 0.75 * ((q - 2) * 12 + i) / 24, r.in(-0.1, 0.1));
    for (const m of voicing(h, 60 + q * 3, 80 + q * 3, 3, 67 + q * 4)) p.put('choir', choir(m, p.bar * 1.02, 0.6 + 0.12 * q, q === 3 ? 'e' : 'a', { att: 0.05, swellTo: 1.25 }), t, 0.75 + 0.12 * q, (m - 70) * 0.04);
    p.put('low', brass(low(h.bass, 33), p.bar * 0.94, 0.8, { att: 0.06, swellTo: 1.3 }), t, 0.9); p.put('low', organ(root, p.bar * 0.98, 0.7), t, 0.7);
    if (b % 2 === 0) p.put('bell', tubular(low(h.bass, 50), 1), t, b % 8 ? 0.8 : 1.1);
    if (b % 8 === 0) p.put('bell', crash(1), t, 0.8);
  }
  return p.finish({ target, q: 4 });
}
Object.assign(PIECES, {
  phase1_rot: () => decay('phase1', { bpm: 150, bars: 64, seed: 41, up: 12, sect: (b) => (b < 16 ? 'A' : b < 32 ? 'B' : b < 48 ? 'T' : b < 56 ? 'C' : 'U'),
    H: H1,
    lines: [...tune(HER), ...tune('r A4 F4 | r:3 | r A4 G4 | r:3 | r A4 F4 | r:3 | r B4 D5 | r B4 G#4 | r Bb4 F4 | r:3 | r Bb4 G4 | r:3 | r D5 E4 | r C#5 E4 | r D5 Bb4 | r C#5 A4', 16), ...shift(tune(HER), 32), ...tune('r:3 | A4 F4 r | r:3 | Bb4 A4 r | r:3 | D5 Bb4 G4 | r:3 | C#5:3 | A4:2 F4 | A4:2 F4 | Bb4:2 G4 | Bb4:2 G4 | Bb4 G4 E4 | B4 G#4 F4 | D5:3 | C#5:3', 48)] }),
  phase1_hero: () => hero('phase1', { bpm: 150, bars: 64, seed: 51, H: H1, target: -19, lift: (b) => (b < 16 ? 0 : b < 32 ? 1 : b < 48 ? 3 : b < 56 ? -2 : (b - 56) * 0.6) }),
  phase2_hero: () => hero('phase2', { bpm: 180, bars: 80, seed: 52, H: H2, target: -18, lift: (b) => (b < 16 ? 1 : b < 32 ? 2 : b < 40 ? -2 : b < 48 ? (b - 40) * 0.6 : 4) }),
  phase2_storm: () => rage('phase2', { bpm: 180, bars: 80, seed: 62, H: H2, target: -17.5 }),
  phase2_rot: () => decay('phase2', { bpm: 180, bars: 80, seed: 42, up: 12, H: H2, sect: (b) => (b < 16 ? 'A' : b < 32 ? 'B' : b < 40 ? 'C' : b < 48 ? 'U' : b < 64 ? 'T' : 'E'),
    lines: [...tune(HER), ...tune('r A4 F4 | r:3 | r Bb4 G4 | r:3 | r C5 E4 | r:3 | r A4 C5 | r:3 | r D5 F4 | r:3 | r Bb4 E4 | r:3 | r C#5 G4 | r:3 | r A4 D4 | r C#5 Bb4', 16), ...tune('r F4 D4 | A4:3 | r G4 F4 | Bb4:3 | r Bb4 G4 | Bb4:3 | r G4 E4 | A4:3 | A4:3 | r:3 | Bb4:3 | r:3 | C5:3 | r D5 G4 | r F4 G#4 | Bb4 G#4 F4', 32), ...shift(tune(HER).slice(0, -1), 48, 1), ...tune('A4:3 | r A4 F4 | r:3 | r G4 D4 | D5:3 | r Bb4 F4 | Bb4:3 | r G4 E4 | r:3 | A4:2 F4 | D5:3 | r D5 B4 | Bb4:3 | r Bb4 G4 | Eb5:3 | r C#5 G4 | Bb4 G4 E4', 63)] }),
});

const bankFile = path.join(D.OUT, 'bank.json');
const want = process.argv.slice(2).filter((a) => PIECES[a]);
for (const name of want) {
  const t = Date.now(), info = PIECES[name]();
  writeFileSync(path.join(D.TMP, `music_${name}.json`), JSON.stringify(info));
  console.log(name, 'took', ((Date.now() - t) / 1000).toFixed(1) + 's');
}
// several of these may run side by side, so the manifest is written in one go from the notes everybody left
const bank = JSON.parse(readFileSync(bankFile, 'utf8')); bank.music ||= {};
for (const n of ['title', 'intro', 'phase1', 'change', 'phase2', 'death', 'victory']) { const f = path.join(D.TMP, `music_${n}.json`); if (existsSync(f)) bank.music[n] = JSON.parse(readFileSync(f, 'utf8')); }
for (const n of ['phase1', 'phase2']) for (const k of ['rot', 'hero', 'storm']) { const f = path.join(D.TMP, `music_${n}_${k}.json`); if (bank.music[n] && existsSync(f)) bank.music[n].stems[k] = Object.values(JSON.parse(readFileSync(f, 'utf8')).stems)[0]; }
writeFileSync(bankFile, JSON.stringify(bank));
