// The Sleepless Knight: rig, animation runtime (keyed poses + IK + inertial blending) and secondary motion.
// Poses live in knight_anims.js, looks in knight_model.js, timings in moves.js. This file never moves `root`.
import * as THREE from 'three';
import { MOVES } from './moves.js';
import { CLIPS, CH, N, evalClip, locoPose } from './knight_anims.js';
import { buildKnightModel } from './knight_model.js';

export { MOVES, CLIPS };

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Bind pose: arms and legs straight down, facing +Z, left = +X. [parent, x, y, z] offset from the parent joint.
export const RIG = {
  hips: ['body', 0, .95, 0],
  spine: ['hips', 0, .10, 0],
  chest: ['spine', 0, .17, 0],
  neck: ['chest', 0, .27, -.005],
  head: ['neck', 0, .07, .01],
  clavL: ['chest', .055, .20, 0], upperArmL: ['clavL', .155, 0, 0], foreArmL: ['upperArmL', 0, -.28, 0], handL: ['foreArmL', 0, -.255, 0],
  clavR: ['chest', -.055, .20, 0], upperArmR: ['clavR', -.155, 0, 0], foreArmR: ['upperArmR', 0, -.28, 0], handR: ['foreArmR', 0, -.255, 0],
  fingersL: ['handL', 0, -.085, 0], fingersR: ['handR', 0, -.085, 0],
  thighL: ['hips', .098, -.03, 0], shinL: ['thighL', 0, -.43, 0], footL: ['shinL', 0, -.41, 0], toeL: ['footL', 0, -.05, .13],
  thighR: ['hips', -.098, -.03, 0], shinR: ['thighR', 0, -.43, 0], footR: ['shinR', 0, -.41, 0], toeR: ['footR', 0, -.05, .13],
};
const UA = .28, FA = .255, TH = .43, SH = .41, ANKLE = .08;
const HIP = new THREE.Vector3(0, .95, 0);
export const BLADE = { base: .16, tip: 1.38 };       // metres from the grip centre along the sword's +Y

const HAND_FROM_SWORD = Q().setFromAxisAngle(X, -Math.PI / 2);
const SWORD_IN_HAND = Q().setFromAxisAngle(X, Math.PI / 2);

function dirQuat(az, el, roll, out) {
  // sword frame: +Y = along the blade, +Z = cutting edge
  const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), cr = Math.cos(roll), sr = Math.sin(roll);
  _y.set(sa * ce, se, ca * ce);
  _z.set(sa * se * cr + ca * sr, -ce * cr, ca * se * cr - sa * sr);
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q1 = Q(), _q2 = Q(), _q3 = Q(), _v1 = V(), _v2 = V(), _v3 = V(), _v5 = V();
const euler = (yaw, pitch, roll, out) => out.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));

function rotVec(q, out) {             // quaternion -> rotation vector, short way round
  const s = q.w < 0 ? -1 : 1, w = Math.min(1, q.w * s), l = Math.hypot(q.x, q.y, q.z);
  if (l < 1e-7) return out.set(0, 0, 0);
  return out.set(q.x, q.y, q.z).multiplyScalar(s * 2 * Math.atan2(l, w) / l);
}
function fromRotVec(v, out) {
  const a = v.length();
  if (a < 1e-7) return out.identity();
  return out.setFromAxisAngle(_v5.copy(v).multiplyScalar(1 / a), a);
}

const QN = ['hq', 'cq', 'nq', 'sq', 'lq'];
const LINS = [CH.hx, CH.hy, CH.hz, CH.rx, CH.ry, CH.rz, CH.g, CH.lx, CH.ly, CH.lz, CH.erx, CH.ery, CH.erz, CH.elx, CH.ely, CH.elz,
  CH.kl, CH.kr, CH.by, CH.tum, CH.piv, CH.open, CH.flw, CH.flp, CH.frw, CH.frp];
const WRAPS = new Set([CH.by, CH.tum]);

export function createKnight(game = {}) {
  const root = new THREE.Group(); root.name = 'knight';
  const body = new THREE.Group(); root.add(body);
  const bones = { body };
  for (const [name, [p, x, y, z]] of Object.entries(RIG)) {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
    bones[p].add(b); bones[name] = b;
  }
  const sword = new THREE.Group(); sword.name = 'sword';
  sword.quaternion.copy(SWORD_IN_HAND); sword.position.set(.018, -.085, .012);
  bones.handR.add(sword);
  const bladeBase = new THREE.Object3D(), bladeTip = new THREE.Object3D();
  bladeBase.position.y = BLADE.base; bladeTip.position.y = BLADE.tip; sword.add(bladeBase, bladeTip);

  root.updateMatrixWorld(true);
  const model = buildKnightModel({ root, body, bones, sword, game, quality: game.quality });

  // ---- pose state
  const target = new Float64Array(N), over = new Float64Array(N);
  const cur = { lin: new Float64Array(N), hq: Q(), cq: Q(), nq: Q(), sq: Q(), lq: Q() };
  const prev = { lin: new Float64Array(N), hq: Q(), cq: Q(), nq: Q(), sq: Q(), lq: Q() };
  const goal = { hq: Q(), cq: Q(), nq: Q(), sq: Q(), lq: Q() };
  const off = { t: 9, lam: 40, x: new Float64Array(N), v: new Float64Array(N), qx: {}, qv: {} };
  for (const k of QN) { off.qx[k] = V(); off.qv[k] = V(); }
  let clip = null, clipName = 'loco', clipT = 0, clipSpeed = 1, clipDir = 0, pendingFade = 0, holdEnd = false, first = true;
  let overlay = null, overlayT = 0, overlayW = 0;                 // laid over whatever runs: a hand to the ground, to the jaw, before the eyes
  let last = false, sore = 0, still = 0, grazed = 0, thrown = 'coin', picked = 'white', blow = null;     // seconds he still feels the gap, seconds he has stood, what is in the hand
  const gale = V();                                               // wind that is not the dream's: her roar, her wings
  const loco = { x: 0, z: 0, sx: 0, sz: 0, sprint: false, locked: false, phase: 0, w: 0, ax: 0, az: 0, sprintW: 0, lockW: 0, proud: 0 };
  let time = 0, charge = 0, tired = 0;
  const feet = [
    { side: 1, x: .13, z: .2, y: 0, lock: false, wx: 0, wz: 0, ox: 0, oz: 0, step: -1, sx: 0, sz: 0, contact: true, g: 0 },
    { side: -1, x: -.13, z: -.2, y: 0, lock: false, wx: 0, wz: 0, ox: 0, oz: 0, step: -1, sx: 0, sz: 0, contact: true, g: 0 },
  ];
  const recoil = { x: V(), v: V() };       // little spring that hits and landings push on
  const lastPos = V();

  function startBlend(fade) { pendingFade = Math.max(.02, fade); }

  const api = {
    root, body, bones, sword, model, MOVES, CLIPS,
    sockets: { handR: bones.handR, handL: bones.handL, head: bones.head, chest: bones.chest, hips: bones.hips, footL: bones.footL, footR: bones.footR,
      bladeBase, bladeTip, palmL: model.palmL },
    points: { bladeBase, bladeTip, hand: bones.handR, chest: bones.chest, head: bones.head },
    look: null,                          // THREE.Vector3 in world space the head follows, or null
    ground: null,                        // optional (x, z) => y
    onStep: null,                        // (side 'L'|'R', speed)
    current: 'loco', time: 0, done: false,

    play(name, { fade = .08, speed = 1, dir = null, from = 0, hold = false } = {}) {
      if (CLIPS[name]?.mask && !CLIPS[name].hold) { overlay = CLIPS[name]; overlayT = 0; overlayW = overlay.whole ? 0 : 1; return true; }
      if (name === 'bait') thrown = 'coin';
      if (name === 'loco' || name === 'idle') return api.stop(fade);
      const c = CLIPS[name === 'death' ? lastFall() : name];
      if (!c) { console.warn('[knight] no clip', name); return false; }
      if (game.player) game.player.lies = name === 'death';   // sooner or later flat on the floor: the camera looks lower
      clip = c; clipName = name; clipT = from; clipSpeed = speed; holdEnd = hold || !!c.hold;
      clipDir = dir ? Math.atan2(dir.x, dir.z) : 0;
      api.current = name; api.time = clipT; api.done = false;
      startBlend(fade);
      return true;
    },
    stop(fade = .16) {
      if (clip) startBlend(fade);
      clip = null; clipName = 'loco'; api.current = 'loco'; api.done = true;
      return true;
    },
    locomotion({ x = 0, z = 0, sprint = false, locked = false } = {}) { loco.x = x; loco.z = z; loco.sprint = sprint; loco.locked = locked; },
    blade(a, b) { bladeBase.getWorldPosition(a); bladeTip.getWorldPosition(b); },
    setTeeth(n) { model.setTeeth(n); }, setCoins(n) { model.setCoins(n); },
    flash(color = 0xffffff, amount = 1) { model.flash(color, amount); },
    charge(c) { charge = clamp(c, 0, 1); model.setCharge(charge); },
    coinGlow(c) { model.setCoinGlow(c); },
    tired(v) { tired = clamp(v, 0, 1); },
    // a wind that blows him: dir in the world, as hard as it carries him metres
    gale(dir, metres) {
      gale.set(dir.x, .12, dir.z).multiplyScalar(4 + metres * 2);
      if (overlay !== CLIPS.brace) api.play('gust');
    },
    jolt(x, y, z) { recoil.v.x += x; recoil.v.y += y; recoil.v.z += z; },
    snap() { first = true; model.resetCloth(); },
    reset() {
      clip = null; clipName = 'loco'; api.current = 'loco'; overlay = null; charge = 0; tired = 0; first = true; loco.x = loco.z = loco.sx = loco.sz = 0; loco.w = loco.proud = 0; last = false; sore = still = grazed = 0; gale.set(0, 0, 0);
      recoil.x.set(0, 0, 0); recoil.v.set(0, 0, 0); api.look = null; model.setCharge(0); model.setCoinGlow(0); model.reset();
    },
    update,
  };
  api.setLocomotion = (x, z) => api.locomotion({ x, z });
  api.weaponBase = bladeBase; api.weaponTip = bladeTip; api.CLIPS = CLIPS;

  // ---- one frame
  function update(dt) {
    dt = Math.min(dt, .05);
    time += dt;
    if (dt > 0) stepLoco(dt);

    // 1. where the pose should be
    // after a blow that cost him teeth, the first quiet moment
    loco.proud += ((last ? 1 : 0) - loco.proud) * (1 - Math.exp(-3 * dt));
    sore -= dt; still = clip || loco.w > .04 ? 0 : still + dt;
    if (sore > 0 && still > .4 && !overlay) { sore = 0; api.play('wince'); }
    grazed -= dt; if (grazed > 0 && !clip) { grazed = 0; api.play('graze'); }          // out of the roll, and only now does he feel how close that was
    if (clip) {
      clipT += dt * clipSpeed;
      const dur = clip.dur;
      if (clip.loop) clipT %= dur;
      else if (clipT >= dur) {
        if (holdEnd) clipT = dur - 1e-4;
        else { api.done = true; api.stop(.14); }
      }
      api.time = clipT;
    }
    if (clip) {
      if (clip.mask) { locoPose(target, loco, time, tired); evalClip(clip, clipT, over); for (const i of clip.mask) target[i] = over[i]; }
      else evalClip(clip, clipT, target);
      if (clip.charge) chargePose(target);
      if (clipDir) target[CH.by] += clip.dirYaw ? clipDir * clip.dirYaw(clipT) : 0;
    } else locoPose(target, loco, time, tired);
    if (overlay) {
      overlayT += dt;
      const d = overlay.dur;
      if (overlayT >= d) overlay = null;
      else {
        evalClip(overlay, overlayT, over);
        // the ones for the whole body only while he stands: a step or a blow and he is out of them
        overlayW += ((overlay.whole ? (clip ? 0 : overlay.walk ? 1 : 1 - loco.w) : 1) - overlayW) * (1 - Math.exp(-16 * dt));
        const w = smooth(Math.min(overlayT / .09, (d - overlayT) / .14, 1)) * (overlay.whole ? overlayW : clip ? overlay.share ?? .6 : 1);
        for (const i of overlay.mask) target[i] = lerp(target[i], over[i], w);
        if (!overlay.whole) { target[CH.cp] += over[CH.cp] * w; target[CH.hy] += over[CH.hy] * w; }
        target[CH.g] *= 1 - w;
        const shake = Math.min(1, gale.length() / 12) * w * .010;
        target[CH.lx] += Math.sin(time * 47) * shake; target[CH.ly] += Math.sin(time * 59 + 1) * shake; target[CH.cr] += Math.sin(time * 41 + 2) * shake;
      }
    }

    goalQuats(target);

    // 2. inertial blend: the old motion's leftover position and speed die away on top of the new one
    if (first) { for (const i of LINS) cur.lin[i] = target[i]; for (const k of QN) cur[k].copy(goal[k]); off.t = 9; pendingFade = 0; snapFeet(target); }
    if (pendingFade) {
      off.lam = 5.2 / pendingFade; off.t = 0; pendingFade = 0;
      const inv = dt > 1e-4 ? 1 / dt : 0;
      for (const i of LINS) {
        let d = cur.lin[i] - target[i], v = (cur.lin[i] - prev.lin[i]) * inv;
        if (WRAPS.has(i)) { d = wrap(d); v = wrap(cur.lin[i] - prev.lin[i]) * inv; }
        off.x[i] = d; off.v[i] = clamp(v, -9, 9) * .7;
      }
      for (const k of QN) {
        rotVec(_q1.copy(goal[k]).invert().premultiply(cur[k]), off.qx[k]);
        rotVec(_q1.copy(prev[k]).invert().premultiply(cur[k]), off.qv[k]).multiplyScalar(inv * .7).clampLength(0, 14);
      }
    }
    if (dt > 0) { prev.lin.set(cur.lin); for (const k of QN) prev[k].copy(cur[k]); }
    off.t += dt;
    const L = off.lam, T = off.t, E = Math.exp(-L * T);
    if (E > .0015) {
      for (const i of LINS) cur.lin[i] = target[i] + (off.x[i] + (off.v[i] + L * off.x[i]) * T) * E;
      for (const k of QN) {
        _v1.copy(off.qv[k]).addScaledVector(off.qx[k], L).multiplyScalar(T).add(off.qx[k]).multiplyScalar(E);
        cur[k].copy(fromRotVec(_v1, _q1)).multiply(goal[k]);
      }
    } else { for (const i of LINS) cur.lin[i] = target[i]; for (const k of QN) cur[k].copy(goal[k]); }

    // 3. spring jolt from blows and landings
    if (dt > 0) {
      const k = 210, c = 17;
      recoil.v.addScaledVector(recoil.x, -k * dt).multiplyScalar(Math.exp(-c * dt));
      recoil.x.addScaledVector(recoil.v, dt).clampLength(0, .35);
    }

    solve(dt);
    first = false;
    gale.multiplyScalar(Math.exp(-(gale.length() > 6 ? .45 : 2.2) * dt)); model.wind.copy(gale);
    model.hold(inHand());
    lastPos.copy(root.position);
    root.updateMatrixWorld(true);
    model.update(dt, time, { speed: Math.hypot(loco.sx, loco.sz), clip: clipName, clipT, charge, ground: api.ground });
  }

  // how he goes down depends on the blow: on his face with her behind him, on his back under something heavy, else to his knees
  function lastFall() {
    const b = game.boss?.pos; if (!b || !blow || blow.kind === 'projectile') return 'death';
    const dx = b.x - root.position.x, dz = b.z - root.position.z, yaw = root.rotation.y;
    if (dx * Math.sin(yaw) + dz * Math.cos(yaw) < -.2 * Math.hypot(dx, dz)) return 'deathFront';
    return blow.damage >= 30 || /slam|grab|bite/.test(blow.kind) ? 'deathBack' : 'death';
  }

  // what can be seen between his fingers: the tooth he pulls, the coin he pays, the thing he picks up
  function inHand() {
    if (clipName === 'bait') { const r = CLIPS.bait.to[1]; return clipT > r * .36 && clipT < r ? thrown : null; }
    if (overlay === CLIPS.grab) return overlayT > .13 && overlayT < .33 ? picked : null;
    if (overlay === CLIPS.sour) return overlayT < .17 ? 'rot' : null;
    return null;
  }
  const on = (name, f) => game.events?.on(name, f);
  on('player:baitstart', () => { const row = game.teeth?.row || []; thrown = row.includes('rot') ? 'rot' : row.length ? 'gold' : 'white'; });
  on('tooth:pickup', (d) => { picked = d?.rotten ? 'rot' : 'white'; if (!d?.rotten) model.cape.sew(); });
  on('coin:pickup', () => { picked = 'coin'; });
  on('player:hurt', (d) => { blow = d?.hit || null; });
  on('player:graze', () => { grazed = .7; });
  on('player:last', (d) => { last = !!d?.on; });
  on('teeth:lost', (d) => {
    sore = 6;
    const name = d?.name || '';
const n = d?.n || 1, kind = /^bite/.test(name) ? 'bite' : /overhead|dive|jaw|rain|rootcanal|thrust/.test(name) ? 'down' : 'across';
    model.cape.tear(kind, n); if (kind !== 'bite') model.scar(/flurry|extract/.test(name) ? 'claws' : kind, n);
  });
  on('boss:hit', () => { model.splash(); });
  on('boss:maskbreak', () => { if (!clip) api.play('brace'); });

  function chargePose(t) {               // the longer you hold, the further the blade winds back and the lower you sink
    const c = smooth(charge), shake = charge * charge * .006;
    t[CH.hy] -= .07 * c; t[CH.hz] -= .05 * c; t[CH.cy] -= .22 * c; t[CH.hw] -= .1 * c; t[CH.cp] += .06 * c;
    t[CH.rz] -= .05 * c; t[CH.ry] += .03 * c; t[CH.sel] += .16 * c;
    t[CH.rx] += Math.sin(time * 61) * shake; t[CH.ry] += Math.sin(time * 73 + 1) * shake;
  }

  function goalQuats(t) {
    euler(t[CH.hw], t[CH.hp], t[CH.hr], goal.hq);
    euler(t[CH.cy], t[CH.cp], t[CH.cr], goal.cq);
    euler(t[CH.ny], t[CH.np], t[CH.nr], goal.nq);
    dirQuat(t[CH.saz], t[CH.sel], t[CH.srl], goal.sq);
    dirQuat(t[CH.laz], t[CH.lel], t[CH.lrl], goal.lq);
  }

  function stepLoco(dt) {
    const k = 1 - Math.exp(-13 * dt), px = loco.sx, pz = loco.sz;
    loco.sx += (loco.x - loco.sx) * k; loco.sz += (loco.z - loco.sz) * k;
    const ka = 1 - Math.exp(-9 * dt);
    loco.ax += ((loco.sx - px) / dt - loco.ax) * ka; loco.az += ((loco.sz - pz) / dt - loco.az) * ka;
    const sp = Math.hypot(loco.sx, loco.sz);
    loco.w += (smooth((sp - .15) / 1.1) - loco.w) * (1 - Math.exp(-16 * dt));
    loco.sprintW += ((loco.sprint ? 1 : 0) - loco.sprintW) * (1 - Math.exp(-9 * dt));
    loco.lockW += ((loco.locked ? 1 : 0) - loco.lockW) * (1 - Math.exp(-9 * dt));
    const L = strideLen(sp);
    const p0 = loco.phase;
    loco.phase = (loco.phase + dt * sp / L) % 1;
    if ((!clip || clip.mask) && sp > .8 && api.onStep) {
      if (loco.phase < p0) api.onStep('L', sp);
      if (p0 < .5 && loco.phase >= .5) api.onStep('R', sp);
    }
    if (sp < .1) loco.phase = loco.phase > .25 && loco.phase < .75 ? .5 : 0;
  }

  // ---- feet: planted means planted, whatever the body does above them
  function snapFeet(t) {
    for (const f of feet) {
      const L = f.side > 0;
      f.x = t[L ? CH.flx : CH.frx]; f.z = t[L ? CH.flz : CH.frz]; f.y = t[L ? CH.fly : CH.fry];
      f.lock = false; f.ox = f.oz = 0; f.step = -1; f.g = 0;
    }
  }
  const inFree = (c) => { if (!c.free) return false; const f = c.free; if (typeof f[0] === 'number') return clipT >= f[0] && clipT <= f[1]; for (const r of f) if (clipT >= r[0] && clipT <= r[1]) return true; return false; };
  function solveFeet(dt) {
    const yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const by = cur.lin[CH.by], tum = Math.abs(cur.lin[CH.tum]) > .02;
    const cb = Math.cos(by), sb = Math.sin(by);
    const moving = (!clip || !!clip.mask) && loco.w > .5;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], other = feet[1 - i], L = f.side > 0;
      const ax = target[L ? CH.flx : CH.frx], ay = target[L ? CH.fly : CH.fry], az = target[L ? CH.flz : CH.frz];
      const free = tum || (clip && (clip.freeFeet || inFree(clip)));
      // authored position is in body space (turned by the body yaw channel); plant it in the world
      const lx = ax * cb + az * sb, lz = -ax * sb + az * cb;
      if (free) {
        const k = 1 - Math.exp(-26 * dt);
        f.lock = false; f.step = -1; f.ox *= 1 - k; f.oz *= 1 - k; f.y += (ay - f.y) * (first ? 1 : k);
        f.x = lx + f.ox; f.z = lz + f.oz;
      } else if (f.step >= 0) {               // little corrective step while standing
        f.step += dt / .17;
        const e = smooth(f.step);
        f.x = lerp(f.sx, lx, e); f.z = lerp(f.sz, lz, e); f.y = Math.sin(Math.min(1, f.step) * Math.PI) * .055 + ay;
        f.ox = f.x - lx; f.oz = f.z - lz;
        if (f.step >= 1) { f.step = -1; f.lock = false; }
      } else if (ay < .012) {
        if (!f.lock) { f.lock = true; f.wx = root.position.x + (lx + f.ox) * c + (lz + f.oz) * s; f.wz = root.position.z - (lx + f.ox) * s + (lz + f.oz) * c; }
        const dx = f.wx - root.position.x, dz = f.wz - root.position.z;
        f.ox = dx * c - dz * s - lx; f.oz = dx * s + dz * c - lz;
        const max = moving ? .22 : clip && !clip.mask ? clip.slide ?? .56 : .5, d = Math.hypot(f.ox, f.oz);
        if (d > max) {
          f.ox *= max / d; f.oz *= max / d;
          f.wx = root.position.x + (lx + f.ox) * c + (lz + f.oz) * s; f.wz = root.position.z - (lx + f.ox) * s + (lz + f.oz) * c;
        }
        f.x = lx + f.ox; f.z = lz + f.oz; f.y += (ay - f.y) * (1 - Math.exp(-40 * dt));
        if ((!clip || clip.mask) && !moving && d > .11 && other.step < 0) { f.step = 0; f.sx = f.x; f.sz = f.z; f.lock = false; }
      } else {
        f.lock = false;
        const k = Math.exp(-(moving ? 13 : 19) * dt);
        f.ox *= k; f.oz *= k;
        f.x = lx + f.ox; f.z = lz + f.oz; f.y += (ay - f.y) * (1 - Math.exp(-45 * dt));
      }
      if (api.ground && !free) {
        const g = clamp(api.ground(root.position.x + f.x * c + f.z * s, root.position.z - f.x * s + f.z * c) - root.position.y, -.22, .22);
        f.g += (g - f.g) * (1 - Math.exp(-18 * dt));
      } else f.g *= Math.exp(-10 * dt);
    }
  }

  // ---- FK for the trunk, two-bone IK for the limbs, all in body space
  const hipsP = V(), spineQ = Q(), spineP = V(), chestP = V(), shC = V(), grip = V(), handQ = Q(), wrist = V(), sho = V(), clavQ = Q(), elb = V();
  const upQ = Q(), loQ = Q(), pole = V(), swQ = Q(), swP = V(), hq = Q(), cq = Q(), nq = Q(), ankle = V(), hipJ = V(), poleKeep = { L: V().set(1, -1, -1), R: V().set(-1, -1, -1) };

  function solve(dt) {
    const c = cur.lin;
    hq.copy(cur.hq); cq.copy(cur.cq); nq.copy(cur.nq);
    // jolt bends the spine away from the blow (recoil is in root space)
    if (recoil.x.lengthSq() > 1e-6) {
      const by = c[CH.by], rx = recoil.x.x * Math.cos(by) - recoil.x.z * Math.sin(by), rz = recoil.x.x * Math.sin(by) + recoil.x.z * Math.cos(by);
      euler(0, rz * 2.2, -rx * 2.2, _q1); cq.premultiply(_q1); euler(0, rz * 1.2, -rx * 1.2, _q1); hq.premultiply(_q1); euler(0, rz * 2.6, -rx * 2.6, _q1); nq.premultiply(_q1);
    }
    solveFeet(dt);

    const tum = c[CH.tum], piv = c[CH.piv];
    body.quaternion.setFromAxisAngle(Y, c[CH.by]).multiply(_q1.setFromAxisAngle(X, tum));
    body.position.set(0, piv, 0).sub(_v1.set(0, piv, 0).applyQuaternion(body.quaternion));

    hipsP.set(c[CH.hx], HIP.y + c[CH.hy] + recoil.x.y * .5, c[CH.hz]);
    const cb = Math.cos(c[CH.by]), sb = Math.sin(c[CH.by]);
    // feet in body space
    for (let i = 0; i < 2; i++) {
      const f = feet[i], L = f.side > 0;
      const fx = f.x * cb - f.z * sb, fz = f.x * sb + f.z * cb;
      const yaw = c[L ? CH.flw : CH.frw], pit = c[L ? CH.flp : CH.frp];
      const pz = pit > 0 ? .13 : -.06;           // roll over the ball of the foot, or sit back on the heel
      _v1.set(0, ANKLE, -pz).applyAxisAngle(X, pit); _v1.z += pz;
      _v1.applyAxisAngle(Y, yaw);
      const a = L ? ankL : ankR;
      a.set(fx + _v1.x, f.y + f.g + _v1.y, fz + _v1.z);
      euler(yaw, pit, 0, L ? fqL : fqR);
      bones[L ? 'toeL' : 'toeR'].quaternion.setFromAxisAngle(X, pit > 0 && f.y < .1 ? -pit * .9 : pit > 0 ? -pit * .25 : 0);
      // sink the hips until a planted leg can reach
      if (Math.abs(tum) < .3) {
        const hx = hipsP.x + (L ? .098 : -.098), dh = Math.hypot(a.x - hx, a.z - hipsP.z), R = TH + SH - .012;
        const top = a.y + Math.sqrt(Math.max(.09, R * R - dh * dh)) + .03;
        const w = 1 - smooth(f.y / .1);
        if (hipsP.y > top) hipsP.y = lerp(hipsP.y, top, w);
      }
    }

    bones.hips.position.copy(hipsP); bones.hips.quaternion.copy(hq);
    spineQ.copy(hq).slerp(cq, .5);
    bones.spine.quaternion.copy(_q1.copy(hq).invert().multiply(spineQ));
    bones.chest.quaternion.copy(_q1.copy(spineQ).invert().multiply(cq));
    spineP.set(0, .10, 0).applyQuaternion(hq).add(hipsP);
    chestP.set(0, .17, 0).applyQuaternion(spineQ).add(spineP);

    // head: follows its own channel, or the thing it is told to watch
    if (api.look && Math.abs(tum) < .2) {
      _v1.set(0, .34, 0).applyQuaternion(cq).add(chestP).applyQuaternion(body.quaternion).add(body.position);
      root.localToWorld(_v1);
      _v2.copy(api.look).sub(_v1);
      _q1.copy(root.quaternion).multiply(body.quaternion).invert(); _v2.applyQuaternion(_q1);
      const yaw = Math.atan2(_v2.x, _v2.z), pit = -Math.atan2(_v2.y, Math.hypot(_v2.x, _v2.z));
      const w = clip ? (clip.look ?? .55) : lerp(.9, overlay?.look ?? .9, overlay?.whole ? overlayW : 1);
      if (Math.abs(yaw) < 2.1) { lookW += (w - lookW) * (1 - Math.exp(-10 * dt)); euler(clamp(yaw, -1.2, 1.2), clamp(pit, -.8, .5), 0, _q2); lookQ.slerp(_q2, first ? 1 : 1 - Math.exp(-14 * dt)); }
      else lookW *= Math.exp(-8 * dt);
    } else lookW *= Math.exp(-8 * dt);
    if (lookW > .01) nq.slerp(lookQ, lookW);
    // neck limits relative to the chest
    _q1.copy(cq).invert().multiply(nq);
    rotVec(_q1, _v1); const na = _v1.length(); if (na > 1.25) _v1.multiplyScalar(1.25 / na);
    fromRotVec(_v2.copy(_v1).multiplyScalar(.4), _q2); bones.neck.quaternion.copy(_q2);
    fromRotVec(_v2.copy(_v1).multiplyScalar(.6), _q2); bones.head.quaternion.copy(_q2);

    shC.set(0, .20, 0).applyQuaternion(cq).add(chestP);

    // right hand holds the sword where the pose says
    grip.set(c[CH.rx], c[CH.ry], c[CH.rz]).add(shC);
    handQ.copy(cur.sq).multiply(HAND_FROM_SWORD);
    arm(-1, 'R', grip, handQ, c[CH.erx], c[CH.ery], c[CH.erz]);

    // where the sword really ended up, so that the left hand meets it
    const g = clamp(c[CH.g], 0, 1);
    _v3.set(c[CH.lx], c[CH.ly], c[CH.lz]).add(shC);
    _q3.copy(cur.lq).multiply(HAND_FROM_SWORD);
    if (g > .001) {
      swQ.copy(swordHandQ).multiply(SWORD_IN_HAND);
      swP.set(0, -.145, 0).applyQuaternion(swQ).add(swordGrip);
      _v3.lerp(swP, g); _q3.slerp(swordHandQ, g);
    }
    arm(1, 'L', _v3, _q3, c[CH.elx], c[CH.ely], c[CH.elz]);
    const op = clamp(c[CH.open], 0, 1) * (1 - g);
    bones.fingersL.quaternion.setFromAxisAngle(Z, op * .9);
    model.setOpen?.(op);

    leg('L', ankL, fqL, c[CH.flw], c[CH.kl]);
    leg('R', ankR, fqR, c[CH.frw], -c[CH.kr]);
  }
  const ankL = V(), ankR = V(), fqL = Q(), fqR = Q(), lookQ = Q(), swordHandQ = Q(), swordGrip = V();
  let lookW = 0;

  function arm(side, S, gripPos, hQ, ex, ey, ez) {
    // collar bone lifts and reaches a little toward the hand
    _v1.set(.055 * side, .20, 0).applyQuaternion(cq).add(chestP);
    _v2.copy(gripPos).sub(_v1); const inv = _q1.copy(cq).invert(); _v2.applyQuaternion(inv).normalize();
    const lift = clamp(_v2.y * .42 + .12, -.08, .52), fwd = clamp(_v2.z * .30, -.22, .34);
    clavQ.setFromAxisAngle(Z, lift * side).multiply(_q2.setFromAxisAngle(Y, -fwd * side));
    bones['clav' + S].quaternion.copy(clavQ);
    clavQ.premultiply(cq);
    sho.set(.155 * side, 0, 0).applyQuaternion(clavQ).add(_v1);
    wrist.set(-.018 * side, .085, -.012).applyQuaternion(hQ).add(gripPos);

    _v2.copy(wrist).sub(sho);
    let d = _v2.length(); const max = UA + FA - .004;
    if (d > max) { wrist.copy(sho).addScaledVector(_v2, max / d); _v2.copy(wrist).sub(sho); d = max; }
    if (d < .09) { d = .09; _v2.setLength(d); }
    _v2.multiplyScalar(1 / d);
    pole.set(ex, ey, ez).applyQuaternion(cq);
    pole.addScaledVector(_v2, -pole.dot(_v2));
    const keep = poleKeep[S];
    if (pole.lengthSq() < .02) pole.copy(keep).addScaledVector(_v2, -keep.dot(_v2));
    pole.normalize(); keep.copy(pole);
    const cosA = clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    elb.copy(sho).addScaledVector(_v2, UA * cosA).addScaledVector(pole, UA * sinA);
    // elbow bulges toward the pole, forearm hinges the other way: local -Z = pole
    aim(upQ, _v3b.copy(elb).sub(sho), pole, -1);
    aim(loQ, _v3b.copy(wrist).sub(elb), pole, -1);
    // half of the hand's twist is carried by the forearm
    _q2.copy(loQ).invert().multiply(hQ);
    const tw = clamp(2 * Math.atan2(_q2.y * Math.sign(_q2.w || 1), Math.abs(_q2.w)), -1.9, 1.9);
    loQ.multiply(_q1.setFromAxisAngle(Y, tw * .55));
    bones['upperArm' + S].quaternion.copy(_q1.copy(clavQ).invert().multiply(upQ));
    bones['foreArm' + S].quaternion.copy(_q1.copy(upQ).invert().multiply(loQ));
    bones['hand' + S].quaternion.copy(_q1.copy(loQ).invert().multiply(hQ));
    if (S === 'R') { swordHandQ.copy(hQ); swordGrip.set(.018, -.085, .012).applyQuaternion(hQ).add(wrist); }
  }
  const _v3b = V();

  function aim(out, dir, pl, sign) {          // frame with -Y along dir and sign*Z toward the pole
    _y.copy(dir).normalize().negate();
    _z.copy(pl).multiplyScalar(sign); _z.addScaledVector(_y, -_z.dot(_y));
    if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
    _z.normalize(); _x.crossVectors(_y, _z); _m.makeBasis(_x, _y, _z);
    return out.setFromRotationMatrix(_m);
  }

  function leg(S, ank, fQ, footYaw, out) {
    const side = S === 'L' ? 1 : -1;
    hipJ.set(.098 * side, -.03, 0).applyQuaternion(hq).add(hipsP);
    _v2.copy(ank).sub(hipJ);
    let d = _v2.length(); const max = TH + SH - .003;
    ankle.copy(ank);
    if (d > max) { ankle.copy(hipJ).addScaledVector(_v2, max / d); d = max; _v2.copy(ankle).sub(hipJ); }
    if (d < .16) d = .16;
    _v2.normalize();
    // knee points between where the hips and the foot are facing
    _v1.set(0, 0, 1).applyQuaternion(hq);
    const hy = Math.atan2(_v1.x, _v1.z), ky = hy + wrap(footYaw - hy) * .55 + out;
    pole.set(Math.sin(ky), .12, Math.cos(ky));
    pole.addScaledVector(_v2, -pole.dot(_v2));
    if (pole.lengthSq() < .01) pole.set(Math.sin(ky), .8, Math.cos(ky)).addScaledVector(_v2, -pole.dot(_v2));
    pole.normalize();
    const cosA = clamp((TH * TH + d * d - SH * SH) / (2 * TH * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    elb.copy(hipJ).addScaledVector(_v2, TH * cosA).addScaledVector(pole, TH * sinA);
    aim(upQ, _v3b.copy(elb).sub(hipJ), pole, 1);
    aim(loQ, _v3b.copy(ankle).sub(elb), pole, 1);
    bones['thigh' + S].quaternion.copy(_q1.copy(hq).invert().multiply(upQ));
    bones['shin' + S].quaternion.copy(_q1.copy(upQ).invert().multiply(loQ));
    bones['foot' + S].quaternion.copy(_q1.copy(loQ).invert().multiply(fQ));
  }

  api.reset(); update(0); first = true;
  return api;
}

export function strideLen(sp) {              // metres per full cycle (two steps)
  return sp < 2.4 ? lerp(.85, 1.55, clamp(sp / 2.4, 0, 1)) : sp < 5.8 ? lerp(1.55, 3.0, (sp - 2.4) / 3.4) : lerp(3.0, 3.85, clamp((sp - 5.8) / 2.6, 0, 1));
}
