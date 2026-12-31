// Glues the raw sounds into a few files and writes assets/audio/bank.json. node notes/audio/pack.mjs [near|wide|air|voice]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as D from './dsp.mjs';
const { SR, N } = D;
const dir = path.join(D.TMP, 'raw'), only = process.argv[2];

function readWav(file) {
  const b = readFileSync(file), n = (b.length - 44) / 4, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = b.readInt16LE(44 + i * 4) / 32767; R[i] = b.readInt16LE(46 + i * 4) / 32767; }
  return [L, R];
}

const bankFile = path.join(D.OUT, 'bank.json');
const bank = existsSync(bankFile) ? JSON.parse(readFileSync(bankFile, 'utf8')) : { packs: {}, s: {}, music: {} };
const sfx = JSON.parse(readFileSync(path.join(dir, 'sfx.json'), 'utf8'));
const voice = existsSync(path.join(dir, 'voice.json')) ? JSON.parse(readFileSync(path.join(dir, 'voice.json'), 'utf8')) : [];

// small dry things are mono, everything with a room around it keeps both sides
const WIDE = /^(swing_coin|parry|guard_break|hit_heavy|hit_coin|hit_mask|riposte|perfect|collapse|flap|scythe|tell|slam|gust|dive|takeoff|extract|bite|tooth_big|spike|drill|ring|stagger|mask|wing_break|dissolve|ui_start|bell|coin_tower|coin_throw|creak|rot_crumble|rot_spread|cleanse|wash|thunder)/;
const packs = { near: [], wide: [], air: [], voice: [] };
for (const s of sfx) packs[s.loop ? 'air' : WIDE.test(s.name) ? 'wide' : 'near'].push(s);
for (const s of voice) packs.voice.push(s);

for (const [pack, list] of Object.entries(packs)) {
  if (!list.length || (only && only !== pack)) continue;
  const mono = pack === 'near' || pack === 'voice', chunks = [], gap = 0.07;
  let at = 0.05;
  for (const s of list) {
    const entry = { p: pack, v: [] };
    for (let i = 0; i < s.count; i++) {
      let st = readWav(path.join(dir, `${s.name}.${i}.wav`));
      if (s.loop) { // a little of the other end on both sides, so that the codec never sees an edge
        const e = N(0.12); entry.edge = 0.12;
        st = st.map((c) => { const o = new Float32Array(c.length + 2 * e); o.set(c.subarray(c.length - e), 0); o.set(c, e); o.set(c.subarray(0, e), e + c.length); return o; });
      }
      if (mono) { const m = st[0]; for (let k = 0; k < m.length; k++) m[k] = (m[k] + st[1][k]) * 0.5; st = [m]; }
      entry.v.push([+at.toFixed(4), +(st[0].length / SR).toFixed(4)]);
      chunks.push([st, at]);
      at += st[0].length / SR + gap;
    }
    bank.s[s.name] = entry;
  }
  const out = Array.from({ length: mono ? 1 : 2 }, () => D.buf(at + 0.05));
  for (const [st, t] of chunks) st.forEach((c, k) => D.add(out[k], c, t));
  D.encode(`fx_${pack}`, out, pack === 'air' ? 4 : 6);
  bank.packs[pack] = `fx_${pack}`;
  console.log(pack, list.length, 'sounds', chunks.length, 'takes', at.toFixed(1) + 's', mono ? 'mono' : 'stereo');
}
writeFileSync(bankFile, JSON.stringify(bank));
