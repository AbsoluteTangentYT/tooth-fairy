// The score. Three stems per phase play in lockstep (bed = basses and skins, mel = the lullaby, fury = choir, brass, iron)
// and this file decides, bar by bar, how much of each the fight has earned. On top of that the player performs:
// every blow that lands plays the next note of the lullaby in the chord of the moment, parries ring the bell,
// and when you are nearly out of teeth the orchestra holds its breath.
// The stems are rendered by our own synthesizer, see notes/music.

const LULLABY = [69, 65, 70, 69, 65, 67, 70, 74, 73, 69, 69, 65, 70, 69, 74, 77, 76, 74, 73, 74, 77, 74, 72, 69, 70, 69, 67, 69, 77, 79, 81, 77, 75, 74, 73];
const TUNE_KEY = { p1: 0, p2: 3, p3: 5 };
const JOINT = { intro: { land: 3.4, next: 7.2 }, to2: { burst: 2.6, next: 5.0 }, to3: { burst: 2.0, next: 4.6 } };
const BOX = 74, BOX_HIGH = 86;                 // what the kit's music box notes were tuned to
const D = 2;                                   // everything in the kit is in D

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };

export function createMusic(G) {
  const ctx = G.audio?.ctx;
  const M = { bpm: 150, bar: 0, beat: 0, beatPhase: 0, pulse: 0, heat: 0, mode: 'none', ready: false, update() {}, reset() {}, timeToBeat: () => 0, sync: s => s, chord: () => [50, 53, 57] };
  if (!ctx) return M;

  // ---- the desk: stems -> tape (bends time) -> veil (low-pass) -> music bus. One-shots go around the tape.
  const node = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const out = node(1.2), loops = node(), tape = ctx.createDelay(2), veil = ctx.createBiquadFilter(), solo = node(0.9);
  tape.delayTime.value = 0; veil.type = 'lowpass'; veil.frequency.value = 19000; veil.Q.value = 0.3;
  loops.connect(tape).connect(veil).connect(out); solo.connect(out); out.connect(G.audio.music || ctx.destination);
  const now = () => ctx.currentTime;
  const glide = (p, v, tau, t = now()) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau); };

  // ---- the shelf
  let score = null; const shelf = {}, asked = {};
  const url = f => new URL(`../music/${f}`, import.meta.url);
  const fetchStem = id => asked[id] ||= fetch(url(`${id}.ogg`)).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => (shelf[id] = b)).catch(e => { console.warn('music', id, e); });
  const sectionStems = s => Object.keys(score?.stems || {}).filter(k => k === s || k.startsWith(s + '_') || (s === 'title' && k === 'titleBox'));
  const fetchSection = s => Promise.all(sectionStems(s).map(fetchStem));
  const has = s => { const l = sectionStems(s); return l.length > 0 && l.every(k => shelf[k]); };
  (async () => {
    score = await fetch(url('score.json')).then(r => r.json()); M.ready = true;
    await fetchSection('title'); if (M.mode === 'title') playSection('title', 0, 2.5);
    await fetchStem('intro'); for (let i = 0; i < 80 && !window.ready; i++) await new Promise(ok => setTimeout(ok, 100));   // leave the processor to the shaders until the title stands
    await Promise.all([fetchStem('kit'), fetchSection('p1')]); await fetchStem('death');
    for (const s of ['to2', 'p2', 'to3', 'p3', 'victory']) await (s.startsWith('to') || s === 'victory' ? fetchStem(s) : fetchSection(s));
  })().catch(e => console.warn('music', e));

  // ---- a section: its stems, started on the same sample
  let cur = null, wanted = 0; const level = {};   // level: what each stem was last told to be
  function stop(sec, fade = 0.3, at = now()) {
    if (!sec) return; const g = sec.gain.gain; g.cancelScheduledValues(at); g.setTargetAtTime(0, at, fade / 3);
    for (const s of sec.src) { try { s.stop(at + fade * 2 + 0.05); } catch { /* never started */ } }
  }
  function playSection(name, startBar = 0, fadeIn = 0.02, when = now() + 0.03) {
    const ticket = ++wanted;
    if (!has(name)) { fetchSection(name).then(() => { if (ticket === wanted) playSection(name, startBar, 0.4); }); return; }
    const info = score.sections[name], barLen = 180 / info.bpm, sec = { name, info, barLen, gain: node(0), stems: {}, src: [], t0: when - startBar * barLen, start: when };
    for (const id of sectionStems(name)) {
      const s = ctx.createBufferSource(), g = node(/fury/.test(id) ? 0 : 1), len = score.stems[id].len;
      s.buffer = shelf[id]; s.loop = true; s.loopStart = score.pre; s.loopEnd = score.pre + len;
      s.connect(g).connect(sec.gain); s.start(when, score.pre + startBar * barLen); sec.src.push(s); sec.stems[id.split('_')[1] || id] = g;
    }
    sec.gain.connect(loops); sec.gain.gain.setValueAtTime(0, now()); sec.gain.gain.setValueAtTime(0, when); sec.gain.gain.linearRampToValueAtTime(name === 'title' ? 1.35 : 1, when + fadeIn);
    if (cur) stop(cur, 0.25, Math.max(now(), when - 0.02)); cur = sec; M.bpm = info.bpm; for (const k in level) delete level[k]; lastTurn = '';
  }
  // a one-shot from the shelf (joints between the phases), returns its handle
  let joint = null;
  function playJoint(id, when = now() + 0.01, offset = 0, gain = 1) {
    if (!shelf[id]) { fetchStem(id); return null; }
    const s = ctx.createBufferSource(), g = node(gain); s.buffer = shelf[id]; s.connect(g).connect(out); s.start(when, offset); return { id, src: [s], gain: g, t0: when - offset };
  }

  // ---- the small change: tuned one-shots
  const slot = name => score?.kit?.indexOf(name) ?? -1;
  function kit(name, { gain = 1, semi = 0, when = now(), dur = 3, to = solo } = {}) {
    const i = slot(name); if (i < 0 || !shelf.kit) return;
    const s = ctx.createBufferSource(), g = node(gain); s.buffer = shelf.kit; s.playbackRate.value = 2 ** (semi / 12);
    s.connect(g).connect(to); s.start(when, i * score.kitSlot + score.kitLead - 0.004, Math.min(dur, score.kitSlot - 0.1));
  }
  const chordNow = () => { const c = cur?.info.chords; return c ? c[((Math.floor((now() - cur.t0) / cur.barLen) % c.length) + c.length) % c.length] : { r: D, p: [2, 5, 9] }; };
  const fromD = pc => ((pc - D + 17) % 12) - 5;  // nearest transposition, -5..6
  const snap = (m, pcs) => { for (let k = 0; k < 7; k++) { if (pcs.includes((m + k) % 12)) return m + k; if (pcs.includes((m - k + 120) % 12)) return m - k; } return m; };
  const box = (m, gain, when) => { const high = m > 80; kit(high ? 'box2' : 'box', { semi: m - (high ? BOX_HIGH : BOX), gain, when, dur: 2.2 }); };
  // slow the tape and let it catch up again: every stem bends together and nothing falls out of step
  function bend(depth = 0.11, down = 0.28, up = 0.5) {
    const p = tape.delayTime, t = now(); p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(depth, t + down); p.linearRampToValueAtTime(0, t + down + up);
  }

  // ---- what the fight does to the music
  let heat = 0, note = 0, lastHit = -9, danger = 0, lift = 0, hush = 0, lastBeat = -1, attempts = 0, contact = false, idle = 0;
  let airborne = 0, held = 0, streak = 0, lastParry = -9, lastTaunt = -9, lastBar = -1, lastTurn = '';
  const warm = v => { heat += v * (1 - heat / 1.15); idle = 0; };              // the hotter it is, the harder it is to heat further
  const inFight = () => M.mode === 'fight';

  G.on('boss:hit', e => {
    if (!inFight() || e.immune) return; const t = now(); contact = true;
    const heavy = e.kind !== 'light' && e.kind !== 'run' && e.kind !== 'roll', k = TUNE_KEY[cur?.name] ?? 0;
    if (t - lastHit > 3.5) note = 0; lastHit = t; warm(heavy ? 0.16 : 0.1);
    const c = chordNow(), m = snap(LULLABY[note++ % LULLABY.length] + k + 12, c.p);
    box(m, heavy ? 0.85 : 0.62); if (heavy) { box(m + 12 > 98 ? m : m + 12, 0.3, t + 0.05); kit('timp', { semi: fromD(c.r), gain: 0.6 }); }
  });
  // every parry in a row climbs a step of the chord
  G.on('player:parry', () => {
    if (!inFight()) return; const t = now(), c = chordNow(); streak = t - lastParry < 9 ? streak + 1 : 0; lastParry = t; contact = true; warm(0.2);
    const tones = [c.p[0], c.p[1], c.p[2]].map(fromD).sort((a, b) => a - b), s = Math.min(streak, 5); kit('bell', { semi: tones[s % 3] + (s > 2 ? 12 : 0), gain: 0.8 }); bend(0.13, 0.3, 0.5);
  });
  G.on('player:perfectDodge', () => { if (!inFight()) return; warm(0.1); kit('glass', { semi: fromD(chordNow().r), gain: 0.5 }); bend(0.09, 0.24, 0.45); });
  G.on('player:hit', e => { if (!inFight()) return; contact = true; warm(0.08); note = 0; streak = 0; kit('lost', { semi: fromD(chordNow().r), gain: e.dmg >= 5 ? 0.8 : 0.55 }); if (e.dmg >= 5) bend(0.06, 0.12, 0.35); });
  G.on('tooth:recovered', () => { if (!inFight()) return; const c = chordNow(), m = snap(86, c.p); box(m, 0.28); box(snap(m + 4, c.p), 0.28, now() + 0.07); });
  G.on('player:heal', () => { if (inFight()) hush = 1.2; });
  G.on('player:silver', () => { if (!inFight()) return; warm(0.2); kit('swell', { semi: fromD(chordNow().r), gain: 0.5 }); });
  G.on('player:silverHit', () => { if (inFight()) kit('riposte', { semi: fromD(chordNow().r), gain: 0.75 }); });
  G.on('boss:stagger', () => { if (!inFight()) return; warm(0.5); lift = 4.2; kit('choirD', { semi: fromD(chordNow().r), gain: 0.85 }); });
  G.on('boss:riposte', () => { if (!inFight()) return; warm(0.5); kit('riposte', { semi: fromD(chordNow().r), gain: 0.95 }); bend(0.12, 0.25, 0.6); });
  G.on('boss:swing', () => warm(0.02));
  // she takes one of your teeth: the box sings the taunt, nyah nyah nyah nyah
  const taunt = (step, gain, oct = 0) => { const k = TUNE_KEY[cur?.name] ?? 0; [81, 77, 82, 81].forEach((m, i) => box(m + k + oct, gain * (i === 2 ? 1.15 : 1), now() + i * step)); };
  G.on('tooth:collected', () => { const t = now(); if (!inFight() || held || t - lastTaunt < 1.6) return; lastTaunt = t; taunt(0.13, 0.42); });
  // she opens with the blow that killed you last time: low voices and her taunt, slowly. Get past it and the choir turns to major
  G.on('boss:remembers', () => { if (!inFight()) return; kit('choirM', { semi: fromD(chordNow().r) - (fromD(chordNow().r) > 0 ? 12 : 0), gain: 0.55 }); lastTaunt = now(); taunt(0.24, 0.4, -12); });
  G.on('boss:learned', () => { if (!inFight()) return; warm(0.25); kit('choirD', { semi: fromD(chordNow().r), gain: 0.65 }); kit('glass', { semi: fromD(chordNow().r), gain: 0.5, when: now() + 0.1 }); });
  // you cut her spell short: glass and brass, and the tape stumbles
  G.on('boss:interrupted', () => { if (!inFight()) return; warm(0.25); kit('riposte', { semi: fromD(chordNow().r), gain: 0.6 }); bend(0.08, 0.15, 0.4); });
  // off the ground she takes the basses with her, and brings them down on you
  G.on('boss:fly', () => { if (!inFight()) return; airborne = 5; kit('swell', { semi: fromD(chordNow().r), gain: 0.55 }); });
  const touchdown = () => { if (!airborne || !inFight()) return; airborne = 0; for (const id of ['bed', 'mel']) if (cur?.stems[id]) { const g = cur.stems[id].gain, t = now(); g.cancelScheduledValues(t); g.setValueAtTime(1, t); level[id] = 1; } kit('brassM', { semi: fromD(chordNow().r), gain: 0.85 }); };
  G.on('boss:land', touchdown); G.on('boss:slam', touchdown);
  // in the pliers: the hall goes quiet so you can hear the box count you out
  const grip = () => { if (!inFight() || held) return; held = 3.2; glide(loops.gain, 0.22, 0.06); taunt(0.3, 0.5); };
  const letGo = () => { if (!held) return; held = 0; glide(loops.gain, 1, 0.03); if (inFight()) { warm(0.2); kit('brassM', { semi: fromD(chordNow().r), gain: 0.8 }); } };
  G.on('player:grabbed', grip); G.on('boss:grab', grip); G.on('boss:yank', letGo);
  G.on('boss:slam', e => { if (inFight() && e.heavy) kit('timp', { semi: fromD(chordNow().r), gain: 0.7 }); });
  G.on('boss:greedHurt', () => { if (inFight()) kit('choirM', { semi: fromD(chordNow().r), gain: 0.6 }); });

  // phases: the riser starts with her clip, the burst waits for hers, the new waltz enters on the bar after it
  let burstAt = 0;
  G.on('boss:phaseStart', e => {
    if (!inFight()) return; stop(cur, 0.35); cur = null; wanted++; const id = `to${e.phase}`;
    fetchSection(`p${e.phase}`); joint = playJoint(id); if (joint) { const t = joint.t0 + JOINT[id].burst - 0.03; joint.gain.gain.setValueAtTime(1, t - 0.05); joint.gain.gain.linearRampToValueAtTime(0, t); } M.mode = 'joint'; burstAt = 0;
  });
  G.on('boss:phase', e => {
    const id = `to${e.phase}`, j = JOINT[id]; if (!j || (M.mode !== 'joint' && !inFight()) || cur?.name === `p${e.phase}`) return;
    if (joint) stop(joint, 0.02); joint = playJoint(id, now() + 0.005, j.burst - 0.004); M.mode = 'fight'; heat = 0.95; contact = true; burstAt = now();
    playSection(`p${e.phase}`, 0, 0.02, now() + j.next - j.burst);
  });
  G.on('player:death', () => {
    if (!inFight() && M.mode !== 'joint') return; M.mode = 'dead';
    const p = tape.delayTime, t = now(); p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(0.95, t + 1.3);   // the whole orchestra falls down the stairs
    stop(cur, 1.1); cur = null; wanted++; if (joint) stop(joint, 0.2); joint = playJoint('death', now() + 0.12, 0, 0.95);
  });
  G.on('boss:death', () => { M.mode = 'victory'; stop(cur, 0.25); cur = null; wanted++; if (joint) stop(joint, 0.2); joint = playJoint('victory', now() + 0.01, 0, 1.4); if (!joint) fetchStem('victory').then(() => { if (M.mode === 'victory') joint = playJoint('victory', now() + 0.01, 0, 1.4); }); burstAt = now(); });

  G.on('state', ({ to, from }) => {
    if (to === 'title') { if (M.mode === 'title') return; M.mode = 'title'; if (joint) { stop(joint, 0.8); joint = null; } calm(); if (score) playSection('title', from === 'victory' ? 16 : 0, 2); return; }
    if (to === 'intro') {
      M.mode = 'intro'; calm(); stop(cur, 0.9); cur = null; wanted++; if (joint) stop(joint, 0.5); joint = playJoint('intro', now() + 0.02);
      const began = now(); if (!joint) fetchStem('intro').then(() => { if (M.mode === 'intro' && !joint) joint = playJoint('intro', now() + 0.01, now() - began); });   // started before it was loaded: come in late, but in time
      if (has('p1')) playSection('p1', 0, 0.01, now() + JOINT.intro.next); else fetchSection('p1'); return;
    }
    if (to === 'fight') {
      const phase = G.boss?.phase || G.startPhase || 1, name = `p${phase}`; M.mode = 'fight'; lift = hush = 0; contact = phase > 1; heat = phase > 1 ? 0.7 : 0.15;
      if (from === 'intro' && cur?.name === name && cur.start - now() < 0.5) return;              // the intro led us here on the beat
      calm(); if (joint) { stop(joint, 0.3); joint = null; } attempts++;
      if (cur) { stop(cur, 0.05); cur = null; }
      const from0 = from === 'dead' ? [8, 0, 32, 24][attempts % 4] : 0;                            // retries come in on different pages
      playSection(name, phase === 1 ? from0 : 0, 0.02, now() + 0.06); kit('brassM', { semi: fromD(score ? score.sections[name].chords[phase === 1 ? from0 : 0].r : D), gain: 0.7, when: now() + 0.06 });
    }
  });
  function calm() { heat = 0; danger = 0; airborne = 0; held = 0; streak = 0; const t = now(); tape.delayTime.cancelScheduledValues(t); tape.delayTime.setTargetAtTime(0, t, 0.02); glide(veil.frequency, 19000, 0.1); glide(loops.gain, 1, 0.1); }

  G.on('pause', ({ on }) => { glide(veil.frequency, on ? 420 : 19000, on ? 0.12 : 0.2); glide(loops.gain, on ? 0.5 : 1, 0.15); });

  M.reset = () => { note = 0; idle = 0; };
  M.timeToBeat = (div = 1) => { if (!cur) return 0; const b = 60 / cur.info.bpm / div, x = (now() - cur.t0) / b; return (Math.ceil(x) - x) * b; };
  // the length nearest to `sec` that makes a blow land on an eighth note, never more than `max` away from what was asked
  M.sync = (sec, max = 0.11) => { if (!cur || !inFight()) return sec; const b = 30 / cur.info.bpm, at = now() + sec - cur.t0, d = Math.round(at / b) * b - at; return Math.abs(d) <= max ? sec + d : sec; };
  M.chord = () => chordNow().p.map(pc => 48 + pc);

  let lastSet = 0;
  M.update = dt => {
    dt = Math.min(dt || G.rawDt || 0.016, 0.1); const t = now();
    if (M.mode === 'none' && G.state === 'title') { M.mode = 'title'; if (score && has('title')) playSection('title', 0, 2.5); }
    if (M.mode === 'victory' && joint && t - joint.t0 > 43 && G.state === 'victory' && !cur) playSection('title', 16, 4);
    if (cur && t >= cur.start) {
      const beats = (t - cur.t0) * cur.info.bpm / 60; M.beat = beats; M.beatPhase = beats % 1; M.bar = Math.floor(beats / 3) % cur.info.bars;
      const b = Math.floor(beats); if (b !== lastBeat) { lastBeat = b; M.pulse = b % 3 === 0 ? 1 : 0.5; onBeat(b); }
    }
    M.pulse *= Math.exp(-dt * 6);
    if (!inFight() || G.paused || t - lastSet < 0.09) return;
    const step = t - lastSet; lastSet = t; const p = G.player, b = G.boss;
    idle += step; lift = Math.max(0, lift - step); hush = Math.max(0, hush - step); heat *= Math.exp(-step / (idle > 2.5 ? 3.5 : 8));
    airborne = Math.max(0, airborne - step); if (held && (held -= step) <= 0) { held = 0.001; letGo(); }
    const dist = p?.pos && b?.pos ? Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) : 8, hpLeft = b?.maxHp ? b.hp / b.maxHp : 1, posture = b?.maxPosture ? b.posture / b.maxPosture : 0;
    danger = p?.teeth !== undefined && p.teeth > 0 && p.teeth <= 5 ? 1 : 0;
    const base = { 1: 0.06, 2: 0.22, 3: 0.42 }[b?.phase] ?? 0.06, near = 1 - smooth(5, 15, dist), h = clamp(base + heat * 0.75 + near * 0.1 + (1 - hpLeft) * 0.3 + posture * 0.16);
    M.heat = h; const fury = Math.max(smooth(0.32, 0.85, h), lift > 0 ? 1 : 0) * (danger && !lift ? 0.45 : 1), quiet = hush > 0 ? 0.55 : 1;
    const want = { bed: airborne ? 0.1 : contact ? 1 : 0.85, mel: (contact ? 0.78 + 0.22 * smooth(0.15, 0.5, h) : 0.5) * quiet * (danger ? 0.85 : 1), fury: fury * quiet };
    // choir and brass come and go on the downbeat; only a turn in the fight itself may break into a bar
    const bar = cur ? Math.floor((t - cur.t0) / cur.barLen) : 0, turn = `${lift > 0}${airborne > 0}${hush > 0}${danger}${contact}`;
    if (bar !== lastBar || turn !== lastTurn) {
      lastBar = bar; lastTurn = turn;
      for (const id in cur?.stems) { const v = want[id]; if (v === undefined || Math.abs((level[id] ?? -1) - v) < 0.01) continue; const up = v > cur.stems[id].gain.value; level[id] = v; cur.stems[id].gain.setTargetAtTime(v, t, up ? 0.09 : airborne ? 0.15 : 0.9); }
    }
    const open = lift > 0 ? 19000 : danger ? 1500 : 19000; if (level.veil !== open) { level.veil = open; glide(veil.frequency, open, danger ? 0.5 : 0.25); }
  };
  // nearly toothless: the heart keeps the waltz's time, and the box plays on alone above it
  function onBeat(b) {
    if (!inFight() || !danger || G.paused) return; if (b % 3 === 0) kit('heart', { gain: 0.95, dur: 0.9 });
    const c = chordNow(), k = TUNE_KEY[cur.name] ?? 0; if (b % 3 !== 2) box(snap(LULLABY[(b - (b / 3 | 0)) % 20] + k + 12, c.p), 0.2);
  }
  // for tests: what is sounding right now
  M.debug = () => ({ mode: M.mode, section: cur?.name, bar: M.bar, heat: +M.heat.toFixed(2), stems: cur ? Object.fromEntries(Object.entries(cur.stems).map(([k, g]) => [k, +g.gain.value.toFixed(2)])) : null, joint: joint?.id, tape: +tape.delayTime.value.toFixed(3), veil: Math.round(veil.frequency.value), loaded: Object.keys(shelf).length, ctx: ctx.state, t: +now().toFixed(2) });
  return M;
}
