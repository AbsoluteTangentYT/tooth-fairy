// Turns what happens in the fight into sound. The bank itself is computed in a worker (audio/synth.js, audio/voice.js);
// here every event finds its sound, its place in the room, and Odontia finds something to say about how you play.
import { SOUNDS, SR, renderSound } from './audio/synth.js';
import { LINES, renderLine } from './audio/voice.js';

// how much of the hall each sound wakes up (0..1), and how far its pitch may wander
const HALL = {
  step: 0.1, roll: 0.12, swing1: 0.1, swing2: 0.1, swing3: 0.14, swingHeavy: 0.2, hit: 0.24, hitHeavy: 0.36, crit: 0.6, parry: 0.7, perfectDodge: 0.7, hurt: 0.22, hurtHeavy: 0.4, coin: 0.3,
  coinDrop: 0.34, silverHit: 0.8, silverCast: 0.4, silverReady: 0.5, death: 0.8, healed: 0.4, scythe: 0.24, scytheHeavy: 0.32, glintGold: 0.4, glintRed: 0.45, slam: 0.6, stagger: 0.8, shatter: 0.9, riser: 0.4,
  wingsOpen: 0.8, bossDeath: 0.9, jawSnap: 0.8, bellTap: 0.9, flossCut: 0.6, flossTight: 0.5, molarHit: 0.45, molarFall: 0.2, gust: 0.4, crack: 0.4, victory: 0.7, coinLaid: 0.8, toothLost: 0.5, toothBack: 0.25, teethFall: 0.3, flap: 0.2, moths: 0.4, snap: 0.5, yank: 0.4, pliers: 0.3,
};
const FIXED = new Set(['silverReady', 'healed', 'victory', 'uiSelect', 'uiStart', 'toothBack', 'coin', 'lockOn', 'lockOff', 'glintGold', 'chargeFull', 'bossDeath', 'riser', 'parry', 'perfectDodge']);   // tuned: never detuned
const TUNED = { coin: 2, toothBack: 9, parry: 2, perfectDodge: 2, chargeFull: 2, silverReady: 2, healed: 2 };       // their pitch class; bent to the chord the orchestra is on
const LONG = new Set(['silverHit', 'crit', 'parry', 'stagger', 'shatter', 'wingsOpen', 'bossDeath', 'death', 'phase', 'slam', 'victory', 'jawSnap']);                             // never dropped

export function createSfx(G) {
  const A = G.audio, ctx = A?.ctx;
  if (!ctx) return { play() {}, say() {}, update() {}, reset() {} };
  const bank = Object.create(null), lines = Object.create(null);
  for (const n in SOUNDS) bank[n] = { bufs: [], last: -1, at: -9, g: SOUNDS[n].g, hall: HALL[n] ?? 0.22, wander: FIXED.has(n) ? 0 : 0.045 };

  // ---------------------------------------------------------------- filling the bank
  const toBuffer = ch => { const b = ctx.createBuffer(ch.length, ch[0].length, SR); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
  const store = ({ kind, name, v, ch }) => { if (kind === 'sound') bank[name].bufs[v] = toBuffer(ch); else if (kind === 'line') lines[name] = toBuffer(ch); };
  let ready = false, done; const loaded = new Promise(r => (done = r));
  const finished = () => { ready = true; done(); };
  function renderHere() {                                                       // no worker? then in small bites between frames
    const jobs = []; for (const n in SOUNDS) jobs.push(() => store({ kind: 'sound', name: n, v: 0, ch: renderSound(n, 0) }));
    for (const id in LINES) jobs.push(() => store({ kind: 'line', name: id, v: 0, ch: renderLine(id) }));
    const bite = () => { const t = performance.now(); while (jobs.length && performance.now() - t < 6) jobs.shift()(); if (jobs.length) setTimeout(bite, 12); else finished(); };
    bite();
  }
  let parts = 2, gaveUp = false;
  const giveUp = () => { if (!gaveUp) { gaveUp = true; renderHere(); } };
  try {
    for (const part of ['sounds', 'lines']) {                                    // one worker strikes things, the other one speaks
      const w = new Worker(new URL('./audio/worker.js', import.meta.url), { type: 'module' });
      w.onmessage = e => { if (e.data.kind === 'done') { w.terminate(); if (!--parts) finished(); } else store(e.data); };
      w.onerror = e => { console.warn('sound worker:', e.message); w.terminate(); giveUp(); };
      w.postMessage(part);
    }
  } catch { giveUp(); }

  // ---------------------------------------------------------------- where a sound is, seen from the camera
  const spot = { pan: 0, att: 1, far: 0 };
  function locate(pos) {
    const m = G.camera?.matrixWorld?.elements;
    if (!pos || !m) { spot.pan = 0; spot.att = 1; spot.far = 0; return spot; }
    const x = pos.x - m[12], y = (pos.y || 0) - m[13], z = pos.z - m[14], d = Math.hypot(x, y, z) || 1;
    const side = (x * m[0] + y * m[1] + z * m[2]) / d;
    spot.pan = Math.max(-0.8, Math.min(0.8, side * 0.85 * Math.min(1, d / 3)));
    spot.far = Math.min(1, Math.max(0, d - 6) / 26);
    spot.att = 1 / (1 + Math.max(0, d - 6.5) * 0.055);
    return spot;
  }

  // ---------------------------------------------------------------- playing
  const live = new Set(); let pending = [];
  function start(buffer, { pos, gain = 1, pitch = 1, delay = 0, hall = 0.2, bus = A.sfx, send = A.sfxSend, loop = false, pan } = {}) {
    if (ctx.state !== 'running' && !loop) return null;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = loop; src.playbackRate.value = pitch;
    const g = ctx.createGain(), p = ctx.createStereoPanner(), s = locate(pos), t = ctx.currentTime + Math.max(0, delay);
    g.gain.value = gain * s.att; p.pan.value = pan ?? s.pan;
    let node = src;
    if (s.far > 0.15) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 15000 * Math.pow(0.16, s.far); node.connect(f); node = f; }
    node.connect(g).connect(p).connect(bus);
    let w = null; if (hall > 0 && send) { w = ctx.createGain(); w.gain.value = hall * (0.7 + 0.9 * s.far); p.connect(w).connect(send); }
    src.start(t);
    const h = {
      src, gain: g.gain, pan: p.pan, rate: src.playbackRate, base: gain, t,
      stop(fade = 0.08) { const n = ctx.currentTime; try { g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, fade / 3); src.stop(n + fade * 1.6 + 0.01); } catch { /* already over */ } },
    };
    live.add(h);
    src.onended = () => { live.delete(h); p.disconnect(); w?.disconnect(); };
    return h;
  }
  function inTune(pc) {
    const c = G.state === 'fight' && G.music?.chord?.(); if (!c?.length) return 1;
    let best = 9; for (const m of c) { const d = ((m - pc + 6) % 12 + 12) % 12 - 6; if (Math.abs(d) < Math.abs(best)) best = d; }
    return Math.pow(2, best / 12);
  }
  function play(name, o = {}) {
    const b = bank[name]; if (!b) return null;
    const have = b.bufs.length; if (!have) return null;
    const now = ctx.currentTime + (o.delay || 0);
    if (!o.loop && Math.abs(now - b.at) < (o.cool ?? 0.03)) return null;
    if (live.size > 46 && !LONG.has(name)) return null;
    b.at = now;
    let v = Math.floor(Math.random() * have); if (have > 1 && v === b.last) v = (v + 1) % have; if (!b.bufs[v]) v = 0; b.last = v;
    return start(b.bufs[v], { ...o, gain: b.g * (o.gain ?? 1), pitch: (o.pitch ?? 1) * (TUNED[name] ? inTune(TUNED[name]) : 1) * (1 + (Math.random() * 2 - 1) * b.wander), hall: o.hall ?? b.hall });
  }
  const ui = (name, o = {}) => play(name, { ...o, bus: A.ui, send: null });
  // sounds that belong to a move that may still be interrupted
  const cue = (name, o) => { const h = play(name, o); if (h) pending.push(h); return h; };
  function hush(fade = 0.05) { const t = ctx.currentTime; for (const h of pending) if (h.t > t - 1.4) h.stop(fade); pending = []; }

  // ---------------------------------------------------------------- her voice
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const head = () => { const h = G.bossModel?.points?.head; if (h?.getWorldPosition && G.THREE) return h.getWorldPosition(vec); const p = G.boss?.pos; return p ? { x: p.x, y: 3.5, z: p.z } : null; };
  const vec = G.THREE ? new G.THREE.Vector3() : null;
  let speaking = null, talkEnds = 0, wordless = 0; const said = Object.create(null);
  function voice(id, { gain = 1, pitch = 1, delay = 0, hall = 0.42, cut = false } = {}) {
    const b = lines[id]; if (!b) return null;
    const now = ctx.currentTime;
    if (!cut && now < Math.max(talkEnds, wordless)) return null;
    wordless = now + delay + b.duration * 0.7;
    return start(b, { pos: head(), gain: 0.85 * gain, pitch: pitch * (0.98 + Math.random() * 0.04), delay, hall, bus: A.voice, send: A.voiceSend });
  }
  // rank 0 small talk .. 3 always heard. She does not repeat herself soon, and she lets a silence be a silence.
  function say(id, { rank = 1, delay = 0, gap = [11, 7, 2.5, 0][rank], again = 45 } = {}) {
    const l = LINES[id]; if (!l) return false;
    const now = ctx.currentTime, b = lines[id];
    if (rank < 3 && (now < talkEnds + gap || now - (said[id] ?? -999) < again)) return false;
    said[id] = now; if (speaking) speaking.stop(0.12);
    const dur = b ? b.duration : 2;
    speaking = b ? start(b, { pos: rank >= 3 ? null : head(), gain: 1, delay, hall: 0.5, bus: A.voice, send: A.voiceSend }) : null;
    talkEnds = now + delay + dur; A.duck(4, delay + dur + 0.3);
    const show = () => G.emit('subtitle', { text: l.text, time: Math.max(1.8, dur + 0.9), id });
    if (delay > 0.05) later(delay, show); else show();
    return true;
  }
  const sayOne = (ids, o) => { const fresh = ids.filter(i => ctx.currentTime - (said[i] ?? -999) > (o?.again ?? 45)); return fresh.length ? say(pick(fresh), o) : false; };

  // things that must happen in a moment, on the game's own clock
  let timers = [];
  function later(sec, fn) { const x = { t: sec, fn }; timers.push(x); return x; }

  // ---------------------------------------------------------------- the menu
  const on = (name, fn) => G.on(name, d => { try { fn(d || {}); } catch (e) { G.report ? G.report('sfx ' + name, e) : console.error(e); } });
  on('ui:move', () => ui('uiMove')); on('ui:select', () => ui('uiSelect')); on('ui:accept', () => ui('uiSelect')); on('ui:back', () => ui('uiBack'));
  on('ui:start', d => { ui('uiStart'); });
  on('pause', d => { A.muffle(d.on ? 0.62 : 0, 0.25); ui(d.on ? 'uiBack' : 'uiMove'); });

  // ---------------------------------------------------------------- the knight
  const M = { streak: 0, streakAt: 0, back: 0, backAt: 0, coins: 0, rolls: 0, swings: 0, cracks: 0, few: false, silverSaid: false, sinceHurt: 0, lowSaid: false, dodges: 0, dodgeAt: 0, idle: 0, hoard: 0, ghost: 0 };
  on('player:step', d => play('step', { pos: d.pos, gain: d.sprint ? 1.25 : d.run ? 1 : 0.6, pitch: d.foot ? 1.03 : 0.97, cool: 0.12 }));
  on('player:roll', d => play('roll', { pos: d.pos, pitch: d.back ? 1.12 : 1, gain: d.back ? 0.8 : 1 }));
  on('player:land', d => play('land', { pos: d.pos }));
  const SWING = { light1: ['swing1', 1], light2: ['swing2', 1], light3: ['swing1', 0.94], light4: ['swing3', 1], heavy: ['swingHeavy', 1], runAttack: ['swing3', 0.95], rollAttack: ['swing2', 1.08], riposte: ['swing3', 1.1], silver: null };
  on('player:swing', d => { const s = SWING[d.kind]; if (s === null) return; const [n, p] = s || ['swing1', 1]; play(n, { pos: d.pos, pitch: p * (d.charge > 0.9 ? 0.86 : 1), gain: d.charge > 0.9 ? 1.25 : 1 }); });
  let chargeSound = null;
  on('player:charge', d => { if (d.level >= 1) { play('chargeFull', { pos: d.pos }); } else { chargeSound?.stop(0.05); chargeSound = play('charge', { pos: d.pos }); } });
  const chargeOff = () => { chargeSound?.stop(0.07); chargeSound = null; };
  on('player:swing', chargeOff); on('player:hit', chargeOff); on('player:roll', chargeOff);
  on('player:parryStart', d => play('parryRaise', { pos: d.pos }));
  on('player:noStamina', d => play('noStamina', { pos: d.pos, cool: 0.4 }));
  on('player:noCoins', d => play('flaskEmpty', { pos: d.pos, pitch: 1.6, gain: 0.5 }));
  on('player:lock', d => ui(d.on ? 'lockOn' : 'lockOff'));
  let drinking = null;
  on('player:healStart', d => { drinking = play('gulp', { pos: d.pos }); });
  on('player:heal', d => { if (!d.mercy) { play('healed', { pos: d.pos }); drinking = null; } else play('healed', { pos: d.pos, gain: 0.6 }); if (d.flasks === 0) say('nomilk', { rank: 2, delay: 0.7, again: 20 }); });
  for (const e of ['player:swing', 'player:parryStart', 'player:healStart', 'player:silver']) on(e, () => { M.idle = 0; });
  on('player:flaskEmpty', d => play('flaskEmpty', { pos: d.pos }));
  on('player:perfectDodge', d => {
    play('perfectDodge', { pos: d.pos }); A.duck(7, 0.9);
    M.dodges = ctx.currentTime - M.dodgeAt < 6 ? M.dodges + 1 : 1; M.dodgeAt = ctx.currentTime;
    if (M.dodges >= 3) sayOne(['dance1'], { rank: 1, delay: 0.8, again: 60 });
  });

  // the clang climbs while you keep parrying: the better you read her, the brighter it rings
  on('player:parry', d => {
    M.streak = ctx.currentTime - M.streakAt < 7 ? Math.min(5, M.streak + 1) : 0; M.streakAt = ctx.currentTime;
    play('parry', { pos: d.pos, pitch: Math.pow(2, [0, 2, 3, 5, 7, 8][M.streak] / 12), cool: 0 });
    A.duck(9, 0.8); voice('gasp', { gain: 0.7, delay: 0.06, cut: true });
    if (M.streak >= 2) sayOne(['parry1', 'parry2'], { rank: 1, delay: 0.9 });
  });

  on('player:hit', d => {
    M.sinceHurt = 0; M.streak = 0; drinking?.stop(0.03); drinking = null;
    const heavy = d.dmg >= 5 || d.down; if (!d.dmg) { play('guard', { pos: d.pos, gain: 0.7 }); return; }
    play(heavy ? 'hurtHeavy' : 'hurt', { pos: d.pos }); A.duck(heavy ? 7 : 4, 0.5);
    if (!d.dead) startHero(heavy ? 'heroHeavy' : pick(['heroHurt1', 'heroHurt2', 'heroHurt3']), d.pos);
    if (d.dmg >= 1) play('teethFall', { pos: d.pos, delay: 0.05, cool: 0, gain: 0.5 + Math.min(0.5, d.dmg * 0.06) });      // knocked loose; each landing has its own click
    if (d.dmg >= 2 && !d.dead && !G.practice && Math.random() < 0.4) voice(pick(['laugh3', 'laugh1']), { gain: 0.75, delay: 0.55 });
    if (!d.dead && d.teethLeft <= 5 && !M.few) { M.few = true; sayOne(['few1', 'few2'], { rank: 2, delay: 0.7 }); }
  });
  function startHero(id, pos) { const b = lines[id]; if (b) start(b, { pos, gain: 0.5, hall: 0.12, bus: A.voice, send: A.voiceSend, pitch: 0.96 + Math.random() * 0.08 }); }
  on('player:death', d => { Object.assign(past, { by: d.move || G.boss?.attack || '', left: (G.boss?.hp ?? 1) / (G.boss?.maxHp || 1), milk: G.player?.flasks ?? 0, time: G.stats?.time ?? 99 }); hush(); play('death', { pos: d.pos }); startHero('heroDeath', d.pos); A.duck(14, 2.5); A.muffle(0.4, 1.2); });

  // ---------------------------------------------------------------- teeth and silver
  on('tooth:recovered', d => {                                                  // each one you save in a row is a step higher
    M.back = ctx.currentTime - M.backAt < 2.2 ? M.back + 1 : 0; M.backAt = ctx.currentTime;
    const scale = [0, 3, 5, 7, 10, 12, 15, 17]; play('toothBack', { pos: d.pos, pitch: Math.pow(2, scale[Math.min(7, M.back)] / 12), cool: 0.02 });
    if (M.back === 3) sayOne(['back1'], { rank: 1, delay: 0.3 });
  });
  on('tooth:collected', d => { play('toothLost', { pos: d.pos, cool: 0.12 }); });
  on('tooth:land', d => { if (d.kind === 'coin') play('coin', { pos: d.pos, gain: 0.4, pitch: 0.92, cool: 0.05 }); else play('toothTick', { pos: d.pos, cool: 0.025 }); });
  on('arena:tooth', d => play('jawTooth', { pos: d.pos, cool: 0.045, pitch: 0.85 + Math.random() * 0.3 }));
  on('player:pushed', d => play('roll', { pos: d.pos, pitch: 0.8 }));
  on('coin:spawn', d => play('coinDrop', { pos: d.pos, cool: 0.05 }));
  on('coin:gain', d => { const n = (d.total ?? 1); play('coin', { pos: d.pos, pitch: Math.pow(2, [-7, -7, -5, -2, 0, 3, 5, 7, 10, 12][Math.min(9, n)] / 12), cool: 0.02 }); });
  on('player:silverReady', d => play('silverReady', { pos: d.pos, delay: 0.12 }));
  on('player:silver', d => { play('silverCast', { pos: d.pos }); A.duck(8, 1.1); });
  on('player:silverHit', d => { play('silverHit', { pos: d.pos, cool: 0 }); voice('shriek', { cut: true, delay: 0.04 }); if (!M.silverSaid) { M.silverSaid = true; say('silver', { rank: 2, delay: 1.15 }); } });
  on('player:grabbed', d => startHero('heroHeavy', d.pos));

  // ---------------------------------------------------------------- your steel in her
  on('boss:hit', d => {
    if (d.immune) { play('guard', { pos: d.pos, pitch: 1.5, gain: 0.5 }); return; }
    if (d.kind === 'silver') return;                                            // has its own thunder
    const crit = d.crit || d.kind === 'riposte' || d.kind === 'crit';
    if (crit) play('crit', { pos: d.pos });
    else if (d.kind === 'heavy' || d.dmg >= 48) play('hitHeavy', { pos: d.pos, pitch: d.dmg > 85 ? 0.88 : 1 });
    else if (d.kind === 'coin') play('coinHit', { pos: d.pos });
    else play('hit', { pos: d.pos, pitch: 0.95 + Math.min(0.2, M.sinceHurt * 0.004) + (d.dmg > 40 ? -0.08 : 0) });
    if (d.open && !crit) play('crack', { pos: d.pos, gain: 0.7 });
    if (Math.random() < (d.dmg >= 48 ? 0.75 : 0.22)) voice(pick(['hurt1', 'hurt2', 'hurt3', 'hurt4']), { gain: 0.7, delay: 0.03 });
    const b = G.boss, p = G.player;                                             // your blade came from where she was not looking
    if (b && p && !b.staggered && !crit) { const x = p.pos.x - b.pos.x, z = p.pos.z - b.pos.z; if (Math.sin(b.yaw) * x + Math.cos(b.yaw) * z < -0.55 * Math.hypot(x, z)) sayOne(['behind'], { rank: 1, delay: 0.25, again: 75 }); }
    // the mask keeps count
    const left = (G.boss?.hp ?? 1) / (G.boss?.maxHp || 1), c = Math.floor((1 - left) * 10);
    if (c > M.cracks) { M.cracks = c; play('crack', { pos: d.pos, delay: 0.05 }); }
    if (left < 0.13 && left > 0 && !M.lowSaid) { M.lowSaid = true; say('notyet', { rank: 2, delay: 0.5 }); }
  });
  on('player:strike', d => {
    if (d.edge) { play('chargeFull', { pos: d.pos, gain: 0.9, cool: 0 }); play('hitHeavy', { pos: d.pos, pitch: 1.12, gain: 0.7 }); }     // the blow you earned with a perfect dodge or a parry
    if (/wing/.test(d.part || '')) play('hitWing', { pos: d.pos }); else if (d.part === 'head') play('crack', { pos: d.pos, gain: 0.55 });
  });
  on('boss:stagger', d => { hush(); play('stagger', { pos: d.pos }); voice('groan', { cut: true, delay: 0.12 }); A.duck(8, 1.4); });
  on('boss:riposte', d => { play('shatter', { pos: d.pos, gain: 0.6, pitch: 1.15 }); voice('shriek', { cut: true, delay: 0.08, pitch: 0.9 }); say('mask', { rank: 2, delay: 1.15, again: 70 }); });
  on('boss:parried', () => hush(0.03));

  // ---------------------------------------------------------------- how every move announces itself
  // [seconds after the start, sound, options]. Times are for normal speed; they shrink with her.
  const TELLS = {
    sweepR: [[0, 'draw'], [0.25, 'windup', { gain: 0.6 }]], sweepL: [[0, 'draw', { pitch: 1.15, gain: 0.8 }]],
    overhead: [[0, 'draw', { pitch: 0.8 }], [0.1, 'windup', { gain: 1 }]], hook: [[0, 'draw', { pitch: 0.66 }]],
    thrust: [[0, 'draw', { pitch: 1.35 }], [0.3, 'inhale', { gain: 0.6, pitch: 1.5 }]], spin: [[0, 'roll', { pitch: 0.6, gain: 1.2 }], [0.12, 'windup', { pitch: 1.3 }]],
    swat: [[0.05, 'pliers', { pitch: 1.2 }]], snatch: [[0.35, 'pliers'], [0.6, 'pliers', { pitch: 1.12 }]],
    flurry: [[0, 'draw', { pitch: 1.2 }], [2.15, 'windup', { gain: 1, pitch: 1.2 }]], coinFan: [[0.16, 'coinsJingle']], gust: [[0, 'inhale', { gain: 1.3 }], [0.05, 'flap', { pitch: 0.7 }]],
    floss: [[0.05, 'draw', { pitch: 1.6, gain: 0.6 }]], toothfall: [[0, 'flap', { pitch: 0.75 }], [0.1, 'windup', { gain: 0.7 }]], dive: [[0, 'windup', { pitch: 1.4, gain: 0.7 }]],
  };
  on('boss:telegraph', d => {
    hush(0.12);
    const T = TELLS[d.attack], pace = G.boss?.phase === 3 ? 0.88 : 1;
    if (T) for (const [t, n, o] of T) cue(n, { pos: d.pos, delay: t * pace, cool: 0, ...o });
    if (d.attack === 'snatch') say('aah', { rank: 2, gap: 0.2, again: 6 });
    else if (d.attack === 'dive') { if (!say('pillow', { rank: 1, again: 40 })) voice('laugh3', { gain: 0.8 }); }
    else if (d.attack === 'hook') voice('hmm', { delay: 0.55, gain: 1 });
    else if (d.attack === 'flurry') voice('laugh2', { gain: 1 });
    else if (d.attack === 'taunt') cue('pliers', { pos: d.pos });
  });
  on('boss:glint', d => {
    if (d.kind === 'red') cue('glintRed', { pos: d.pos, cool: 0 });
    else cue('glintGold', { pos: d.pos, cool: 0, gain: d.index ? 0.7 : 1, pitch: 1 + (d.index || 0) * 0.06 });
  });
  on('boss:swing', d => {
    if (d.slam) return;
    if (d.attack === 'snatch') { play('snap', { pos: d.pos, delay: Math.max(0, (d.t || 0.2) * 0.75) }); play('scythe', { pos: d.pos, pitch: 1.3 }); }
    else if (d.attack === 'swat') play('scythe', { pos: d.pos, pitch: 1.5, gain: 0.8 });
    else if (d.attack === 'thrust') play('scythe', { pos: d.pos, pitch: 1.3 });
    else if (d.attack === 'dive') { /* the landing says it all */ }
    else play(d.heavy ? 'scytheHeavy' : 'scythe', { pos: d.pos, cool: 0.05 });
    if (d.attack !== 'dive' && Math.random() < (d.heavy ? 0.8 : 0.45)) voice(pick(['grunt1', 'grunt2', 'grunt3', 'grunt4']), { gain: 0.75 });
  });
  on('boss:slam', d => {
    if (d.attack === 'toothfall') { play('bellTap', { pos: d.pos }); return; }
    play('slam', { pos: d.pos, pitch: d.attack === 'dive' ? 0.86 : 1, gain: d.heavy ? 1 : 0.7 }); A.duck(d.attack === 'dive' ? 8 : 5, 0.6);
    if (d.attack === 'dive') play('shockRing', { pos: d.pos, delay: 0.06 });
    if (d.attack === 'overhead' || d.attack === 'flurry' || d.attack === 'dive') { cue('stuckTug', { pos: d.pos, delay: 0.32 }); cue('stuckTug', { pos: d.pos, delay: 0.56, cool: 0 }); if (d.attack === 'overhead') cue('ripFree', { pos: d.pos, delay: 0.84 }); }
  });

  // you rolled too early, and she saw it: she simply waits
  on('boss:waits', d => { hush(0.2); if (!sayOne(['wait'], { rank: 1, gap: 3, again: 25 })) voice('mmmm', { cut: true }); cue('windup', { pos: d.pos || G.boss?.pos, delay: 0.25, gain: 0.8 }); });
  on('boss:interrupted', d => { hush(0.03); play('crack', { pos: d.pos, gain: 1.3 }); play('snap', { pos: d.pos, pitch: 1.25, gain: 0.7 }); voice('gasp', { cut: true }); });

  // ---------------------------------------------------------------- her other tricks
  on('boss:projectile', d => play(d.kind === 'coin' ? 'coinThrow' : 'molarFall', { pos: d.pos }));
  on('boss:projectileHit', d => play(d.kind === 'molar' ? 'molarHit' : 'coinHit', { pos: d.pos, cool: 0.04, gain: d.kind === 'molar' ? 1 : 0.7 }));
  on('boss:coinReturned', d => { play('coin', { pos: d.pos, pitch: 1.5, cool: 0 }); sayOne(['keep'], { rank: 1, delay: 0.7, again: 40 }); });
  on('boss:floss', d => { cue('flossTight', { pos: d.pos, pitch: 1.3 / Math.max(0.5, d.time || 1.1) }); });
  on('boss:flossCut', d => play('flossCut', { pos: d.pos }));
  on('boss:gust', d => { play('gust', { pos: d.pos }); play('flap', { pos: d.pos, pitch: 0.6, gain: 1.4 }); });
  on('boss:fly', d => { for (let i = 0; i < 5; i++) cue('flap', { pos: d.pos, delay: i * 0.17, pitch: 0.85 + i * 0.05, gain: 1.2, cool: 0 }); cue('flap', { pos: d.pos, delay: 1.2, cool: 0 }); cue('dive', { pos: d.pos, delay: 1.72 }); });
  on('boss:land', d => { if (d.soft) { play('land', { pos: d.pos, pitch: 0.7 }); play('bellTap', { pos: d.pos, gain: 0.5 }); play('flap', { pos: d.pos, pitch: 0.7 }); } });
  on('boss:grab', d => play('snap', { pos: d.pos, cool: 0, pitch: 0.9 }));
  on('boss:yank', d => { play('yank', { pos: d.pos }); A.duck(9, 1); startHero('heroHeavy', d.pos); voice('laugh1', { delay: 0.8, cut: true }); });
  on('boss:greed', () => { if (Math.random() < 0.6) say('greed', { rank: 1, again: 60 }); else voice('hmm', { gain: 1 }); });
  on('boss:greedHurt', () => { voice('shriek', { cut: true, pitch: 1.12 }); say('thief', { rank: 2, delay: 0.55, again: 20 }); });
  let tally = null;
  on('boss:collect', d => {                                                     // she picks up a handful, then says how many she has
    const n = d.hoard ?? (M.hoard += d.n || 1); if (tally) timers = timers.filter(x => x !== tally);
    tally = later(0.3, () => { tally = null; const id = `n${n}`; if (!(LINES[id] ? say(id, { rank: 1, gap: 1.2, again: 0 }) : sayOne(['tooth1', 'tooth2', 'tooth3'], { rank: 1, again: 40 }))) voice('hmm', { gain: 0.6, pitch: 1.1 }); });
  });
  on('boss:taunt', d => { if (d.line && LINES[d.line]) say(d.line, { rank: 1 }); });

  // ---------------------------------------------------------------- the story
  on('boss:phaseStart', d => {
    hush(); const at = d.phase === 2 ? 3.25 : 2.6;                               // real seconds until she bursts, slow motion included
    play('shatter', { pos: d.pos, gain: 0.45, pitch: 1.3 }); voice('groan', { cut: true });
    play('riser', { pitch: 2.4 / at, gain: 0.9, hall: 0.5 }); A.duck(12, at + 0.4);
    for (let i = 0; i < 6; i++) play('crack', { pos: d.pos, delay: at * (0.3 + 0.11 * i + Math.random() * 0.05), cool: 0, gain: 0.5 + i * 0.12 });
  });
  on('boss:phase', d => {
    play('wingsOpen', { cool: 0 }); play('shatter', { gain: d.phase === 3 ? 1 : 0.7, cool: 0 }); voice(d.phase === 3 ? 'scream2' : 'scream', { cut: true, gain: 1.1, hall: 0.8 });
    if (d.phase === 2) say('enough', { rank: 3, delay: 1.75, gap: 0 }); else say('look', { rank: 3, delay: 1.35, gap: 0 });
  });
  on('boss:death', d => {
    hush(); play('crit', { pos: d.pos }); voice('scream', { cut: true, gain: 0.9, pitch: 1.05, hall: 0.8 }); A.duck(14, 3);
    later(1.1, () => play('bossDeath', { gain: 1 })); later(2.6, () => say('who', { rank: 3 })); later(6.6, () => { voice('dying', { cut: true, gain: 0.7 }); });
  });
  on('intro:beat', d => { if (d.name === 'land') { const at = { pos: G.boss?.pos }; play('land', { ...at, pitch: 0.62, gain: 1.6 }); play('bellTap', { ...at, gain: 0.5 }); play('flap', { ...at, pitch: 0.6, gain: 1.2 }); } if (d.name === 'name') later(0.25, () => say('intro1', { rank: 3 })); if (d.name === 'point') { say('intro2', { rank: 3, delay: 0.1 }); play('pliers', { pos: G.boss?.pos }); } if (d.name === 'moon') { play('moths', { gain: 0.9 }); for (let i = 0; i < 9; i++) cue('flap', { delay: 0.2 + i * 0.36, pitch: 0.72, gain: 0.35 + i * 0.07, cool: 0 }); } });
  on('ui:skip', () => hush());
  // she remembers how the last one ended
  const past = { by: '', left: 1, milk: 0, time: 99, said: '' };
  function greeting(n) {
    const why = [past.left < 0.25 && 'close1', past.by === 'snatch' && 'wider1', past.time < 16 && 'soon1', past.milk >= 3 && 'milk1', n > 4 && n % 3 === 2 && 'favourite'].filter(x => x && x !== past.said)[0];
    return (past.said = why || (n === 2 ? 'again1' : n === 3 ? 'again2' : pick(['again1', 'again2', 'again3', 'again4'].filter(x => x !== past.said))));
  }
  on('fight:paid', d => { const n = d.coins || 0; for (let i = 0; i < n; i++) play('coin', { delay: 0.45 + i * 0.16, pitch: Math.pow(2, [0, 4, 7][i % 3] / 12), cool: 0 }); if (G.player?.canSilver) play('silverReady', { delay: 1.0 }); });
  let attempts = 0, hello = null;
  on('boss:remembers', () => {                                                  // she opens with what killed you
    if (past.said !== 'where1') { if (hello) { timers = timers.filter(x => x !== hello); hello = null; } if (say('where1', { rank: 2, gap: 0.2, again: 0 })) past.said = 'where1'; }
  });
  on('boss:learned', () => say('clever', { rank: 2, delay: 0.45, gap: 0.6, again: 30 }));
  on('state', ({ from, to }) => {
    if (to === 'fight') {
      attempts = G.attempts || 1; A.muffle(0, 0.2);
      if (G.practice && attempts < 2) later(1.2, () => say('practice', { rank: 3 }));
      else if (attempts > 1) hello = later(0.9, () => { hello = null; say(greeting(attempts), { rank: 2, gap: 0, again: 0 }); });
      if (from === 'intro' || from === 'title') play('jawSnap', { gain: 0.7 });
    }
    if (to === 'dead') { later(1.0, () => say(G.boss?.phase === 3 ? 'dead3' : pick(['dead1', 'dead2', 'dead3']), { rank: 3, again: 0 })); later(3.0, () => play('coinLaid', { hall: 0.9 })); }
    if (to === 'victory') later(8.0, () => play('victory'));
    if (to === 'title') { timers = []; A.muffle(0, 0.4); }
  });

  // she notices how you play
  on('boss:notice', d => {
    if (d.what === 'heal') later(0.35, () => sayOne(['heal1', 'heal2'], { rank: 1, again: 50 }));
    if (d.what === 'run') sayOne(['run1', 'run2'], { rank: 1, again: 50 });
  });
  on('player:roll', () => { M.rolls += 1; if (M.rolls > 4.2) { M.rolls = 0; sayOne(['roll1', 'roll2'], { rank: 0, again: 70 }); } });

  // ---------------------------------------------------------------- the room
  let wind = null, flutter = null, molars = new WeakSet();
  function room(dt) {
    if (ctx.state !== 'running') return;
    if (!wind && bank.wind.bufs[0]) { wind = start(bank.wind.bufs[0], { loop: true, gain: 0, hall: 0.1 }); }
    if (!flutter && bank.flutter.bufs[0]) { flutter = start(bank.flutter.bufs[0], { loop: true, gain: 0, hall: 0.08 }); }
    const t = ctx.currentTime, b = G.boss;
    wind?.gain.setTargetAtTime(G.state === 'title' ? 0.4 : G.state === 'fight' ? 0.2 : 0.34, t, 0.6);
    if (flutter) {
      const speed = b?.vel ? Math.hypot(b.vel.x, b.vel.z) : 0, up = b?.hoverY || 0, s = locate(b?.pos);
      const g = G.state === 'dead' || G.state === 'victory' || !b?.alive || b.staggered || G.paused ? 0 : (0.05 + Math.min(0.12, speed * 0.02) + Math.min(0.3, up * 0.05)) * s.att;
      flutter.gain.setTargetAtTime(G.state === 'title' ? 0.03 : g, t, 0.12); flutter.pan.setTargetAtTime(s.pan, t, 0.1); flutter.rate.setTargetAtTime(0.85 + Math.min(0.5, speed * 0.04 + up * 0.03), t, 0.15);
    }
    if (b?.shots) for (const s of b.shots) if (s.kind === 'molar' && s.told && !molars.has(s)) { molars.add(s); play('molarFall', { pos: s.target, cool: 0.02, pitch: 0.9 + Math.random() * 0.2, gain: 0.8 }); }
  }

  let slow = false;
  function update(dt = 0.016) {
    M.sinceHurt += dt; M.rolls = Math.max(0, M.rolls - dt * 0.55);
    if (!G.paused && timers.length) { const due = []; timers = timers.filter(x => (x.t -= dt) > 0 || (due.push(x), false)); for (const x of due) x.fn(); }
    if ((G.player?.teeth ?? 20) > 9) M.few = false;
    if (G.state === 'fight' && !G.paused) {
      M.idle += dt;
      if (M.idle > 13) { M.idle = 4; if (!G.boss?.staggered) sayOne(['shy'], { rank: 1, again: 40 }); }
      // the fewer teeth you have left, the more of them whisper to you
      const teeth = G.player?.teeth ?? 20, near = Math.max(0, 1 - teeth / 8), last = G.boss?.phase === 3 ? 0.25 : 0;
      if ((near || last) && (M.ghost -= dt) < 0) {
        const b = lines[pick(['ghost1', 'ghost2', 'ghost3', 'ghost4', 'ghost5', 'ghost6', 'ghost7'])];
        if (b) start(b, { pan: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.5), gain: 0.16 + 0.34 * Math.max(near, last), pitch: 0.86 + Math.random() * 0.34, hall: 0.9, bus: A.voice, send: A.voiceSend });
        M.ghost = 0.5 + Math.random() * 1.1 + 2.2 * (1 - Math.max(near, last));
      }
      if (attempts > 1 && M.sinceHurt > 24 && M.sinceHurt < 26) sayOne(['learned'], { rank: 1, again: 150 });
    }
    const s = G.timeScale !== undefined && G.timeScale > 0.05 && G.timeScale < 0.75 && G.state === 'fight';
    if (s !== slow && !G.paused) { slow = s; A.muffle(s ? 0.3 : 0, s ? 0.06 : 0.35); }          // time thickens
    room(dt);
  }
  function reset() {
    timers = []; hush(0.05); chargeOff(); drinking = null; speaking?.stop(0.1); speaking = null; talkEnds = 0; wordless = 0;
    for (const h of live) if (h !== wind && h !== flutter) h.stop(0.25);
    Object.assign(M, { streak: 0, back: 0, rolls: 0, cracks: 0, few: false, silverSaid: false, sinceHurt: 0, lowSaid: false, dodges: 0, idle: 0, hoard: 0, ghost: 2 }); slow = false;
    A.muffle(0, 0.2);
  }

  return { play, ui, say, voice, update, reset, loaded, bank, lines, LINES, get ready() { return ready; }, get voices() { return live.size; } };
}
