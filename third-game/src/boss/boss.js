// The Tooth Fairy's mind: what she wants, what she notices about you, and what she does about it.
// Poses are anims.js, looks are model.js, numbers are attacks.js. Here she decides, moves, hits and is hit.
import * as THREE from 'three';
import { clamp, lerp, damp, smooth, angleDiff } from '../core/math.js';
import { createBossModel } from './model.js';
import { createBossAnimator, CLIPS } from './anims.js';
import { createHazards } from './hazards.js';
import { ATTACKS, LINES } from './attacks.js';
import { createManner } from './manner.js';
import { createWard } from './ward.js';

export { ATTACKS, LINES };

const MAX_HP = 2700;
const HALF = 0.5;              // the mask comes off at this share of her health
const WING_HP = 200;
const DEG = Math.PI / 180;
const HOME = new THREE.Vector3(0, 0, -7);
const RED = 0xff3040, SILVER = 0xdfefff;

export async function createBoss(game) {
  const model = createBossModel(game);
  if (!model.root.parent) game.scene.add(model.root);
  model.ground = (x, z) => ground(x, z);
  const anim = createBossAnimator(model, game);
  const hz = createHazards(game);
  const J = model.joints, P = model.points;

  const pos = new THREE.Vector3().copy(HOME), vel = new THREE.Vector3();
  const v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
  const box = {
    body: { part: 'body', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.85 },
    head: { part: 'head', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.5, priority: 0.35 },
    wingL: { part: 'wingL', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.4, priority: -0.2 },
    wingR: { part: 'wingR', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.4, priority: -0.2 },
  };

  const later = () => Math.min(3, (game.night || 1) - 1);     // mornings he has already won: she wastes less time, and lies more

  const boss = {
    pos, vel, yaw: 0, radius: 1.1, height: 5.4, solid: true,
    hp: MAX_HP, maxHp: MAX_HP, stance: 0, phase: 1, alive: true, stolen: 0,
    state: 'dormant', attack: null, executable: false, lastHitBy: '',
    wings: { L: WING_HP, R: WING_HP }, wingHp: WING_HP,
    hurtboxes: [box.body, box.head, box.wingL, box.wingR],
    lockPoint: new THREE.Vector3(),
    head: new THREE.Vector3(),
    model, anim, animator: anim, hazards: hz, CLIPS, ATTACKS,
    get attackId() { return run?.id; },
    get totalLeft() { return boss.hp / boss.maxHp; },
    get t() { return anim.t; },
    get unblockable() { return !!run && !run.def.parry; },
    get canFly() { return boss.wings.L > 0 && boss.wings.R > 0; },
    update, reset, begin, pose, takeHit,
    debug: {
      auto: true,
      force(name, opt) { boss.debug.auto = false; start(name, opt); },
      phase2: () => enterPhase2(true),
      kill: () => { boss.hp = 1; boss.phase = 2; takeHit({ damage: 50, stance: 0, part: 'body', kind: 'light', pos: pos.clone(), dir: v.set(0, 0, 1).clone() }); },
      habit: () => habit,
      cool: () => cool,
      ward: () => ward.raise(),
      run: () => run,
    },
  };

  // what she is doing right now
  let run = null, serial = 0, stateT = 0, wait = 1, orbit = 1, orbitT = 0, pace = 0;
  let prey = null, lastBlow = 9, sinceHurt = 9, sinceTaken = 9, evadeRest = 0;
  let after = null, courtesy = false, offended = false, opening = null, lastLine = 0, said = new Set();
  const cool = {}, recent = [], storm = [];

  // what she has noticed about you
  const habit = { rolls: 0, behind: 0, far: 0, near: 0, greedy: 0, parries: 0, baits: 0, idle: 0, side: 0, sides: 0, guard: 0, dance: 0, gags: 0, fed: 0 };

  const rng = () => game.rng();
  const emit = (n, d = {}) => game.events.emit(n, d);
  const fx = () => game.fx;
  const player = () => game.player;
  const ground = (x, z) => game.world?.heightAt?.(x, z) ?? 0;
  const R = () => (game.world?.radius ?? 24) - 1;
  const at = (h = 2.6) => new THREE.Vector3(pos.x, pos.y + h, pos.z);
  const world = (o, out) => o.getWorldPosition(out);
  const cross = (r, time) => r.prev < time && r.t >= time;
  const mark = (clip, name, other) => CLIPS[clip]?.marks?.find((m) => m[1] === name)?.[0] ?? other;

  const toPlayer = () => Math.hypot(player().pos.x - pos.x, player().pos.z - pos.z);
  const yawTo = (p) => Math.atan2(p.x - pos.x, p.z - pos.z);
  const bearing = () => angleDiff(boss.yaw, yawTo(player().pos));      // 0 = you are right in front of her

  function turn(to, degPerSec, dt) {
    const d = angleDiff(boss.yaw, to), m = degPerSec * DEG * dt;
    boss.yaw += Math.abs(d) < 0.3 ? d * (1 - Math.exp(-degPerSec * DEG * 2.4 * dt)) : clamp(d, -m, m);
  }

  function clampArena(p, margin = 0) {
    const r = R() - margin, d = Math.hypot(p.x, p.z);
    if (d > r) { p.x *= r / d; p.z *= r / d; }
    return p;
  }

  // ------------------------------------------------------------------ her voice

  anim.onMark = (m, clip, k) => {
    if (m === 'flap') emit('boss:flap', { pos: at(3.4), strength: k ?? 0.5 });
    else emit('boss:mark', { mark: m, clip, pos: at(3) });
  };

  function say(id, { chance = 1, once = false, every = 7 } = {}) {
    if (once && said.has(id)) return false;
    if (game.time - lastLine < every || rng() > chance) return false;
    const l = LINES[id];
    if (!l) return false;
    const i = Array.isArray(l) ? Math.floor(rng() * l.length) : -1;
    said.add(id);
    lastLine = game.time;
    emit('boss:line', { id: i < 0 ? id : id + i, text: i < 0 ? l : l[i], pos: at(4.6) });
    return true;
  }
  // Something about your play caught her eye. She keeps count, and the next night she brings it up.
  const night = {};
  function notice(name, line, opt) {
    night[name] = (night[name] || 0) + 1;
    emit('boss:notice', { habit: name, pos: at(4.8) });
    if (line) say(line, { every: 5, ...opt });
  }

  // ------------------------------------------------------------------ noticing

  let rolled = false;
  game.events.on('player:roll', () => { habit.rolls += 1; habit.idle = 0; rolled = true; });
  function readRoll() {
    rolled = false;
    // left or right of her line? Most people have a favourite, and she has all night to find it out
    const k = Math.sin(angleDiff(yawTo(player().pos) + Math.PI, player().yaw));
    if (Math.abs(k) > 0.45 && toPlayer() < 12) { habit.side += (Math.sign(k) - habit.side) * 0.3; habit.sides++; }
    if (/^(sweep|thrust)/.test(run?.name) && boss.state === 'attack' && Math.sign(k) === Math.sign(habit.side) && Math.abs(k) > 0.45 && habit.sides > 3 && Math.abs(habit.side) > 0.7) run.read = Math.sign(k);
  }
  game.events.on('player:perfect', () => dance());
  // steel met steel: her swing is spent, and there is no second one behind it
  game.events.on('player:clash', (d) => {
    if (d?.thrown || boss.state !== 'attack' || !run) return;
    const y = yawTo(player().pos);
    stagger('recoil');
    vel.set(-Math.sin(y) * 5, 0, -Math.cos(y) * 5);
    habit.greedy = 0; sinceHurt = 0;
    dance();
    say('clash', { every: 6, chance: said.has('clash') ? 0.35 : 1 });
  });
  game.events.on('player:parry', () => { dance(); night.parries = (night.parries || 0) + 0.4; });
  game.events.on('player:hurt', () => { habit.dance = 0; });

  // Four answers in a row without a scratch. She claps, and she pays for good work.
  function dance() {
    if (++habit.dance < 4 || said.has('dance' + boss.phase) || !boss.alive || !boss.debug.auto) return;
    said.add('dance' + boss.phase);
    habit.dance = 0;
    lastLine = -99;
    notice('dance', 'dance');
    const p = player();
    v.set(p.pos.x - pos.x, 0, p.pos.z - pos.z).normalize();
    game.teeth?.pay(new THREE.Vector3(pos.x + v.x * 2.2, pos.y + 0.6, pos.z + v.z * 2.2));
  }
  // out between her feet and behind her back
  game.events.on('player:under', () => {
    habit.behind += 0.35;
    notice('under');
    say('under', { every: 5, chance: said.has('under') ? 0.4 : 1 });
  });
  game.events.on('player:attack', () => { habit.idle = 0; });
  game.events.on('player:charge', () => {
    // you wind up in her face: she does not stand there and wait for it
    if (boss.state !== 'neutral' || evadeRest > 0 || toPlayer() > 6.5 || !boss.debug.auto) return;
    if (rng() < (boss.phase === 2 ? 0.6 : 0.4)) evade('charge');
  });
  game.events.on('player:bait', () => { habit.baits += 1; habit.idle = 0; });
  game.events.on('coins:robbed', () => {
    if (boss.state !== 'title' && boss.alive) notice('robbed', 'robbed', { every: 2 });
  });
  game.events.on('tooth:pickup', (d) => {
    if (d?.rotten && boss.alive) notice('care', 'care', { once: true });
    if (boss.state === 'seek' && toPlayer() < 7) { prey = null; toNeutral(0.05); notice('snatched'); cool.thrust = 0; }
    else if (boss.state === 'neutral' && toPlayer() < 6.5) wait = Math.min(wait, 0.15);
  });

  function observe(dt) {
    if (rolled) readRoll();
    const d = toPlayer(), back = Math.abs(bearing()) > 105 * DEG, p = player();
    habit.rolls = Math.max(0, habit.rolls - dt * 0.55);
    habit.parries = Math.max(0, habit.parries - dt * 0.045);
    habit.baits = Math.max(0, habit.baits - dt * 0.035);
    habit.greedy = Math.max(0, habit.greedy - dt * 0.55);
    const calm = boss.state === 'neutral' || boss.state === 'attack';
    habit.behind = back && d < 4.8 && calm ? habit.behind + dt : Math.max(0, habit.behind - dt * 2);
    habit.far = d > 11.5 ? habit.far + dt : Math.max(0, habit.far - dt * 2);
    habit.near = d < 4 ? habit.near + dt : Math.max(0, habit.near - dt);
    habit.idle = p.state === 'idle' ? habit.idle + dt : 0;
    habit.guard = p.guarding ? Math.min(3, habit.guard + dt) : Math.max(0, habit.guard - dt * 0.6);
    ward.tick(dt);
    lastBlow += dt; sinceHurt += dt; sinceTaken += dt; evadeRest -= dt;
    for (const k in cool) cool[k] -= dt;
    if (sinceHurt > 2.6 && boss.state !== 'kneel') boss.stance = Math.max(0, boss.stance - dt * 7);
  }

  // ------------------------------------------------------------------ states

  function set(state) { boss.state = state; stateT = 0; glow(0); }

  function toNeutral(pause) {
    run = null;
    boss.attack = null;
    boss.solid = true;
    boss.radius = 1.1;
    boss.executable = false;
    anim.rate = 1;
    set('neutral');
    const eager = 1 - boss.stolen * 0.07 - later() * 0.08;
    wait = pause ?? (boss.phase === 2 ? lerp(0.3, 0.85, rng()) : lerp(0.65, 1.3, rng())) * eager;
    if (lastBlow < 1.6) wait += 0.45;                      // she just hit you: a breath to find your feet
    if (rng() < 0.5) orbit = -orbit;
  }

  // Between attacks she circles just out of reach, always moving, always watching.
  function neutral(dt) {
    const p = player(), d = toPlayer(), P2 = boss.phase === 2;
    turn(yawTo(p.pos), P2 ? 190 : 150, dt);
    orbitT -= dt;
    if (orbitT <= 0) { orbitT = lerp(1.6, 3.6, rng()); if (rng() < 0.55) orbit = -orbit; pace = rng(); }

    const drill = drilling();
    const want = drill ? clamp(5.2, drill.range[0] + 0.4, Math.max(drill.range[1] - 1.2, 2.4)) : P2 ? 4.9 : 5.8 + pace * 0.8;
    const run_ = clamp((d - want) * 1.3, -2.6, d > 10 ? 8.2 : P2 ? 6.2 : 4.8);
    const side = d < 9 ? orbit * lerp(1.0, 2.3, pace) * (P2 ? 1.25 : 1) : 0;
    const f = yawTo(p.pos), sx = Math.sin(f), sz = Math.cos(f);
    v.set(sx * run_ + sz * side, 0, sz * run_ - sx * side);
    vel.lerp(v, 1 - Math.exp(-(P2 ? 5 : 3.6) * dt));

    if (!boss.debug.auto) return;
    if (game.state === 'dead') return triumph();
    if (game.state !== 'fight') return;

    const bait = game.teeth?.nearest(pos, { landed: false });
    if (bait?.bait) {
      if (!bait.rotten || habit.gags < 2) return seek(bait);
      bait.bait = false;                                     // two of those were enough for one night
      wait = Math.min(wait, 0.3);
      notice('spoiled', 'rotLearned', { every: 1 });
    }

    wait -= dt;
    // you live behind her: she stops pretending not to know
    if (habit.behind > 0.95 && !(cool.backhand > 0)) { notice('behind', 'behind', { once: true }); habit.behind = 0; return start('backhand'); }
    if (wait > 0) return;
    if (p.state === 'down' || p.state === 'held') { wait = 0.25; return; }   // never on somebody who is lying down
    decide(d);
  }

  // Practice: one blow, as often as you like (game.rehearse is its name).
  const drilling = () => (game.practice && game.rehearse && ATTACKS[game.rehearse]) || null;

  function decide(d) {
    const p = player(), P2 = boss.phase === 2;
    const drill = drilling();
    if (drill) {
      opening = null;
      if (d > drill.range[1]) { wait = 0.1; return; }
      return drill.room > d && evadeRest <= 0 ? evade('room', game.rehearse) : start(game.rehearse);
    }
    // Nearly nothing left. Everything she has, one after the other, and then she has to get her breath back.
    if (P2 && boss.hp < boss.maxHp * 0.27 && !said.has('white')) {
      say('white', { every: 0 });
      storm.push('rain', boss.canFly ? 'divechain' : 'flurry', 'scream', 'spent');
      opening = null;
    }
    if (storm.length) {
      if (storm[0] === 'spent') { say('spent', { every: 2 }); return kneel('spent'); }
      if (d > ATTACKS[storm[0]].range[1]) { wait = 0.1; return; }
      return start(storm.shift());
    }
    if (opening) {
      const n = opening; opening = null;
      if (d <= ATTACKS[n].range[1] + 5) return start(n);
    }
    // quick cuts, and nothing else? Then she puts the shaft in the way
    if (ward.ready(habit.greedy, d)) { habit.greedy = 0; notice('light', 'light', { every: 12 }); return ward.raise(); }
    // you hide behind your sword: an open hand does not care
    if (habit.guard > 1.1 && d < 8.5 && !(cool.extract > 0)) { habit.guard = 0; notice('guard', 'guard', { every: 12 }); return start('extract'); }
    if (habit.far > 1.5 && d > 11) {
      notice('far', 'far', { once: true });
      if (boss.canFly && !(cool.dive > 0)) return start('dive');
    }
    const tooth = wanted(d);
    if (tooth) return seek(tooth);
    // a quiet moment, and she has not looked in the mirror for a while
    if (!P2 && !said.has('vain') && game.rot?.her > 0.3 && (d > 6 || sinceHurt > 3)) { said.add('vain'); return taunt('preen'); }
    if (habit.idle > 7 && d > 7 && rng() < 0.5 && !said.has('bored')) { say('bored', { once: true }); return taunt(); }

    const poor = p.hp <= 30;
    let total = 0;
    const table = [];
    for (const name in ATTACKS) {
      const A = ATTACKS[name];
      let w = A.weight[P2 ? 1 : 0];
      if (!w || cool[name] > 0) continue;
      const cramped = A.room && d < A.room;
      if (d < A.range[0] || d > A.range[1] || (cramped && evadeRest > 0)) continue;
      if (cramped) w *= 0.6;
      if ((name === 'dive' || name === 'divechain') && !boss.canFly) continue;
      if ((name === 'dive' || name === 'divechain') && d < 6) w *= 0.45;
      if (name === 'dive' && P2 && !(cool.divechain > 0)) w *= 0.4;
      if (recent[0] === name) w *= 0.15; else if (recent[1] === name) w *= 0.5;
      if (A.parry && habit.parries > 1.5) w *= 0.6;
      if (name === 'extract') w *= (poor ? 1.8 : 1) * (habit.parries > 1.5 ? 1.7 : 1) * (p.guarding ? 2.2 : 1);
      if (name === 'buffet' && habit.near > 2.5) w *= 3;
      if (name === 'spin' && habit.near > 2) w *= 1.8;
      if (name === 'coinfan' && p.state === 'idle') w *= 1.3;
      total += w;
      table.push([name, w]);
    }
    if (!total) { wait = 0.2; return; }
    let roll = rng() * total;
    for (const [name, w] of table) {
      if ((roll -= w) > 0) continue;
      if (habit.fed && (name === 'scream' || name === 'rain') && d < 6.5 && !(cool.buffet > 0) && armed()) {
        // she has swallowed one of those. First the wind, then she opens her mouth
        opening = name;
        notice('fed', 'fedLearned');
        return start('buffet');
      }
      return ATTACKS[name].room > d ? evade('room', name) : start(name);
    }
  }

  // A bad tooth lies where his blade can reach it.
  function armed() {
    const p = player().pos;
    return !!game.teeth?.list.some((it) => it.rotten && !it.fly && !it.shot && Math.hypot(it.pos.x - p.x, it.pos.z - p.z) < 3.4);
  }

  // Whatever lies loose on the sheets hops when she comes down, and flies when she beats her wings.
  function stir(p, r, out, up) {
    for (const it of game.teeth?.list ?? []) {
      if (it.fly || it.shot || it.state !== 'ground') continue;
      const x = it.pos.x - p.x, z = it.pos.z - p.z, d = Math.hypot(x, z) || 0.1;
      if (d > r) continue;
      const k = 1 - 0.6 * d / r;
      it.vel.set((x / d) * out * k, up * k, (z / d) * out * k);
      it.pos.y += 0.15;
      it.state = 'air'; it.bounces = 1;
    }
  }

  // ------------------------------------------------------------------ teeth: the thing she came for

  function wanted(d) {
    if (sinceTaken < (boss.stolen >= 5 ? 14 : 5.5)) return null;
    let t = null, near = 15 * 15;
    for (const it of game.teeth?.list ?? []) {
      if (it.kind !== 'tooth' || it.fly || it.state !== 'ground' || it.age < 2.4) continue;
      const k = (it.pos.x - pos.x) ** 2 + (it.pos.z - pos.z) ** 2;
      if (it.rotten) { if (k < 12) say('notThat', { once: true }); }      // she has standards
      else if (k < near) { near = k; t = it; }
    }
    if (!t) return null;
    const his = Math.hypot(t.pos.x - player().pos.x, t.pos.z - player().pos.z);
    if (his < 2.5 && rng() < 0.65) return null;            // you are standing over it: she deals with you first
    return t;
  }

  function seek(tooth) {
    prey = tooth;
    run = null; boss.attack = 'collect';
    set('seek');
    if (tooth.bait) {
      if (tooth.rotten && habit.gags) notice('sniff');
      else if (habit.baits > 2.4) notice('baits', 'baitLearned', { every: 3 });
      else say('bait', { every: 3 });
      emit('boss:lure', { pos: tooth.pos });
    }
  }

  function seeking(dt) {
    if (!prey || prey.fly || prey.state === 'gone') { prey = null; return toNeutral(0.35); }
    if (prey.rotten && !prey.bait) return leave();
    const dx = prey.pos.x - pos.x, dz = prey.pos.z - pos.z, d = Math.hypot(dx, dz);
    turn(Math.atan2(dx, dz), 260, dt);
    const reach = 1.5, sp = clamp((d - reach) * 4.5, 0, prey.bait ? 8.5 : boss.phase === 2 ? 7.2 : 5.6);
    v.set(d > 0.01 ? (dx / d) * sp : 0, 0, d > 0.01 ? (dz / d) * sp : 0);
    vel.lerp(v, 1 - Math.exp(-6 * dt));
    if (d < reach + 0.35 && prey.state === 'ground') {
      const wary = prey.bait && habit.baits > 2.4;
      run = { name: 'collect', def: { parry: 0 }, clip: CLIPS.collect, id: 'b' + ++serial, t: 0, prev: 0, wary, hover: prey.rotten && habit.gags ? 1.1 : 0, close: mark('collect', 'close', 0.9), pay: mark('collect', 'coin', 2.05) };
      boss.attack = 'collect';
      set('collect');
      vel.set(0, 0, 0);
      anim.play('collect', { blend: 0.25, rate: wary ? 1.7 : 1 });
      emit('boss:attack', { name: 'collect', pos: at() });
    } else if (stateT > 5) toNeutral(0.2);
  }

  // It went bad while she was on her way.
  function leave() {
    prey = null;
    say('notThat', { every: 4 });
    toNeutral(0.2);
  }

  function collecting(dt) {
    const r = run;
    tickRun();
    // the last one of these was foul: her hand hangs over it, she wants it, she should know better
    if (r.hover > 0 && r.t > 0.64) {
      if (r.hover === 1.1) say('sniff', { every: 0 });
      r.hover -= dt;
      anim.rate = r.hover > 0 ? 0.05 : 1;
    }
    if (r.t < r.close) {
      if (!prey || prey.fly || prey.state === 'gone') { prey = null; toNeutral(0.1); return anim.stop?.(0.3); }
      turn(yawTo(prey.pos), 200, dt);
    }
    if (cross(r, r.close) && prey) {
      const spot = prey.pos.clone(), bad = prey.rotten;
      if (bad && !prey.bait) return leave();
      if (game.teeth.take(prey, 'boss', P.palmL)) {
        if (bad) { prey = null; sinceTaken = 0; return gag(); }
        r.paid = spot;
        boss.stolen = Math.min(5, boss.stolen + 1);
        sinceTaken = 0;
        boss.hp = Math.min(boss.phase === 1 ? boss.maxHp : boss.maxHp * HALF, boss.hp + 20);
        model.setStolen?.(boss.stolen);
        fx()?.burst?.('eat', world(P.palmL, new THREE.Vector3()), { power: 1 });
        emit('boss:stole', { n: boss.stolen, pos: spot });
      }
      prey = null;
    }
    if (cross(r, r.pay) && r.paid) {
      game.teeth.pay(r.paid);
      say('steal', { chance: 0.6, every: 6 });
    }
    if (anim.done || r.t >= r.clip.dur - 0.02) {
      if (r.wary && toPlayer() < 5) return start(Math.abs(bearing()) > 1.6 ? 'backhand' : 'sweep2');
      toNeutral(0.4);
    }
  }

  // Down before she tasted it. Everything she ate tonight wants to come up again.
  function gag(extra = 0) {
    habit.gags++;
    run = { name: 'gag', def: { parry: 0 }, clip: CLIPS.gag, id: 'b' + ++serial, t: 0, prev: 0, extra, choke: mark('gag', 'choke', 0.72), spit: mark('gag', 'spit', 2.52), up: mark('gag', 'rise', 3.1) };
    boss.attack = null;
    set('gag');
    vel.set(0, 0, 0);
    boss.solid = true; boss.radius = 1.1;
    anim.play('gag', { blend: 0.15 });
  }

  function gagging(dt) {
    const r = run, busy = player().state === 'riposte';
    tickRun();
    if (cross(r, r.choke)) emit('boss:gag', { pos: at(3.6), n: habit.gags });
    if (r.t < 1.7 && !busy) turn(yawTo(player().pos), 150, dt);              // you did this
    for (const [t, m] of r.clip.marks) {
      if (m === 'retch' && cross(r, t)) { hurt({ damage: 25, kind: 'rot' }, 1); if (boss.state !== 'gag') return; }
    }
    if (cross(r, r.spit)) spit();
    if (busy) r.answered = true;
    boss.executable = !r.answered && r.t > r.choke && r.t < r.up - 0.1;
    // on her knees for as long as the blade is in
    if (busy) anim.rate = r.t < 2.15 ? 1.5 : 0.02;
    else if (r.answered && r.t < r.spit - 0.05) anim.rate = 2;
    else if (r.extra > 0 && r.t > 2.7) { r.extra -= dt; anim.rate = 0.05; }
    else anim.rate = 1;
    if (cross(r, r.up)) say('gag', { every: 0, once: true });
    if (anim.done || r.t >= r.clip.dur - 0.02) {
      if (toPlayer() < 4.5) start('buffet'); else toNeutral(0.5);
      opening = 'spitback';                                  // and the one that did it goes back where it came from
    }
  }

  // His bad tooth on its way. n: how often it has been sent back to him.
  const mouth = new THREE.Vector3(), palm = new THREE.Vector3();
  function spitTooth(n, from) {
    const p = player(), speed = n ? 13 : 9, lead = clamp(toPlayer() / speed, 0, 0.9) * 0.4;
    aim.set(p.pos.x + p.vel.x * lead, p.pos.y + 1.05, p.pos.z + p.vel.z * lead).sub(from);
    const time = Math.max(n ? 0.5 : 0.65, Math.hypot(aim.x, aim.z) / speed);
    v.set(aim.x / time, aim.y / time + 1.1 * time, aim.z / time);
    hz.coin(from, v, { rotten: true, n, damage: n ? 15 : 10, home: () => world(P.mouth, mouth), onAnswer: toothAnswer, onHome: toothHome, onDown: toothDown });
    emit('spit:shot', { pos: from.clone(), n });
  }

  function toothAnswer(ans, c) {
    if (ans !== 'parried') {
      fx()?.burst?.('toothChips', c.pos, { power: 0.5 });
      if (ans === 'hit') { lastBlow = 0; boss.lastHitBy = 'spitback'; } else toothDown(c);
      return;
    }
    c.back = true; c.t = 0; c.speed = 17 + c.n * 5;
    habit.parries += 0.5;
    emit('spit:back', { pos: c.pos.clone(), n: c.n });
    // with two whole wings and nothing left to hide she does not let that pass
    if (boss.phase === 2 && !c.n && boss.canFly && (boss.state === 'neutral' || /^(spitback|pluck)$/.test(run?.name))) {
      start('clapback', { from: Math.max(0, mark('clapback', 'clap', 0.34) - c.pos.distanceTo(c.home()) / c.speed), blend: 0.1, quick: true });
    }
  }

  function toothHome(c) {
    if (run?.name === 'clapback' && !c.n) {
      emit('spit:volley', { pos: c.pos.clone(), n: 1 });
      say('volley', { every: 1 });
      return spitTooth(1, c.pos.clone());
    }
    if (!boss.alive || !/^(neutral|seek|collect|attack|evade|taunt|stagger|kneel)$/.test(boss.state)) return;
    emit('spit:home', { pos: c.pos.clone(), n: c.n });
    fx()?.burst?.('toothChips', c.pos, { power: 1 });
    game.hitstop?.(0.09);
    game.shake?.(0.3, 0.3);
    say('returned', { every: 1 });
    const down = boss.state === 'kneel';
    hurt({ damage: c.n ? 120 : 70, kind: 'rot', dir: c.vel.clone().setY(0).normalize() }, 1);
    if (down || !/^(neutral|seek|collect|attack|evade|taunt|stagger)$/.test(boss.state)) return;
    prey = null;
    boss.stance = Math.min(100, boss.stance + (c.n ? 100 : 50));
    if (boss.stance >= 100) breakStance(); else stagger('swallow');
  }

  // Nobody wanted it. It stays bad, and it stays his.
  function toothDown(c) {
    const p = c.pos.clone();
    p.y = Math.max(p.y, ground(p.x, p.z) + 0.3);
    game.teeth?.drop(p, new THREE.Vector3(c.vel.x * 0.12, 3, c.vel.z * 0.12), { delay: 0.35, lain: game.rot?.time ?? 5 });
  }

  // What she stole comes out again, in front of her, where you can reach it.
  function spit() {
    const m = world(P.mouth, new THREE.Vector3()), n = boss.stolen, old = game.rot ? game.rot.time * 0.45 * game.rot.her : 0;
    for (let i = 0; i < n; i++) {
      const y = boss.yaw + (i - (n - 1) / 2) * 0.45 + (rng() - 0.5) * 0.3, sp = 3.4 + rng() * 2.6;
      game.teeth?.drop(m.clone(), new THREE.Vector3(Math.sin(y) * sp, 2.4 + rng() * 2, Math.cos(y) * sp), { delay: 0.35, whole: true, lain: old });
    }
    boss.stolen = 0;
    model.setStolen?.(0);
    fx()?.burst?.('toothChips', m, { power: 1.1 });
    game.shake?.(0.25, 0.3);
  }

  // ------------------------------------------------------------------ attacks

  function start(name, { blend = 0.18, from = 0, chain = 0, quick = false } = {}) {
    if (drilling() && !name.startsWith(game.rehearse) && name !== 'clapback') return toNeutral(0.8);
    const def = ATTACKS[name], clipName = def.clip || (name === 'divechain' ? 'dive' : name), clip = CLIPS[clipName];
    if (!clip) { console.warn('no clip for', name); return toNeutral(0.3); }
    const first = clip.hits?.[0]?.t0 ?? mark(clipName, 'throw', clip.dur * 0.4);
    run = {
      name, def, clip, clipName, id: 'b' + ++serial, t: from, prev: from - 0.0001, first, chain,
      k: clip.travel ? clip.travel(from) : 0, dist: null, dx: 0, dz: 0, done: new Set(), swung: -1, told: false,
      rate: 1, wait: 0, landed: false, parried: false, struck: false,
    };
    set('attack');
    boss.attack = name;
    recent.unshift(name); recent.length = Math.min(recent.length, 4);
    cool[name] = def.rest;

    // the delayed swing: for people who roll at the first twitch, and now and then for everybody
    let hold = 0;
    if (def.hold && !quick) {
      const early = habit.rolls > 2.3, wary = habit.parries > 1.5;
      if (early || rng() < (boss.phase === 2 ? 0.26 : 0.08) + later() * 0.08 + (wary ? 0.25 : 0)) hold = def.hold[1] * lerp(0.65, 1, rng());
      if (early && hold) { notice('rolls', 'rolls', { every: 16 }); habit.rolls = 1; }
      else if (wary && hold && !said.has('parries')) notice('parries', 'parries', { once: true });
    }
    // she is a dancer: her blows land on the beat
    const windup = first - from + hold;
    const snapped = game.audio?.snap?.(windup) ?? windup;
    if (hold) { run.wait = Math.max(0.05, snapped - (first - from)); run.holdAt = def.hold[0]; }
    else run.rate = clamp(windup / (snapped || windup), 0.86, 1.16);
    if (boss.stolen && !hold) run.rate = Math.min(1.2, run.rate * (1 + boss.stolen * 0.012));

    vel.multiplyScalar(0.35);
    anim.play(clipName, { blend, from, rate: run.rate });
    emit('boss:attack', { name, pos: at(), unblockable: !def.parry });
    special[name]?.start?.(run);
  }

  function tickRun() { run.prev = run.t; run.t = anim.t; if (run.t < run.prev) run.t = run.prev; }

  function attacking(dt) {
    const r = run, def = r.def, clip = r.clip;
    tickRun();
    const t = r.t, p = player();

    // windup: she follows you, then commits
    const tw = clip.turn ?? [0, r.first * 0.85];
    if (t >= tw[0] && t < tw[1]) turn(yawTo(p.pos), def.turn, dt);

    // a held swing trembles at the top until she lets it go
    if (r.wait > 0 && t >= r.holdAt && t < r.first) { r.wait -= dt; anim.rate = 0.04; r.held = true; }
    else if (t < r.first) anim.rate = r.held ? 1.12 : r.rate;
    else anim.rate = 1;

    // the glint: white can be turned, red can not
    const tellAt = r.held || r.holdAt ? Math.min(r.holdAt, r.first - 0.4) : r.first - (def.parry ? 0.42 : 0.6);
    if (!r.told && t >= tellAt) { r.told = true; tell(r); }

    glide(r, t);

    const hits = clip.hits || [], last = hits.length ? hits[hits.length - 1].t1 : r.first + 0.2;
    glow(t < last ? smooth((t - r.first + 0.75) / 0.6) : 0, def.parry ? SILVER : RED);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (r.prev < h.t1 && t >= h.t0) {
        if (r.swung < i) { r.swung = i; emit('boss:swing', { name: r.name, n: i, pos: partPos(h.part) }); }
        r.window = i;
      }
    }
    // you rolled to your favourite side once more: she is already turning there
    if (r.read && !r.landed && !r.parried && t > last + 0.1 && t < last + 0.5) {
      turn(yawTo(p.pos), 420, dt);
      if (t > last + 0.24 && toPlayer() < 7.5) {
        notice('side', r.read > 0 ? 'left' : 'right', { every: 3 });
        habit.side *= 0.45; habit.sides = 2;
        return start('sweep2', { blend: 0.2, quick: true, chain: 1 });
      }
    }
    special[r.name]?.tick?.(r, t, dt);
    if (run !== r) return;
    if (anim.done || t >= clip.dur - 0.02) { special[r.name]?.end ? special[r.name].end(r) : toNeutral(); }
  }

  // Root motion: the clip says when, she decides how far.
  function glide(r, t) {
    if (!r.clip.travel || r.def.lunge <= 0) return;
    const k = r.clip.travel(t);
    if (k > r.k + 1e-5) {
      if (r.dist === null) {
        r.dist = clamp(toPlayer() - r.def.gap, -1.5, r.def.lunge);   // too close for the blade: she swings stepping back
        r.dx = Math.sin(boss.yaw); r.dz = Math.cos(boss.yaw);
      }
      const turnEnd = r.clip.turn?.[1] ?? r.first;
      if (t < turnEnd) { r.dx = Math.sin(boss.yaw); r.dz = Math.cos(boss.yaw); }
      const step = (k - r.k) * r.dist;
      if (step < 0 || toPlayer() > 1.5) { pos.x += r.dx * step; pos.z += r.dz * step; }
    }
    r.k = k;
  }

  // Her wake in the linen. Ripples add up, so there is only a new one now and then.
  let woke = 0;
  function wake(power) {
    if (Math.abs(game.time - woke) < 0.35) return;
    woke = game.time;
    game.world?.ripple?.(pos.x, pos.z, power);
  }

  function tell(r) {
    const red = !r.def.parry;
    const o = r.name === 'extract' || r.name === 'coinfan' || r.name === 'pluck' ? P.palmL : r.name.startsWith('bite') || r.name === 'scream' || r.name === 'rain' || r.name === 'spitback' ? P.mouth : r.name === 'thrust' ? P.bladeTop ?? P.bladeTip : P.bladeTip;
    const g = world(o, new THREE.Vector3());
    fx()?.glint?.(g, { color: red ? RED : SILVER, size: red ? 1.5 : o === P.mouth ? 0.75 : 1.1 });
    emit('boss:tell', { name: r.name, pos: g, parry: !red, unblockable: red, held: !!r.wait });
  }

  let glowing = 0;
  function glow(k, color) {
    if (!k && !glowing) return;
    glowing = k;
    model.telegraph?.(k, color);
  }

  function partPos(part) {
    return world(part === 'handL' ? P.palmL : part === 'head' ? P.mouth : part === 'mirror' ? P.mirror : part === 'wings' || part === 'body' ? P.core : P.bladeTip, new THREE.Vector3());
  }

  // After the pose is final: do the real blade, hand or teeth touch the knight?
  function strikes() {
    const r = run;
    if (!r || boss.state !== 'attack' || !r.def.dmg) return;
    const hits = r.clip.hits || [];
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (r.done.has(i) || r.t < h.t0 - 0.02 || r.prev >= h.t1) continue;
      const ans = strike(r, i, h.part);
      if (ans && ans !== 'miss') { r.done.add(i); answer(r, ans, i); if (run !== r) return; }
    }
  }

  function strike(r, i, part) {
    const def = r.def, combat = game.combat;
    const last = i === (r.clip.hits.length - 1);
    const damage = Math.round((last && def.last ? def.last : def.dmg) * (boss.stolen >= 3 ? 1.25 : 1) / 5) * 5;
    const sw = { id: `${r.id}-${i}`, name: r.name, damage, kind: def.kind, parryable: def.parry > 0, unblockable: !def.parry, knock: damage >= 30 || def.kind === 'slam' || (last && !!def.last) };
    if (part === 'handL') {
      world(P.palmL, a);
      return combat.bossSwing({ ...sw, id: sw.id, damage: r.name === 'extract' ? 0 : damage, a: a, b: b.copy(a).setY(a.y - 0.9), r: 0.62, smash: false });
    }
    if (part === 'head') {
      world(J.head, a); world(P.mouth, b);
      b.sub(a).multiplyScalar(1.7).add(a);
      return combat.bossSwing({ ...sw, a, b, r: 0.75 });
    }
    if (part === 'wings') return combat.bossCircle({ ...sw, pos, r: 5.2, height: 3 });
    if (part === 'body') return combat.bossCircle({ ...sw, pos, r: 1.7, height: 3 });
    // the sickle: hook first, then the staff behind it
    if (part === 'mirror') { world(P.mirror, a); J.weapon.getWorldPosition(b); return combat.bossSwing({ ...sw, a, b, r: 0.32 }); }
    world(P.bladeBase, a); world(P.bladeTip, b);
    let ans = combat.bossSwing({ ...sw, a, b, r: 0.34 });
    if (!ans || ans === 'miss') {
      const w = world(P.bladeTop ?? P.bladeBase, v2);
      J.weapon.getWorldPosition(v3).lerp(w, 0.42);
      const second = combat.bossSwing({ ...sw, id: sw.id + 'h', a: v3, b: w, r: 0.2, smash: false });
      if (second && second !== 'miss') ans = second;
    }
    return ans;
  }

  function answer(r, ans, i) {
    r.struck = true;
    if (ans === 'parried') return parried(r, i);
    if (ans === 'blocked') return;
    r.landed = true;
    lastBlow = 0;
    boss.lastHitBy = r.name;
    if (r.name === 'extract') return grab();
    const hp = player().hp;
    if (ans === 'hit') {
      if (hp <= 10) say('one', { once: true, every: 3 });
      else if (hp <= 30) say('last', { once: true, every: 3 });
    }
  }

  // You turned her blade. It costs her balance, and she remembers.
  function parried(r, i) {
    habit.parries += 1;
    const grade = player().grade;                            // she feels how well it was done
    boss.stance = Math.min(100, boss.stance + r.def.parry + (grade === 'clean' ? 8 : grade === 'late' ? -6 : 0));
    sinceHurt = 0;
    const last = i === r.clip.hits.length - 1;
    emit('boss:parried', { name: r.name, pos: partPos(r.clip.hits[i].part), stance: boss.stance });
    if (boss.stance >= 100) return breakStance();
    if (r.def.stops || last) return stagger();
    anim.flinch(player().pos.x < pos.x ? 1 : -1, 0, 0.5);
  }

  // --------------------------------------------------- attacks with more to them than a blade

  const special = {
    sweep: {
      tick(r, t) {
        if (r.next === undefined && t >= 1.2) {
          const d = toPlayer();
          r.next = !r.read && d < 8.5 && Math.abs(bearing()) < 1.9 && !r.landed && rng() < (boss.phase === 2 ? 0.85 : 0.62) + (habit.greedy > 2 ? 0.2 : 0);
          if (Math.abs(bearing()) > 1.9 && d < 5 && !(cool.backhand > 0)) return start('backhand', { blend: 0.2 });
        }
        if (r.next && t >= 1.24) start('sweep2', { blend: 0.12, chain: r.chain + 1 });
      },
    },
    sweep2: {
      tick(r, t) {
        if (r.next !== undefined || t < 1.1) return;
        r.next = false;
        const d = toPlayer();
        if (r.landed) return;
        const eager = boss.phase === 2 ? 0.7 : boss.hp < boss.maxHp * 0.8 ? 0.5 : 0.3;
        if (d > 5.5 && d < 11 && !(cool.thrust > 0) && rng() < eager) return start('thrust', { blend: 0.22 });
        if (d < 6.5 && rng() < eager * 0.65) return start(boss.phase === 2 && rng() < 0.5 && d > 2.2 ? 'spin' : 'overhead', { blend: 0.25 });
      },
    },
    thrust: {
      tick(r, t) {
        if (r.next !== undefined || t < 1.05) return;
        r.next = false;
        if (!r.landed && toPlayer() < 6.5 && rng() < (boss.phase === 2 ? 0.55 : boss.hp < boss.maxHp * 0.8 ? 0.35 : 0)) start('sweep2', { blend: 0.2 });
      },
    },
    overhead: {
      start(r) { r.slam = mark('overhead', 'slam', r.clip.hits[0].t1 - 0.03); },
      tick(r, t) {
        if (cross(r, r.slam)) {
          const s = world(P.bladeTip, new THREE.Vector3());
          s.y = ground(s.x, s.z);
          slam(s, 1.9, 0.9);
          if (!r.done.has(0)) {
            const ans = game.combat.bossCircle({ id: r.id + '-0', name: r.name, pos: s, r: 1.55, height: 1.6, damage: r.def.dmg, kind: 'slam', parryable: true, knock: true });
            if (ans && ans !== 'miss') { r.done.add(0); answer(r, ans, 0); }
          }
          r.stuck = !r.landed && run === r;
          if (r.stuck) emit('boss:stuck', { pos: s });
        }
      },
      end(r) { toNeutral(r.landed ? undefined : 0.5); },
    },
    coinfan: {
      start(r) { r.first = mark('coinfan', 'throw', 0.7); },
      tick(r, t) {
        if (!cross(r, r.first)) return;
        const p = player(), from = world(P.palmL, new THREE.Vector3());
        const n = boss.phase === 2 ? 7 : 5, spread = 9.5 * DEG;
        emit('boss:swing', { name: 'coinfan', n: 0, pos: from });
        for (let i = 0; i < n; i++) {
          const speed = 17.5;
          const lead = clamp(toPlayer() / speed, 0, 0.9) * 0.45;
          aim.set(p.pos.x + p.vel.x * lead, p.pos.y + 1.05, p.pos.z + p.vel.z * lead).sub(from);
          const flat = Math.hypot(aim.x, aim.z), y = Math.atan2(aim.x, aim.z) + (i - (n - 1) / 2) * spread;
          const time = flat / speed;
          v.set(Math.sin(y) * speed, aim.y / time + 1.1 * time, Math.cos(y) * speed);
          hz.coin(from, v, { damage: 10, onAnswer: coinAnswer });
        }
      },
    },
    buffet: {
      tick(r, t) {
        const h = r.clip.hits?.[0] ?? { t0: 0.55, t1: 0.75 };
        if (!cross(r, h.t0)) return;
        fx()?.burst?.('mothdust', at(2), { power: 1.4 });
        fx()?.ring?.(at(0.1), { radius: 7, color: 0xcfd8ff, time: 0.45 });
        game.world?.ripple?.(pos.x, pos.z, 0.8);
        game.shake?.(0.25, 0.3);
        stir(pos, 8, 12, 5);
        const p = player(), d = toPlayer();
        r.done.add(0);
        if (d < 6 && !p.invulnerable) {
          v.set(p.pos.x - pos.x, 0, p.pos.z - pos.z).normalize();
          p.shove?.(v.clone(), 5.5 * (1 - d / 9));
          p.stamina = Math.max(0, p.stamina - 20);
          emit('player:shoved', { pos: p.pos });
        }
      },
      end() { if (opening) toNeutral(0.15); else if (boss.phase === 2 && toPlayer() > 5 && !(cool.thrust > 0) && rng() < 0.6) start('thrust'); else toNeutral(0.35); },
    },
    spitback: {
      tick(r) {
        if (!cross(r, r.first)) return;
        const from = world(P.mouth, new THREE.Vector3());
        emit('boss:swing', { name: 'spitback', n: 0, pos: from });
        spitTooth(0, from);
      },
      end() { toNeutral(0.8); },
    },
    // she has so many: one of the bad ones out of her own mouth. Cut her while she looks at it, and it falls
    pluck: {
      tick(r) {
        if (cross(r, mark('pluck', 'pull', 0.6))) {
          r.tooth = hz.coin(world(P.palmL, palm), v.set(0, 0, 0), {
            rotten: true, n: 0, damage: 10, held: () => (run === r ? world(P.palmL, palm) : null),
            home: () => world(P.mouth, mouth), onAnswer: toothAnswer, onHome: toothHome, onDown: toothDown,
          });
          fx()?.burst?.('toothChips', r.tooth.pos, { power: 0.8 });
          emit('boss:pluck', { pos: r.tooth.pos.clone() });
        }
        if (!cross(r, r.first)) return;
        const i = hz.coins.indexOf(r.tooth), from = world(P.palmL, new THREE.Vector3());
        if (i >= 0) hz.coins.splice(i, 1);
        emit('boss:swing', { name: 'spitback', n: 0, pos: from });
        spitTooth(0, from);
      },
      end() { toNeutral(0.6); },
    },
    clapback: {
      start(r) { r.told = true; r.rate = 1; },               // the glint is on the tooth
      tick(r) {
        if (!cross(r, mark('clapback', 'clap', 0.34))) return;
        fx()?.burst?.('mothdust', at(2), { power: 1.2 });
        fx()?.ring?.(at(0.1), { radius: 5, color: 0xcfd8ff, time: 0.4 });
      },
      end() { toNeutral(0.8); },
    },
    extract: {
      start() { say('open', { chance: 0.35, every: 10 }); },
      end() { toNeutral(0.7); },
    },
    dive: {
      start(r) { r.first = r.clip.hits?.[0]?.t0 ?? 1.95; r.crash = !boss.canFly; r.left = r.name === 'divechain' ? 2 : 0; },
      tick(r, t, dt) {
        const p = player();
        if (cross(r, 0.72)) { fx()?.burst?.('land', at(0.1), { power: 0.9 }); fx()?.burst?.('feathers', at(1), { power: 1 }); game.world?.ripple?.(pos.x, pos.z, 0.9); }
        if (t > 0.7 && t < 2.6) { boss.solid = false; boss.radius = 0; }
        if (t >= 0.85 && t < 1.55) {
          if (!r.a) {
            // back off to a run-up of about 13 m, away from you, inside the ring
            r.a = pos.clone();
            v.set(pos.x - p.pos.x, 0, pos.z - p.pos.z);
            if (v.lengthSq() < 0.5) v.set(-Math.sin(boss.yaw), 0, -Math.cos(boss.yaw));
            v.normalize();
            r.s = clampArena(p.pos.clone().setY(0).addScaledVector(v, 13), 1);
            if (r.s.distanceTo(p.pos) < 9) { r.s = clampArena(p.pos.clone().setY(0).addScaledVector(v, -13), 1); }
          }
          const k = smooth((t - 0.85) / 0.7);
          pos.x = lerp(r.a.x, r.s.x, k); pos.z = lerp(r.a.z, r.s.z, k);
        }
        if (t < 1.84) turn(yawTo(p.pos), t < 0.9 ? 160 : 420, dt);
        else if (!r.line) {
          const y = yawTo(p.pos); boss.yaw = y;
          const d = toPlayer() + 7.5;
          r.line = { x: Math.sin(y), z: Math.cos(y), from: pos.clone() };
          let far = d;
          for (let s = d; s > 4; s -= 0.5) { if (Math.hypot(pos.x + r.line.x * s, pos.z + r.line.z * s) <= R() - 0.5) { far = s; break; } far = s; }
          r.dist = far;
          emit('boss:swoop', { pos: at(4) });
        }
        if (r.line) {
          const k = r.clip.travel(t), step = (k - r.k) * r.dist;
          r.k = k;
          pos.x += r.line.x * step; pos.z += r.line.z * step;
          if (t < 2.65 && step > 0.02) {
            wake(0.35);
            fx()?.emit?.('dust', at(0.1), 60, dt);
          }
        } else r.k = r.clip.travel ? r.clip.travel(t) : 0;
        if (cross(r, 2.68)) {
          boss.solid = true; boss.radius = 1.1;
          slam(at(0), 2.2, 0.7, true);
          const from = r.line?.from;
          if (from) game.world?.tear?.(lerp(from.x, pos.x, 0.45), lerp(from.z, pos.z, 0.45), pos.x, pos.z, 0.5);
          if (r.crash) { emit('boss:crash', { pos: at(1) }); return kneel('fall', 2.4); }
        }
        if (r.left > 0 && t >= 2.98) {
          r.left--;
          r.prev = r.t = 0.9; r.a = r.s = r.line = null; r.dist = null; r.told = false; r.swung = -1; r.done.clear(); r.k = 0; r.struck = false;
          r.id = 'b' + ++serial;
          anim.play('dive', { from: 0.9, blend: 0.3, rate: 1.12 });
          r.rate = 1.12;
          emit('boss:attack', { name: r.name, pos: at(), unblockable: true });
        }
      },
      end() { toNeutral(0.7); },
    },

    // ---- phase 2
    flurry: { end() { toNeutral(0.9); } },
    spin: {
      tick(r, t, dt) { if (t > r.first && t < 1.5) { fx()?.emit?.('dust', at(0.1), 50, dt); wake(0.15); } },
      end() { toNeutral(0.8); },
    },
    bite: {
      start(r) { if (r.chain === 0) say('open', { chance: 0.5, every: 9 }); },
      tick(r, t) {
        if (cross(r, r.clip.hits[0].t1)) emit('boss:bite', { pos: world(P.mouth, new THREE.Vector3()) });
        if (t < 0.92 || r.landed || r.next !== undefined) return;
        r.next = true;
        if (r.chain < 1) start('bite', { blend: 0.16, chain: 1 }); else start('bite3', { blend: 0.2 });
      },
      end() { toNeutral(0.5); },
    },
    bite3: {
      tick(r, t) {
        if (!cross(r, r.clip.hits[0].t1)) return;
        const m = world(P.mouth, new THREE.Vector3()); m.y = ground(m.x, m.z);
        slam(m, 2, 0.8, true);
        emit('boss:bite', { pos: m, last: true });
        if (!r.landed) { r.stuck = true; emit('boss:stuck', { pos: m }); }
      },
      end() { toNeutral(0.6); },
    },
    scream: {
      start(r) { r.first = 1; r.n = 0; },
      tick(r, t) {
        if (cross(r, 1.0)) { emit('boss:scream', { pos: world(P.mouth, new THREE.Vector3()) }); fx()?.punch?.(0.5, at(4)); game.shake?.(0.5, 1.1); }
        for (let i = 0; i < 3; i++) if (cross(r, 1.0 + i * 0.667)) hz.ring(at(0.05), { speed: 10.5, start: 1.9, max: 24, damage: r.def.dmg });
      },
      end() { toNeutral(0.8); },
    },
    rain: {
      start(r) { r.first = 0.9; r.n = 0; },
      tick(r, t, dt) {
        const p = player();
        if (cross(r, 0.88)) emit('boss:rain', { pos: world(P.mouth, new THREE.Vector3()) });
        if (t > 0.9 && t < 1.7) fx()?.emit?.('toothChips', world(P.mouth, v), 70, dt, { dir: v2.set(0, 1, 0) });
        const due = clamp((t - 0.9) / 1.2, 0, 1) * 18;
        while (r.n < Math.floor(due)) {
          const i = r.n++;
          const onYou = i % 4 === 0;                         // every fourth is meant for you, the rest shape the floor
          if (onYou) v.set(p.pos.x + p.vel.x * 0.7, 0, p.pos.z + p.vel.z * 0.7);
          else { const an = i * 2.4 + r.n, d = 2.6 + ((i * 37) % 90) / 10; v.set(p.pos.x + Math.sin(an) * d, 0, p.pos.z + Math.cos(an) * d); }
          clampArena(v, 0.5);
          hz.fall(v.x, v.z, 1.15 + (i % 3) * 0.12, { damage: r.def.dmg, gift: i === 5 || i === 12 ? 'good' : i === 9 && game.rot?.level > 0.35 ? 'bad' : null });
        }
      },
      end() { toNeutral(0.5); },
    },
    rootcanal: {
      start(r) { r.first = 0.9; r.waves = 0; },
      tick(r, t, dt) {
        for (let w = 0; w < 3; w++) {
          if (!cross(r, 0.92 + w * 0.5)) continue;
          const s = world(P.bladeTip, new THREE.Vector3()); s.y = ground(s.x, s.z);
          if (w === 0) slam(s, 1.6, 0.6, true);
          game.shake?.(0.2, 0.3);
          const p = player(), y = Math.atan2(p.pos.x - s.x, p.pos.z - s.z), line = r.id + 'w' + w;
          const fan = w === 2 ? [-0.42, 0, 0.42] : [0];
          for (const off of fan) for (let i = 1; i <= 9; i++) {
            const d = 0.6 + i * 1.45, x = s.x + Math.sin(y + off) * d, z = s.z + Math.cos(y + off) * d;
            if (Math.hypot(x, z) > R()) break;
            hz.spike(x, z, 0.42 + i * 0.055, { line, damage: r.def.dmg, size: 1.7 + (i % 3) * 0.35 });
          }
        }
        if (t > 0.92 && t < 2.2) fx()?.emit?.('sparks', world(P.bladeTip, v), 40, dt, { dir: v2.set(0, 1, 0) });
      },
      end() { toNeutral(0.6); },
    },
  };
  special.divechain = special.dive;

  // Catching one of her coins is allowed. She respects it.
  function coinAnswer(ans, c) {
    if (ans === 'parried') {
      game.teeth?.pay(c.pos);
      boss.stance = Math.min(99, boss.stance + 8);
      say('caughtCoin', { every: 4 });
      emit('coin:caught', { pos: c.pos.clone() });
    } else if (ans === 'hit') { lastBlow = 0; boss.lastHitBy = 'coinfan'; }
  }

  function slam(s, r, power, quiet) {
    fx()?.burst?.('land', s, { power });
    fx()?.crack?.(s, { size: r * 1.7, angle: rng() * 6 });
    if (!quiet) fx()?.ring?.(s, { radius: r * 1.6, color: 0xdfe6ff, time: 0.35 });
    game.world?.ripple?.(s.x, s.z, power);
    game.world?.smash?.(s.x, s.z, r, Math.sin(boss.yaw), Math.cos(boss.yaw), 1.6);
    stir(s, r * 2.8, 1.5, 3 + power * 2);
    game.shake?.(0.3 + power * 0.35, 0.35);
    emit('slam', { pos: s, r, strength: power });
    emit('boss:impact', { name: boss.attack, pos: s, r });
  }

  // ------------------------------------------------------------------ the extraction

  function grab() {
    const r = run;
    set('hold');
    boss.attack = 'extractHold';
    run = { name: 'extractHold', def: { parry: 0 }, clip: CLIPS.extractHold, id: 'b' + ++serial, t: 0, prev: 0, pull: mark('extractHold', 'pull', 1.4), drop: mark('extractHold', 'throw', 2.1) };
    anim.play('extractHold', { blend: 0.16 });
    player().hold?.(P.palmL, { bite: run.pull });
    vel.set(0, 0, 0);
    emit('boss:grab', { pos: at(3), from: r.name });
    say('open', { every: 6, chance: 0.8 });
  }

  function holding() {
    const r = run, p = player();
    tickRun();
    if (!r.freed && r.t < r.pull && (p.struggle ?? 0) >= 1) {
      // you fought your way out of her hand before she got a grip on it
      r.freed = true;
      letGo(7);
      emit('boss:grabbreak', { pos: at(3) });
      return stagger();
    }
    if (p.bit && !r.freed) {
      // or you kept still, and bit
      r.freed = true;
      letGo(6);
      notice('bitten', 'bitten', { every: 0 });
      hurt({ damage: 45, kind: 'bite', dir: v.set(-Math.sin(boss.yaw), 0, -Math.cos(boss.yaw)).clone() }, 1);
      if (boss.state !== 'hold') return;
      boss.stance = Math.min(100, boss.stance + 45);
      return boss.stance >= 100 ? breakStance() : stagger('bitten');
    }
    if (cross(r, r.pull) && !r.freed) {
      const m = world(P.palmL, new THREE.Vector3());
      boss.lastHitBy = 'extract';
      r.bad = habit.gags < 2 && !!game.teeth?.row?.slice(-2).includes('rot');      // she pulls first and looks later
      const ans = game.combat.bossDirect({ name: 'extract', damage: 20, kind: 'pull', keepsTeeth: true, unblockable: true, parryable: false, pos: m, dir: v.set(-Math.sin(boss.yaw), 0, -Math.cos(boss.yaw)).clone() });
      lastBlow = 0;
      fx()?.burst?.('toothChips', m, { power: 1.2 });
      if (!r.bad) boss.stolen = Math.min(5, boss.stolen + 1);
      model.setStolen?.(boss.stolen);
      emit('boss:pulled', { pos: m, n: boss.stolen });
      // two teeth: one for her, one slips through her fingers, and a coin for the trouble
      game.teeth?.drop(m.clone(), new THREE.Vector3((rng() - 0.5) * 5, 3, (rng() - 0.5) * 5), { delay: 0.8 });
      if (!r.bad) {
        game.teeth?.pay(new THREE.Vector3(pos.x + Math.sin(boss.yaw) * 2.4, 0.3, pos.z + Math.cos(boss.yaw) * 2.4));
        say('steal', { every: 2 });
      }
      if (ans === 'dead') return;
    }
    if (cross(r, r.drop) && !r.freed) { r.freed = true; letGo(r.bad ? 8 : 14); if (r.bad) return gag(0.9); }
    if (anim.done || r.t >= r.clip.dur - 0.02) toNeutral(0.9);
  }

  function letGo(speed) {
    player().release?.(new THREE.Vector3(Math.sin(boss.yaw), 0, Math.cos(boss.yaw)).multiplyScalar(speed));
  }

  // ------------------------------------------------------------------ losing her balance, her wings, her mask

  let reel = 1.2;
  function stagger(clip = 'stagger') {
    if (!CLIPS[clip]) clip = 'stagger';
    reel = CLIPS[clip]?.dur ?? 1.2;
    dropHold();
    run = null; boss.attack = null;
    set('stagger');
    vel.set(-Math.sin(boss.yaw) * 2.2, 0, -Math.cos(boss.yaw) * 2.2);
    anim.play(clip, { blend: 0.08 });
    boss.solid = true; boss.radius = 1.1;
    emit('boss:stagger', { pos: at() });
  }

  function breakStance() {
    dropHold();
    boss.stance = 100;
    if (boss.stolen) { game.teeth?.spill(at(2.4), boss.stolen); boss.stolen = 0; model.setStolen?.(0); }
    emit('boss:stancebreak', { pos: at() });
    game.slowmo?.(0.3, 0.45);
    game.shake?.(0.5, 0.4);
    kneel('stance');
  }

  function dropHold() { if (boss.state === 'hold' && run && !run.freed) { run.freed = true; letGo(7); } }

  function kneel(why, time = 0) {
    const clip = CLIPS.kneel;
    run = { name: 'kneel', def: { parry: 0 }, clip, id: 'b' + ++serial, t: 0, prev: 0, why, up: mark('kneel', 'rise', 3.6), extra: why === 'fall' ? 0 : 0.5, stopAt: time };
    boss.attack = null;
    storm.length = 0;
    set('kneel');
    vel.set(0, 0, 0);
    boss.solid = true; boss.radius = 1.1;
    anim.play(why === 'spent' ? 'spent' : 'kneel', { blend: 0.12 });
    emit('boss:kneel', { pos: at(), why });
  }

  function kneeling(dt) {
    const r = run, p = player();
    tickRun();
    // on her knees with her mouth open. A bad tooth he kept for this moment goes straight in
    const it = p.state === 'riposte' ? null : game.teeth?.nearest(world(P.mouth, mouth), { landed: false, max: 3.4 });
    if (it?.bait && it.rotten && !it.shot && r.t < r.up && game.teeth.take(it, 'boss', P.mouth)) {
      boss.stance = 0;
      emit('boss:choke', { pos: at(3) });
      return gag();
    }
    boss.executable = r.t > 0.35 && r.t < r.up - 0.1;      // one riposte, then she has had enough
    const busy = p.state === 'riposte';
    if (busy) r.answered = true;
    if (r.answered) boss.executable = false;
    // she stays down while the blade is in, and a little longer after a broken stance
    if (r.t >= r.up - 0.35 && r.t < r.up && (busy || r.extra > 0)) { if (!busy) r.extra -= dt; anim.rate = 0.02; } else anim.rate = 1;
    if (r.answered && !busy && r.t < r.up) anim.rate = 3;
    if (r.why === 'fall' && r.t > 1.4 && r.t < r.up - 0.1 && !busy && r.t > r.stopAt) anim.rate = 2.2;
    if (r.t > r.up) boss.stance = 0;
    if (anim.done || r.t >= r.clip.dur - 0.02) {
      boss.stance = 0;
      boss.executable = false;
      // she gets up and wants room
      if (toPlayer() < 4.5) start('buffet'); else toNeutral(0.4);
    }
  }

  function tearWing(side, hitPos) {
    boss.wings[side] = 0;
    model.breakWing?.(side);
    if (anim.torn) anim.torn[side] = true;
    emit('boss:wingbreak', { side, pos: hitPos ?? at(3.6) });
    fx()?.burst?.('mothdust', at(3.4), { power: 2 });
    fx()?.burst?.('feathers', at(3.4), { power: 1.5 });
    game.slowmo?.(0.35, 0.4);
    say('wing', { every: 2 });
    if (boss.state === 'attack' && (run?.name === 'dive' || run?.name === 'divechain')) { run.crash = true; run.left = 0; }
    else if (boss.state !== 'kneel' && boss.state !== 'hold' && boss.state !== 'gag') stagger();
  }

  function enterPhase2(instant) {
    boss.phase = 2;
    anim.base('p2');
    model.setPhase?.(2, { instant: !!instant });
    if (instant) {
      boss.hp = boss.maxHp * HALF;
      model.breakMask?.(true);
      game.world?.setPhase?.(2, { instant: true });
    }
  }

  function unmask() {
    dropHold();
    hz.clear();
    boss.hp = boss.maxHp * HALF;
    boss.stance = 0;
    boss.executable = false;
    run = { name: 'phase', def: { parry: 0 }, clip: CLIPS.phase, id: 'b' + ++serial, t: 0, prev: 0, off: mark('phase', 'unmask', 2.4), roar: mark('phase', 'roar', 2.75) };
    boss.attack = 'phase';
    set('phase');
    vel.set(0, 0, 0);
    boss.solid = true; boss.radius = 1.1;
    anim.play('phase', { blend: 0.2 });
    game.slowmo?.(0.25, 0.7);
    emit('boss:crack', { pos: world(P.mask ?? P.mouth, new THREE.Vector3()) });
    emit('boss:unmask', { dur: run.clip.dur - 0.7 });
    lastLine = -99;
    say('phase');
  }

  function unmasking(dt) {
    const r = run;
    tickRun();
    turn(yawTo(player().pos), 90, dt);
    if (cross(r, r.off)) {
      enterPhase2(false);
      anim.hurt = 0;
      model.breakMask?.(v.set(Math.sin(boss.yaw), 0.35, Math.cos(boss.yaw)).clone());
      const m = world(P.mask ?? P.mouth, new THREE.Vector3());
      fx()?.burst?.('porcelain', m, { power: 2 });
      fx()?.punch?.(0.7, m);
      game.shake?.(0.5, 0.4);
      emit('boss:maskbreak', { pos: m });
    }
    if (cross(r, r.roar)) {
      emit('boss:phase', { phase: 2, pos: at() });
      game.world?.setPhase?.(2);
      fx()?.ring?.(at(0.1), { radius: 26, color: 0xff6a70, time: 1.3 });
      fx()?.shock?.(at(4), 1);
      game.shake?.(0.9, 1.6);
      const p = player();
      v.set(p.pos.x - pos.x, 0, p.pos.z - pos.z).normalize();
      p.shove?.(v.clone(), 6);
      p.stamina = 100;
    }
    if (r.t > r.roar && r.t < 4.6) wake(0.25);
    if (anim.done || r.t >= r.clip.dur - 0.02) {
      for (const k in cool) cool[k] = 0;
      toNeutral(0.2);
      opening = boss.canFly && toPlayer() > 7 ? 'divechain' : 'bite';
    }
  }

  // Out of teeth to hide behind. She does not fall yet: she kneels, holds out her hand, and leaves it to you.
  function beaten() {
    dropHold();
    hz.clear();
    boss.hp = 0; boss.stance = 0;
    run = { name: 'beaten', def: { parry: 0 }, clip: CLIPS.beaten || CLIPS.kneel, id: 'b' + ++serial, t: 0, prev: 0 };
    boss.attack = null;
    set('beaten');
    vel.set(0, 0, 0);
    boss.solid = true; boss.radius = 1.1;
    anim.play(CLIPS.beaten ? 'beaten' : 'kneel', { blend: 0.2 });
    if (boss.stolen) { game.teeth?.spill(at(2.4), boss.stolen); boss.stolen = 0; model.setStolen?.(0); }
    game.slowmo?.(0.2, 1.1);
    game.shake?.(0.6, 0.6);
    emit('boss:beaten', { pos: at() });
    lastLine = -99;
  }

  // She never got a single one.
  const whole = () => game.stats?.teethLost === 0;

  function waiting() {
    const r = run;
    tickRun();
    if (!CLIPS.beaten && r.t > 1.4) anim.rate = 0;
    boss.executable = r.t > 0.9;
    if (cross(r, 1.0)) say(whole() ? 'slain_whole' : 'slain', { every: 0 });
    // you have nothing to pay with? She has.
    if (cross(r, 1.3) && !(player().coins > 0)) {
      const p = player();
      v.set(p.pos.x - pos.x, 0, p.pos.z - pos.z).normalize();
      game.teeth?.pay(new THREE.Vector3(pos.x + v.x * 2.4, 0.2, pos.z + v.z * 2.4));
    }
  }

  // A coin in her open hand.
  game.events.on('coin:pay', (d) => {
    if (boss.state !== 'beaten') return;
    boss.executable = false;
    const from = d?.pos ?? player().pos.clone().setY(1.4);
    const coin = game.teeth?.drop(from.clone(), new THREE.Vector3(0, 1, 0), { kind: 'coin', delay: 99 });
    if (coin) coin.fly = { who: 'boss', from: from.clone(), t: 0, dur: 0.4, target: P.palmL };
    run = { name: 'paid', def: { parry: 0 }, clip: CLIPS.paid || CLIPS.kneel, id: 'b' + ++serial, t: 0, prev: 0, go: mark('paid', 'dissolve', 5) };
    set('paid');
    if (CLIPS.paid) anim.play('paid', { blend: 0.25 });
    emit('boss:paid', { pos: at() });
  });

  function paid(dt) {
    const r = run;
    tickRun();
    turn(yawTo(player().pos), 60, dt);
    if (cross(r, 0.4)) fx()?.burst?.('coin', world(P.palmL, new THREE.Vector3()), { power: 0.7 });
    if (cross(r, 1.5)) { lastLine = -99; say(whole() ? 'paid_whole' : 'paid', { every: 0 }); }
    if (cross(r, 2.4)) { boss.alive = false; boss.solid = false; boss.radius = 0; emit('boss:death', { pos: at(), paid: true }); }
    if (r.t > r.go) { fx()?.emit?.('mothdust', at(3), 60, dt); fx()?.emit?.('feathers', at(3), 26, dt); }
    if (!r.gone) model.dissolve?.(smooth((r.t - r.go) / Math.max(0.5, r.clip.dur - r.go)));
    if (r.t >= r.clip.dur - 0.03 && !r.gone) { r.gone = true; model.dissolve?.(1); emit('boss:gone', { pos: at(4) }); }
    if (r.gone) anim.rate = 0;
  }

  function die(hit) {
    dropHold();
    hz.clear();
    boss.hp = 0; boss.alive = false; boss.stance = 0; boss.executable = false; boss.solid = false; boss.radius = 0;
    run = { name: 'death', def: { parry: 0 }, clip: CLIPS.death, id: 'b' + ++serial, t: 0, prev: 0 };
    boss.attack = null;
    set('death');
    vel.set(0, 0, 0);
    anim.play('death', { blend: 0.15 });

    if (boss.stolen) { game.teeth?.spill(at(2.4), boss.stolen); boss.stolen = 0; model.setStolen?.(0); }
    game.slowmo?.(0.2, 1.4);
    game.shake?.(0.8, 0.8);
    emit('boss:death', { pos: at(), hit, paid: false });
  }

  function dying(dt) {
    const r = run;
    if (!r) return;
    tickRun();
    if (r.t > 2.6) { fx()?.emit?.('mothdust', at(2), 50, dt); fx()?.emit?.('feathers', at(2.5), 14, dt); }
    if (!r.gone) model.dissolve?.(smooth((r.t - 3.6) / 2.6));
    if (r.t >= r.clip.dur - 0.03 && !r.gone) { r.gone = true; model.dissolve?.(1); emit('boss:gone', { pos: at(1) }); }
    if (r.gone) anim.rate = 0;
  }

  // ------------------------------------------------------------------ small theatre

  function evade(why, then = null) {
    set('evade');
    run = null; boss.attack = null;
    evadeRest = 5;
    after = then;
    const y = yawTo(player().pos), s = rng() < 0.5 ? 1 : -1, back = then ? 2.4 : 0.75;
    v.set(-Math.sin(y) * back + Math.cos(y) * s, 0, -Math.cos(y) * back - Math.sin(y) * s).normalize();
    if (Math.hypot(pos.x + v.x * 5, pos.z + v.z * 5) > R()) {
      // the edge of the bed: go round, not off it
      v.set(-pos.x, 0, -pos.z).normalize().addScaledVector(v2.set(Math.cos(y) * s, 0, -Math.sin(y) * s), 1.2).normalize();
    }
    vel.copy(v).multiplyScalar(then ? 17 : 13);
    fx()?.burst?.('mothdust', at(1.6), { power: 1 });
    emit('boss:evade', { pos: at(), why });
    if (why !== 'room') notice(why);
  }

  function evading(dt) {
    turn(yawTo(player().pos), 300, dt);
    vel.multiplyScalar(Math.exp(-3.4 * dt));
    if (stateT < 0.42) return;
    if (after) { const n = after; after = null; return start(n, { blend: 0.22 }); }
    if (!(cool.thrust > 0) && toPlayer() < 11) start('thrust', { blend: 0.2 }); else toNeutral(0.1);
  }

  let mood = 'laugh';
  function taunt(clip = 'laugh') {
    mood = CLIPS[clip] ? clip : 'laugh';
    run = null; boss.attack = null;
    set('taunt');
    anim.play(mood, { blend: 0.25 });
    if (mood === 'laugh') emit('boss:laugh', { pos: at(4.6) });
  }

  function triumph() {
    if (boss.state === 'triumph') return;
    run = null; boss.attack = null;
    hz.clear();
    set('triumph');
    emit('boss:triumph', { pos: at() });
    lastLine = -99;
    const near = boss.phase === 2 && boss.hp < boss.maxHp * 0.15;
    say(near ? 'won_close' : boss.phase === 1 && game.stats?.time < 25 ? 'won_soon' : 'won');
  }

  function triumphing(dt) {
    // she walks over to what is left of you, takes the last one, and pays for it
    const p = player(), d = toPlayer();
    turn(yawTo(p.pos), 140, dt);
    if (!run) {
      const sp = clamp((d - 2.2) * 2, 0, 3.4), y = yawTo(p.pos);
      v.set(Math.sin(y) * sp, 0, Math.cos(y) * sp);
      vel.lerp(v, 1 - Math.exp(-4 * dt));
      if (d < 2.7 || stateT > 4) {
        run = { name: 'triumph', def: { parry: 0 }, clip: CLIPS.triumph, id: 'b' + ++serial, t: 0, prev: 0 };
        vel.set(0, 0, 0);
        anim.play('triumph', { blend: 0.35 });
      }
      return;
    }
    vel.set(0, 0, 0);
    if (anim.done) return;
    tickRun();
    if (cross(run, 1.2)) { fx()?.burst?.('eat', p.pos.clone().setY(0.6), { power: 1 }); emit('tooth:stolen', { pos: p.pos.clone(), last: true }); }
    if (cross(run, 2.8)) game.teeth?.pay(p.pos.clone());
  }

  // ------------------------------------------------------------------ the entrance

  // The night after a morning: she knows how that one ended.
  let greeted = 0;
  function greeting() {
    const m = game.memory;
    if (game.practice || !m?.ending || m.wins === greeted) return null;
    greeted = m.wins;
    return 'night_' + m.ending;
  }

  function begin({ first = false, phase = 1 } = {}) {
    said.clear();
    lastLine = -99;
    if (phase === 2 && boss.phase !== 2) enterPhase2(true);
    const known = !first && recall(), hello = greeting();
    for (const k in night) delete night[k];
    if (first) {
      pos.set(0, 0, -6.5); boss.yaw = 0;
      courtesy = true; offended = false;
      run = { name: 'intro', def: { parry: 0 }, clip: CLIPS.intro, id: 'b' + ++serial, t: 0, prev: 0, hello: hello ?? 'first' };
      set('intro');
      anim.play('intro', { blend: 0 });
      return;
    }
    // again. She has not forgotten what worked last time.
    pos.copy(HOME); boss.yaw = 0;
    toNeutral(1.1);
    if (hello) {
      say(hello, { every: 0 });
      if (hello !== 'night_paid') return;
      // he paid her once. That deserves a curtsy, and his coin back
      courtesy = true; offended = false;
      run = { name: 'intro', def: { parry: 0 }, clip: CLIPS.intro, id: 'b' + ++serial, t: 2.9, prev: 2.9 };
      set('intro');
      anim.play('intro', { from: 2.9, blend: 0.2 });
      return;
    }
    if (known) { say(known, { every: 0 }); return; }
    const m = game.memory, killer = m?.lastKiller;
    if (killer && ATTACKS[killer] && rng() < 0.55) {
      const A = ATTACKS[killer];
      if (A.weight[boss.phase - 1] > 0) { opening = killer; if (!A.range || A.range[1] < 11) wait = 1.4; say('sameAgain', { chance: 0.8 }); return; }
    }
    if (m?.deaths) say('again', { chance: 0.75 });
  }

  // How you fought last night: the thing she had to point out most often.
  function recall() {
    let best = null, most = 1;
    for (const k in night) {
      const n = night[k] * (k === 'bitten' ? 9 : 1);         // nobody forgets that
      if (n > most && LINES['night_' + k]) { most = n; best = 'night_' + k; }
    }
    return rng() < 0.6 ? best : null;
  }

  function entrance() {
    const r = run;
    tickRun();
    const land = mark('intro', 'land', 1.8);
    if (cross(r, land)) {
      fx()?.burst?.('land', at(0.1), { power: 1.4 });
      fx()?.burst?.('feathers', at(1), { power: 2 });
      fx()?.ring?.(at(0.1), { radius: 11, color: 0xdfe6ff, time: 0.8 });
      game.world?.ripple?.(pos.x, pos.z, 1.4);
      game.shake?.(0.6, 0.5);
      emit('boss:land', { pos: at(0) });
      emit('land', { pos: at(0), strength: 1 });
    }
    if (cross(r, 2.7)) say(r.hello ?? 'first', { every: 0 });
    // she curtsies. From here on you may be rude.
    if (cross(r, 3.0)) emit('boss:ready', { pos: at() });
    if (cross(r, 5.2) && courtesy && !offended && player().alive) {
      const p = player();
      emit('boss:courtesy', { pos: at() });
      say('manners', { every: 0 });
      v.set(p.pos.x - pos.x, 0, p.pos.z - pos.z);
      const d = v.length(); v.normalize();
      const spot = pos.clone().addScaledVector(v, Math.max(2, Math.min(d - 1.5, 6)));
      game.teeth?.pay(spot);
      fx()?.burst?.('coin', spot.setY(0.8), { power: 0.8 });
    }
    if (anim.done || r.t >= r.clip.dur - 0.02) toNeutral(0.5);
  }

  // Still scenes for the menu.
  function pose(name) {
    if (name === 'title') {
      reset();
      set('title');
      pos.set(-0.5, 0, 3.97); boss.yaw = -0.124;             // between the moon and the sleeper
    }
  }

  // ------------------------------------------------------------------ being hit

  function takeHit(hit) {
    if (boss.state === 'beaten') {
      if (run.t < 0.6) return 'immune';
      // the first stroke of the riposte only opens her, the second one answers her question
      if (hit.kind === 'riposte' && !run.opened) { run.opened = true; model.flash?.(1, 0xffffff); return 'crit'; }
      die(hit);
      return 'crit';
    }
    if (!boss.alive || boss.state === 'paid' || boss.state === 'phase' || boss.state === 'title' || boss.state === 'dormant' || boss.state === 'triumph') return 'immune';
    if (boss.state === 'intro') {
      if (run.t < 3) return 'immune';
      // hit her in the middle of a curtsy, would you
      offended = true;
      notice('rude', 'rude', { every: 0 });
      hurt(hit, 1);
      toNeutral(0.05);
      opening = toPlayer() < 4.5 ? 'backhand' : 'thrust';
      if (opening === 'backhand') { opening = null; start('sweep2', { quick: true }); }
      return 'hit';
    }

    const met = ward.meet(hit);
    if (met) return met;

    let mul = 1, crit = false;
    const dir = angleDiff(boss.yaw, Math.atan2(player().pos.x - pos.x, player().pos.z - pos.z));
    const tossed = hit.kind === 'tooth' || hit.kind === 'maw';   // not his blade: something he sent, or led her under
    const back = Math.abs(dir) > 100 * DEG && !tossed;
    if (hit.part === 'head') { mul = 1.4; crit = true; }
    if (boss.state === 'kneel') { if (hit.kind !== 'riposte') mul *= 1.2; else crit = true; }
    if (boss.state === 'gag') { crit = true; if (hit.kind !== 'riposte') mul *= 1.5; }
    if (run?.stuck) mul *= 1.15;
    if (hit.kind === 'art' || hit.kind === 'charge') crit = true;

    // from behind you are cutting wings
    let side = hit.part === 'wingL' ? 'L' : hit.part === 'wingR' ? 'R' : back && hit.part !== 'head' ? (dir > 0 ? 'L' : 'R') : null;
    if (side && boss.wings[side] <= 0) side = null;
    if (side) hit.part = 'wing' + side;

    // her mouth is wide open, and you put it right in there
    const fed = hit.kind === 'tooth' && boss.phase === 2 && boss.state === 'attack' && /^(scream|rain|spitback|pluck)$/.test(run.name);
    if (fed) { mul *= 2; crit = true; }

    const reaching = boss.state === 'collect' && run.t < run.close + 0.05;
    hurt(hit, mul);
    if (boss.state === 'beaten' || boss.state === 'phase') return 'crit';

    if (side) {
      boss.wings[side] -= hit.damage;
      if (boss.wings[side] <= 0) { tearWing(side, hit.pos); return 'crit'; }
    }
    if (boss.state === 'kneel' || boss.state === 'gag') return crit ? 'crit' : 'hit';

    boss.stance = Math.min(100, boss.stance + (hit.stance || 0) * (hit.kind === 'light' ? 0.6 : 1));
    if (fed) {
      boss.stance = Math.min(100, boss.stance + 40);
      emit('boss:choke', { pos: at(3) });
      say('fed', { every: 1 });
      habit.fed++;
      if (boss.stance >= 100) breakStance(); else stagger('swallow');
      return 'crit';
    }
    if (boss.state === 'taunt' && mood === 'preen') {
      emit('boss:caught', { pos: at() });
      stagger();
      return 'crit';
    }
    if (boss.state === 'attack' && run.name === 'pluck' && run.tooth && run.t < run.first && boss.stance < 100) {
      // she was still admiring it: it drops at her feet
      emit('boss:caught', { pos: at() });
      stagger();
      return 'crit';
    }
    if (reaching) {
      // caught with her hand out
      prey = null;
      boss.stance = Math.min(100, boss.stance + 45);
      emit('boss:caught', { pos: at() });
      if (boss.stance >= 100) { breakStance(); return 'crit'; }
      if (boss.stolen) { game.teeth?.spill(at(2.4), boss.stolen); boss.stolen = 0; model.setStolen?.(0); }
      stagger();
      return 'crit';
    }
    if (boss.stance >= 100 && boss.state !== 'hold') { breakStance(); return 'crit'; }

    // you hang on too long: she makes room
    if (hit.kind === 'maw') { say('loose', { every: 1 }); if (boss.solid && boss.state !== 'hold') stagger('bonk'); return 'crit'; }
    if (tossed) { say('returned', { every: 9, chance: 0.6 }); return crit ? 'crit' : 'hit'; }
    habit.greedy += hit.kind === 'light' ? 1 : 1.4;
    const over = boss.state === 'attack' && run.t > (run.clip.hits?.[run.clip.hits.length - 1]?.t1 ?? 1) + 0.25 && !run.stuck;
    if ((boss.state === 'neutral' || over) && habit.greedy > (boss.phase === 2 ? 3.2 : 3.8) && boss.debug.auto && evadeRest <= 0) {
      const shaft = hit.kind === 'light' && !back && ward.ready(habit.greedy, toPlayer()) && rng() < 0.65;
      habit.greedy = 0;
      evadeRest = 5;
      if (shaft) { notice('light', 'light', { every: 12 }); ward.raise(); return crit ? 'crit' : 'hit'; }
      notice('greedy', 'greedy', { every: 14 });
      if (back && !(cool.backhand > 0)) start('backhand');
      else if (rng() < 0.5 && !(cool.buffet > 0)) start('buffet');
      else evade('room', rng() < 0.6 || !boss.canFly ? (rng() < 0.5 ? 'coinfan' : 'thrust') : 'dive');
    } else if (boss.state === 'neutral') wait = Math.min(wait, 0.3);
    return crit ? 'crit' : 'hit';
  }

  function hurt(hit, mul) {
    hit.damage = Math.round((hit.damage || 0) * mul);
    sinceHurt = 0;
    boss.hp -= hit.damage;
    const heavy = clamp(hit.damage / 70, 0.25, 1.3);
    model.flash?.(clamp(0.35 + heavy * 0.4, 0, 1), 0xffffff);
    model.setDamage?.(1 - boss.hp / boss.maxHp);
    anim.hurt = clamp(boss.phase === 1 ? 2 * (1 - boss.hp / boss.maxHp) : 1 - 2 * boss.hp / boss.maxHp, 0, 1);
    if (hit.dir) anim.flinch(hit.dir.x, hit.dir.z, heavy, hit.part);
    if (boss.phase === 1 && boss.hp <= boss.maxHp * HALF) return unmask();
    if (boss.hp <= 0) return beaten();
  }

  // ------------------------------------------------------------------ every frame

  const manner = createManner(game, boss, anim);
  const ward = createWard(game, boss, anim, { set, stagger, toNeutral, start });
  function warding(dt) {
    vel.multiplyScalar(Math.exp(-5 * dt));
    turn(yawTo(player().pos), 90, dt);
    ward.update(dt);
  }
  const acts = { neutral, seek: seeking, collect: collecting, attack: attacking, hold: holding, gag: gagging, stagger: staggering, kneel: kneeling, evade: evading, ward: warding, taunt: taunting, phase: unmasking, death: dying, beaten: waiting, paid, triumph: triumphing, intro: entrance };

  function staggering(dt) {
    vel.multiplyScalar(Math.exp(-3 * dt));
    if (anim.done || stateT > reel) toNeutral(0.25);
  }
  function taunting(dt) {
    vel.multiplyScalar(Math.exp(-3 * dt));
    if (mood === 'laugh' || stateT < 0.4) turn(yawTo(player().pos), 120, dt);
    const gasp = mark('preen', 'gasp', 1.62);
    if (mood === 'preen' && stateT >= gasp && stateT - dt < gasp) say('vain', { every: 0 });
    if (anim.done || stateT > CLIPS[mood].dur) toNeutral(0.1);
  }

  function update(dt) {
    if (dt <= 0) return;
    stateT += dt;
    if (player()?.pos) {
      if (game.state === 'fight') observe(dt);
      if (game.state === 'dead' && boss.state !== 'triumph' && boss.state !== 'hold' && (boss.state === 'neutral' || boss.state === 'seek' || boss.state === 'evade')) triumph();
      acts[boss.state]?.(dt);
    }
    if (boss.state === 'attack' || boss.state === 'collect') vel.multiplyScalar(Math.exp(-7 * dt));
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    clampArena(pos);
    keepApart(dt);
    pos.y = damp(pos.y, ground(pos.x, pos.z), 12, dt);

    model.root.position.copy(pos);
    model.root.rotation.y = boss.yaw;
    look.copy(player()?.pos ?? pos).y += 1.3;
    manner.update(dt, look, prey);
    model.lookAt = look;
    const flying = boss.state === 'attack' && !boss.solid;
    anim.update(dt, { vx: flying ? 0 : vel.x, vz: flying ? 0 : vel.z, look });
    model.root.updateMatrixWorld(true);
    model.setRot?.(game.rot?.her ?? 0);
    model.update(dt, game.time);
    if (boss.state === 'attack') strikes();
    boxes();
    hz.update(dt);
  }

  // She does not stand inside the knight either.
  function keepApart(dt) {
    if (!boss.solid || !player()?.alive || boss.state === 'hold') return;
    const p = player(), d = toPlayer(), min = boss.radius + 0.5;
    if (d < min && d > 0.01) {
      const k = ((min - d) / d) * Math.min(1, dt * 8);
      pos.x -= (p.pos.x - pos.x) * k; pos.z -= (p.pos.z - pos.z) * k;
    }
  }

  function boxes() {
    world(J.hips, a); world(J.chest, b);
    box.body.a.set(a.x, Math.max(pos.y + 0.5, a.y - 2.1), a.z);
    box.body.b.copy(b);
    world(J.neck, box.head.a); world(P.mask ?? P.mouth, box.head.b);
    boss.head.copy(box.head.b);
    for (const s of ['L', 'R']) {
      world(J['wingU' + s], box['wing' + s].a);
      world(P['wingTip' + s], v);
      box['wing' + s].b.copy(box['wing' + s].a).lerp(v, 0.6);
      box['wing' + s].r = boss.wings[s] > 0 ? 0.4 : -9;
    }
    boss.lockPoint.copy(b).lerp(a, 0.35);
    if (boss.state === 'kneel' || boss.state === 'gag' || run?.stuck) boss.lockPoint.lerp(box.head.a, 0.4);
  }

  function reset() {
    hz.clear();
    pos.copy(HOME); vel.set(0, 0, 0);
    boss.maxHp = Math.round(MAX_HP * (1 + 0.08 * ((game.night || 1) - 1)));   // every morning costs her pride, and makes her harder
    boss.yaw = 0; boss.hp = boss.maxHp; boss.stance = 0; boss.phase = 1; boss.alive = true; boss.stolen = 0; boss.executable = false;
    boss.wings.L = boss.wings.R = WING_HP; boss.solid = true; boss.radius = 1.1; boss.attack = null;
    run = null; prey = null; opening = null; wait = 1; lastBlow = sinceHurt = sinceTaken = 9; evadeRest = 0;
    for (const k in cool) delete cool[k];
    recent.length = storm.length = 0;
    const side = habit.side * 0.8;                         // left or right: that one she never forgets
    for (const k in habit) habit[k] = 0;
    if (Math.abs(side) > 0.6) { habit.side = side; habit.sides = 3; }
    boss.debug.auto = true;
    model.reset?.(1);
    model.setDamage?.(0); model.setStolen?.(0);
    anim.reset();
    manner.reset();
    ward.reset();
    anim.base('p1');
    game.world?.setPhase?.(1, { instant: true });
    set('dormant');
  }

  reset();
  return boss;
}
