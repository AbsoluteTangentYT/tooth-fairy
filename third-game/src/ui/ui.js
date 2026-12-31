// Every screen that is not the fight itself, and the way from one to the next.
// ui.show('title' | 'intro' | 'hud' | 'pause' | 'controls' | 'settings' | 'death' | 'victory')
import { createHud, el, NIGHTS } from './hud.js';
import { paintLogo } from './logo.js';
import { paintTooth, paintCoin } from './toothart.js';
import { createTeacher } from './teacher.js';
import { createLedger } from './ledger.js';
import { createLookout } from './lookout.js';
import { createDrill } from './drill.js';
import { createWhy } from './why.js';
import { createNightline } from './nightline.js';
import { ATTACKS } from '../boss/attacks.js';
import { settings } from '../core/settings.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const ORDINAL = ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function createUI(game) {
  const root = document.getElementById('ui') || el('div', '', document.body);
  root.id = 'ui';
  root.innerHTML = '';
  const input = game.input;
  const sound = (name) => game.audio?.play?.(name, { ui: true });

  // ------------------------------------------------------------------ the screens
  const S = {};
  for (const n of ['hud', 'intro', 'title', 'pause', 'controls', 'settings', 'death', 'victory', 'look', 'drill']) S[n] = el('section', n, root);
  const hud = createHud(game, S.hud);

  const lidBox = el('div', 'lids', root, '<i></i><i></i>');
  const bars = el('div', 'bars', root, '<i></i><i></i>');
  const card = el('div', 'card', root, '<h1></h1><p></p>');
  const skip = el('div', 'skip', root);
  const fade = el('div', 'fade', root);
  root.insertBefore(lidBox, S.hud);
  root.insertBefore(bars, S.title);
  root.insertBefore(card, S.title);

  // title
  el('div', 'scrim', S.title);
  const logo = el('div', 'logo', S.title);
  const logoCanvas = el('canvas', '', logo);
  const tagline = el('div', 'tagline', S.title), best = el('div', 'best', S.title);
  const press = el('div', 'press', S.title);

  // pause
  el('div', 'scrim', S.pause);
  el('div', 'head', S.pause, 'Eyes closed, just for a moment');

  // one blow, as often as you like
  const why = createWhy(game);
  const drill = createDrill(game, hud, why);
  el('div', 'scrim', S.drill);
  el('div', 'head', S.drill, 'Which one keeps you awake?');
  el('div', 'half', S.drill, '<span>While she smiles</span><span>Once the mask is off</span>');

  // controls
  el('div', 'scrim', S.controls);
  el('div', 'head', S.controls, 'Controls');
  const sheet = el('div', 'sheet', S.controls);
  const rows = el('div', 'rows', sheet);
  const rules = el('div', 'rules', sheet);

  // settings
  el('div', 'scrim', S.settings);
  el('div', 'head', S.settings, 'Settings');

  // death
  el('div', 'scrim', S.death);
  el('h1', '', S.death, 'YOU FELL ASLEEP');
  const by = el('div', 'by', S.death);
  const tale = el('div', 'tale', S.death);
  const pillow = el('div', 'left', S.death);
  const again = el('div', 'again', S.death, '<span></span><u><b></b></u>');
  const nightline = createNightline(S.death);

  // victory
  el('div', 'scrim', S.victory);
  el('h1', '', S.victory, 'MORNING');
  const smile = el('canvas', 'smile', S.victory);
  const under = el('div', 'under', S.victory);
  const bill = el('div', 'bill', S.victory);

  // ------------------------------------------------------------------ the lists
  const pct = (v) => Math.round(v * 100);
  const slider = (label, key, min, max, step, note, show = pct) => ({ label, key, kind: 'slider', min, max, step, note, show });
  const toggle = (label, key, note) => ({ label, key, kind: 'toggle', note });

  const MENUS = {
    title: [
      { label: 'Stay awake', get note() { return harder() || 'The fight. One night, one visitor.'; }, run: () => start(false) },
      { label: 'Practice', note: 'The whole fight, but you can not fall asleep.', run: () => start(true) },
      { label: 'Practice the second half', note: 'Practice from the moment her mask comes off.', run: () => start(true, 2) },
      { label: 'Practice one blow', note: 'Pick one, and she will do nothing else until you know it.', run: () => open('drill') },
      { label: 'Controls', note: 'Keyboard and mouse, or a controller. And what the teeth are for.', run: () => open('controls') },
      { label: 'Settings', note: 'Sound, camera, picture.', run: () => open('settings') },
    ],
    pause: [
      { label: 'Go on', run: () => resume() },
      { label: 'Practice one blow', when: () => game.practice, run: () => open('drill') },
      { label: 'Look around', run: () => show('look') },
      { label: 'Controls', run: () => open('controls') },
      { label: 'Settings', run: () => open('settings') },
      { label: 'Start the night again', run: () => blink(() => { leavePause(); game.state = 'again'; game.retry(); }) },
      { label: 'To the title', run: () => blink(() => { leavePause(); game.toTitle(); }, .3, .9) },
    ],
    settings: [
      slider('Volume', 'volume', 0, 1, .05),
      slider('Music', 'music', 0, 1, .05),
      slider('Effects', 'sfx', 0, 1, .05),
      slider('Mouse speed', 'sens', .2, 3, .1, '', (v) => v.toFixed(1)),
      slider('Right stick speed', 'stickSens', .2, 3, .1, '', (v) => v.toFixed(1)),
      toggle('Invert vertical look', 'invertY'),
      slider('Camera shake', 'shake', 0, 1, .1),
      toggle('Controller rumble', 'rumble'),
      toggle('Hints in the fight', 'showHints'),
      { label: 'Picture', key: 'quality', kind: 'choice', options: ['auto', 'low', 'medium', 'high'], names: { auto: 'Automatic', low: 'Fast', medium: 'Balanced', high: 'Beautiful' } },
      { label: 'Reset to defaults', kind: 'button', run: () => { settings.resetAll(); redraw('settings'); redrawPrompts(); } },
    ],
    controls: [],
    drill: [...drill.blows.map((b) => ({ label: b.title, b, run: () => rehearse(b) })), { label: 'Everything she has', note: 'The whole night, as it comes.', run: () => rehearse(null) }],
    victory: [
      { label: 'Another night', get note() { return harder(); }, run: () => blink(() => game.retry(), .3, .9) },
      { label: 'To the title', run: () => blink(() => game.toTitle(), .5, 1.2) },
    ],
  };

  const at = { title: 0, pause: 0, settings: 0, controls: 0, victory: 0, drill: 0 };
  const lists = {};
  for (const name of ['title', 'pause', 'settings', 'victory', 'drill']) {
    const ul = lists[name] = el('ul', 'list', S[name]);
    MENUS[name].forEach((it, i) => {
      const li = it.el = el('li', 'item', ul);
      if (it.kind && it.kind !== 'button') { el('span', '', li, it.label); it.val = el('span', 'val', li); } else li.textContent = it.label;
      li.addEventListener('mousemove', () => { if (at[name] !== i) focus(name, i); });
      li.addEventListener('click', (e) => { focus(name, i); act(name, it, e); });
      if (it.kind === 'slider') dragSlider(name, it, i);
    });
  }
  const notes = {}, foots = {};
  for (const n of ['title', 'pause', 'settings', 'controls', 'victory', 'drill']) { notes[n] = el('div', 'note', S[n]); foots[n] = el('div', 'foot', S[n]); }

  // ------------------------------------------------------------------ controls sheet
  const ACTIONS = [
    ['Walk', null, 'move'],
    ['Look around', null, 'look'],
    ['Light attack', 'tap, tap, tap for three cuts', 'light'],
    ['Heavy attack', 'hold to put more into it', 'heavy'],
    ['Guard', 'tap as the blow lands to turn it', 'guard'],
    ['Dodge', 'nothing touches you in the first half', 'dodge'],
    ['Run', 'dodge out of it to slide under her', 'sprint'],
    ['Throw a tooth', 'one of your own, a bad one first', 'bait'],
    ['Paid in Full', 'costs one of her coins', 'coin'],
    ['Keep your eyes on her', null, 'lock'],
    ['Pause', null, 'pause'],
  ];
  const FIXED = new Set(['move', 'look', 'pause']);
  let cells = [];
  const keysFor = (a) => { const [k, ...more] = input.keysOf(a); return input.keyGlyph(k) + (more.length ? `<s>${more.filter((c) => c !== 'ShiftRight').map((c) => input.keyGlyph(c)).join('')}</s>` : ''); };
  function buildControls() {
    rows.innerHTML = '';
    cells = [];
    for (const h of ['', 'Keyboard and mouse', 'Controller']) el('div', 'th', rows, h);
    for (const [label, note, a] of ACTIONS) {
      el('div', 'act', rows, label + (note ? `<small>${note}</small>` : ''));
      const c = el('div', 'k' + (FIXED.has(a) ? ' fixed' : ''), rows, FIXED.has(a) ? input.glyph(a, 'kbm') : keysFor(a));
      el('div', '', rows, a === 'sprint' ? '<em>hold</em> ' + input.glyph('dodge', 'pad') : input.glyph(a, 'pad'));
      if (FIXED.has(a)) continue;
      const i = cells.length;
      cells.push({ a, c });
      c.addEventListener('mousemove', () => { if (at.controls !== i) focus('controls', i); });
      c.addEventListener('click', () => { focus('controls', i); rebind(i); });
    }
    MENUS.controls = cells;
    if (cells[at.controls]) cells[at.controls].c.classList.add('on');
  }
  let listening = false;
  function rebind(i) {
    if (listening || hush > 0) return;
    listening = true;
    const cell = cells[i];
    cell.c.innerHTML = '<em>Press a key…</em>';
    setTimeout(() => input.listen((code) => {
      listening = false;
      if (code) { input.bind(cell.a, code); sound('ui_ok'); }
      hush = .25;
      buildControls();
      hud.redrawHint();
    }), 60);
  }
  function buildRules() {
    rules.innerHTML = '<h2>The arrangement</h2>';
    const icon = (c) => { const p = el('p', '', rules); p.append(c); return el('span', '', p); };
    icon(paintTooth('incisor', 30, 38, false, {}, 2, 3)).innerHTML = '<b>Your health is ten teeth.</b> A blow knocks them out of you. Walk over one and it goes back in, held with gold. The next blow breaks it for good.';
    icon(paintTooth('lateral', 28, 38, false, { rot: 1 }, 2, 3)).innerHTML = '<b>Left lying, it goes bad.</b> Put back in, it cracks the one beside it when it breaks. Better: cut it at her where it lies. Graves gone bad have more of them.';
    icon(paintTooth('canine', 27, 38, false, { mended: true }, 2, 3)).innerHTML = '<b>She wants them too.</b> Every good one she picks up makes her stronger.';
    icon(paintCoin(44, 2)).innerHTML = '<b>But she always pays.</b> Where the tooth lay, she leaves a coin. Put it on your blade and it cuts like nothing else.';
    icon(paintTooth('molar1', 34, 36, false, {}, 2, 3)).innerHTML = '<b>Throw her a tooth</b> and she will kneel for it, whatever she was doing. Hit her there and she drops all she took. A bad one she will regret.';
    icon(paintBar()).innerHTML = '<b>The golden thread</b> under her health is how far she is off her balance. Turned blows fill it. When it is full she falls, and you may go to her and finish the sentence.';
    icon(paintGlints()).innerHTML = '<b>A white glint</b> you can turn. <b>A red one</b> you can not: get out of its way.';
  }
  function paintGlints() {
    const c = document.createElement('canvas'); c.width = c.height = 88;
    const g = c.getContext('2d');
    for (const [x, y, r, colour] of [[28, 34, 27, '#f4f6ff'], [60, 58, 25, '#ff4a3c']]) {
      const l = g.createRadialGradient(x, y, 0, x, y, r); l.addColorStop(0, '#fff'); l.addColorStop(.25, colour); l.addColorStop(1, colour + '00');
      g.fillStyle = l;
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * .16 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
      g.fill();
    }
    return c;
  }
  function paintBar() {
    const c = document.createElement('canvas'); c.width = c.height = 88;
    const g = c.getContext('2d');
    const l = g.createLinearGradient(0, 34, 0, 54); l.addColorStop(0, '#fff3cf'); l.addColorStop(1, '#d9a441');
    g.fillStyle = l; g.fillRect(4, 38, 80, 12); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(4, 39, 80, 3);
    return c;
  }

  // ------------------------------------------------------------------ moving through a list
  let screen = '', back = '', hush = 0, gate = true;

  // the lines at both sides of a word begin where the word ends
  const ruler = document.createElement('canvas').getContext('2d');
  function measure(name) {
    ruler.font = '100px Fell, Georgia, serif';
    for (const it of MENUS[name]) if (it.el) it.el.style.setProperty('--w', (ruler.measureText(it.label).width / 200).toFixed(2) + 'em');
  }

  function focus(name, i, by = 1) {
    if (listening) return;
    const L = MENUS[name];
    if (!L.length) return;
    i = (i + L.length) % L.length;
    while (L[i].when && !L[i].when()) i = (i + by + L.length) % L.length;
    const before = at[name];
    at[name] = i;
    L.forEach((it, j) => (it.el || it.c).classList.toggle('on', j === i));
    if (before !== i) sound('ui_move');
    if (notes[name]) notes[name].textContent = L[i].note || '';
  }

  function act(name, it, e) {
    if (hush > 0 || (name === 'title' && gate)) return;
    if (name === 'controls') return rebind(cells.indexOf(it));
    if (it.run) { sound('ui_ok'); it.run(); return; }
    if (it.kind === 'toggle') { settings.set(it.key, !settings[it.key]); sound('ui_ok'); drawItem(it); }
    if (it.kind === 'choice') nudge(it, e && e.target.classList.contains('left') ? -1 : 1, true);
  }

  function nudge(it, dir, wrap) {
    if (it.kind === 'slider') {
      const v = clamp(Math.round((settings[it.key] + dir * it.step) / it.step) * it.step, it.min, it.max);
      settings.set(it.key, +v.toFixed(3));
    } else if (it.kind === 'toggle') settings.set(it.key, !settings[it.key]);
    else if (it.kind === 'choice') {
      const n = it.options.length;
      let i = it.options.indexOf(settings[it.key]) + dir;
      i = wrap ? (i + n) % n : clamp(i, 0, n - 1);
      settings.set(it.key, it.options[i]);
    } else return;
    sound('ui_tick');
    drawItem(it);
  }

  function drawItem(it) {
    if (!it.val) return;
    const v = settings[it.key];
    if (it.kind === 'slider') {
      const u = (v - it.min) / (it.max - it.min);
      it.val.innerHTML = `<span class="track"><b style="transform:scaleX(${u})"></b><u style="left:${u * 100}%"></u></span><span style="min-width:3.4rem;text-align:right">${it.show(v)}</span>`;
    } else if (it.kind === 'toggle') it.val.textContent = v ? 'Yes' : 'No';
    else it.val.innerHTML = `<span class="arrow left">‹</span>${it.names[v]}<span class="arrow">›</span>`;
  }

  function dragSlider(name, it, i) {
    const move = (e) => {
      const t = it.val.querySelector('.track');
      if (!t) return;
      const r = t.getBoundingClientRect();
      const u = clamp((e.clientX - r.left) / r.width, 0, 1);
      const v = Math.round((it.min + u * (it.max - it.min)) / it.step) * it.step;
      if (Math.abs(v - settings[it.key]) > 1e-6) { settings.set(it.key, +v.toFixed(3)); drawItem(it); sound('ui_tick'); }
    };
    it.val.addEventListener('pointerdown', (e) => {
      focus(name, i);
      move(e);
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });
  }

  function redraw(name) {
    if (name === 'settings') MENUS.settings.forEach(drawItem);
    if (name === 'controls') buildControls();
    if (name === 'drill') for (const it of MENUS.drill) {
      if (it.b) { it.note = drill.note(it.b); it.el.style.gridArea = drill.place(it.b); }
      it.el.innerHTML = `<span>${it.label}${it.b && drill.fell(it.b) ? `<small>${drill.fell(it.b)}</small>` : ''}</span>`;
      it.el.classList.toggle('now', !!it.b && game.rehearse === it.b.name);
    }
  }

  function footText(name) {
    const ok = input.glyph('confirm'), b = input.glyph('back');
    if (name === 'title') return gate ? '' : `<span>${ok} Choose</span>`;
    if (name === 'controls') return `<span>${input.device === 'pad' ? '' : 'Click a key to change it'}</span><span>${b} Back</span>`;
    if (name === 'settings') return `<span>${b} Back</span>`;
    if (name === 'drill') return `<span>${ok} Choose</span><span>${b} Back</span>`;
    if (name === 'pause') return `<span>${ok} Choose</span><span>${b} Go on</span>`;
    return `<span>${ok} Choose</span>`;
  }
  function redrawPrompts() {
    for (const n in foots) foots[n].innerHTML = footText(n);
    press.innerHTML = 'Press any key or button';
    press.style.display = gate ? '' : 'none';
    lists.title.style.display = gate ? 'none' : '';
    notes.title.style.display = gate ? 'none' : '';
    skip.innerHTML = `${input.device === 'pad' ? input.padGlyph(0) : input.keyGlyph('Space')} Skip`;
    again.firstChild.innerHTML = `${input.device === 'pad' ? input.padGlyph(0) : input.keyGlyph('Space')} Wake up`;
    hud.redrawHint();
  }

  // ------------------------------------------------------------------ your eyelids
  // Everything between two scenes is a blink, and falling asleep looks like it.
  const lidA = lidBox.firstChild, lidB = lidBox.lastChild;
  const DROWSY = [[0, 0], [.5, .04], [1.15, .42], [1.5, .28], [2.4, .7], [2.7, .62], [3.6, 1]];
  let lid = 1, lidShown = -1, lidT = 0, lidKeys = [[0, 1]], lidDo = null, lidAt = 0, doze = 0;
  function lids(keys) { lidKeys = keys; lidT = 0; }
  function blink(fn, shut = .1, open = .5) {
    if (lidDo) return;
    hush = shut + .2;
    lidDo = fn;
    lidAt = shut + .03;
    lids([[0, lid], [shut, 1], [shut + .08, 1], [shut + .08 + open, 0]]);
  }
  function moveLids(dt) {
    lidT += dt;
    if (lidDo && lidT >= lidAt) {
      const fn = lidDo, keep = lidKeys;
      lidDo = null;
      fn();
      lidKeys = keep; lidT = lidAt;                 // building a scene takes a moment: the eyes stay shut for it
    }
    let i = 0;
    while (i < lidKeys.length - 1 && lidKeys[i + 1][0] <= lidT) i++;
    const a = lidKeys[i], b = lidKeys[i + 1];
    if (b) { const u = clamp((lidT - a[0]) / (b[0] - a[0]), 0, 1); lid = a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); } else lid = a[1];
    // the last tooth: your eyes are getting heavy
    const heavy = game.state === 'fight' && game.player?.hp > 0 && game.player.hp <= 10 ? .1 + .035 * Math.sin(performance.now() / 620) : 0;
    doze += (heavy - doze) * Math.min(1, dt * 2.5);
    const k = Math.max(lid, doze);
    if (Math.abs(k - lidShown) < .0005) return;
    lidShown = k;
    lidBox.style.visibility = k > .001 ? 'visible' : 'hidden';
    lidA.style.transform = `translateY(${(-(1 - k) * 74).toFixed(2)}vh)`;
    lidB.style.transform = `translateY(${((1 - k) * 74).toFixed(2)}vh) scaleY(-1)`;
  }

  // ------------------------------------------------------------------ from screen to screen
  const LAYERS = { title: ['title'], intro: ['intro'], hud: ['hud'], pause: ['pause'], controls: ['controls'], settings: ['settings'], death: ['hud', 'death'], victory: ['victory'], look: ['look'], drill: ['drill'], none: [] };

  function show(name) {
    if (!LAYERS[name]) name = 'none';
    const from = screen;
    screen = name;
    if (from === '') lids([[0, 1], [.15, 1], [1.1, 0]]);
    for (const n in S) S[n].classList.toggle('on', LAYERS[name].includes(n));
    const playing = name === 'hud' || name === 'intro' || name === 'death' || name === 'victory' || name === 'look';
    if (from === 'look') lookout.leave();
    setPlaying(playing);
    root.classList.toggle('practice', !!game.practice);
    hush = Math.max(hush, .12);
    bars.classList.toggle('on', name === 'intro');
    skip.classList.toggle('on', name === 'intro');
    if (name !== 'intro') card.classList.remove('on');
    S.victory.classList.remove('word', 'sums');

    if (playing) {
      if (from === 'title' || from === 'victory' || from === '') hud.reset();
      input.setContext(name === 'hud' || name === 'look' ? 'game' : 'ui');
      input.capture(game.canvas);
    } else {
      input.setContext('ui');
      input.release();
    }
    if (name === 'hud') { deathT = -1; if (from === 'death' || from === 'intro' || from === 'title') hud.reset(); }
    if (name === 'look') lookout.enter();
    if (name === 'title') greet();
    if (name === 'death') enterDeath();
    if (name === 'victory') enterVictory();
    if (name === 'controls') buildControls();
    if (name === 'settings' || name === 'drill') redraw(name);
    if (name === 'drill') at.drill = Math.max(0, MENUS.drill.findIndex((it) => it.b && it.b.name === game.rehearse));
    if (MENUS[name] && MENUS[name].length) {
      if (name === 'pause') for (const it of MENUS.pause) if (it.when) it.el.classList.toggle('off', !it.when());
      if (name === 'pause' || name === 'victory' || name === 'drill') { if (name !== 'drill') at[name] = from === 'look' ? 2 : 0; measure(name); }
      focus(name, at[name]);
    }
    redrawPrompts();
  }
  function setPlaying(on) {
    root.classList.toggle('playing', on);
    root.classList.toggle('menu', !on);
    document.body.classList.toggle('playing', on);
  }

  function open(name) { back = screen; show(name); }
  function goBack() {
    if (screen === 'controls' || screen === 'settings' || screen === 'drill') {
      sound('ui_back');
      const b = back || 'title', i = { settings: 4, controls: 3, drill: 1 }[screen];
      show(b);
      if (b === 'pause') focus('pause', i);
    } else if (screen === 'pause') { sound('ui_back'); resume(); }
  }
  function start(practice, phase = 1, one = null) {
    sound('ui_start');
    drill.pick(one);
    input.capture(game.canvas);                     // the browser only gives us the mouse inside the click itself
    blink(() => game.start({ practice, phase, skipIntro: phase === 2 || !!one }), .4, 1.3);
  }
  // from the title it opens the night with it, from the pause she changes to it where she stands
  function rehearse(b) {
    if (back !== 'pause') return start(true, b ? b.phase : 1, b);
    if (!b || b.phase === 1 || game.boss.phase === 2) { drill.pick(b); resume(); return; }
    leavePause(); game.state = 'again';
    start(true, 2, b);
  }
  function skipIntro() {
    blink(() => { game.memory.fights--; game.start({ practice: game.practice, skipIntro: true, phase: game.startPhase || 1 }); });
  }
  function resume() { game.resume(); }
  function leavePause() { game.paused = false; game.events.emit('pause', { on: false }); }
  function pause() {
    if (lidDo || (game.state !== 'fight' && game.state !== 'intro')) return;
    game.pause();
    hush = .2;
  }

  // ------------------------------------------------------------------ falling asleep
  let deathT = -1;
  const JAW = { title: 'A Loose One', tip: 'Do not stay in the ring. She does not look up either.' };
  const DEATH_AUTO = 4.4, DEATH_MIN = .55;
  function enterDeath() {
    deathT = 0;
    const m = game.memory || {}, a = m.lastKiller === 'jaw' ? JAW : ATTACKS[m.lastKiller] || ATTACKS[game.boss?.lastHitBy] || null;
    const n = m.killedBy?.[m.lastKiller] || 1;
    nightline.add(game.bossLeft?.() ?? 1);
    const left = Math.max(1, Math.round((game.bossLeft?.() ?? 1) * 100));
    by.innerHTML = a
      ? `${a.title}${n > 1 ? `, for the ${ORDINAL[n] || n + 'th'} time` : ''}${why.line ? `<small>${why.line}</small>` : ''}<small class="tip">${a.tip}</small>`
      : `She has ${left}% of her strength left<small>And all night.</small>`;
    // what she owes you for it
    const c = Math.min(3, m.credit || 0);
    pillow.innerHTML = '';
    for (let i = 0; i < c; i++) pillow.append(paintCoin(37, 2));
    if (c) el('span', '', pillow, ['', 'She left a coin under your pillow', 'Two coins under your pillow', 'Three coins under your pillow. She will not leave more'][c]);
    // and what became of your teeth
    tale.innerHTML = '';
    for (const t of ledger.groups()) { const d = el('div', '', tale); d.append(ledger.icons(t.key, t.n, 34)); el('small', '', d, t.say); }
    S.death.classList.toggle('told', !!tale.firstChild);
    again.querySelector('b').style.transform = 'scaleX(0)';
    hud.clearHint();
    lids(DROWSY);
  }
  function wake() {
    if (deathT < 0) return;
    deathT = -1;
    sound('ui_ok');
    blink(() => game.retry(), .1, .5);
  }

  // ------------------------------------------------------------------ morning
  let dawn = 0, dawnT = 0, paid = false, washed = 0;
  let earned = 0, homing = 0, billAt = 0;                      // the teeth he had when she went, and a light on the one that comes home
  function rank(s, kept) {
    const tries = game.memory?.fights || 1, whole = kept === 10 && s.teethLost === 0;
    if (paid) return whole ? 'Free of Debt' : kept >= 8 ? 'Good as Your Word' : kept >= 5 ? 'An Honest Customer' : kept >= 2 ? 'Even' : 'Paid in Full';
    if (whole) return 'Wide Awake';
    if (kept >= 8 && s.time < 210) return 'Sleepless Knight';
    if (kept >= 7) return 'Light Sleeper';
    if (kept >= 4) return tries > 6 ? 'Stubborn Child' : 'Insomniac';
    if (kept >= 2) return 'Gap-Toothed';
    return 'One Good Tooth';
  }
  const counted = () => clamp(Math.ceil((game.player?.hp || 0) / 10 - .01), 0, 10);
  function enterVictory() {
    earned = counted(); homing = 0;
    dawn = 0; dawnT = 0; washed = 0;
    smile.width = 1024; smile.height = 224;
    bars.classList.add('on');
  }
  // the best night so far is remembered: teeth first, then time
  const BEST = 'milkteeth.best';
  let record;
  try { record = JSON.parse(localStorage.getItem(BEST)); } catch { /* then there was none */ }
  function remember(s, kept) {
    if (game.practice || (record && (record.kept > kept || (record.kept === kept && record.time <= s.time)))) return;
    record = { kept, time: s.time, rank: rank(s, kept) };
    try { localStorage.setItem(BEST, JSON.stringify(record)); } catch { /* only for tonight, then */ }
  }
  // what waits for him after a morning
  function harder() {
    const w = game.practice && screen === 'victory' ? 0 : game.memory?.wins || 0;
    return w ? `${NIGHTS[Math.min(4, w + 1)]}. She is stronger now, and she remembers.` : '';
  }
  function greet() {
    const m = game.memory;
    tagline.textContent = m.wins ? (paid ? 'She has been paid. She will come all the same.' : 'There is always another night.')
      : m.reachedPhase2 ? 'You have seen her face. She has seen yours.' : m.deaths ? 'She knows where you sleep.' : 'She has come for the last of them.';
    best.textContent = record ? `Your best night: ${record.rank}, ${COUNT[record.kept].toLowerCase()} of ten teeth, ${clock(record.time)}` : '';
  }
  function sumUp() {
    const s = game.stats || {}, kept = counted();
    const sick = (game.teeth?.row || []).filter((k) => k === 'rot').length;
    under.textContent = game.practice ? 'You were only practising. She will be back.'
      : (paid ? 'She was paid. ' : '') + (kept === 10 ? 'Every tooth where it belongs.' : `${COUNT[kept]} of ten where ${kept === 1 ? 'it belongs' : 'they belong'}.${paid || sick ? '' : ' The rest were paid for.'}`)
        + (sick ? ` ${sick === kept ? (kept === 1 ? 'It was' : 'All of them were') : `${COUNT[sick]} of them ${sick === 1 ? 'was' : 'were'}`} bad until the light came.` : '');
    const lines = [
      ['The night lasted', clock(s.time || 0)],
      [game.practice ? 'Teeth lost' : 'Tries', game.practice ? s.teethLost || 0 : game.memory?.fights || 1],
      ['Blows turned', s.parries || 0],
      ...ledger.groups().map((t) => [t.bill, t.n, t.key]),
      ['Coins spent on her', s.coinsSpent || 0],
      ['For her own tooth', paid ? 'One coin' : 'Nothing'],
      ['You are', game.practice ? 'Rehearsed' : rank(s, earned)],
    ];
    bill.innerHTML = '';
    lines.forEach(([a, b, key], i) => {
      const d = el('div', i === lines.length - 1 ? 'sum' : '', bill, `<span>${a}</span><span>${b}</span>`);
      if (key) { const row = ledger.icons(key, b, 25); row.append(d.lastChild); d.append(row); }
      d.style.animationDelay = (.3 + i * .22 - (performance.now() - billAt) / 1000).toFixed(2) + 's';
    });
  }
  // her end, then the word, then the bill
  function dawnTo(step) {
    dawn = step; dawnT = 0; billAt = performance.now();
    sumUp();
    S.victory.classList.toggle('flip', (game.cam?.sunSide || -1) > 0);   // the words go where the sun is not
    S.victory.classList.add('word');
    bars.classList.remove('on');
    if (step < 2) return;
    remember(game.stats, earned);
    S.victory.classList.add('sums');
    setPlaying(false);
    input.release();
    hush = .5;
  }

  // ------------------------------------------------------------------ what the fight tells the screen
  const on = (n, fn) => game.events.on(n, fn);
  const teacher = createTeacher(game, hud);
  const ledger = createLedger(game);
  const lookout = createLookout(game, S.look);
  const headPos = { x: 0, y: 0, z: 0 };
  const headOf = (p) => { headPos.x = p.pos.x; headPos.y = p.pos.y + 2.1; headPos.z = p.pos.z; return headPos; };
  let spared = 0, lastSaid = false, word = null;                     // the one word over his head this frame
  on('device', redrawPrompts);
  on('padlost', pause);
  on('unlocked', () => { if (screen === 'hud' || screen === 'intro') pause(); else if (screen === 'look') show('pause'); });
  on('fight:start', () => { ledger.reset(); lastSaid = false; newNight(); });
  // after a morning she comes back, and she has not forgotten how it ended
  let nightShown = 1;
  function newNight() {
    const n = game.night || 1;
    if (game.practice || n === nightShown) return;
    nightShown = n;
    if (NIGHTS[n]) ui.card(NIGHTS[n].toUpperCase(), game.memory.ending === 'paid' ? 'She was paid, and it made her hungry' : 'She has had it mended', 3);
  }
  on('player:last', ({ on }) => { if (on && !lastSaid) { lastSaid = true; word = ['The last tooth', '#ffe9b8', 1.3, 1.8]; } });
  on('player:under', () => { if (!word) word = ['Under', '#c9f6ea', 1.1]; });
  on('boss:line', ({ text }) => text && hud.say(text));
  on('boss:hit', ({ hit }) => hit && hud.damage(hit.damage || hit.dmg || 0));
  on('player:nostamina', () => hud.breathless());
  const TURNED = { clean: ['Clean', '#ffe08a', 1.35], plain: ['Turned', '#fff1c9', 1], late: ['Barely', '#cfc8d6', .9] };
  on('player:parry', ({ pos, grade }) => { const [w, color, size] = TURNED[grade] || TURNED.plain; hud.call(w, pos, { color, size }); });
  on('player:clash', ({ pos, thrown }) => { if (!thrown) hud.call('Clash', pos, { color: '#ffd9b0', size: 1.2 }); });
  on('player:graze', () => { if (!word) word = ['Too soon', '#cfc8d6', .85]; });
  on('spit:back', ({ pos, n }) => hud.call(n ? 'And stay there' : 'Yours, I think', pos, { color: '#fff1c9', size: n ? 1.25 : 1 }));
  on('maw:land', ({ pos, hit }) => { if (hit === 'her' || hit === 'both') hud.call('Mind your head', { x: pos.x, y: pos.y + 3, z: pos.z }, { color: '#ffe08a', size: 1.35, sec: 1.3 }); });
  on('tooth:home', () => {
    ledger.home();
    if (screen !== 'victory') return;
    hud.welcome(); homing = 1;
    if (dawn) sumUp();
  });
  on('player:bitesoon', ({ time }) => hud.now(`${input.glyph('light')} Bite`, time || .42));
  on('player:bite', ({ pos }) => hud.call('Bitten', pos, { color: '#ffe08a', size: 1.35 }));
  on('boss:ward', ({ pos, turned, broken }) => { if (turned || broken) hud.call(broken ? 'Through' : 'Turned aside', pos, broken ? { color: '#ffe08a', size: 1.35 } : { color: '#cfc8d6', size: .95 }); });
  on('boss:choke', ({ pos }) => hud.call('Say aah', pos, { color: '#ffe08a', size: 1.35 }));
  on('boss:pluck', ({ pos }) => hud.call('One of her own', { x: pos.x, y: pos.y - 2, z: pos.z }, { color: '#f4e3bd', size: 1.15, sec: 1.4 }));
  on('spit:volley', ({ pos }) => hud.call('Once more', pos, { color: '#f1f3ff', size: 1.2 }));
  on('player:perfect', () => { if (!word) word = ['Not yet', '#c9f6ea', .85]; });
  // What has put you to sleep before is called by its name when it comes again, until you have got past it.
  const past = {};
  on('boss:tell', ({ name, pos, unblockable }) => {
    const a = ATTACKS[name];
    if (!a || !pos || !game.settings.showHints || !game.memory.killedBy[name] || past[name] > 1) return;
    hud.call(a.title, pos, { color: unblockable ? '#ffb3a4' : '#f1f3ff', sec: 1.5, size: 1.2 });
  });
  const got = (name) => {
    if (!game.memory.killedBy[name]) return;
    past[name] = (past[name] || 0) + 1;
    if (past[name] === 1) word = ['Not this time', '#ffe2a6', 1];
  };
  on('player:dodged', ({ name }) => got(name));
  on('player:parry', ({ hit, name }) => got(name || hit?.name));
  on('coins:robbed', ({ pos }) => pos && hud.call('Robbed', pos, { color: '#dcecff' }));
  on('coin:pickup', () => hud.call('Paid', headOf(game.player), { color: '#dcecff', size: .85 }));
  on('tooth:stolen', ({ pos }) => hud.call('Taken', pos, { color: '#ffb7a6' }));
  on('practice:refill', () => {
    spared++;
    lids([[0, lid], [.09, .85], [.45, 0]]);
    if (!game.rehearse) hud.practice(`You would have fallen asleep ${spared === 1 ? 'once' : spared === 2 ? 'twice' : spared + ' times'}`);
  });
  on('state', ({ to }) => { if (to === 'title') { spared = 0; drill.pick(null); } });
  on('boss:land', () => ui.card('THE TOOTH FAIRY', 'She has never once been late', 3.4));
  on('boss:maskbreak', () => { ui.card('ALL OF THEM', 'Every tooth she ever took', 2.4); inShot = true; });
  on('boss:death', (e) => { paid = !!(e && e.paid); nightline.clear(); });
  on('tooth:rot', ({ pos }) => pos && hud.call('Gone bad', { x: pos.x, y: pos.y + .9, z: pos.z }, { color: '#d8b070', size: .95, sec: 1.6 }));
  on('tooth:pickup', ({ rotten }) => { if (rotten) word = ['Bad tooth', '#d8b070', .9]; });
  on('boss:gone', () => { if (screen === 'victory' && dawn === 0) dawnTo(1); });

  // ------------------------------------------------------------------ every frame
  let cardT = 0, inShot = false, fadeNow = 0, fadeTo = 0, fadeV = 0;
  const ui = {
    show, hud, blink,
    get screen() { return screen; },
    message: (text, sec) => hud.hint(text, sec),
    bossLine: (text, sec) => hud.say(text, sec),
    hint: (html, sec, small) => hud.hint(html, sec, small),
    card(title, sub, sec = 3.4) {
      card.classList.remove('on');
      void card.offsetWidth;                        // start the letters again
      card.querySelector('h1').textContent = title;
      card.querySelector('p').textContent = sub || '';
      card.classList.add('on');
      cardT = sec;
    },
    fade(to, sec = .4, colour = '#03040a') { fade.style.background = colour; fadeTo = to; fadeV = sec > 0 ? 1 / sec : 1e3; },
    resize() { hud.paint(); paintLogo(logoCanvas, logo); },
    reset() { hud.reset(); teacher.reset(); },

    update(dt) {
      hush = Math.max(0, hush - dt);
      moveLids(dt);
      if (word) { hud.call(word[0], headOf(game.player), { color: word[1], size: word[2], sec: word[3] }); word = null; }
      if (fadeNow !== fadeTo) { fadeNow = fadeNow < fadeTo ? Math.min(fadeTo, fadeNow + fadeV * dt) : Math.max(fadeTo, fadeNow - fadeV * dt); fade.style.opacity = fadeNow.toFixed(3); }
      if (cardT > 0 && (cardT -= game.paused ? 0 : dt) <= 0) card.classList.remove('on');
      if (inShot && game.cam?.mode !== 'unmask') { inShot = false; card.classList.remove('on'); }   // she is yours again: out of the way

      if (screen === 'hud' || screen === 'death') { hud.update(game.paused ? 0 : dt); teacher.update(dt); ledger.update(); why.update(dt); drill.update(); }
      if (screen === 'look') { if (hush <= 0 && (input.pressed('pause') || input.pressed('dodge'))) { sound('ui_back'); show('pause'); } else lookout.update(dt); return; }
      if ((screen === 'hud' || screen === 'intro') && hush <= 0 && input.pressed('pause')) { pause(); return; }
      if (screen === 'intro') { if (hush <= 0 && input.pressed('confirm')) skipIntro(); return; }

      if (screen === 'death') {
        if (deathT < 0) return;
        deathT += dt;
        again.querySelector('b').style.transform = `scaleX(${clamp(deathT / DEATH_AUTO, 0, 1).toFixed(3)})`;
        if (deathT > DEATH_AUTO || (deathT > DEATH_MIN && input.any)) wake();
        return;
      }
      if (screen === 'victory' && dawn && washed < 1) { washed = Math.min(1, washed + dt / 3.4); hud.smile(smile, Math.max(0, washed * 1.3 - .3), homing); }
      if (screen === 'victory' && homing > 0) { homing = Math.max(0, homing - dt * 1.6); if (washed >= 1) hud.smile(smile, 1, homing); }
      if (screen === 'victory' && dawn < 2) {
        dawnT += dt;
        if (dawnT > (dawn ? 3.2 : 9) || (dawnT > 1.2 && input.pressed('confirm'))) dawnTo(dawn + 1);
        return;
      }

      const L = MENUS[screen];
      if (!L || listening) return;
      if (screen === 'title' && gate) {
        if (hush <= 0 && input.any) { gate = false; hush = .15; sound('ui_ok'); redrawPrompts(); focus('title', 0); game.audio?.unlock?.(); }
        return;
      }
      const side = screen === 'drill' && at.drill < drill.blows.length && (input.pressed('left') || input.pressed('right'));
      if (side) focus(screen, drill.beside(at.drill));
      else if (input.pressed('up')) focus(screen, at[screen] - 1, -1);
      else if (input.pressed('down')) focus(screen, at[screen] + 1);
      else if (input.pressed('left')) nudge(L[at[screen]], -1);
      else if (input.pressed('right')) nudge(L[at[screen]], 1);
      else if (hush > 0) return;
      else if (input.pressed('confirm')) act(screen, L[at[screen]]);
      else if (input.pressed('back') || (screen === 'pause' && input.pressed('pause'))) goBack();
    },
  };

  buildRules();
  buildControls();
  hud.paint();
  paintLogo(logoCanvas, logo);
  document.fonts?.ready?.then(() => paintLogo(logoCanvas, logo));
  document.fonts?.load?.('100px Fell').then(() => paintLogo(logoCanvas, logo)).catch(() => {});
  redrawPrompts();
  return ui;
}
