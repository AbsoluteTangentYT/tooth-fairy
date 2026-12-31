// The conductor: keeps layered pieces in sync, knows the beat and the chord, and lets the fight play the music.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// overtures, and what follows them
const LEADS = { intro: 'phase1', change: 'phase2' };
const LEVEL = { title: 1.75, intro: 2, phase1: 2.1, change: 1.6, phase2: 2.1, beaten: 2, death: 1.7, victory: 3.5 };   // against everything else that sounds

export function createScore(game, audio) {
  let ctx = null, out = null, list = {};
  const files = new Map();       // file -> AudioBuffer
  const pending = new Map();     // file -> promise
  let fetchBuffer = null;
  let state = 'none', wanted = null, current = null, next = null;
  let heat = 0.35, target = 0.35, forced = null, held = 0, thin = 0, proud = 0, rage = 0, paid = false;

  return {
    load, connect, set, ending, fight, setTarget, intensity, update, beat, snap, note, hold, thinOut, flow, storm, accentTime,
    get state() { return state; },
    get piece() { return current; },
    get heat() { return heat; },
  };

  // ---------------------------------------------------------------- files

  function load(manifest, fetcher) {
    list = { ...manifest }; fetchBuffer = fetcher;
    // she kneels and asks: all that is left of the orchestra is the music box from the title
    if (list.title?.stems.mel) list.beaten = { ...list.title, stems: { mel: list.title.stems.mel } };
    const order = ['title', 'intro', 'phase1', 'death', 'change', 'phase2', 'victory'];
    // one after the other, so that the title sings first and the network never clogs
    (async () => {
      for (const name of order) if (list[name]) await need(name);
    })();
  }

  function need(name) {
    const p = list[name];
    if (!p) return Promise.resolve();
    return Promise.all(Object.values(p.stems).map((file) => {
      if (!pending.has(file)) {
        pending.set(file, fetchBuffer(file).then((b) => { files.set(file, b); }, (e) => console.warn('music', e.message)));
      }
      return pending.get(file);
    })).then(() => { if (wanted && wanted.name === name) set(wanted.name, wanted.opt); });
  }

  function connect(context, node) {
    ctx = context; out = node;
    if (wanted) set(wanted.name, wanted.opt);
  }

  // ---------------------------------------------------------------- pieces

  function has(name) {
    const p = list[name];
    return !!p && Object.values(p.stems).some((f) => files.has(f));
  }

  function start(name, when, { fade = 0.01, gains = null } = {}) {
    const p = list[name];
    const piece = { name, info: p, t0: when, zero: when + (p.zero || 0), stems: {}, ends: p.loop ? Infinity : when + p.len };   // zero = its first bar line
    piece.out = ctx.createGain();
    piece.out.gain.value = LEVEL[name] ?? 1;
    piece.low = ctx.createBiquadFilter();
    piece.low.type = 'lowpass'; piece.low.frequency.value = 20000; piece.low.Q.value = 0.5;
    piece.low.connect(piece.out); piece.out.connect(out);
    for (const [stem, file] of Object.entries(p.stems)) {
      const buffer = files.get(file);
      if (!buffer) continue;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer;
      const v = gains ? gains[stem] ?? 1 : 1;
      g.gain.setValueAtTime(fade > 0.02 ? 0 : v, when);
      if (fade > 0.02) g.gain.linearRampToValueAtTime(v, when + fade);
      src.connect(g); g.connect(piece.low);
      if (p.loop) { src.loop = true; src.loopStart = p.edge; src.loopEnd = p.edge + p.len; }
      src.start(when, p.edge || 0);
      piece.stems[stem] = { src, g, v };
    }
    return piece;
  }

  function stop(piece, fade = 0.5, when = ctx.currentTime) {
    if (!piece || piece.stopped) return;
    piece.stopped = true;
    piece.out.gain.cancelScheduledValues(when);
    piece.out.gain.setTargetAtTime(0, when, Math.max(0.005, fade / 4));
    for (const s of Object.values(piece.stems)) { try { s.src.stop(when + fade * 1.5 + 0.05); } catch { /* over */ } }
    setTimeout(() => piece.out.disconnect(), (when - ctx.currentTime + fade * 1.5 + 0.4) * 1000);
  }

  // like a gramophone when somebody leans on it
  function windDown(piece, sec) {
    const t = ctx.currentTime;
    for (const s of Object.values(piece.stems)) {
      s.src.playbackRate.setValueAtTime(1, t);
      s.src.playbackRate.exponentialRampToValueAtTime(0.32, t + sec);
    }
    piece.low.frequency.setValueAtTime(9000, t);
    piece.low.frequency.exponentialRampToValueAtTime(160, t + sec);
    stop(piece, sec);
  }

  // names: title intro phase1 change phase2 victory death none
  function set(name, opt = {}) {
    if (name === 'transition' || name === 'phase') name = 'change';
    if (name === 'menu') name = 'title';
    if (!ctx || (name !== 'none' && list[name] && !has(name))) {
      wanted = { name, opt };
      if (ctx && list[name]) need(name);
      if (current && ctx) { stop(current, 1); current = null; }
      state = name;
      return;
    }
    wanted = null;
    if (state === name && current && !current.stopped && !opt.restart) return;
    const t = ctx.currentTime, was = current;
    state = name;
    if (next) { stop(next, 0.05); next = null; }
    held = 0; thin = proud = rage = 0;
    if (name === 'none' || !has(name)) { stop(was, opt.fade ?? 1.2); current = null; return; }

    if (name === 'title') {
      stop(was, 1.2);
      current = start('title', t + 0.08, { fade: 1.2 });
    } else if (name === 'intro') {
      stop(was, 0.8);
      current = start('intro', t + 0.05);
      if (has('phase1')) queue('phase1', current.t0 + list.intro.len);
    } else if (name === 'phase1' || name === 'phase2') {
      if (was && LEADS[was.name] === name && !was.stopped && t < was.ends - 0.05) {
        // the overture leads into it by itself, unless somebody starts to fight, see fight()
        state = was.name;
        queue(name, was.ends);
      } else {
        stop(was, 0.12);
        current = start(name, t + 0.04, { gains: gainsNow(name) });
      }
      heat = Math.max(heat, 0.45);
    } else if (name === 'change') {
      stop(was, 0.35);
      current = start('change', t + 0.03);
      if (has('phase2')) queue('phase2', current.t0 + list.change.len);
    } else if (name === 'death') {
      if (was) windDown(was, 1.5);
      current = start('death', t + (opt.delay ?? 0.7));
    } else if (name === 'beaten') {
      stop(was, 0.5);
      current = start('beaten', t + 0.9, { fade: 0.6 });
    } else if (name === 'victory') {
      // cut her down and it goes quiet at once. pay her, and she sings along
      stop(was, paid ? 1.2 : 0.06);
      current = start('victory', t + (opt.delay ?? (paid ? 0.7 : 2.2)), { gains: { all: 1, her: paid ? 1 : 0 } });
    }
  }

  function ending(v) { paid = !!v; }

  // the first blow falls before the overture is over: come in at the next bar
  function fight() {
    if (!ctx || !next || !current || current.name !== 'intro') return;
    const t = ctx.currentTime, bar = barLength(current), at = current.zero + Math.ceil((t + 0.08 - current.zero) / bar) * bar;
    if (at > next.t0 - bar * 0.5) return;
    const name = next.name;
    stop(next, 0.01);
    queue(name, at);
  }

  function queue(name, when) {
    if (next) stop(next, 0.01);
    next = start(name, when, { gains: gainsNow(name) });
  }

  function barLength(piece) { return (60 / piece.info.bpm) * (piece.info.beats || 3); }

  // ---------------------------------------------------------------- what the fight does to it

  function intensity(v) { forced = v === null || v === undefined ? null : clamp(v, 0, 1); }

  // she is down: the orchestra holds its breath for `sec`, then falls back in on a bar line
  function hold(sec) { if (ctx) held = Math.max(held, ctx.currentTime + sec); }

  // 0..1, how close the knight is to toothless
  function thinOut(v) { thin = clamp(v, 0, 1); }

  // the third hand: a music box losing its teeth, flies, a cello that sags. It takes the tune over as the night goes bad
  function bad() { return game.rot?.level ?? 0; }

  // 0..1, how long he has been fighting without a scratch: a trumpet of his own that has to be earned, and that is gone with the first tooth
  function flow(v) { proud = clamp(v, 0, 1); }

  // 0..1, everything she has left, all at once: drums and a choir that only come out for the end of the night
  function storm(v) { rage = clamp(v, 0, 1); }

  function gainsNow(name) {
    if (name !== 'phase1' && name !== 'phase2') return null;
    const holding = ctx && held > ctx.currentTime;
    const hot = Math.max(name === 'phase2' ? 0.45 : 0, heat, rage);
    const rot = smooth(0.06, 0.75, bad()), hero = smooth(0.3, 0.9, proud), room = 1 / Math.sqrt(1 + 0.35 * rot * rot + 0.4 * hero * hero + 0.65 * rage * rage);      // more hands, not more noise
    return {
      base: (holding ? 0.3 : 1 - thin * 0.1) * room,
      mel: (holding ? 0.9 : 1 - smooth(0.3, 1, bad()) * 0.3) * room,
      pow: holding ? 0 : smooth(0.2, 0.8, hot) * (1 - thin * 0.25) * room,
      rot: rot * (holding ? 1 : 0.85) * room,
      hero: hero * (holding ? 0.6 : 1) * room,
      storm: holding ? 0 : rage * room,
    };
  }

  function update(rdt) {
    if (!ctx) return;
    if (next && ctx.currentTime >= next.t0 - 0.02) {
      if (current && !current.stopped) stop(current, current.info.loop ? 0.6 : 3, next.t0);   // an overture may ring out
      current = next; next = null; state = current.name;
    }
    const goal = forced ?? target;
    heat += (goal - heat) * (1 - Math.exp(-rdt * (goal > heat ? 1.6 : 0.35)));
    if (current && current.info.loop && !current.stopped) {
      const g = gainsNow(current.name);
      if (g) {
        for (const [k, s] of Object.entries(current.stems)) {
          const v = g[k] ?? 1;
          if (Math.abs(v - s.v) > 0.015) { s.v = v; s.g.gain.setTargetAtTime(v, ctx.currentTime, k === 'hero' ? v ? 0.5 : 0.05 : k === 'storm' ? v ? 0.9 : 0.06 : 0.12); }
        }
        const cut = held > ctx.currentTime ? 1400 : 20000;
        if (current.cut !== cut) { current.cut = cut; current.low.frequency.setTargetAtTime(cut, ctx.currentTime, cut > 2000 ? 0.25 : 0.05); }
      }
    }
  }

  function setTarget(v) { target = clamp(v, 0, 1); }

  // ---------------------------------------------------------------- beat and harmony

  function beat() {
    const p = current;
    if (!ctx || !p || p.stopped || !p.info.bpm) return { on: false, bar: 0, beat: 0, frac: 0, toBeat: 0, toBar: 0, beatLen: 0.4 };
    const len = 60 / p.info.bpm, n = p.info.beats || 3;
    let t = ctx.currentTime - p.zero;
    if (p.info.loop && t > 0) t %= p.info.len;
    const b = Math.max(0, t) / len, bar = Math.floor(b / n);
    return { on: true, bar, beat: Math.floor(b) % n, frac: b % 1, toBeat: (1 - (b % 1)) * len, toBar: (n - (b % n)) * len, beatLen: len };
  }

  // stretch or squeeze a windup a little so that the blow lands on a beat (or on the eighth between two)
  function snap(seconds, range = 0.15) {
    const p = current;
    if (!ctx || !p || p.stopped || !p.info.loop || seconds < 0.25) return seconds;
    const len = 60 / p.info.bpm, land = ctx.currentTime + seconds - p.t0;
    for (const grid of [len, len / 2]) {
      const to = seconds + Math.round(land / grid) * grid - land;
      if (Math.abs(to / seconds - 1) <= range) return to;
    }
    return seconds;
  }

  // context time of the next n-th of a beat, for answers that should sit in the music
  function accentTime(div = 2, atLeast = 0.03) {
    const p = current;
    if (!ctx) return 0;
    if (!p || p.stopped || !p.info.bpm) return ctx.currentTime + atLeast;
    const grid = 60 / p.info.bpm / div, t = ctx.currentTime + atLeast - p.zero;
    return p.zero + Math.ceil(t / grid) * grid;
  }

  // semitones above D for the i-th tone of the chord that is sounding right now
  function note(i, when) {
    const p = current;
    let chord = [0, 3, 7];
    if (ctx && p && p.info.chords && !p.stopped) {
      let t = (when ?? ctx.currentTime) - p.zero;
      if (p.info.loop && t > 0) t %= p.info.len;
      const bar = clamp(Math.floor(t / barLength(p)), 0, p.info.chords.length - 1);
      chord = p.info.chords[bar] || chord;
    }
    const n = chord.length;
    return chord[((i % n) + n) % n] + 12 * Math.floor(i / n);
  }
}
