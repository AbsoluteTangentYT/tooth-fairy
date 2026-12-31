// Boot, the loop, and the states of the game. Every other file gets the one `game` object from here.
import * as THREE from 'three';
import { bus } from './core/bus.js';
import { mulberry, clamp } from './core/math.js';
import { settings } from './core/settings.js';
import { createCombat } from './game/combat.js';
import { createTeeth } from './game/teeth.js';
import { createRot } from './game/rot.js';
import { prepareBakes } from './world/bake.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');

const game = {
  THREE, params, canvas, settings,
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 400),
  renderer: null,
  events: bus,
  state: 'loading',
  paused: false,
  practice: params.has('practice'),
  night: 1,           // every morning he has seen makes the next night harder, up to the fourth
  time: 0,            // scaled seconds of this fight
  now: 0,             // real seconds since boot
  rng: mulberry(20260 + (Date.now() % 100000)),
  // kept from one try to the next
  memory: { deaths: 0, credit: 0, fights: 0, wins: 0, killedBy: {}, lastKiller: null, lastDeathPos: null, bestBossHp: 1, reachedPhase2: false, ending: null },
  stats: freshStats(),
};
window.game = game;
game.rot = createRot(game);

function freshStats() {
  return { time: 0, hits: 0, parries: 0, dodges: 0, baits: 0, teethLost: 0, teethBack: 0, stolen: 0, rolls: 0, ripostes: 0, coinsSpent: 0, rotten: 0, poisoned: 0, cut: 0, clashes: 0 };
}

// ------------------------------------------------------------------ time

let stopLeft = 0, slowLeft = 0, slowScale = 1;
let refill = false;                          // practice: new teeth are on their way
game.hitstop = (sec) => { stopLeft = Math.max(stopLeft, sec); };
game.slowmo = (scale, sec) => { slowScale = scale; slowLeft = Math.max(slowLeft, sec); };
game.shake = (amount, sec = 0.25) => { game.cam?.shake(amount * (settings.shake ?? 1), sec); };

function timeScale(rdt) {
  if (stopLeft > 0) { stopLeft -= rdt; return 0.02; }
  if (slowLeft > 0) { slowLeft -= rdt; return slowScale; }
  return 1;
}

// ------------------------------------------------------------------ states

// a wrong note must never stop a scene from changing
const music = (name) => guard('audio', () => game.audio.music(name));

const later = [];
game.after = (sec, fn) => { later.push({ t: sec, fn }); };

function setState(to) {
  const from = game.state;
  if (from === to) return;
  game.state = to;
  bus.emit('state', { from, to });
}
game.setState = setState;

function resetAll() {
  later.length = 0;
  stopLeft = slowLeft = 0;
  refill = false;
  game.time = 0;
  game.stats = freshStats();
  for (const k of ['rot', 'combat', 'teeth', 'world', 'fx', 'player', 'boss', 'cam', 'audio']) {
    try { game[k].reset(); } catch (e) { console.error(`[${k}] reset failed`, e); }
  }
}

// From the title, or again after a death. The long entrance is only for the first time.
game.start = ({ practice = false, skipIntro = false, phase = 1 } = {}) => {
  game.practice = practice;
  game.startPhase = phase;
  game.night = practice ? 1 : Math.min(4, game.memory.wins + 1);
  game.paused = false;
  resetAll();
  game.memory.fights++;
  // she pays for the teeth of a sleeping knight too: every try after a death starts with one coin more
  if (game.memory.credit) game.player.addCoin(Math.min(3, game.memory.credit));
  const first = !skipIntro && !game.memory.seenIntro;
  if (phase === 2) game.boss.debug.phase2();
  if (first) {
    setState('intro');
    game.ui.show('intro');
    game.fx.mood('intro', 0);
    music('intro');
    game.player.begin({ first: true });
    game.boss.begin({ first: true });
  } else {
    game.player.begin({ first: false });
    game.boss.begin({ first: false, phase });
    game.fight();
  }
};

// Control is handed to the player.
game.fight = () => {
  if (game.state === 'fight') return;
  game.memory.seenIntro = true;
  setState('fight');
  game.ui.show('hud');
  const p = game.boss.phase || 1;
  game.fx.mood('phase' + p, 1.2);
  music('phase' + p);
  bus.emit('fight:start', { practice: game.practice, tries: game.memory.fights });
};

game.retry = () => game.start({ practice: game.practice, skipIntro: true, phase: game.practice ? game.startPhase || 1 : 1 });

game.toTitle = () => {
  game.paused = false;
  resetAll();
  setState('title');
  game.memory.seenIntro = false;
  game.fx.mood('menu', 0);
  music('title');
  game.boss.pose('title');
  game.player.pose('title');
  game.ui.show('title');
};

game.pause = () => {
  if (game.paused || !(game.state === 'fight' || game.state === 'intro')) return;
  game.paused = true;
  bus.emit('pause', { on: true });
  game.ui.show('pause');
};
game.resume = () => {
  if (!game.paused) return;
  game.paused = false;
  bus.emit('pause', { on: false });
  game.ui.show(game.state === 'intro' ? 'intro' : 'hud');
};

game.playerDied = (hit) => {
  if (game.state !== 'fight') return;
  const m = game.memory, name = hit?.name || 'unknown';
  m.deaths++;
  m.credit++;
  m.killedBy[name] = (m.killedBy[name] || 0) + 1;
  m.lastKiller = name;
  m.lastDeathPos = game.player.pos.clone();
  m.bestBossHp = Math.min(m.bestBossHp, bossLeft());
  setState('dead');
  game.slowmo(0.25, 0.9);
  game.fx.mood('death', 1.4);
  music('death');
  bus.emit('player:death', { pos: game.player.pos, hit, name, bossLeft: bossLeft(), deaths: m.deaths });
  game.world.addGrave(game.player.pos.x, game.player.pos.z);
  game.ui.show('death');
};

// How much of the whole fight is left, 0..1, both phases.
function bossLeft() {
  const b = game.boss;
  return clamp(b.totalLeft ?? (b.hp || 0) / (b.maxHp || 1), 0, 1);
}
game.bossLeft = bossLeft;

// Practice: the last tooth can not be lost. She puts them all back and goes on.
game.practiceSaved = () => {
  if (refill) return;
  refill = true;
  game.after(1.1, () => {
    refill = false;
    game.player.heal(100);
    game.teeth.renew();
    bus.emit('practice:refill', { pos: game.player.pos });
  });
};

bus.on('player:roll', () => { game.stats.rolls++; });
bus.on('player:riposte', () => { game.stats.ripostes++; });
bus.on('coin:spend', () => { game.stats.coinsSpent++; });
bus.on('boss:gag', () => { game.stats.poisoned++; });
bus.on('boss:ready', () => { if (game.state === 'intro') game.fight(); });
bus.on('boss:death', ({ paid }) => {
  if (game.state !== 'fight') return;
  if (!game.practice) {
    game.memory.wins++;
    game.memory.ending = paid ? 'paid' : 'struck';     // she has not forgotten it the next night
  }
  game.memory.credit = 0;
  setState('victory');
  game.fx.mood('victory', 3);
  music('victory');
  game.ui.show('victory');
});
bus.on('boss:phase', ({ phase }) => {
  if (phase === 2) game.memory.reachedPhase2 = true;
  if (game.state !== 'fight') return;
  game.fx.mood('phase' + phase, 3);
  music('phase' + phase);
});

const curtain = document.getElementById('boot');
// The graphics driver took the picture away. When it is back everything has to be painted anew.
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); game.pause(); curtain.dataset.error = 'The picture is gone for a moment...'; curtain.classList.remove('gone'); });
canvas.addEventListener('webglcontextrestored', () => location.reload());

document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); });

// ------------------------------------------------------------------ boot

async function make(path, factory) {
  const m = await import(path);
  return m[factory](game);
}

// A computer without sound still gets the game: everything asked of this does nothing.
const silence = () => new Proxy({ beat: () => null }, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) });

async function boot() {
  const bar = document.getElementById('bootbar');
  const step = (k) => { if (bar) bar.style.transform = `scaleX(${k})`; };
  game.input = await make('./core/input.js', 'createInput');
  game.fx = await make('./fx/fx.js', 'createFX');
  game.renderer = game.fx.renderer;
  const bakes = prepareBakes(game.renderer);
  step(0.2);
  try { game.audio = await make('./audio/audio.js', 'createAudio'); }
  catch (e) { console.error('[audio] the game goes on without sound:', e); game.audio = silence(); }
  step(0.3);
  await bakes;
  game.world = await make('./world/world.js', 'createWorld');
  step(0.55);
  game.combat = createCombat(game);
  game.teeth = createTeeth(game);
  game.player = await make('./player/player.js', 'createPlayer');
  step(0.7);
  game.boss = await make('./boss/boss.js', 'createBoss');
  step(0.85);
  game.cam = await make('./core/camera.js', 'createCamera');
  game.ui = await make('./ui/ui.js', 'createUI');
  step(0.95);
  resize();
  addEventListener('resize', resize);
  try { await game.fx.warmup(); } catch (e) { console.error('[fx] warmup', e); }
  step(1);
  curtain.classList.add('gone');
  document.body.classList.add('ready');

  if (params.has('fight') || params.has('skip')) {
    game.input.setContext('game');
    game.start({ practice: params.has('practice'), skipIntro: true, phase: +(params.get('phase') || 1) });
  } else game.toTitle();
  if (params.has('bot')) {
    const { createBot } = await import('../notes/bot.js');
    game.bot = createBot(game);
  }
  window.ready = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

function resize() {
  game.camera.aspect = innerWidth / innerHeight;
  game.camera.updateProjectionMatrix();
  game.fx.resize(innerWidth, innerHeight);
  game.ui.resize(innerWidth, innerHeight);
}

// ------------------------------------------------------------------ the loop

const broken = new Map();
function guard(name, fn) {
  // one part that throws must not take the rest of the game down with it
  try { fn(); } catch (e) {
    const n = (broken.get(name) || 0) + 1;
    broken.set(name, n);
    if (n < 4) console.error(`[${name}] update failed`, e);
  }
}

let last = 0;
game.fps = 60;
game.speed = +(params.get('speed') || 1);     // tests only: that many steps of the fight per picture

function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  const rdt = clamp(raw, 0.0005, 0.05);
  game.fps += (1 / Math.max(raw, 0.001) - game.fps) * 0.05;
  if (game.speed === 1) tick(rdt);
  else for (let i = 0; i < game.speed; i++) tick(1 / 60);
  draw(rdt);
}

function tick(rdt) {
  game.now += rdt;
  guard('input', () => game.input.update(rdt));
  if (game.paused) { game.dt = 0; return; }
  if (game.bot) guard('bot', () => game.bot.update(rdt));
  const dt = game.dt = rdt * timeScale(rdt);
  game.time += dt;
  if (game.state === 'fight') game.stats.time += rdt;
  for (let i = later.length - 1; i >= 0; i--) {
    if ((later[i].t -= dt) <= 0) { const { fn } = later.splice(i, 1)[0]; guard('timer', fn); }
  }
  guard('rot', () => game.rot.update(dt));
  guard('player', () => game.player.update(dt, rdt));
  guard('boss', () => game.boss.update(dt, rdt));
  guard('combat', () => game.combat.update(dt));
  guard('teeth', () => game.teeth.update(dt));
  guard('world', () => game.world.update(dt, game.time, { focus: game.player.pos, camera: game.camera }));
  guard('cam', () => game.cam.update(dt, rdt));
}

function draw(rdt) {
  guard('fx', () => game.fx.update(game.dt, game.paused ? 0 : rdt));
  guard('audio', () => game.audio.update(rdt, game.camera, game.state));
  guard('ui', () => game.ui.update(rdt));
  guard('render', () => game.fx.render(rdt));
}

boot().catch((e) => {
  console.error('[boot]', e);
  curtain.dataset.error = 'The game could not start: ' + (e?.message || e);
});
