// The things she leaves in the air and in the ground: thrown coins, falling teeth, roots, rings.
// Each one shows itself first, then hurts exactly where it was shown.
import * as THREE from 'three';
import { lerp, smooth } from '../core/math.js';
import { addRot, rotAttribute } from '../core/rot.js';
import { toothGeometry, coinGeometry, coinMaps } from '../game/toothgeo.js';

const COINS = 16, FALLS = 26, SPIKES = 48;
const FALL_FROM = 15, FALL_TIME = 0.42;

// The root of a molar as nobody should see it: three waxy, crooked fingers out of one neck, raw where they break through.
function rootGeometry() {
  const RINGS = 11, SEG = 9, at = [], col = [], idx = [];
  const fingers = [{ yaw: 0.2, out: 0.1, lean: 0.16, bend: 0.5, len: 1, r: 0.3 }, { yaw: 2.4, out: 0.2, lean: 0.34, bend: 0.62, len: 0.74, r: 0.25 }, { yaw: 4.3, out: 0.2, lean: 0.4, bend: 0.4, len: 0.55, r: 0.24 }];
  for (const f of fingers) {
    const first = at.length / 3, cx = Math.cos(f.yaw), cz = Math.sin(f.yaw);
    for (let i = 0; i <= RINGS; i++) {
      const k = i / RINGS, y = k * f.len;
      const away = f.out + f.lean * Math.sin(k * 2.1) - f.bend * k * k * 0.55, twist = Math.sin(k * 5 + f.yaw) * 0.05;
      const r = f.r * Math.pow(1 - k * 0.985, 0.72) * (1 + 0.05 * Math.sin(k * 40)) * (1 + 0.35 * Math.max(0, 0.22 - k));
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2, ridge = 1 + 0.14 * Math.cos(a * 2 + f.yaw) * (1 - k * 0.5);
        at.push(cx * away - cz * twist + Math.cos(a) * r * ridge, y, cz * away + cx * twist + Math.sin(a) * r * ridge);
        const raw = 1 - smooth((k - 0.06) / 0.3), old = smooth((k - 0.72) / 0.28), groove = 0.9 + 0.1 * Math.cos(a * 2 + f.yaw);
        col.push(groove * lerp(lerp(0.97, 0.78, old), 0.42, raw), groove * lerp(lerp(0.95, 0.62, old), 0.07, raw), groove * lerp(lerp(0.9, 0.44, old), 0.09, raw));
        if (i < RINGS) {
          const p = first + i * SEG + j, q = first + i * SEG + ((j + 1) % SEG);
          idx.push(p, p + SEG, q, q, p + SEG, q + SEG);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createHazards(game) {
  const coins = [], falls = [], spikes = [], rings = [];
  const stamp = coinMaps();
  const mats = {
    coin: new THREE.MeshStandardMaterial({ color: 0xe6eefc, roughness: 0.24, metalness: 0.8, map: stamp, bumpMap: stamp, bumpScale: 4, emissive: 0x8fc0ff, emissiveMap: stamp, emissiveIntensity: 0.8 }),
    tooth: new THREE.MeshStandardMaterial({ color: 0xc4dcea, roughness: 0.34, vertexColors: true, emissive: 0x56646c, emissiveIntensity: 0.42 }),
    root: new THREE.MeshStandardMaterial({ color: 0xb4dcee, roughness: 0.34, vertexColors: true, emissive: 0x6a8290, emissiveIntensity: 0.5 }),
  };
  // what falls and what grows is as bad as the night
  addRot(mats.tooth, { size: 0.86, base: -0.05, height: 0.5, world: true, instanced: true });
  const rootRot = addRot(mats.root, { size: 0.42, base: 1, height: -1.1, instanced: true });       // from the tip down, and never so far that it stops being bone
  const mesh = {
    coin: new THREE.InstancedMesh(coinGeometry(24), mats.coin, COINS),
    tooth: new THREE.InstancedMesh(toothGeometry({ seg: 24, rings: 18 }), mats.tooth, FALLS + 4),
    root: new THREE.InstancedMesh(rootGeometry(), mats.root, SPIKES),
  };
  for (const m of Object.values(mesh)) {
    m.count = 0;
    m.visible = false;
    m.castShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    game.scene.add(m);
  }

  const rotTooth = rotAttribute(mesh.tooth, () => 0.5), rotRoot = rotAttribute(mesh.root, () => 0.5);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const ground = (x, z) => (game.world?.heightAt ? game.world.heightAt(x, z) : 0);
  const emit = (n, d) => game.events.emit(n, d);
  let serial = 0;

  const hz = {
    coins, falls, spikes, rings,
    get busy() { return coins.length + falls.length + spikes.length + rings.length > 0; },

    // onAnswer('parried'|'hit'|...) lets her comment on it.
    // rotten: his own bad tooth instead of a coin. Once `back` is set it flies to home() at `speed` and calls onHome.
    coin(from, vel, opt) {
      if (coins.length >= COINS) coins.shift();
      const c = { id: 'hc' + ++serial, pos: from.clone(), vel: vel.clone(), t: 0, spin: serial * 1.7, ...opt };
      coins.push(c);
      return c;
    },

    // A tooth the size of a wardrobe comes down on x,z after `delay` seconds.
    fall(x, z, delay, opt = {}) {
      if (falls.length >= FALLS) return;
      const f = { id: 'hf' + ++serial, pos: new THREE.Vector3(x, ground(x, z), z), t: 0, delay, r: 1.55, size: 1.5, damage: 15, yaw: serial * 2.4, landed: false, ...opt };
      falls.push(f);
      game.fx?.telegraph?.(f.pos, f.r, delay, f.gift === 'good' ? 0xffc46a : 0xff3b45);
      emit('hazard:warn', { kind: 'tooth', pos: f.pos, time: delay });
    },

    // Roots break through the cloth at x,z after `delay` seconds.
    spike(x, z, delay, opt = {}) {
      if (spikes.length >= SPIKES) spikes.shift();
      const k = { id: 'hs' + ++serial, pos: new THREE.Vector3(x, ground(x, z), z), t: 0, delay, r: 0.95, size: 2.1, damage: 20, yaw: serial * 2.1, lean: 0.25 * Math.sin(serial * 5), up: false, ...opt };
      spikes.push(k);
      game.fx?.crack?.(k.pos, { size: 1.7, angle: k.yaw });
      game.fx?.telegraph?.(k.pos, k.r, delay, 0xff3b45);
    },

    // A wave through the cloth. Its bright front is where it hurts.
    ring(pos, opt = {}) {
      const r = { id: 'hr' + ++serial, pos: pos.clone(), t: 0, speed: 11, start: 0, max: 24, damage: 15, ...opt };
      rings.push(r);
      game.fx?.ring?.(r.pos, { radius: r.max, time: r.max / r.speed, color: r.color ?? 0xff5560, linear: true });
      game.world?.ripple?.(pos.x, pos.z, 1);
      emit('hazard', { kind: 'ring', pos: r.pos });
    },

    update(dt) {
      const combat = game.combat, fx = game.fx, world = game.world;
      const R = (world?.radius || 24) + 6;

      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        if (!c) continue;                                    // the last one took her down, and the field was cleared
        c.t += dt;
        const hand = c.held?.();                             // still between her fingers
        if (hand) { c.t = 0; c.pos.copy(hand); continue; }
        if (c.back) {
          v.copy(c.home()).sub(c.pos);
          const left = v.length(), step = c.speed * dt;
          if (left <= step + 0.4 || c.t > 2) { coins.splice(i, 1); c.onHome(c); continue; }
          c.pos.addScaledVector(v, step / left);
          c.vel.copy(v).multiplyScalar(c.speed / left);
          continue;
        }
        c.vel.y -= 2.2 * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (!c.rotten) fx?.emit?.('coin', c.pos, 26, dt);
        const ans = combat?.bossPoint({ id: c.id, name: c.rotten ? 'spitback' : 'coinfan', pos: c.pos, r: c.rotten ? 0.5 : 0.34, damage: c.damage, kind: 'projectile', parryable: true });
        const gone = c.t > 3 || Math.hypot(c.pos.x, c.pos.z) > R;
        const down = c.pos.y < ground(c.pos.x, c.pos.z) + 0.1;
        if (ans && ans !== 'miss') c.onAnswer?.(ans, c);
        if (down && c.rotten) c.onDown?.(c);
        else if (down) { fx?.burst?.('coin', c.pos, { power: 0.4 }); emit('hazard', { kind: 'coin', pos: c.pos.clone() }); }
        if (gone || down || (ans && ans !== 'miss' && !c.back)) coins.splice(i, 1);
      }

      for (let i = falls.length - 1; i >= 0; i--) {
        const f = falls[i];
        f.t += dt;
        if (!f.landed && f.t >= f.delay) {
          f.landed = true;
          combat?.bossCircle({ id: f.id, name: f.name || 'rain', pos: f.pos, r: f.r, height: 2.6, damage: f.damage, kind: 'slam', unblockable: true, parryable: false });
          fx?.burst?.('land', f.pos, { power: 0.8 });
          fx?.burst?.('toothChips', f.pos, { power: 0.7 });
          fx?.ring?.(f.pos, { radius: f.r * 1.5, time: 0.3, color: 0xffd9c0 });
          world?.ripple?.(f.pos.x, f.pos.z, 0.5);
          game.shake?.(0.16, 0.18);
          emit('hazard', { kind: 'tooth', pos: f.pos });
          emit('slam', { pos: f.pos, r: f.r, strength: 0.4 });
          if (f.gift) game.teeth?.drop(v.copy(f.pos).setY(f.pos.y + 0.7).clone(), new THREE.Vector3(0, 5, 0), { delay: 0.3, lain: f.gift === 'bad' ? game.rot.time : 0 });
        }
        if (f.t > f.delay + 1.1) falls.splice(i, 1);
      }

      for (let i = spikes.length - 1; i >= 0; i--) {
        const k = spikes[i];
        k.t += dt;
        if (!k.up && k.t >= k.delay) {
          k.up = true;
          fx?.burst?.('dust', k.pos, { power: 0.7 });
          fx?.burst?.('toothChips', k.pos, { power: 0.4 });
          world?.ripple?.(k.pos.x, k.pos.z, 0.35);
          emit('hazard', { kind: 'spike', pos: k.pos });
        }
        if (k.up && k.t < k.delay + 0.2) {
          combat?.bossCircle({ id: k.line || k.id, name: k.name || 'rootcanal', pos: k.pos, r: k.r, height: 2.4, damage: k.damage, kind: 'slam', unblockable: true, parryable: false, knock: 0.6 });
        }
        if (k.t > k.delay + 1.15) spikes.splice(i, 1);
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.t += dt;
        const front = r.speed * r.t;
        if (front > r.start) {
          combat?.bossCircle({ id: r.id, name: r.name || 'scream', pos: r.pos, r: front + 0.12, inner: Math.max(0.05, front - 0.55), height: 1.1, damage: r.damage, kind: 'slam', unblockable: true, parryable: false });
        }
        if (front > r.max) rings.splice(i, 1);
      }
      draw();
    },

    clear() { coins.length = falls.length = spikes.length = rings.length = 0; draw(); },
  };

  function put(m, n) {
    m.count = n;
    m.visible = n > 0;
    if (n) m.instanceMatrix.needsUpdate = true;
  }

  function draw() {
    let n = 0;
    for (const c of coins) {
      if (c.rotten) continue;
      q.setFromEuler(e.set(c.t * 19 + c.spin, Math.atan2(c.vel.x, c.vel.z), 0));
      mesh.coin.setMatrixAt(n++, m4.compose(c.pos, q, s.setScalar(0.36)));
    }
    put(mesh.coin, n);

    n = 0;
    for (const f of falls) {
      const left = f.delay - f.t;
      if (left > FALL_TIME) continue;
      const k = left > 0 ? left / FALL_TIME : 0;
      const sink = f.landed ? smooth((f.t - f.delay - 0.55) / 0.5) : 0;
      v.copy(f.pos);
      v.y += f.size * 0.34 + k * FALL_FROM - sink * f.size * 1.2;
      q.setFromEuler(e.set(0.22 + k * 1.4, f.yaw, 0.16 - k * 0.8));
      rotTooth.setXY(n, 0.1 * f.yaw % 0.2, f.yaw * 0.37 % 1);
      mesh.tooth.setMatrixAt(n++, m4.compose(v, q, s.setScalar(f.size * 1.35)));
    }
    for (const c of coins) {
      if (!c.rotten || n >= FALLS + 4) continue;
      q.setFromEuler(e.set(c.t * (c.back ? 21 : 11), Math.atan2(c.vel.x, c.vel.z), c.t * 3));
      rotTooth.setXY(n, Math.max(0, 0.45 - (game.rot?.level ?? 0)), 0.3);      // bad enough to see, bright enough to turn
      mesh.tooth.setMatrixAt(n++, m4.compose(c.pos, q, s.setScalar(0.85)));
    }
    put(mesh.tooth, n);
    if (n) rotTooth.needsUpdate = true;

    n = 0;
    for (const k of spikes) {
      if (!k.up) continue;
      const a = k.t - k.delay;
      const rise = a < 0.09 ? smooth(a / 0.09) * 1.12 : lerp(1.12, 1, smooth((a - 0.09) / 0.1));
      const h = k.size * rise * (1 - smooth((a - 0.6) / 0.5));
      q.setFromEuler(e.set(k.lean, k.yaw, k.lean * 0.6));
      v.copy(k.pos); v.y -= 0.1;
      rotRoot.setXY(n, 0, k.yaw * 0.37 % 1);
      mesh.root.setMatrixAt(n++, m4.compose(v, q, s.set(k.r * 1.25, Math.max(0.01, h), k.r * 1.25)));
      if (n >= SPIKES) break;
    }
    put(mesh.root, n);
    if (n) { rotRoot.needsUpdate = true; rootRot.value = (game.rot?.level ?? 0) * 0.3; }
  }

  return hz;
}
