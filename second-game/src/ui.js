// Everything drawn over the 3D picture: title, menus, the grin (health), the purse, her bar, subtitles, death and victory.
import * as THREE from 'three';
import * as MOVE_DATA from './bossMoves.js';

// name and advice for each of her moves: the one that killed you, and all of them live in practice mode
const MOVES = MOVE_DATA.MOVE_INFO || {};

const el = (tag, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------- glyphs
const key = (t) => `<span class="key">${t}</span>`;
const mouse = (side) => `<svg class="mouse" viewBox="0 0 28 38"><path d="M2 14C2 4 26 4 26 14V25C26 40 2 40 2 25Z" fill="#cfc6b2"/>
  <path d="${side === 'l' ? 'M2 16V14C2 7 8 5 13 5V16Z' : side === 'r' ? 'M26 16V14C26 7 20 5 15 5V16Z' : 'M11 8h6v9h-6z'}" fill="#e2375f"/>
  <path d="M2 17H26M14 6V17" stroke="#171a33" stroke-width="1.6" fill="none"/><path d="M2 14C2 4 26 4 26 14V25C26 40 2 40 2 25Z" fill="none" stroke="#171a33" stroke-width="1.6"/></svg>`;
const pad = (t, cls = t.toLowerCase()) => `<span class="padb ${cls}">${t}</span>`;
const GLYPH = {
  move: [key('W') + key('A') + key('S') + key('D'), pad('L', 'stick')],
  look: ['<svg class="mouse" viewBox="0 0 28 38"><path d="M2 14C2 4 26 4 26 14V25C26 40 2 40 2 25Z" fill="#cfc6b2" stroke="#171a33" stroke-width="1.6"/></svg>', pad('R', 'stick')],
  light: [mouse('l'), pad('RB', 'wide')],
  heavy: [key('F'), pad('RT', 'wide')],
  parry: [mouse('r'), pad('LB', 'wide')],
  dodge: [key('Space'), pad('B')],
  sprint: [key('Shift'), pad('B')],
  lock: [key('Q'), pad('R', 'stick')],
  heal: [key('R'), pad('X')],
  silver: [key('E'), pad('Y')],
  pause: [key('Esc'), pad('Start', 'wide')],
  accept: [key('Enter'), pad('A')],
  back: [key('Esc'), pad('B')],
  updown: [key('W') + key('S'), pad('L', 'stick')],
};
const glyph = (name) => `<span class="g-kbm">${GLYPH[name][0]}</span><span class="g-pad">${GLYPH[name][1]}</span>`;

// ---------------------------------------------------------------- the grin: 20 milk teeth, 10 up, 10 down
const SHAPES = [ // crown hanging down from the gum line (y 0) to the bite (y 38), centred on x 0
  { w: 34, d: 'M-13 -6C-15 10 -16 24 -14 33C-12 39 12 39 14 33C16 24 15 10 13 -6Z' },
  { w: 28, d: 'M-10 -6C-12 9 -13 21 -11 30C-9 36 9 36 11 30C13 21 12 9 10 -6Z' },
  { w: 31, d: 'M-11 -6C-14 8 -15 18 -12 26C-9 33 -4 40 0 41C4 40 9 33 12 26C15 18 14 8 11 -6Z' },
  { w: 39, d: 'M-15 -6C-18 6 -19 19 -16 28C-14 36 -6 37 -2 31C0 29 2 29 3 31C7 37 14 36 16 28C19 19 18 6 15 -6Z' },
  { w: 43, d: 'M-17 -6C-20 6 -21 18 -18 27C-16 36 -8 36 -4 30C-1 27 2 27 4 30C8 36 16 36 18 27C21 18 20 6 17 -6Z' },
];
const GAP = 1.5;
function slots() {
  const out = [];
  let x = 0;
  const half = SHAPES.map((s) => { const c = x + s.w / 2 + GAP / 2; x += s.w + GAP; return c; });
  for (let i = 4; i >= 0; i--) out.push({ x: -half[i], s: SHAPES[i] });
  for (let i = 0; i < 5; i++) out.push({ x: half[i], s: SHAPES[i] });
  return out;
}
function grinSVG() {
  const col = slots();
  const bite = (x) => 78 - 30 * (x / 190) ** 2;
  const lean = (x) => Math.atan(-60 * x / (190 * 190)) * 180 / Math.PI;
  const arc = (dy, x0 = -194, x1 = 194) => {
    let d = '';
    for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * i / 24; const a = lean(x) * Math.PI / 180; d += `${i ? 'L' : 'M'}${(x - Math.sin(a) * dy).toFixed(1)} ${(bite(x) + Math.cos(a) * dy).toFixed(1)}`; }
    return d;
  };
  const tooth = (c, i, up) => {
    const n = i * 2 + (up ? 0 : 1), h = 41, sy = up ? 1 : -0.92;
    const w = c.s.w / 2 + 1;
    return `<g transform="translate(${c.x.toFixed(1)} ${bite(c.x).toFixed(1)}) rotate(${lean(c.x).toFixed(1)}) scale(1 ${sy}) translate(0 ${-h})">
      <g class="tooth" data-n="${n}"><path d="${c.s.d}" fill="#12060f"/>
        <path class="ghost" d="${c.s.d}" fill="rgba(143,245,224,.10)" stroke="#8ff5e0" stroke-width="2.4"/>
        <g class="whole"><path d="${c.s.d}" fill="url(#enamel)" stroke="#241226" stroke-width="1.6"/>
          <path d="${c.s.d}" fill="url(#side)"/><path d="M${-w * 0.42} 4C${-w * 0.56} 14 ${-w * 0.5} 22 ${-w * 0.4} 26" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none" opacity=".8"/></g>
        <path d="M${-w} -12H${w}V9C${w * 0.72} -1 ${w * 0.4} -2.5 0 -2.5C${-w * 0.4} -2.5 ${-w * 0.72} -1 ${-w} 9Z" fill="url(#gum)"/>
      </g></g>`;
  };
  return `<svg viewBox="-215 -8 430 150"><defs>
    <linearGradient id="enamel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcc79c"/><stop offset=".34" stop-color="#f8f0de"/><stop offset=".78" stop-color="#ffffff"/><stop offset="1" stop-color="#cfdcf7"/></linearGradient>
    <linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a4460" stop-opacity=".34"/><stop offset=".22" stop-color="#5a4460" stop-opacity="0"/><stop offset=".72" stop-color="#5a4460" stop-opacity="0"/><stop offset="1" stop-color="#5a4460" stop-opacity=".5"/></linearGradient>
    <linearGradient id="gum" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a1730"/><stop offset="1" stop-color="#b04862"/></linearGradient></defs>
    <path d="${arc(-46)}" stroke="#dfe8f5" stroke-opacity=".75" stroke-width="22" fill="none" stroke-linecap="round"/>
    <path d="${arc(43)}" stroke="#dfe8f5" stroke-opacity=".75" stroke-width="20" fill="none" stroke-linecap="round"/>
    <path d="${arc(-46)}" stroke="#5a1730" stroke-width="19" fill="none" stroke-linecap="round"/>
    <path d="${arc(43)}" stroke="#5a1730" stroke-width="17" fill="none" stroke-linecap="round"/>
    <g class="down">${col.map((c, i) => tooth(c, i, false)).join('')}</g>
    <g class="up">${col.map((c, i) => tooth(c, i, true)).join('')}</g>
    <g class="falling"></g></svg>`;
}

const bottleSVG = `<svg viewBox="0 0 33 52"><path d="M11 3H22V12C22 16 30 18 30 25V46Q30 50 26 50H7Q3 50 3 46V25C3 18 11 16 11 12Z" fill="rgba(10,12,34,.75)"/>
  <path class="milk" d="M5.5 26C5.5 22 9 20 11.5 18H21.5C24 20 27.5 22 27.5 26V45Q27.5 47.5 25 47.5H8Q5.5 47.5 5.5 45Z" fill="#f1f5ff"/>
  <path d="M11 3H22V12C22 16 30 18 30 25V46Q30 50 26 50H7Q3 50 3 46V25C3 18 11 16 11 12Z" fill="none" stroke="#dfe8f5" stroke-width="1.8"/>
  <path d="M10 2H23V7H10Z" fill="#ffc46b"/><path d="M20 29a7 7 0 1 0 1 10a6 6 0 0 1-1-10z" fill="#8390d6"/></svg>`;
const coinSVG = `<svg viewBox="0 0 37 37"><circle cx="18.500" cy="18.500" r="15.500" fill="rgba(8,10,30,.8)" stroke="#8d95bd" stroke-width="1.800"/>
  <g class="face"><circle cx="18.500" cy="18.500" r="16" fill="#cdd8ea" stroke="#2b3153" stroke-width="1.600"/><circle cx="18.500" cy="18.500" r="12.200" fill="#eef3fb" stroke="#8f9cc0" stroke-width="1.300"/>
  <path d="M13 11C15 9.500 17 11 18.500 11C20 11 22 9.500 24 11C26.500 13 25 17 24 19.500C23.300 22 23.300 26 21.500 26C20 26 20 21.500 18.500 21.500C17 21.500 17 26 15.500 26C13.700 26 13.700 22 13 19.500C12 17 10.500 13 13 11Z" fill="#7482ad"/></g></svg>`;
const toothIcon = (extra = '') => `<svg viewBox="0 0 84 84"><path d="M22 14C32 6 38 13 42 13C46 13 52 6 62 14C74 25 66 42 63 52C60 63 61 77 53 77C45 77 47 57 42 57C37 57 39 77 31 77C23 77 24 63 21 52C18 42 10 25 22 14Z" fill="#f4ead6"/><path d="M26 22C21 29 24 39 27 47" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>${extra}</svg>`;

// ---------------------------------------------------------------- the logo, letters set along a grin with one tooth missing
const LOGO = `<svg viewBox="0 0 780 380"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#f0e2c6"/><stop offset="1" stop-color="#a9b4e6"/></linearGradient></defs>
  <g font-family="Fell SC" fill="url(#lg)"><text x="4" y="164" font-size="196" textLength="452" lengthAdjust="spacingAndGlyphs">Milk</text><text x="4" y="336" font-size="196" textLength="640" lengthAdjust="spacingAndGlyphs">Teeth</text></g>
  <g transform="translate(478 38) rotate(9) scale(1.62)"><path d="M22 14C32 6 38 13 42 13C46 13 52 6 62 14C74 25 66 42 63 52C60 63 61 77 53 77C45 77 47 57 42 57C37 57 39 77 31 77C23 77 24 63 21 52C18 42 10 25 22 14Z" fill="url(#lg)"/>
  <path d="M44 14L38 27L47 35L40 50" stroke="#171a33" stroke-width="2.6" fill="none"/></g></svg>`;
const FINIAL = `<svg viewBox="0 0 60 60"><path d="M60 36H34C20 36 14 26 20 16C24 9 35 10 35 18C35 23 29 25 27 21" fill="none" stroke="#dfe8f5" stroke-width="2.6"/><path d="M52 44C30 46 8 40 4 14C14 32 32 38 52 38Z" fill="#dfe8f5"/></svg>`;

export function createUi(G) {
  const root = document.getElementById('ui') || document.body.appendChild(el('div'));
  root.id = 'ui';
  root.innerHTML = '';
  const add = (parent, cls, html) => parent.appendChild(el('div', cls, html));
  const now = () => performance.now() / 1000;

  function scale() { document.documentElement.style.fontSize = `${(10 * Math.min(innerWidth / 1920, innerHeight / 1080)).toFixed(3)}px`; }
  addEventListener('resize', scale);
  scale();

  // -------------------------------------------------------------- HUD
  const hud = add(root, 'hud');
  const grin = add(hud, 'grin', grinSVG());
  const stam = add(grin, 'stam', '<b></b><i></i>');
  const [stamGhost, stamBar] = [stam.children[0], stam.children[1]];
  const teeth = [];
  grin.querySelectorAll('.tooth').forEach((t) => { teeth[Number(t.dataset.n)] = t; });
  const falling = grin.querySelector('.falling');
  const ledger = add(hud, 'ledger');

  const purse = add(hud, 'purse');
  const flaskRow = add(purse, 'row', `<div class="bottles">${bottleSVG.repeat(4)}</div>${glyph('heal')}`);
  const coinRow = add(purse, 'row', `<div class="coins">${`<div class="trio">${coinSVG.repeat(3)}</div>`.repeat(3)}</div><div class="strike">${glyph('silver')}<span class="sc">Silver Strike</span></div>`);
  const bottles = [...flaskRow.querySelectorAll('svg')].slice(0, 4);
  const coins = [...coinRow.querySelectorAll('.coins svg')];
  const strike = coinRow.querySelector('.strike');

  const bossbar = add(hud, 'bossbar', `<div class="name"><span class="sc">Odontia, the Tooth Fairy</span><span class="dmg"></span></div>
    <div class="hp"><b></b><i></i><u style="left:66%"></u><u style="left:30%"></u></div><div class="post"><i></i></div><div class="finial l">${FINIAL}</div><div class="finial r">${FINIAL}</div>`);
  const hpBar = bossbar.querySelector('.hp i'), hpGhost = bossbar.querySelector('.hp b'), post = bossbar.querySelector('.post'), postBar = post.firstChild;
  const marks = [...bossbar.querySelectorAll('.hp u')];
  const dmgText = bossbar.querySelector('.dmg');

  const reticle = add(hud, 'reticle', `<svg viewBox="0 0 34 34"><path d="M17 3L31 17L17 31L3 17Z" fill="none" stroke="#05060f" stroke-width="5"/><path d="M17 3L31 17L17 31L3 17Z" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="17" cy="17" r="3.6" fill="#fff"/></svg><div class="cue">${glyph('light')}<span class="sc">Riposte</span></div>`);
  const prac = add(hud, 'prac', '<div class="sc">Practice</div>You cannot die here.');
  const call = add(hud, 'call');
  const hint = add(hud, 'hint');
  const barTop = add(root, 'bar top'), barBot = add(root, 'bar bot');
  const card = add(root, 'card', '<div class="n sc">Odontia</div><div class="s"></div>');
  const skip = add(root, 'skip', `${glyph('accept')} Skip`);
  const subtitle = add(root, 'subtitle');
  const banner = add(root, 'banner sc', 'Sweet Dreams');

  // -------------------------------------------------------------- screens
  const screens = {};
  const screen = (name, cls, html) => (screens[name] = add(root, `screen ${cls}`, `<div class="shade"></div>${html}`));
  const legend = `<div class="legend"><span class="l">${glyph('updown')} Choose</span><span class="l">${glyph('accept')} Accept</span><span class="l">${glyph('back')} Back</span></div>`;

  screen('title', 'title', `<div class="logo">${LOGO}</div><div class="tagline">She takes. She always pays.</div><div class="menu sc"></div><div class="legend"><span class="l">${glyph('updown')} Choose</span><span class="l">${glyph('accept')} Accept</span></div>`);
  screen('pause', 'pause dark', `<div class="head sc">Paused</div><div class="menu sc"></div>${legend}`);
  screen('settings', 'settings dark', `<div class="head sc">Settings</div><div class="menu sc"></div>${legend}`);
  const bind = (name, g, note = '') => `<div class="c">${name}${note ? ` <small>${note}</small>` : ''}</div><div class="c">${GLYPH[g][0]}</div><div class="c">${GLYPH[g][1]}</div>`;
  screen('controls', 'controls dark both', `<div class="head sc">Controls</div>
    <div class="binds"><div class="h"></div><div class="h">Keyboard and mouse</div><div class="h">Controller</div>
    ${bind('Move', 'move')}${bind('Look', 'look')}${bind('Light attack', 'light', 'tap for a combo')}${bind('Heavy attack', 'heavy', 'hold to charge')}${bind('Parry', 'parry', 'on the glint')}
    ${bind('Dodge', 'dodge', 'untouchable for a moment')}${bind('Sprint', 'sprint', 'hold')}${bind('Lock on', 'lock', 'press the right stick')}${bind('Drink Night-Milk', 'heal', '4 bottles')}${bind('Silver Strike', 'silver', '3 coins')}${bind('Pause', 'pause')}</div>
    <div class="rules">
      <div class="r">${toothIcon()}<div><h3>Your teeth are your life</h3><p>You have twenty. Every hit knocks some out. Walk over them within a few seconds to put them back.</p></div></div>
      <div class="r"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="37" fill="#cdd8ea"/><circle cx="42" cy="42" r="29" fill="#eef3fb" stroke="#8f9cc0" stroke-width="3"/><path d="M30 25C34 22 39 25 42 25C45 25 50 22 54 25C60 30 57 39 55 45C53 50 53 60 49 60C46 60 46 50 42 50C38 50 38 60 35 60C31 60 31 50 29 45C27 39 24 30 30 25Z" fill="#7482ad"/></svg><div><h3>She always pays</h3><p>A tooth she collects heals her, and she leaves a silver coin for it. A parry earns one too. Three coins buy a Silver Strike.</p></div></div>
      <div class="r"><svg viewBox="0 0 84 84"><path d="M42 2L50 34L82 42L50 50L42 82L34 50L2 42L34 34Z" fill="#ffc46b"/><path d="M42 20L46 38L64 42L46 46L42 64L38 46L20 42L38 38Z" fill="#fff7e2"/></svg><div><h3>Gold can be parried</h3><p>Parry on the gold glint to break her balance. When she kneels, strike her for a riposte.</p></div></div>
      <div class="r"><svg viewBox="0 0 84 84"><path d="M42 2L50 34L82 42L50 50L42 82L34 50L2 42L34 34Z" fill="#ff3d6e"/><path d="M42 20L46 38L64 42L46 46L42 64L38 46L20 42L38 38Z" fill="#ffd9e2"/></svg><div><h3>Red cannot</h3><p>Dodge through it at the last moment. A perfect dodge slows the world for a breath.</p></div></div>
    </div><div class="legend"><span class="l"><span class="g-kbm">${GLYPH.back[0]}</span><span class="g-pad">${GLYPH.back[1]}</span> Back</span></div>`);
  screen('death', 'death', `<div class="big sc">Toothless</div><div class="sub"></div><div class="tip"></div><div class="again"><span class="g-kbm">${key('Any key')}</span><span class="g-pad">${pad('A')}</span> Again</div>`);
  screen('victory', 'victory', '<div class="big sc">Sweet Dreams</div><div class="rank"></div><table></table><div class="menu sc"></div>');
  const fade = add(root, 'fade');
  fade.style.opacity = 0;

  // -------------------------------------------------------------- menus
  const setting = (k) => G.settings?.[k];
  const put = (k, v) => { if (G.settings) G.settings[k] = v; G.emit('ui:setting', { key: k, value: v }); };
  function fullscreen(on) {
    if (!on) { document.exitFullscreen?.().catch(() => {}); return; }
    document.documentElement.requestFullscreen?.().then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => {}); // so that Esc still means pause
  }
  document.addEventListener('fullscreenchange', () => { if (top()) MENUS[top().name].forEach((it) => it.paint?.()); });
  const slider = (label, k, min, max, step) => ({ label, kind: 'slider', min, max, step, get: () => Number(setting(k) ?? 1), set: (v) => put(k, v), show: (v) => `${Math.round(v * 100)}` });
  const choice = (label, k, options, names) => ({ label, kind: 'choice', options, names, get: () => setting(k), set: (v) => put(k, v) });
  let from = 1; // practice may begin at any of her three faces
  const start = (practice) => () => { cut(0.7); G.startPhase = practice ? from : 1; G.emit('ui:start', { practice }); grab(); };
  const MENUS = {
    title: [
      { label: 'Face her', note: 'twenty teeth, one fairy', run: start(false) },
      { label: 'Practice', note: 'you cannot die', kind: 'choice', options: [1, 2, 3], names: ['the whole fight', 'from her second face', 'from her third face'], get: () => from, set: (n) => { from = n; }, run: start(true) },
      { label: 'Controls', run: () => open('controls') },
      { label: 'Settings', run: () => open('settings') },
    ],
    pause: [
      { label: 'Resume', run: () => resume() },
      { label: 'Start the fight again', run: () => { close(); cut(0.6); G.emit('ui:retry'); grab(); } },
      { label: 'Controls', run: () => open('controls') },
      { label: 'Settings', run: () => open('settings') },
      { label: 'Leave for the title', run: () => { close(); cut(0.8); G.emit('ui:quit'); } },
    ],
    settings: [
      slider('Volume', 'master', 0, 1, 0.05), slider('Music', 'music', 0, 1, 0.05), slider('Effects and voice', 'sfx', 0, 1, 0.05),
      slider('Look speed', 'sensitivity', 0.2, 3, 0.1), choice('Invert up and down', 'invertY', [false, true], ['Off', 'On']),
      { label: 'Full screen', kind: 'choice', options: [false, true], names: ['Off', 'On'], get: () => !!document.fullscreenElement, set: fullscreen },
      slider('Screen shake', 'shake', 0, 1, 0.1), choice('Picture', 'quality', ['auto', 'high', 'medium', 'low'], ['Automatic', 'Sharp', 'Balanced', 'Fast']),
      { label: 'Back', run: () => back() },
    ],
    controls: [],
    victory: [
      { label: 'Again', run: () => { close(); cut(0.7); G.emit('ui:retry'); grab(); } },
      { label: 'Return to the title', run: () => { close(); cut(0.8); G.emit('ui:quit'); } },
    ],
  };
  const stack = [];
  const top = () => stack[stack.length - 1];
  for (const [name, items] of Object.entries(MENUS)) {
    const box = screens[name].querySelector('.menu');
    if (!box) continue;
    items.forEach((it, i) => {
      const row = add(box, 'item', `<span>${it.label}</span>${it.note ? `<span class="note">${it.note}</span>` : ''}`);
      it.row = row;
      if (it.kind) {
        it.val = add(row, 'val', it.kind === 'slider' ? '<span></span><div class="slider"><i></i><b></b></div>' : '<span></span>');
        it.paint = () => {
          const v = it.get();
          if (it.kind === 'slider') {
            const p = clamp((v - it.min) / (it.max - it.min), 0, 1) * 100;
            it.val.children[0].textContent = it.show(v);
            it.val.querySelector('i').style.width = it.val.querySelector('b').style.left = `${p}%`;
          } else it.val.children[0].textContent = `‹  ${it.names[Math.max(0, it.options.indexOf(v))]}  ›`;
        };
        if (it.kind === 'slider') {
          const track = it.val.querySelector('.slider');
          const drag = (e) => { const r = track.getBoundingClientRect(); const p = clamp((e.clientX - r.left) / r.width, 0, 1); it.set(Math.round((it.min + p * (it.max - it.min)) / it.step) * it.step); it.paint(); };
          row.addEventListener('pointerdown', (e) => { row.setPointerCapture(e.pointerId); it.drag = true; drag(e); });
          row.addEventListener('pointermove', (e) => { if (it.drag) drag(e); });
          row.addEventListener('pointerup', () => { it.drag = false; G.emit('ui:move', {}); });
        }
      }
      row.addEventListener('pointermove', () => { if (top()?.name === name && top().at !== i) select(i); });
      row.addEventListener('click', (e) => { e.stopPropagation(); if (top()?.name !== name) return; select(i, true); if (it.run || it.kind === 'choice') accept(); });
    });
  }
  function select(i, quiet) {
    const m = top(); if (!m) return;
    const items = MENUS[m.name]; if (!items.length) return;
    m.at = (i + items.length) % items.length;
    items.forEach((it, j) => it.row.classList.toggle('sel', j === m.at));
    if (!quiet) G.emit('ui:move', {});
  }
  function adjust(dir) {
    const m = top(); const it = m && MENUS[m.name][m.at]; if (!it?.kind) return;
    if (it.kind === 'slider') it.set(clamp(Math.round((it.get() + dir * it.step) / it.step) * it.step, it.min, it.max));
    else { const n = it.options.length; it.set(it.options[(it.options.indexOf(it.get()) + dir + n) % n]); }
    it.paint(); G.emit('ui:move', {});
  }
  function accept() {
    const m = top(); const it = m && MENUS[m.name][m.at]; if (!it) return;
    G.emit('ui:select', {});
    if (it.run) it.run(); else if (it.kind === 'choice') adjust(1);
  }
  function open(name) {
    if (top()) screens[top().name].classList.remove('on');
    stack.push({ name, at: 0 });
    screens[name].classList.add('on');
    MENUS[name].forEach((it) => it.paint?.());
    select(0, true);
  }
  function back() {
    if (stack.length < 2) { if (top()?.name === 'pause') { G.emit('ui:back', {}); resume(); } return; }
    G.emit('ui:back', {});
    screens[stack.pop().name].classList.remove('on');
    screens[top().name].classList.add('on');
  }
  function resume() { close(); G.input?.clear?.(); G.emit('ui:resume'); grab(); }
  function grab() { if (device === 'kbm') G.input?.lockPointer?.(); }
  function close() { while (stack.length) screens[stack.pop().name].classList.remove('on'); }

  // black for an instant, then clear: hides every reset
  function cut(sec) { fade.getAnimations().forEach((a) => a.cancel()); fade.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: sec * 1000, easing: 'ease-out' }); }

  // -------------------------------------------------------------- input for menus: keys, mouse, controller
  let device = 'kbm', pausedAt = 0, retried = false;
  const setDevice = (d) => { if (d === device && root.classList.contains(`dev-${d}`)) return; device = d; root.classList.toggle('dev-pad', d === 'pad'); root.classList.toggle('dev-kbm', d !== 'pad'); };
  setDevice('kbm');
  G.on('input:device', (d) => setDevice(d.device));

  function anyButton(sure = true) { // hands are still mashing when you die: only a clear yes skips at once
    if (G.state === 'dead' && G.stateTime > (sure ? 0.7 : 1.4)) { retry(); return true; }
    if (G.state === 'intro' && !G.paused && G.stateTime > 0.5) { cut(0.5); G.emit('ui:skip', {}); return true; }
    return false;
  }
  function act(what) {
    if (!top()) {
      if (what === 'pause' && (G.state === 'fight' || G.state === 'intro')) { G.emit('ui:pause'); return; }
      if (what === 'accept' || G.state === 'dead') anyButton(what === 'accept');
      return;
    }
    if (what === 'up') select(top().at - 1);
    else if (what === 'down') select(top().at + 1);
    else if (what === 'left') adjust(-1);
    else if (what === 'right') adjust(1);
    else if (what === 'accept') { if (top().name === 'controls') back(); else accept(); }
    else if (what === 'back') back();
    else if (what === 'pause') { if (stack[0].name !== 'pause' || stack.length > 1) back(); else if (now() - pausedAt > 0.3) resume(); }
  }
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'accept', NumpadEnter: 'accept', Space: 'accept', KeyE: 'accept', Escape: 'pause', Backspace: 'back' };
  addEventListener('keydown', (e) => {
    setDevice('kbm');
    const what = KEYS[e.code];
    if (top()) { if (what) { e.preventDefault(); if (!e.repeat || what === 'left' || what === 'right' || what === 'up' || what === 'down') act(what); } return; }
    if (e.repeat) return;
    if (G.state === 'dead') act(e.code === 'Enter' ? 'accept' : 'any');
    else if (what === 'pause' || (what === 'accept' && G.state === 'intro')) act(what);
  });
  addEventListener('mousedown', () => { setDevice('kbm'); if (!top()) { if (G.state === 'dead' || G.state === 'intro') anyButton(false); } else if (top().name === 'controls') back(); });
  addEventListener('contextmenu', (e) => e.preventDefault());
  // Esc with a captured mouse only frees the mouse: that is a pause too
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G.state === 'fight' && !G.paused && device === 'kbm' && !top()) G.emit('ui:pause'); });

  const PAD = { 0: 'accept', 1: 'back', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  const was = {}; let stickAt = 0;
  function pollPad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of list) {
      if (!p || !p.connected) continue;
      for (const b in PAD) {
        const on = !!p.buttons[b]?.pressed;
        if (on && !was[b]) { setDevice('pad'); act(PAD[b]); }
        was[b] = on;
      }
      const x = Math.abs(p.axes[0]) > 0.55 ? Math.sign(p.axes[0]) : 0, y = Math.abs(p.axes[1]) > 0.55 ? Math.sign(p.axes[1]) : 0;
      if (!x && !y) stickAt = 0;
      else if (top() && now() > stickAt) { setDevice('pad'); stickAt = now() + (stickAt ? 0.14 : 0.36); act(y ? (y < 0 ? 'up' : 'down') : (x < 0 ? 'left' : 'right')); }
      break;
    }
  }

  // -------------------------------------------------------------- what the game tells us
  const seen = {}; // last drawn value of everything, so the page is only touched when something changed
  let shownTeeth = 20, lastHurtBy = null, ghostHp = 1, ghostHold = 0, ghostStam = 1, dmgSum = 0, dmgUntil = 0, subUntil = 0, hintUntil = 0, callUntil = 0, hintsLeft = [];
  const mark = (k, v, fn) => { if (seen[k] !== v) { seen[k] = v; fn(v); } };

  function dropTooth(n) {
    const t = teeth[n]; if (!t) return;
    const c = t.parentNode.cloneNode(true);
    const inner = c.firstElementChild;
    [...inner.children].forEach((k) => { if (!k.classList.contains('whole')) k.remove(); });
    falling.appendChild(c);
    const side = (Math.random() - 0.3) * 90, turn = (Math.random() - 0.5) * 700, sy = n % 2 ? -1 : 1;
    const a = inner.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${side * 0.5}px, ${-26 * sy}px) rotate(${turn * 0.4}deg)`, opacity: 1, offset: 0.25 }, { transform: `translate(${side * 1.5}px, ${190 * sy}px) rotate(${turn}deg)`, opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.4,.1,.8,.6)' });
    a.onfinish = () => c.remove();
  }
  function setTeeth(n, loose) {
    if (n < shownTeeth) {
      for (let i = n; i < shownTeeth; i++) dropTooth(i);
      const k = clamp((shownTeeth - n) * 5, 8, 26);
      grin.animate([{ transform: 'none' }, { transform: `translate(${-k}px, ${k * 0.5}px) rotate(-3deg)` }, { transform: `translate(${k * 0.7}px, ${-k * 0.3}px) rotate(2deg)` }, { transform: 'none' }], { duration: 320 });
    } else if (n > shownTeeth) {
      for (let i = shownTeeth; i < n; i++) teeth[i]?.querySelector('.whole').animate([{ transform: 'translateY(14px) scale(.6)' }, { transform: 'translateY(-3px) scale(1.15)', offset: 0.6 }, { transform: 'none' }], { duration: 300, delay: (i - shownTeeth) * 45, fill: 'backwards' });
    }
    shownTeeth = n;
    for (let i = 0; i < teeth.length; i++) { teeth[i].classList.toggle('out', i >= n); teeth[i].classList.toggle('loose', i >= n && i < n + loose); }
    grin.classList.toggle('low', n > 0 && n <= 5);
  }
  function write(cls, one, many) { // the same news twice in a row is counted, not repeated
    let line = ledger.lastChild;
    if (many && line?.dataset.of === one) {
      line.dataset.n = +line.dataset.n + 1; line.textContent = many(+line.dataset.n);
      line.getAnimations().forEach((a) => { a.currentTime = 300; });
      return;
    }
    line = add(ledger, cls, one); line.dataset.of = one; line.dataset.n = 1;
    line.animate([{ opacity: 0, transform: 'translateX(-20px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 2600 }).onfinish = () => line.remove();
    while (ledger.children.length > 3) ledger.firstChild.remove();
  }
  function say(text, time = 3) { subtitle.textContent = text; subtitle.classList.add('on'); subUntil = now() + time; }
  function showHint(html, time = 5) { hint.innerHTML = html; hint.classList.add('on'); hintUntil = now() + time; }

  G.on('subtitle', (d) => { if (d.text) say(d.text, d.time || 3); });
  G.on('ui:hint', (d) => showHint(d.text, d.time || 5));
  G.on('player:hit', (d) => { lastHurtBy = d.move || d.attack || G.boss?.attack || null; });
  G.on('player:perfectDodge', () => write('good', 'Perfect dodge', (n) => `Perfect dodge, ${n} in a row`));
  G.on('player:parry', () => write('good', 'Parried: she owes you a coin', (n) => `Parried ${n} times: she owes you ${n} coins`));
  G.on('tooth:collected', () => write('coin', 'She took a tooth and left a coin', (n) => `She took ${n} teeth and left ${n} coins`));
  G.on('player:noStamina', () => { stam.classList.remove('dry'); void stam.offsetWidth; stam.classList.add('dry'); });
  G.on('fight:paid', (d) => { if (d.coins) setTimeout(() => write('coin', `She paid for the teeth she took: ${d.coins} silver`), 500); });
  G.on('boss:coinReturned', () => write('good', 'Returned to sender'));
  G.on('boss:learned', (d) => { const m = MOVES[d.attack]; write('good', `You learned ${m ? m.title : 'her opening'}: she pays 1 silver`); });
  G.on('boss:interrupted', (d) => write('good', d.attack === 'dive' ? 'Knocked out of the sky' : `You broke ${MOVES[d.attack]?.title || 'her blow'}`));
  G.on('boss:greedHurt', () => write('good', 'Caught with her hand in the hoard'));
  G.on('player:flaskEmpty', () => write('bad', 'The bottles are empty'));
  G.on('boss:hit', (d) => { if (!(d.dmg > 0)) return; dmgSum = now() < dmgUntil ? dmgSum + d.dmg : d.dmg; dmgUntil = now() + 2.2; dmgText.textContent = Math.round(dmgSum); dmgText.classList.add('on'); });
  G.on('boss:telegraph', (d) => {
    const move = MOVES[d.attack];
    if (!G.practice || !move) return;
    const red = d.unblockable || d.parryable === false;
    call.className = `call on ${d.unblockable ? 'red' : red ? '' : 'gold'}`;
    call.innerHTML = `<div class="sc">${move.title}</div><p>${move.tip}</p>`;
    callUntil = now() + Math.max(2.4, (d.time || 1) + 1.2);
  });

  // The first minutes teach by doing: each hint waits for its moment and goes away for good once you did it
  const did = {};
  const HINTS = [
    ['lock', () => G.stateTime > 1.2 && !G.player?.lockOn, `${glyph('lock')} Lock on to her`],
    ['dodge', () => G.stateTime > 4, `${glyph('dodge')} Dodge through the blade`],
    ['pick', () => (G.pickups?.teeth?.length || 0) > 0, 'Your teeth are on the floor. Fetch them before she does.'],
    ['heal', () => (G.player?.teeth ?? 20) <= 9 && (G.player?.flasks ?? 0) > 0, `${glyph('heal')} Drink Night-Milk. Not in front of her.`],
    ['silver', () => (G.player?.coins ?? 0) >= 3, `${glyph('silver')} Spend three coins on a Silver Strike`],
    ['parry', () => G.stateTime > 22, `${glyph('parry')} Parry when her blade glints gold`],
  ];
  G.on('player:lock', (d) => { if (d.on !== false) did.lock = true; });
  G.on('player:roll', () => { did.dodge = true; });
  G.on('tooth:recovered', () => { did.pick = true; });
  G.on('player:healStart', () => { did.heal = true; });
  G.on('player:silver', () => { did.silver = true; });
  G.on('player:parry', () => { did.parry = true; });
  let hintKey = null;
  function coach() {
    if (G.state !== 'fight' || G.paused) return;
    if (hintKey) { if (did[hintKey] || now() > hintUntil) { did[hintKey] = true; hintKey = null; hintUntil = 0; } return; }
    if (now() < hintUntil + 1) return;
    for (const [k, when, text] of HINTS) if (!did[k] && when()) { hintKey = k; showHint(text, 6); return; }
  }

  function retry() { if (retried) return; retried = true; cut(0.7); G.input?.clear?.(); G.emit('ui:retry', {}); }

  // -------------------------------------------------------------- game states
  const RANKS = [[20, 'Perfect smile'], [15, 'A smile for the photograph'], [10, 'Gap-toothed and proud'], [5, 'Soup for a while'], [0, 'One tooth is enough to bite with']];
  function record(sec) { // the best time so far, kept between visits (practice does not count)
    if (G.practice) return 0;
    try { const old = Number(localStorage.getItem('milkteeth.best')) || 0; if (!old || sec < old) localStorage.setItem('milkteeth.best', String(sec)); return old; } catch { return 0; }
  }
  function onState(to, from) {
    close();
    root.classList.toggle('boxed', to === 'intro');
    root.classList.toggle('intro', to === 'intro');
    root.classList.toggle('speaks', to === 'dead');
    staged = false;
    root.classList.toggle('practice', !!G.practice);
    hud.classList.toggle('on', to === 'fight');
    screens.death.classList.remove('on');
    card.getAnimations().forEach((a) => a.cancel());
    banner.getAnimations().forEach((a) => a.cancel());
    call.classList.remove('on');
    retried = false;
    if (to === 'title') { G.input?.unlockPointer?.(); open('title'); }
    if (to === 'fight') {
      if (from === 'dead') subUntil = 0.001;
      seen.hp = seen.teeth = null; ghostHp = ghostStam = 1; ghostHold = 0; dmgUntil = 0; hint.classList.remove('on'); hintKey = null; hintUntil = 0;
      bossName.textContent = `Odontia, ${FACES[(G.boss?.phase || 1) - 1] || FACES[0]}`;
      ledger.innerHTML = ''; falling.innerHTML = ''; shownTeeth = G.player?.teeth ?? 20;
    }
    if (to === 'dead') {
      const hp = G.boss ? clamp(G.boss.hp / G.boss.maxHp, 0, 1) : 1;
      const move = MOVES[lastHurtBy || G.boss?.lastHitMove];
      screens.death.querySelector('.sub').textContent = `She has ${Math.max(1, Math.round(hp * 100))}% of her life left. ${G.attempts > 1 ? `Attempt ${G.attempts}.` : 'First attempt.'}`;
      screens.death.querySelector('.tip').innerHTML = move ? `${move.title}: ${move.tip}<br>She will remember that one.` : 'Learn her rhythm. She has all night.';
      screens.death.classList.add('on');
      screens.death.querySelector('.big').animate([{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 250, fill: 'backwards', easing: 'cubic-bezier(.1,.7,.2,1)' });
    }
    if (to === 'victory') {
      const s = G.stats || {}, left = G.player?.teeth ?? 0;
      const best = record(s.time || 0);
      banner.animate([{ opacity: 0, transform: 'scale(1.1)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 5200, delay: 2600, fill: 'both', easing: 'ease-out' });
      screens.victory.querySelector('.rank').textContent = G.practice ? 'Practice: now face her for real' : RANKS.find(([n]) => left >= n)[1];
      const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
      screens.victory.querySelector('table').innerHTML = row('Time', best && best < s.time ? `${clock(s.time)} <small>best ${clock(best)}</small>` : clock(s.time || 0)) + row('Attempts', G.attempts || 1) + row('Teeth in your mouth', `${left} of ${G.player?.maxTeeth ?? 20}`)
        + row('Teeth she paid for', s.teethCollected || 0) + row('Parries', s.parries || 0) + row('Perfect dodges', s.perfectDodges || 0) + row('Silver Strikes', s.silver || 0);
    }
  }
  G.on('state', (d) => onState(d.to, d.from));
  G.on('pause', (d) => { hud.classList.toggle('on', !d.on && G.state === 'fight' && !staged); if (d.on) { G.input?.unlockPointer?.(); if (top()?.name !== 'pause') { pausedAt = now(); close(); open('pause'); } } else close(); });
  G.on('intro:beat', (d) => { if (d.name === 'name' || d.name === 'card') showCard(); });
  const FACES = ['the Tooth Fairy', 'Unveiled', 'Unmasked'];
  const bossName = bossbar.querySelector('.name .sc');
  // she changes: the bars close in until she is done, her name changes when the mask does
  let staged = false;
  const stage = (on) => { staged = on; root.classList.toggle('boxed', on); hud.classList.toggle('on', !on && G.state === 'fight' && !G.paused); };
  G.on('boss:phaseStart', () => { if (G.state === 'fight') stage(true); });
  G.on('boss:phase', (d) => { if (!(d.phase > 1) || G.state !== 'fight') return; card.getAnimations().forEach((a) => a.cancel()); showCard(d.phase, 2400); bossName.textContent = `Odontia, ${FACES[d.phase - 1] || FACES[0]}`; });
  function showCard(face = 1, ms = 3300) { if (card.getAnimations().length) return; card.children[1].textContent = FACES[face - 1] || FACES[0]; card.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none', offset: 0.18 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }); }

  // -------------------------------------------------------------- every frame
  const v = new THREE.Vector3();
  function update(dt) {
    pollPad();
    const t = now(), p = G.player, b = G.boss;
    if (subUntil && t > subUntil) { subUntil = 0; subtitle.classList.remove('on'); }
    if (hintUntil && t > hintUntil && !hintKey) hint.classList.remove('on');
    if (callUntil && t > callUntil) { callUntil = 0; call.classList.remove('on'); }
    if (dmgUntil && t > dmgUntil) { dmgUntil = 0; dmgText.classList.remove('on'); }
    if (G.state === 'dead' && G.stateTime > 3.2) retry();
    if (G.state === 'victory' && !top() && G.stateTime > 8.2) { G.input?.unlockPointer?.(); open('victory'); }
    if (G.state !== 'fight' || !p) return;
    if (staged && b?.state !== 'phase') stage(false);
    coach();
    if (hintKey === null && !hintUntil) hint.classList.remove('on');

    const loose = G.pickups?.teeth?.length || 0;
    mark('teeth', `${p.teeth}|${loose}`, () => setTeeth(clamp(Math.ceil(p.teeth), 0, 20), loose));
    const st = clamp(p.stamina / (p.maxStamina || 100), 0, 1);
    ghostStam = st > ghostStam ? st : Math.max(st, ghostStam - dt * 0.5);
    mark('stam', st.toFixed(3), (x) => { stamBar.style.transform = `scaleX(${x})`; });
    mark('stamg', ghostStam.toFixed(3), (x) => { stamGhost.style.transform = `scaleX(${x})`; });
    mark('flasks', p.flasks, (n) => bottles.forEach((x, i) => x.classList.toggle('empty', i >= n)));
    mark('coins', p.coins, (n) => coins.forEach((x, i) => {
      if (i < n && !x.classList.contains('on')) x.animate([{ transform: 'translateY(-26px) rotateY(540deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' });
      x.classList.toggle('on', i < n);
    }));
    mark('silver', p.coins >= 3, (on) => strike.classList.toggle('on', on));

    if (b) {
      const hp = clamp(b.hp / (b.maxHp || 1), 0, 1);
      mark('hpon', true, () => bossbar.classList.add('on'));
      if (hp < seen.hpv) ghostHold = t + 0.75;
      seen.hpv = hp;
      if (hp > ghostHp) ghostHp = hp; else if (t > ghostHold) ghostHp = Math.max(hp, ghostHp - dt * 0.35);
      mark('hp', hp.toFixed(4), (x) => { hpBar.style.transform = `scaleX(${x})`; });
      mark('hpg', ghostHp.toFixed(4), (x) => { hpGhost.style.transform = `scaleX(${x})`; });
      const po = clamp((b.posture || 0) / (b.maxPosture || 100), 0, 1);
      mark('post', po.toFixed(3), (x) => { postBar.style.transform = `scaleX(${x})`; post.classList.toggle('on', po > 0.01); post.classList.toggle('hot', po > 0.75); });
      mark('phase', b.phase, (n) => marks.forEach((m, i) => { m.style.opacity = n > i + 1 ? 0.25 : 1; }));

      // the diamond on whatever you are locked on to
      const lock = !!p.lockOn && b.alive !== false;
      let show = 0;
      if (lock || b.staggered) {
        const lp = b.lockPoint ? (b.lockPoint(v) || v) : v.copy(b.pos).setY(2);
        if (lp !== v) v.copy(lp);
        v.project(G.camera);
        if (v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1) { show = 1; reticle.style.transform = `translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((0.5 - v.y * 0.5) * innerHeight).toFixed(1)}px)`; }
      }
      mark('ret', show, (x) => { reticle.style.opacity = x; });
      mark('open', !!b.staggered, (on) => reticle.classList.toggle('open', on));
    }
  }

  return { update, reset() {}, hint: showHint, say, get menu() { return top()?.name || null; } };
}
