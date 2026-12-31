// Odontia speaks. A small formant synthesiser: a glottal pulse and breath go through a throat of five resonances
// whose shape follows the phonemes. She is several voices at once: a mother, a whisper, something underneath,
// and, once the mask is off, the children whose teeth she wears.

import { SR, rng, finish } from './synth.js';
const TAU = Math.PI * 2;

// [F1, F2, F3] for a woman's mouth
const VOWEL = {
  IY: [310, 2790, 3310], IH: [430, 2480, 3070], EH: [610, 2330, 2990], AE: [860, 2050, 2850], AA: [850, 1220, 2810], AO: [590, 920, 2710],
  UH: [470, 1160, 2680], UW: [370, 950, 2670], AH: [760, 1400, 2780], ER: [500, 1640, 1960], AX: [550, 1550, 2750],
};
const GLIDE2 = { // vowels that move
  EY: [[540, 2380, 3000], [350, 2720, 3200]], AY: [[860, 1350, 2700], [420, 2400, 3000]], OW: [[570, 1050, 2700], [400, 880, 2650]],
  AW: [[860, 1450, 2700], [470, 1000, 2650]], OY: [[560, 900, 2650], [420, 2350, 2950]],
};
const SONOR = { W: [330, 750, 2500, 0.55, 0.07], Y: [290, 2700, 3300, 0.6, 0.06], R: [380, 1250, 1700, 0.6, 0.075], L: [370, 1250, 2950, 0.6, 0.075], M: [280, 1000, 2400, 0.42, 0.085], N: [280, 1800, 2700, 0.42, 0.075], NG: [280, 2200, 2800, 0.4, 0.085] };
const FRIC = { // noise centre, q, amount, voicing, length, tongue position (F1, F2, F3)
  S: [7000, 1.5, 0.42, 0, 0.115, 320, 1850, 2900], Z: [6800, 1.5, 0.28, 0.4, 0.09, 300, 1850, 2900], SH: [3300, 1.5, 0.5, 0, 0.12, 330, 2100, 2800], ZH: [3200, 1.5, 0.35, 0.4, 0.08, 330, 2100, 2800],
  F: [7600, 0.5, 0.16, 0, 0.1, 340, 1100, 2400], V: [7000, 0.5, 0.07, 0.5, 0.065, 320, 1100, 2400], TH: [6800, 0.6, 0.15, 0, 0.1, 340, 1500, 2700], DH: [6000, 0.6, 0.05, 0.5, 0.05, 320, 1500, 2700],
};
const STOP = { // burst centre, q, amount, voiced, closure, breath after, tongue
  P: [1000, 0.7, 0.4, 0, 0.075, 0.05, 260, 900, 2300], B: [900, 0.7, 0.3, 1, 0.06, 0, 260, 900, 2300], T: [4900, 1.0, 0.75, 0, 0.065, 0.055, 280, 1950, 2950], D: [4300, 1.0, 0.45, 1, 0.045, 0, 280, 1950, 2950],
  K: [1950, 1.8, 0.8, 0, 0.07, 0.06, 280, 2000, 2700], G: [1800, 1.8, 0.5, 1, 0.055, 0, 280, 2000, 2700], CH: [3400, 1.3, 0.6, 0, 0.06, 0, 300, 2050, 2850], JH: [3200, 1.3, 0.4, 1, 0.045, 0, 300, 2050, 2850],
};
const FR = 200;                                       // parameter frames per second

function score(text, rate) {
  const frames = [], put = (sec, p) => { const n = Math.max(1, Math.round(sec * rate * FR)); for (let i = 0; i < n; i++) { const x = p.to ? i / Math.max(1, n - 1) : 0; const f = {}; for (const k in p) if (k !== 'to') f[k] = p.to && p.to[k] !== undefined ? p[k] + (p.to[k] - p[k]) * (3 * x * x - 2 * x * x * x) : p[k]; frames.push(f); } };
  const toks = text.trim().split(/\s+/).map(s => { const m = /^([A-Z]+)(\d?)(?::([\d.]+))?$/.exec(s); return m ? { p: m[1], s: +m[2] || 0, d: +m[3] || 1 } : { p: s, s: 0, d: 1 }; });
  const shape = k => { const t = toks[k]; if (!t) return null; const v = VOWEL[t.p] || GLIDE2[t.p]?.[0] || SONOR[t.p]; return v ? v.slice(0, 3) : null; };
  toks.forEach((t, i) => {
    const near = shape(i + 1) || shape(i - 1) || [500, 1500, 2700];
    const Z = { av: 0, ah: 0, af: 0, ff: 5000, fq: 1, st: t.s };
    if (t.p === '.') put(0.03, { ...Z, F1: near[0], F2: near[1], F3: near[2] });
    else if (t.p === ',') put(0.26, { ...Z, F1: near[0], F2: near[1], F3: near[2] });
    else if (t.p === '...') put(0.55, { ...Z, F1: near[0], F2: near[1], F3: near[2] });
    else if (VOWEL[t.p]) { const v = VOWEL[t.p]; put((t.s ? 0.165 : 0.085) * t.d, { ...Z, av: t.s ? 1 : 0.8, ah: 0.16, F1: v[0], F2: v[1], F3: v[2] }); }
    else if (GLIDE2[t.p]) { const [a, b] = GLIDE2[t.p]; put((t.s ? 0.22 : 0.15) * t.d, { ...Z, av: t.s ? 1 : 0.8, ah: 0.16, F1: a[0], F2: a[1], F3: a[2], to: { F1: b[0], F2: b[1], F3: b[2] } }); }
    else if (SONOR[t.p]) { const v = SONOR[t.p]; put(v[4] * t.d, { ...Z, av: v[3], ah: 0.05, F1: v[0], F2: v[1], F3: v[2] }); }
    else if (t.p === 'HH') put(0.085 * t.d, { ...Z, ah: 0.75, F1: near[0], F2: near[1], F3: near[2] });
    else if (FRIC[t.p]) { const v = FRIC[t.p]; put(v[4] * t.d, { ...Z, af: v[2], ff: v[0], fq: v[1], av: v[3], F1: v[5], F2: v[6], F3: v[7] }); }
    else if (STOP[t.p]) {
      const v = STOP[t.p], F = { F1: v[6], F2: v[7], F3: v[8] }, aff = t.p === 'CH' || t.p === 'JH';
      put(v[4] * t.d, { ...Z, av: v[3] ? 0.16 : 0, ...F });
      put(aff ? 0.075 : 0.012, { ...Z, af: v[2], ff: v[0], fq: v[1], av: aff && v[3] ? 0.3 : 0, ...F, hard: 1 });
      if (v[5]) put(v[5], { ...Z, ah: 0.55, F1: near[0], F2: near[1], F3: near[2] });
    }
  });
  for (let i = 0; i < 24; i++) frames.push({ ...frames[frames.length - 1], av: 0, ah: 0, af: 0 });
  // mouths have mass: smooth the shape a lot, loudness a little
  const n = frames.length, tr = k => Float32Array.from(frames, f => f[k]);
  const soft = (a, w, times) => { for (let q = 0; q < times; q++) { const b = a.slice(); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = -w; j <= w; j++) if (i + j >= 0 && i + j < n) { s += b[i + j]; c++; } a[i] = s / c; } } return a; };
  return { n, av: soft(tr('av'), 2, 2), ah: soft(tr('ah'), 1, 2), af: soft(tr('af'), 1, 1), ff: tr('ff'), fq: tr('fq'), st: soft(tr('st'), 9, 2), F: [soft(tr('F1'), 4, 2), soft(tr('F2'), 5, 2), soft(tr('F3'), 5, 2)] };
}

// one throat. pitch(p, stress) -> Hz
function throat(s, { pitch, size = 1, breath = 1, voice = 1, rough = 0, vib = 0.012, vibF = 5.1, seed = 1, tense = 0.4 }) {
  const N = Math.round(s.n / FR * SR), out = new Float32Array(N), rnd = rng(seed);
  const y1 = new Float64Array(5), y2 = new Float64Array(5), A = new Float64Array(5), B = new Float64Array(5), C = new Float64Array(5);
  const F = [0, 0, 0, 4150 / size, 5250 / size], W = [70, 95, 140, 240, 330];
  let ph = 0, lastFlow = 0, jit = 0, s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0, k = 1, av = 0, ah = 0, af = 0, f0 = 200, tilt = 0, sub = 0, amp = 1;
  const Tp = tense, Tn = 0.16;
  for (let i = 0; i < N; i++) {
    if ((i & 31) === 0) {
      const x = Math.min(s.n - 1.001, i / SR * FR), j = x | 0, u = x - j, L = a => a[j] + (a[Math.min(s.n - 1, j + 1)] - a[j]) * u;
      av = L(s.av); ah = L(s.ah); af = L(s.af);
      jit += 0.08 * ((rnd() - 0.5) * 2 - jit);
      const p = i / N; f0 = pitch(p, L(s.st)) * (1 + vib * Math.sin(TAU * vibF * i / SR) + jit * 0.05 + rough * (rnd() - 0.5) * 0.35);
      amp = 1 - rough * 0.45 * rnd();
      for (let q = 0; q < 3; q++) F[q] = L(s.F[q]) / size;
      if (F[0] < f0 * 1.02) F[0] = f0 * 1.02;                                    // sing high and the jaw opens
      for (let q = 0; q < 5; q++) { const c = -Math.exp(-TAU * W[q] / SR), b = 2 * Math.exp(-Math.PI * W[q] / SR) * Math.cos(TAU * Math.min(F[q], SR * 0.45) / SR); C[q] = c; B[q] = b; A[q] = 1 - b - c; }
      const g = Math.tan(Math.PI * Math.min(0.45, s.ff[j] / SR)); k = 1 / s.fq[j]; a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    ph += f0 / SR; if (ph >= 1) { ph -= 1; sub ^= 1; }
    let flow = ph < Tp ? 0.5 * (1 - Math.cos(Math.PI * ph / Tp)) : ph < Tp + Tn ? Math.cos(Math.PI * (ph - Tp) / (2 * Tn)) : 0;
    if (rough && sub) flow *= 1 - rough * 0.6;
    const d = (flow - lastFlow) * (SR / f0) * 0.09; lastFlow = flow;
    const w = rnd() * 2 - 1;
    let v = (d * av * voice * amp + w * (ah * breath * 0.42 + av * breath * 0.055 * (0.3 + flow)));
    for (let q = 0; q < 5; q++) { const y = A[q] * v + B[q] * y1[q] + C[q] * y2[q]; y2[q] = y1[q]; y1[q] = y; v = y; }
    const v3 = w - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    tilt += 0.45 * (v - tilt);
    out[i] = tilt * 1.1 + (v - tilt) * 1.7 + v1 * k * af * 0.62;                  // presence back in, consonants forward
  }
  return out;
}

const WAYS = {
  sweet: { hz: 212, fall: 0.8, rate: 1.28, breath: 1.5, whisper: 0.5, under: 0.16, kids: 0 },
  cold: { hz: 188, fall: 0.76, rate: 1.22, breath: 1.1, whisper: 0.4, under: 0.34, kids: 0 },
  sharp: { hz: 262, fall: 0.82, rate: 1.02, breath: 1.2, whisper: 0.35, under: 0.4, kids: 0, rough: 0.1 },
  shout: { hz: 330, fall: 0.8, rate: 1.15, breath: 1.4, whisper: 0.4, under: 0.6, kids: 0.2, rough: 0.28 },
  count: { hz: 206, fall: 0.86, rate: 1.24, breath: 1.7, whisper: 0.6, under: 0.22, kids: 0 },
  ghost: { hz: 230, fall: 0.9, rate: 1.45, breath: 2.6, voice: 0, whisper: 0, under: 0, kids: 0.5, bare: true },
  many: { hz: 196, fall: 0.86, rate: 1.34, breath: 1.4, whisper: 0.6, under: 0.5, kids: 0.55, bare: true },
};

// id: what the subtitle says, how it is said. `ph` is ARPAbet: 1 = stressed, :n = held, comma = pause
export const LINES = {
  // the beginning
  intro1: { text: 'Little knight.', way: 'sweet', ph: 'L IH1:1.1 T AX L . N AY1:1.4 T' },
  intro2: { text: 'Open wide.', way: 'sweet', ph: 'OW1:1.2 P AX N . W AY1:1.6 D' },
  practice: { text: 'Practice? How sweet.', way: 'sweet', ph: 'P R AE1 K T IH S , HH AW1 . S W IY1:1.4 T', rise: 1 },
  again1: { text: 'Again?', way: 'sweet', ph: 'AX G EH1:1.6 N', rise: 1 },
  again2: { text: 'You grew them back.', way: 'cold', ph: 'Y UW1 . G R UW1:1.2 . DH EH M . B AE1:1.3 K' },
  again3: { text: 'Still awake?', way: 'sweet', ph: 'S T IH1 L . AX W EY1:1.4 K', rise: 1 },
  again4: { text: 'Back to bed.', way: 'cold', ph: 'B AE1 K . T UW . B EH1:1.6 D' },
  // she remembers how the last one ended
  close1: { text: 'You were so close.', way: 'cold', ph: 'Y UW . W ER . S OW1:1.4 . K L OW1:1.5 S' },
  soon1: { text: 'So soon?', way: 'sweet', ph: 'S OW1:1.2 . S UW1:1.6 N', rise: 1 },
  milk1: { text: 'You forgot your milk.', way: 'sweet', ph: 'Y UW . F ER G AA1:1.2 T . Y AO R . M IH1:1.4 L K' },
  wider1: { text: 'Wider, this time.', way: 'sweet', ph: 'W AY1:1.4 D ER , DH IH1 S . T AY1:1.4 M' },
  where1: { text: 'Where were we?', way: 'sweet', ph: 'W EH1:1.2 R . W ER . W IY1:1.6', rise: 1 },
  clever: { text: 'Clever little tooth.', way: 'cold', ph: 'K L EH1:1.2 V ER . L IH1 T AX L . T UW1:1.5 TH' },
  favourite: { text: 'My favourite.', way: 'sweet', ph: 'M AY1 . F EY1:1.4 V R IH T' },
  // things you do
  learned: { text: 'You have learned.', way: 'cold', ph: 'Y UW1 . HH AE V . L ER1:1.6 N D' },
  dance1: { text: 'Stop dancing.', way: 'sharp', ph: 'S T AA1:1.2 P . D AE1:1.2 N S IH NG' },
  behind: { text: 'Behind me?', way: 'sharp', ph: 'B IH HH AY1:1.3 N D . M IY1:1.3', rise: 1 },
  nomilk: { text: 'No more milk.', way: 'sweet', ph: 'N OW1:1.2 . M AO1 R . M IH1:1.4 L K' },
  shy: { text: 'Shy?', way: 'sweet', ph: 'SH AY1:2', rise: 1 },
  keep: { text: 'Keep the change.', way: 'cold', ph: 'K IY1:1.2 P . DH AX . CH EY1:1.4 N JH' },
  mask: { text: 'My face!', way: 'shout', ph: 'M AY1:1.2 . F EY1:1.7 S' },
  heal1: { text: 'Milk will not save them.', way: 'cold', ph: 'M IH1 L K . W IH L . N AA1 T . S EY1 V . DH EH1:1.2 M' },
  heal2: { text: 'Drink. It makes them sweeter.', way: 'sweet', ph: 'D R IH1 NG K , IH T . M EY1 K S . DH EH M . S W IY1:1.3 T ER' },
  run1: { text: 'Come closer.', way: 'sweet', ph: 'K AH1 M . K L OW1:1.4 S ER' },
  run2: { text: 'Nobody hides from bedtime.', way: 'cold', ph: 'N OW1 B AA D IY . HH AY1:1.2 D Z . F R AH M . B EH1 D T AY1 M' },
  roll1: { text: 'Hold still.', way: 'sweet', ph: 'HH OW1:1.3 L D . S T IH1:1.4 L' },
  roll2: { text: 'This will not hurt.', way: 'sweet', ph: 'DH IH S . W IH L . N AA1 T . HH ER1:1.5 T' },
  tooth1: { text: 'Mine.', way: 'sweet', ph: 'M:1.5 AY1:1.7 N' },
  tooth2: { text: 'I always pay.', way: 'sweet', ph: 'AY1 . AO1:1.2 L W EY Z . P EY1:1.5' },
  tooth3: { text: 'One more.', way: 'cold', ph: 'W AH1:1.2 N . M AO1:1.5 R' },
  few1: { text: 'So few left.', way: 'sweet', ph: 'S OW1:1.3 . F Y UW1:1.2 . L EH1 F T' },
  few2: { text: 'Nearly all mine.', way: 'cold', ph: 'N IH1 R L IY . AO1:1.2 L . M AY1:1.5 N' },
  back1: { text: 'Give those back.', way: 'sharp', ph: 'G IH1 V . DH OW1:1.2 Z . B AE1:1.2 K' },
  thief: { text: 'Thief!', way: 'shout', ph: 'TH:1.2 IY1:1.8 F' },
  silver: { text: 'My silver!', way: 'shout', ph: 'M AY1:1.2 . S IH1:1.3 L V ER:1.4' },
  parry1: { text: 'Clever teeth.', way: 'cold', ph: 'K L EH1 V ER . T IY1:1.4 TH' },
  parry2: { text: 'Do that again.', way: 'cold', ph: 'D UW1 . DH AE1 T . AX G EH1:1.4 N' },
  wait: { text: 'Not yet.', way: 'sweet', ph: 'N AA1:1.3 T . Y EH1:1.4 T' },
  greed: { text: 'Look what you dropped.', way: 'sweet', ph: 'L UH1:1.2 K . W AH T . Y UW . D R AA1:1.3 P T' },
  // moves that announce themselves
  aah: { text: 'Say aah.', way: 'sweet', ph: 'S EY1 . AA1:2.6' },
  pillow: { text: 'Under the pillow.', way: 'cold', ph: 'AH1 N D ER . DH AX . P IH1:1.2 L OW1' },
  // she changes
  enough: { text: 'Enough!', way: 'shout', ph: 'IH N AH1:1.9 F' },
  look: { text: 'Look at them all.', way: 'many', ph: 'L UH1:1.3 K . AE T . DH EH1 M . AO1:1.9 L' },
  notyet: { text: 'Not yet. Not yet.', way: 'many', ph: 'N AA1 T . Y EH1 T , N AA1 T . Y EH1:1.3 T' },
  // endings
  dead1: { text: 'Sweet dreams.', way: 'sweet', ph: 'S W IY1:1.4 T . D R IY1:1.7 M Z' },
  dead2: { text: 'Good night, little one.', way: 'sweet', ph: 'G UH D . N AY1:1.3 T , L IH1 T AX L . W AH1:1.4 N' },
  dead3: { text: 'All of them. Every one.', way: 'cold', ph: 'AO1:1.3 L . AX V . DH EH M , EH1 V R IY . W AH1:1.4 N' },
  who: { text: 'And who will pay for mine?', way: 'many', ph: 'AE N D . HH UW1:1.5 , W IH L . P EY1:1.3 . F AO R . M AY1:2 N' },
  // no words
  laugh1: { sfx: 'laugh', n: 5, hz: 330, drop: 0.62, step: 0.15 }, laugh2: { sfx: 'laugh', n: 7, hz: 296, drop: 0.55, step: 0.125 }, laugh3: { sfx: 'laugh', n: 3, hz: 262, drop: 0.7, step: 0.2 },
  grunt1: { sfx: 'effort', ph: 'HH:0.4 AH1:0.9', hz: 300 }, grunt2: { sfx: 'effort', ph: 'HH:0.4 AA1:1.0', hz: 270 }, grunt3: { sfx: 'effort', ph: 'EH1:0.9', hz: 320 }, grunt4: { sfx: 'effort', ph: 'HH:0.3 AH1:1.5', hz: 245 },
  hurt1: { sfx: 'pain', ph: 'AH1:1.1 HH:0.6', hz: 430 }, hurt2: { sfx: 'pain', ph: 'AE1:1.3', hz: 470 }, hurt3: { sfx: 'pain', ph: 'EH1:1.0 HH', hz: 400 }, hurt4: { sfx: 'pain', ph: 'IY1:0.7 AH1:0.9', hz: 520 },
  gasp: { sfx: 'gasp' }, hmm: { sfx: 'hum' }, mmmm: { sfx: 'nuhuh' }, shh: { sfx: 'shh' }, groan: { sfx: 'groan' }, scream: { sfx: 'scream', sec: 2.3 }, scream2: { sfx: 'scream', sec: 3.0, many: true }, shriek: { sfx: 'scream', sec: 0.95, hz: 820 }, dying: { sfx: 'dying' },
};

// she counts what she has taken from you, out loud
const COUNT = [
  ['One.', 'W AH1:1.6 N'], ['Two.', 'T UW1:1.8'], ['Three.', 'TH R IY1:1.8'], ['Four.', 'F AO1:1.6 R'], ['Five.', 'F AY1:1.6 V'], ['Six.', 'S IH1:1.4 K S'], ['Seven.', 'S EH1:1.4 V AH N'], ['Eight.', 'EY1:1.7 T'], ['Nine.', 'N AY1:1.6 N'], ['Ten.', 'T EH1:1.6 N'],
  ['Eleven.', 'IH L EH1:1.4 V AH N'], ['Twelve.', 'T W EH1:1.5 L V'], ['Thirteen.', 'TH ER T IY1:1.6 N'], ['Fourteen.', 'F AO R T IY1:1.6 N'], ['Fifteen.', 'F IH F T IY1:1.6 N'], ['Sixteen.', 'S IH K S T IY1:1.6 N'], ['Seventeen.', 'S EH V AH N T IY1:1.5 N'], ['Eighteen.', 'EY T IY1:1.6 N'], ['Nineteen.', 'N AY N T IY1:1.6 N'],
  ['Twenty. A full smile.', 'T W EH1:1.3 N T IY , AX . F UH1:1.2 L . S M AY1:1.6 L'],
];
COUNT.forEach(([text, ph], i) => { LINES[`n${i + 1}`] = { text, way: 'count', ph }; });
// what you hear when your mouth is nearly empty
['M AY1:1.8 N', 'G IH1:1.4 V', 'W AH1 N . M AO1:1.4 R', 'S L IY1:1.8 P', 'OW1:1.5 P AX N', 'S T EY1:1.8', 'S M AY1:1.7 L'].forEach((ph, i) => { LINES[`ghost${i + 1}`] = { text: '', way: 'ghost', ph }; });

// the knight never speaks; these are only breath behind a helmet
const HERO = { heroHurt1: ['HH:0.3 AH1:0.8', 138], heroHurt2: ['AH1:0.7 HH:0.5', 128], heroHurt3: ['HH:0.3 EH1:0.8', 146], heroHeavy: ['AO1:1.5 HH', 120], heroDeath: ['HH:0.6 AO1:2.2 HH:2.5', 116] };
for (const id in HERO) LINES[id] = { sfx: 'hero', ph: HERO[id][0], hz: HERO[id][1] };

function layer(L, R, src, gL, gR, delay = 0) { const d = Math.round(delay * SR); for (let i = 0; i < src.length && i + d < L.length; i++) { L[i + d] += src[i] * gL; R[i + d] += src[i] * gR; } }
function normal(a, to = 1) { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= to / m; return a; }
// the inside of a porcelain mask
function mask(x) { const D1 = 47, D2 = 71, a = new Float32Array(x.length); for (let i = 0; i < x.length; i++) a[i] = x[i] + (i > D1 ? a[i - D1] * 0.3 : 0) - (i > D2 ? a[i - D2] * 0.22 : 0); return a; }

export function renderLine(id) {
  const l = LINES[id]; let seed = 11; for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; seed %= 99991;
  const rnd = rng(seed);
  let s, pitch, w;
  if (!l.sfx) {
    w = WAYS[l.way]; s = score(l.ph, w.rate);
    pitch = (p, st) => w.hz * (1.1 + (w.fall - 1.1) * p + (l.rise ? 0.55 * Math.max(0, p - 0.55) : 0)) * (1 + 0.17 * st);
  } else if (l.sfx === 'laugh') {
    let ph = ''; for (let i = 0; i < l.n; i++) ph += `HH:${0.75 + rnd() * 0.3} ${i % 2 ? 'AH' : 'AX'}1:${0.5 + (i === l.n - 1 ? 0.7 : 0)} `;
    w = { ...WAYS.sweet, whisper: 0.6, under: 0.3 }; s = score(ph, l.step / 0.15); pitch = p => l.hz * Math.pow(l.drop, p) * (1 + 0.06 * Math.sin(p * l.n * TAU));
  } else if (l.sfx === 'effort') { w = { breath: 2.4, whisper: 0.5, under: 0.5, rough: 0.14 }; s = score(l.ph, 1); pitch = p => l.hz * (1.12 - 0.42 * p); }
  else if (l.sfx === 'pain') { w = { breath: 1.8, whisper: 0.4, under: 0.45, rough: 0.2 }; s = score(l.ph, 1); pitch = p => l.hz * (0.86 + 0.5 * p * (1 - p) * 2 - 0.42 * p * p); }
  else if (l.sfx === 'hero') { w = { breath: 1.5, whisper: 0.25, under: 0, rough: 0.12, size: 1.24 }; s = score(l.ph, 1); pitch = p => l.hz * (1.15 - 0.4 * p); }
  else if (l.sfx === 'gasp') { w = { breath: 3.2, whisper: 0.8, under: 0, voice: 0.12 }; s = score('HH:1.2 AH:0.4 HH:3', 1); pitch = p => 330 + 260 * p; }
  else if (l.sfx === 'hum') { w = { breath: 1.2, whisper: 0.2, under: 0.24 }; s = score('M1:8', 1); pitch = p => 200 * (1 + 0.5 * p * p); }
  else if (l.sfx === 'nuhuh') { w = { breath: 1.3, whisper: 0.25, under: 0.3 }; s = score('M1:2.2 HH:0.5 M1:3.4', 1); pitch = p => (p < 0.42 ? 268 : 204 - 20 * p); }
  else if (l.sfx === 'shh') { w = { breath: 1, whisper: 0.2, under: 0 }; s = score('SH:11', 1); pitch = () => 200; }
  else if (l.sfx === 'groan') { w = { breath: 2, whisper: 0.5, under: 0.8, rough: 0.2 }; s = score('HH:0.5 AH1:3 AO1:4 HH:3', 1); pitch = p => 330 * Math.pow(0.42, p); }
  else if (l.sfx === 'scream') { w = { breath: 2.6, whisper: 0.5, under: 0.7, rough: 0.34, kids: l.many ? 0.8 : 0.35, bare: l.many }; s = score(`HH:0.6 AE1:${l.sec / 0.33} AA1:${l.sec / 0.33} HH:2`, 1); const hz = l.hz || 690; pitch = p => hz * (0.62 + 0.5 * Math.min(1, p * 7) - 0.34 * p * p) * (1 + 0.03 * Math.sin(p * 70)); }
  else if (l.sfx === 'dying') { w = { breath: 3, whisper: 0.9, under: 0.3, kids: 0.7, bare: true }; s = score('HH AH1:5 AX1:7 HH:9', 1); pitch = p => 300 * Math.pow(0.5, p); }

  const size = w.size || 1, base = { breath: w.breath, voice: w.voice ?? 1, rough: w.rough || 0 };
  const main = normal(throat(s, { ...base, pitch, size, seed }));
  const n = main.length + Math.round(0.09 * SR), L = new Float32Array(n), R = new Float32Array(n);
  layer(L, R, main, 0.8, 0.8);
  if (w.whisper) layer(L, R, normal(throat(s, { pitch, size: size * 1.03, breath: 2.6, voice: 0, seed: seed + 1 })), w.whisper * 0.5, w.whisper * 0.4, 0.011);
  if (w.under) layer(L, R, normal(throat(s, { ...base, pitch: (p, st) => pitch(p, st) * 0.5, size: size * 1.2, rough: 0.12 + (w.rough || 0), seed: seed + 2 })), w.under * 0.7, w.under * 0.8, 0.006);
  if (w.kids) {                                                                                                          // the ones she keeps
    layer(L, R, normal(throat(s, { ...base, pitch: (p, st) => pitch(p, st) * 1.52, size: 0.82, vib: 0.02, seed: seed + 3 })), w.kids * 0.62, w.kids * 0.2, 0.034);
    layer(L, R, normal(throat(s, { ...base, pitch: (p, st) => pitch(p, st) * 1.79, size: 0.76, vib: 0.024, vibF: 6, seed: seed + 4 })), w.kids * 0.18, w.kids * 0.58, 0.056);
  }
  const out = l.sfx === 'hero' ? [main] : w.bare ? [L, R] : [mask(L), mask(R)];
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * 1.25);
  return finish(out, 0.95);
}
