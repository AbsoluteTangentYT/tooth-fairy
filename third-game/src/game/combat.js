// Who hits whom. Player and boss open a "swing" every frame while a hit window is active; this file sweeps it
// between frames, asks the target for its answer and gives the hit its weight (hitstop, shake, sparks, events).
import * as THREE from 'three';
import { segSegDistSq, clamp, angleDiff } from '../core/math.js';

const STOP = { light: 0.045, heavy: 0.085, charge: 0.12, art: 0.17, riposte: 0.2, coin: 0.04 };
const SHAKE = { light: 0.12, heavy: 0.28, charge: 0.42, art: 0.7, riposte: 0.75, coin: 0.1 };
const SUB = 4;
const CLASH = 0.09;            // seconds after his blade has passed in which hers still finds it there
const LAST = 1.3;              // what a blow is worth with one tooth left to lose
const HEAVY = new Set(['heavy', 'charge', 'art', 'riposte']);

export function createCombat(game) {
  const swings = new Map();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  const c1 = new THREE.Vector3(), c2 = new THREE.Vector3();
  const base = new THREE.Vector3(), tip = new THREE.Vector3(), dir = new THREE.Vector3();
  const capA = new THREE.Vector3(), capB = new THREE.Vector3();
  const flat = new THREE.Vector3();
  let desperate = false;
  const open = { t: -9, kind: '' };             // his blade, the last time it was live

  function track(id, a, b) {
    let s = swings.get(id);
    if (!s) {
      s = { a: a.clone(), b: b.clone(), seen: new Set(), dodged: false, t: 0 };
      swings.set(id, s);
    }
    s.t = 0;
    return s;
  }

  function playerCapsule() {
    const p = game.player.pos;
    const h = game.player.height;
    capA.set(p.x, p.y + 0.35, p.z);
    capB.set(p.x, p.y + h - 0.35, p.z);
  }

  // The generous test: is any part of her inside reach and arc in front of the knight?
  function inArc(sw) {
    const p = sw.pos || game.player.pos;
    const yaw = sw.yaw ?? game.player.yaw;
    const half = ((sw.arc || 90) * Math.PI) / 360;
    let best = null, bestD = Infinity;
    pa.set(p.x, p.y + 0.2, p.z); pb.set(p.x, p.y + (sw.tall || 2.4), p.z);
    for (const h of game.boss.hurtboxes || []) {
      const d = Math.sqrt(segSegDistSq(pa, pb, h.a, h.b, c1, c2)) - h.r;
      if (d > (sw.range || sw.reach || 2) || d >= bestD) continue;
      if (d > 0.3 && Math.abs(angleDiff(yaw, Math.atan2(c2.x - p.x, c2.z - p.z))) > half) continue;
      bestD = d;
      best = { part: h.part, pos: new THREE.Vector3().subVectors(c1, c2).setLength(Math.min(h.r, c1.distanceTo(c2))).add(c2) };
    }
    return best;
  }

  const combat = {
    swings,
    // One tooth left: he has nothing more to lose and hits like it.
    get last() { return game.state === 'fight' && !game.practice && game.player.alive && game.player.hp <= 10; },
    get cutting() { return game.time - open.t < 0.03; },      // is his blade live right now

    // The knight's blade against her hurtboxes and the scenery.
    playerSwing(sw) {
      const { player, boss, world, fx } = game;
      if (sw.base) { base.copy(sw.base); tip.copy(sw.tip); }
      else { base.copy(player.weapon.base); tip.copy(player.weapon.tip); }
      dir.subVectors(tip, base).normalize();
      tip.addScaledVector(dir, sw.extend || 0.15);
      const s = track(sw.id, base, tip);
      game.teeth.cut(sw);
      open.t = game.time; open.kind = sw.kind;
      let best = null, bestScore = Infinity;
      if (!s.seen.has('boss') && boss.alive !== false) {
        for (let i = 1; i <= SUB; i++) {
          const k = i / SUB;
          pa.lerpVectors(s.a, base, k); pb.lerpVectors(s.b, tip, k);
          for (const h of boss.hurtboxes || []) {
            const r = h.r + (sw.width || 0.14);
            const d2 = segSegDistSq(pa, pb, h.a, h.b, c1, c2);
            if (d2 > r * r) continue;
            const score = Math.sqrt(d2) / r - (h.priority || 0) + i * 0.001;
            if (score < bestScore) {
              bestScore = score;
              best = best || { pos: new THREE.Vector3(), part: '' };
              best.pos.subVectors(c1, c2);
              if (best.pos.lengthSq() < 1e-6) best.pos.set(0, 0.01, 0);
              best.pos.setLength(h.r).add(c2);
              best.part = h.part;
            }
          }
          if (best) break;
        }
        if (!best && sw.late) best = inArc(sw);
      }
      flat.subVectors(tip, s.b);
      if (flat.lengthSq() < 1e-6) flat.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
      flat.normalize();
      world.smash(tip.x, tip.z, 0.6, flat.x, flat.z, sw.kind === 'light' ? 0.6 : 1);
      if (sw.kind !== 'light') world.blade(s.b, tip, true);
      s.a.copy(base); s.b.copy(tip);
      if (!best) return { hit: false };
      s.seen.add('boss');
      const hit = {
        from: 'player', part: best.part, damage: sw.damage * (combat.last ? LAST : 1), stance: sw.stance || 0,
        pos: best.pos, dir: flat.clone(), kind: sw.kind, move: sw.move, id: sw.id,
      };
      const result = boss.takeHit(hit);
      hit.result = result;
      if (result === 'immune' || result === 'miss') {
        if (result === 'immune') fx.burst('sparks', hit.pos, { dir: hit.dir, power: 0.6 });
        return { hit: false, result, part: hit.part, pos: hit.pos };
      }
      game.stats.hits++;
      const crit = result === 'crit' ? 1.35 : 1;
      game.hitstop((sw.stop ?? STOP[sw.kind] ?? 0.05) * crit);
      game.shake((sw.shake ?? SHAKE[sw.kind] ?? 0.15) * crit, 0.22);
      game.events.emit('boss:hit', { hit, part: hit.part, result, pos: hit.pos, dir: hit.dir, kind: hit.kind, damage: hit.damage });
      return { hit: true, result, part: hit.part, pos: hit.pos };
    },

    // Any blade, claw or tooth of hers that moves as a line. a and b are its ends this frame, r its thickness.
    bossSwing(sw) {
      const s = track(sw.id, sw.a, sw.b);
      let ans = null;
      if (!s.seen.has('player') && game.player.alive) {
        playerCapsule();
        const r = (sw.r || 0.25) + game.player.radius * 0.8;
        for (let i = 1; i <= SUB * 2 && !ans; i++) {
          const k = i / (SUB * 2);
          pa.lerpVectors(s.a, sw.a, k); pb.lerpVectors(s.b, sw.b, k);
          if (segSegDistSq(pa, pb, capA, capB, c1, c2) <= r * r) {
            flat.subVectors(sw.b, s.b).setY(0);
            if (flat.lengthSq() < 1e-5) flat.subVectors(game.player.pos, game.boss.pos).setY(0);
            ans = strike(s, sw, c1.clone().lerp(c2, 0.5), flat.normalize().clone());
          }
        }
      }
      if (sw.smash !== false) {
        flat.subVectors(sw.b, s.b).setY(0);
        const l = flat.length();
        if (l > 0.02 && sw.b.y < 1.6) game.world.smash(sw.b.x, sw.b.z, 0.9, flat.x / l, flat.z / l, 1.5);
        game.world.blade(s.b, sw.b);             // the edge opens the linen where it touches
      }
      s.a.copy(sw.a); s.b.copy(sw.b);
      return ans;
    },

    // Slams and shockwaves. With inner it is a ring: you roll through it.
    bossCircle(sw) {
      const s = track(sw.id, sw.pos, sw.pos);
      if (s.seen.has('player') || !game.player.alive) return null;
      const p = game.player.pos;
      const d = Math.hypot(p.x - sw.pos.x, p.z - sw.pos.z);
      const pr = game.player.radius * 0.7;
      if (d - pr > sw.r || (sw.inner && d + pr < sw.inner)) return null;
      if (Math.abs(p.y - sw.pos.y) > (sw.height || 3)) return null;
      flat.set(p.x - sw.pos.x, 0, p.z - sw.pos.z);
      if (flat.lengthSq() < 1e-4) flat.set(Math.sin(game.boss.yaw), 0, Math.cos(game.boss.yaw));
      return strike(s, sw, new THREE.Vector3(p.x, p.y + 0.9, p.z), flat.normalize().clone());
    },

    // Thrown things.
    bossPoint(sw) {
      const s = track(sw.id, sw.pos, sw.pos);
      let ans = null;
      if (!s.seen.has('player') && game.player.alive) {
        playerCapsule();
        const r = (sw.r || 0.2) + game.player.radius * 0.8;
        if (segSegDistSq(s.a, sw.pos, capA, capB, c1, c2) <= r * r) {
          flat.subVectors(sw.pos, s.a).setY(0);
          if (flat.lengthSq() < 1e-6) flat.subVectors(game.player.pos, game.boss.pos).setY(0);
          ans = strike(s, sw, c1.clone(), flat.normalize().clone());
        }
      }
      s.a.copy(sw.pos);
      return ans;
    },

    // For hits she has already found herself. hit = {id, name, damage, kind, pos, dir, parryable, unblockable, knock}
    strikePlayer(hit) {
      if (!game.player.alive) return null;
      const p = game.player.pos;
      let s = swings.get(hit.id);
      if (!s) { s = { a: p.clone(), b: p.clone(), seen: new Set(), dodged: false, t: 0 }; if (hit.id != null) swings.set(hit.id, s); }
      s.t = 0;
      const d = hit.dir ? hit.dir.clone().setY(0) : new THREE.Vector3().subVectors(p, game.boss.pos).setY(0);
      if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
      return strike(s, hit, hit.pos ? hit.pos.clone() : new THREE.Vector3(p.x, p.y + 1, p.z), d.normalize());
    },

    // Damage that has already been decided (the grab pulling a tooth).
    bossDirect(sw) {
      if (!game.player.alive) return null;
      const p = game.player.pos;
      return strike({ seen: new Set(), dodged: false }, sw, sw.pos ? sw.pos.clone() : new THREE.Vector3(p.x, p.y + 1, p.z),
        (sw.dir || new THREE.Vector3(0, 0, 1)).clone());
    },

    forget(id) { swings.delete(id); },

    update(dt) {
      if (combat.last !== desperate) { desperate = !desperate; game.events.emit('player:last', { on: desperate, pos: game.player.pos }); }
      for (const [id, s] of swings) {
        s.t += dt;
        if (s.t > 1.5) swings.delete(id);
      }
    },
    reset() { swings.clear(); open.t = -9; desperate = false; },
  };

  // Steel on steel. A heavy blow that meets hers in the same moment stops it: nobody loses a tooth and she feels it in
  // her arms. What she throws, any stroke knocks out of the air, and her own spit goes back where it came from.
  function clash(s, hit, pos) {
    const { player, boss, fx } = game, thrown = hit.kind === 'projectile';
    if (game.time - open.t > CLASH || !hit.parryable || hit.kind === 'grab' || hit.kind === 'pull') return null;
    if (!thrown && !HEAVY.has(open.kind)) return null;
    const from = thrown ? pos : boss.pos;
    if (Math.abs(angleDiff(player.yaw, Math.atan2(from.x - player.pos.x, from.z - player.pos.z))) > 1.2) return null;
    s.seen.add('player');
    const at = pos.clone().lerp(player.weapon.tip, 0.5);
    fx.burst(thrown ? 'block' : 'parry', at, { dir: hit.dir.clone().negate(), power: thrown ? 0.8 : 1.15 });
    if (thrown) { game.hitstop(0.04); game.shake(0.14, 0.15); }
    else {
      game.stats.clashes++;
      boss.stance = Math.min(99, (boss.stance || 0) + (open.kind === 'charge' ? 24 : 15));
      fx.light(at, 0xffe2b0, 40, 0.22); fx.shock(at, 0.9); fx.punch(0.6, at);
      game.hitstop(0.15); game.slowmo(0.4, 0.22); game.shake(0.55, 0.35);
      game.input.rumble(1, 1, 0.2);
    }
    game.events.emit('player:clash', { pos: at, hit, kind: open.kind, thrown, name: hit.name });
    return hit.name === 'spitback' ? 'parried' : 'blocked';
  }

  function strike(s, sw, pos, d) {
    const { player } = game;
    const hit = {
      from: 'boss', name: sw.name || game.boss.attack || '', part: 'body', damage: sw.damage || 0, stance: 0, pos, dir: d,
      kind: sw.kind || 'slash', unblockable: !!sw.unblockable, parryable: sw.parryable !== false && !sw.unblockable,
      knock: sw.knock || 0, id: sw.id, stamina: sw.stamina,
    };
    const met = clash(s, hit, pos);
    if (met) return met;
    const before = player.hp;
    hit.damage = game.teeth.weak(before, hit.damage);     // a rotten tooth takes a piece of the next one with it
    let saved = false;
    if (game.practice && hit.damage >= before) { hit.damage = Math.max(0, before - 1); saved = true; }
    const ans = player.takeHit(hit);
    if (ans === 'miss' || !ans) {
      if (!s.dodged && player.invulnerable) {
        s.dodged = true;
        game.stats.dodges++;
        game.events.emit('player:dodged', { hit, pos: player.pos, name: hit.name });
      }
      return 'miss';
    }
    s.seen.add('player');
    // the knight answers with his own sparks, sounds and hitstop (player.js); here it only costs teeth
    if (ans === 'parried') { game.stats.parries++; return ans; }
    const lost = Math.max(0, Math.ceil(before / 10) - Math.ceil(Math.max(0, player.hp) / 10));
    if (lost) {
      game.stats.teethLost += lost;
      game.events.emit('teeth:lost', { n: lost, hp: player.hp, pos: hit.pos, dir: hit.dir, name: hit.name });
      const out = game.teeth.lose(lost, player.pos, hit.dir);
      if (out && !sw.keepsTeeth) game.teeth.knockOut(out, player.pos, hit.dir, ans === 'blocked' ? 0.3 : clamp((before - player.hp) / 30, 0.3, 1), /^(bite|spitback)/.test(hit.name));
    }
    if (saved) game.practiceSaved();
    if (!game.practice && (ans === 'dead' || player.hp <= 0)) game.playerDied(hit);
    return ans;
  }

  return combat;
}
