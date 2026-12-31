// Sound: one-shots out of a few packed files, a layered score that follows the fight, and the mixing desk.
// Everything in assets/audio was synthesized by the scripts in notes/audio.
import { soundOf } from './sounds.js';
import { createScore } from './score.js';
import { wireEvents } from './events.js';

const BASE = new URL('../../assets/audio/', import.meta.url);
const RATE = 48000;
const MAX_VOICES = 56;
const FIGHT = 0.8;                // the effects against the score and her voice

export function createAudio(game) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const volumes = { master: 0.8, music: 0.8, sfx: 1, voice: 1 };
  const buffers = new Map();      // pack name -> AudioBuffer
  const last = new Map();         // sound name -> { variant, time, live }
  const voices = new Set();
  const asked = {};               // how often every sound was wanted, 0 = it is not in the bank
  const listener = { x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0, set: false };
  let ctx = null, bank = null, nodes = null, lowTarget = 20000, rot = 0, sore = 0, speech = 0;       // speech = until then she is talking

  const ext = pickFormat();
  const decoder = OAC ? new OAC(2, 1, RATE) : null, thin = OAC ? new OAC(2, 1, 32000) : null;

  const api = {
    get ctx() { return ctx; },
    get ready() { return !!ctx && ctx.state === 'running'; },
    get bank() { return bank; },
    get nodes() { return nodes; },
    get talking() { return !!ctx && speech > ctx.currentTime; },
    volumes, buffers, voices, asked,
    load, unlock, play, loop, length, setVolume, setVolumes, duck, giveWay, muffle, shut, sour, hoarse, stumble, update, reset,
    now: () => (ctx ? ctx.currentTime : 0),
  };
  const score = createScore(game, api);
  Object.assign(api, {
    score,
    music: (state, opt) => score.set(state, opt),
    setMusic: (state, opt) => score.set(state, opt),
    intensity: (v) => score.intensity(v),
    beat: () => score.beat(),
    snap: (seconds, range) => score.snap(seconds, range),
  });
  const wired = wireEvents(game, api);
  api.wired = wired;

  const follow = (key, v) => {
    if (key === 'volume') setVolume('master', v);
    if (key === 'music') setVolume('music', v);
    if (key === 'sfx') { setVolume('sfx', v); setVolume('voice', v); }
  };
  const wishes = game.settings;
  if (wishes) { for (const k of ['volume', 'music', 'sfx']) if (wishes[k] !== undefined) follow(k, wishes[k]); wishes.onChange?.(follow); }

  const wake = () => unlock();
  for (const type of ['pointerdown', 'mousedown', 'keydown', 'touchend']) window.addEventListener(type, wake, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  const loading = load();
  api.loaded = loading;
  return api;

  // ---------------------------------------------------------------- files

  function pickFormat() {
    const a = document.createElement('audio');
    return a.canPlayType && a.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  }

  async function fetchBuffer(file) {
    const res = await fetch(new URL(`${file}.${ext}`, BASE));
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const bytes = await res.arrayBuffer();
    // speech, rubble and the low strings have nothing up there: a third less memory
    const by = /voice|wide|_base$|_rot$|_hero$|_storm$/.test(file) ? thin : decoder;
    return new Promise((ok, no) => by.decodeAudioData(bytes, ok, no));
  }

  function load() {
    if (api.loaded) return api.loaded;
    return (async () => {
      try {
        const res = await fetch(new URL('bank.json', BASE));
        if (!res.ok) return;
        bank = await res.json();
        const jobs = Object.keys(bank.packs).map(async (name) => {
          try { buffers.set(name, await fetchBuffer(bank.packs[name])); } catch (e) { console.warn('sound', e.message); }
        });
        score.load(bank.music || {}, fetchBuffer);
        await Promise.all(jobs);
      } catch (e) {
        console.warn('sound', e.message);
      }
    })();
  }

  // ---------------------------------------------------------------- the desk

  function unlock() {
    if (!ctx) {
      try { ctx = new AC({ latencyHint: 'interactive', sampleRate: RATE }); } catch { ctx = new AC(); }
      nodes = buildDesk(ctx);
      setVolumes(volumes);
      score.connect(ctx, nodes.music);
    }
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
    return ctx;
  }

  function buildDesk(c) {
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -5; limiter.knee.value = 4; limiter.ratio.value = 16;
    limiter.attack.value = 0.002; limiter.release.value = 0.16;
    // whatever still gets through is rounded off instead of cut off
    const half = gain(0.5), ceiling = c.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 8193 }, (_, i) => { const x = i / 2048 - 2, a = Math.abs(x); return a < 0.72 ? x : Math.sign(x) * (0.72 + 0.27 * Math.tanh((a - 0.72) / 0.27)); });
    limiter.connect(half); half.connect(ceiling); ceiling.connect(c.destination);
    const master = gain(volumes.master, limiter);
    // slow motion and heavy blows close this filter for a moment
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 20000; low.Q.value = 0.4; low.connect(master);
    const musicVol = gain(volumes.music, low);
    const musicDuck = gain(1);
    const rotten = buildRot(c, musicDuck, musicVol);
    const sfxVol = gain(volumes.sfx, low);
    const sfx = gain(FIGHT, sfxVol);
    const voiceVol = gain(volumes.voice, master);
    const voice = gain(1), throat = buildThroat(c, voice, voiceVol);
    const ui = gain(1, master);
    const room = c.createConvolver(); room.normalize = false; room.buffer = roomImpulse(c);
    const roomOut = gain(0.72, sfxVol);
    room.connect(roomOut);
    const send = gain(1, room);
    return { limiter, ceiling, master, low, rotten, throat, musicVol, music: musicDuck, sfxVol, sfx, voiceVol, voice, ui, room, send };
  }

  // the score goes bad together with the teeth: the speed starts to waver like a worn music box, and a second one plays along a little out of tune
  function buildRot(c, from, to) {
    const wave = (hz) => { const o = c.createOscillator(); o.frequency.value = hz; o.start(); return o; };
    const slow = wave(0.63), quick = wave(4.7), depth = [], trip = c.createConstantSource();
    trip.offset.value = 0; trip.start();
    const line = (sign, level) => {
      const d = c.createDelay(0.2), g = c.createGain();
      d.delayTime.value = 0.008; g.gain.value = level;
      for (const [o, sec] of [[slow, 0.0024], [quick, 0.00016]]) { const k = c.createGain(); k.gain.value = 0; o.connect(k); k.connect(d.delayTime); depth.push([k, sign * sec]); }
      trip.connect(d.delayTime); from.connect(d); d.connect(g); g.connect(to);
      return g;
    };
    const main = line(1, 1), double = line(-1.3, 0);
    let free = 0;
    return {
      set(v) {
        const t = c.currentTime;
        for (const [k, sec] of depth) k.gain.setTargetAtTime(sec * v, t, 0.6);
        main.gain.setTargetAtTime(1 - v * 0.18, t, 0.6);
        double.gain.setTargetAtTime(v * 0.5, t, 0.6);
      },
      // one tooth of the comb is missing: the tune sags for a moment, then it creeps back to the beat, so slowly that it stays in tune
      trip(v, when) {
        const t = Math.max(when, c.currentTime + 0.01), long = 2.7;
        if (t < free) return;
        free = t + long + 0.05;
        trip.offset.setValueCurveAtTime(Float32Array.from({ length: 160 }, (_, i) => {
          const s = i / 159 * long, u = Math.min(1, s / 0.32), w = Math.max(0, (s - 0.32) / (long - 0.32));
          return v * 0.04 * (u * u * (3 - 2 * u)) * (1 - w * w * (3 - 2 * w));
        }), t, long);
      },
    };
  }

  // her voice goes with the teeth she swallowed: it gurgles, and a second, lower throat starts to talk along
  function buildThroat(c, from, to) {
    const gain = (v, dest) => { const g = c.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; };
    const clean = gain(1, to), wet = gain(0), below = gain(0, to);
    from.connect(clean);
    const bubbles = c.createBufferSource(), len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0, next = 0, size = 1, start = 0; i < len; i++) {
      if (i >= next) { start = i; size = (0.022 + Math.random() * 0.03) * c.sampleRate; next = Math.min(len, i + size); }
      d[i] = -(Math.sin(Math.PI * (i - start) / size) ** 2);
    }
    bubbles.buffer = b; bubbles.loop = true; bubbles.connect(wet); wet.connect(clean.gain); bubbles.start();
    // the lower throat: two delays that keep running away from the voice and take turns
    const T = 0.11, SPAN = 0.03, n = Math.round(T * c.sampleRate), ramp = c.createBuffer(1, n, c.sampleRate), turn = c.createBuffer(1, n, c.sampleRate);
    for (let i = 0; i < n; i++) { ramp.getChannelData(0)[i] = i / n * SPAN; turn.getChannelData(0)[i] = Math.sin(Math.PI * i / n) ** 2; }
    const rough = c.createWaveShaper(), dark = c.createBiquadFilter();
    rough.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(x * 5 + 0.35 * Math.abs(x)) * 0.5; });
    dark.type = 'lowpass'; dark.frequency.value = 2100; rough.connect(dark); dark.connect(below);
    for (const at of [0, T / 2]) {
      const line = c.createDelay(0.1), g = gain(0, rough);
      line.delayTime.value = 0.002; from.connect(line); line.connect(g);
      for (const [buffer, dest] of [[ramp, line.delayTime], [turn, g.gain]]) { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(dest); s.start(0, at); }
    }
    return { set(v) { const t = c.currentTime; wet.gain.setTargetAtTime(v * 0.6, t, 0.4); below.gain.setTargetAtTime(v * 0.85, t, 0.4); } };
  }

  function hoarse(v) {
    if (!nodes || Math.abs(v - sore) < 0.02 && (v > 0 || sore === 0)) return;
    sore = v; nodes.throat.set(v);
  }

  // 0 = as clean as at the start of the night, 1 = the last tooth has a hole in it
  function sour(v) {
    if (!nodes || Math.abs(v - rot) < 0.01 && (v > 0 || rot === 0)) return;
    rot = v; nodes.rotten.set(v);
  }

  // 0..2, on a beat
  function stumble(v = 1, when = 0) { if (nodes) nodes.rotten.trip(Math.max(0, Math.min(2, v)), when); }

  // the air under the bed: soft, wide, linen eats the highs
  function roomImpulse(c) {
    const len = Math.floor(c.sampleRate * 1.9), buf = c.createBuffer(2, len, c.sampleRate);
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 1073741824 - 1; };
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0, lp2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / c.sampleRate;
        const k = 0.62 * Math.exp(-t * 2.2) + 0.05;
        lp += (rnd() - lp) * k;
        lp2 += (lp - lp2) * 0.02;
        const rise = Math.min(1, Math.max(0, (t - 0.012) / 0.03));
        d[i] = (lp - lp2) * rise * Math.exp(-t * 3.7) * 0.11;
      }
      for (let k = 0; k < 9; k++) {
        const i = Math.floor((0.013 + k * 0.0087 + (rnd() + 1) * 0.004) * c.sampleRate);
        d[i] += (rnd() > 0 ? 1 : -1) * 0.16 * Math.exp(-k * 0.28);
      }
    }
    return buf;
  }

  function setVolume(which, v) {
    volumes[which] = Math.max(0, Math.min(1, v));
    setVolumes(volumes);
  }

  // squared, so that half on the slider sounds like half
  function setVolumes(v = {}) {
    if (v.volume !== undefined) volumes.master = v.volume;
    for (const k of ['master', 'music', 'sfx', 'voice']) if (v[k] !== undefined) volumes[k] = v[k];
    if (!nodes) return;
    const t = ctx.currentTime, set = (n, x) => n.gain.setTargetAtTime(x * x, t, 0.03);
    set(nodes.master, volumes.master);
    set(nodes.musicVol, volumes.music);
    set(nodes.sfxVol, volumes.sfx);
    set(nodes.voiceVol, volumes.voice);
  }

  // music steps back for a blow that matters
  function duck(sec = 0.35, depth = 0.45) {
    if (!nodes) return;
    const g = nodes.music.gain, t = ctx.currentTime, end = t + sec;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(speech > t ? Math.min(depth, 0.45) : depth, t, 0.012);
    if (speech > end) g.setTargetAtTime(0.45, end, 0.12);
    g.setTargetAtTime(1, Math.max(end, speech), 0.22);
  }

  // she speaks: the fight steps back a little, the music more
  function giveWay(sec) {
    if (!nodes) return;
    speech = ctx.currentTime + sec;
    duck(sec, 0.45);
    const g = nodes.sfx.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(FIGHT * 0.72, t, 0.03);
    g.setTargetAtTime(FIGHT, t + sec, 0.15);
  }

  // hz = where the world closes, sec = for how long
  function muffle(hz = 900, sec = 0.4) {
    if (!nodes) return;
    const f = nodes.low.frequency, t = ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setTargetAtTime(hz, t, 0.015);
    f.setTargetAtTime(lowTarget, t + sec, 0.18);
  }

  // the pause menu: the fight goes on behind a pillow
  function shut(on) {
    if (!nodes) return;
    const t = ctx.currentTime;
    lowTarget = on ? 420 : 20000;
    nodes.low.frequency.cancelScheduledValues(t);
    nodes.low.frequency.setTargetAtTime(lowTarget, t, on ? 0.05 : 0.12);
    nodes.sfx.gain.cancelScheduledValues(t);
    nodes.sfx.gain.setTargetAtTime(on ? 0 : FIGHT, t, 0.08);
    nodes.voice.gain.setTargetAtTime(on ? 0 : 1, t, 0.08);
  }

  // ---------------------------------------------------------------- playing

  function length(name) {
    const v = bank && bank.s[name];
    return v ? v.v[0][1] : 0;
  }

  function pickVariant(name, count) {
    const l = last.get(name);
    if (count < 2) return 0;
    let v = Math.floor(Math.random() * count);
    if (l && v === l.variant) v = (v + 1 + Math.floor(Math.random() * (count - 1))) % count;
    return v;
  }

  // opt: pos {x,y,z}, vol, pitch (factor), semi (semitones), delay, when (context time), variant, send, bus, pan, lp, offset (skip the first seconds of it)
  function play(name, opt = {}) {
    if (!ctx || !bank || ctx.state === 'closed') return null;
    const def = soundOf(name) || {}, src = bank.s[def.from || name];
    asked[name] = (asked[name] || 0) + (src ? 1 : 0);
    if (!src) return null;
    const buffer = buffers.get(src.p);
    if (!buffer) return null;
    const now = ctx.currentTime, l = last.get(name) || { variant: -1, time: -9, live: 0 };
    const gap = def.gap ?? 0.03;
    if (!opt.when && now + (opt.delay || 0) - l.time < gap) return null;
    if (l.live >= (def.max ?? 6) && !opt.loop) return null;
    if (voices.size >= MAX_VOICES && !opt.loop && (def.prio ?? 1) < 2) return null;

    let vol = (def.vol ?? 1) * (opt.vol ?? 1) * (1 - Math.random() * (def.volVar ?? 0.1));
    let pan = opt.pan ?? 0, cut = opt.lp ?? 0, far = 0;
    if (opt.pos && listener.set) {
      const s = place(opt.pos);
      vol *= s.gain; pan = s.pan; far = s.far;
      if (s.cut < 15000) cut = cut ? Math.min(cut, s.cut) : s.cut;
    }
    if (vol < 0.002) return null;

    const variant = opt.variant !== undefined ? opt.variant % src.v.length : pickVariant(name, src.v.length);
    const [off, dur] = src.v[variant];
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const spread = def.pitchVar ?? 0.05;
    const rate = (def.pitch ?? 1) * (opt.pitch ?? 1) * 2 ** ((opt.semi || 0) / 12) * (1 + (Math.random() * 2 - 1) * spread);
    node.playbackRate.value = rate;

    const g = ctx.createGain();
    g.gain.value = vol;
    let tail = node, filter = null, panner = null;
    if (cut) {
      filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = cut; filter.Q.value = 0.3;
      tail.connect(filter); tail = filter;
    }
    tail.connect(g); tail = g;
    if (pan || opt.pos) {
      panner = ctx.createStereoPanner(); panner.pan.value = pan;
      tail.connect(panner); tail = panner;
    }
    const bus = opt.bus || def.bus || 'sfx';
    tail.connect(nodes[bus]);
    const wet = (opt.send ?? def.send ?? 0.18) * (1 + far * 1.5);
    let sendGain = null;
    if (wet > 0.001 && bus !== 'ui') { sendGain = ctx.createGain(); sendGain.gain.value = wet; tail.connect(sendGain); sendGain.connect(nodes.send); }

    const when = opt.when ?? now + (opt.delay || 0);
    const handle = {
      name, node, gain: g, panner, filter, base: vol, rate, done: false,
      stop(fade = 0.05) {
        if (this.done) return;
        const t = ctx.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, Math.max(0.004, fade / 3));
        try { node.stop(t + fade * 1.6 + 0.02); } catch { /* already over */ }
      },
      vol(v, time = 0.06) { g.gain.setTargetAtTime(v * (def.vol ?? 1), ctx.currentTime, time); },
      pitch(p, time = 0.06) { node.playbackRate.setTargetAtTime((def.pitch ?? 1) * p, ctx.currentTime, time); },
      at(pos) {
        const s = place(pos);
        if (panner) panner.pan.setTargetAtTime(s.pan, ctx.currentTime, 0.05);
        return s.gain;
      },
    };
    if (opt.loop) {
      node.loop = true;
      node.loopStart = off + (src.edge || 0);
      node.loopEnd = off + dur - (src.edge || 0);
      if (opt.fadeIn) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + opt.fadeIn); }
      node.start(when, node.loopStart + Math.random() * (node.loopEnd - node.loopStart) * (opt.randomStart ? 1 : 0));
    } else {
      const skip = Math.min(opt.offset || 0, dur * 0.8);
      node.start(when, off + skip, dur - skip);
    }
    l.variant = variant; l.time = when; l.live++;
    last.set(name, l);
    voices.add(handle);
    node.onended = () => {
      handle.done = true;
      l.live = Math.max(0, l.live - 1);
      voices.delete(handle);
      for (const n of [node, g, panner, filter, sendGain]) if (n) n.disconnect();
    };
    return handle;
  }

  function loop(name, opt = {}) {
    return play(name, { ...opt, loop: true, randomStart: opt.randomStart ?? true });
  }

  // the camera is the ear, but it hangs a few metres behind the knight: nothing gets quieter within 7 m
  function place(pos) {
    const dx = pos.x - listener.x, dy = (pos.y || 0) - listener.y, dz = pos.z - listener.z;
    const dist = Math.hypot(dx, dy, dz) || 0.001;
    const side = (dx * listener.rx + dy * listener.ry + dz * listener.rz) / dist;
    const over = Math.max(0, dist - 7);
    return {
      gain: 1 / (1 + over * 0.055),
      pan: Math.max(-0.85, Math.min(0.85, side * 0.8)),
      cut: 18000 * Math.exp(-over / 26) + 900,
      far: Math.min(1, over / 24),
    };
  }

  // every picture, in real seconds; also while the game is paused
  function update(rdt = 0) {
    const cam = game && game.camera;
    if (cam && cam.matrixWorld) {
      const m = cam.matrixWorld.elements;
      listener.x = m[12]; listener.y = m[13]; listener.z = m[14];
      listener.rx = m[0]; listener.ry = m[1]; listener.rz = m[2];
      listener.set = true;
    }
    if (!ctx) return;
    score.update(rdt);
    wired.update(game.dt ?? rdt, rdt);
  }

  function reset() {
    wired.reset();
  }
}
