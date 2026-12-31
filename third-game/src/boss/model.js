// The Tooth Fairy. Pose the joints (see parts/rig.js), then call update(): cloth, hair, wings, eyes and cracks follow.
import * as THREE from 'three';
import { createRig, DIM } from './parts/rig.js';
import { prepareSkin } from './parts/shape.js';
import { createMaterials } from './parts/materials.js';
import { buildBody, buildNecklace } from './parts/body.js';
import { Gown, Drape } from './parts/cloth.js';
import { Hair } from './parts/hair.js';
import { Wings } from './parts/wings.js';
import { Head } from './parts/head.js';
import { WingDust, HemShade } from './parts/dust.js';

export { DIM };

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Long silver hair from two rings on the skull, and two locks that fall in front of each shoulder.
function hairStrands() {
  const list = [];
  const lock = (a, e, dir, len, width, taper = 0.55) => {
    const x = Math.sin(a), z = -Math.cos(a), c = Math.cos(e);
    list.push({ joint: 'head', at: [x * 0.31 * c, 0.42 + 0.4 * Math.sin(e), z * 0.29 * c - 0.02], dir, len, width, taper, face: [x, 0.15, z] });
  };
  for (const [n, e, wide, len, width] of [[9, 0.95, 1.35, 2.9, 0.26], [11, 0.35, 1.7, 2.55, 0.23], [7, -0.25, 1.2, 2.2, 0.22]]) for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) * 2 - 1) * wide, wob = ((i * 7 + n) % 5) / 5;
    lock(a, e, [Math.sin(a) * 0.5, -0.8, -Math.cos(a) * 0.45], len + wob * 0.55 - Math.abs(a) * 0.35, width);
    list[list.length - 1].ring = e;
  }
  for (const s of [1, -1]) for (const [a, e, len, w] of [[1.95, 0.45, 2.0, 0.17], [2.15, 0.6, 1.55, 0.11]]) lock(a * s, e, [s * 0.35, -0.9, 0.25], len, w, 0.7);
  for (let i = 0; i < 5; i++) list.push({ joint: 'head', at: [0, 0, 0], dir: [0, -1, 0], len: 1, width: 0.2, loose: true, gone: true, since: 0 }); // for locks he cuts off
  return list;
}

// Hanging sleeves: an open arc round the back of each elbow, longest at the back.
function sleeveStrands() {
  const list = [], cols = 13;
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) for (let i = 0; i < cols; i++) {
    const a = (i / (cols - 1) - 0.5) * 5.3, x = Math.sin(a), z = -Math.cos(a), back = Math.cos(a * 0.55);
    list.push({
      joint: 'upperArm' + k, sheet: k, at: [x * 0.118, -0.93 + 0.02 * back, z * 0.118], dir: [x * 0.5, -0.8, z * 0.5], len: 0.62 + 1.08 * back ** 1.4,
      gap: 0.052, spread: 2.6, free: true, calm: 1, phase: s * 1.1 + i * 0.22,
    });
  }
  return list;
}

export function createBossModel(game = {}) {
  const { renderer = null, scene = null, camera = null } = game;
  const rig = prepareSkin(createRig());
  const { root, joints: J, points } = rig;
  const mats = createMaterials({ renderer });
  const U = mats.uniforms;
  mats.telegraph.uWeapon.value = rig.index.get(J.weapon.name);

  const body = buildBody(rig, mats);
  const necklace = buildNecklace(rig, mats);
  const wings = new Wings(rig, mats);
  const dust = new WingDust(rig, U, wings), shade = new HemShade(U);
  const head = new Head(rig, mats);
  const gown = new Gown(rig, mats.overskirt, mats.petticoat);
  const hair = new Hair(rig, hairStrands(), mats.hairLong, { nodes: 11, gravity: 26, drag: 6, follow: 0.74, top: 4.8, stiff: 0.2, shadow: true, split: 3, fine: 2 });
  const sleeves = new Drape(rig, sleeveStrands(), mats.sleeve, { nodes: 8, gravity: 13, stiff: 0.12, drag: 3.5, follow: 0.55, top: 9, shadow: true });
  root.add(body.body, body.metal, body.corset, body.mantle, wings.mesh);

  // cloth, strands and mask live in world space, beside the root
  const world = new THREE.Group();
  world.name = 'fairy-world';
  world.add(gown.group, hair.mesh, sleeves.mesh, head.mask, dust.mesh, shade.mesh);
  const holder = new THREE.Group();
  holder.name = 'fairy';
  holder.add(root, world);
  if (scene) scene.add(holder);

  const flash = { k: 0, fade: 6 }, tell = { k: 0, goal: 0 }, look = new THREE.Vector2(), eye = new THREE.Vector3(0, 3, 12);
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color(), lastChest = new THREE.Vector3(), sway = new THREE.Vector3();
  let phaseGoal = 0, crackGoal = 0, stolen = 0, time = 0, first = true, broken = {}, rot = 0, spurt = 0, washing = -1, casting = true, told = false;
  const washAt = new THREE.Vector3();
  // Morning: she comes clean from the hand that took the coin, or from the wound.
  game.events?.on('rot:wash', ({ pos } = {}) => { washing = 0; washAt.copy(pos || root.position); washAt.y += 2.6; });

  const tatter = () => {
    const base = phaseGoal ? 0.2 : 0.06;
    mats.wingUniforms.uTatter.value.set(broken.L ? 0.42 : base + scars.L, broken.R ? 0.42 : base + scars.R);
  };

  // Every cut stays on her until the next try: silk gapes, porcelain cracks right there, and the rot starts from it.
  const slashes = [], sores = { body: [], mask: [] }, scars = { L: 0, R: 0 }, inv = new THREE.Matrix4(), gash = new THREE.Vector3(), gale = new THREE.Vector3(), n = new THREE.Vector3();
  const LONG = { light: 0.3, dash: 0.36, coin: 0, tooth: 0.17, plunge: 0.55, riposte: 0.6, execute: 0.62 };
  let made = 0;
  const nearest = (p, ...meshes) => { // the point of her skin next to p, at rest
    let best = 1e9, x = 0, y = 0, z = 0;
    for (const m of meshes) {
      const a = m.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        const d = (a[i] - p.x) ** 2 + (a[i + 1] - p.y) ** 2 + (a[i + 2] - p.z) ** 2;
        if (d < best) { best = d; x = a[i]; y = a[i + 1]; z = a[i + 2]; }
      }
    }
    return p.set(x, y, z);
  };
  const cut = ({ part = 'body', pos, dir, kind }) => {
    const long = LONG[kind] ?? 0.48;
    if (!pos || !long) return;
    if ((long > 0.45 || part === 'head') && hair.shear(pos, part === 'head' ? 0.9 : 0.5)) game.events.emit('boss:shorn', { pos });
    // without the mask a blow in the face costs her teeth too
    if (head.broken && (part === 'head' || long > 0.58)) {
      const at = head.lose(long > 0.45 ? 2 : 1, part === 'head' ? pos : points.mouth.getWorldPosition(new THREE.Vector3()));
      if (at) game.fx?.burst?.('toothChips', at, { power: 0.6 });
    }
    // cloth, hair and wings feel the blow where it lands
    if (dir) {
      gown.blow(pos, dir, 4 + long * 9);
      if (part === 'head') gale.copy(dir).setY(0.25).multiplyScalar(30 + 60 * long);
      if (part.startsWith('wing')) for (const l of wings.lag) if ((l.side > 0) === part.endsWith('L')) l.vel += (dir.x * n.setFromMatrixColumn(l.joint.matrixWorld, 2).x + dir.z * n.z < 0 ? -1 : 1) * (6 + 14 * long);
    }
    const lean = (made++ % 2 ? 1 : -1) * (long < 0.45 ? 0.5 : 1.1) + Math.sin(made * 2.4) * 0.22;
    if (part.startsWith('wing')) {
      const s = part.slice(-1);
      scars[s] = Math.min(0.12, scars[s] + long * 0.04); tatter();
      wings.slash(pos, s === 'L' ? 1 : -1, 0.12 + long * 0.75, lean + Math.PI / 2);
      return;
    }
    if (part !== 'head') {
      const c = gown.spot(pos, new THREE.Vector3());
      if (c.y > 0.12) {
        // in front the overskirt is open: the blade catches its edge
        const side = c.x > 0.5 ? -1 : 1, from = 0.035 + 0.1 * c.y;
        if (Math.min(c.x, 1 - c.x) < from) c.x = (from * side + 1) % 1;
        c.y = Math.min(c.y, 0.8);
        const near = slashes.find((s) => Math.hypot(((s.u - c.x + 1.5) % 1 - 0.5) * (2.26 + 6.6 * c.y), (s.v - c.y) * 2.74) < 0.24);
        if (near) { near.long = Math.min(0.75, near.long + long * 0.35); near.lean += (lean - near.lean) * 0.25; near.k = Math.min(near.k, 0.8); }
        else if (slashes.length < 12) slashes.push({ u: c.x, v: c.y, lean, long, k: 0.1 });
        else Object.assign(slashes[made % 12], { u: c.x, v: c.y, lean, long, k: 0.1 });
        return;
      }
    }
    // everything else in her own rest pose, on the skin and not on the ball it was struck through
    if (part === 'head') nearest(head.group.worldToLocal(v.copy(pos)), head.mask);
    else {
      const bone = [J.hips, J.spine, J.chest].reduce((a, b) => (Math.abs(b.getWorldPosition(sway).y - pos.y) < Math.abs(a.getWorldPosition(gash).y - pos.y) ? b : a));
      v.copy(pos).applyMatrix4(inv.copy(bone.matrixWorld).invert()).applyMatrix4(rig.rest.get(bone.name));
      nearest(v, body.corset, body.body);
    }
    const list = part === 'head' ? sores.mask : sores.body, r = Math.hypot(v.x, v.z) || 1, l = Math.min(long * 0.6, part === 'head' ? 0.2 : 0.3);
    gash.set(Math.cos(lean) * v.z / r, Math.sin(lean), -Math.cos(lean) * v.x / r).multiplyScalar(l);
    const s = { at: v.clone(), gash: gash.clone(), k: 0 };
    if (list.length < 6) list.push(s); else list[made % 6] = s;
  };
  game.events?.on('boss:hit', cut);
  game.events?.on('boss:pluck', ({ pos }) => { if (head.broken) head.lose(1, pos); });
  game.events?.on('tooth:splat', ({ pos, part }) => cut({ pos, part, kind: 'tooth' }));
  for (const e of ['player:parry', 'player:clash']) game.events?.on(e, () => { const n = mats.telegraph.uNotch; n.value = Math.min(7, n.value + 1); });
  const showWounds = (dt) => {
    slashes.forEach((s, i) => {
      if (s.k < 1) s.k = Math.min(1, s.k + dt * 7);
      const l = s.long * s.k;
      mats.gownUniforms.uCuts.value[i].set(s.u, s.v, Math.cos(s.lean) * l, Math.sin(s.lean) * l);
    });
    mats.gownUniforms.uCutN.value = slashes.length;
    for (const k of ['body', 'mask']) sores[k].forEach((s, i) => {
      s.k = Math.min(1, s.k + dt * 7);
      mats.hurt[k].uHurt.value[i].set(s.at.x, s.at.y, s.at.z, s.k);
      mats.hurt[k].uGash.value[i].copy(s.gash);
    });
  };
  const healWounds = () => {
    hair.mend(); wings.mend();
    slashes.length = sores.body.length = sores.mask.length = 0;
    scars.L = scars.R = 0; mats.telegraph.uNotch.value = 0;
    for (const k of ['body', 'mask']) for (const h of mats.hurt[k].uHurt.value) h.w = 0;
  };

  const model = {
    cut,
    root, holder, world, joints: J, bones: J, points, mats, head, gown, hair, sleeves, wings, body,
    markers: { ...points, tip: points.bladeTip, butt: points.mirror },
    sockets: {
      bladeA: points.bladeBase, bladeB: points.bladeTip, haft: points.haft, handL: points.palmL, handR: points.palmR,
      mouth: points.mouth, head: points.mask, chest: points.core, wingL: points.wingTipL, wingR: points.wingTipR, mirror: points.mirror,
    },
    weaponBase: points.bladeBase, weaponTip: points.bladeTip,
    fingersL: J.fingersL, fingersR: J.fingersR,
    phase: 1,
    lookAt: null, // Vector3 the pupils follow
    ground: null, // fn(x, z) -> floor height

    // Call after the joints are posed.
    update(dt, t = time + dt) {
      time = t;
      U.uTime.value = time;
      root.updateMatrixWorld(true);
      const cam = game.camera || camera;
      if (cam) eye.setFromMatrixPosition(cam.matrixWorld);
      if (first) { first = false; model.settle(); }

      look.set(Math.sin(time * 0.4) * 0.15, 0);
      if (model.lookAt) {
        head.group.getWorldQuaternion(q).invert();
        v.copy(model.lookAt).sub(points.mask.getWorldPosition(sway)).applyQuaternion(q).normalize();
        look.set(Math.max(-1, Math.min(1, v.x * 1.3)), Math.max(-1, Math.min(0.8, v.y * 0.9 + 0.1)));
      }
      head.update(dt, time, look);

      // the fur leans against the wind of her own movement
      v.setFromMatrixPosition(J.chest.matrixWorld);
      if (dt > 0) {
        sway.subVectors(lastChest, v).multiplyScalar(0.09 / dt).clampLength(0, 0.9).applyQuaternion(root.getWorldQuaternion(q).invert());
        mats.furSway.value.lerp(sway, 1 - Math.exp(-9 * dt));
      }
      lastChest.copy(v);

      wings.update(dt);
      dust.update(dt, time);
      shade.update(v.setFromMatrixPosition(J.hips.matrixWorld), model.ground);
      gown.update(dt, time, model.ground);
      // her own roar blows the hair out of the maw
      const gust = head.broken ? Math.min(Math.max((head.maw - 0.5) / 0.35, 0), 1) : 0;
      hair.wind.set(0, 0.2, -1).transformDirection(J.head.matrixWorld).multiplyScalar(46 * gust).add(gale);
      gale.multiplyScalar(Math.exp(-7 * dt));
      hair.ground = model.ground; hair.open = head.broken ? 1 : 0;
      hair.update(dt, time, eye);
      sleeves.update(dt, time, eye);

      // while he is being played, nothing of her may stand between the lens and him
      if (cam && game.player?.pos) {
        const see = damp(U.uSee.value.w, game.cam?.mode === 'follow' ? 1 : 0, 7, dt);
        v.copy(game.player.pos); v.y += 0.95; v.applyMatrix4(cam.matrixWorldInverse);
        if (v.z < -1.5) U.uSee.value.set(v.x / -v.z, v.y / -v.z, -v.z, see);
        U.uSee.value.w = see < 0.004 ? 0 : see;
      }

      U.uPhase.value = damp(U.uPhase.value, phaseGoal, 1.6, dt);
      U.uCrack.value = damp(U.uCrack.value, crackGoal, 3, dt);
      U.uCrackGlow.value = damp(U.uCrackGlow.value, 0.12 + 0.75 * phaseGoal, 2, dt);
      // every blow drives the rot on a little further than it will stay
      if (!told && game.rot) rot = washing < 0 ? game.rot.her : rot;
      spurt = damp(spurt, 0, 2.2, dt);
      U.uRot.value = damp(U.uRot.value, rot > 0.01 ? Math.min(1, rot + spurt) : rot, 7, dt);
      if (washing >= 0) {
        washing += dt;
        if (washing > 5) rot = 0; // by now the light has gone all the way through her
        U.uWash.value.set(washAt.x, washAt.y, washAt.z, Math.max(0.001, washing * washing * 0.6));
      }
      flash.k = Math.max(0, flash.k - flash.fade * dt * Math.max(flash.k, 0.15));
      U.uFlash.value.w = flash.k;
      tell.k = damp(tell.k, tell.goal, tell.goal > tell.k ? 26 : 9, dt);
      mats.telegraph.uTell.value.w = tell.k;
      showWounds(dt);
      // the more rotten she is, the more the moon has to hold her outline against the black throat
      U.uRim.value = 0.55 + 0.6 * U.uPhase.value * U.uRot.value;
      necklace.teeth.forEach((m, i) => {
        m.scale.setScalar(damp(m.scale.x, i < stolen ? 0.13 : 0.001, 7, dt));
        // whatever she takes goes bad in her while you watch, one after the other
        const u = m.userData, turn = i === 0 || necklace.teeth[i - 1].userData.bad > 0.5;
        u.bad = i < stolen ? Math.min(1, u.bad + (turn ? dt / 9 : 0)) : m.scale.x < 0.01 ? 0 : u.bad;
        mats.belly.uSwallow.value[i].set(Math.max(0, (m.scale.x - 0.001) / 0.129), u.bad);
        u.rot.value = u.bad * 0.8 * U.uRot.value ** 0.2;
        m.material.emissiveIntensity = (1.3 + Math.sin(time * 2.6 + i) * 0.4) * (1 - 0.6 * u.bad);
      });
    },

    // Drop all cloth and hair into place for the current pose.
    settle() {
      root.updateMatrixWorld(true);
      gown.reset(); hair.reset(); sleeves.reset(); wings.reset(); dust.reset();
      for (let i = 0; i < 40; i++) {
        gown.update(1 / 60, i / 60, model.ground); hair.update(1 / 60, i / 60, eye); sleeves.update(1 / 60, i / 60, eye);
      }
    },

    setPhase(n, { instant = false } = {}) {
      model.phase = n;
      phaseGoal = n === 2 ? 1 : 0;
      mats.gownUniforms.uTorn.value = phaseGoal;
      mats.eye.uniforms.uIris.value.setRGB(...(n === 2 ? [2.2, 0.35, 0.2] : [0.55, 1.5, 1.35]));
      if (n === 2 && instant && !head.broken) head.hideBroken(); // in the fight breakMask() does it, with flying pieces
      if (n === 1 && head.broken) head.reset();
      tatter();
      // unbound: the hair floats as if under water
      hair.gravity = n === 2 ? 12 : 26; hair.drag = n === 2 ? 4 : 6; hair.top = n === 2 ? 6.5 : 4.8; hair.tame = n === 2 ? 0.5 : 1;
      if (instant) { U.uPhase.value = phaseGoal; U.uCrackGlow.value = 0.12 + 0.75 * phaseGoal; }
    },
    // The mask bursts. dir: world direction the pieces fly.
    breakMask(dir = null) {
      if (head.broken) return;
      v.set(0, 0, 1).transformDirection(J.head.matrixWorld);
      head.shatter(world, dir?.isVector3 ? dir : v, model.ground ? model.ground(root.position.x, root.position.z) : 0);
    },
    breakWing(side) { broken[side] = true; tatter(); },
    // 0..1 worn down: cracks creep over the porcelain
    setDamage(k) { crackGoal = Math.max(0, Math.min(1, k)) * 0.62; },
    // 0..1 how rotten she is: ochre, brown, holes. Everything she wears has its own way of going bad (materials.js, rot).
    setRot(k) { told = true; if (washing < 0) rot = Math.max(0, Math.min(1, k)); },
    flash(k = 1, color = 0xfff2e6, fade = 15) {
      flash.k = Math.max(flash.k, k); flash.fade = fade;
      spurt = Math.min(0.12, spurt + 0.05 * k);
      col.set(color); U.uFlash.value.set(col.r, col.g, col.b, flash.k);
    },
    // Hold k > 0 while winding up: the cutting edge and the mirror burn in this colour.
    telegraph(k, color = null) {
      tell.goal = k;
      if (color != null) { col.set(color); const u = mats.telegraph.uTell.value; u.x = col.r; u.y = col.g; u.z = col.b; }
    },
    setMaw(k) { head.mawGoal = Math.max(0, Math.min(1, k)); },
    setEyes(k) { mats.wingUniforms.uWingGlow.value = k; },
    setBlink(k) { mats.eye.uniforms.uBlink.value = k; },
    setStolen(n) { stolen = n; },
    dissolve(k) {
      U.uDissolve.value = k; root.visible = world.visible = k < 1;
      const cast = k < 0.4; // her shadow goes with her
      if (cast === casting) return;
      casting = cast;
      for (const o of [root, world]) o.traverse((m) => { if (m.isMesh) { m.userData.cast ??= m.castShadow; m.castShadow = cast && m.userData.cast; } });
    },

    // Back to the start of the fight.
    reset(phase = 1) {
      healWounds();
      necklace.coin.scale.setScalar(game.memory?.ending === 'paid' ? 0.085 : 0.001);
      mats.maskUniforms.uGold.value = game.memory?.ending === 'struck' ? 1 : 0; // he broke it last night: she had it mended
      broken = {}; stolen = 0; crackGoal = 0; flash.k = 0; tell.goal = tell.k = 0;
      U.uCrack.value = 0;
      rot = spurt = 0; washing = -1; U.uRot.value = 0; U.uWash.value.w = 0;
      model.dissolve(0); model.setMaw(0); model.setBlink(0); model.setEyes(0);
      head.reset();
      model.setPhase(phase, { instant: true });
      first = true;
    },
  };
  return model;
}
