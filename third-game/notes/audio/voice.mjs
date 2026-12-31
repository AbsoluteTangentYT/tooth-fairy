// Her voice, from nothing: a throat, a mouth with five resonances, a tongue that hisses, and three of her talking at once.
// node notes/audio/voice.mjs ["regex"]   then   node notes/audio/pack.mjs voice
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as D from './dsp.mjs';
import * as K from './kit.mjs';
const { SR, TAU, N, buf, white, pink, env, decay, mul, amp, add, copy, lp, hp, bp, fade, clamp, lerp, rng } = D;

const SAY = {
  first: 'S T IH1 L AH0 W EY2 K , L IH1 T AH0 L W AH1 N ?',
  manners: 'S AH1 CH M AE2 N ER0 Z . F AO1 R Y UH0 R T R AH2 B AH0 L .',
  rude: 'N OW1 M AE2 N ER0 Z AE0 T AO2 L .',
  again0: 'B AE1 K S OW0 S UW2 N ?',
  again1: 'AH0 G EH2 N , DH EH1 N .',
  again2: 'Y UW1 AA0 R IH0 N K R EH2 D IH0 T , L IH1 T AH0 L W AH0 N .',
  again3: 'Y UW0 L EH1 F T Y ER0 S AO2 R D . AY1 L EH0 F T AH0 K OY2 N .',
  again4: 'AY0 D UW2 S OW1 L AH1 V AH0 R EH2 G Y AH0 L ER0 .',
  sameAgain: 'SH AE1 L W IY0 T R AY2 DH AE1 T W AH0 N AH0 G EH2 N ?',
  steal0: 'P EY2 D F AO1 R .',
  steal1: 'AY0 AE1 M N AA2 T AH0 TH IY2 F .',
  steal2: 'AE0 N D AH0 K OY2 N F AO0 R Y UW2 .',
  steal3: 'F EH2 R IH0 Z F EH1 R .',
  bait0: 'IH0 Z DH AE1 T F AO0 R M IY2 ?',
  bait1: 'OW2 , Y UW0 SH UH2 D AH0 N T HH AE1 V .',
  baitLearned: 'T W AY2 S , L IH1 T AH0 L W AH1 N ?',
  rolls: 'T AH2 M B AH0 L , T AH1 M B AH0 L .',
  behind: 'IH0 T IH1 Z R UW2 D T AH0 S T AE2 N D B IH0 HH AY1 N D AH0 L EY2 D IY0 .',
  far: 'AY0 M EY2 K HH AW2 S K AO1 L Z .',
  greedy: 'G R IY2 D IY0 .',
  last: 'OW2 N L IY0 AH0 F Y UW1 L EH2 F T . HH OW1 L D S T IH2 L .',
  one: 'DH AH0 L AE2 S T W AH1 N . AY0 SH AE1 L F R EY2 M IH0 T .',
  wing: 'DH AE1 T W AH0 Z M AY1 G UH2 D W IH1 NG .',
  open: 'OW2 P AH0 N W AY2 D .',
  caughtCoin: 'K IY2 P DH AH0 CH EY2 N JH .',
  robbed0: 'DH OW2 Z W ER0 K AW2 N T IH0 D .',
  robbed1: 'P UH2 T DH AE1 T B AE2 K .',
  bored: 'AY0 HH AE1 V IH0 L EH2 V AH0 N M AO1 R HH AW2 Z IH0 Z T AH0 N AY2 T .',
  phase: 'Y UW1 W AA2 N T UW0 S IY2 W EH2 R DH EY0 G OW2 ?',
  slain: 'AE0 N D HH UW2 ... W IH0 L P EY2 ... F AO0 R M AY2 N ?',
  paid: 'F EH2 R , IH0 Z F EH1 R .',
  left: 'AO1 L W IY0 Z T AH0 DH AH0 L EH2 F T , L IH0 T AH0 L W AH1 N .',
  right: 'AO1 L W IY0 Z T AH0 DH AH0 R AY2 T , L IH0 T AH0 L W AH1 N .',
  parries: 'Y UW1 L AY1 K T AH0 W EY2 T F ER0 IH0 T . S OW1 D UW0 AY2 .',
  guard: 'K AH1 M AW2 T F R AH0 M B IH0 HH AY1 N D DH AE2 T .',
  dance: 'OW2 , W EH1 L D AE2 N S T . HH IY1 R .',
  // the ones that went bad
  care: 'Y UW1 D UW1 N AA2 T IY1 V AH0 N L UH2 K AE1 F T ER0 DH AH0 M .',
  notThat: 'N AA2 T , DH AE2 T W AH1 N .',
  gag: 'W EH1 N D IH0 D Y UW0 L AE2 S T B R AH2 SH ?',
  sniff: 'AE1 N D DH IH2 S W AH1 N ... IH0 Z F R EH2 SH ?',
  rotLearned: 'N OW2 , TH AE1 NG K Y UW1 .',
  white: 'DH EY1 W ER0 S OW1 W AY2 T ... W EH0 N AY0 T UH2 K DH AH0 M .',
  won: 'S L IY2 P N AW1 . AY0 L EH1 F T S AH2 M TH IH0 NG AH1 N D ER0 Y ER0 P IH2 L OW0 .',
  returned: 'DH AE1 T W AH0 Z Y AO2 R Z .',
  volley: 'OW2 N OW1 . AY0 IH0 N S IH2 S T .',
  clash: 'OW1 . Y UW1 V B IH0 N P R AE2 K T IH0 S IH0 NG .',
  fed: 'W AH1 N D AH0 Z N AA2 T ... S P IY1 K ... W IH0 DH AH0 F UH2 L M AW1 TH .',
  loose: 'DH AE1 T W AH2 N W AH0 Z L UW1 S .',
  under: 'G EH2 T AW1 T F R AH0 M AH1 N D ER0 DH EH2 R .',
  vain: 'L EH1 T M IY0 JH AH2 S T ... OW1 . OW2 N OW1 .',
  fedLearned: 'S T EH1 P AH0 W EY1 F R AH0 M DH AE2 T .',
  bitten: 'Y UW0 B IH1 T M IY0 . Y UW1 B IH2 T M IY1 .',
  // what she remembers of last night
  night_rolls: 'Y UW1 R OW2 L IH0 N Y ER0 S L IY1 P , L IH1 T AH0 L W AH1 N .',
  night_guard: 'Y UW1 HH IH1 D B AH0 HH AY1 N D DH AE1 T L AE1 S T N AY1 T , T UW2 .',
  night_behind: 'S T EY1 W EH0 R AY0 K AH0 N S IY2 Y UW0 T AH0 N AY1 T .',
  night_under: 'N AA1 T AH1 N D ER0 DH AH0 S K ER2 T S T AH0 N AY1 T , P L IY1 Z .',
  night_baits: 'W AH1 T D IH0 D Y UW0 B R IH2 NG M IY0 T AH0 N AY1 T ?',
  night_spoiled: 'N OW1 M AO0 R S W IY2 T S F R AH0 M Y UW1 .',
  night_parries: 'SH AE1 L W IY0 D AE2 N S AH0 G EH1 N ?',
  night_greedy: 'G R IY1 D IY0 L AE1 S T N AY1 T . G R IY1 D IY0 T AH0 N AY2 T ?',
  night_far: 'D UW1 K AH0 M AH0 L IH1 T AH0 L K L OW2 S ER0 T AH0 N AY1 T .',
  night_charge: 'N OW1 M AO0 R L AO1 NG W AY2 N D AH1 P S , AY0 HH OW1 P .',
  night_robbed: 'AY0 HH AE0 V K AW2 N T AH0 D DH EH1 M DH IH0 S T AY1 M .',
  night_snatched: 'S L OW2 ER0 HH AE1 N D Z T AH0 N AY1 T , IH0 F Y UW0 P L IY1 Z .',
  spent: 'W AH1 N M OW2 M AH0 N T ... L IH1 T AH0 L W AH1 N .',
  night_bitten: 'N OW1 B AY2 T IH0 NG T AH0 N AY1 T .',
  slain_whole: 'Y UW0 K EH1 P T ... AO2 L T EH1 N ... AH0 N D HH UW1 ... W IH0 L P EY2 ... F AO0 R M AY1 N .',
  paid_whole: 'F EH1 R IH0 Z F EH2 R . L UH1 K AE1 F T ER0 DH EH1 M .',
  won_close: 'S OW1 K L OW2 S , L IH1 T AH0 L W AH0 N . S OW1 V EH1 R IY0 K L OW1 S .',
  won_soon: 'AO0 L R EH2 D IY0 ? S W IY1 T D R IY1 M Z .',
  night_struck: 'Y UW0 B R OW1 K M AY0 F EY2 S . AY0 HH AE1 D IH0 T M EH1 N D AH0 D .',
  night_paid: 'Y UW0 P EY1 D M IY0 W AH2 N S , L IH1 T AH0 L W AH0 N . IH0 T M EY1 D M IY0 HH AH1 NG G R IY0 .',
  light: 'IH0 Z DH AE1 T AO1 L Y UW0 N OW2 ?',
  night_light: 'D UW1 HH IH1 T M IY0 P R AO2 P ER0 L IY0 T AH0 N AY1 T .',
};

// where the tongue goes: the first three resonances of a woman's mouth
const V = {
  IY: [[310, 2790, 3310]], IH: [[430, 2480, 3070]], EH: [[610, 2330, 2990]], AE: [[860, 2050, 2850]], AA: [[850, 1220, 2810]], AO: [[590, 920, 2710]], UH: [[470, 1160, 2680]], UW: [[370, 950, 2670]], AH: [[720, 1400, 2780]], ER: [[500, 1640, 1960]],
  EY: [[540, 2350, 3000], [350, 2700, 3250]], AY: [[850, 1300, 2800], [420, 2350, 3050]], AW: [[850, 1400, 2800], [450, 1000, 2650]], OW: [[570, 1050, 2700], [400, 880, 2650]], OY: [[560, 880, 2650], [420, 2300, 3000]],
};
const C = { // d seconds, f resonances (0 = borrowed from the next vowel), v throat, h breath, n which hiss, a how loud
  W: { d: 0.065, f: [330, 700, 2450], v: 0.6 }, Y: { d: 0.055, f: [290, 2750, 3300], v: 0.6 }, R: { d: 0.075, f: [380, 1350, 1750], v: 0.65 }, L: { d: 0.07, f: [370, 1200, 2950], v: 0.62 },
  M: { d: 0.075, f: [280, 1050, 2350], v: 0.42, nasal: 1 }, N: { d: 0.07, f: [280, 1750, 2650], v: 0.42, nasal: 1 }, NG: { d: 0.1, f: [280, 2250, 2800], v: 0.42, nasal: 1 },
  HH: { d: 0.075, f: 0, v: 0.05, h: 0.55 }, S: { d: 0.12, f: [350, 1850, 2800], v: 0, n: 's', a: 0.5 }, Z: { d: 0.085, f: [320, 1850, 2800], v: 0.3, n: 's', a: 0.26 }, SH: { d: 0.12, f: [350, 2000, 2800], v: 0, n: 'sh', a: 0.55 },
  F: { d: 0.1, f: [350, 1100, 2500], v: 0, n: 'f', a: 0.3 }, V: { d: 0.06, f: [320, 1100, 2500], v: 0.36, n: 'f', a: 0.12 }, TH: { d: 0.1, f: [350, 1500, 2700], v: 0, n: 'th', a: 0.26 }, DH: { d: 0.05, f: [320, 1500, 2700], v: 0.4, n: 'th', a: 0.08 },
  P: { d: 0.075, f: [320, 900, 2300], n: 'p', stop: 1, a: 0.45 }, T: { d: 0.07, f: [330, 1950, 2900], n: 't', stop: 1, a: 0.55 }, K: { d: 0.075, f: [320, 2200, 2700], n: 'k', stop: 1, a: 0.5 },
  B: { d: 0.06, f: [300, 900, 2300], v: 0.12, n: 'p', stop: 1, a: 0.22 }, D: { d: 0.052, f: [300, 1950, 2900], v: 0.12, n: 't', stop: 1, a: 0.28 }, G: { d: 0.058, f: [300, 2200, 2700], v: 0.12, n: 'k', stop: 1, a: 0.3 },
  CH: { d: 0.06, f: [330, 2000, 2850], n: 'sh', stop: 1, a: 0.55, after: 0.085 }, JH: { d: 0.05, f: [320, 2000, 2850], v: 0.1, n: 'sh', stop: 1, a: 0.34, after: 0.06 },
};
const PAUSE = { ',': 0.17, '.': 0.3, '?': 0.3, '...': 0.62 };

// text of sounds -> what the mouth does every millisecond
function mouth(text, { rate = 1.18, seed = 1 } = {}) {
  const w = text.split(/\s+/), r = rng(seed), seg = []; let t = 0.05;
  const isV = (x) => x && V[x.slice(0, 2)], nextV = (i) => { for (let k = i + 1; k < w.length; k++) { if (isV(w[k])) return V[w[k].slice(0, 2)][0]; if (PAUSE[w[k]]) break; } for (let k = i - 1; k >= 0; k--) if (isV(w[k])) return V[w[k].slice(0, 2)].at(-1); return V.AH[0]; };
  w.forEach((x, i) => {
    const endsPhrase = (() => { for (let k = i + 1; k < w.length; k++) { if (PAUSE[w[k]]) return true; if (isV(w[k])) return false; } return true; })();
    if (PAUSE[x]) { const d = PAUSE[x] * (i === w.length - 1 ? 0.2 : 1); seg.push({ t, d, f: null, v: 0, h: 0, rest: true, mark: x }); t += d; return; }
    if (isV(x)) {
      const st = +x[2] || 0, two = V[x.slice(0, 2)], d = [0.075, 0.125, 0.165][st] * (two.length > 1 ? 1.32 : 1) * (endsPhrase ? 1.55 : 1) * rate * r.in(0.94, 1.06);
      two.forEach((f, k) => seg.push({ t: t + (k ? d * 0.42 : 0), d: two.length > 1 ? (k ? d * 0.58 : d * 0.42) : d, f: st || two.length > 1 ? f : f.map((q, j) => lerp(q, [500, 1550, 2750][j], 0.22)), v: [0.72, 0.92, 1][st], h: 0.05, vowel: true, st, k, whole: d, endsPhrase })); t += d; return;
    }
    const c = C[x], nv = nextV(i); let f = c.f || nv;
    if (x === 'K' || x === 'G') f = [f[0], nv[1] > 1800 ? 2550 : nv[1] * 1.15 + 150, nv[1] > 1800 ? 2950 : 2350];
    if ('PBMFV'.includes(x)) f = [f[0], nv[1] * 0.55 + 350, f[2]];
    const d = c.d * (0.5 + 0.5 * rate) * (endsPhrase && !c.stop ? 1.35 : 1), hard = c.stop && !c.v, stressed = isV(w[i + 1]) || (isV(w[i + 2]) && /^[RLWY]$/.test(w[i + 1] || '')), afterS = w[i - 1] === 'S';
    if (c.stop) {
      seg.push({ t, d, f, v: c.v || 0, h: 0, close: true }); t += d;
      const b = c.after || 0.014; seg.push({ t, d: b, f, v: c.v ? 0.25 : 0, h: 0.1, n: c.n, a: c.a, burst: !c.after, kf: f[1] }); t += b;
      if (hard && !c.after) { const q = stressed && !afterS ? 0.05 : 0.022; seg.push({ t, d: q, f: stressed ? nv : f, v: 0, h: stressed && !afterS ? 0.42 : 0.16 }); t += q; }
    } else { seg.push({ t, d, f, v: c.v || 0, h: c.h || 0.02, n: c.n, a: c.a, nasal: c.nasal }); t += d; }
  });
  return { seg, end: t + 0.12 };
}

const step = (n, seg, get, d0 = 0) => { const a = new Float32Array(n).fill(d0); for (const s of seg) { const v = get(s); if (v === undefined || v === null) continue; const i0 = Math.round(s.t * 1000), i1 = Math.min(n, Math.round((s.t + s.d) * 1000)); for (let i = Math.max(0, i0); i < i1; i++) a[i] = v; } return a; };
const smooth = (a, ms) => { const h = Math.max(1, Math.round(ms / 2)), k = [], out = new Float32Array(a.length); let sum = 0; for (let i = -h; i <= h; i++) { const v = 0.5 + 0.5 * Math.cos(Math.PI * i / (h + 1)); k.push(v); sum += v; } for (let i = 0; i < a.length; i++) { let s = 0; for (let j = -h; j <= h; j++) s += a[clamp(i + j, 0, a.length - 1)] * k[j + h]; out[i] = s / sum; } return out; };
const HISS = { s: (x) => hp(bp(x, 7200, 1.1), 4300, 0.8), sh: (x) => add(bp(copy(x), 3100, 1.8), bp(x, 5200, 1.2), 0, 0.7), f: (x) => hp(lp(x, 9500), 1600), th: (x) => bp(x, 6000, 0.6), p: (x) => lp(x, 1400), t: (x) => hp(bp(x, 4600, 0.9), 2200), k: (x) => bp(x, 2300, 1.6) };

// one throat. o: f0, lift (how much the melody moves), scale (size of the head), breath, whisper (no throat at all), tense
function throat(m, { f0 = 205, lift = 1, scale = 1, breath = 0.12, whisper = false, seed = 1, tense = 0.5, rough = 0, melody = null } = {}) {
  const { seg, end } = m, n = Math.round(end * 1000), r = rng(seed * 91 + 7), out = buf(end);
  // resonances: held through silence, bent towards each other by a tongue that cannot jump
  let prev = [500, 1500, 2700]; const F = [0, 1, 2].map((k) => { const a = new Float32Array(n); let last = seg.find((s) => s.f)?.f[k] ?? prev[k]; const st = step(n, seg, (s) => (s.f ? s.f[k] : undefined), 0); for (let i = 0; i < n; i++) { if (st[i]) last = st[i]; a[i] = last; } return smooth(a, k ? 62 : 46); });
  const AV = smooth(step(n, seg, (s) => s.v), 15), AH = smooth(step(n, seg, (s) => s.h), 13), NA = smooth(step(n, seg, (s) => (s.nasal ? 1 : 0)), 22);
  // melody: a slow fall, a hop on every word that matters, and an end that asks or tells
  const P = new Float32Array(n), vow = seg.filter((s) => s.vowel && !s.k); let phrase = 0;
  const marks = seg.filter((s) => s.rest);
  for (let i = 0; i < n; i++) { const t = i / 1000; while (phrase < marks.length - 1 && t > marks[phrase].t) phrase++; const a = phrase ? marks[phrase - 1].t + marks[phrase - 1].d : 0, b = marks[phrase]?.t ?? end, u = clamp((t - a) / Math.max(0.2, b - a), 0, 1); P[i] = (1.12 - 0.22 * u) * (phrase ? 0.96 : 1); }
  const hop = step(n, vow.map((s) => ({ t: s.t - 0.02, d: Math.min(0.16, s.whole), g: [0, 0.13, 0.3][s.st] })), (s) => s.g), H = smooth(hop, 150);
  marks.forEach((mk) => { const lastV = [...vow].reverse().find((s) => s.t < mk.t); if (!lastV) return; const a = lastV.t + 0.02, b = mk.t, up = mk.mark === '?', half = mk.mark === ',' || mk.mark === '...'; for (let i = Math.round(a * 1000); i < Math.min(n, Math.round((b + 0.1) * 1000)); i++) { const u = clamp((i / 1000 - a) / Math.max(0.05, b - a), 0, 1); P[i] *= up ? 1 + 0.42 * u * u : half ? 1 + 0.06 * u : 1 - 0.27 * u; } });
  const wob = D.wander(end, 3.2, r), frame = SR / 1000;
  // throat and breath
  const x = buf(end), nz = white(end, r); let ph = 0, g0 = 0, jit = 0, shim = 1, tilt = 0; const tk = 1 - Math.exp(-TAU * lerp(1900, 5200, tense) / SR);
  for (let i = 0; i < x.length; i++) {
    const k = Math.min(n - 1, i / frame), a = Math.floor(k), q = k - a, b = Math.min(n - 1, a + 1), av = AV[a] + (AV[b] - AV[a]) * q, ah = AH[a] + (AH[b] - AH[a]) * q;
    let y = 0;
    if (!whisper) {
      const pitch = melody ? melody(i / SR) : f0 * (1 + (P[a] * (1 + H[a]) - 1) * lift) * (1 + 0.009 * Math.sin(TAU * 5.1 * i / SR) + 0.012 * wob[i]);
      ph += pitch * (1 + jit) / SR; if (ph >= 1) { ph -= 1; jit = r.pm(0.004 + rough * 0.05); shim = 1 + r.pm(0.04 + rough * 0.4); }
      const oq = lerp(0.66, 0.5, tense), op = oq * 0.68, g = ph < op ? 0.5 - 0.5 * Math.cos(Math.PI * ph / op) : ph < oq ? Math.cos(Math.PI / 2 * (ph - op) / (oq - op)) : 0;
      const d = (g - g0) * SR / pitch * 0.14; g0 = g; tilt += (d - tilt) * tk; y = (tilt * shim + nz[i] * breath * (0.35 + 0.65 * g)) * av;
    } else y = nz[i] * 0.42 * (av * 0.8);
    x[i] = y + nz[i] * ah * (whisper ? 0.5 : 0.36);
  }
  // the mouth: five resonances one behind the other
  const set = [[0, 75], [1, 105], [2, 160], [4250, 260], [5300, 330]];
  set.forEach(([src, bw0], k) => {
    let y1 = 0, y2 = 0, A = 1, B = 0, Cc = 0;
    for (let i = 0; i < x.length; i++) {
      if (i % 48 === 0) { const a = Math.min(n - 1, Math.floor(i / frame)), f = clamp((k < 3 ? F[src][a] : src) * scale, 150, 9000), bw = bw0 * (1 + NA[a] * (k ? 1.6 : 0.4)) * (whisper ? 1.7 : 1) * (k === 0 ? 1.25 : 1), R = Math.exp(-Math.PI * bw / SR); Cc = -R * R; B = 2 * R * Math.cos(TAU * f / SR); A = 1 - B - Cc; }
      const y = A * x[i] + B * y1 + Cc * y2; y2 = y1; y1 = y; x[i] = y;
    }
  });
  D.eq(x, 'high', 3800, 7);
  add(out, x);
  // the tongue against the teeth
  for (const [name, make] of Object.entries(HISS)) {
    const list = seg.filter((s) => s.n === name); if (!list.length) continue;
    const e = smooth(step(n, list, (s) => s.a), 7), h = make(white(end, rng(seed * 17 + name.length * 5 + name.charCodeAt(0)))); D.norm(h, 0.5);
    for (let i = 0; i < h.length; i++) h[i] *= e[Math.min(n - 1, Math.floor(i / frame))]; add(out, h, 0, whisper ? 0.62 : 0.5);
  }
  return out;
}

const room = D.hall({ rt: 1.5, pre: 0.012, bright: 6000, seed: 31, build: 0.02 });
// everybody she is. mask on: a lady, her own whisper, and something large that says it a moment later. mask off: the large one leads
function her(m, { mask = true, f0 = 205, seed = 1, lift = 1, tense = 0.45, whisper = 0.5, ghost = 0.32, breath = 0.14, rough = 0 } = {}) {
  const s = m.end + 0.9, L = buf(s), R = buf(s), put = (x, at, g, pan) => { const a = (pan + 1) * Math.PI / 4; add(L, x, at, g * Math.cos(a) * 1.4); add(R, x, at, g * Math.sin(a) * 1.4); }, unit = (x) => { let e = 0, c = 0; for (const v of x) if (Math.abs(v) > 1e-4) { e += v * v; c++; } return amp(x, 0.12 / Math.sqrt(e / Math.max(1, c) + 1e-12)); };
  if (mask) {
    put(unit(throat(m, { f0, lift, seed, tense, breath, rough })), 0, 1, 0);
    put(unit(throat(m, { f0: f0 * 1.006, lift, scale: 0.985, seed: seed + 3, tense: 0.3, breath: 0.3 })), 0.011, 0.35, 0.5);
    put(unit(throat(m, { whisper: true, scale: 1.05, seed: seed + 5 })), 0.004, whisper, -0.45);
    put(unit(lp(throat(m, { f0: f0 / 2, lift: lift * 0.8, scale: 0.8, seed: seed + 7, tense: 0.4, rough: 0.12 }), 2600)), 0.024, ghost, 0.2);
  } else {
    put(unit(throat(m, { f0: f0 * 0.92, lift, scale: 0.95, seed, tense: 0.85, breath: 0.2, rough: 0.12 })), 0, 0.85, -0.12);
    put(unit(throat(m, { f0: f0 * 0.46, lift: 0.7, scale: 0.72, seed: seed + 7, tense: 0.7, rough: 0.35 })), 0.013, 0.95, 0.12);
    put(unit(throat(m, { f0: f0 * 1.39, lift: 1.2, scale: 1.12, seed: seed + 9, tense: 0.7 })), 0.02, 0.3, 0.6);
    put(unit(throat(m, { whisper: true, scale: 0.9, seed: seed + 5 })), 0.006, 0.55, -0.6);
    const r = rng(seed); for (const g of m.seg) if (g.close || g.rest) for (let k = 0; k < (g.rest ? 4 : 1); k++) { const c = K.enamel(r, r.in(0.7, 1.2), 1); put(c, Math.max(0, g.t + r() * g.d), 0.16, r.pm(0.7)); }
  }
  const st = [hp(L, 110), hp(R, 110)]; for (const c of st) { D.eq(c, 'peak', 2800, 2.5, 0.8); D.eq(c, 'peak', 420, -2, 1); }
  D.squash(st, { thr: -20, ratio: 2.5, att: 0.006, rel: 0.12 }); return D.trimEnd(D.reverb(st, room, mask ? 0.16 : 0.24).map((c) => fade(c, 0.003, 0.15)));
}

// ---------------------------------------------------------------- everything she says without words
const shout = (s, f0, o = {}) => { // one open vowel on a line of pitch: [[t, hz]...], vowels [[t, name]...]
  const { vowels = [[0, 'AA']], loud = [[0, 0], [0.03, 1], [s * 0.6, 0.8], [s, 0]], ...rest } = o, m = { end: s + 0.05, seg: [] };
  vowels.forEach(([t, v], i) => m.seg.push({ t, d: (vowels[i + 1]?.[0] ?? s) - t + 0.001, f: (V[v] || [C[v].f])[0], v: C[v] ? 0.5 : 1, h: 0.06, vowel: true, st: 1, whole: s, nasal: C[v]?.nasal }));
  const line = env(s + 0.06, f0), e = env(s + 0.06, loud); return mul(throat(m, { melody: (t) => line[Math.min(line.length - 1, Math.floor(t * SR))], ...rest }), e);
};
const stack = (s, list, wet = 0.2) => { const st = [buf(s), buf(s)]; for (const [x, at, g, pan = 0] of list) { const a = (pan + 1) * Math.PI / 4, e = 0.9 / (D.peak(x) + 1e-9); add(st[0], x, at, g * e * Math.cos(a)); add(st[1], x, at, g * e * Math.sin(a)); } return D.trimEnd(D.reverb(st, room, wet).map((c) => fade(hp(c, 90), 0.002, 0.12))); };
const air = (s, pts, loud, r, q = 1.2) => mul(add(bp(white(s, r), env(s, pts), q), bp(white(s, r), env(s, pts.map(([t, f, k]) => [t, f * 2.6, k])), q), 0, 0.5), env(s, loud));

const CRY = {
  cry_hurt: [4, (i, r) => { const s = r.in(0.28, 0.4), f = r.in(430, 540); return stack(0.8, [[shout(s, [[0, f * 0.9], [0.04, f * 1.12], [s, f * 0.62]], { vowels: [[0, 'AH'], [0.06, ['AA', 'AE', 'EH', 'AO'][i]]], tense: 0.8, rough: 0.2, breath: 0.25, seed: i + 1 }), 0, 1], [shout(s, [[0, f * 0.45], [s, f * 0.3]], { tense: 0.7, rough: 0.5, scale: 0.8, seed: i + 9 }), 0.01, 0.4, 0.2], [air(s, [[0, 1100], [s, 700]], [[0, 0], [0.02, 1], [s, 0, 2]], r), 0, 0.3, -0.3]]); }],
  cry_gasp: [2, (i, r) => stack(0.8, [[air(0.42, [[0, 700], [0.4, 1900, -1]], [[0, 0], [0.3, 1, -2], [0.42, 0]], r, 2), 0, 1], [shout(0.2, [[0, 380], [0.18, 620]], { vowels: [[0, 'AH']], breath: 0.7, tense: 0.2, seed: i + 3 }), 0.2, 0.35]], 0.25)],
  cry_ha: [3, (i, r) => { const f = r.in(330, 400); return stack(0.7, [[air(0.09, [[0, 1300], [0.09, 1100]], [[0, 0], [0.04, 1], [0.09, 0]], r), 0, 0.45], [shout(0.2, [[0, f * 1.15], [0.2, f * 0.8]], { vowels: [[0, 'AA']], breath: 0.25, seed: i + 5 }), 0.06, 1], [shout(0.2, [[0, f * 0.57], [0.2, f * 0.4]], { scale: 0.82, seed: i + 15 }), 0.07, 0.35, 0.2]]); }],
  cry_effort: [4, (i, r) => { const s = r.in(0.18, 0.28), f = r.in(290, 370); return stack(0.65, [[shout(s, [[0, f * 0.85], [0.05, f * 1.15], [s, f * 0.75]], { vowels: [[0, ['HH', 'Y', 'HH', 'N'][i] === 'HH' ? 'AH' : ['HH', 'Y', 'HH', 'N'][i]], [0.06, ['AH', 'AA', 'UH', 'AH'][i]]], tense: 0.7, breath: 0.35, seed: i + 21 }), 0, 1], [air(s, [[0, 1500], [s, 900]], [[0, 0], [0.03, 1], [s, 0]], r), 0, 0.35, 0.3]]); }],
  cry_hum: [2, (i) => { const [a, b, c] = i ? [466.2, 440, 349.2] : [440, 349.2, 466.2]; return stack(2.4, [[shout(1.7, [[0, a], [0.62, a], [0.7, b], [1.0, b], [1.08, c], [1.7, c]], { vowels: [[0, 'M']], loud: [[0, 0], [0.08, 1], [0.6, 0.8], [0.68, 0.95], [1, 0.7], [1.1, 1], [1.7, 0]], breath: 0.1, tense: 0.2, seed: 31 + i }), 0, 1], [shout(1.7, [[0, a / 2], [0.62, a / 2], [0.7, b / 2], [1.0, b / 2], [1.08, c / 2], [1.7, c / 2]], { vowels: [[0, 'M']], scale: 0.85, tense: 0.2, seed: 41 + i }), 0.02, 0.3, 0.2]], 0.35); }],
  cry_ooh: [2, (i) => { const f = 330 + 40 * i; return stack(1.4, [[shout(0.75, [[0, f * 0.9], [0.25, f * 1.45], [0.75, f * 0.85]], { vowels: [[0, 'UW']], breath: 0.3, tense: 0.25, seed: 51 + i }), 0, 1], [shout(0.75, [[0, f * 0.45], [0.25, f * 0.72], [0.75, f * 0.42]], { vowels: [[0, 'UW']], scale: 0.8, seed: 57 + i }), 0.02, 0.4, 0.2]], 0.3); }],
  cry_inhale: [2, (i, r) => stack(2, [[air(1.25, [[0, 420], [1.1, 1500, -1]], [[0, 0], [0.95, 1, -2.2], [1.25, 0]], r, 2.2), 0, 1], [shout(1.1, [[0, 140], [1.1, 260]], { vowels: [[0, 'AO'], [0.5, 'AA']], loud: [[0, 0], [0.9, 1, -2], [1.1, 0]], rough: 0.9, breath: 0.8, scale: 0.8, seed: 61 + i }), 0, 0.35, 0.3]], 0.3)],
  cry_scream: [2, (i, r) => stack(3, [0, 1, 2, 3, 4].map((k) => [D.drive(D.norm(shout(1.75, [[0, 420 * (1 + k * 0.17)], [0.12, 980 * (1 + k * 0.13)], [0.9, 860 * (1 + k * 0.12)], [1.75, 380 * (1 + k * 0.1)]], { vowels: [[0, 'EH'], [0.1, 'AE'], [0.9, 'AA']], loud: [[0, 0], [0.05, 1], [1.1, 0.9], [1.75, 0]], tense: 1, rough: 0.3 + 0.2 * k, breath: 0.35, scale: 0.84 + 0.08 * k, seed: 71 + k + i * 9 })), 2.2), 0.012 * k, [0.7, 0.6, 0.5, 0.45, 0.4][k], (k - 2) * 0.4]).concat([[air(1.7, [[0, 2200], [0.2, 4200], [1.7, 1500]], [[0, 0], [0.05, 1], [1.2, 0.8], [1.7, 0]], r, 0.8), 0, 0.4, 0]]), 0.35)],
  cry_roar: [1, (i, r) => { const list = [0, 1, 2, 3, 4, 5].map((k) => [D.drive(D.norm(shout(2, [[0, 95 * (1 + k * 0.52)], [0.3, 175 * (1 + k * 0.55)], [1.3, 150 * (1 + k * 0.5)], [2, 70 * (1 + k * 0.45)]], { vowels: [[0, 'AO'], [0.2, 'AA'], [1.2, 'AO']], loud: [[0, 0], [0.12, 1], [1.4, 0.95], [2, 0]], tense: 1, rough: 0.8, breath: 0.6, scale: 0.55 + 0.11 * k, seed: 91 + k })), 3), 0.01 * k, 0.75 - k * 0.07, (k - 2.5) * 0.3]); for (let k = 0; k < 46; k++) list.push([K.enamel(r, r.in(0.6, 1.3), 1), 0.15 + 1.6 * r(), 0.12 + 0.16 * r(), r.pm(0.9)]); list.push([air(2, [[0, 500], [0.4, 1500], [2, 400]], [[0, 0], [0.15, 1], [1.4, 0.8], [2, 0]], r, 0.7), 0, 0.5]); return stack(3.2, list, 0.35); }],
  cry_laugh: [2, (i, r) => { const list = []; let t = 0, f = 430 - i * 40; for (let k = 0; k < 6; k++) { const d = 0.15 + k * 0.012; list.push([air(0.07, [[0, 1500], [0.07, 1200]], [[0, 0], [0.03, 1], [0.07, 0]], r), t, 0.3]); list.push([shout(d * 0.72, [[0, f * 1.12], [d * 0.72, f * 0.86]], { vowels: [[0, i ? 'AH' : 'AA']], breath: 0.25, seed: 101 + k }), t + 0.045, 1 - k * 0.09]); list.push([shout(d * 0.72, [[0, f * 0.56], [d * 0.72, f * 0.43]], { scale: 0.8, rough: 0.2, seed: 111 + k }), t + 0.06, 0.4, 0.25]); t += d + 0.02; f *= k ? 0.93 : 1.08; } return stack(2.4, list, 0.3); }],
  // something she should not have swallowed
  cry_choke: [2, (i, r) => { const list = []; let t = 0; for (let k = 0; k < 4; k++) { const d = r.in(0.07, 0.12), f = r.in(210, 290); list.push([shout(d, [[0, f], [d, f * 1.25]], { vowels: [[0, 'UH']], rough: 1, breath: 0.8, tense: 0.9, seed: 141 + k + i * 5 }), t, 1 - k * 0.12], [shout(d, [[0, f * 0.5], [d, f * 0.6]], { scale: 0.7, rough: 1, breath: 0.6, seed: 151 + k }), t, 0.6, 0.2], [air(d, [[0, 900], [d, 1500]], [[0, 0], [0.01, 1], [d, 0]], r, 0.8), t, 0.35]); t += d + r.in(0.05, 0.1); } return stack(1.4, list, 0.25); }],
  cry_retch: [2, (i, r) => { const s = 0.62, f = 170 + i * 30; return stack(1.5, [[D.drive(D.norm(shout(s, [[0, f], [0.18, f * 1.9], [0.4, f * 1.5], [s, f * 0.8]], { vowels: [[0, 'UH'], [0.12, 'AE'], [0.4, 'AO']], loud: [[0, 0], [0.12, 0.8], [0.3, 1], [s, 0]], rough: 1, breath: 0.9, tense: 1, scale: 0.92, seed: 161 + i })), 2), 0, 1], [shout(s, [[0, f * 0.5], [0.2, f * 0.9], [s, f * 0.4]], { vowels: [[0, 'AO'], [0.2, 'AA']], scale: 0.66, rough: 1, breath: 0.6, tense: 1, seed: 171 + i }), 0.015, 0.7, 0.2], [air(s, [[0, 700], [0.25, 2200], [s, 700]], [[0, 0], [0.2, 1], [s, 0]], r, 0.8), 0, 0.5, -0.2]], 0.3); }],
  // behind her hand, as one does
  cry_ahem: [3, (i, r) => { const d = r.in(0.08, 0.1), f = r.in(330, 380); return stack(0.5, [[lp(air(d, [[0, 1500], [d, 800]], [[0, 0], [0.005, 1], [d, 0, 2]], r, 0.7), 2600), 0, 0.7], [shout(d, [[0, f * 1.15], [d, f * 0.75]], { vowels: [[0, 'AH'], [d * 0.6, 'M']], rough: 0.3, breath: 0.8, tense: 0.4, seed: 201 + i * 3 }), 0.004, 0.75], [shout(d, [[0, f * 0.55], [d, f * 0.4]], { vowels: [[0, 'AH'], [d * 0.6, 'M']], scale: 0.8, rough: 0.5, breath: 0.6, seed: 211 + i * 3 }), 0.012, 0.25, 0.2]], 0.16); }],
  cry_cough: [3, (i, r) => { const list = []; let t = 0; for (let k = 0; k < 2; k++) { const d = 0.13, f = r.in(260, 330); list.push([air(d, [[0, 1700], [d, 900]], [[0, 0], [0.006, 1], [d, 0, 2]], r, 0.6), t, 0.8 - k * 0.2], [shout(d, [[0, f * 1.2], [d, f * 0.7]], { vowels: [[0, 'AH']], rough: 0.9, breath: 0.9, tense: 0.8, seed: 181 + i * 3 + k }), t + 0.004, 0.7 - k * 0.2], [shout(d, [[0, f * 0.55], [d, f * 0.35]], { vowels: [[0, 'AO']], scale: 0.75, rough: 0.9, seed: 191 + i * 3 + k }), t + 0.01, 0.4, 0.2]); t += r.in(0.2, 0.26); } return stack(1, list, 0.25); }],
  // small remarks of her free hand: tut-tut, mm-hm?, ugh, hmpf, a giggle, an itch, a wiped mouth
  cry_wag: [2, (i, r) => stack(0.8, [0, 0.2, 0.4].slice(0, 2 + i).flatMap((t, k) => [[mul(bp(white(0.05, r), 2500 + k * 120, 1.4), D.decay(0.05, 0.006, 0.0008)), t, 1 - k * 0.1], [D.modal(0.08, [[1250 - k * 70, 1, 0.014], [2700, 0.5, 0.008]], 0.001), t + 0.001, 0.7]]), 0.2)],
  cry_beckon: [2, (i) => { const f = 300 + i * 25, one = (sc, g, seed) => [shout(0.62, [[0, f * g], [0.2, f * 0.92 * g], [0.3, f * 1.05 * g], [0.62, f * 1.6 * g]], { vowels: [[0, 'M']], loud: [[0, 0], [0.05, 0.8], [0.2, 0.7], [0.26, 0.12], [0.32, 1], [0.62, 0]], breath: 0.15, tense: 0.25, scale: sc, seed: seed + i })]; return stack(1, [[...one(1, 1, 221), 0, 1], [...one(0.82, 0.5, 225), 0.015, 0.35, 0.2]], 0.25); }],
  cry_shoo: [2, (i, r) => { const f = 270 + i * 30, s = 0.42; return stack(0.8, [[shout(s, [[0, f * 1.1], [0.1, f * 1.2], [s, f * 0.62]], { vowels: [[0, 'UH'], [0.26, 'UW']], rough: 0.45, breath: 0.5, tense: 0.6, seed: 231 + i }), 0, 1], [shout(s, [[0, f * 0.55], [s, f * 0.3]], { vowels: [[0, 'UH']], scale: 0.78, rough: 0.7, seed: 235 + i }), 0.01, 0.45, 0.2], [air(0.3, [[0, 1000], [0.3, 1700]], [[0, 0], [0.05, 1], [0.3, 0]], r), 0.28, 0.35]], 0.2); }],
  cry_fist: [2, (i, r) => { const f = 260 + i * 20; return stack(0.7, [[air(0.32, [[0, 2300], [0.1, 1500], [0.32, 700]], [[0, 0], [0.02, 1], [0.32, 0, 2]], r, 0.8), 0, 0.9], [shout(0.24, [[0, f * 1.25], [0.24, f * 0.7]], { vowels: [[0, 'M']], tense: 0.9, rough: 0.35, breath: 0.6, seed: 241 + i }), 0, 0.8]], 0.18); }],
  cry_giggle: [2, (i, r) => { const list = []; let t = 0, f = 520 - i * 30; for (let k = 0; k < 7; k++) { const d = 0.075 + k * 0.005; list.push([lp(shout(d, [[0, f * 1.12], [d, f * 0.92]], { vowels: [[0, 'IH'], [d * 0.7, 'M']], breath: 0.45, seed: 251 + k }), 2400), t, 0.9 - k * 0.08], [lp(air(0.05, [[0, 1500], [0.05, 1100]], [[0, 0], [0.02, 1], [0.05, 0]], r), 2600), t - (k ? 0.03 : 0), 0.25]); t += d + 0.05 + (k === 2 ? 0.06 : 0); f *= k === 2 ? 1.1 : 0.965; } return stack(1.3, list, 0.22); }],
  cry_itch: [2, (i, r) => stack(1, [[air(0.5, [[0, 900], [0.45, 2300, -1]], [[0, 0], [0.4, 1, -1.5], [0.5, 0]], r, 2.4), 0, 0.8], [shout(0.45, [[0, 250], [0.45, 330 + i * 30]], { vowels: [[0, 'M']], loud: [[0, 0], [0.35, 1], [0.45, 0]], breath: 0.6, tense: 0.15, seed: 261 + i }), 0.3, 0.55]], 0.25)],
  cry_wipe: [2, (i, r) => { const list = []; for (let k = 0; k < 7; k++) list.push([mul(bp(white(0.06, r), r.in(500, 1500), 1.2), env(0.06, [[0, 0], [0.008, 1], [0.06, 0]])), k * 0.062, r.in(0.5, 1), r.pm(0.3)]); list.push([shout(0.3, [[0, 330], [0.3, 210]], { vowels: [[0, 'UH'], [0.2, 'M']], rough: 0.6, breath: 0.8, seed: 271 + i }), 0.44, 0.7]); return stack(1, list, 0.2); }],
  // a finger in her mouth
  cry_mmf: [2, (i, r) => { const f = 330 + i * 40, one = (d, g) => lp(lp(shout(d, [[0, f * g], [d * 0.25, f * 1.3 * g], [d, f * 0.72 * g]], { vowels: [[0, 'M']], tense: 0.6, rough: 0.35, seed: 171 + i }), 1100), 1700); return stack(1.1, [[one(0.34, 1), 0, 1], [one(0.2, 0.9), 0.42, 0.7], [air(0.25, [[0, 1500], [0.25, 700]], [[0, 0], [0.05, 1], [0.25, 0]], r), 0.64, 0.25]]); }],
  cry_death: [1, (i, r) => stack(4, [[shout(2.6, [[0, 470], [0.35, 520], [1.2, 330], [2.6, 165]], { vowels: [[0, 'AH'], [0.3, 'AA'], [1.4, 'AO'], [2, 'UW']], loud: [[0, 0], [0.1, 0.9], [0.8, 1], [2.6, 0]], breath: 0.45, tense: 0.35, seed: 121 }), 0, 1], [shout(2.6, [[0, 235], [0.35, 260], [1.2, 165], [2.6, 82]], { vowels: [[0, 'AA'], [1.4, 'AO']], loud: [[0, 0], [0.3, 1], [2.6, 0]], scale: 0.78, rough: 0.4, seed: 131 }), 0.03, 0.5, 0.2], [air(3, [[0, 1200], [3, 380]], [[0, 0], [0.4, 0.5], [1.8, 1], [3, 0]], r), 0.2, 0.4, -0.2]], 0.4)],
};

// ---------------------------------------------------------------- render
const dir = path.join(D.TMP, 'raw'); mkdirSync(dir, { recursive: true });
const want = process.argv[2] ? new RegExp(process.argv[2]) : /./, file = path.join(dir, 'voice.json'), done = new Map((existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []).map((s) => [s.name, s]));
const save = (name, takes) => { takes.forEach((st, i) => D.wav(path.join(dir, `${name}.${i}.wav`), st)); done.set(name, { name, count: takes.length }); };
let k = 0;
for (const [id, text] of Object.entries(SAY)) {
  k++; if (!want.test(`say_${id}`)) continue;
  const dies = id.startsWith('slain'), wins = id.startsWith('won'), soft = dies || wins || /^paid/.test(id), m = mouth(text, { rate: dies ? 1.5 : soft ? 1.35 : 1.15, seed: k });
  const mood = dies ? { f0: 178, lift: 0.75, whisper: 0.95, tense: 0.2, breath: 0.4, ghost: 0.15 } : wins ? { f0: 190, lift: 0.8, whisper: 0.8, tense: 0.25, breath: 0.3 } : id === 'gag' || id === 'fed' ? { f0: 196, tense: 0.75, lift: 1.25, breath: 0.4, rough: 0.55 } : id === 'white' || id === 'spent' ? { f0: 184, lift: 0.75, tense: 0.25, breath: 0.35, whisper: 0.7 } : /greedy|wing|rude|robbed|care|returned|^under|fedLearned|bitten/.test(id) ? { f0: 200, tense: 0.7, lift: 1.15 } : {};
  const lady = D.level(her(m, { seed: k, ...mood }), -17), takes = [lady];
  if (!/slain|won|first|manners|rude|phase|^again|^night|sameAgain/.test(id)) takes.push(D.level(her(m, { seed: k, mask: false }), -16));   // take 1 = without the mask
  save(`say_${id}`, takes); console.log(`say_${id}`, m.end.toFixed(2) + 's', takes.length);
}
for (const [name, [count, make]] of Object.entries(CRY)) { if (!want.test(name)) continue; save(name, Array.from({ length: count }, (_, i) => D.level(make(i, rng(name.length * 71 + i * 13)), -15))); console.log(name, count); }
writeFileSync(file, JSON.stringify([...done.values()]));
