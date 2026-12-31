import * as THREE from 'three';

// ---------------------------------------------------------------- the shared world object
const query = new URLSearchParams(location.search);
const listeners = new Map();

const G = {
  THREE,
  arenaRadius: 24,
  state: 'title',
  paused: false,
  practice: false,
  time: 0,
  dt: 0,
  rawDt: 0,
  timeScale: 1,
  stateTime: 0,
  introLength: 7.1,
  attempts: 0,
  stats: null,
  query,
  settings: Object.assign(
    { master: 0.85, music: 0.8, sfx: 0.9, sensitivity: 1, invertY: false, shake: 1, quality: 'auto' },
    readSettings(),
  ),
  on(name, fn) {
    let list = listeners.get(name);
    if (!list) listeners.set(name, (list = []));
    list.push(fn);
    return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); };
  },
  emit(name, data = {}) {
    const list = listeners.get(name);
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      try { list[i](data); } catch (e) { report(`event ${name}`, e); }
    }
  },
};
window.G = window.game = G;

function readSettings() {
  try { return JSON.parse(localStorage.getItem('milkteeth.settings') || '{}'); } catch { return {}; }
}
const seen = new Set();
function report(where, e) {
  const key = where + (e && e.message);
  if (seen.has(key)) return;
  seen.add(key);
  console.error(`[${where}]`, e && e.stack ? e.stack : e);
}
G.report = report;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
G.renderer = renderer;
G.canvas = canvas;
G.scene = new THREE.Scene();
G.scene.background = new THREE.Color(0x0b0e24);
G.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 900);
G.camera.position.set(0, 4, 14);
G.scene.add(G.camera);

function resize() {
  const w = innerWidth, h = innerHeight;
  // never render more than ~1080p worth of pixels natively
  const pr = Math.max(0.5, Math.min(devicePixelRatio || 1, 1920 / Math.max(1, w), 2));
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  G.camera.aspect = w / h;
  G.camera.updateProjectionMatrix();
  G.post?.setSize?.(w, h, pr);
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- time tricks
let hitstopLeft = 0, slowLeft = 0, slowScale = 1, slowEase = 0;
G.hitstop = (sec) => { hitstopLeft = Math.max(hitstopLeft, sec); };
G.slowmo = (scale, sec) => { slowScale = scale; slowLeft = Math.max(slowLeft, sec); };
G.shake = (amount, sec = 0.35) => G.cam?.shake?.(amount, sec);
G.rumble = (a, b, ms) => G.input?.rumble?.(a, b, ms);

// ---------------------------------------------------------------- modules
const bar = document.querySelector('#boot i');
const progress = (p) => bar && bar.style.setProperty('--p', `${Math.round(p * 100)}%`);

// order matters: models exist before the brains that drive them, and what has the most shaders comes
// first, because the driver builds those while we go on with the rest
const MODULES = [
  ['input', './input.js', 'createInput'],
  ['audio', './audio.js', 'createAudio'],
  ['cam', './camera.js', 'createCamera'],
  ['post', './post.js', 'createPost'],
  ['arena', './arena.js', 'createArena'],
  ['fx', './fx.js', 'createFx'],
  ['pickups', './pickups.js', 'createPickups'],
  ['bossModel', './bossModel.js', 'createBossModel'],
  ['hero', './heroModel.js', 'createHeroModel'],
  ['player', './player.js', 'createPlayer'],
  ['boss', './boss.js', 'createBoss'],
  ['sfx', './sfx.js', 'createSfx'],
  ['music', './music.js', 'createMusic'],
  ['director', './director.js', 'createDirector'],
  ['ui', './ui.js', 'createUi'],
];
const UPDATE_ORDER = ['player', 'boss', 'pickups', 'hero', 'bossModel', 'director', 'cam', 'arena', 'fx'];
const ALWAYS_ORDER = ['music', 'sfx', 'audio', 'ui', 'post'];

// compile for the HDR target the world is drawn into: programs for the canvas would be other ones
const like = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
function warmup(wait) {
  try {
    for (const key of ['hero', 'bossModel']) { const root = G[key]?.root; if (root && !root.parent) G.scene.add(root); }
    renderer.setRenderTarget(like);
    const done = wait ? renderer.compileAsync(G.scene, G.camera) : renderer.compile(G.scene, G.camera);
    renderer.setRenderTarget(null);
    upload();
    return done;
  } catch (e) { report('warmup', e); }
}

// textures travel to the graphics card meanwhile, too
const sent = new Set();
function upload() {
  const send = (t) => { if (t?.isTexture && t.image && !t.isRenderTargetTexture && !sent.has(t)) { sent.add(t); renderer.initTexture(t); } };
  G.scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      for (const k in m) send(m[k]);
      for (const k in m.uniforms) send(m.uniforms[k].value);
    }
  });
}

async function load() {
  let done = 0;
  const loaded = await Promise.all(MODULES.map(async ([key, path, factory]) => {
    try {
      const mod = await import(path);
      progress((++done / MODULES.length) * 0.6);
      const make = mod[factory] || mod.default || Object.values(mod).find((v) => typeof v === 'function' && /^create/.test(v.name));
      return [key, make];
    } catch (e) {
      report(`load ${path}`, e);
      return [key, null];
    }
  }));
  for (const [key, make] of loaded) {
    if (!make) continue;
    try {
      const t0 = performance.now();
      G[key] = (await make(G)) || {};
      (G.loadTimes ||= {})[key] = Math.round(performance.now() - t0);
    } catch (e) { report(`create ${key}`, e); }
    progress(0.6 + (loaded.findIndex((l) => l[0] === key) / loaded.length) * 0.3);
    // all lights exist now: the graphics driver builds the world's shaders while we sculpt the two of them
    if (key === 'pickups' || key === 'hero' || key === 'bossModel') warmup();
    if (key === 'post') G.post.compile?.(like);
    await new Promise((r) => setTimeout(r));
  }
  // models that nobody parented yet
  for (const key of ['hero', 'bossModel']) {
    const root = G[key]?.root;
    if (root && !root.parent) G.scene.add(root);
  }
}

// ---------------------------------------------------------------- game states
function setState(to) {
  const from = G.state;
  G.state = to;
  G.stateTime = 0;
  G.emit('state', { from, to });
}
G.setState = setState;

function freshStats() {
  return { time: 0, hitsTaken: 0, teethLost: 0, teethRecovered: 0, teethCollected: 0, coins: 0, parries: 0, perfectDodges: 0, heals: 0, silver: 0, ripostes: 0, damage: 0 };
}
G.stats = freshStats();

function resetWorld() {
  hitstopLeft = slowLeft = 0;
  G.stats = freshStats();
  for (const key of ['pickups', 'fx', 'arena', 'player', 'boss', 'hero', 'bossModel', 'director', 'cam', 'post', 'sfx', 'music']) {
    try { G[key]?.reset?.(); } catch (e) { report(`reset ${key}`, e); }
  }
}

G.startFight = ({ practice = false, intro = true } = {}) => {
  G.practice = !!practice;
  G.paused = false;
  G.attempts = 1;
  resetWorld();
  if (intro) setState('intro');
  else beginFight();
};
function beginFight() {
  setState('fight');
  G.emit('fight:begin', {});
}
G.skipIntro = () => { if (G.state === 'intro') beginFight(); };
G.restart = () => {           // straight back into the fight, no intro
  G.attempts++;
  G.paused = false;
  resetWorld();
  // she always pays: every death leaves a coin on the pillow, so the third try starts with a Silver Strike in hand
  const paid = G.practice ? 0 : Math.min(3, G.attempts - 1);
  if (paid && G.player) G.player.coins = paid;
  beginFight();
  if (paid) G.emit('fight:paid', { coins: paid });
};
G.toTitle = () => {
  G.paused = false;
  resetWorld();
  setState('title');
};
G.setPaused = (b) => {
  if (b && G.state !== 'fight' && G.state !== 'intro') return;
  if (G.paused === b) return;
  G.paused = b;
  G.emit('pause', { on: b });
};

G.on('ui:start', (d) => G.startFight(d));
G.on('ui:pause', () => G.setPaused(true));
G.on('ui:resume', () => G.setPaused(false));
G.on('ui:retry', () => G.restart());
G.on('ui:quit', () => G.toTitle());
G.on('ui:skip', () => G.skipIntro());
G.on('ui:setting', ({ key, value }) => {
  if (key) G.settings[key] = value;
  try { localStorage.setItem('milkteeth.settings', JSON.stringify(G.settings)); } catch { /* private mode */ }
  if (key === 'quality') G.post?.setQuality?.(value);      // post.js keeps slow machines smooth
});

G.on('player:death', () => { if (G.state === 'fight') setState('dead'); });
G.on('boss:death', () => { if (G.state === 'fight') setState('victory'); });

// the fight's ledger, for the end screen
const count = (name, key, by = () => 1) => G.on(name, (d) => { if (G.state === 'fight') G.stats[key] += by(d) || 0; });
count('player:hit', 'hitsTaken');
count('player:hit', 'teethLost', (d) => d.dmg);
count('tooth:recovered', 'teethRecovered');
count('tooth:collected', 'teethCollected');
count('coin:gain', 'coins');
count('player:parry', 'parries');
count('player:perfectDodge', 'perfectDodges');
count('player:heal', 'heals');
count('player:silver', 'silver');
count('boss:riposte', 'ripostes');
count('boss:hit', 'damage', (d) => d.dmg);

addEventListener('blur', () => { if (!query.has('fight') && !query.has('practice') && G.state === 'fight') G.setPaused(true); });

// ---------------------------------------------------------------- the loop
let last = performance.now();
function safe(key, fn, ...args) {
  const m = G[key];
  if (!m || !m[fn]) return;
  try { m[fn](...args); } catch (e) { report(`${fn} ${key}`, e); }
}
function step(raw) {
  G.rawDt = raw;
  safe('input', 'update', raw);

  let scale = 1;
  if (hitstopLeft > 0) { hitstopLeft -= raw; scale = 0.03; }
  else if (slowLeft > 0) { slowLeft -= raw; slowEase = slowScale; scale = slowScale; }
  else if (slowEase > 0) { slowEase = Math.min(1, slowEase + raw * 5); scale = slowEase; if (slowEase >= 1) slowEase = 0; }
  G.timeScale = scale;
  const dt = G.paused ? 0 : raw * scale;
  G.dt = dt;

  if (!G.paused) {
    G.time += dt;
    G.stateTime += raw;
    if (G.state === 'fight') G.stats.time += raw;
    for (const key of UPDATE_ORDER) safe(key, 'update', dt, raw);
    if (G.state === 'intro' && G.stateTime >= G.introLength) beginFight();
  }
  for (const key of ALWAYS_ORDER) safe(key, 'update', key === 'post' ? dt : raw, raw);
  safe('input', 'endFrame');
}
function render(dt) {
  renderer.info.reset();
  if (G.post?.render) {
    try { G.post.render(dt); return; } catch (e) { report('render post', e); }
  }
  renderer.render(G.scene, G.camera);
}
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  last = now;
  const raw = Math.min(Math.max(real, 0.0005), 1 / 18);
  for (let i = G.turbo || 1; i > 0; i--) { G.preStep?.(raw); step(raw); }   // turbo and preStep are for tests
  render(G.dt);
}
G.step = step;

// ---------------------------------------------------------------- go
await load();
resize();
resetWorld();
const warm = performance.now();
try {
  // compile every shader and upload every texture before anyone can see a hitch
  const hidden = [];
  G.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  await warmup(true);
  G.loadTimes.compile = Math.round(performance.now() - warm);
  render(0.016);
  for (const o of hidden) o.visible = false;
  render(0.016);
} catch (e) { report('warmup', e); }
G.loadTimes.warmup = Math.round(performance.now() - warm);
progress(1);

if (query.get('phase')) G.startPhase = Number(query.get('phase'));
if (query.has('practice')) G.startFight({ practice: true, intro: query.has('intro') });
else if (query.has('fight')) G.startFight({ practice: false, intro: query.has('intro') });
else setState('title');

last = performance.now();
requestAnimationFrame(frame);
setTimeout(() => {
  document.getElementById('boot')?.classList.add('gone');
  window.ready = true;
}, 60);
