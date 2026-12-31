// The sound engine: one AudioContext, four buses, a cathedral made of filtered noise, a limiter at the end.
//
//   music ─ duck ─ volume ─┐
//   sfx ─ volume ──────────┼─ mix ─ muffle (low-pass) ─ glue ─ limiter ─ master ─ out
//   voice ─ volume ────────┤
//   reverb ─ hall ─────────┘                 ui ───────────────┘ (never muffled)

const clamp01 = v => Math.min(1, Math.max(0, v));

export function createAudio(G) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC({ latencyHint: 'interactive' });
  const muted = new URLSearchParams(location.search).get('mute') === '1';
  const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };

  // ---- the way out
  const master = gain(muted ? 0 : 0.95);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 2; limiter.ratio.value = 20;
  limiter.attack.value = 0.0015; limiter.release.value = 0.12;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14; glue.knee.value = 14; glue.ratio.value = 1.8;  // loose, so a crit is still louder than a cut
  glue.attack.value = 0.018; glue.release.value = 0.22;
  const muffler = ctx.createBiquadFilter();
  muffler.type = 'lowpass'; muffler.frequency.value = 20000; muffler.Q.value = 0.4;
  const mix = gain(0.8);
  mix.connect(muffler).connect(glue).connect(limiter).connect(master).connect(ctx.destination);

  // ---- the buses
  const music = gain(), duckGain = gain(), musicVol = gain(0.72);
  music.connect(duckGain).connect(musicVol).connect(mix);
  const sfx = gain(), sfxVol = gain(0.9);
  sfx.connect(sfxVol).connect(mix);
  const voice = gain(), voiceVol = gain(0.95);
  voice.connect(voiceVol).connect(mix);
  const ui = gain(0.8);
  ui.connect(limiter);

  // ---- the hall: a stone nave under a pillow. Bright early slaps, then a long dark tail.
  function hallImpulse(seconds) {
    const sr = ctx.sampleRate, n = Math.floor(seconds * sr), ir = ctx.createBuffer(2, n, sr);
    const pre = Math.floor(0.016 * sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0, lp2 = 0, open = 0, env = 0;
      for (let i = pre; i < n; i++) {
        if (((i - pre) & 31) === 0) {
          const t = (i - pre) / sr;
          open = 0.06 + 0.75 * Math.exp(-t * 2.6);
          env = Math.exp(-t * 2.35) * (1 - Math.exp(-(t + 0.0004) * 60)) * (1 + 0.9 * Math.exp(-t * 1.2));
        }
        lp += open * ((Math.random() * 2 - 1) - lp);
        lp2 += 0.012 * (lp - lp2);                         // take the mud out of the tail
        d[i] = (lp - lp2 * 0.8) * env;
      }
      for (let k = 0; k < 14; k++) {
        const at = pre + Math.floor((0.004 + Math.random() ** 1.4 * 0.095) * sr);
        const a = (Math.random() < 0.5 ? -1 : 1) * (0.75 - k * 0.04);
        for (let j = 0; j < 24; j++) d[at + j] += a * (1 - j / 24) * (0.5 + Math.random() * 0.5) * 0.5;
      }
    }
    return ir;
  }
  const reverb = gain(), hall = ctx.createConvolver(), hallVol = gain(0.55);
  hall.normalize = true;
  setTimeout(() => { hall.buffer = hallImpulse(3.4); }, 0);  // the title screen need not wait for an echo
  reverb.connect(hall).connect(hallVol).connect(mix);
  // sends that follow the volume sliders, so a muted bus has no ghost in the hall
  const sfxSend = gain(0.9), voiceSend = gain(0.95);
  sfxSend.connect(reverb); voiceSend.connect(reverb);

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  // ---- volume
  const vol = { master: 1, music: 1, sfx: 1, voice: 1 };
  function setVolume(bus, v) {
    v = clamp01(v); if (!(bus in vol)) return; vol[bus] = v;
    const t = ctx.currentTime, curve = v * v;            // sliders feel even when the curve is squared
    const to = (p, x) => p.setTargetAtTime(x, t, 0.03);
    if (bus === 'master') { to(master.gain, muted ? 0 : 0.95 * curve); }
    if (bus === 'music') to(musicVol.gain, 0.72 * curve);
    if (bus === 'sfx') { to(sfxVol.gain, 0.9 * curve); to(sfxSend.gain, 0.9 * curve); }
    if (bus === 'voice' || bus === 'sfx') { const w = bus === 'voice' ? curve : vol.voice ** 2 * curve; to(voiceVol.gain, 0.95 * w); to(voiceSend.gain, 0.95 * w); }
  }
  const getVolume = bus => vol[bus];

  // ---- the two gestures the whole mix can make
  function duck(db, seconds = 0.4) {
    const g = duckGain.gain, t = ctx.currentTime, low = Math.pow(10, -Math.abs(db) / 20);
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(low, t + 0.03);
    g.setValueAtTime(low, t + 0.03 + seconds * 0.4);
    g.linearRampToValueAtTime(1, t + 0.03 + seconds);
  }
  let muffled = 0;
  function muffle(amount, seconds = 0.3) {
    amount = clamp01(amount); if (Math.abs(amount - muffled) < 0.004) return; muffled = amount;
    const f = muffler.frequency, t = ctx.currentTime;
    f.cancelScheduledValues(t); f.setValueAtTime(Math.max(60, f.value), t);
    f.exponentialRampToValueAtTime(20000 * Math.pow(0.018, amount), t + Math.max(0.02, seconds));
  }

  // ---- browsers keep audio asleep until somebody touches something
  const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
  for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend?.(); else wake(); });
  function padTouched() {
    const pads = navigator.getGamepads?.() || [];
    for (const p of pads) if (p) for (const b of p.buttons) if (b.pressed) return true;
    return false;
  }

  // a controller alone cannot wake the sound (browser rule), so the title screen says what does
  let nudge = null, awake = false;
  function askForSound() {
    const quiet = !muted && ctx.state !== 'running' && G.state === 'title' && G.stateTime > 1.2;
    if (!nudge) {
      if (!quiet) return;
      nudge = document.createElement('div'); nudge.textContent = 'Click or press any key for sound';
      nudge.style.cssText = 'position:absolute;right:6.5rem;bottom:4.4rem;font-style:italic;font-size:2.4rem;color:var(--dim);transition:opacity .6s;opacity:0';
      (document.getElementById('ui') || document.body).appendChild(nudge);
    }
    nudge.style.opacity = quiet ? 0.75 + 0.25 * Math.sin(performance.now() / 420) : 0;
    if (!quiet && ctx.state === 'running') { const n = nudge; nudge = null; awake = true; setTimeout(() => n.remove(), 700); }
  }

  let last = {};
  function readSettings() {
    const s = G.settings; if (!s) return;
    const m = s.master ?? s.volume;
    if (m !== undefined && m !== last.master) setVolume('master', last.master = m);
    if (s.music !== undefined && s.music !== last.music) setVolume('music', last.music = s.music);
    if (s.sfx !== undefined && s.sfx !== last.sfx) setVolume('sfx', last.sfx = s.sfx);
  }

  const api = {
    ctx, master, mix, music, sfx, voice, ui, reverb, sfxSend, voiceSend, noiseBuffer,
    setVolume, getVolume, duck, muffle, wake,
    get now() { return ctx.currentTime; },
    get muffled() { return muffled; },
    update() {
      if (ctx.state !== 'running' && !document.hidden && padTouched()) wake();
      if (!awake) askForSound();
      readSettings();
    },
    reset() { muffle(0, 0.15); }
  };
  return api;
}
