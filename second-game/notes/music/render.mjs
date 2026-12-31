// node notes/music/render.mjs [title p1 p2 p3 joints]   renders the score into music/*.ogg
// Loops are written as [last 0.25 s][loop][first 0.75 s] so the seam is perfect whatever the codec shaves off.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as S from './synth.mjs';
import * as score from './score.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../../music'), tmp = process.env.TMPDIR || here;
const PRE = 0.25, POST = 0.75;
// loudness of every stem, dB RMS (the mix is decided here, in one place)
const LOUD = { title: -21, titleBox: -22, p1_bed: -19.5, p1_mel: -20, p1_fury: -19, p2_bed: -19, p2_mel: -19, p2_fury: -18.5, p3_bed: -19, p3_mel: -19, p3_fury: -17.5, intro: -19, to2: -17.5, to3: -18, death: -18.5, victory: -16.5, kit: -20 };
// last touch of tone per stem
const TONE = {
  // the beds must still drive on laptop speakers, which play nothing under 200 Hz: less skin, more bow
  p1_bed: [['ls', 100, 0.7, -4], ['hs', 320, 0.7, 7]], p2_bed: [['ls', 100, 0.7, -4], ['hs', 320, 0.7, 7]], p3_bed: [['ls', 100, 0.7, -4], ['hs', 320, 0.7, 7]],
  p1_mel: [['hs', 3000, 0.7, -1.5]], p2_mel: [['hs', 2200, 0.7, -3.5]], p3_mel: [['hs', 2200, 0.7, -4]], title: [['hs', 2500, 0.7, 4], ['pk', 220, 0.8, -2]],
  p1_fury: [['pk', 360, 0.8, -5], ['hs', 1700, 0.7, 4]], p2_fury: [['pk', 420, 0.8, -2], ['hs', 2600, 0.7, 3]], p3_fury: [['pk', 520, 0.8, -2], ['hs', 2600, 0.7, 3.5]],
  death: [['pk', 360, 0.7, -7], ['hs', 1200, 0.7, 5]], intro: [['hs', 2500, 0.7, 2]], victory: [['pk', 250, 0.7, -2.5], ['hs', 3000, 0.7, 4]],
};
mkdirSync(out, { recursive: true });

function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 8); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(S.SR, 24); b.writeUInt32LE(S.SR * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40);
  const f = new Float32Array(b.buffer, b.byteOffset + 44 - (b.byteOffset + 44) % 4, 0); void f; for (let i = 0; i < n; i++) { b.writeFloatLE(L[i], 44 + i * 8); b.writeFloatLE(R[i], 48 + i * 8); } writeFileSync(file, b);
}
const run = (cmd, args) => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('close', c => c ? no(new Error(cmd + ' ' + c)) : ok()); });

const parts = process.argv.slice(2);
if (parts.length !== 1) {
  const list = parts.length ? parts : ['title', 'p1', 'p2', 'p3', 'joints'];
  await Promise.all(list.map(p => run(process.execPath, [fileURLToPath(import.meta.url), p])));
  const man = { pre: PRE, stems: {}, sections: {} };
  for (const f of readdirSync(here)) if (f.endsWith('.part.json')) { const j = JSON.parse(readFileSync(path.join(here, f), 'utf8')); Object.assign(man.stems, j.stems); if (j.section) man.sections[j.name] = j.section; if (j.kit) Object.assign(man, j.kit); }
  writeFileSync(path.join(out, 'score.json'), JSON.stringify(man)); console.log('score.json', Object.keys(man.stems).length, 'stems');
} else {
  const name = parts[0], t0 = Date.now(); S.setSeed({ title: 11, p1: 22, p2: 33, p3: 44, joints: 55 }[name]);
  const stems = {}, info = score[name]((id, sec, circ = true) => stems[id] = new S.Stem(sec, circ)), t1 = Date.now(), ir = S.makeIR(name === 'title' ? 4.2 : 3.2), J = { name, stems: {} };
  if (name === 'joints') J.kit = info; else J.section = { bpm: info.bpm, bars: info.bars, chords: info.chords.map(c => ({ r: c.root, p: c.pcs })) };
  const jobs = [];
  for (const [id, st] of Object.entries(stems)) {
    S.finish(st, ir, 1); for (const [type, f, q, dB] of TONE[id] || []) for (const x of [st.L, st.R]) S.filt(x, st.len, S.biquad(type, f, q, dB));
    const raw = S.stats(st), g = 10 ** (((LOUD[id] ?? -20) - raw.rms) / 20);
    // the kit's slots are levelled one by one
    if (id === 'kit') for (let a = 0; a < st.len; a += 3 * S.SR) { let m = 1e-9; for (let i = a; i < a + 3 * S.SR; i++) m = Math.max(m, Math.abs(st.L[i]), Math.abs(st.R[i])); for (let i = a; i < a + 3 * S.SR; i++) { st.L[i] *= 0.75 / m / g; st.R[i] *= 0.75 / m / g; } }
    // gentle tape: rounds the tallest peaks, keeps the body
    for (const x of [st.L, st.R]) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g * 0.9) / 0.9;
    let L = st.L, R = st.R; const s = S.stats(st);
    if (st.circ) { const a = Math.round(PRE * S.SR), b = Math.round(POST * S.SR), pad = x => { const y = new Float32Array(x.length + a + b); y.set(x.subarray(x.length - a), 0); y.set(x, a); y.set(x.subarray(0, b), a + x.length); return y; }; L = pad(L); R = pad(R); }
    const w = path.join(tmp, id + '.wav'); wav(w, L, R); J.stems[id] = { len: st.len / S.SR, loop: st.circ };
    jobs.push(run('ffmpeg', ['-v', 'error', '-y', '-i', w, '-c:a', 'libopus', '-b:a', id === 'kit' || !st.circ ? '128k' : '112k', '-vbr', 'on', path.join(out, id + '.ogg')])); console.log(id, (st.len / S.SR).toFixed(1) + 's', 'raw', JSON.stringify(raw), 'gain', g.toFixed(2), 'before tape', (raw.peak + 20 * Math.log10(g)).toFixed(1), 'final', JSON.stringify(s));
  }
  await Promise.all(jobs); writeFileSync(path.join(here, name + '.part.json'), JSON.stringify(J)); console.log(name, 'notes', t1 - t0, 'ms, total', Date.now() - t0, 'ms');
}
