// The Sleepless Knight: everything between a button and a blow.
// Reads input, runs the move table (moves.js), moves the body, answers hits. The rig only shows it.
//
// The three promises this file keeps:
//   1. a button is never lost: presses wait in a short buffer and fire on the first frame they can
//   2. the knight does what the stick says: every move re-aims while it winds up
//   3. good timing is answered at once: parry, perfect dodge and counter all bend time

import * as THREE from 'three';
import { MOVES, STAMINA, RUN, WALK, SPRINT } from './moves.js';
import { clamp, lerp, damp, smooth, angleDiff } from '../core/math.js';

const BITE = .42;             // seconds her fingers can be bitten before they pull
const BUFFER = { light: .30, heavy: .28, dodge: .34, guard: .22, bait: .25, coin: .30 };
const ATTACKS = new Set(['light1', 'light2', 'light3', 'heavy', 'coin', 'rollAttack', 'sprintAttack', 'counter', 'answer', 'execute']);
const STATE_OF = {
  dodge: 'roll', slide: 'roll', backstep: 'roll', poise: 'roll', turned: 'hurt', heavyCharge: 'charge', coin: 'art', execute: 'riposte', parry: 'parry', parryHit: 'parry',
  guard: 'guard', guardHit: 'guard', guardBreak: 'hurt', hurt: 'hurt', knock: 'down', held: 'held', bait: 'bait', death: 'dead',
  intro: 'cinematic', victory: 'cinematic',
};
const START = new THREE.Vector3(-2.6, 0, 13.84), START_YAW = Math.atan2(2.6, -20.84);     // on the line moon, her, you
const DAWN = Math.PI - .124;                       // where the moon goes down and the sun comes up
const COUNTER_TIME = 1.1;     // seconds a parry or a perfect dodge keeps the counter ready
const SILVER = 0xcfe4ff, GOLD = 0xffe2a8;

// a blow turned in the first moment, in the middle of the window, or with the last of it
const GRADES = {
  clean: { clip: 'parryClean', step: .75, stamina: 32, counter: 1.4, power: 1.3, stop: .16, slow: [.24, .42], shake: .3, kick: 3.4, flash: .25, jolt: 1.2, rumble: [1, 1, .22], cam: { into: 1.15, side: .5, rise: -.18, roll: .05, hold: .3, back: 5 } },
  plain: { clip: 'parryHit', step: -.7, stamina: 22, counter: COUNTER_TIME, power: 1.2, stop: .12, slow: [.35, .28], shake: .38, kick: -2.6, flash: .8, jolt: -2, rumble: [.9, .9, .16], cam: { into: .35, side: .12, roll: .012, hold: .14 } },
  late: { clip: 'parryLate', step: -1.7, stamina: 10, counter: .7, power: .7, stop: .06, slow: null, shake: .55, kick: 1.8, flash: .35, jolt: -4, rumble: [.7, .3, .12], cam: { into: -.55, side: .1, rise: .06, roll: .045, hold: .07, back: 8 } },
};

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

export async function createPlayer(game) {
  const { scene, events } = game;
  const model = await loadKnight(game);
  scene.add(model.root);
  const eyes = new THREE.Vector3();        // what the knight looks at

  const pos = new THREE.Vector3().copy(START);
  const vel = new THREE.Vector3();
  const push = new THREE.Vector3();        // shoves from hits and wind, fades by itself
  const weapon = { base: new THREE.Vector3(), tip: new THREE.Vector3() };
  const wish = { x: 0, z: 0, mag: 0, yaw: 0 };   // where the stick points, in the world
  const buffer = { a: null, left: 0 };

  let yaw = START_YAW, move = null, def = null, t = 0, seq = 0;
  let swingId = 0, swung = false, swung2 = false, stepScale = 1, moveYaw = 0, hopY = 0, landed = false, high = 0, fall = 0, calm = 0;
  let regenWait = 0, charge = 0, chargeFull = false, holdHeavy = false;
  let grace = 0, counter = 0, catchTime = .2, parryTired = 0, sprinting = false, sprintLock = false, tired = 0;
  let combo = 0, comboNext = null, comboLeft = 0, sinceRoll = 9, sinceRun = 9, stride = 0, foot = 0, holdPoint = null, holdTime = 0;
  let trail = null, sleeping = false, lastState = '', turnRate = 0, aimAtHer = false, paying = false;
  let opening = false;                     // the last parry was a clean one: the counter is another
  let biteAt = 0, hammered = 0;            // in her fist
  let met = -1, fine = -1;                 // the last roll a blow has met, and the last one that was perfect

  const p = {
    pos, vel, weapon, model,
    yaw, hp: 100, maxHp: 100, stamina: STAMINA.max, coins: 0, maxCoins: 3, alive: true,
    radius: .45, height: 1.8, state: 'idle', move: null, moveTime: 0, charge: 0, struggle: 0, bit: false, locked: false, grade: '',
    get invulnerable() { return isInvulnerable(); },
    get parrying() { return move === 'parry' && t <= catchTime; },
    get guarding() { return move === 'guard' || move === 'guardHit' || (move === 'parry' && t > .04); },
    get counterReady() { return counter > 0; },
    get chargeFull() { return chargeFull; },
    get attacking() { return ATTACKS.has(move); },
    get swinging() { return !!def?.active && t >= def.active[0] && t <= def.active[1]; },
    get recovering() { return !!def?.active && t > def.active[1]; },
    get facing() { return v3.set(Math.sin(yaw), 0, Math.cos(yaw)); },
    update, reset, takeHit, heal, addCoin, hold, release, shove, sleep, wake, triumph, spendStamina, face, place,
    begin() {}, pose() {},                 // the knight reads game.state by itself, see watchState
  };

  // ------------------------------------------------------------------ helpers

  const boss = () => (game.boss && game.boss.alive !== false && game.boss.pos ? game.boss : null);
  // hers is the stage while the mask comes off, and when she takes her coin
  const watching = () => game.cam?.mode === 'unmask' || game.cam?.mode === 'last';
  const controlled = () => (game.state === 'fight' || game.state === undefined) && !watching();
  const ground = (x, z) => game.world?.groundY?.(x, z) ?? game.world?.heightAt?.(x, z) ?? 0;
  const say = (name, data = {}) => events?.emit(name, data);
  const fx = (name, ...a) => game.fx?.[name]?.(...a);
  const at = (h = 1, f = 0) => new THREE.Vector3(pos.x + Math.sin(yaw) * f, pos.y + h, pos.z + Math.cos(yaw) * f);

  function isInvulnerable() {
    if (!p.alive || grace > 0 || !!holdPoint) return true;
    if ((game.state && game.state !== 'fight') || watching()) return true;
    const i = def?.iframes;
    return !!i && t >= i[0] && t <= i[1];
  }

  function begin(name, opt = {}) {
    if (def?.active || trail) stopTrail();
    move = name;
    def = name ? MOVES[name] : null;
    t = 0; seq++; swung = swung2 = landed = paying = false; stepScale = 1; hopY = 0;
    moveYaw = opt.yaw ?? yaw;
    p.move = name; p.moveTime = 0;
    if (name) model.play(opt.clip ?? name, { fade: opt.fade ?? .07, speed: 1, dir: opt.dir });
    else model.play('loco', { fade: opt.fade ?? .16 });
  }

  function pay(cost) {
    p.stamina -= cost;
    regenWait = p.stamina <= 0 ? STAMINA.delayEmpty : STAMINA.delay;
    if (p.stamina < 0) p.stamina = 0;
  }
  // like every good souls game: you may act on your last drop, not on an empty bar
  function afford() {
    if (p.stamina > 1) return true;
    if (tired <= 0) { say('player:nostamina'); tired = .5; }
    return false;
  }
  function spendStamina(n) { pay(n); }

  // the direction a swing should go: her if she is meant, the stick otherwise
  function aim(freedom = 1.15) {
    const b = boss();
    aimAtHer = false;
    if (b) {
      const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z, d = Math.hypot(dx, dz), her = Math.atan2(dx, dz);
      if (p.locked) { aimAtHer = true; return her; }
      const want = wish.mag > .3 ? wish.yaw : yaw;
      if (d < 7.5 && Math.abs(angleDiff(want, her)) < freedom) { aimAtHer = true; return her; }
    }
    return wish.mag > .3 ? wish.yaw : yaw;
  }

  // lunges reach for her and stop short of standing inside her
  function fitStep(d) {
    const b = boss();
    if (!b || !d.step || !aimAtHer) return 1;
    const gap = Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) - (b.radius ?? 1.1) - .95;
    return clamp(gap, .1, d.step[2] * 1.4) / d.step[2];
  }

  // ------------------------------------------------------------------ input

  function readInput(rdt) {
    const input = game.input;
    if (!input) { wish.mag = 0; return; }
    const m = input.move, camYaw = game.cam?.yaw ?? Math.PI;
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    wish.x = s * m.y - c * m.x;
    wish.z = c * m.y + s * m.x;
    wish.mag = Math.min(1, Math.hypot(wish.x, wish.z));
    if (wish.mag > .05) wish.yaw = Math.atan2(wish.x, wish.z); else wish.mag = 0;

    calm -= rdt; buffer.left -= rdt;
    if (buffer.left <= 0) buffer.a = null;
    for (const a in BUFFER) if (input.pressed(a)) { buffer.a = a; buffer.left = BUFFER[a]; }
    if (input.pressed('lock')) game.cam?.toggleLock?.();
    p.locked = !!game.cam?.locked;
  }

  const take = (a) => { if (buffer.a !== a) return false; buffer.a = null; return true; };
  const can = (kind) => !def || (def.cancel && t >= (def.cancel[kind] ?? def.dur));

  // the first thing in the buffer that may happen now, happens
  function act() {
    const a = buffer.a;
    if (!a || !p.alive || holdPoint) return;
    if (calm > 0 && a !== 'dodge') { buffer.a = null; return; }      // she has gone down: nobody answers her question by hammering on

    if (a === 'dodge') {
      if ((can('dodge') || charging()) && take(a) && afford()) dodge();
      return;
    }
    if (a === 'guard') {
      if ((can(def?.cancel?.parry !== undefined ? 'parry' : 'dodge') || charging() || move === 'guard') && take(a) && afford()) parry();
      return;
    }
    if (!(can('attack') || move === 'guard' || (low() && t > .30))) return;
    if (a === 'light') {
      if (canExecute()) { take(a); return execute(); }
      if (take(a) && afford()) light();
    } else if (a === 'heavy') {
      if (canExecute()) { take(a); return execute(); }
      if (take(a) && afford()) { charge = 0; chargeFull = false; holdHeavy = true; begin('heavyCharge', { fade: .1 }); say('player:charge', { pos: at() }); }
    } else if (a === 'coin') {
      if (!take(a)) return;
      if (p.coins <= 0) say('player:nocoin');
      else if (canPay()) { begin('bait'); paying = true; aimAtHer = true; moveYaw = Math.atan2(game.boss.pos.x - pos.x, game.boss.pos.z - pos.z); }
      else coinArt();
    } else if (a === 'bait') {
      if (!take(a)) return;
      if (p.hp > 10) { begin('bait'); moveYaw = wish.mag > .3 ? wish.yaw : aim(); say('player:baitstart', { pos: at() }); }
      else say('player:lasttooth');
    }
  }

  const charging = () => move === 'heavyCharge';
  const low = () => move === 'dodge' || move === 'slide';
  const evading = () => low() || move === 'backstep';

  function canExecute() {
    const b = boss();
    if (!b || b.executable !== true) return false;
    const d = Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z);
    return d < (b.radius ?? 1.1) + 3.2;
  }

  // she kneels, beaten, and asks who will pay for hers: a coin instead of the blade
  function canPay() {
    const b = game.boss;
    return b?.state === 'beaten' && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < 6;
  }

  // ------------------------------------------------------------------ moves

  function dodge() {
    if (wish.mag > .25) {
      yaw = wish.yaw;                       // the roll is the one move that turns at once
      const name = sinceRun < .3 ? 'slide' : 'dodge';
      sprinting = false;
      begin(name, { fade: .04 });
      pay(MOVES[name].cost);
      if (name === 'slide') { const b = boss(); under = !!b; if (b) entry.copy(pos).sub(b.pos); game.cam?.accent?.({ into: .35, rise: -.6, hold: .34, back: 5 }); }
    } else {
      if (p.locked) { const b = boss(); if (b) yaw = Math.atan2(b.pos.x - pos.x, b.pos.z - pos.z); }
      begin('backstep', { fade: .04 });
      pay(MOVES.backstep.cost);
    }
    sinceRoll = 0; combo = 0; comboNext = null; charge = 0;
    say('player:roll', { pos: at(.1), kind: move });
    fx('burst', 'dust', at(.05), { power: .7 });
    game.world?.press?.(pos.x, pos.z, .7, .1);
  }

  function light() {
    let name;
    if (counter > 0) { name = opening ? 'answer' : 'counter'; counter = 0; }
    else if (sprinting || (sprintLock && Math.hypot(vel.x, vel.z) > RUN + .8)) name = 'sprintAttack';
    else if (evading() || sinceRoll < .22) name = 'rollAttack';
    else name = (ATTACKS.has(move) || comboLeft > 0) && comboNext ? comboNext : 'light1';
    attack(name);
  }

  function attack(name) {
    const d = MOVES[name], to = aim(name === 'counter' || name === 'answer' ? 3.2 : 1.15);
    begin(name, { yaw: to, fade: name === 'light1' ? .06 : .08 });
    stepScale = fitStep(d);
    pay(d.cost);
    sprinting = false; sprintLock = false;
    swingId++;
    combo++; comboNext = d.next || null;
    say('player:attack', { kind: name, n: combo, pos: at() });
  }

  function coinArt() {
    p.coins--;
    say('coin:spend', { pos: at(1.4), left: p.coins });
    fx('burst', 'coin', at(1.5, .4), { power: 1 });
    attack('coin');
  }

  function execute() {
    aimAtHer = true;
    attack('execute');
    say('player:riposte', { pos: at() });
  }

  function parry() {
    // hammering the button shrinks the window: 0.20, 0.13, 0.08
    catchTime = parryTired > 1.2 ? .08 : parryTired > .55 ? .13 : MOVES.parry.catch[1];
    parryTired = Math.min(parryTired + .7, 1.6);
    const b = boss();
    if (b && (p.locked || Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < 8)) moveYaw = Math.atan2(b.pos.x - pos.x, b.pos.z - pos.z);
    const y = moveYaw;
    begin('parry', { yaw: y, fade: .03 });
    pay(MOVES.parry.cost);
    say('player:guard', { pos: at(1.2, .4) });
  }

  // ------------------------------------------------------------------ being hit

  // hit = { damage, kind, dir (push), pos, unblockable, parryable, knock, teeth }
  function takeHit(hit) {
    if (holdPoint && p.alive && hit.kind === 'pull') return pulled(hit);
    if (!p.alive || holdPoint || (game.state && game.state !== 'fight')) return 'miss';
    if (isInvulnerable()) {
      if (evading() && t <= def.perfect) perfectDodge(hit);
      else if (evading() && met !== seq && t >= def.close) graze(hit);
      met = seq;
      return 'miss';
    }
    const from = v1.copy(hit.dir ?? v2.set(Math.sin(yaw), 0, Math.cos(yaw)).negate()).setY(0);
    if (from.lengthSq() < 1e-4) from.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    from.normalize();
    // a sweep crosses you sideways, so ask where SHE is, not where the blade is going
    const b = boss(), src = hit.source ?? b?.pos;
    const facing = src ? Math.cos(angleDiff(yaw, Math.atan2(src.x - pos.x, src.z - pos.z))) : 1;

    if (p.parrying && hit.parryable !== false && !hit.unblockable && facing > -.25) return parried(hit);
    if (p.guarding && !hit.unblockable && facing > -.1) return blocked(hit, from);
    return hurt(hit, from);
  }

  function parried(hit) {
    // how early the blade was there decides who moves whom
    const late = t > Math.min(MOVES.parry.late, catchTime * .75), clean = t <= MOVES.parry.clean;
    const g = GRADES[p.grade = clean ? 'clean' : late ? 'late' : 'plain'];
    begin('parryHit', { fade: .02, clip: g.clip });
    push.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(g.step * 4);
    p.stamina = Math.min(STAMINA.max, p.stamina + g.stamina);
    counter = g.counter; parryTired = 0; opening = clean;
    const at_ = hit.pos?.clone?.() ?? at(1.3, .7);
    say('player:parry', { pos: at_, hit, grade: p.grade });
    fx('burst', 'parry', at_, { dir: p.facing.clone(), power: g.power });
    fx('light', at_, 0xfff2d0, clean ? 26 : 42 * g.power, .2);
    fx('punch', .46 * g.power, at_); fx('shock', at_, .58 * g.power);
    game.hitstop?.(g.stop); if (g.slow) game.slowmo?.(...g.slow); game.shake?.(g.shake, .3);
    game.cam?.kick?.(g.kick);
    const a = across(hit.dir);
    game.cam?.accent?.({ ...g.cam, side: g.cam.side * a, roll: g.cam.roll * a });
    game.input?.rumble?.(...g.rumble);
    model.flash?.(0xfff4d8, g.flash); model.jolt?.(late ? -a * 1.6 : 0, .3, g.jolt);
    return 'parried';
  }

  // which way a blow goes through the picture: 1 to the right, -1 to the left
  function across(dir) {
    const y = game.cam?.yaw ?? yaw;
    return dir && dir.z * Math.sin(y) - dir.x * Math.cos(y) < 0 ? -1 : 1;
  }

  // rolled too soon: the blade only just goes past. No harm and no reward, but he feels the wind of it
  function graze(hit) {
    const d = hit.dir ? hit.dir.clone().setY(0).normalize() : p.facing.clone().negate();
    say('player:graze', { pos: at(1), dir: d, hit });
    jolt(d, 3.2, .5);
    if (low()) yaw += (Math.random() < .5 ? -1 : 1) * .16;                 // it spoils his line
    game.cam?.push?.(d, .5); game.cam?.accent?.({ into: -.3, roll: .035 * across(d), hold: .05, back: 9 });
    game.shake?.(.22, .2); game.input?.rumble?.(.45, .1, .09);
  }

  function blocked(hit, from) {
    const drain = 10 + (hit.damage ?? 10) * 1.15;
    p.stamina -= drain; regenWait = STAMINA.delay + .25;
    const at_ = hit.pos?.clone?.() ?? at(1.2, .6);
    fx('burst', 'block', at_, { dir: from.clone().negate(), power: 1 });
    say('player:block', { pos: at_, hit });
    game.hitstop?.(.05); game.shake?.(.26, .22); game.input?.rumble?.(.5, .3, .12);
    if (p.stamina <= 0) {
      p.stamina = 0; regenWait = STAMINA.delayEmpty;
      begin('guardBreak', { fade: .04 });
      push.copy(from).multiplyScalar(MOVES.guardBreak.back * 4);
      say('player:guardbreak', { pos: at_ });
      game.shake?.(.5, .35);
    } else {
      begin('guardHit', { fade: .03 });
      push.copy(from).multiplyScalar(MOVES.guardHit.back * 4.4);
      jolt(from, 2.2);
    }
    return 'blocked';
  }

  function hurt(hit, from) {
    const dmg = hit.damage ?? 10;
    // a coin strike cannot be knocked out of your hands, it only hurts
    const armour = def?.armour && move !== 'execute' && dmg < 30 && hit.kind !== 'grab';
    p.hp = Math.max(game.practice ? 5 : 0, p.hp - dmg);
    combo = 0; comboNext = null; charge = 0; counter = 0; sprinting = sprintLock = false;
    grace = .5;
    const at_ = hit.pos?.clone?.() ?? at(1.2);
    hit.pos ??= at_;
    say('player:hurt', { hit, hp: p.hp, pos: at_ });
    fx('burst', 'hitPlayer', at_, { dir: from.clone(), power: clamp(dmg / 20, .6, 1.6) });
    fx('hurt', clamp(dmg / 35, .3, 1));
    model.flash?.(0xffffff, .7);
    game.hitstop?.(dmg >= 25 ? .11 : .07); game.shake?.(clamp(.25 + dmg / 60, .3, .85), .45);
    game.input?.rumble?.(1, .7, dmg >= 25 ? .3 : .18);
    if (p.hp <= 0) { die(from); return 'dead'; }
    if (armour) return 'hit';
    if (hit.kind === 'grab') return 'hit';                    // the boss calls hold() next
    const big = hit.knock ?? (dmg >= 30 || hit.kind === 'slam' || hit.kind === 'buffet');
    if (big) yaw = Math.atan2(-from.x, -from.z);              // always thrown backwards, never like a doll sideways
    begin(big ? 'knock' : 'hurt', { fade: .03, dir: { x: from.x * Math.cos(yaw) - from.z * Math.sin(yaw), z: from.x * Math.sin(yaw) + from.z * Math.cos(yaw) } });
    grace = big ? 0 : .5;
    push.copy(from).multiplyScalar(def.back * (big ? 3.1 : 4.2));
    jolt(from, big ? 2.4 : 3.6, .6);
    return 'hit';
  }

  // the tooth comes out while you hang there
  function pulled(hit) {
    p.hp = Math.max(0, p.hp - (hit.damage ?? 20));
    const at_ = hit.pos?.clone?.() ?? at(1.5);
    hit.pos ??= at_;
    say('player:hurt', { hit, hp: p.hp, pos: at_ });
    fx('burst', 'hitPlayer', at_, { power: 1.3 }); fx('hurt', .8);
    model.flash?.(0xffffff, .8); model.jolt?.(0, .6, -.8);
    game.hitstop?.(.12); game.shake?.(.6, .4); game.input?.rumble?.(1, 1, .3);
    if (p.hp <= 0) { die(v1.set(-Math.sin(yaw), 0, -Math.cos(yaw))); return 'dead'; }
    return 'hit';
  }

  function die(from) {
    p.alive = false;
    if (holdPoint) { high = clamp(pos.y - ground(pos.x, pos.z), 0, 4); fall = 0; }
    holdPoint = null;
    begin('death', { fade: .06 });
    push.copy(from).multiplyScalar(4);
  }

  function perfectDodge(hit) {
    if (counter > .8) return;                                 // one blow, one reward
    counter = COUNTER_TIME; opening = false;
    p.stamina = Math.min(STAMINA.max, p.stamina + 25);
    fine = seq;
    say('player:perfect', { pos: at(1), hit });
    // down to the floor with him, the world leaning after the roll
    const a = across(vel);
    game.cam?.accent?.({ into: .8, rise: -.5, side: -.35 * a, roll: -.06 * a, hold: .3, back: 5 });
    game.cam?.kick?.(2.2);
    fx('burst', 'heal', at(.9), { power: .8, color: SILVER });
    fx('punch', .35, at(1));
    game.slowmo?.(.28, .34);
    game.input?.rumble?.(.2, .7, .12);
    model.flash?.(SILVER, .6);
  }

  // she has you. follow = Vector3 or Object3D in her fist, or true when she writes pos and yaw herself.
  // bite: the second her fingers close on a tooth. Just before it they can be bitten
  function hold(follow = true, { bite = 0 } = {}) {
    if (follow === false) return release();
    if (!p.alive) return;
    holdPoint = follow; holdTime = 0; p.struggle = 0; high = 0;
    p.bit = false; biteAt = bite; hammered = 0;
    vel.set(0, 0, 0); push.set(0, 0, 0);
    begin('held', { fade: .08 });
  }
  // let go: thrown the way of dir, as fast as dir is long
  function release(dir) {
    if (!holdPoint) return;
    holdPoint = null;
    if (!p.alive) return;
    high = clamp(pos.y - ground(pos.x, pos.z), 0, 4); fall = -1.5;
    const d = v1.copy(dir ?? v2.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(10)).setY(0);
    const speed = clamp(d.length(), 6, 17);
    if (d.lengthSq() < .01) d.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    d.normalize();
    yaw = Math.atan2(-d.x, -d.z);
    if (p.bit) { begin('poise', { fade: .12 }); push.copy(d).multiplyScalar(speed * 1.2); return; }     // he let himself drop, and lands on his feet
    begin('knock', { fade: .05 });
    push.copy(d).multiplyScalar(speed);
  }

  function shove(dir, metres) { push.x += dir.x * metres * 4.2; push.z += dir.z * metres * 4.2; model.gale?.(dir, metres); }

  // life is counted in halves of a tooth
  function heal(n) {
    if (!p.alive) return;
    p.hp = Math.min(p.maxHp, p.hp + n);
    model.flash?.(GOLD, .35);
  }
  function addCoin(n = 1) { p.coins = clamp(p.coins + n, 0, p.maxCoins); model.setCoins?.(p.coins); }

  // ------------------------------------------------------------------ every frame

  function update(dt, rdt = dt) {
    watchState();
    if (controlled()) readInput(rdt); else { wish.mag = 0; buffer.a = null; }
    if (dt > 0) step(dt);
    show(dt, rdt);
  }

  // the main loop decides what state the game is in, the knight follows
  function watchState() {
    const s = game.state;
    if (s === lastState) return;
    if (s === 'title') sleep();
    else if (s === 'intro') wake();
    else if (s === 'fight' && (sleeping || move === 'intro')) { sleeping = false; begin(null, { fade: .25 }); }
    lastState = s;
  }

  function step(dt) {
    t += dt;
    grace -= dt; counter -= dt; tired -= dt; comboLeft -= dt; sinceRoll += dt; sinceRun = sprinting ? 0 : sinceRun + dt; parryTired = Math.max(0, parryTired - dt);

    if (holdPoint) return held(dt);
    if (controlled()) act();

    if (move && !def) begin(null);
    if (def && t >= def.dur && move !== 'death' && move !== 'victory' && !sleeping) finish();
    if (move === 'heavyCharge') chargeUp(dt);
    if (move === 'parry' && t >= .24 && game.input?.held?.('guard') && controlled()) begin('guard', { fade: .06 });
    if (move === 'guard' && !(game.input?.held?.('guard') && controlled())) begin(null, { fade: .12 });
    // the button kept down through a blow, a roll or a cut: up goes the blade again, as a wall and no more than that
    if (!move && !buffer.a && p.alive && p.stamina > 5 && controlled() && game.input?.heldTime?.('guard') > .25) begin('guard', { fade: .1 });
    if (move === 'slide') sliding(dt);
    if (evading()) { if (t > def.cancel.move && wish.mag > .2 && !buffer.a) { sinceRoll = 0; finish(); } }
    else if (def?.cancel?.move && t > def.cancel.move && wish.mag > .3 && !buffer.a && p.alive) { if (ATTACKS.has(move)) comboLeft = .28; begin(null, { fade: .2 }); }

    // out of a perfect roll he does not scramble up, he rises facing her with the blade drawn back
    if (fine === seq && t >= (low() ? .41 : .28) && !buffer.a) {
      const v = low() ? 4.2 : -2.6;
      begin('poise', { fade: .1 }); sinceRoll = 0;
      push.x += Math.sin(yaw) * v; push.z += Math.cos(yaw) * v; moveYaw = aim(3.2);
    }

    travel(dt);
    if (move === 'victory') yaw += angleDiff(yaw, DAWN) * (1 - Math.exp(-3 * dt));
    swing();
    if (move === 'bait' && !swung && t >= def.release) letGo();
    stamina(dt);
    steps(dt);
    p.state = move ? (STATE_OF[move] ?? 'attack') : sprinting ? 'sprint' : wish.mag > .1 ? 'move' : 'idle';
    p.yaw = yaw; p.moveTime = t; p.charge = charge;
  }

  // the linen piles up before his heel. In on one side of her and out on the other: she has to look for him
  const entry = new THREE.Vector3();
  let under = false, furrow = 0;
  function sliding(dt) {
    furrow -= dt;
    if (furrow <= 0 && t < .5) { furrow = .05; game.world?.press?.(pos.x, pos.z, .55, .09); fx('burst', 'dust', at(.05, .5), { power: .45 }); }
    const b = boss();
    if (!under || !b) return;
    const x = pos.x - b.pos.x, z = pos.z - b.pos.z;
    if (x * entry.x + z * entry.z > -.5) return;
    under = false;
    if (Math.hypot(x, z) < 3.5 && b.pos.y < 1.5) say('player:under', { pos: at(1) });
  }

  function finish() {
    if (ATTACKS.has(move)) comboLeft = .34;
    begin(null, { fade: .18 });
  }

  function chargeUp(dt) {
    const c = MOVES.heavyCharge;
    charge = clamp((t - .16) / (c.full - .16), 0, 1);
    if (charge >= 1 && !chargeFull) {
      chargeFull = true;
      say('player:charged', { pos: weapon.tip.clone(), coin: p.coins > 0 });
      fx('glint', weapon.tip, { color: p.coins > 0 ? SILVER : GOLD, size: 1.2, time: .18 });
      game.input?.rumble?.(.15, .6, .1);
    }
    fx('emit', 'charge', weapon.tip, 24 * charge, dt);
    if (!controlled()) return begin(null);
    if (!game.input?.held?.('heavy')) holdHeavy = false;
    if ((!holdHeavy && t >= c.min) || t > 2.4) {
      const c1 = charge;
      if (chargeFull && p.coins > 0) coinArt();
      else { attack('heavy'); charge = c1; }
    }
  }

  function travel(dt) {
    let vx = 0, vz = 0;
    const was = yaw;

    if (!move || def.upper) {
      const guard = move === 'guard';
      const input = game.input;
      // sprint: shift, or the dodge button kept down after the roll
      const wants = controlled() && wish.mag > .3 && !guard && (input?.held?.('sprint') || (input?.held?.('dodge') && (sprintLock || sinceRoll < .3)));
      if (wants && p.stamina > 0 && !(sprintLock === 'spent')) { sprinting = true; sprintLock = true; }
      else { if (sprinting && p.stamina <= 0) sprintLock = 'spent'; else if (!wants) sprintLock = false; sprinting = false; }
      if (sprinting) { p.stamina = Math.max(0, p.stamina - STAMINA.sprint * dt); regenWait = Math.max(regenWait, .3); }

      const top = guard ? MOVES.guard.speed : sprinting ? SPRINT : wish.mag < .55 ? lerp(WALK * .6, WALK, wish.mag / .55) : lerp(WALK, RUN, smooth((wish.mag - .55) / .4));
      const moving = wish.mag > 0 && controlled();
      vx = moving ? wish.x / wish.mag * top : 0; vz = moving ? wish.z / wish.mag * top : 0;
      const rate = moving ? 40 : 48;
      const dx = vx - vel.x, dz = vz - vel.z, d = Math.hypot(dx, dz), m = rate * dt;
      if (d <= m) { vel.x = vx; vel.z = vz; } else { vel.x += dx / d * m; vel.z += dz / d * m; }

      const b = boss();
      let to = null, turn = 13;
      if (p.locked && b && !sprinting) { to = Math.atan2(b.pos.x - pos.x, b.pos.z - pos.z); turn = 12; }
      else if (moving) to = wish.yaw;
      if (to !== null) turnTo(to, turn, dt);
    } else {
      sprinting = false;
      const s = Math.sin(yaw), c = Math.cos(yaw);
      if (evading()) {
        // quick away, gliding out into whatever comes next
        const u = clamp(t / def.dur, 0, 1), g = (1 - u) ** 1.35 * 1.72 + .27;
        const v = def.dist / def.dur * g * (low() ? 1 : -1);
        if (low() && wish.mag > .4 && t < .3) turnTo(wish.yaw, 2.2, dt);      // bend a roll a little
        vx = s * v; vz = c * v;
      } else if (def.step) {
        const [a, e, dist] = def.step;
        if (t < def.active[0]) { if (wish.mag > .3 || p.locked) { const y = aim(move === 'counter' || move === 'answer' ? 3.2 : 1.15); if (t < def.active[0] * .8) moveYaw = y; } turnTo(moveYaw, 20, dt); }
        else if (aimAtHer && t < def.active[1]) turnTo(aim(), 2.4, dt);
        if (t >= a && t <= e) {
          const v = dist * stepScale / (e - a) * Math.PI / 2 * Math.sin(Math.PI * (t - a) / (e - a));
          vx = Math.sin(yaw) * v; vz = Math.cos(yaw) * v;
        }
        if (def.hop) {
          const u = clamp((t - a) / (def.active[1] - .03 - a), 0, 1);
          hopY = def.hop * 4 * u * (1 - u);
          if (u >= 1 && !landed) { landed = true; say('land', { pos: at(.02, 1), strength: move === 'coin' ? 1 : .4 }); fx('burst', 'land', at(.05, 1), { power: move === 'coin' ? 1.4 : .7 }); game.world?.ripple?.(pos.x, pos.z, move === 'coin' ? 1 : .35); }
        }
      } else if (move === 'heavyCharge') {
        if (wish.mag > .2) { vx = wish.x * def.creep; vz = wish.z * def.creep; }
        const y = aim(3.2); if (aimAtHer || wish.mag > .3) turnTo(y, 7, dt);
      } else if (move === 'parry' || move === 'bait' || move === 'poise') turnTo(moveYaw, 22, dt);
      vel.x = vx; vel.z = vz;
    }

    turnRate = damp(turnRate, angleDiff(was, yaw) / dt, 12, dt);
    pos.x += (vel.x + push.x) * dt; pos.z += (vel.z + push.z) * dt;
    const f = Math.exp(-(move === 'knock' ? 3.1 : 4.2) * dt); push.x *= f; push.z *= f;
    if (move === 'knock' && t < .5) hopY = .55 * 4 * (t / .5) * (1 - t / .5); else if (!def?.hop) hopY = 0;
    collide();
    // out of her fist he falls
    if (high > 0) {
      fall += 22 * dt; high -= fall * dt;
      if (high <= 0) { high = 0; say('land', { pos: at(.02), strength: .8 }); fx('burst', 'land', at(.05), { power: .9 }); game.world?.ripple?.(pos.x, pos.z, .7); game.shake?.(.2, .2); }
    }
    pos.y = ground(pos.x, pos.z) + hopY + high;
  }

  function turnTo(to, rate, dt) {
    const d = angleDiff(yaw, to), m = rate * dt;
    // ease the last bit so facing never snaps or jitters
    yaw += Math.abs(d) < .35 ? d * (1 - Math.exp(-rate * 1.6 * dt)) : clamp(d, -m, m);
    if (yaw > Math.PI) yaw -= Math.PI * 2; else if (yaw < -Math.PI) yaw += Math.PI * 2;
  }

  function collide() {
    const b = boss();
    // you may roll under her hem, you may not stand in her
    if (b && b.solid !== false && !low() && move !== 'execute') {
      const r = (b.radius ?? 1.1) + p.radius, dx = pos.x - b.pos.x, dz = pos.z - b.pos.z, d = Math.hypot(dx, dz);
      if (d < r && (b.pos.y ?? 0) < 2.2) { const k = d > 1e-3 ? (r - d) * .35 / d : 0; pos.x += dx * k || .02; pos.z += dz * k; }
    }
    game.world?.collide?.(pos, p.radius, low() || ATTACKS.has(move) || sprinting);
    const R = (game.world?.radius ?? 24) - .6, d = Math.hypot(pos.x, pos.z);
    if (d > R) { pos.x *= R / d; pos.z *= R / d; }
    if ((low() && t < .4) || move === 'knock') game.world?.smash?.(pos.x, pos.z, .8, Math.sin(yaw), Math.cos(yaw), move === 'knock' ? 1 : .7);
  }

  // an open blade: combat.js sweeps it against her, this only says when and how hard
  const swingArgs = { id: '', kind: 'light', damage: 0, stance: 0, stop: 0, shake: 0, move: '', pos, yaw: 0, reach: 0, arc: 0, tall: 0, late: false };
  function swing() {
    if (!def?.active) return;
    const a2 = def.active2;
    const first = t >= def.active[0] && t <= def.active[1];
    const second = !!a2 && t >= a2[0] && t <= a2[1];
    if (t >= def.active[0] - .05 && !swung) {
      swung = true;
      say('player:swing', { kind: move, n: combo, pos: at(1.3, .8) });
      if (move === 'coin') game.world?.disturb?.(pos, 6, 1);
      if (move === 'answer') game.cam?.accent?.({ into: 1.1, side: .55, rise: -.25, roll: .04, hold: .34, back: 6 });
    }
    if (second && !swung2) {
      swung2 = true;
      say('player:swing', { kind: move === 'execute' ? 'execute2' : move, n: 2, pos: at(1.3, .8) });
      if (move === 'answer') { game.cam?.accent?.({ into: -.35, side: -.3, roll: -.045, hold: .1, back: 6 }); push.x -= Math.sin(yaw) * 2.4; push.z -= Math.cos(yaw) * 2.4; }
    }
    if (!first && !second) { if (trail && t > def.active[1] + .05 && !(a2 && t < a2[1])) stopTrail(); return; }
    const w = second ? a2 : def.active, s = swingArgs;
    const full = move === 'heavy' ? charge : 0;
    s.id = `p${swingId}${second ? 'b' : ''}`; s.move = move;
    s.kind = move === 'coin' ? 'art' : move === 'execute' ? 'riposte' : move === 'heavy' ? (charge >= 1 ? 'charge' : 'heavy') : move === 'counter' || move === 'answer' ? 'heavy' : 'light';
    s.damage = second ? def.dmg2 : lerp(def.dmg, def.dmgFull ?? def.dmg, full);
    s.stance = lerp(def.posture, def.postureFull ?? def.posture, full);
    s.stop = def.stop * (1 + full * .5); s.shake = def.shake * (1 + full * .6);
    s.yaw = yaw; s.reach = def.reach; s.arc = def.arc; s.tall = def.tall; s.late = t > lerp(w[0], w[1], .5);
    s.counter = move === 'counter' || move === 'answer';
    game.combat?.playerSwing?.(s);
  }

  function letGo() {
    swung = true;
    const hand = model.sockets?.handL ? model.sockets.handL.getWorldPosition(new THREE.Vector3()) : at(1.5, .4);
    if (paying) {
      if (!canPay()) return;
      p.coins--; model.setCoins?.(p.coins);
      say('coin:pay', { pos: hand, dir: p.facing.clone() });      // the boss catches it
      return;
    }
    p.hp = Math.max(5, p.hp - 10);
    game.teeth?.throwBait?.(hand, new THREE.Vector3(Math.sin(moveYaw), 0, Math.cos(moveYaw)));
  }

  function held(dt) {
    holdTime += dt;
    if (holdPoint === true) yaw = p.yaw;
    else {
      if (holdPoint.isObject3D) holdPoint.getWorldPosition(v1); else v1.copy(holdPoint);
      pos.x = damp(pos.x, v1.x, 26, dt); pos.y = damp(pos.y, v1.y - 1.15, 26, dt); pos.z = damp(pos.z, v1.z, 26, dt);
      const b = boss(); if (b) turnTo(Math.atan2(b.pos.x - pos.x, b.pos.z - pos.z), 10, dt);
    }
    // keep still until her fingers are at his mouth, and bite them
    const i = game.input;
    const near = biteAt > 0 && hammered <= 2 && !p.bit && holdTime < biteAt && holdTime > biteAt - BITE;
    if (near && holdTime - dt <= biteAt - BITE) {
      say('player:bitesoon', { pos: at(1.5, .3), time: BITE });
      fx('glint', at(1.55, .35), { size: 1.1, time: BITE });
    }
    if (near && i?.pressed('light')) {
      p.bit = true;
      say('player:bite', { pos: at(1.5, .3) });
      fx('burst', 'parry', at(1.5, .3), { dir: p.facing.clone(), power: .8 });
      model.play('bite'); game.hitstop?.(.14); game.shake?.(.5, .3); game.cam?.kick?.(-3); i.rumble?.(1, 1, .2);
      return;
    }
    // or hammer any button: the harder you fight, the sooner she drops you
    if (p.struggle < 1) {
      p.struggle = Math.max(0, p.struggle - dt * .15);
      if (i && (i.pressed('light') || i.pressed('dodge') || i.pressed('heavy') || i.pressed('guard'))) {
        p.struggle = Math.min(1, p.struggle + .17); hammered++;
        say('player:struggle', { amount: p.struggle });
        model.jolt?.((Math.random() - .5) * 4, 0, 1.6); game.shake?.(.14, .1); i.rumble?.(.3, .3, .06);
      }
    }
    p.state = 'held'; p.yaw = yaw; p.moveTime = t;
    if (holdTime > 6) release();                              // she can never forget you there
  }

  function stamina(dt) {
    regenWait -= dt;
    if (regenWait > 0 || sprinting || !p.alive || ATTACKS.has(move)) return;
    const rate = STAMINA.regen * (move === 'guard' ? .35 : move === 'heavyCharge' ? .2 : 1);
    p.stamina = Math.min(STAMINA.max, p.stamina + rate * dt);
  }

  // the rig says when a foot comes down. While it only walks from the hips (guard up) the distance does
  function steps(dt) {
    const v = Math.hypot(vel.x, vel.z);
    if ((move && !def.upper) || v < .6 || (!move && 'onStep' in model)) { stride = .5; return; }
    stride += v * dt / lerp(1.05, 1.75, clamp((v - 2) / 6, 0, 1));
    if (stride >= 1) { stride -= 1; footfall((foot ^= 1) ? 'L' : 'R', v); }
  }
  function footfall(side, v) {
    const o = side === 'L' ? .15 : -.15;
    const f = new THREE.Vector3(pos.x + Math.cos(yaw) * o, pos.y, pos.z - Math.sin(yaw) * o);
    say('player:step', { pos: f, speed: v, foot: side, sprint: sprinting });
    if (sprinting) fx('burst', 'dust', f, { power: .3 });
    game.world?.press?.(f.x, f.z, .28, .05);
  }
  // steel on steel in the middle of a stroke: it goes up his arms, he goes on
  events?.on('player:clash', ({ hit, thrown } = {}) => {
    const d = hit?.dir ? hit.dir.clone().setY(0).normalize() : p.facing.clone().negate();
    jolt(d, thrown ? 1 : 3, .3);
    if (thrown) return;
    const a = across(d);
    push.addScaledVector(d, 1.6);
    game.cam?.accent?.({ into: .6, side: .3 * a, roll: .04 * a, hold: .2, back: 6 }); game.cam?.kick?.(-2.4);
    game.input?.rumble?.(1, .8, .18);
  });
  events?.on('boss:beaten', () => { calm = 2.5; });
  // she keeps the shaft between them: a quick cut comes back at him, a heavy one goes in with all of him behind it
  events?.on('boss:ward', ({ turned, broken, dir } = {}) => {
    if (!p.alive || holdPoint) return;
    if (broken) { game.cam?.accent?.({ into: 1, rise: -.2, roll: .035, hold: .26, back: 5 }); game.input?.rumble?.(1, 1, .2); return; }
    if (!turned) return;
    const d = dir ? dir.clone().setY(0).normalize() : p.facing.clone().negate(), a = across(d);
    begin('turned', { fade: .03, clip: 'parryLate' });
    combo = 0; comboNext = null; buffer.a = null;
    push.addScaledVector(d, 5.5); jolt(d, 3.5, .4);
    game.cam?.accent?.({ into: -.45, side: .12 * a, roll: .035 * a, hold: .06, back: 8 }); game.input?.rumble?.(.7, .2, .12);
  });
  if ('onStep' in model) model.onStep = footfall;
  if ('ground' in model) model.ground = ground;

  // a blow in the world, felt in the knight's own spine
  function jolt(dir, k, up_ = 0) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    model.jolt?.((dir.x * c - dir.z * s) * k, up_, (dir.x * s + dir.z * c) * k);
  }

  // ------------------------------------------------------------------ the rig

  const loco = { x: 0, z: 0, sprint: false, locked: false, turn: 0, tired: 0 };
  function show(dt, rdt) {
    model.root.position.copy(pos);
    model.root.rotation.y = yaw;
    // world velocity into the knight's own frame: +x is their left
    const s = Math.sin(yaw), c = Math.cos(yaw);
    loco.x = vel.x * c - vel.z * s; loco.z = vel.x * s + vel.z * c;
    loco.sprint = sprinting; loco.locked = p.locked; loco.turn = turnRate; loco.tired = 1 - p.stamina / STAMINA.max;
    model.locomotion(loco);
    model.charge?.(move === 'heavyCharge' || move === 'heavy' ? charge : move === 'coin' ? 1 : 0, move === 'coin' || (chargeFull && move === 'heavyCharge' && p.coins > 0));
    model.setTeeth?.(p.hp / 10); model.setCoins?.(p.coins);
    model.tired?.(clamp((1 - p.stamina / STAMINA.max) * .8 + (p.hp <= 30 ? .35 : 0), 0, 1));
    const b = boss(), near = b && !sleeping && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < 20;
    model.look = near && p.alive ? (b.lockPoint?.isVector3 ? eyes.copy(b.lockPoint) : eyes.copy(b.pos).setY(b.pos.y + 3.4)) : null;
    model.update(dt, rdt);
    model.blade(weapon.base, weapon.tip);

    const open = def?.active && t >= def.active[0] - .07 && (t <= def.active[1] + .04 || (def.active2 && t >= def.active2[0] - .1 && t <= def.active2[1] + .05));
    if (open && dt > 0) {
      trail ??= fx('trail', { color: move === 'coin' ? 0xe8f4ff : counterColor(), color2: move === 'coin' ? 0x7fb4ff : 0x4d6a9a, life: move === 'coin' ? .32 : .17, power: move === 'coin' ? 3 : move === 'heavy' ? 1 + charge : 1 }) ?? null;
      trail?.push?.(weapon.base, weapon.tip);
    } else if (trail && !open) stopTrail();
  }
  const counterColor = () => (move === 'counter' || move === 'answer' ? 0xffe9b8 : move === 'heavy' && charge >= 1 ? 0xffe0a0 : 0xcfe0f5);
  function stopTrail() { trail?.stop?.(); trail = null; }

  // ------------------------------------------------------------------ theatre

  function sleep() { place(START.x, START.z, START_YAW); sleeping = true; begin('intro', { fade: 0 }); model.play('intro', { fade: 0, speed: 0 }); }
  function wake() { place(START.x, START.z, START_YAW); sleeping = false; begin('intro', { fade: 0 }); }
  // she is gone: he turns to the window, plants the needle and looks at what he kept
  function triumph() { if (p.alive && game.state === 'victory' && move !== 'victory') { begin('victory', { fade: .35 }); vel.set(0, 0, 0); } }
  function face(y) { yaw = p.yaw = y; }
  function place(x, z, y = yaw) {
    pos.set(x, ground(x, z), z); yaw = p.yaw = y; vel.set(0, 0, 0); push.set(0, 0, 0);
    model.root.position.copy(pos); model.root.rotation.y = yaw; model.snap?.();
  }

  function reset() {
    stopTrail();
    p.hp = p.maxHp; p.stamina = STAMINA.max; p.coins = 0; p.alive = true; p.charge = 0; p.struggle = 0; p.bit = false;
    regenWait = charge = grace = counter = parryTired = tired = combo = comboLeft = hopY = high = calm = turnRate = 0;
    chargeFull = sprinting = sprintLock = sleeping = false; comboNext = null; holdPoint = null; sinceRoll = sinceRun = 9; buffer.a = null;
    place(START.x, START.z, START_YAW);
    begin(null, { fade: 0 });
    p.state = 'idle'; lastState = '';
    model.reset?.();
    show(0, 0);
  }

  // ------------------------------------------------------------------ the world answers

  // steel meets her: the eye is pushed the way the blade went, the hands feel how hard
  events?.on('boss:hit', ({ hit, dir }) => {
    if (hit?.from !== 'player') return;
    const k = (MOVES[hit.move]?.shake ?? .2) * (hit.kind === 'charge' ? 1.5 : 1);
    if (dir) game.cam?.push?.(dir, k * .8);
    if (k > .28) game.cam?.kick?.(-k * 2.4);
    game.input?.rumble?.(Math.min(1, k * 1.3), Math.min(1, .25 + k), .07 + k * .16);
  });
  events?.on('boss:gone', () => { if (game.state === 'victory') game.after?.(.25, triumph); });
  events?.on('tooth:pickup', (d) => {
    const bad = d?.rotten && model.CLIPS?.sour;                             // a bad one: in it goes, and he shudders
    model.play(bad ? 'sour' : 'grab'); game.input?.rumble?.(bad ? .35 : .1, .4, bad ? .3 : .08);
  });
  events?.on('coin:pickup', () => { model.play('grab'); game.input?.rumble?.(.1, .5, .1); });

  reset();
  return p;
}

// ------------------------------------------------------------------ a plain stand-in until the real rig is there

async function loadKnight(game) {
  try {
    const m = await import('./knight.js');
    return await m.createKnight(game);
  } catch (e) {
    console.warn('[player] knight.js is not ready, using a stand-in:', e.message);
    return standIn();
  }
}

function standIn() {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8f97a8, metalness: .6, roughness: .45 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.32, 1.1, 6, 14), mat); body.position.y = .9; body.castShadow = true;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(.14, .1, .3), mat); nose.position.set(0, 1.5, .34);
  const arm = new THREE.Group(); arm.position.set(-.38, 1.25, 0);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(.05, .1, 1.3), new THREE.MeshStandardMaterial({ color: 0xdfe8f5, metalness: .9, roughness: .2 })); blade.position.z = 1.05;
  const base = new THREE.Object3D(), tip = new THREE.Object3D(); base.position.z = .45; tip.position.z = 1.75;
  arm.add(blade, base, tip); root.add(body, nose, arm);
  let name = 'loco', t = 0;
  return {
    root, sockets: {},
    play(n) { name = n; t = 0; },
    locomotion() {},
    update(dt) {
      t += dt;
      const d = MOVES[name];
      let a = .5, b = -.5;
      if (d?.active) { const u = clamp((t - d.active[0]) / (d.active[1] - d.active[0]), 0, 1); a = lerp(-.4, .5, smooth(u)); b = lerp(-1.5, 1.4, smooth(u)) * (name === 'light2' ? -1 : 1); }
      if (name === 'guard' || name === 'parry') { a = -.9; b = 1.1; }
      arm.rotation.set(a, b, 0, 'YXZ');
      body.rotation.x = name === 'dodge' ? Math.min(1, t / .5) * Math.PI * 2 : name === 'knock' || name === 'death' ? -Math.min(1.5, t * 4) : 0;
    },
    blade(o, i) { root.updateMatrixWorld(true); base.getWorldPosition(o); tip.getWorldPosition(i); },
  };
}
