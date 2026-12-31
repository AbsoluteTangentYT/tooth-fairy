// How the Tooth Fairy moves. Clips (clips.js) are sparse key poses; everything between them happens here:
// splines, arms that reach for the real weapon, breath, weight, lag, look-at and flinches.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math.js';
import { CH, CHANNELS, BASES, CLIPS, GESTURES } from './clips.js';

export { CLIPS } from './clips.js';

const D = Math.PI / 180;
const N = CHANNELS.length;
const I = {};
CHANNELS.forEach((c, i) => { I[c] = i; });

const COUGH = [0.3, 0.52, 0.86];
const PLACED = new Set(['free']);
// where her hand goes on her own face, counted from the point of her lips: over the mouth, or to a cheek that hurts
const FACE = {
  mouth: { at: new THREE.Vector3(0.02, 0.1, 0.03), el: -40, hand: [-92, 14, -90] },
  cheek: { at: new THREE.Vector3(0.36, 0.1, -0.06), el: -10, hand: [-30, 72, -90] },
};
// Torso leads, the weapon is on time, soft parts arrive late: overlapping action for free.
const LEAD = new Float32Array(N);
for (const c of CHANNELS) {
  const g = CH[c][1];
  LEAD[I[c]] = g === 'hips' ? 0.05 : g === 'torso' ? 0.03 : g === 'head' ? -0.03 : g === 'legs' ? -0.05 : g === 'wings' ? -0.03 : g === 'free' ? -0.015 : 0;
}
const ANGULAR = ['yaw', 'ry', 'roll', 'pitch', 'rx', 'rz'].map((c) => I[c]);

// Cubic Hermite without overshoot (Fritsch-Carlson): extremes ease in and out, passing keys flow through.
function tangents(t, v) {
  const n = t.length, m = new Float32Array(n);
  if (n < 2) return m;
  const s = [];
  for (let i = 0; i < n - 1; i++) s.push((v[i + 1] - v[i]) / Math.max(1e-5, t[i + 1] - t[i]));
  for (let i = 1; i < n - 1; i++) {
    if (s[i - 1] * s[i] <= 0) continue;
    const a = t[i] - t[i - 1], b = t[i + 1] - t[i];
    const w1 = 2 * b + a, w2 = b + 2 * a;
    m[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]);
  }
  return m;
}

function sample(tr, x) {
  const { t, v, m } = tr, n = t.length;
  if (x <= t[0]) return v[0];
  if (x >= t[n - 1]) return v[n - 1];
  let i = 0;
  while (x > t[i + 1]) i++;
  const h = t[i + 1] - t[i], u = (x - t[i]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * m[i] + (3 * u2 - 2 * u3) * v[i + 1] + (u3 - u2) * h * m[i + 1];
}

class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  step(target, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  reset() { this.x = this.v = 0; }
}

export function createBossAnimator(model) {
  const J = model.joints, P = model.points;
  const L1 = J.foreArmR.position.length(), L2 = J.handR.position.length();
  const gripOff = { L: J.gripL.position.clone(), R: J.gripR.position.clone() };
  const chain = [J.hips, J.spine, J.chest];

  const cur = new Float32Array(N);        // the pose shown now
  const snap = new Float32Array(N);       // the pose the clip started from
  const base = new Float32Array(N);
  const tmp = new Float32Array(N);
  CHANNELS.forEach((c, i) => { cur[i] = base[i] = snap[i] = CH[c][0]; });

  let clip = null, t = 0, prevT = 0, startT = 0, blend = 0.2, blendT = 1;
  let tracks = null;
  let baseName = 'p1', baseMix = 0;
  let time = 0, flapPhase = 0, flapDown = false, strain = 0;
  let tired = 0, breathPhase = 0, counting = 0, coughT = -1, coughAt = 1.5, hack = 0, veil = 0;
  let gest = null, gestT = 0, gestW = 0, face = FACE.mouth;
  let stuck = 0, stuckT = 0;              // his blade is in her: 0..1, and how long it may still stay
  const smart = { L: 0, R: 0 };           // a wing that has just been cut flinches by itself
  const lame = { L: 0, R: 0 };

  const sp = {
    bend: new Spring(130, 13), side: new Spring(130, 13), tw: new Spring(110, 12),
    headX: new Spring(190, 13), headZ: new Spring(190, 13),
    hx: new Spring(60, 11), hz: new Spring(60, 11), y: new Spring(70, 10),
    legX: new Spring(34, 6.5), legZ: new Spring(34, 6.5),
    leanX: new Spring(26, 9), leanZ: new Spring(26, 9),
    lookX: new Spring(90, 18), lookY: new Spring(90, 18),
  };
  let lastYaw = null, yawRate = 0;
  // Elbow direction, grip angle round the shaft and forearm twist are remembered, so an arm never snaps
  // to another solution from one frame to the next.
  const arm = {};
  for (const k of ['L', 'R']) arm[k] = { p: V(), phi: 0, half: 0, q: Q(), np: V(), nphi: 0, nhalf: 0, nq: Q() };
  let fresh = true, adt = 0;

  const api = {
    rate: 1, onMark: null, joints: J,
    hurt: 0,                              // 0..1 worn down: she sags, breathes hard, and the hand starts to shake
    torn: { L: false, R: false },         // a torn wing hangs, and she flies crooked
    get t() { return t; }, set t(v) { t = prevT = v; },
    get clip() { return clip ? clip.name : null; },
    get done() { return !clip; },
    get pose() { return cur; },
    play, base: setBase, flinch, update, reset, stop, sampleAt, cough: () => { if (!clip) coughT = 0; }, gesture, pierce,
  };
  return api;

  function play(name, { blend: b = 0.2, from = 0, rate = 1 } = {}) {
    const c = CLIPS[name];
    if (!c) { console.warn('boss clip?', name); return api; }
    snap.set(cur);
    clip = c; t = prevT = startT = from; blend = b; blendT = 0;
    api.rate = rate;
    buildTracks();
    return api;
  }

  // Every keyed channel starts at whatever she is doing right now, so any clip can follow any other.
  function buildTracks() {
    tracks = new Array(N).fill(null);
    for (let i = 0; i < N; i++) {
      const src = clip.tracks[CHANNELS[i]];
      if (!src) continue;
      const tt = [startT], vv = [snap[i]];
      let first = true;
      for (let k = 0; k < src.t.length; k++) {
        if (src.t[k] <= startT + 0.001) { if (startT === 0) { vv[0] = src.v[k]; } continue; }
        if (first && ANGULAR.includes(i)) {
          while (vv[0] - src.v[k] > 190) vv[0] -= 360;
          while (vv[0] - src.v[k] < -190) vv[0] += 360;
        }
        first = false;
        tt.push(src.t[k]); vv.push(src.v[k]);
      }
      tracks[i] = { t: tt, v: vv, m: tangents(tt, vv) };
    }
  }

  function stop(b = 0.3) { snap.set(cur); clip = null; tracks = null; blend = b; blendT = 0; }

  function setBase(name) { baseName = name; return api; }

  function reset() {
    clip = null; tracks = null; t = prevT = 0; blendT = 1; baseName = 'p1'; baseMix = 0; strain = 0; lastYaw = null; coughT = -1; hack = veil = gestW = stuck = stuckT = smart.L = smart.R = 0; gest = null;
    api.rate = 1; fresh = true;
    api.hurt = tired = counting = lame.L = lame.R = 0; api.torn.L = api.torn.R = false;
    for (const k in sp) sp[k].reset();
    evalBase(0, 0, 0);
    cur.set(base);
  }

  // Something small on top of standing about. False while she has better things to do.
  function gesture(name) {
    const g = GESTURES[name];
    if (!g || clip || gest || coughT >= 0) return false;
    for (const c in g.tracks) g.tracks[c].m ||= tangents(g.tracks[c].t, g.tracks[c].v);
    gest = g; gestT = 0;
    return true;
  }

  // A hit pushes her along (x,z) in the world, amt 0..1. part = where it landed.
  function flinch(x, z, amt = 0.5, part = null) {
    const y = J.root.rotation.y, c = Math.cos(y), s = Math.sin(y);
    const lx = x * c - z * s, lz = x * s + z * c;
    const k = 150 * amt;
    sp.bend.v += lz * k; sp.side.v -= lx * k; sp.tw.v += lx * k * 0.8;
    sp.headX.v -= lz * k * 1.7; sp.headZ.v += lx * k * 1.5;
    sp.hx.v += lx * amt * 1.6; sp.hz.v += lz * amt * 1.6; sp.y.v += amt * 0.6;
    if (part === 'head') { sp.headX.v -= 190 + k; sp.headZ.v += Math.sign(lx || 1) * 120; hack = Math.max(hack, 0.5); }
    else if (part === 'wingL' || part === 'wingR') {
      const w = part === 'wingL' ? 1 : -1;
      smart[part.slice(4)] = 1; sp.tw.v += w * 170; sp.side.v += w * 90;      // she turns away from it and that shoulder drops
    } else if (amt >= 0.8) hack = Math.max(hack, 0.7);
  }

  // His blade goes in under her ribs and stays there: she folds over it. Then it is torn out again.
  function pierce(out) {
    stuckT = out ? 0 : 0.8;
    if (out) { sp.bend.v -= 330; sp.headX.v -= 380; sp.tw.v += 190; sp.side.v += 70; sp.y.v += 1.1; hack = 1; }
    else { sp.y.v += 2.2; sp.hz.v -= 1.6; }
  }

  // For tests: put a clip at time x without playing through it.
  function sampleAt(name, x, from) {
    if (from) snap.set(from); else { evalBase(0, 0, 0); snap.set(base); }
    clip = CLIPS[name]; startT = 0; blend = 0.2; blendT = 1; t = prevT = x; buildTracks();
    fresh = true; compose(0); applyPose(0, null);
  }

  function evalBase(dt, vx, vz) {
    baseMix += clamp((baseName === 'p2' ? 1 : 0) - baseMix, -dt * 1.2, dt * 1.2);
    const a = BASES.p1, b = BASES.p2, w = smooth(baseMix);
    for (let i = 0; i < N; i++) base[i] = lerp(a[i], b[i], w);
    // travelling: the weapon trails, she leans into it (leans live in the springs)
    const fwd = clamp(vz / 6, -1, 1), sid = clamp(vx / 5, -1, 1), sp01 = Math.min(1, Math.hypot(vx, vz) / 6);
    base[I.pitch] += fwd * 10; base[I.pz] -= Math.max(0, fwd) * 0.15;
    base[I.lz] -= fwd * 0.12; base[I.lx] += sid * 0.1 + sp01 * 0.08;
    base[I.ws] += Math.max(0, fwd) * 16; base[I.wls] += Math.max(0, fwd) * 14;
    base[I.wq] += sp01 * 0.5; base[I.wa] += sp01 * 0.35;
    // idle life: slow shifting weight, fingers that count
    const s1 = Math.sin(time * 0.9), s2 = Math.sin(time * 0.53 + 1.3), s3 = Math.sin(time * 1.7 + 0.4);
    base[I.bend] += s1 * 1.6; base[I.tw] += s2 * 3.5; base[I.side] += s2 * 1.6; base[I.hs] += -s2 * 1.8;
    base[I.nz] += s2 * 4; base[I.ny] += s1 * 2;
    base[I.py] += s1 * 0.025; base[I.yaw] += s2 * 3; base[I.pitch] += s1 * 1.6;
    base[I.lx] += s2 * 0.05; base[I.ly] += s1 * 0.05 + s3 * 0.015; base[I.lz] += s3 * 0.02;
    // behind the mask nothing ever sits still
    const tic = Math.max(0, Math.sin(time * 1.31) * Math.sin(time * 0.47 + 2) - 0.62) * 2.6 * w;
    base[I.nz] += tic * Math.sin(time * 31) * 9; base[I.ny] += tic * Math.sin(time * 23) * 7;
    base[I.maw] += w * (0.05 + 0.05 * Math.sin(time * 2.3) + tic * 0.25 * Math.sin(time * 37));
    // worn down
    const k = tired * (1 - 0.35 * w);
    base[I.bend] += k * 9; base[I.nx] += k * 4; base[I.nz] += k * 5; base[I.hs] += k * 4; base[I.y] -= k * 0.1;
    base[I.pitch] -= k * 12 * (1 - w); base[I.ly] -= k * 0.14; base[I.wr] -= k * 9; base[I.wlr] -= k * 6; base[I.wq] += k * 0.35;
    // what she took does not agree with her: a cough behind her hand, like a lady, while she still has manners
    if (clip) coughT = -1;
    else if (coughT < 0) { if (tired > 0.12 && (coughAt -= dt * tired) < 0) { coughT = 0; coughAt = 1.8 + Math.random() * 2.4; } }
    else {
      const was = coughT;
      coughT += dt;
      for (const at of COUGH) if (was < at && coughT >= at) { sp.bend.v += 110; sp.headX.v += 190; sp.y.v -= 0.9; hack = 1; api.onMark?.('cough', null, tired); }
      if (coughT > 1.5) coughT = -1;
    }
    // a gesture lies over all this, under the cough
    if (gest) {
      gestT += dt;
      if (clip || gestT >= gest.dur) gest = null;
      else {
        gestW = smooth(gestT / gest.in) * smooth((gest.dur - gestT) / gest.out);
        for (const c in gest.tracks) {
          // the hand goes to a place, everything else counts from however she holds herself just now
          const i = I[c], x = sample(gest.tracks[c], gestT);
          base[i] = PLACED.has(CH[c][1]) || c === 'maw' ? lerp(base[i], x, gestW) : base[i] + (x - a[i]) * gestW;
        }
      }
    }
    const c = coughT < 0 ? 0 : smooth(coughT / 0.24) * smooth((1.5 - coughT) / 0.4);
    const vc = clip || gest, vt = clip ? t : gestT;          // some clips want the hand there too
    const wipe = vc?.veil ? smooth((vt - vc.veil[0]) / 0.16) * smooth((vc.veil[1] - vt) / 0.2) : 0;
    if (c > 0) face = FACE.mouth; else if (wipe > 0) face = FACE[vc.face || 'mouth'];
    veil = Math.max(c, wipe, veil * Math.exp(-dt * 12));
    // every cough goes all the way out into her wings, so you see it from across the bed
    hack *= Math.exp(-dt * 7);
    base[I.wr] += hack * 26; base[I.ws] -= hack * 26; base[I.wlr] += hack * 18; base[I.wls] -= hack * 24; base[I.maw] += hack * w * 0.6;
    if (c > 0) {
      base[I.lf] = lerp(base[I.lf], 1, c); base[I.fl] = lerp(base[I.fl], 0.32, c); base[I.bend] += c * 14 * (1 - 0.6 * w); base[I.nx] += c * 8; base[I.wr] -= c * 16; base[I.ws] += c * 16; base[I.wls] += c * 14;
    }
    // one wing short: that side sinks
    base[I.rz] += (lame.R - lame.L) * 4.5; base[I.y] -= (lame.L + lame.R) * 0.08; base[I.nz] -= (lame.R - lame.L) * 4;
    base[I.flo] -= lame.L * lame.R * 0.6;
  }

  function compose(dt) {
    if (blendT < 1) blendT = Math.min(1, blendT + dt / Math.max(0.01, blend));
    const w = smooth(blendT);
    for (let i = 0; i < N; i++) tmp[i] = w >= 1 ? base[i] : lerp(snap[i], base[i], w);
    if (!clip) { cur.set(tmp); return; }
    const out = clip.out, o = out > 0 ? smooth((t - (clip.dur - out)) / out) : 0;
    for (let i = 0; i < N; i++) {
      const tr = tracks[i];
      if (!tr) { cur[i] = tmp[i]; continue; }
      let v = sample(tr, clamp(t + LEAD[i], startT, clip.dur));
      if (o > 0) {
        let b = base[i];
        if (ANGULAR.includes(i)) { while (v - b > 180) b += 360; while (v - b < -180) b -= 360; }
        v = lerp(v, b, o);
      }
      cur[i] = v;
    }
  }

  function update(dt, s = {}) {
    time += dt;
    const yaw = J.root.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw);
    const wx = s.vx || 0, wz = s.vz || 0;
    const vx = wx * c - wz * sn, vz = wx * sn + wz * c;      // world -> hers
    if (lastYaw === null) lastYaw = yaw;
    let dy = yaw - lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    lastYaw = yaw;
    if (dt > 0) yawRate = lerp(yawRate, clamp(dy / dt, -8, 8), 1 - Math.exp(-dt * 12));

    if (clip) {
      prevT = t;
      t += dt * api.rate;
      strain = lerp(strain, api.rate < 0.5 && dt > 0 ? 1 : 0, 1 - Math.exp(-dt * 14));
      if (clip.marks && api.onMark) for (const [mt, m] of clip.marks) if (mt > prevT && mt <= t) api.onMark(m, clip.name);
    } else strain = lerp(strain, 0, 1 - Math.exp(-dt * 10));

    const e = (r) => 1 - Math.exp(-r * dt);
    tired += (smooth((clamp(api.hurt, 0, 1) - 0.25) / 0.75) - tired) * e(0.8);
    for (const k in lame) lame[k] += ((api.torn[k] ? 1 : 0) - lame[k]) * e(5);
    breathPhase += dt * (1.9 + tired * 2.4);
    counting += ((clip && tracks[I.fl] ? 0 : 1) - counting) * e(6);

    evalBase(dt, vx, vz);
    if (clip && t >= clip.dur) {
      t = clip.dur; compose(0);
      if (!clip.hold) { snap.set(cur); const nm = clip.name; clip = null; tracks = null; blend = 0.35; blendT = 0; if (api.onMark) api.onMark('end', nm); }
    }
    compose(dt);

    stuckT -= dt;
    stuck += ((stuckT > 0 ? 1 : 0) - stuck) * e(stuckT > 0 ? 26 : 11);

    sp.leanX.step(clamp(vz * 2.6, -14, 17), dt);
    sp.leanZ.step(clamp(-vx * 2.6, -14, 14) , dt);
    sp.legX.step(clamp(vz * 6.5, -34, 42), dt);
    sp.legZ.step(clamp(-vx * 5, -26, 26), dt);
    sp.bend.step(0, dt); sp.side.step(0, dt); sp.tw.step(clamp(-yawRate * 5, -16, 16), dt);
    sp.headX.step(0, dt); sp.headZ.step(0, dt); sp.hx.step(0, dt); sp.hz.step(0, dt); sp.y.step(0, dt);
    applyPose(dt, s.look);
  }

  // ------------------------------------------------------------------ channels -> joints
  function applyPose(dt, lookAt) {
    const c = cur, still = 1 - (clip ? clip.still || 0 : 0);
    const flo = clamp(c[I.flo], 0, 1);                      // floating 0..1: bob and dangling legs
    const bob = Math.sin(time * 1.25) * 0.075 * flo, swx = Math.sin(time * 0.7) * 0.06 * flo, swz = Math.cos(time * 0.55) * 0.05 * flo;
    const tr = strain * 0.8;
    const shX = Math.sin(time * 61) * tr, shY = Math.sin(time * 53 + 2) * tr;
    adt = dt;

    // whole body, pivoting at the hips
    _e.set((c[I.rx] + sp.leanX.x * still) * D, c[I.ry] * D, (c[I.rz] + sp.leanZ.x * still) * D, 'YXZ');
    qHover.setFromEuler(_e);
    v1.set(0, HIP, 0).applyQuaternion(qHover);
    J.hover.quaternion.copy(qHover);
    J.hover.position.set(c[I.hx] + swx + sp.hx.x - v1.x, c[I.y] + bob + sp.y.x + HIP - v1.y, c[I.hz] + swz + sp.hz.x - v1.z);

    // folded over his blade, as far as she is not folded already
    const fold = stuck * (36 * (1 - clamp(c[I.bend] / 70, 0, 0.7)) + Math.sin(time * 47) * 1.6);
    const bend = c[I.bend] + sp.bend.x + fold, tw = c[I.tw] + sp.tw.x, side = c[I.side] + sp.side.x;
    const breath = Math.sin(breathPhase) * (1.1 + strain + tired * 2);
    setQ(J.hips, c[I.hb] + bend * 0.12, c[I.ht] + tw * 0.2, c[I.hs]);
    setQ(J.spine, bend * 0.45 - breath * 0.4, tw * 0.4, side * 0.5);
    setQ(J.chest, bend * 0.43 + breath + shX * 0.4, tw * 0.4, side * 0.5);

    // transforms from hover space down to the chest
    mChest.identity();
    for (const j of chain) { j.updateMatrix(); mChest.multiply(j.matrix); }
    qChest.copy(J.hips.quaternion).multiply(J.spine.quaternion).multiply(J.chest.quaternion);

    // look-at, relative to the chest
    let ly = 0, lp = 0;
    if (lookAt) {
      J.root.updateWorldMatrix(true, false);
      mInv.multiplyMatrices(J.root.matrixWorld, m1.compose(J.hover.position, J.hover.quaternion, ONE)).multiply(mChest).invert();
      v1.copy(lookAt).applyMatrix4(mInv); v1.y -= 0.95;
      ly = clamp(Math.atan2(v1.x, Math.max(0.15, v1.z)) / D, -78, 78);
      lp = clamp(Math.atan2(-v1.y, Math.hypot(v1.x, v1.z)) / D, -45, 62);
    }
    const lk = c[I.look] * (1 - stuck);
    const hx = sp.lookX.step(lp * lk, dt) , hy = sp.lookY.step(ly * lk, dt);
    const nod = c[I.nx] - stuck * 46;                       // it throws her head back, so you see her face
    setQ(J.neck, nod * 0.45 + hx * 0.4 + sp.headX.x * 0.4, c[I.ny] * 0.45 + hy * 0.42, c[I.nz] * 0.4 + sp.headZ.x * 0.4);
    setQ(J.head, nod * 0.55 + hx * 0.6 + sp.headX.x * 0.6, c[I.ny] * 0.55 + hy * 0.58, c[I.nz] * 0.6 + sp.headZ.x * 0.6);
    if (model.setMaw) model.setMaw(clamp(c[I.maw] + stuck * 0.8, 0, 1)); else J.jaw.rotation.x = c[I.maw] * 0.9;

    // shoulders follow raised arms a little
    setQ(J.clavR, 0, -c[I.cfR], -c[I.clR]);
    setQ(J.clavL, 0, c[I.cfL], c[I.clL]);

    // where the middle of the shoulders is; hands count from there along upright axes, however she leans
    sh.set(0, J.clavL.position.y, 0).applyMatrix4(mChest);
    qUpr.copy(qHover).invert().multiply(q1.setFromAxisAngle(AY, c[I.ry] * D));

    // ---- weapon and right arm
    const pitch0 = c[I.pitch] + shX * 0.5, hw = clamp(c[I.hw], 0, 1);
    let pitch = pitch0;
    aim.set(c[I.px], c[I.py] + shY * 0.012, c[I.pz] + shX * 0.012).applyQuaternion(qUpr).add(sh);
    let gy = v1.copy(aim).applyQuaternion(qHover).y;
    for (let pass = hw > 0.001 ? 0 : 1; pass < 2; pass++) {
      if (hw > 0.001) {                                     // hold the hook at a height above the floor
        let want = Math.asin(clamp((c[I.hgt] - (gy + J.hover.position.y)) / 2.45, -0.97, 0.97)) / D;
        if (pitch0 > 90) want = 180 - want;
        pitch = lerp(pitch0, want, hw);
      }
      weaponQuat(c[I.yaw], pitch, c[I.roll], qW).premultiply(qUpr);
      shaft.set(0, 1, 0).applyQuaternion(qW);
      grip.copy(aim);
      solveArm('R', grip, shaft, -1, c[I.er], null);
      // the weapon sits where the hand really got to
      mGrip.copy(mHand).multiply(m1.makeTranslation(gripOff.R.x, gripOff.R.y, gripOff.R.z));
      grip.setFromMatrixPosition(mGrip);
      gy = v1.copy(grip).applyQuaternion(qHover).y;
    }
    q1.setFromRotationMatrix(mGrip).invert();
    J.weapon.quaternion.copy(q1).multiply(qW);

    // ---- left arm: on the shaft, or free
    const la = clamp(c[I.la], 0, 1);
    goal.set(c[I.lx], c[I.ly], c[I.lz]).applyQuaternion(qUpr).add(sh);
    if (la > 0) { v2.copy(shaft).multiplyScalar(c[I.lo]).add(grip); goal.lerp(v2, la); }
    if (stuck > 0.002) goal.lerp(v2.set(0.22, -1.02, 0.62).applyQuaternion(qChest).add(sh), stuck * (1 - la) * 0.9);   // to where it went in
    let free = null;
    if (la < 0.999) { free = qFree; palmQuat(c[I.lfy], c[I.lfp], c[I.lfr], qFree).premultiply(qUpr); }
    if (veil > 0.002 && free) {                             // on her face, wherever her head is just now
      J.neck.updateMatrix(); J.head.updateMatrix();
      m1.multiplyMatrices(mChest, J.neck.matrix).multiply(J.head.matrix);
      v2.copy(P.mouth.position).add(face.at).applyMatrix4(m1);
      goal.lerp(v2, veil);
      palmQuat(...face.hand, q2).premultiply(J.head.quaternion).premultiply(J.neck.quaternion).premultiply(qChest);
      qFree.slerp(q2, veil);
    }
    solveArm('L', goal, shaft, 1, c[I.el] + veil * face.el, free, la, c[I.lf]);
    for (const k of ['L', 'R']) { const a = arm[k]; a.p.copy(a.np); a.phi = a.nphi; a.half = a.nhalf; a.q.copy(a.nq); }
    fresh = false;

    curl(J.fingersR, c[I.fr], 0.1);
    curl(J.fingersL, Math.max(c[I.fl], la * 0.95, stuck * 0.6), c[I.fs] * (1 - la), counting * (1 - la) * (1 - veil) * (gest ? 0 : 1), baseMix, time, clamp(c[I.fp], 0, 1));

    // ---- legs: they dangle and drag unless a clip puts weight on them
    const lx = sp.legX.x * flo, lz = sp.legZ.x * flo, lw = Math.sin(time * 1.25 - 0.9) * 2.5 * flo;
    setQ(J.thighL, c[I.tL] + lx * 0.75 + lw, 0, c[I.sL] + lz * 0.8);
    setQ(J.thighR, c[I.tR] + lx * 0.6 - lw * 0.6, 0, -c[I.sR] + lz * 0.8);
    setQ(J.shinL, Math.max(0, c[I.kL] + lx * 0.5 + lw), 0, 0);
    setQ(J.shinR, Math.max(0, c[I.kR] + lx * 0.6 - lw), 0, 0);
    setQ(J.footL, c[I.aL], 0, 0); setQ(J.footR, c[I.aR], 0, 0);

    // ---- wings
    const wq = Math.max(0.05, c[I.wq]), wa = c[I.wa];
    flapPhase += dt * wq * 5.2;
    const f = Math.sin(flapPhase) + 0.18 * Math.sin(flapPhase * 2 + 0.6), f2 = Math.sin(flapPhase - 0.9);
    const down = Math.cos(flapPhase) < 0;
    if (down && !flapDown && api.onMark && dt > 0) api.onMark('flap', clip ? clip.name : null, clamp(wa * wq * 0.35, 0, 1));
    flapDown = down;
    const jolt = stuck * (0.8 + 0.2 * Math.sin(time * 39));
    const u = lerp(c[I.wr], 46, jolt), us = lerp(c[I.ws], -26, jolt), l = lerp(c[I.wlr], 18, jolt), ls = lerp(c[I.wls], -6, jolt), as = c[I.was];
    // folded double she keeps her wings behind her instead of over her head
    const back = clamp(c[I.rx] + c[I.hb] + bend - 40, 0, 90) * 0.8;
    for (const k of ['L', 'R']) {
      const s = k === 'L' ? 1 : -1, w = lame[k], q = smart[k] *= Math.exp(-dt * 6), a = wa * (1 - w * 0.7), sh = w * Math.sin(time * 21 + s) * (1 + f) * 1.6;
      wing(J['wingU' + k], s, lerp(u, -88, w * 0.85) + f * 9 * a + as * s + sh - q * 22, lerp(us, 40, w * 0.6) - f * 13 * a + q * 38, back * (1 - w));
      wing(J['wingL' + k], s, lerp(l, -34, w * 0.8) + f2 * 7 * a + as * 0.6 * s + sh - q * 16, lerp(ls, 50, w * 0.6) - f2 * 11 * a + q * 34, back * (1 - w));
    }
  }

  function solveArm(k, target, along, sign, swivel, freeQ, la = 1, lf = 0) {
    const s = k === 'L' ? 1 : -1;
    const clav = J['clav' + k], up = J['upperArm' + k], fo = J['foreArm' + k], ha = J['hand' + k], off = gripOff[k], mem = arm[k];
    const ease = (r) => (fresh ? 1 : 1 - Math.exp(-r * adt));
    clav.updateMatrix();
    mClav.multiplyMatrices(mChest, clav.matrix);
    qClav.copy(qChest).multiply(clav.quaternion);
    sPos.copy(up.position).applyMatrix4(mClav);
    // elbows fall outward, down and back; swivel turns them about the reach line
    pole.set(s * 0.75, -0.72, -0.5).normalize();
    let inner = 0;
    for (let it = 0; it < 2; it++) {
      if (it === 0) { v1.subVectors(target, sPos).setLength(0.2); wrist.copy(target).sub(v1); }
      else wrist.copy(off).applyQuaternion(qHand).negate().add(target);
      n.subVectors(wrist, sPos);
      let d = n.length();
      n.divideScalar(d || 1);
      const reach = (L1 + L2) * 0.997;
      if (d > reach) d = reach;
      d = Math.max(d, Math.abs(L1 - L2) + 0.25);
      p.copy(pole).applyAxisAngle(n, swivel * s * D);
      p.addScaledVector(n, -p.dot(n));
      const sure = clamp((p.length() - 0.12) * 2.5, 0.02, 1);   // reaching along the pole says nothing about the elbow
      if (p.lengthSq() < 1e-4) p.set(s, 0, -0.3).addScaledVector(n, -(s * n.x - 0.3 * n.z));
      p.normalize();
      if (!fresh) {
        h.copy(mem.p).addScaledVector(n, -mem.p.dot(n));
        if (h.lengthSq() > 1e-3) p.applyAxisAngle(n, signedAngle(p, h.normalize(), n) * (1 - ease(20 * sure)));
      }
      mem.np.copy(p);
      const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
      inner = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
      Yv.copy(n).multiplyScalar(-ca).addScaledVector(p, -sa);
      Zv.copy(n).multiplyScalar(sa).addScaledVector(p, -ca);
      Xv.crossVectors(Yv, Zv);
      qUp.setFromRotationMatrix(m1.makeBasis(Xv, Yv, Zv));
      qFore.copy(qUp).multiply(q1.setFromAxisAngle(AX, -(Math.PI - inner)));
      // the hand: fingers go where the forearm goes, the palm closes round the shaft
      f1.set(0, -1, 0).applyQuaternion(qFore);
      if (la > 0) {
        h.copy(f1).addScaledVector(along, -f1.dot(along));
        const hl = h.length();
        if (hl < 0.25) { h2.copy(p).multiplyScalar(-1).addScaledVector(along, p.dot(along)).normalize(); h.lerp(h2, 1 - hl / 0.25); }
        h.normalize();
        // the fist turns round the shaft only as fast as a hand can; end-on to the forearm it keeps its grip
        ax.set(1, 0, 0).applyQuaternion(qW); az.set(0, 0, 1).applyQuaternion(qW);
        let phi = Math.atan2(h.dot(az), h.dot(ax));
        if (!fresh) phi = mem.phi + wrapPi(phi - mem.phi) * ease(18 * clamp(hl / 0.35, 0.12, 1));
        mem.nphi = phi;
        h.copy(ax).multiplyScalar(Math.cos(phi)).addScaledVector(az, Math.sin(phi));
        Xv.copy(along).multiplyScalar(sign);
        Yv.copy(h).negate();
        Zv.crossVectors(Xv, Yv);
        qHand.setFromRotationMatrix(m1.makeBasis(Xv, Yv, Zv));
      }
      if (la < 0.999 && freeQ) {
        q2.copy(qFore).slerp(freeQ, clamp(lf, 0, 1));
        if (la <= 0) qHand.copy(q2); else qHand.slerp(q2, 1 - la);
        if (!fresh) { q2.copy(qHand); qHand.copy(mem.q).slerp(q2, ease(26)); }
      }
      mem.nq.copy(qHand);
    }
    up.quaternion.copy(q1.copy(qClav).invert().multiply(qUp));
    fo.quaternion.setFromAxisAngle(AX, -(Math.PI - inner));
    // half of the wrist's twist lives in the forearm
    q2.copy(qFore).invert().multiply(qHand);
    const ty = wrapPi(2 * Math.atan2(q2.y, q2.w)) * 0.5;
    const half = mem.nhalf = mem.half + (ty - mem.half) * ease(14);
    q1.setFromAxisAngle(AY, half);
    fo.quaternion.multiply(q1);
    ha.quaternion.copy(q1.invert()).multiply(q2);
    if (k === 'R') {
      up.updateMatrix(); fo.updateMatrix(); ha.updateMatrix();
      mHand.multiplyMatrices(mClav, up.matrix).multiply(fo.matrix).multiply(ha.matrix);
    }
  }
}

const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const HIP = 2.75;
const ONE = new THREE.Vector3(1, 1, 1);
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4();
const v1 = V(), v2 = V(), n = V(), p = V(), pole = V(), wrist = V(), sPos = V(), Xv = V(), Yv = V(), Zv = V(), f1 = V(), h = V(), h2 = V(), sh = V(), grip = V(), goal = V(), shaft = V(), aim = V();
const ax = V(), az = V(), cr = V();
const q1 = Q(), q2 = Q(), qHover = Q(), qChest = Q(), qClav = Q(), qUp = Q(), qFore = Q(), qHand = Q(), qW = Q(), qFree = Q(), qUpr = Q();
const m1 = M(), mChest = M(), mClav = M(), mHand = M(), mGrip = M(), mInv = M();
const _e = new THREE.Euler();

const signedAngle = (a, b, axis) => Math.atan2(cr.crossVectors(a, b).dot(axis), a.dot(b));

function setQ(j, x, y, z) { j.quaternion.setFromEuler(_e.set(x * D, y * D, z * D, 'YXZ')); }

function wing(j, s, raise, sweep, back) {
  j.quaternion.setFromEuler(_e.set(0, s * sweep * D, s * raise * D, 'YZX')).premultiply(q1.setFromAxisAngle(AX, -back * D));
}

// yaw 0 = ahead, + = to her left; pitch + = up, past 90 = behind her head; roll 0 = hook points down, 90 = to her left
function weaponQuat(yaw, pitch, roll, out) {
  out.setFromAxisAngle(AY, yaw * D);
  out.multiply(q1.setFromAxisAngle(AX, -pitch * D));
  out.multiply(q1.setFromEuler(_e.set(0, 0, roll * D)));
  return out.multiply(q1.setFromAxisAngle(AX, Math.PI / 2));
}

// Free hand: fingers point along (yaw, pitch); roll 0 = palm down, 90 = palm to her left, 180 = palm up
function palmQuat(yaw, pitch, roll, out) {
  out.setFromAxisAngle(AY, yaw * D);
  out.multiply(q1.setFromAxisAngle(AX, -pitch * D));
  out.multiply(q1.setFromEuler(_e.set(0, 0, roll * D)));
  return out.multiply(q1.setFromAxisAngle(AX, -Math.PI / 2)).multiply(q1.setFromAxisAngle(AY, Math.PI));
}

function curl(fingers, k, spread, life = 0, wild = 0, time = 0, point = 0) {
  if (!fingers) return;
  const beat = time % 6.5;
  for (let i = 0; i < 5; i++) {
    const f = fingers[i], thumb = i === 0;
    // the free hand counts teeth, one finger at a time; later on it only twitches
    const count = thumb ? 0 : smooth((beat - 1 - i * 0.3) / 0.2) * (1 - smooth((beat - 3.4 - i * 0.04) / 0.3)) * 0.5;
    const twitch = Math.max(0, Math.sin(time * 5.3 + i * 2.4) * Math.sin(time * 1.9 + i * 1.3)) * 0.3;
    const w = thumb ? 0.6 : 1, a = Math.min(1, (k + life * lerp(count, twitch, wild)) * w * (i === 1 ? 1 - point : 1));
    const ez = f[0].userData.z0 ?? (f[0].userData.z0 = f[0].rotation.z);
    f[0].rotation.set(-a * (thumb ? 0.7 : 1.25), 0, ez * (1 + spread * 2.2) * (1 - a * 0.6));
    f[1].rotation.x = -a * 1.55;
    f[2].rotation.x = -a * 1.15;
  }
}
