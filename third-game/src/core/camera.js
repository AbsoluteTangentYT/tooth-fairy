// The eye behind the knight.
// Every mode (title, intro, follow, lock-on, held, execute, unmask, death, last, dawn) only answers one question: where would
// you stand and what would you look at. The answer is blended from the last one, so no mode ever has to know another.
// Shake, kicks and the lens come on top, in real time, so they live through hitstop and slow motion.

import * as THREE from 'three';
import { clamp, lerp, damp, smooth, angleDiff } from './math.js';

const RAD = Math.PI / 180;
const DIST = 5.3, FOV = 55;
const LOW = .62, HIGH = .84, HALF_MIN = 26.5 * RAD, HALF_FAR = 22.5 * RAD, HALF_MAX = 33.5 * RAD;
const TITLE_FROM = new THREE.Vector3(-2.29, .72, 18.36), TITLE_AT = new THREE.Vector3(-4.02, 1.95, 8.43);
const MOON = Math.PI - .124;                    // the bearing of the moon, and of the sun that takes its place

export function createCamera(game) {
  const { camera, settings } = game;
  const now = { pos: new THREE.Vector3(0, 3, 22), quat: new THREE.Quaternion(), fov: FOV };       // what is on screen, before shake
  const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: FOV };              // where the blend started
  const want = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: FOV, quat: new THREE.Quaternion() };
  const pivot = new THREE.Vector3(0, 1.45, 14);
  const lockTarget = new THREE.Vector3(), lockSmooth = new THREE.Vector3(0, 3, -8);
  const up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();
  const v = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();
  const jolt = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };       // a spring the blows push on

  const lean = { x: 0, y: 0, z: 0, roll: 0, tilt: 0, to: { x: 0, y: 0, z: 0, roll: 0, tilt: 0 }, hold: 0, back: 7 };   // a short move of the whole shot, see accent()

  let mode = 'title', modeT = 0, modeEnd = 0, blendT = 1, blendDur = 1, opt = {};
  let yaw = Math.PI, pitch = .16, dist = DIST, lookIdle = 9, peekYaw = 0, peekPitch = 0;
  let trauma = 0, lens = 0, lensV = 0, time = 0, sprintLens = 0, plea = 0, slip = 0, slipSide = 0, seen = '';

  const cam = {
    locked: false, lockTarget: null, yaw, pitch,
    get mode() { return mode; },
    get sunSide() { return mode === 'dawn' ? opt.side : 0; },   // +1: the sun stands on the left of the picture, see below
    get position() { return camera.position; },
    update, reset, toggleLock, setLock, shake, kick, push, accent, play, fight,
    // straight at a pose, for tests and screenshots
    debug(pos, look, fov = FOV) { opt = { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov }; mode = 'debug'; blendT = blendDur; },
  };

  // ------------------------------------------------------------------ who we look at

  const player = () => game.player;
  const boss = () => (game.boss?.pos ? game.boss : null);

  function bossPoint(out, h) {
    const b = boss();
    if (!b) return out.set(0, 3, -8);
    if (h === undefined && b.lockPoint?.isVector3) return out.copy(b.lockPoint);
    return out.copy(b.pos).setY((b.pos.y || 0) + (h ?? 3.1));
  }

  function faceOf(out) {
    const h = boss()?.hurtboxes?.find((x) => x.part === 'head');
    return h ? out.copy(h.b) : bossPoint(out, 4.4);
  }

  function setLock(on) {
    const b = boss(), was = cam.locked;
    cam.locked = !!on && !!b && b.alive !== false;
    if (cam.locked !== was) game.events?.emit('player:lock', { on: cam.locked });
  }
  function toggleLock() {
    if (cam.locked) { setLock(false); return; }
    setLock(true);
    if (!cam.locked && player()) { yaw = player().yaw; }                    // nobody to look at: look ahead
  }

  // ------------------------------------------------------------------ modes

  function go(name, blend, o = {}) {
    from.pos.copy(now.pos); from.quat.copy(now.quat); from.fov = now.fov;
    blendT = blend > 0 ? 0 : 1; blendDur = Math.max(blend, 1e-3);
    mode = name; modeT = 0; opt = o; modeEnd = o.dur ?? 0;
  }

  // a shot for a few seconds, then back behind the knight
  function play(name, dur = 2.5, o = {}) { go(name, o.blend ?? .7, { ...o, dur }); }
  function fight(blend = .8) { go('follow', blend); }

  function sunrise() {
    const p = player().pos, b = Math.atan2(p.x - now.pos.x, p.z - now.pos.z);
    go('dawn', 2.6, { from: b, d: Math.hypot(p.x - now.pos.x, p.z - now.pos.z), side: -Math.sign(angleDiff(MOON, b)) || 1 });
  }

  const modes = {
    // low in the linen beside the sleeping knight, the moon beyond, breathing
    title() {
      const s = Math.sin(time * .11), c = Math.sin(time * .083 + 1);
      want.pos.set(TITLE_FROM.x + s * .3, TITLE_FROM.y + c * .1, TITLE_FROM.z + c * .3);
      want.look.set(TITLE_AT.x + s * .2, TITLE_AT.y + c * .05, TITLE_AT.z);
      want.fov = 40;
    },

    // the knight wakes, something comes down between them and the moon: a long lens draws her close and the moon huge
    intro() {
      const p = player(), k = p.pos, s = Math.sin(p.yaw), c = Math.cos(p.yaw), u = smooth(modeT / 1.6), z = smooth((modeT - .7) / 1.5);
      const back = lerp(3.5, 4.1, u), aside = lerp(.75, 1.2, u);
      want.pos.set(k.x - s * back - c * aside, k.y + lerp(.8, 1.3, u), k.z - c * back + s * aside);
      bossPoint(v);
      const a = Math.atan2(-want.pos.x, -6.5 - want.pos.z) + .11, d = 24;
      want.look.set(want.pos.x + Math.sin(a) * d, lerp(2.5, 3.5, z) + clamp(v.y - 3.4, 0, 9) * .32, want.pos.z + Math.cos(a) * d);
      want.fov = lerp(44, 30, z) - Math.max(0, modeT - 2.2) * .5;
    },

    follow(rdt) { follow(rdt); },

    // in her fist, face to face
    held(rdt) {
      const p = player().pos; bossPoint(v, 4.4);
      const a = Math.atan2(v.x - p.x, v.z - p.z) + 1.05 + modeT * .12;
      w.lerpVectors(p, v, .5); w.y = lerp(p.y + 1.1, v.y, .55);
      want.pos.set(w.x - Math.sin(a) * 5.4, w.y - .5, w.z - Math.cos(a) * 5.4);
      want.look.copy(w); want.fov = 48 - Math.min(modeT, 2) * 3;
      yaw = dampAngle(yaw, Math.atan2(v.x - p.x, v.z - p.z), 3, rdt);
    },

    // the critical: off the shoulder, close to the wound
    execute(rdt) {
      const p = player().pos; bossPoint(v, 2.4);
      const to = Math.atan2(v.x - p.x, v.z - p.z), a = to + .85 - modeT * .16, end = boss()?.state === 'beaten';
      w.lerpVectors(p, v, .45); w.y = p.y + (end ? 2.05 : 1.75);
      const d = room(w.x, w.z, a, end ? 6 : 4.7);
      want.pos.set(w.x - Math.sin(a) * d, p.y + 1.35, w.z - Math.cos(a) * d);
      want.look.copy(w); want.fov = 47;
      yaw = dampAngle(yaw, to, 4, rdt);
    },

    // the blow that ends it: low and from the side, his blade still out, and she goes down before him
    fell(rdt) {
      const p = player().pos; bossPoint(v, 2.9);
      const to = Math.atan2(v.x - p.x, v.z - p.z), near = Math.hypot(v.x - p.x, v.z - p.z);
      opt.side ??= room(p.x, p.z, to + 1.2, 9) >= room(p.x, p.z, to - 1.2, 9) ? 1 : -1;
      const a = to + opt.side * (1.2 - modeT * .14);
      w.lerpVectors(p, v, .55); w.y = p.y + lerp(2.5, 1.9, smooth(modeT / 1.6));
      const d = room(w.x, w.z, a, clamp(5.6 + near * .45, 6, 11));
      want.pos.set(w.x - Math.sin(a) * d, p.y + .75, w.z - Math.cos(a) * d);
      want.look.copy(w); want.fov = lerp(52, 45, smooth(modeT / 2));
      yaw = dampAngle(yaw, to, 4, rdt); cam.yaw = yaw;
    },

    // the mask comes off: close under her bowed face, and when it bursts back and low, for the roar, the wings and the teeth
    unmask(rdt) {
      const p = player().pos, b = boss() || p; faceOf(v);
      const to = Math.atan2(v.x - p.x, v.z - p.z), near = Math.hypot(v.x - p.x, v.z - p.z);
      if (!opt.face) { opt.face = v.clone(); opt.side = Math.sign(angleDiff(to, MOON)) || 1; opt.front = (b.yaw ?? to + Math.PI) + Math.PI; }
      opt.face.lerp(v, 1 - Math.exp(-5 * rdt)); opt.front += angleDiff(opt.front, b.yaw + Math.PI) * (1 - Math.exp(-3 * rdt));
      const u = smooth(modeT / 2.6), since = opt.burst === undefined ? 0 : modeT - opt.burst, r = smooth(since / .55);
      const f = opt.face, a = opt.front + opt.side * (.62 - modeT * .05), d = lerp(4.6, 3.3, u);
      want.pos.set(f.x - Math.sin(a) * d, f.y - lerp(.9, .55, u), f.z - Math.cos(a) * d);
      want.look.set(f.x, f.y - .15, f.z);
      if (r > 0) {
        // behind the knight if he is close, before him if he is far, never in his neck; and up, to look into it
        const a2 = opt.front + opt.side * .26, up = smooth((since - .35) / 1.7);
        const d2 = room(b.pos.x, b.pos.z, a2, near > 8 ? 7.2 : Math.max(7.2, near + 3)) - up * 1.3;
        w.set(b.pos.x - Math.sin(a2) * d2, lerp(1.05, 4.3, up), b.pos.z - Math.cos(a2) * d2); want.pos.lerp(w, r);
        w.set(b.pos.x, lerp(3.0, 3.9, up), b.pos.z); want.look.lerp(w, r);
      }
      want.fov = lerp(44 - u * 6, 55, r);
      yaw = dampAngle(yaw, to, 3, rdt);
    },

    // you lie there, the eye drifts up, she stands over you
    death() {
      const p = player().pos, u = smooth(modeT / 4.5), flat = player().lies ? smooth(modeT / 1.6) : 0; bossPoint(v, 3.4);
      const a = opt.yaw + modeT * .1, d = lerp(lerp(4.6, 3.5, u), 5.5, flat);
      want.pos.set(p.x - Math.sin(a) * d, p.y + lerp(lerp(1.5, 2.9, u), 2.6, flat), p.z - Math.cos(a) * d);
      want.look.set(p.x, p.y + lerp(.5, .1, flat), p.z).lerp(v, lerp(lerp(.3, .38, u), .25, flat));
      want.fov = lerp(54, 48, u);
    },

    // struck or paid: the two of them from the side, she in her full height and, if it can be had, the light behind her
    last(rdt) {
      const p = player().pos; bossPoint(v);
      const to = Math.atan2(v.x - p.x, v.z - p.z), diff = angleDiff(to, MOON);
      opt.side ??= Math.abs(diff) > .12 ? Math.sign(diff) : Math.sign(angleDiff(to, Math.atan2(p.x - now.pos.x, p.z - now.pos.z))) || 1;
      opt.tall = damp(opt.tall ?? 3.9, clamp(v.y + 2.3, 3.4, 9), 4.5, rdt);
      const a = to + opt.side * (clamp(diff * opt.side, .72, 1.2) - modeT * .025);
      w.lerpVectors(p, v, .56);
      const d = room(w.x, w.z, a, clamp(opt.tall * 1.5 + 1.1, 6, 12.5));
      want.pos.set(w.x - Math.sin(a) * d, p.y + 1.05, w.z - Math.cos(a) * d);
      want.look.set(w.x, p.y + opt.tall * .5, w.z); want.fov = 47;
      if (modeT > 11) sunrise();
    },

    // and then there is only the knight, and the morning
    dawn() {
      const p = player().pos, u = smooth(modeT / 3), k = smooth(modeT / 12);
      const a = opt.from + angleDiff(opt.from, MOON - opt.side * .72) * u, d = lerp(opt.d, lerp(4.3, 6.4, k), u);
      want.pos.set(p.x - Math.sin(a) * d, p.y + lerp(1.05, lerp(.95, 1.7, k), u), p.z - Math.cos(a) * d);
      const b = a + opt.side * .36;                                         // him on one side, the sun on the other, the words between
      want.look.set(want.pos.x + Math.sin(b) * 10, want.pos.y + lerp(.9, 1.25, u), want.pos.z + Math.cos(b) * 10); want.fov = 44;
    },

    debug() { want.pos.copy(opt.pos); want.look.copy(opt.look); want.fov = opt.fov; },
  };

  const dampAngle = (a, b, k, dt) => a + angleDiff(a, b) * (1 - Math.exp(-k * dt));

  function follow(rdt) {
    const p = player(), input = game.input, b = boss();
    // the pivot hangs on the knight by a short rubber band: hops and rolls stay smooth, steps stay exact
    const kx = 1 - Math.exp(-15 * rdt), ky = 1 - Math.exp(-(p.pos.y + 1.45 < pivot.y - .8 ? 15 : 7) * rdt);      // out of her fist it falls with him
    pivot.x += (p.pos.x + p.vel.x * .05 - pivot.x) * kx;
    pivot.z += (p.pos.z + p.vel.z * .05 - pivot.z) * kx;
    pivot.y += (p.pos.y + 1.45 - pivot.y) * ky;

    const look = game.state === 'fight' || game.state === undefined ? input?.look : null;
    const lx = look?.x || 0, ly = look?.y || 0;
    if (Math.abs(lx) + Math.abs(ly) > .0004) lookIdle = 0; else lookIdle += rdt;

    if (cam.locked && b) {
      bossPoint(lockTarget);
      lockSmooth.x = damp(lockSmooth.x, lockTarget.x, 9, rdt); lockSmooth.y = damp(lockSmooth.y, lockTarget.y, lockTarget.y > lockSmooth.y + .5 ? 12 : 5, rdt); lockSmooth.z = damp(lockSmooth.z, lockTarget.z, 9, rdt);
      const dx = lockSmooth.x - pivot.x, dz = lockSmooth.z - pivot.z, d = Math.hypot(dx, dz);
      // up close the bearing swings wildly, so the closer she is the lazier the eye
      const sure = smooth((d - .4) / 2.6);
      peekYaw = lookIdle < .5 ? clamp(peekYaw - lx * .8, -.7, .7) : damp(peekYaw, 0, 2.6, rdt);
      peekPitch = lookIdle < .5 ? clamp(peekPitch + ly * .7, -.25, .4) : damp(peekPitch, 0, 2.6, rdt);
      const to = Math.atan2(dx, dz), diff = angleDiff(yaw, to), step = diff * (1 - Math.exp(-(2 + 6.5 * sure) * rdt));
      yaw += clamp(step, -6.5 * rdt, 6.5 * rdt);

      const far = smooth((d - 5) / 12), high = clamp((lockSmooth.y - 3.4) / 5, 0, 1), close = 1 - smooth((d - 1.8) / 6);
      dist = damp(dist, DIST - (game.combat?.last ? .55 : 0) + 1.0 * close + .5 * far + 2.7 * high, 4 + 2 * high, rdt);
      plea = damp(plea, b.state === 'beaten' ? 1 : 0, 2.2, rdt);              // she kneels and holds out her hand: step aside, see her face
      // his back to the edge of the bed: no room behind him, so the eye slides round to the side that has more of it, and up
      const short = 1 - fitBehind(yaw + peekYaw, dist) / dist;
      if (short < .04) slipSide = 0; else slipSide ||= fitBehind(yaw + peekYaw + .7, dist) > fitBehind(yaw + peekYaw - .7, dist) ? 1 : -1;
      slip = damp(slip, slipSide * Math.min(1.15 - .4 * far, short * 2.1), 3.2, rdt);
      const a = yaw + peekYaw + slip, rise = lerp(.8, .55, Math.max(high, close * .7)) + peekPitch * 5 + short * .7, aside = lerp(lerp(.34, .6, close), 1.75, plea);
      const back = fitBehind(a, dist);
      want.pos.set(pivot.x - Math.sin(a) * back - Math.cos(a) * aside, pivot.y + rise, pivot.z - Math.cos(a) * back + Math.sin(a) * aside);

      // frame both: the knight's feet rest at LOW, her crown at HIGH (shares of half the picture). The lens opens if it must,
      // and when even that is not enough the knight gives a little, but never leaves the picture
      const hp = Math.hypot(pivot.x - want.pos.x, pivot.z - want.pos.z), hb = Math.hypot(lockSmooth.x - want.pos.x, lockSmooth.z - want.pos.z);
      const feet = Math.atan2(pivot.y - 1.45 - want.pos.y, hp), crown = Math.atan2(lockSmooth.y + 2.1 - want.pos.y, Math.max(hb, 2.5));
      const S = Math.tan(clamp(crown - feet, .1, 1.4)), LH = LOW * HIGH, sum = LOW + HIGH;
      const half = clamp(Math.atan((Math.sqrt(sum * sum + 4 * S * S * LH) - sum) / (2 * S * LH)), lerp(HALF_MIN, HALF_FAR, far), HALF_MAX + .075 * high + .07 * short), T = Math.tan(half);
      const spare = Math.max(0, crown - feet - Math.atan(LOW * T) - Math.atan(HIGH * T));
      const mid = Math.min(feet + Math.atan(LOW * T) + spare * .6, feet + Math.atan(lerp(.84, .95, short) * T));
      pitch = damp(pitch, -mid, 6 + 7 * high, rdt);
      const r = 10, t = a + plea * .16 - slip * .4;
      want.look.set(want.pos.x + Math.sin(t) * Math.cos(pitch) * r, want.pos.y - Math.sin(pitch) * r, want.pos.z + Math.cos(t) * Math.cos(pitch) * r);
      want.fov = damp(want.fov, half * 2 / RAD, 4 + 6 * high, rdt);
      cam.yaw = a;
      cam.lockTarget = lockTarget;
    } else {
      cam.lockTarget = null;
      yaw -= lx; pitch = clamp(pitch + ly, -.62, 1.15);
      peekYaw = damp(peekYaw, 0, 6, rdt);
      // running sideways drags the eye round a little, so you see where you go without touching the mouse
      const m = input?.move;
      if (m && lookIdle > .8 && !p.move) yaw -= m.x * .75 * rdt * (input.device === 'pad' ? 1.35 : 1);
      dist = damp(dist, DIST + .2, 4, rdt);
      const back = fitBehind(yaw, dist * Math.cos(pitch));
      want.pos.set(pivot.x - Math.sin(yaw) * back, pivot.y + .35 + Math.sin(pitch) * dist, pivot.z - Math.cos(yaw) * back);
      const r = 10;
      want.look.set(want.pos.x + Math.sin(yaw) * Math.cos(pitch) * r, want.pos.y - Math.sin(pitch) * r, want.pos.z + Math.cos(yaw) * Math.cos(pitch) * r);
      want.fov = damp(want.fov, FOV + 2, 5, rdt);
      bossPoint(lockSmooth);
      cam.yaw = yaw;
    }
    if (yaw > Math.PI) yaw -= Math.PI * 2; else if (yaw < -Math.PI) yaw += Math.PI * 2;
    cam.pitch = pitch;
  }

  // how far back there is room before the edge of the bed (or the giant teeth of phase two)
  const fitBehind = (a, d) => room(pivot.x, pivot.z, a, d);
  function room(ox, oz, a, d) {
    const w_ = game.world, R = Number.isFinite(w_?.cameraRadius) ? w_.cameraRadius : (w_?.radius ?? 24) + 1.2;
    const dx = -Math.sin(a), dz = -Math.cos(a);
    const b = ox * dx + oz * dz, c = ox * ox + oz * oz - R * R, disc = b * b - c;
    if (disc <= 0) return d;
    return clamp(-b + Math.sqrt(disc), 1.6, d);
  }

  // ------------------------------------------------------------------ shake and lens

  function shake(amount) { trauma = Math.min(1, Math.max(trauma, amount * .9) + amount * .15); }
  function kick(deg) { lensV += deg * 14; }                                 // negative = punch in
  function push(dir, amount = 1) { jolt.vel.addScaledVector(dir, amount * 5); }
  // the operator takes part: a quick step in, aside or down with a tilt, held for a moment, then slowly back. metres and radians, in the picture's own axes
  function accent({ into = 0, side = 0, rise = 0, roll = 0, hold = .16, back = 7 }) {
    if (mode !== 'follow') return;
    lean.to.x = side; lean.to.y = rise; lean.to.z = -into; lean.to.roll = roll;
    lean.to.tilt = Math.max(0, into) * .055;                                // nearer means under her chin: look up, or her head leaves the picture
    lean.hold = hold; lean.back = back;
  }

  const wob = (s, t) => Math.sin(t * 1.0 + s) * .5 + Math.sin(t * 2.27 + s * 1.7) * .3 + Math.sin(t * 4.1 + s * 2.3) * .2;

  // ------------------------------------------------------------------ every frame

  function update(dt, rdt = dt) {
    if (!player()) return;
    rdt = Math.min(rdt, .05);
    time += rdt; modeT += rdt;
    watch();
    if (modeEnd && modeT >= modeEnd) fight(opt.back ?? .7);

    modes[mode](rdt);
    m4.lookAt(want.pos, want.look, up); want.quat.setFromRotationMatrix(m4);
    if (blendT < 1) {
      blendT = Math.min(1, blendT + rdt / blendDur);
      const k = smooth(blendT);
      now.pos.lerpVectors(from.pos, want.pos, k);
      now.quat.slerpQuaternions(from.quat, want.quat, k);
      now.fov = lerp(from.fov, want.fov, k);
    } else { now.pos.copy(want.pos); now.quat.copy(want.quat); now.fov = want.fov; }

    const floor = (game.world?.heightAt?.(now.pos.x, now.pos.z) ?? 0) + .38;
    if (now.pos.y < floor) now.pos.y = floor;

    const s = settings?.shake ?? 1;
    trauma = Math.max(0, trauma - rdt * 1.9);
    const k = trauma * trauma, t = time * 21;                 // game.shake has the setting in it already
    jolt.vel.addScaledVector(jolt.pos, -190 * rdt).multiplyScalar(Math.exp(-15 * rdt));
    jolt.pos.addScaledVector(jolt.vel, rdt);
    lensV += (-lens * 210 - lensV * 19) * rdt; lens += lensV * rdt;
    sprintLens = damp(sprintLens, mode === 'follow' && player().state === 'sprint' ? 4 : 0, 4, rdt);

    if (lean.hold > 0 && mode !== 'follow') lean.hold = 0;
    lean.hold -= rdt;
    for (const a in lean.to) lean[a] = damp(lean[a], lean.hold > 0 ? lean.to[a] : 0, lean.hold > 0 ? 24 : lean.back, rdt);

    camera.position.copy(now.pos);
    v.set(lean.x, lean.y, lean.z).multiplyScalar(s).applyQuaternion(now.quat); camera.position.add(v);
    if (camera.position.y < floor) camera.position.y = floor;
    v.set(wob(1, t), wob(5, t), 0).multiplyScalar(k * .16).applyQuaternion(now.quat);
    camera.position.add(v).addScaledVector(jolt.pos, s);
    e.set(wob(9, t) * k * .036 + lean.tilt * s, wob(13, t) * k * .036, wob(17, t) * k * .05 + lean.roll * s);
    camera.quaternion.copy(now.quat).multiply(q.setFromEuler(e));
    const f = now.fov + lens * s + sprintLens;
    if (Math.abs(camera.fov - f) > .005) { camera.fov = f; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  // the state of the game and of the knight picks the shot
  function watch() {
    const s = game.state, p = player();
    if (s !== seen) {
      if (s === 'title') { go('title', seen === '' || seen === 'loading' ? 0 : 1.2); setLock(false); }
      else if (s === 'intro') go('intro', 1.1);
      else if (s === 'fight' && mode !== 'follow') { placeBehind(); setLock(true); fight(seen === 'intro' ? 1.0 : 0); }
      else if (s === 'dead') { go('death', 1.6, { yaw: cam.yaw }); setLock(false); }
      else if (s === 'victory') { if (mode !== 'last') go('last', 1.3); setLock(false); }
      seen = s;
    }
    if (cam.locked && boss()?.alive === false) setLock(false);
    if (s !== 'fight') return;
    if (p.state === 'held' && mode !== 'held') go('held', .45);
    else if (mode === 'held' && p.state !== 'held') fight(.45);
    if (p.move === 'execute' && mode !== 'execute') go('execute', .35);
    else if (mode === 'execute' && p.move !== 'execute') fight(.6);
  }

  function placeBehind() {
    const p = player(); if (!p) return;
    const b = boss();
    yaw = b ? Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z) : p.yaw;
    pitch = .1; dist = DIST; peekYaw = peekPitch = 0;
    pivot.set(p.pos.x, p.pos.y + 1.45, p.pos.z);
    bossPoint(lockSmooth); want.fov = FOV;
    cam.yaw = yaw;
  }

  // straight back into the fight, no travel
  function reset() {
    trauma = lens = lensV = sprintLens = plea = slip = slipSide = 0; jolt.pos.set(0, 0, 0); jolt.vel.set(0, 0, 0);
    lean.x = lean.y = lean.z = lean.roll = lean.tilt = lean.hold = 0;
    if (!player()) return;
    placeBehind();
    if (game.state === 'fight') { setLock(true); mode = 'follow'; modeT = modeEnd = 0; blendT = 1; }
  }

  game.events?.on('boss:unmask', (d) => play('unmask', d?.dur ?? 3.4, { blend: .8, back: .9 }));
  game.events?.on('boss:maskbreak', () => { if (mode === 'unmask') opt.burst = modeT; });
  game.events?.on('boss:beaten', () => { if (mode === 'follow') play('fell', 2.1, { blend: .28, back: 1.1 }); });
  game.events?.on('boss:paid', () => go('last', 1.2));
  game.events?.on('boss:gone', () => { if (game.state === 'victory' && mode !== 'dawn') sunrise(); });
  // the giant teeth come up through the bed one by one, and each one is felt
  game.events?.on('maw:tooth', ({ pos }) => shake(.42 - Math.min(.24, pos.distanceTo(player().pos) * .012)));
  // what he does to her with her own medicine is worth a closer look
  const relish = (k) => { accent({ into: 1.5 * k, rise: -.3 * k, roll: .03 * k, hold: .45 * k, back: 4 }); kick(-3 * k); };
  game.events?.on('spit:back', () => { accent({ into: .5, roll: -.03, hold: .12 }); kick(-2); });
  game.events?.on('spit:volley', () => { accent({ into: -.6, roll: .03, hold: .12 }); shake(.3); });
  game.events?.on('spit:home', () => relish(1));
  game.events?.on('boss:choke', () => relish(1.2));
  game.events?.on('maw:land', ({ hit }) => { if (hit === 'her' || hit === 'both') relish(.8); });

  return cam;
}
