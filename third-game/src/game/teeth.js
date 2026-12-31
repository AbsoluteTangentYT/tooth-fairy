// The teeth the knight guards, once they are knocked loose, and the coins she pays for the ones she takes.
// game.teeth.list holds everything that lies or flies in the arena right now.
// A tooth goes back in once. game.teeth.row lists those that did, left to right at the right end of the jaw:
//   'gold'  fetched in time. The next blow breaks it for good
//   'rot'   lay too long and went bad. It breaks as well, and cracks the one beside it
// What she is made to give back (spill) goes in as good as new, if it is fetched before it turns.
// A loose tooth: bad 0..1 is how far gone it is, rotten once it has turned.
// A rotten one on the floor is ammunition too: his blade sends it flying at her (cut).
import * as THREE from 'three';
import { clamp, smooth, angleDiff, segSegDistSq } from '../core/math.js';
import { addRot, rotAttribute } from '../core/rot.js';
import { toothGeometry, coinGeometry, coinMaps, coinShader } from './toothgeo.js';

const MAX_TEETH = 28, MAX_COINS = 14;
const TOOTH = 0.34, COIN = 0.27;
const GRAVITY = 21;
const PICKUP = 1.25;
const CRUMBLE = 24;            // seconds a rotten one still lies there
const WEAK = 5;                // what a rotten tooth costs the one beside it
const CUT = {                  // a rotten tooth sent off with the blade: metres a second, and what it does to her
  light: { speed: 21, damage: 40, stance: 14 },
  heavy: { speed: 26, damage: 60, stance: 22 },
  charge: { speed: 31, damage: 85, stance: 32 },
};

const beamVert = `
attribute vec4 aColor; varying vec2 vUv; varying vec4 vC;
void main() {
  vUv = uv; vC = aColor;
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
  float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
  vec3 upV = normalize((modelViewMatrix * vec4(0., 1., 0., 0.)).xyz);
  vec3 side = normalize(cross(upV, -normalize(c.xyz)));
  vec3 p = c.xyz + side * position.x * sx + upV * (position.y + .5) * sy;
  p *= 1. + .42 / length(p);                 // behind the thing it comes from, not through the middle of it
  gl_Position = projectionMatrix * vec4(p, 1.);
}`;
const beamFrag = `
varying vec2 vUv; varying vec4 vC;
void main() {
  float x = abs(vUv.x - .5) * 2.;
  float core = exp(-x * x * 26.) + .32 * exp(-x * x * 5.);
  float fall = pow(max(1. - vUv.y, 0.), 2.2) * smoothstep(0., .02, vUv.y);
  gl_FragColor = vec4(vC.rgb * core * fall * vC.a, 1.);
}`;

export function createTeeth(game) {
  const list = [];
  let nextId = 1;

  // enamel: a wet coat over a soft body, and light that gathers in the thin edges and the tips of the cusps
  const enamel = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.44, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.14, vertexColors: true, emissive: 0xdfe6ff, emissiveIntensity: 0.34 });
  enamel.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= vColor.rgb * vColor.rgb * ( .55 + 1.5 * pow( 1. - abs( dot( normal, normalize( vViewPosition ) ) ), 2.2 ) );`);
  };
  const toothMesh = new THREE.InstancedMesh(toothGeometry({ seg: 28, rings: 20 }), enamel, MAX_TEETH);
  addRot(toothMesh.material, { size: 0.86, base: -0.05, height: 0.5, instanced: true });
  const decay = rotAttribute(toothMesh);
  const stamp = coinMaps();
  const coinMesh = new THREE.InstancedMesh(coinGeometry(40),
    new THREE.MeshStandardMaterial({ color: 0xe6ecf6, roughness: 0.3, metalness: 0.8, envMapIntensity: 1.8, emissive: 0x7fb0ff, emissiveMap: stamp, emissiveIntensity: 0.5 }), MAX_COINS);
  coinMesh.material.onBeforeCompile = (s) => coinShader(s, 0);
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  const beamColor = new THREE.InstancedBufferAttribute(new Float32Array((MAX_TEETH + MAX_COINS) * 4), 4);
  beamGeo.setAttribute('aColor', beamColor);
  const beamMesh = new THREE.InstancedMesh(beamGeo, new THREE.ShaderMaterial({
    vertexShader: beamVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }), MAX_TEETH + MAX_COINS);
  for (const m of [toothMesh, coinMesh, beamMesh]) {
    m.frustumCulled = false;
    m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    game.scene.add(m);
  }
  toothMesh.castShadow = coinMesh.castShadow = true;
  beamMesh.renderOrder = 5;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qx = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), eul = new THREE.Euler(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3();
  const ground = (x, z) => game.world.heightAt(x, z);

  function add(kind, pos, vel, opt = {}) {
    const same = list.filter((i) => i.kind === kind);
    if (same.length >= (kind === 'tooth' ? MAX_TEETH : MAX_COINS)) remove(same[0]);
    const it = {
      id: nextId++, kind, pos: pos.clone(), vel: vel.clone(), state: 'air', age: 0, bait: !!opt.bait, spin: new THREE.Vector3(8 + game.rng() * 8, game.rng() * 6, game.rng() * 6),
      whole: !!opt.whole, lain: Math.min(opt.lain || 0, game.rot.time), bad: 0, rotten: false, turn: new THREE.Euler(game.rng() * 6, game.rng() * 6, 0), yaw: game.rng() * 6.28, delay: opt.delay ?? 0.4, claimed: null, fly: null, shot: null, scale: 1, bounces: 0,
    };
    list.push(it);
    return it;
  }

  function remove(it) {
    const i = list.indexOf(it);
    if (i >= 0) list.splice(i, 1);
    it.state = 'gone';
  }

  // Her savings stand around the arena in towers. Whoever knocks one over, two coins a night roll the knight's way.
  let robbed = 0;
  game.events.on('prop:break', (d) => {
    if (d.kind !== 'coins' || game.state !== 'fight' || robbed >= 2) return;
    robbed++;
    teeth.pay(d.pos);
    game.events.emit('coins:robbed', { pos: d.pos, n: robbed });
  });

  // The graves are teeth as well. Cut one down that has gone bad and there is something in it to send her: two a night,
  // and the one out of his own grave.
  let dug = 0;
  game.events.on('prop:break', (d) => {
    if (d.kind === 'coins' || game.state !== 'fight' || !game.combat.cutting) return;
    if (d.kind !== 'grave' && (!d.rotten || dug >= 2)) return;
    if (d.kind !== 'grave') dug++;
    const p = game.player.pos, l = Math.hypot(d.pos.x - p.x, d.pos.z - p.z) || 1;
    // it rolls to where his next stroke finds it
    v.set((p.x + (d.pos.x - p.x) / l * 1.9 - d.pos.x) * 1.4, 5, (p.z + (d.pos.z - p.z) / l * 1.9 - d.pos.z) * 1.4);
    const it = teeth.drop(d.pos, v, { delay: 0.9, lain: d.rotten ? game.rot.time : 0 });
    if (d.rotten) { it.bad = 1; it.rotten = true; }
    game.events.emit('tooth:dug', { pos: it.pos.clone(), rotten: !!d.rotten, own: d.kind === 'grave' });
  });

  // Morning: what still lies about comes home to him, clean, one tooth after the other.
  let homeIn = 0, homeN = 0;
  game.events.on('boss:gone', () => { if (game.state === 'victory') homeIn = 1.4; });
  function callHome(dt) {
    if (homeIn <= 0 || (homeIn -= dt) > 0) return;
    const it = teeth.nearest(game.player.pos);
    if (it) it.fly = { who: 'home', from: it.pos.clone(), t: 0, dur: 1.5 };
    if (it || teeth.count()) homeIn = 0.34;
  }

  const row = [];
  const badAmong = (n) => row.slice(Math.max(0, row.length - n)).filter((k) => k === 'rot').length;

  const teeth = {
    list, row,
    get mended() { return row.length; },

    // The jaw loses n teeth: those that were put back go first, and they only leave dust. Returns how many come out whole.
    lose(n, pos, dir) {
      const broken = Math.min(n, row.length), rotten = badAmong(broken);
      row.length -= broken;
      if (broken) game.events.emit('teeth:shatter', { n: broken, rotten, pos: pos.clone().setY(pos.y + 1.4), dir });
      return n - broken;
    },

    // What a blow really costs with bad teeth in the way.
    weak(hp, damage) {
      let all = damage;
      for (let i = 0; i < 10; i++) {
        const gone = Math.ceil(hp / 10) - Math.ceil(Math.max(0, hp - all) / 10);
        const next = damage + WEAK * badAmong(gone);
        if (next === all) break;
        all = next;
      }
      return all;
    },

    // New teeth all round (practice).
    renew() { row.length = 0; },

    // n teeth fly out of the knight, away from the blow, far enough that getting one back is a decision.
    // What her own mouth bit out is half gone already.
    knockOut(n, from, dir, power = 0.5, bitten = false) {
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(dir.x, dir.z) + (game.rng() - 0.5) * 1.9 + (i - (n - 1) / 2) * 0.5;
        const sp = 3.6 + power * 2.4 + game.rng() * 2.2;
        v.set(Math.sin(a) * sp, 5.2 + game.rng() * 2.6, Math.cos(a) * sp);
        const t = add('tooth', from.clone().setY(from.y + 1.3), v, { delay: 0.55, lain: bitten ? game.rot.time * 0.5 : 0 });
        game.events.emit('tooth:drop', { pos: t.pos, id: t.id });
      }
    },

    // His blade passes over the floor in front of him. Bad teeth fly off to where he looks, and she is hard to miss.
    cut(sw) {
      const { player, boss } = game, how = CUT[sw.kind];
      if (!how) return;
      for (const it of list) {
        if (!it.rotten || it.fly || it.shot || it.state !== 'ground') continue;
        const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z, d = Math.hypot(dx, dz);
        if (d > 2.7 || (d > 0.7 && Math.abs(angleDiff(player.yaw, Math.atan2(dx, dz))) > 1.15)) continue;
        const bx = boss.pos.x - it.pos.x, bz = boss.pos.z - it.pos.z, far = Math.hypot(bx, bz);
        const at = Math.abs(angleDiff(player.yaw, Math.atan2(bx, bz))) < 0.95 && far < 20;
        const time = Math.max(at ? far / how.speed : 0.7, 0.09);
        if (at) it.vel.set(bx / time, (boss.pos.y + 2.5 - it.pos.y) / time + GRAVITY * time * 0.5, bz / time);
        else it.vel.set(Math.sin(player.yaw) * how.speed * 0.8, 7, Math.cos(player.yaw) * how.speed * 0.8);
        it.pos.y += 0.35;
        it.shot = { ...how, t: 0 };
        it.scale = 1.5;                          // it must be seen on its way
        it.state = 'air';
        it.age = 0;
        it.spin.set(24, 9, 17);
        game.stats.cut++;
        game.hitstop(0.05);
        game.shake(0.14, 0.18);
        game.events.emit('tooth:bat', { pos: it.pos.clone(), dir: it.vel.clone().normalize(), kind: sw.kind, id: it.id });
      }
    },

    drop(pos, vel, opt = {}) {
      const t = add(opt.kind || 'tooth', pos, vel || v.set(0, 4, 0), opt);
      game.events.emit(t.kind + ':drop', { pos: t.pos, id: t.id });
      return t;
    },

    // She lets go of everything she stole.
    spill(pos, n) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + game.rng();
        const sp = 3 + game.rng() * 2.5;
        // they were not kept well inside her
        teeth.drop(pos.clone(), new THREE.Vector3(Math.sin(a) * sp, 5 + game.rng() * 3, Math.cos(a) * sp), { delay: 0.5, whole: true, lain: game.rot.time * 0.45 * game.rot.her });
      }
    },

    // The knight throws one of the teeth as bait, a bad one if there is one. dir is flat and normalized.
    throwBait(from, dir, dist = 8) {
      const flight = 0.75;
      const t = add('tooth', from, v.set((dir.x * dist) / flight, GRAVITY * flight * 0.5 - 1.2, (dir.z * dist) / flight), { bait: true, delay: 3 });
      const i = row.lastIndexOf('rot');
      if (i >= 0) { row.splice(i, 1); t.lain = 9; t.bad = 1; t.rotten = true; } else row.pop();
      game.stats.baits++;
      game.events.emit('player:bait', { pos: t.pos, id: t.id, rotten: t.rotten });
      return t;
    },

    // Nearest loose tooth she could go for (bait first).
    nearest(pos, { kind = 'tooth', landed = true, max = Infinity } = {}) {
      let best = null, bd = max * max;
      for (const it of list) {
        if (it.kind !== kind || it.fly || it.shot || (landed && it.state !== 'ground')) continue;
        let d = (it.pos.x - pos.x) ** 2 + (it.pos.z - pos.z) ** 2;
        if (it.bait) d *= 0.05;
        if (d < bd) { bd = d; best = it; }
      }
      return best;
    },

    count(kind = 'tooth') { return list.reduce((n, i) => n + (i.kind === kind && !i.fly && !i.shot ? 1 : 0), 0); },

    // Somebody closes their hand on it. She pays for it with a coin.
    take(it, who, target) {
      if (!it || it.fly || it.state === 'gone') return false;
      it.fly = { who, from: it.pos.clone(), t: 0, dur: who === 'boss' ? 0.35 : 0.22, target };
      if (who === 'boss') {
        const at = it.fly.from.clone();
        game.stats.stolen++;
        game.events.emit('tooth:stolen', { pos: at, bait: it.bait, rotten: it.rotten });
        it.pay = at;
      }
      return true;
    },

    pay(pos) {
      const a = game.rng() * 6.283;
      return teeth.drop(pos.clone().setY(pos.y + 0.8), new THREE.Vector3(Math.sin(a) * 1.2, 4.5, Math.cos(a) * 1.2), { kind: 'coin', delay: 0.5 });
    },

    update(dt) {
      const { player, world } = game;
      const R = world.radius - 0.7;
      callHome(dt);
      for (let i = list.length - 1; i >= 0; i--) {
        const it = list[i];
        it.age += dt;
        if (it.fly) { flyTo(it, dt); continue; }
        if (it.shot) { shoot(it, dt); continue; }
        const gy = ground(it.pos.x, it.pos.z) + (it.kind === 'tooth' ? 0.16 : 0.07);
        if (it.state === 'air') {
          it.vel.y -= GRAVITY * dt;
          it.pos.addScaledVector(it.vel, dt);
          const d = Math.hypot(it.pos.x, it.pos.z);
          if (d > R) { it.pos.x *= R / d; it.pos.z *= R / d; it.vel.x *= -0.4; it.vel.z *= -0.4; }
          it.turn.x += it.spin.x * dt; it.turn.z += it.spin.z * dt; it.turn.y += it.spin.y * dt;
          if (it.pos.y < gy && it.vel.y < 0) {
            it.pos.y = gy;
            const hard = -it.vel.y;
            it.vel.y *= -0.42; it.vel.x *= 0.55; it.vel.z *= 0.55; it.spin.multiplyScalar(0.6);
            it.bounces++;
            if (hard > 1.5) game.events.emit(it.kind + ':land', { pos: it.pos, strength: clamp(hard / 9, 0, 1) });
            if (hard < 2.2 || it.bounces > 3) { it.state = 'ground'; it.rest = 0; }
          }
        } else {
          it.rest += dt;
          it.pos.y = gy;
          if (it.kind === 'tooth' && game.state === 'fight') goBad(it, dt);
          if (it.state === 'gone') continue;
        }
        if (player.alive && it.age > it.delay && game.state === 'fight') {
          const d = Math.hypot(it.pos.x - player.pos.x, it.pos.z - player.pos.z);
          if (d < PICKUP && it.pos.y < player.pos.y + 1.7) {
            // nobody bends down for a bad one in the middle of a stroke
            if (it.kind === 'tooth' && player.hp < 100 && !(it.rotten && player.state === 'attack')) teeth.take(it, 'player');
            else if (it.kind === 'coin' && player.coins < 3) teeth.take(it, 'player');
          }
        }
      }
      draw();
    },

    reset() { list.length = row.length = robbed = dug = homeIn = homeN = 0; draw(); },
  };

  // White, then yellow, then brown, then nobody wants it any more, and in the end it is dust.
  function goBad(it, dt) {
    it.lain += dt;
    if (it.hop < 1) it.hop = Math.min(1, it.hop + dt / 0.55);
    if (it.rotten) {
      if (it.lain > CRUMBLE + game.rot.time) { game.fx.burst('toothChips', it.pos, { power: 0.4 }); remove(it); }
      return;
    }
    it.bad = clamp(it.lain / game.rot.time, 0, 1);
    if (it.bad < 1) return;
    it.rotten = true;
    it.whole = false;
    it.hop = 0;
    game.stats.rotten++;
    game.events.emit('tooth:rot', { pos: it.pos, id: it.id });
  }

  // On its way to her. It bursts on whatever it meets first.
  function shoot(it, dt) {
    const { boss } = game;
    v.copy(it.pos);
    it.shot.t += dt;
    it.vel.y -= GRAVITY * dt;
    it.pos.addScaledVector(it.vel, dt);
    it.turn.x += it.spin.x * dt; it.turn.y += it.spin.y * dt; it.turn.z += it.spin.z * dt;
    if (game.state === 'fight' && boss.alive !== false) {
      for (const h of boss.hurtboxes || []) {
        if (segSegDistSq(v, it.pos, h.a, h.b, c1, c2) > (h.r + 0.3) ** 2) continue;
        const dir = it.vel.clone().setY(0).normalize(), pos = c1.clone();
        remove(it);
        const result = boss.takeHit({ from: 'player', part: h.part, damage: it.shot.damage, stance: it.shot.stance, pos, dir, kind: 'tooth', move: 'tooth', id: 't' + it.id });
        if (result !== 'immune' && result !== 'miss') { game.stats.hits++; game.hitstop(0.07); game.shake(0.3, 0.22); }
        game.events.emit('tooth:splat', { pos, part: h.part, dir, result });
        return;
      }
    }
    const d = Math.hypot(it.pos.x, it.pos.z);
    if (it.pos.y > ground(it.pos.x, it.pos.z) + 0.12 && d < game.world.radius + 4 && it.shot.t < 2) return;
    remove(it);
    game.fx.burst('rotchips', it.pos, { power: 0.7 });
    game.events.emit('tooth:burst', { pos: it.pos.clone() });
  }

  function flyTo(it, dt) {
    const f = it.fly;
    f.t += dt;
    const k = smooth(f.t / f.dur);
    if (f.who !== 'boss') v.copy(game.player.pos).setY(game.player.pos.y + 1.2);
    else if (f.target) f.target.isObject3D ? f.target.getWorldPosition(v) : v.copy(f.target);
    else v.copy(game.boss.pos).setY(game.boss.pos.y + 3);
    it.pos.lerpVectors(f.from, v, k);
    it.pos.y += Math.sin(k * Math.PI) * (f.who === 'home' ? 1.9 : 0.5);
    it.scale = 1 - 0.6 * k * k;
    if (f.t < f.dur) return;
    remove(it);
    if (f.who === 'home') {
      game.player.heal(10);
      game.events.emit('tooth:home', { pos: it.pos.clone(), n: ++homeN });
    }
    if (f.who === 'player') {
      if (it.kind === 'tooth') {
        game.player.heal(10);
        if (!it.whole && row.length < 10) row.push(it.rotten ? 'rot' : 'gold');
        game.stats.teethBack++;
        game.events.emit('tooth:pickup', { pos: it.pos, whole: it.whole, rotten: it.rotten });
      } else {
        game.player.addCoin(1);
        game.events.emit('coin:pickup', { pos: it.pos });
      }
    }
  }

  function draw() {
    let nt = 0, nc = 0, nb = 0;
    const pulse = 0.85 + 0.15 * Math.sin((game.time || 0) * 5);
    for (const it of list) {
      const resting = it.state === 'ground' && !it.fly;
      const up = resting ? smooth((it.rest || 0) / 0.5) : 0;
      if (resting) {
        // settles upright and turns slowly, so it can be read from across the arena
        it.yaw += 0.012;
        eul.set(0.15, it.yaw, 0.1);
        q.setFromEuler(it.turn).slerp(qx.setFromEuler(it.kind === 'coin' ? eul.set(Math.PI / 2, it.yaw * 1.6, 0) : eul), up);
      } else q.setFromEuler(it.turn);
      v.copy(it.pos);
      v.y += up * (it.kind === 'coin' ? 0.42 : 0.3) + (resting ? Math.sin((game.time || 0) * 2 + it.id) * 0.05 : 0);
      // its last two seconds: it trembles and its light dips twice. Then it jumps, and comes down bad
      const last = resting && it.kind === 'tooth' && !it.rotten ? clamp((it.lain - game.rot.time + 2) / 2, 0, 1) : 0, now = game.time || 0;
      if (last > 0) { v.x += last * 0.05 * Math.sin(now * 47 + it.id); v.z += last * 0.05 * Math.sin(now * 39 + it.id * 3); }
      if (it.hop < 1) v.y += Math.sin(Math.PI * it.hop) * 0.55;
      let size = (it.kind === 'tooth' ? TOOTH * 1.25 : COIN) * it.scale * (it.bait ? 1.25 : 1);
      if (game.state === 'victory') size *= smooth((v.distanceTo(game.camera.position) - 1.8) / 2.5);   // none in front of the sun
      m4.compose(v, q, s.setScalar(size));
      if (it.kind === 'tooth') { decay.setXY(nt, it.bad, (it.id * 0.37) % 1); toothMesh.setMatrixAt(nt++, m4); } else coinMesh.setMatrixAt(nc++, m4);
      const left = 1 - it.bad;                 // the light over it is the time it has left
      const h = resting && !it.rotten ? (0.5 + 1.9 * left) * up * (it.bait ? 1.7 : 1) : 0;
      if (h > 0.05) {
        v.set(it.pos.x, it.pos.y - 0.1, it.pos.z);
        m4.compose(v, q.identity(), s.set(it.bait ? 1.5 : 1.05, h, 1));
        beamMesh.setMatrixAt(nb, m4);
        const g = (it.bait ? 1.5 : 0.85) * pulse * (0.35 + 0.65 * left) * (1 - 0.7 * Math.sin(Math.PI * 2 * last) ** 2);
        if (it.kind === 'tooth') it.whole ? beamColor.setXYZW(nb, 0.95, 0.85, 0.7, g * 1.15) : beamColor.setXYZW(nb, 1.0, 0.62, 0.26, g); else beamColor.setXYZW(nb, 0.42, 0.68, 1.0, g);
        nb++;
      }
    }
    toothMesh.count = nt; coinMesh.count = nc; beamMesh.count = nb;
    toothMesh.visible = nt > 0; coinMesh.visible = nc > 0; beamMesh.visible = nb > 0;
    if (nt) toothMesh.instanceMatrix.needsUpdate = decay.needsUpdate = true;
    if (nc) coinMesh.instanceMatrix.needsUpdate = true;
    if (nb) { beamMesh.instanceMatrix.needsUpdate = true; beamColor.needsUpdate = true; }
  }

  return teeth;
}
