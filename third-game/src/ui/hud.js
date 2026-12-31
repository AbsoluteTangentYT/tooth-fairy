// What you see while you fight: your teeth, the thread of your breath, her coins, and her.
import { paintTooth, paintSocket, paintGhost, paintCoin, paintDecay } from './toothart.js';

const N = 10;
// one upper jaw of milk teeth, left to right as you look at it
const JAW = [
  ['molar2', 47, 41], ['molar1', 42, 43], ['canine', 34, 51], ['lateral', 33, 46], ['incisor', 42, 52],
  ['incisor', 42, 52], ['lateral', 33, 46], ['canine', 34, 51], ['molar1', 42, 43], ['molar2', 47, 41],
];
const PAD = 8;

export const el = (tag, cls, parent, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.append(e);
  return e;
};

export const NIGHTS = ['', '', 'The second night', 'The third night', 'Every night'];

export function createHud(game, root) {
  const you = el('div', 'you', root);
  const jaw = el('canvas', 'jaw', you);
  const thread = el('div', 'thread', you, '<i></i><b class="ghost"></b><b class="now"></b>');
  const purse = el('div', 'purse', you);
  const slots = [0, 1, 2].map(() => el('div', 'slot', purse));
  const tip = el('div', 'tip', purse);
  const her = el('div', 'her', root);
  const name = el('div', 'name', her, '<span class="who"></span><span class="num"></span>');
  const stolenBox = el('div', 'stolen', name);
  const bar = el('div', 'bar', her, '<canvas width="1984" height="30"></canvas><b class="rim"></b><b class="ghost"></b><b class="hp"></b><b class="white"></b><u class="best"></u>');
  const stance = el('div', 'stance', her, '<b></b>');
  const lock = el('div', 'lock', root, '<svg viewBox="-12 -12 24 24"><path d="M0-10 2.2-2.2 10 0 2.2 2.2 0 10-2.2 2.2-10 0-2.2-2.2z" fill="#fff" fill-opacity=".95" stroke="#0a0d18" stroke-width=".8"/><circle r="1.5" fill="#b0344c"/></svg>');
  const tag = el('div', 'tag', root, 'Practice<em>You can not fall asleep</em>');
  const hint = el('div', 'hint', root);
  const line = el('div', 'line', root);
  const choice = el('div', 'choice', root, '<div></div><div></div>');
  const calls = [0, 1, 2, 3].map(() => ({ e: el('div', 'call', root), t: 9, life: 1, x: 0, y: 0 }));
  const far = [0, 1, 2, 3].map(() => {            // teeth that lie where you are not looking
    const e = el('div', 'far', root, '<i></i>'), good = paintTooth('incisor', 30, 38, false, {}, 2, 4), bad = paintTooth('incisor', 30, 38, false, { rot: 1 }, 2, 4);
    e.append(good, bad);
    return { e, arrow: e.firstChild, bad, on: false };
  });
  const quick = el('div', 'quick', root);
  let quickT = 0;
  const who = name.querySelector('.who'), num = name.querySelector('.num');
  const tGhost = thread.querySelector('.ghost'), tNow = thread.querySelector('.now');
  const bGhost = bar.querySelector('.ghost'), bNow = bar.querySelector('.hp'), bWhite = bar.querySelector('.white'), bBest = bar.querySelector('.best');
  const sNow = stance.querySelector('b'), bRim = bar.querySelector('.rim');
  paintDecay(bar.querySelector('canvas'));      // what she has lost does not go dark, it goes bad

  // ---- her stolen teeth, little and lit
  const taken = (i, rot) => paintTooth(['molar1', 'canine', 'incisor', 'canine', 'molar1'][i], 18, 24, i > 2, { rot }, 2, 2);
  const stolen = Array.from({ length: 5 }, (_, i) => { const c = taken(i, 0); stolenBox.append(c); return c; });
  let sick = 0;                                 // how bad they look: 0 white, 1 yellow and brown, 2 rotten
  function sicken(stage) {
    sick = stage;
    stolen.forEach((c, i) => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.drawImage(taken(i, [0, .5, 1][stage]), 0, 0); });
  }

  // ---- the jaw
  const g = jaw.getContext('2d');
  let art = [], k = 1;
  const teeth = JAW.map(([shape, w, h], i) => ({
    shape, w, h, flip: i >= 5, x: 0, y: 0, state: 2, shown: 2, off: 0, vy: 0, rot: 0, vr: 0, dx: 0, vx: 0, fall: 0, flash: 0, drop: 1, shake: 0, kind: '',
  }));
  let shatter = 0, rowShown = 0;
  const bits = [];                              // what is left of a tooth that broke for good
  function burst(t) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.28, sp = 60 + Math.random() * 190;
      bits.push({ x: t.x + t.w * (.2 + Math.random() * .6), y: t.y + t.h * (.1 + Math.random() * .8), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70, r: 1.4 + Math.random() * 3.4, a, w: (Math.random() - .5) * 16, t: 0, c: (t.kind === 'rot' ? ['#2a160c', '#a87a34', '#6b3f1a'] : ['#ffc954', '#f6f0e2', '#f6f0e2'])[i % 3] });
    }
  }
  game.events.on('teeth:shatter', ({ n }) => { shatter += n; });
  let turned = 0;                               // teeth that went bad out there since the last frame
  game.events.on('tooth:rot', () => { turned++; });
  let px = 10;
  for (let i = 0; i < N; i++) {
    const t = teeth[i];
    t.x = px; px += t.w + 2.2;
    const u = (i - 4.5) / 4.5;
    t.y = 10 + (1 - u * u) * 9;                 // the smile
    t.tilt = u * -.055;
  }

  function paint() {
    k = Math.min(3, (jaw.clientHeight || innerHeight * 7 * 16 / 1080) / 112 * (devicePixelRatio || 1));
    jaw.width = Math.round(512 * k); jaw.height = Math.round(112 * k);
    art = teeth.map((t) => ({
      whole: paintTooth(t.shape, t.w, t.h, t.flip, {}, k, PAD),
      cracked: paintTooth(t.shape, t.w, t.h, t.flip, { cracked: true }, k, PAD),
      mended: paintTooth(t.shape, t.w, t.h, t.flip, { mended: true }, k, PAD),
      rotten: paintTooth(t.shape, t.w, t.h, t.flip, { rot: 1 }, k, PAD),
      rottenCracked: paintTooth(t.shape, t.w, t.h, t.flip, { rot: 1, cracked: true }, k, PAD),
      hurt: paintTooth(t.shape, t.w, t.h, t.flip, { tint: .55 }, k, PAD),
      socket: paintSocket(t.shape, t.w, t.h, t.flip, k, PAD),
      ghost: paintGhost(t.shape, t.w, t.h, t.flip, k, PAD),
      ghostBad: paintGhost(t.shape, t.w, t.h, t.flip, k, PAD, true),
    }));
    slots.forEach((s) => { s.querySelector('canvas')?.remove(); s.append(paintCoin(40, 2 * Math.max(1, k))); });
    dirty = true;
  }

  let dirty = true, time = 0, lastHp = 100;

  // hp in fives: 10 a whole tooth, 5 a cracked one
  function stateOf(i, hp) { const left = hp - i * 10; return left >= 7.5 ? 2 : left > 0.01 ? 1 : 0; }

  function setHp(hp, quiet) {
    for (let i = N - 1; i >= 0; i--) {              // the last one in is the first one out
      const t = teeth[i], s = stateOf(i, hp);
      if (s === t.state) continue;
      if (s < t.state) {
        t.flash = 1; t.shake = 1;
        if (s === 0 && !quiet && shatter > 0) { shatter--; burst(t); }
        else if (s === 0 && !quiet) { t.fall = .001; t.vy = -150 - Math.random() * 60; t.vx = 30 + Math.random() * 70; t.vr = 3 + Math.random() * 6; t.off = 0; t.dx = 0; t.rot = 0; t.was = t.state; }
      } else if (!quiet) { t.drop = 0; t.flash = .9; t.fall = 0; }
      t.state = s;
    }
    shatter = 0;
    if (hp < lastHp && !quiet) for (const t of teeth) t.shake = Math.max(t.shake, .5);
    lastHp = hp; dirty = true;
  }

  function glow(x, y, r, a) {
    const l = g.createRadialGradient(x, y, 0, x, y, r);
    l.addColorStop(0, `rgba(255, 238, 190, ${a})`); l.addColorStop(1, 'rgba(255, 226, 160, 0)');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = l;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function drawJaw(dt) {
    const loose = looseTeeth().length, left = lastHp;
    const chatter = left <= 20 && left > 0, alone = !!game.combat?.last && left <= 10 && left > 0;
    let moving = chatter || loose > 0 || bits.length > 0;
    // the teeth that were put back are the last ones in the row, and some of them were bad already
    const row = game.teeth?.row, back = row ? row.length : game.teeth?.mended || 0, inJaw = Math.ceil((left - .01) / 10);
    let code = 1;
    for (let i = 0; i < back; i++) code = code * 2 + (row && row[i] === 'rot' ? 1 : 0);
    if (code !== rowShown) { rowShown = code; dirty = true; }
    for (; turned > 0; turned--) if (loose) { burst({ ...teeth[Math.min(N, inJaw + loose) - 1], kind: 'rot' }); moving = true; }
    for (const t of teeth) {
      if (t.flash > 0) { t.flash = Math.max(0, t.flash - dt * 3.2); moving = true; }
      if (t.shake > 0) { t.shake = Math.max(0, t.shake - dt * 3.4); moving = true; }
      if (t.drop < 1) { t.drop = Math.min(1, t.drop + dt * 3.4); moving = true; }
      if (t.fall > 0) { t.fall += dt; t.vy += 1500 * dt; t.off += t.vy * dt; t.dx += t.vx * dt; t.rot += t.vr * dt; if (t.fall > .8) t.fall = 0; moving = true; }
    }
    if (!moving && !dirty) return;
    dirty = moving;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, jaw.width, jaw.height);
    // the holes that can still be filled: the nearest ones light up, one for every tooth lying out there
    const firstEmpty = Math.ceil((left - .01) / 10);
    for (let i = 0; i < N; i++) {
      const t = teeth[i], a = art[i];
      const cx = t.x + t.w / 2, cy = t.y;
      const place = (img, dx = 0, dy = 0, rot = 0, alpha = 1, sc = 1) => {
        const c = Math.cos(t.tilt + rot) * sc, s = Math.sin(t.tilt + rot) * sc;
        g.globalAlpha = alpha;
        g.setTransform(c * k, s * k, -s * k, c * k, (cx + dx) * k, (cy + dy) * k);
        g.drawImage(img, -t.w / 2 - PAD, -PAD, t.w + PAD * 2, t.h + PAD * 2);
      };
      const sh = t.shake * t.shake, jx = (sh ? Math.sin(time * 95 + i * 2) * 3.2 * sh : 0) + (chatter && t.state ? Math.sin(time * 47 + i * 1.7) * .9 : 0);
      const jy = (sh ? Math.cos(time * 83 + i) * 2.2 * sh : 0) + (chatter && t.state ? Math.abs(Math.sin(time * 31 + i)) * 1.1 : 0);
      if (t.state < 2) place(a.socket);
      if (t.state === 0) {
        const o = i - firstEmpty;
        if (o >= 0 && o < loose) {
          const bad = out[o];                       // the light goes out of it as it goes bad
          if (bad < 1) place(a.ghost, 0, 0, 0, (.55 + .45 * Math.sin(time * 5.2 - o * .5)) * (1 - bad));
          if (bad > 0) place(a.ghostBad, 0, 0, 0, bad);
        }
      } else {
        const o = i - (inJaw - back);
        t.kind = o < 0 ? '' : row && row[o] === 'rot' ? 'rot' : 'gold';
        const img = t.kind === 'rot' ? (t.state === 1 ? a.rottenCracked : a.rotten) : t.state === 1 ? a.cracked : t.kind ? a.mended : a.whole;
        const d = 1 - t.drop, bounce = t.drop < 1 ? -d * d * 46 + Math.sin(t.drop * 9) * d * 5 : 0;
        // the last one stands alone, and shines
        const lone = alone ? .5 + .5 * Math.sin(time * 4.4) : 0, sc = alone ? 1.22 + lone * .05 : 1;
        if (alone) glow(cx * k, (cy + t.h * .5) * k, Math.min(cx, cy + t.h * .5) * k, .45 + lone * .35);
        place(img, jx, jy + bounce, 0, t.drop < 1 ? Math.min(1, t.drop * 4) : 1, sc);
        if (alone) { g.globalCompositeOperation = 'lighter'; place(img, jx, jy + bounce, 0, .05 + lone * .2, sc); g.globalCompositeOperation = 'source-over'; }
        if (t.flash > 0) { g.globalCompositeOperation = 'lighter'; place(img, jx, jy + bounce, 0, t.flash); g.globalCompositeOperation = 'source-over'; }
      }
      if (t.fall > 0) place(t.fall < .1 ? a.hurt : a.whole, t.dx, t.off, t.rot, Math.max(0, 1 - Math.max(0, t.fall - .45) / .35));
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.t += dt; b.vy += 620 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      if (b.t > .7) { bits.splice(i, 1); continue; }
      const c = Math.cos(b.a) * b.r * k, s = Math.sin(b.a) * b.r * k;
      g.globalAlpha = 1 - b.t / .7;
      g.setTransform(c, s, -s, c, b.x * k, b.y * k);
      g.fillStyle = b.c;
      g.beginPath(); g.moveTo(-1, .8); g.lineTo(1.1, .5); g.lineTo(-.1, -1); g.fill();
    }
    g.globalAlpha = 1;
  }

  // how bad each tooth is that lies out there, 0..1, the best ones first
  const out = [];
  function looseTeeth() {
    out.length = 0;
    for (const it of game.teeth?.list || []) if (it.kind === 'tooth' && !it.fly) out.push(it.rotten ? 1 : Math.min(.8, it.bad || 0));
    return out.sort((a, b) => a - b);
  }

  // ---- her
  let hpGhost = 1, hpWait = 0, dmgSum = 0, dmgT = 0, white = 0, shownHp = -1, shownGhost = -1, shownSt = -1, stT = 0;
  let stGhost = 1, coinShown = -1, stolenShown = -1, whoText = '';
  const set = (e, prop, v) => { e.style[prop] = v; };

  function setName(t) { if (t !== whoText) { whoText = t; who.textContent = t; } }

  // ---- the last choice: she is on her knees and waits for your answer
  let asked = '';
  function ask(on, coins, far) {
    const a = on ? `${coins > 0}${far}${game.input.device}` : '';
    if (a === asked) return;
    asked = a;
    choice.classList.toggle('on', on);
    if (!on) return;
    choice.firstChild.innerHTML = game.input.glyph('light') + ' Finish it' + (far ? '<small>Go to her</small>' : '');
    choice.lastChild.innerHTML = game.input.glyph('coin') + ' Pay her' + (coins > 0 ? '' : '<small>A coin has rolled out of her sleeve</small>');
    choice.lastChild.classList.toggle('no', !(coins > 0));
  }

  // ---- hints and her voice
  let hintT = 0, lineT = 0, wasCut = false;

  const v = { x: 0, y: 0, z: 0 };
  function project(p, out) {
    const e = game.camera.matrixWorldInverse.elements, m = game.camera.projectionMatrix.elements;
    const X = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], Y = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13], Z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
    out.z = -Z;
    if (Z > -.1) return false;
    out.x = ((m[0] * X + m[8] * Z) / -Z * .5 + .5) * innerWidth;
    out.y = (.5 - (m[5] * Y + m[9] * Z) / -Z * .5) * innerHeight;
    return true;
  }

  // A loose tooth outside the picture: a small one at the edge points to it, and goes bad with it.
  function pointOut(show) {
    let n = 0;
    const e = game.camera.matrixWorldInverse.elements, W = innerWidth, H = innerHeight;
    if (show) for (const it of game.teeth?.list || []) {
      if (it.kind !== 'tooth' || it.state !== 'ground' || it.fly || n >= far.length) continue;
      const p = it.pos;
      if (project(p, v) && v.x > W * .03 && v.x < W * .97 && v.y > 0 && v.y < H * .98) continue;
      const X = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], Z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
      const dx = X, dy = Math.max(Z, Math.abs(X) * .22), d = Math.hypot(dx, dy) || 1;
      const m = far[n++], last = it.rotten ? 0 : Math.max(0, Math.min(1, (it.lain - game.rot.time + 2) / 2));
      let x = W * (.5 + .41 * dx / d) + last * Math.sin(time * 47) * W * .0022;
      const y = H * (.5 + .315 * dy / d);
      if (hintT > 0 && x < W * .3) x = Math.max(x, W * .29);          // beside the words, not on them
      const size = (it.rotten ? .8 : 1.1) - Math.min(.3, d * .012);
      m.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${size.toFixed(3)})`;
      m.e.style.opacity = game.player.hp >= 100 ? .4 : it.rotten ? .7 : 1;
      m.arrow.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
      m.bad.style.opacity = (it.rotten ? 1 : (it.bad || 0) * .75).toFixed(2);
    }
    far.forEach((m, i) => { if (m.on !== i < n) { m.on = i < n; m.e.classList.toggle('on', m.on); } });
  }

  const hud = {
    paint, setHp,

    reset() {
      setHp(game.player?.hp ?? 100, true);
      for (const t of teeth) { t.fall = 0; t.flash = 0; t.shake = 0; t.drop = 1; }
      bits.length = shatter = 0;
      hpGhost = 1; dmgSum = 0; dmgT = 0; stGhost = 1; coinShown = -1; stolenShown = -1; lineT = 0; hintT = 0;
      num.classList.remove('on'); line.classList.remove('on'); hint.classList.remove('on'); her.classList.remove('on');
      ask(false);
      const best = game.memory?.deaths && !game.practice ? game.memory.bestBossHp : 1;
      bBest.classList.toggle('on', best < .97); bBest.style.transform = `translateX(${(best * 100).toFixed(2)}%)`;
      for (const c of calls) { c.t = 9; c.e.style.opacity = 0; }
      dirty = true;
    },

    // text may hold {action} for a key or button
    hint(html, sec = 6, small = '') {
      hintT = sec;
      hint.dataset.src = html; hint.dataset.small = small;
      hud.redrawHint();
      hint.classList.add('on');
    },
    redrawHint() {
      const s = hint.dataset.small || '';
      const fill = (t) => t.replace(/\{(\w+)\}/g, (_, a) => game.input.glyph(a));
      hint.innerHTML = fill(hint.dataset.src || '') + (s ? `<small>${fill(s)}</small>` : '');
      tip.innerHTML = fill('{coin} Paid in Full');
    },
    // a button that counts now or not at all, in the middle of the picture
    now(html, sec) { quick.innerHTML = `<span>${html}</span>`; quickT = sec; quick.classList.add('on'); },
    clearHint() { hintT = 0; hint.classList.remove('on'); },
    get hinting() { return hintT > 0; },

    say(text, sec = 3.2) {
      lineT = Math.max(sec, 1.2 + text.length * .055);
      line.innerHTML = '';
      const words = `“${text}”`.split(' ');
      words.forEach((w, i) => { const s = el('span', '', line, w + (i < words.length - 1 ? '&nbsp;' : '')); s.style.animationDelay = i * .1 + 's'; });
      line.classList.add('on');
    },

    // a word in the air where something happened
    call(text, pos, { color = '#fdfaf1', sec = .9, size = 1 } = {}) {
      const c = calls.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
      if (game.state === 'dead' || !pos || !project(pos, v)) return;
      c.e.textContent = text; c.t = 0; c.life = sec; c.x = Math.max(innerWidth * .1, Math.min(innerWidth * .9, v.x)); c.y = Math.max(innerHeight * (c.x < innerWidth * .33 ? .2 : .09), v.y - innerHeight * .05);
      c.e.style.color = color; c.e.style.fontSize = 1.7 * size + 'rem';
    },

    damage(n) { dmgSum = dmgT > 0 ? dmgSum + n : n; dmgT = 1.7; num.textContent = Math.round(dmgSum); num.classList.add('on'); white = 1; hpWait = .55; },
    practice(text) { tag.lastChild.textContent = text; },

    update(dt) {
      time += dt;
      const p = game.player, b = game.boss;
      if (!p || !b) return;
      const fight = game.state === 'fight' || game.state === 'dead';

      // you
      if (Math.abs(p.hp - lastHp) > .01) setHp(Math.max(0, p.hp));
      drawJaw(dt);
      const st = Math.max(0, Math.min(1, (p.stamina ?? 100) / (p.maxStamina || 100)));
      stGhost = st > stGhost ? st : Math.max(st, stGhost - dt * .7);
      set(tNow, 'transform', `scaleX(${st.toFixed(4)})`);
      set(tGhost, 'transform', `scaleX(${stGhost.toFixed(4)})`);
      const empty = st < .02 || (stT > 0);
      stT = Math.max(0, stT - dt);
      if (thread.classList.contains('empty') !== empty) thread.classList.toggle('empty', empty);
      if (p.coins !== coinShown) {
        slots.forEach((s, i) => {
          const has = i < p.coins;
          s.classList.toggle('got', has && coinShown >= 0 && i >= coinShown);
          s.classList.toggle('has', has);
        });
        coinShown = p.coins;
        purse.classList.toggle('ready', p.coins > 0);
      }

      // her
      const beaten = game.state === 'fight' && b.state === 'beaten';
      ask(beaten && game.cam?.mode !== 'fell', p.coins, Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) > 5.5);      // the shot of her going down comes first
      const over = beaten || b.state === 'paid' || b.state === 'death';
      if (over && hintT > 0) hud.clearHint();
      her.classList.toggle('on', fight && b.alive !== false && !over);
      const hp = Math.max(0, Math.min(1, b.hp / (b.maxHp || 1)));
      hpWait -= dt;
      if (hp > hpGhost) hpGhost = Math.min(hp, hpGhost + dt * 1.2);
      else if (hpWait <= 0) hpGhost = Math.max(hp, hpGhost - dt * .55);
      if (hp !== shownHp) { shownHp = hp; set(bNow, 'transform', `scaleX(${hp.toFixed(4)})`); set(bRim, 'transform', `translateX(${(hp * 62).toFixed(2)}rem)`); }
      if (hpGhost !== shownGhost) { shownGhost = hpGhost; set(bGhost, 'transform', `scaleX(${hpGhost.toFixed(4)})`); }
      if (white > 0) { white = Math.max(0, white - dt * 6); set(bWhite, 'transform', `scaleX(${hp.toFixed(4)})`); set(bWhite, 'opacity', (white * .75).toFixed(2)); }
      const s = Math.max(0, Math.min(1, (b.stance || 0) / (b.maxStance || 100)));
      if (Math.abs(s - shownSt) > .001) { shownSt = s; set(sNow, 'transform', `scaleX(${s.toFixed(4)})`); stance.classList.toggle('near', s > .74); }
      if (dmgT > 0 && (dmgT -= dt) <= 0) num.classList.remove('on');
      const ill = game.rot?.her || 0, stage = ill > .62 ? 2 : ill > .28 ? 1 : 0;
      if (stage !== sick) sicken(stage);
      if (b.stolen !== stolenShown) { stolenShown = b.stolen || 0; stolen.forEach((c, i) => c.classList.toggle('on', i < stolenShown)); }
      setName(b.phase === 2 ? 'The Tooth Fairy, All of Them' : 'The Tooth Fairy' + (NIGHTS[game.night] ? `, ${NIGHTS[game.night].toLowerCase()}` : ''));

      // lock-on
      const L = game.cam && game.cam.locked ? game.cam.lockTarget || b.lockPoint : null;
      const seen = fight && L && p.alive !== false && b.alive !== false && project(L.pos || L, v);
      lock.classList.toggle('on', !!seen);
      if (seen) set(lock, 'transform', `translate(${v.x.toFixed(1)}px, ${v.y.toFixed(1)}px)`);

      pointOut(game.state === 'fight' && !over && p.hp > 0 && game.cam?.mode === 'follow');

      const cut = game.cam?.mode === 'unmask';
      if (cut !== wasCut) { wasCut = cut; root.classList.toggle('cut', cut); }
      if (hintT > 0 && !cut && (hintT -= dt) <= 0) hud.clearHint();
      if (quickT > 0 && ((quickT -= dt) <= 0 || over || p.hp <= 0)) { quickT = 0; quick.classList.remove('on'); }
      if (lineT > 0 && (lineT -= dt) <= 0) line.classList.remove('on');
      for (const c of calls) {
        if (c.t >= c.life) continue;
        c.t += dt;
        const u = Math.min(1, c.t / c.life);
        c.e.style.transform = `translate(${c.x.toFixed(1)}px, ${(c.y - u * innerHeight * .035).toFixed(1)}px) translate(-50%, -50%) scale(${(1 + .5 * Math.pow(1 - Math.min(1, u * 5), 2)).toFixed(3)})`;
        c.e.style.opacity = (1 - Math.max(0, (u - .6) / .4)).toFixed(2);
      }
    },
    breathless() { stT = .5; },

    // The morning after: your row as it is now. u 0..1, the light goes over it and takes the rot with it.
    // in the morning: one more tooth in the smile
    welcome() {
      const i = teeth.findIndex((t) => !t.state);
      for (const t of teeth) t.home = false;
      if (i >= 0) Object.assign(teeth[i], { state: 2, kind: '', home: true });
    },
    // home: how fresh the tooth is that has just come back, 1 to 0
    smile(c, u, home = 0) {
      const g = c.getContext('2d'), K = c.width / 512;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      teeth.forEach((t, i) => {
        const a = art[i], w = Math.max(0, Math.min(1, u * 2 - i * .1)), C = Math.cos(t.tilt), S = Math.sin(t.tilt);
        g.setTransform(C * K, S * K, -S * K, C * K, (t.x + t.w / 2) * K, t.y * K);
        const put = (img, alpha) => { g.globalAlpha = alpha; g.drawImage(img, -t.w / 2 - PAD, -PAD, t.w + PAD * 2, t.h + PAD * 2); };
        if (!t.state) { put(a.socket, .85); return; }
        const clean = t.state === 1 ? a.cracked : t.kind ? a.mended : a.whole;
        if (t.kind === 'rot') { put(t.state === 1 ? a.rottenCracked : a.rotten, 1); put(clean, w); } else put(clean, 1);
        const glow = Math.max(Math.sin(Math.PI * w), t.home ? home : 0);
        if (glow > .01) { g.globalCompositeOperation = 'lighter'; put(clean, glow * .8); g.globalCompositeOperation = 'source-over'; }
      });
      g.globalAlpha = 1;
    },
  };
  hud.redrawHint();
  return hud;
}
