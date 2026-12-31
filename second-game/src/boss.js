// Odontia's mind: what she does, when, and why. Her body lives in bossModel.js, her timings in bossMoves.js.
// She watches the player: how far, how greedy, how often they roll, drink, parry or hide behind her, and answers it.
import * as THREE from 'three';
import { MOVES } from './bossMoves.js';

const { Vector3 } = THREE;
const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => t * t * (3 - 2 * t);
const rand = (a, b) => a + Math.random() * (b - a);

const PHASE_AT = [1, 1, 0.66, 0.3];            // share of her health where phase 2 and 3 begin
const PACE = [1, 1, 1.07, 1.14];               // clip speed per phase
const REST = [0, [0.95, 1.5], [0.6, 1.1], [0.35, 0.8]];
const CHAIN_CHANCE = [0, [0.72, 0.4, 0.1], [0.85, 0.6, 0.35, 0.1], [0.92, 0.75, 0.5, 0.3]];
const TURN = [0, 3.6, 4.2, 4.8];               // how fast she turns while winding up, rad/s

// moment in a clip from which the next one may begin
const CHAIN_AT = {
  sweepR: 1.16, sweepL: 0.96, swat: 0.74, thrust: 1.42, hook: 1.92, spin: 2.05, gust: 1.45, backhop: 0.62,
  sidestepL: 0.56, sidestepR: 0.56, coinFan: 1.2, floss: 2.0, toothfall: 1.35,
};
const ATTACKS = new Set(['sweepR', 'sweepL', 'overhead', 'hook', 'thrust', 'spin', 'swat', 'snatch', 'flurry', 'coinFan', 'gust', 'floss', 'toothfall', 'dive']);
const BOUNCES = new Set(['overhead', 'thrust', 'hook', 'flurry']);   // a parry on these throws her off balance at once

export function createBoss(G) {
  const model = () => G.bossModel;
  const T1 = new Vector3(), T2 = new Vector3(), T3 = new Vector3(), HIT_DIR = new Vector3();

  const boss = {
    pos: new Vector3(0, 0, -5), yaw: 0, hoverY: 0, vel: new Vector3(),
    maxHp: 5200, hp: 5200, maxPosture: 140, posture: 0, phase: 1,
    state: 'dormant', attack: null, attackSeq: 0, attackT: 0, attackPhase: '', staggered: false, alive: true,
    hoard: 0, radius: 1.0, lastHitMove: null, critOpen: false, parriedUntil: 0,
    hurt: [
      { pos: new Vector3(), r: 1.0, part: 'body' },
      { pos: new Vector3(), r: 0.95, part: 'body' },
      { pos: new Vector3(), r: 0.75, part: 'body' },
      { pos: new Vector3(), r: 0.55, part: 'head' },
    ],
    shots: [], lines: [],
  };
  boss.hurtSpheres = () => boss.hurt;

  // ------------------------------------------------------------------ what she knows about you
  const mind = {
    rest: 1, strafe: 1, strafeT: 0, chain: 0, last: '', last2: '', cool: {}, stateT: 0,
    rolls: 0, parries: 0, hug: 0, far: 0, greed: 0, punish: 0, tooth: null, sinceHit: 9, collectDmg: 0, thrown: 0,
  };
  let run = null;                 // the clip that is playing: { name, m, t, speed, wins, ... }
  let after = null;               // what to do when it ends
  let waves = [];                 // expanding rings from slams
  let flinchT = 0;

  const P = () => G.player;
  const playerPos = () => (G.player && G.player.pos) || T3.set(0, 0, 6);
  const dist = () => { const p = playerPos(); return Math.hypot(p.x - boss.pos.x, p.z - boss.pos.z); };
  const bearing = () => { const p = playerPos(); return Math.atan2(p.x - boss.pos.x, p.z - boss.pos.z); };
  const offAngle = () => wrap(bearing() - boss.yaw);
  const forward = (out, a = 0) => out.set(Math.sin(boss.yaw + a), 0, Math.cos(boss.yaw + a));
  const point = (name, out, up = 2) => {
    const o = model()?.points?.[name];
    if (o?.getWorldPosition) return o.getWorldPosition(out);
    return out.copy(boss.pos).setY(boss.hoverY + up);
  };
  boss.lockPoint = (out = new Vector3()) => out.set(boss.pos.x, boss.hoverY + (boss.staggered ? 1.5 : 2.5), boss.pos.z);

  // ------------------------------------------------------------------ playing clips
  function play(name, { speed, then = null, fade = 0.14 } = {}) {
    const m = MOVES[name];
    let s = speed ?? (ATTACKS.has(name) ? PACE[boss.phase] : 1);
    // her blows land on the beat of the waltz: the clip runs a few percent faster or slower
    const impact = m.fall ? m.fall.t1 : m.hits?.[0]?.t0;
    if (ATTACKS.has(name) && impact && G.music?.sync) s *= (impact / s) / G.music.sync(impact / s);
    run = {
      name, m, t: 0, speed: s, glint: 0, fired: false, taken: false, moved: 0, target: new Vector3(),
      wins: (m.hits || []).map((h) => ({ ...h, live: false, done: false, a: h.from * RAD, glinted: false })),
    };
    after = then;
    boss.attack = ATTACKS.has(name) ? name : null;
    boss.attackT = 0;
    boss.attackPhase = boss.attack ? 'windup' : '';
    model()?.play?.(name, { speed: s, fade });
    if (boss.attack) {
      boss.attackSeq++;
      mind.last2 = mind.last; mind.last = name;
      const first = m.hits ? m.hits[0].t0 : m.cut || m.cast || 0.8;
      G.emit('boss:telegraph', {
        attack: name, name, time: first / s, pos: boss.pos, phase: boss.phase,
        parryable: !!(m.hits && m.hits[0].parry) || name === 'coinFan', unblockable: !!(m.hits && m.hits[0].red),
      });
    }
    return run;
  }
  function setState(s) { boss.state = s; mind.stateT = 0; }

  function attack(name) {
    setState('attack');
    play(name);
    mind.cool[name] = G.time;
  }

  // ------------------------------------------------------------------ hitting the player
  function strike(h, info) {
    const p = P();
    if (!p || !p.takeHit || G.state !== 'fight') return 'ignored';
    HIT_DIR.set(playerPos().x - (info.from || boss.pos).x, 0, playerPos().z - (info.from || boss.pos).z);
    if (HIT_DIR.lengthSq() < 1e-4) forward(HIT_DIR);
    HIT_DIR.normalize();
    const move = info.move || (run && run.name) || '', before = boss.lastHitMove;
    boss.lastHitMove = move;
    const res = p.takeHit({
      dmg: h.dmg, dir: HIT_DIR.clone(), kind: info.kind || (h.grab ? 'grab' : h.dmg >= 6 ? 'heavy' : 'light'),
      knock: info.knock ?? (h.pull || (h.dmg >= 6 ? 9 : 5)), pull: !!h.pull, grab: !!h.grab, parryable: !!h.parry, unblockable: !!(h.red || h.grab),
      attacker: boss, move, id: move,
    }) || 'ignored';
    if (res !== 'hit' && res !== 'dead') boss.lastHitMove = before;
    else {
      if (move === grudge.move) grudge.hurt = true;
      G.emit('boss:landed', { attack: move, pos: playerPos(), dmg: h.dmg });
    }
    return res;
  }

  function onParried(heavy) {
    mind.parries++;
    addPosture(heavy ? 30 : 20);
    if (boss.staggered || !run) return;
    G.emit('boss:parried', { pos: boss.pos, attack: run.name });
    model()?.flinch?.(0.8);
    run.parried = (run.parried || 0) + 1;
    run.wait = 0.2;                       // steel locked for a moment
    boss.parriedUntil = G.time + 1.2;     // and she thinks twice before going on
    if (BOUNCES.has(run.name) || run.parried + mind.chain >= 2) {
      for (const w of run.wins) w.done = true;
      setState('parried');
      play('parried');
    }
  }

  function testWindow(w, prev, t) {
    if (w.done || t < w.t0) return;
    const p = playerPos();
    const pr = P()?.radius ?? 0.45;
    const dx = p.x - boss.pos.x, dz = p.z - boss.pos.z;
    const d = Math.hypot(dx, dz);
    let touch = false;

    if (w.shape === 'arc') {
      const from = w.from * RAD, to = w.to * RAD;
      const k0 = clamp((prev - w.t0) / (w.t1 - w.t0), 0, 1), k1 = clamp((t - w.t0) / (w.t1 - w.t0), 0, 1);
      const a0 = from + (to - from) * k0, a1 = from + (to - from) * k1;
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      const pad = Math.min(0.5, Math.asin(clamp(pr / Math.max(d, 0.5), 0, 1)));
      const th = wrap(Math.atan2(dx, dz) - boss.yaw);
      if (d > w.r0 - pr && d < w.r1 + pr * 0.4) {
        for (let k = -1; k <= 1; k++) if (th + k * Math.PI * 2 > lo - pad && th + k * Math.PI * 2 < hi + pad) touch = true;
      }
    } else if (w.shape === 'line') {
      const f = dx * Math.sin(boss.yaw) + dz * Math.cos(boss.yaw);
      const s = dx * Math.cos(boss.yaw) - dz * Math.sin(boss.yaw);
      touch = f > -0.3 && f < w.len + pr * 0.5 && Math.abs(s) < w.w / 2 + pr;
    } else if (w.shape === 'circle') {
      const cx = boss.pos.x + Math.sin(boss.yaw) * w.fwd, cz = boss.pos.z + Math.cos(boss.yaw) * w.fwd;
      touch = Math.hypot(p.x - cx, p.z - cz) < w.r + pr * 0.6;
    }

    if (touch) {
      const res = strike(w, {});
      w.done = true;
      if (res === 'parried') onParried(w.dmg >= 5);
      else if (res === 'hit' || res === 'dead') {
        // the point and the shockwave of one slam are one mistake, not two
        if (w.shape === 'line') for (const o of run.wins) if (o.slam && Math.abs(o.t0 - w.t0) < 0.3) o.done = true;
        if (w.grab && res === 'hit') caught();
      }
    }
    if (t >= w.t1) w.done = true;
  }

  // ------------------------------------------------------------------ the pliers: Say Aah
  function caught() {
    setState('grab');
    boss.vel.set(0, 0, 0);
    play('snatchHit');
    G.emit('boss:grab', { pos: boss.pos });
  }
  const GRIP = new Vector3();
  function holdPlayer() {
    const p = P();
    if (!p || !p.pos) return;
    const m = run.m, t = run.t;
    if (t < m.releaseAt && !run.fired) p.grabPoint = point('pliers', GRIP, 2.6);
    if (!run.taken && t >= m.takeAt) {
      // the only teeth you can never win back. She pays for them on the spot.
      run.taken = true;
      boss.lastHitMove = 'snatch';
      const n = Math.min(3, Math.max(0, p.teeth - 1));
      p.teeth -= n;
      G.emit('boss:yank', { pos: p.pos, n });
      G.shake(0.6, 0.35); G.hitstop(0.09);
      if (n) { boss.onTooth(n); G.emit('tooth:collected', { pos: p.pos, n }); p.gainCoin?.(n, p.pos); }
    }
    if (!run.fired && t >= m.releaseAt) {
      run.fired = true;
      p.release?.({ dmg: 5, dir: forward(HIT_DIR).clone(), knock: 11, move: 'snatch' });
    }
  }

  // ------------------------------------------------------------------ things she throws, drops and strings
  function castCoins() {
    const n = boss.phase === 1 ? 5 : 7;
    const spread = boss.phase === 1 ? 0.95 : 1.25;
    point('handL', T1, 2.2);
    const start = T1.clone(); start.y = clamp(start.y, 1.2, 2.6);
    const p = playerPos();
    const base = Math.atan2(p.x - start.x, p.z - start.z);
    for (let i = 0; i < n; i++) {
      const a = base + (i / (n - 1) - 0.5) * spread;
      const speed = 15 + boss.phase;
      const flight = Math.max(0.25, Math.hypot(p.x - start.x, p.z - start.z) / speed);
      boss.shots.push({
        kind: 'coin', pos: start.clone(), vel: new Vector3(Math.sin(a) * speed, (1.15 - start.y) / flight, Math.cos(a) * speed),
        alive: true, t: 0, spin: Math.random() * 6, r: 0.32, friendly: false,
      });
    }
    mind.thrown++;
    G.emit('boss:projectile', { pos: start, kind: 'coin', n });
  }
  function dropMolar(x, z, delay) {
    const r = Math.hypot(x, z), lim = 22.5;
    if (r > lim) { x *= lim / r; z *= lim / r; }
    boss.shots.push({ kind: 'molar', pos: new Vector3(x, 26, z), vel: new Vector3(), alive: true, t: -delay, fall: 1.25, r: 1.55, told: false, spin: Math.random() * 6, target: new Vector3(x, 0, z) });
  }
  function castMolars() {
    const p = playerPos(), v = P()?.vel;
    const n = boss.phase === 2 ? 9 : 13;
    dropMolar(p.x + (v ? v.x * 0.9 : 0), p.z + (v ? v.z * 0.9 : 0), 0.1);
    for (let i = 1; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = 2.6 + Math.sqrt(Math.random()) * 9;
      dropMolar(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, 0.15 + i * 0.16);
    }
    // two that go where you will be, not where you are
    for (let i = 0; i < 2; i++) boss.shots.push({ kind: 'molar', chase: true, pos: new Vector3(0, 26, 0), vel: new Vector3(), alive: true, t: -(0.9 + i * 0.9), fall: 1.25, r: 1.55, told: false, spin: 0, target: new Vector3() });
  }
  function castFloss(second) {
    const p = playerPos();
    const base = second ? run.flossAngle + Math.PI / 2 : bearing() + rand(-0.5, 0.5);
    run.flossAngle = base;
    const n = boss.phase >= 3 ? 7 : 5, gap = 3.3;
    const dx = Math.sin(base), dz = Math.cos(base);       // direction of the threads
    const cutAt = (run.m.cut - run.m.cast) / run.speed;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * gap;
      const cx = p.x + dz * off, cz = p.z - dx * off;
      const b = cx * dx + cz * dz, c = cx * cx + cz * cz - 24 * 24, disc = b * b - c;
      if (disc <= 0) continue;
      const s = Math.sqrt(disc);
      const line = { a: new Vector3(cx + dx * (-b - s), 0.9, cz + dz * (-b - s)), b: new Vector3(cx + dx * (-b + s), 0.9, cz + dz * (-b + s)), t: 0, cutAt, done: false, alive: true };
      boss.lines.push(line);
    }
    G.emit('boss:floss', { pos: boss.pos, time: cutAt, lines: boss.lines });
  }
  function castGust(power = 11, radius = 7.5) {
    G.emit('boss:gust', { pos: boss.pos, yaw: boss.yaw, r: radius });
    G.shake(0.35, 0.4);
    const d = dist();
    if (d < radius && Math.abs(offAngle()) < 1.9) {
      strike({ dmg: 0, parry: false }, { kind: 'gust', knock: power * (1 - 0.45 * d / radius), move: 'gust' });
    }
    G.pickups?.blow?.(boss.pos, radius + 2, power);
  }
  // knocked out of the sky: she drops from wherever she was, and only lies open once she is down
  let fallV = 0;
  function drop() {
    if (boss.hoverY <= 1) { boss.hoverY = 0; return; }
    run?.circle?.cancel?.();
    boss.falling = true; fallV = 0;
  }
  function falling(dt) {
    fallV += 34 * dt;
    boss.hoverY = Math.max(0, boss.hoverY - fallV * dt);
    if (boss.hoverY > 0) return;
    boss.falling = false;
    if (boss.staggered) boss.critOpen = true;
    G.emit('boss:land', { pos: boss.pos.clone() });
    slam(boss.pos, 2.4, false);
  }

  function slam(pos, r, heavy) {
    G.emit('boss:slam', { pos: pos.clone(), r, heavy, attack: run?.name });
    G.shake(heavy ? 0.9 : 0.55, heavy ? 0.55 : 0.35);
    G.rumble?.(heavy ? 1 : 0.6, 0.5, heavy ? 320 : 180);
  }

  function updateShots(dt) {
    const p = playerPos(), pr = P()?.radius ?? 0.45;
    for (const s of boss.shots) {
      s.t += dt;
      if (s.kind === 'coin') {
        s.pos.addScaledVector(s.vel, dt);
        s.spin += dt * 18;
        if (s.pos.y < 0.9 && !s.friendly) { s.pos.y = 0.9; s.vel.y = 0; }
        if (s.friendly) {
          // your parry sent it home
          T1.set(boss.pos.x - s.pos.x, boss.hoverY + 2.2 - s.pos.y, boss.pos.z - s.pos.z);
          const d = T1.length();
          s.vel.copy(T1.multiplyScalar(26 / Math.max(d, 0.01)));
          if (d < 1.2) {
            s.alive = false;
            boss.takeHit({ dmg: 45, posture: 16, kind: 'coin', point: s.pos.clone(), dir: s.vel.clone().normalize() });
          }
        } else if (Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < s.r + pr && Math.abs((p.y || 0) + 1 - s.pos.y) < 1.4) {
          const res = strike({ dmg: 2, parry: true }, { kind: 'projectile', knock: 2.5, move: 'coinFan', from: T2.copy(s.pos).addScaledVector(s.vel, -0.1) });
          if (res === 'parried') { s.friendly = true; s.t = 0; G.emit('boss:coinReturned', { pos: s.pos }); }
          else if (res === 'hit' || res === 'dead') { s.alive = false; G.emit('boss:projectileHit', { pos: s.pos.clone(), kind: 'coin' }); }
          else if (res !== 'dodged') s.alive = s.t < 3;
        }
        if (s.t > 3 || Math.hypot(s.pos.x, s.pos.z) > 25) { if (s.alive) G.emit('boss:projectileHit', { pos: s.pos.clone(), kind: 'coin' }); s.alive = false; }
      } else {
        if (s.t < 0) continue;
        if (!s.told) {
          s.told = true;
          if (s.chase) { const v = P()?.vel; s.target.set(p.x + (v ? v.x * 0.7 : 0), 0, p.z + (v ? v.z * 0.7 : 0)); s.pos.set(s.target.x, 26, s.target.z); }
          G.fx?.telegraphCircle?.(s.target, s.r, s.fall);
        }
        const k = clamp((s.t - s.fall * 0.52) / (s.fall * 0.48), 0, 1);
        s.pos.y = 26 * (1 - k * k) + 0.4;
        s.spin += dt * 3;
        if (s.t >= s.fall) {
          s.alive = false;
          G.emit('boss:projectileHit', { pos: s.target.clone(), kind: 'molar', r: s.r });
          G.shake(0.25, 0.2);
          if (Math.hypot(p.x - s.target.x, p.z - s.target.z) < s.r + pr * 0.5) strike({ dmg: 4, parry: false }, { kind: 'aoe', knock: 5, move: 'toothfall', from: s.target });
        }
      }
    }
    for (let i = boss.shots.length - 1; i >= 0; i--) if (!boss.shots[i].alive) boss.shots.splice(i, 1);

    for (const l of boss.lines) {
      l.t += dt;
      if (!l.done && l.t >= l.cutAt) {
        l.done = true;
        const abx = l.b.x - l.a.x, abz = l.b.z - l.a.z;
        const k = clamp(((p.x - l.a.x) * abx + (p.z - l.a.z) * abz) / (abx * abx + abz * abz), 0, 1);
        const cx = l.a.x + abx * k, cz = l.a.z + abz * k;
        if (Math.hypot(p.x - cx, p.z - cz) < 0.3 + pr) strike({ dmg: 4, parry: false }, { kind: 'aoe', knock: 3, move: 'floss', from: T2.set(cx, 0, cz) });
      }
      if (l.t > l.cutAt + 0.35) l.alive = false;
    }
    for (let i = boss.lines.length - 1; i >= 0; i--) if (!boss.lines[i].alive) boss.lines.splice(i, 1);

    for (const w of waves) {
      w.t += dt;
      const R = w.t * w.speed;
      const d = Math.hypot(p.x - w.x, p.z - w.z);
      if (!w.done && Math.abs(d - R) < 0.55 + w.speed * dt * 0.5 && R > 4) {
        const res = strike({ dmg: w.dmg, parry: false }, { kind: 'aoe', knock: 5, move: 'dive', from: T2.set(w.x, 0, w.z) });
        if (res !== 'ignored') w.done = true;
      }
    }
    waves = waves.filter((w) => w.t * w.speed < w.r);
  }

  // ------------------------------------------------------------------ choosing
  function pick(options) {
    let sum = 0;
    for (const o of options) {
      let w = Math.max(0, o[1]);
      if (o[0] === mind.last) w *= 0.35; else if (o[0] === mind.last2) w *= 0.7;
      const since = G.time - (mind.cool[o[0]] ?? -99);
      const need = { dive: 13, floss: 15, toothfall: 18, snatch: 9, flurry: 9, gust: 9, coinFan: 5, spin: 4, hook: 5 }[o[0]] || 0;
      if (since < need) w = 0;
      o[2] = w; sum += w;
    }
    if (sum <= 0) return null;
    let r = Math.random() * sum;
    for (const o of options) { r -= o[2]; if (r <= 0) return o[0]; }
    return options[0][0];
  }

  // She remembers what killed you, and opens the next fight with it. Get past it this time and she pays.
  const grudge = { move: null, state: 'none', until: 0, hurt: false };
  const LATER = { flurry: 2, dive: 2, floss: 2, toothfall: 2 };
  const NEAR = { sweepR: 7, sweepL: 6.4, overhead: 6.8, thrust: 9.5, hook: 6.6, spin: 6, snatch: 7, coinFan: 13, flurry: 8, dive: 22, floss: 14, toothfall: 22 };
  function remember() {
    if (grudge.state !== 'waiting' || (LATER[grudge.move] || 1) > boss.phase) return false;
    if (dist() > NEAR[grudge.move] && mind.stateT < 7) { mind.rest = 0.1; return true; }
    grudge.state = 'open'; grudge.hurt = false;
    mind.greeted = true; mind.chain = 9;
    attack(grudge.move);
    grudge.until = G.time + run.m.dur + (LATER[grudge.move] && grudge.move !== 'flurry' ? 1.6 : 0.2);
    G.emit('boss:remembers', { attack: grudge.move, pos: boss.pos });
    return true;
  }
  function forgive() {
    if (grudge.state !== 'open' || G.time < grudge.until) return;
    grudge.state = 'done';
    if (grudge.hurt || !P()?.alive) return;
    P().gainCoin?.(1, boss.pos);
    G.emit('boss:learned', { attack: grudge.move, pos: boss.pos });
  }

  function choose() {
    if (remember()) return;
    const d = dist(), ang = Math.abs(offAngle()), ph = boss.phase;
    const behind = ang > 1.9, roll = Math.min(3, mind.rolls), parry = Math.min(3, mind.parries), greed = mind.greed;

    // a tooth on the floor is hard to resist
    const tooth = G.pickups?.nearestTooth?.(boss.pos);
    if (tooth && G.time - (mind.cool.collect ?? -99) > 11 && Math.random() < 0.6) {
      const td = Math.hypot(tooth.pos.x - boss.pos.x, tooth.pos.z - boss.pos.z);
      if (td < 10 && d > 3) { mind.cool.collect = G.time; mind.tooth = tooth; setState('greed'); G.emit('boss:greed', { pos: tooth.pos }); return; }
    }
    let name;
    if (d < 3.5) {
      name = pick([
        ['sweepR', behind ? 0.5 : 2.6], ['swat', behind ? 3 : 1.8], ['spin', behind ? 4 : 0.9 + mind.hug * 0.4],
        ['overhead', behind ? 0 : 1.1], ['snatch', behind ? 0 : 0.8 + parry * 0.7], ['hook', behind ? 0 : 0.6 + roll * 0.5],
        ['gust', mind.hug > 3 ? 2.4 : 0.4], ['backhop', 0.7 + greed * 0.7], ['flurry', ph >= 2 && !behind ? 1.1 : 0],
      ]);
    } else if (d < 8.2) {
      name = pick([
        ['sweepR', d < 7 ? 2.6 : 0.8], ['thrust', 1.9], ['hook', d < 6.5 ? 1 + roll * 0.7 : 0], ['snatch', 1 + parry * 0.7],
        ['overhead', d < 7 ? 1.4 : 0.4], ['coinFan', 0.7], ['sidestepL', 0.45], ['sidestepR', 0.45],
        ['flurry', ph >= 2 ? 1.7 : 0], ['dive', ph >= 2 ? 0.7 : 0], ['floss', ph >= 2 ? 0.7 : 0], ['toothfall', ph >= 3 ? 1 : ph === 2 ? 0.4 : 0],
      ]);
    } else {
      name = pick([
        ['thrust', d < 13 ? 2.6 : 0], ['coinFan', 2], ['dive', ph >= 2 ? 2.2 : 0], ['floss', ph >= 2 ? 1.3 : 0],
        ['toothfall', ph >= 2 ? 1.3 : 0], ['walk', d > 12 ? 2 : 0.8],
      ]);
    }
    if (!mind.greeted) {
      if (d > 7 && mind.stateT < 6) { mind.rest = 0.1; return; }
      mind.greeted = true; name = 'sweepR';
    }
    if (!name || name === 'walk') { mind.rest = rand(0.4, 0.9); mind.strafeT = 0; return; }
    mind.chain = 0;
    attack(name);
  }

  // She does not finish a combo because it was written down, but because of where you are now.
  function chainNext() {
    const chances = CHAIN_CHANCE[boss.phase];
    let chance = chances[mind.chain] ?? 0;
    if (G.time < (boss.parriedUntil || 0)) chance *= 0.55;
    const d = dist(), behind = Math.abs(offAngle()) > 1.9;
    const hop = run.name === 'backhop' || run.name.startsWith('sidestep') || run.name === 'gust';
    if (!hop && Math.random() > chance) return null;
    const rolling = P()?.state === 'roll' || P()?.state === 'dodge';
    let o;
    switch (run.name) {
      case 'sweepR': o = behind ? [['spin', 2], ['swat', d < 3.2 ? 2 : 0]] : [['sweepL', 3.2], ['hook', rolling ? 1.6 : 0.3], ['overhead', boss.phase >= 2 ? 0.7 : 0.2]]; break;
      case 'sweepL': o = behind ? [['spin', 2], ['swat', d < 3.2 ? 2 : 0]] : [['overhead', 2], ['sweepR', 1], ['spin', 0.8], ['snatch', 0.8], ['hook', rolling ? 1.4 : 0.6]]; break;
      case 'swat': o = [['sweepR', 1.6], ['backhop', 1], ['snatch', 0.7], ['spin', behind ? 2 : 0.3]]; break;
      case 'thrust': o = behind || d < 3 ? [['swat', 1.4], ['spin', 1.4]] : [['sweepL', 2], ['snatch', 0.6]]; break;
      case 'hook': o = d < 3.4 ? [['swat', 2], ['spin', 1]] : [['sweepR', 1]]; break;
      case 'backhop': o = [['thrust', 2], ['coinFan', 1.6], ['dive', boss.phase >= 2 ? 1.2 : 0]]; break;
      case 'sidestepL': case 'sidestepR': o = [['sweepR', 1.4], ['thrust', 1.4], ['overhead', 0.7], ['snatch', 0.8]]; break;
      case 'gust': o = [['thrust', 1.4], ['coinFan', 1], ['floss', boss.phase >= 2 ? 1 : 0]]; break;
      case 'coinFan': o = [['thrust', boss.phase >= 2 ? 1.2 : 0.4], ['coinFan', 0]]; break;
      case 'spin': o = boss.phase >= 3 ? [['overhead', 1]] : []; break;
      case 'toothfall': o = [['thrust', 1], ['coinFan', 0.6], ['sweepR', d < 6 ? 1 : 0]]; break;
      default: o = [];
    }
    if (d > 7.5) o = o.filter(([n]) => n === 'thrust' || n === 'coinFan' || n === 'dive' || n === 'floss');
    return o.length ? pick(o) : null;
  }

  // ------------------------------------------------------------------ moving
  function turnTo(a, rate, dt) { boss.yaw += clamp(wrap(a - boss.yaw), -rate * dt, rate * dt); boss.yaw = wrap(boss.yaw); }
  function clampArena() {
    const r = Math.hypot(boss.pos.x, boss.pos.z), lim = (G.arenaRadius || 24) - 1.8;
    if (r > lim) { boss.pos.x *= lim / r; boss.pos.z *= lim / r; }
  }
  // root motion between two frames of a clip, stopping short of the player
  function rootMotion(l, prev, t, side) {
    const k = (x) => { const u = clamp((x - l.t0) / (l.t1 - l.t0), 0, 1); return 1 - (1 - u) * (1 - u); };
    const step = l.dist * (k(t) - k(prev));
    if (!step) return;
    const a = boss.yaw + (side ? Math.PI / 2 : 0);
    if (!side && step > 0 && dist() - step < 2.3 && Math.abs(offAngle()) < 1.2) return;
    boss.pos.x += Math.sin(a) * step; boss.pos.z += Math.cos(a) * step;
  }

  function neutral(dt) {
    const d = dist();
    turnTo(bearing(), 2.9 + boss.phase * 0.5, dt);
    mind.strafeT -= dt;
    if (mind.strafeT <= 0) { mind.strafeT = rand(0.8, 2); mind.strafe = Math.random() < 0.5 ? -1 : 1; }
    const fast = 1 + (boss.phase - 1) * 0.16;
    let vf = 0, vs = 0;
    if (d > 11) vf = 7.2 * fast; else if (d > 5.6) vf = 3.6 * fast; else if (d < 3.2) vf = -1.9;
    if (d < 8.5) vs = mind.strafe * (d < 3.2 ? 1.1 : 2.1) * fast;
    T1.set(Math.sin(boss.yaw) * vf + Math.cos(boss.yaw) * vs, 0, Math.cos(boss.yaw) * vf - Math.sin(boss.yaw) * vs);
    boss.vel.lerp(T1, 1 - Math.exp(-6 * dt));
    boss.pos.addScaledVector(boss.vel, dt);
    mind.rest -= dt * (mind.punish > 0 ? 4 : 1);
    if (mind.rest <= 0) choose();
  }

  // ------------------------------------------------------------------ her hour of greed
  function greedy(dt) {
    const tooth = mind.tooth;
    if (!run || run.name !== 'collect') {
      if (!tooth || tooth.dead || mind.stateT > 3.2) { settle(0.3); return; }
      const dx = tooth.pos.x - boss.pos.x, dz = tooth.pos.z - boss.pos.z, d = Math.hypot(dx, dz);
      turnTo(Math.atan2(dx, dz), 6, dt);
      if (d > 1.7) {
        boss.vel.set(dx / d, 0, dz / d).multiplyScalar(6.4);
        boss.pos.addScaledVector(boss.vel, dt);
      } else {
        boss.vel.set(0, 0, 0);
        mind.collectDmg = 0;
        play('collect');
      }
    }
  }

  function settle(rest) {
    run = null;
    boss.attack = null; boss.attackPhase = '';
    boss.staggered = false; boss.critOpen = false;
    boss.hoverY = 0; boss.falling = false;
    mind.chain = 0;
    const r = REST[boss.phase];
    mind.rest = rest ?? rand(r[0], r[1]);
    setState('neutral');
    model()?.play?.('idle', { fade: 0.25 });
  }

  // ------------------------------------------------------------------ being hit
  function heal(n) { if (boss.hp > 0) boss.hp = Math.min(boss.maxHp, boss.hp + n); }
  boss.onTooth = (n = 1) => { boss.hoard += n; heal(18 * n); G.emit('boss:collect', { n, hoard: boss.hoard }); };

  function addPosture(n) {
    if (boss.staggered || !boss.alive || boss.state === 'phase' || boss.state === 'grab') return;
    boss.posture = Math.min(boss.maxPosture, boss.posture + n);
    mind.sinceHit = 0;
    if (boss.posture >= boss.maxPosture) {
      drop();
      boss.staggered = true; boss.critOpen = !boss.falling;
      setState('stagger');
      play('stagger');
      G.slowmo(0.35, 0.35);
      G.shake(0.6, 0.4);
      G.emit('boss:stagger', { pos: boss.pos });
    }
  }

  boss.takeHit = (info) => {
    if (!boss.alive || G.state !== 'fight') return { dmg: 0, result: 'immune', part: 'body', crit: false };
    if (boss.state === 'phase' || boss.state === 'grab') {
      G.emit('boss:hit', { dmg: 0, pos: info.point || boss.pos, dir: info.dir, kind: info.kind, crit: false, immune: true, part: 'body' });
      return { dmg: 0, result: 'immune', part: 'body', crit: false };
    }
    const kind = info.kind || 'light';
    const wasOpen = boss.critOpen;
    let dmg = info.dmg || 10, posture = info.posture ?? (kind === 'heavy' ? 14 : 6), crit = kind === 'riposte' || kind === 'crit';
    const greedyNow = run && run.name === 'collect';
    const stuck = run && run.m.stuck && run.t > run.m.stuck[0] && run.t < run.m.stuck[1];
    if (greedyNow) { dmg *= 1.5; posture *= 2; crit = true; }
    else if (boss.staggered && !crit) dmg *= 1.3;
    else if (stuck) { dmg *= 1.2; posture *= 1.35; }
    dmg = Math.round(dmg);

    const floorHp = boss.phase < 3 ? boss.maxHp * PHASE_AT[boss.phase + 1] : 0;
    boss.hp -= dmg;
    const nextPhase = boss.phase < 3 && boss.hp <= floorHp;
    if (nextPhase) boss.hp = Math.max(boss.hp, floorHp);
    boss.hp = Math.max(0, boss.hp);
    mind.sinceHit = 0;
    if (kind !== 'coin') mind.greed = Math.min(6, mind.greed + 1);
    model()?.flash?.(crit ? 1 : 0.6);
    model()?.setDamage?.(1 - boss.hp / boss.maxHp);
    if (!run || boss.staggered) model()?.flinch?.(kind === 'light' ? 0.5 : 1);
    if (boss.state === 'neutral' && mind.greed > 2) mind.rest = Math.min(mind.rest, 0.12);
    G.emit('boss:hit', { dmg, pos: info.point || boss.pos, dir: info.dir, kind, crit, part: 'body', open: wasOpen });

    if (boss.hp <= 0) { die(); return { dmg, result: 'crit', part: 'body', crit: true }; }
    if (nextPhase) { changePhase(boss.phase + 1); return { dmg, result: crit ? 'crit' : 'hit', part: 'body', crit }; }

    if (crit && boss.staggered) {
      boss.staggered = false; boss.critOpen = false; boss.posture = 0;
      setState('crit');
      play('critHit');
      G.emit('boss:riposte', { pos: info.point || boss.pos });
    } else if (greedyNow) {
      mind.collectDmg += dmg;
      if (!run.taken && (mind.collectDmg > 60 || kind !== 'light')) { setState('parried'); play('greedHurt'); G.emit('boss:greedHurt', { pos: boss.pos }); }
      addPosture(posture);
    } else if (kind === 'silver' && boss.hoverY > 2) {
      G.emit('boss:interrupted', { attack: run?.name, pos: boss.pos });
      addPosture(boss.maxPosture);
    } else {
      addPosture(posture);
      if (!boss.staggered) breakOff(kind, posture);
    }
    return { dmg, result: crit ? 'crit' : 'hit', part: 'body', crit };
  };

  // Courage pays: silver stops any blow she has not struck yet, a heavy hit stops a spell before it is cast.
  function breakOff(kind, posture) {
    if (boss.state !== 'attack' || !run || boss.hoverY > 1) return;
    const m = run.m, spell = m.cast !== undefined && run.t < m.cast;
    const unstruck = run.wins.length && run.t < run.wins[run.wins.length - 1].t1;
    if ((kind === 'silver' && (spell || unstruck)) || (spell && posture >= 14)) {
      G.emit('boss:interrupted', { attack: run.name, pos: boss.pos });
      setState('parried');
      play('parried');
    }
  }

  function clearThreats() {
    boss.shots.length = 0; waves.length = 0;
    for (const l of boss.lines) l.alive = false;
    boss.lines.length = 0;
    G.fx?.clearTelegraphs?.();
  }
  function changePhase(n) {
    boss.phase = n;
    boss.posture = 0; boss.staggered = false; boss.critOpen = false;
    boss.vel.set(0, 0, 0);
    drop();
    clearThreats();
    setState('phase');
    play(n === 2 ? 'phase2' : 'phase3');
    G.slowmo(0.3, 0.5);
    // her wings throw you clear, so you see it happen
    const d = dist();
    if (d < 6.5) P()?.takeHit?.({ dmg: 0, kind: 'gust', dir: forward(new Vector3(), offAngle()), knock: (6.8 - d) * 6.5, move: 'gust' });
    G.emit('boss:phaseStart', { phase: n, pos: boss.pos });
  }
  function die() {
    boss.alive = false; boss.hp = 0; boss.staggered = false; boss.critOpen = false;
    drop();
    clearThreats();
    setState('dead');
    play('death');
    G.slowmo(0.22, 1.4);
    G.shake(0.8, 0.8);
    G.emit('boss:death', { pos: boss.pos });
  }

  // ------------------------------------------------------------------ things you do that she notices
  const notice = (what) => G.emit('boss:notice', { what, pos: boss.pos });
  G.on('player:roll', () => { mind.rolls = Math.min(5, mind.rolls + 1); });
  G.on('player:healStart', () => {
    if (G.state !== 'fight' || !boss.alive) return;
    notice('heal');
    // she always sees it, but she does not always run for it: that would be reading your hands, not your knight
    if (boss.state === 'neutral' && dist() < 11 && Math.random() < 0.35 + 0.18 * boss.phase) { mind.punish = 1; mind.rest = Math.min(mind.rest, 0.3); }
  });
  G.on('player:death', () => { notice('death'); grudge.move = NEAR[boss.lastHitMove] ? boss.lastHitMove : null; });

  // You rolled before she swung: she saw it, and keeps the blade up until you are standing again.
  const WAITS = { sweepR: 0.62, sweepL: 0.42, overhead: 0.86, thrust: 0.7, spin: 0.78, snatch: 0.85 };
  function holding(dt) {
    if (run.wait > 0) { run.wait -= dt; return 0.06; }
    const at = WAITS[run.name];
    if (!at || boss.state !== 'attack') return 1;
    if (run.wait === undefined && run.t >= at) {
      const early = P()?.state === 'roll' && run.wins[0].t0 - run.t > 0.12;
      run.wait = early && Math.random() < 0.25 + 0.2 * boss.phase + 0.12 * mind.rolls ? rand(0.26, 0.42) : 0;
      if (run.wait > 0) G.emit('boss:waits', { attack: run.name, pos: boss.pos });
    }
    return 1;
  }

  // ------------------------------------------------------------------ one frame of a running clip
  function advance(dt) {
    const prev = run.t, m = run.m, name = run.name;
    run.t += dt * run.speed * holding(dt);
    const t = run.t;
    boss.attackT = t;
    const lo = prev, hi = t;
    const crossed = (x) => x !== undefined && lo < x && hi >= x;

    // aim
    if (m.track && (t < m.track || run.wait > 0) && boss.state === 'attack') turnTo(bearing(), TURN[boss.phase] * (name === 'hook' ? 0.7 : 1), dt * run.speed);
    if (m.lunge) rootMotion(m.lunge, prev, t, false);
    if (m.side) rootMotion(m.side, prev, t, true);

    // the glint that says: now
    for (let i = 0; i < run.wins.length; i++) {
      const w = run.wins[i];
      const lead = w.red ? 0.5 : 0.42;
      if (!w.glinted && !w.slam && t >= w.t0 - lead * run.speed) {
        w.glinted = true;
        point(w.grab ? 'pliers' : 'bladeTip', T1, 2.5);
        G.emit('boss:glint', { attack: name, index: i, pos: T1.clone(), kind: w.red ? 'red' : 'gold', time: lead });
      }
      if (!w.live && t >= w.t0) {
        w.live = true;
        boss.attackPhase = 'active';
        point('bladeTip', T1, 1.2);
        G.emit('boss:swing', { attack: name, index: i, heavy: w.dmg >= 5, pos: T1.clone(), t: (w.t1 - w.t0) / run.speed, slam: !!w.slam });
        if (w.slam && name !== 'dive') { forward(T2).multiplyScalar(w.fwd).add(boss.pos); slam(T2, w.r, true); }
      }
      if (w.live) testWindow(w, prev, t);
      if (run === null || run.name !== name) return;       // parried, staggered or caught somebody
    }
    if (run.wins.length && run.wins[run.wins.length - 1].done && boss.attackPhase === 'active' && t > run.wins[run.wins.length - 1].t1) boss.attackPhase = 'recover';

    // spells
    if (crossed(m.cast)) {
      if (name === 'coinFan') castCoins();
      if (name === 'gust') castGust();
      if (name === 'floss') castFloss(false);
      if (name === 'toothfall') { slam(boss.pos, 1.2, false); castMolars(); }
      boss.attackPhase = 'active';
    }
    if (name === 'floss') {
      if (crossed(m.cut)) { G.emit('boss:flossCut', { pos: boss.pos }); G.shake(0.4, 0.25); if (boss.phase >= 3) castFloss(true); boss.attackPhase = 'recover'; }
    }

    // wings
    if (name === 'dive') {
      const { rise, fall, hover } = m;
      if (crossed(rise.t0)) G.emit('boss:fly', { pos: boss.pos });
      if (t < fall.t0) boss.hoverY = rise.h * ease(clamp((t - rise.t0) / (rise.t1 - rise.t0), 0, 1));
      else { const k = clamp((t - fall.t0) / (fall.t1 - fall.t0), 0, 1); boss.hoverY = rise.h * (1 - k * k); }
      if (t > rise.t0 && t < m.track) {
        // hang over the player, then commit
        const p = playerPos(), v = P()?.vel;
        const lead = 0.18;
        T1.set(p.x + (v ? v.x * lead : 0) - boss.pos.x, 0, p.z + (v ? v.z * lead : 0) - boss.pos.z);
        const d = T1.length(), max = 17 * dt * run.speed;
        if (d > max) T1.multiplyScalar(max / d);
        boss.pos.add(T1);
      }
      if (crossed(hover[0])) run.circle = G.fx?.telegraphCircle?.(boss.pos, m.hits[0].r, (fall.t1 - hover[0]) / run.speed);
      if (run.circle && t < fall.t1) run.circle.move?.(boss.pos.x, boss.pos.z);
      if (crossed(m.track)) G.emit('boss:glint', { attack: name, index: 0, pos: point('bladeTip', T1, 1).clone(), kind: 'red', time: (fall.t1 - m.track) / run.speed });
      if (crossed(fall.t1)) { slam(boss.pos, m.hits[0].r, true); waves.push({ x: boss.pos.x, z: boss.pos.z, t: 0, speed: m.ring.speed, r: m.ring.r, dmg: m.ring.dmg, done: false }); G.fx?.shockRing?.(boss.pos, { r: m.ring.r, speed: m.ring.speed }); G.emit('boss:land', { pos: boss.pos.clone() }); }
    }

    if (name === 'snatchHit') holdPlayer();
    if (name === 'collect' && crossed(m.takeAt) && !run.taken) {
      run.taken = true;
      const at = mind.tooth?.pos || forward(T1).multiplyScalar(1.6).add(boss.pos);
      const n = G.pickups?.takeTeeth?.(at, 2.6) || 0;
      if (n) notice('tooth');
    }
    if ((name === 'phase2' || name === 'phase3') && crossed(m.burst)) {
      model()?.setPhase?.(boss.phase);
      G.emit('boss:phase', { phase: boss.phase, pos: boss.pos, title: boss.phase === 2 ? 'The Tooth Fairy, Unveiled' : 'The Tooth Fairy, Unmasked' });
      G.emit('boss:scream', { pos: boss.pos });
      G.shake(1, 1);
      castGust(13, 12);
    }
    if (name === 'phase2' && !boss.falling) boss.hoverY = 1.6 * Math.sin(Math.PI * clamp((t - m.burst) / (m.dur - m.burst - 0.4), 0, 1));

    // carry on, or stop
    if (boss.state === 'attack' && CHAIN_AT[name] && t >= CHAIN_AT[name] && !run.asked) {
      run.asked = true;
      const next = chainNext();
      if (next) { mind.chain++; attack(next); return; }
    }
    if (t >= m.dur) finish(name);
  }

  function finish(name) {
    if (boss.state === 'dead') { run.t = run.m.dur; return; }
    if (name === 'stagger') { boss.posture = 0; settle(0.2); return; }
    if (name === 'phase2' || name === 'phase3') {
      settle(0.1);
      mind.cool = { snatch: G.time, floss: G.time - 9, dive: G.time - 20 };
      attack(name === 'phase2' ? 'dive' : 'flurry');
      return;
    }
    if (name === 'critHit') { settle(0.1); attack('backhop'); return; }
    if (name === 'parried' || name === 'greedHurt') { settle(rand(0.25, 0.6)); return; }
    settle();
  }

  // ------------------------------------------------------------------ the frame
  let gloating = false;
  function updateHurt() {
    const y = boss.hoverY, h = boss.hurt;
    const low = boss.staggered || (run && (run.name === 'collect' || run.name === 'critHit'));
    h[0].pos.set(boss.pos.x, y + 0.8, boss.pos.z);
    h[1].pos.set(boss.pos.x, y + 1.7, boss.pos.z);
    h[2].pos.set(boss.pos.x, y + (low ? 1.9 : 2.8), boss.pos.z);
    point('head', h[3].pos, low ? 1.8 : 3.9);
  }
  function sync() {
    const r = model()?.root;
    if (r) { r.position.set(boss.pos.x, boss.hoverY, boss.pos.z); r.rotation.y = boss.yaw; }
    const c = Math.cos(boss.yaw), s = Math.sin(boss.yaw);
    model()?.setMove?.(boss.vel.x * c - boss.vel.z * s, boss.vel.x * s + boss.vel.z * c);
  }

  boss.update = (dt) => {
    mind.stateT += dt;
    flinchT = Math.max(0, flinchT - dt);

    if (G.state === 'title') {
      if (boss.state !== 'dormant') { setState('dormant'); run = null; model()?.play?.('idle', { fade: 0.3 }); }
      boss.vel.set(0, 0, 0);
      sync(); updateHurt();
      return;
    }
    if (G.state === 'intro') {
      if (boss.state !== 'intro') { setState('intro'); play('intro'); boss.pos.set(0, 0, -5); boss.yaw = 0; }
      if (run) {
        run.t = Math.min(run.t + dt, run.m.dur);
        const k = clamp(run.t / MOVES.intro.land, 0, 1);
        const before = boss.hoverY;
        boss.hoverY = 14 * Math.pow(1 - k, 1.7);
        if (before > 0 && boss.hoverY === 0) G.emit('boss:land', { pos: boss.pos.clone(), soft: true });
      }
      sync(); updateHurt();
      return;
    }

    if (G.state === 'fight') {
      if (boss.state === 'dormant' || boss.state === 'intro') settle(0.9);
      const d = dist();
      // habits fade, so changing how you play is rewarded
      mind.rolls = Math.max(0, mind.rolls - dt * 0.45);
      mind.parries = Math.max(0, mind.parries - dt * 0.05);
      mind.greed = Math.max(0, mind.greed - dt * 0.9);
      mind.punish = Math.max(0, mind.punish - dt);
      mind.hug = clamp(mind.hug + (d < 3.2 ? dt : -dt * 1.5), 0, 6);
      if (d > 11) { mind.far += dt; if (mind.far > 7) { mind.far = 0; notice('run'); } } else mind.far = Math.max(0, mind.far - dt * 2);
      mind.sinceHit += dt;
      if (mind.sinceHit > 3.5 && !boss.staggered) boss.posture = Math.max(0, boss.posture - dt * 5);

      forgive();
      if (boss.state === 'neutral') neutral(dt);
      else if (boss.state === 'greed') { greedy(dt); if (run && run.name === 'collect') advance(dt); }
      else if (run) { boss.vel.multiplyScalar(Math.exp(-8 * dt)); advance(dt); }
      else settle();
      updateShots(dt);
    } else if (G.state === 'dead') {
      // let the blow finish, then she pays for what she took
      updateShots(dt);
      if (run && run.name !== 'gloat') { run.t += dt * run.speed; boss.hoverY *= Math.exp(-5 * dt); if (run.t >= run.m.dur) run = null; }
      if (!run && !gloating) {
        const d = dist();
        turnTo(bearing(), 3, dt);
        if (d > 2.4) { boss.vel.set(Math.sin(bearing()), 0, Math.cos(bearing())).multiplyScalar(3.4); boss.pos.addScaledVector(boss.vel, dt); }
        else { gloating = true; boss.vel.set(0, 0, 0); play('gloat'); }
      }
      if (gloating && run) run.t += dt;
    } else if (G.state === 'victory') {
      if (run) run.t = Math.min(run.t + dt, run.m.dur);
      boss.vel.set(0, 0, 0);
    }
    if (boss.falling) falling(dt);
    // exactly on top of him there is no way out for him to be pushed: he comes out in front of her
    if (dist() < 0.03 && boss.state !== 'grab') { boss.pos.x -= Math.sin(boss.yaw) * 0.05; boss.pos.z -= Math.cos(boss.yaw) * 0.05; }
    clampArena();
    if (run) model()?.setTime?.(run.t);
    sync(); updateHurt();
  };

  boss.reset = () => {
    const start = clamp(G.startPhase || 1, 1, 3);
    boss.pos.set(0, 0, -5); boss.yaw = 0; boss.hoverY = 0; boss.vel.set(0, 0, 0);
    boss.phase = start;
    boss.hp = Math.round(boss.maxHp * PHASE_AT[start]);
    boss.posture = 0; boss.staggered = false; boss.critOpen = false; boss.alive = true; boss.hoard = 0;
    boss.attack = null; boss.attackT = 0; boss.attackPhase = ''; boss.lastHitMove = null; boss.parriedUntil = 0;
    boss.shots.length = 0; boss.lines.length = 0; waves = [];
    run = null; after = null; gloating = false; boss.falling = false;
    if (G.attempts <= 1) grudge.move = null;
    grudge.state = grudge.move ? 'waiting' : 'none';
    Object.assign(mind, { rest: 1, strafe: 1, strafeT: 0, chain: 0, last: '', last2: '', cool: {}, stateT: 0, rolls: 0, parries: 0, hug: 0, far: 0, greed: 0, punish: 0, tooth: null, sinceHit: 9, greeted: G.attempts > 1 || start > 1 });
    setState('dormant');
    model()?.reset?.();
    model()?.setPhase?.(start);
    model()?.setDamage?.(1 - boss.hp / boss.maxHp);
    model()?.play?.('idle', { fade: 0 });
    sync(); updateHurt();
  };

  // for tests: make her do one thing now
  boss.force = (name) => { mind.chain = 9; attack(name); };
  boss.mind = mind;
  Object.defineProperty(boss, 'clip', { get: () => run && run.name });
  Object.defineProperty(boss, 'clipT', { get: () => (run ? run.t : 0) });
  boss.reset();
  return boss;
}
