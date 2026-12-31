// Plays the game with the bot and keeps what comes out of the speakers as a wav file, plus a list of every sound that was asked for.
// shot --script notes/audio/listen.mjs "index.html?fight=1&bot=1"      SEC=20 NAME=x to change how long and the name, ONLY=music|sfx|voice to hear one of them
// DO="step;step" does these steps of shot before it listens, LIVE="step;step" while it does
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const sec = +(process.env.SEC || 12), name = process.env.NAME || 'listen', dir = process.env.TMPDIR || '.';
export default async (page, { sleep, step }) => {
  await page.waitForFunction('window.ready');
  await page.evaluate(() => {
    const A = game.audio, seen = (window.__asked = {}), miss = (window.__miss = {}), log = (window.__log = []);
    if (!A.unlock || !A.nodes && !A.unlock()) return;
    const n = A.nodes, c = A.ctx, chunks = (window.__chunks = []);
    const sp = c.createScriptProcessor(8192, 2, 2);
    sp.onaudioprocess = (e) => { for (let ch = 0; ch < 2; ch++) chunks.push(new Float32Array(e.inputBuffer.getChannelData(ch))); };
    n.ceiling.connect(sp); sp.connect(c.destination);
    // how loud each bus is, 23 times a second
    window.__bus = { music: [], sfx: [], voice: [] };
    for (const k in window.__bus) {
      const m = c.createScriptProcessor(2048, 1, 1), row = window.__bus[k];
      m.onaudioprocess = (e) => { const d = e.inputBuffer.getChannelData(0); let q = 0; for (const v of d) q += v * v; row.push(q / d.length); };
      n[k + 'Vol'].connect(m); m.connect(c.destination);
    }
    for (const [k, v] of Object.entries(A.bank?.s || {})) void v, k;
    game.events.on('*', (d, name) => { if (!/step|flap/.test(name)) log.push([+c.currentTime.toFixed(2), name, d && (d.name || d.kind || d.mark || d.id || '')].join(' ')); });
  });
  await step('key F9');
  if (process.env.ONLY) await page.evaluate((only) => { for (const k of ['music', 'sfx', 'voice']) if (k !== only) game.audio.setVolume(k, 0); }, process.env.ONLY);
  if (process.env.DO) for (const s of process.env.DO.split(';')) await step(s.trim());
  await page.evaluate(() => { window.__t0 = game.audio.now(); window.__chunks.length = 0; for (const k in window.__bus) window.__bus[k].length = 0; });
  const over = sleep(sec * 1000);
  if (process.env.LIVE) for (const s of process.env.LIVE.split(';')) await step(s.trim());
  await over;
  const out = await page.evaluate(() => {
    const ch = window.__chunks, n = Math.floor(ch.length / 2), i16 = new Int16Array(n * 8192 * 2);
    for (let b = 0; b < n; b++) for (let i = 0; i < 8192; i++) { i16[(b * 8192 + i) * 2] = ch[b * 2][i] * 32767; i16[(b * 8192 + i) * 2 + 1] = ch[b * 2 + 1][i] * 32767; }
    const u = new Uint8Array(i16.buffer); let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return { pcm: btoa(s), log: window.__log, bus: window.__bus, t0: window.__t0, asked: game.audio.asked, state: game.audio.ctx.state, voices: [...game.audio.voices].map((v) => v.name), fight: game.state, piece: game.audio.score.piece?.name, heat: game.audio.score.heat };
  });
  const pcm = Buffer.from(out.pcm, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(path.join(dir, `${name}.wav`), Buffer.concat([h, pcm]));
  delete out.pcm;
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(out, null, 1));
  console.log('ctx', out.state, 'game', out.fight, 'piece', out.piece, 'heat', out.heat, 'voices', out.voices.length, (pcm.length / 192000).toFixed(1) + 's');
  console.log(JSON.stringify(out.asked));
};
