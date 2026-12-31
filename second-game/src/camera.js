import * as THREE from 'three';

// Third person camera. G.cam.yaw is the direction the camera LOOKS (forward = sin yaw, cos yaw).
const TAU = Math.PI * 2;
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const dampAngle = (a, b, k, dt) => a + wrap(b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const D2R = Math.PI / 180;

export function createCamera(G) {
  const camera = G.camera;
  const BASE_FOV = 52, BASE_DIST = 5.4;

  const pivot = new THREE.Vector3(0, 1.5, 12);
  const look = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const lp = new THREE.Vector3();
  const v = new THREE.Vector3();
  const kick = new THREE.Vector3();
  const kickVel = new THREE.Vector3();

  const cam = {
    yaw: Math.PI, pitch: 0.16, dist: BASE_DIST,
    forward: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0),
    shot: null,
    update, reset, shake, punch, fovPunch, playShot, clearShot,
  };

  let trauma = 0, traumaDecay = 2.4, fovKick = 0, noiseT = 0, lockBlend = 0, recenter = 0, shoulder = 0.35, toeIn = 0, lift = 0, realDist = BASE_DIST;

  function reset() {
    trauma = 0; fovKick = 0; lockBlend = 0;
    cam.shot = null;
    const p = G.player?.pos;
    const b = G.boss?.pos;
    if (p) {
      pivot.set(p.x, p.y + 1.45, p.z);
      cam.yaw = b ? Math.atan2(b.x - p.x, b.z - p.z) : Math.PI;
    }
    cam.pitch = 0.14;
    cam.dist = BASE_DIST;
    kick.set(0, 0, 0); kickVel.set(0, 0, 0);
  }

  function shake(amount, sec = 0.35) {
    trauma = Math.min(1, Math.max(trauma, amount * (G.settings.shake ?? 1)));
    traumaDecay = 1 / Math.max(0.12, sec);
  }
  // a directional shove: the camera is a body too
  function punch(dir, amount) { kickVel.addScaledVector(dir, amount * 9 * (G.settings.shake ?? 1)); }
  function fovPunch(deg) { fovKick = Math.abs(deg) > Math.abs(fovKick) ? deg : fovKick; }

  // shot = {time, from:[x,y,z]|fn, to, lookFrom, lookTo, fovFrom, fovTo, ease, hold}
  function playShot(shot) { cam.shot = Object.assign({ t: 0, time: 3 }, shot); }
  function clearShot(blend = 0.6) {
    if (!cam.shot) return;
    cam.shot = null;
    blendLeft = blendTime = blend;
    blendPos.copy(camera.position); blendQuat.copy(camera.quaternion); blendFov = camera.fov;
  }
  const blendPos = new THREE.Vector3(), blendQuat = new THREE.Quaternion();
  let blendLeft = 0, blendTime = 1, blendFov = BASE_FOV;

  const read = (s, out) => {
    if (typeof s === 'function') return out.copy(s(out) || out);
    if (Array.isArray(s)) return out.set(s[0], s[1], s[2]);
    return out.copy(s);
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3();

  function runShot(dt) {
    const s = cam.shot;
    s.t += dt;
    const u = clamp(s.t / s.time, 0, 1);
    const k = s.ease === 'linear' ? u : s.ease === 'out' ? 1 - Math.pow(1 - u, 3) : smooth(u);
    read(s.from, A); if (s.to) { read(s.to, B); A.lerp(B, k); }
    pos.copy(A);
    read(s.lookFrom, A); if (s.lookTo) { read(s.lookTo, B); A.lerp(B, k); }
    look.copy(A);
    const fov = s.fovFrom ? s.fovFrom + ((s.fovTo ?? s.fovFrom) - s.fovFrom) * k : BASE_FOV;
    camera.position.copy(pos);
    camera.lookAt(look);
    setFov(fov);
    if (u >= 1 && !s.hold) { const next = s.next; if (next) playShot(next); else clearShot(s.blend ?? 0.7); }
  }
  function setFov(f) {
    if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
  }

  function follow(dt) {
    const p = G.player, b = G.boss;
    if (!p?.pos) return;
    const input = G.input;
    const lock = !!(p.lockOn && b?.pos && b.alive !== false);
    lockBlend = damp(lockBlend, lock ? 1 : 0, 7, dt);

    // the pivot trails the knight a little, so rolls read as speed
    const k = p.state === 'roll' || p.state === 'silver' ? 9 : 14;
    pivot.x = damp(pivot.x, p.pos.x, k, dt);
    pivot.z = damp(pivot.z, p.pos.z, k, dt);
    pivot.y = damp(pivot.y, p.pos.y + 1.5, 8, dt);

    let wantDist = BASE_DIST, wideFov = 0;
    const lx = input?.look?.x || 0, ly = input?.look?.y || 0;

    if (lock) {
      if (b.lockPoint) { const r = b.lockPoint(lp); if (r && r !== lp) lp.copy(r); }
      else { const h = b.hurt?.[0]?.pos; h ? lp.copy(h) : lp.copy(b.pos).setY(2.6); }
      const dx = lp.x - pivot.x, dz = lp.z - pivot.z;
      const d = Math.hypot(dx, dz);
      // when she is on top of us the direction is unstable: turn slower
      const turnK = clamp((d - 0.8) * 2.4, 0.6, 9);
      cam.yaw = dampAngle(cam.yaw, Math.atan2(dx, dz) + clamp(lx, -0.05, 0.05) * 3, turnK, dt);
      // frame both: the feet of the knight and the head of the fairy
      const top = Math.max(lp.y + 1.7, 3.6);
      wantDist = BASE_DIST + clamp((top - 4.6) * 0.62, 0, 4) + clamp((5 - d) * 0.22, 0, 0.9);
      const camH = 1.25 + lift;
      wideFov = clamp((top - 5.5) * 1.5, 0, 11);
      const real = Math.min(wantDist, realDist);        // at the wall the camera stands closer
      wideFov = Math.max(wideFov, clamp((BASE_DIST - 0.6 - real) * 6, 0, 10));
      const up = Math.atan2(top - (pivot.y + camH), d + real);
      const down = Math.atan2(Math.max(0, p.pos.y - 1.6) - (pivot.y + camH) + 0.1, real);      // his feet, also in the air
      const half = camera.fov * 0.5 * D2R * 0.86;
      let aim = (up + down) * 0.5;
      if (up - down > half * 2) aim = down + half;     // the knight always stays in view
      cam.pitch = damp(cam.pitch, clamp(-aim + 0.045, -0.55, 0.6), top > 5.5 ? 7 : 5, dt);
      cam.height = camH;
    } else {
      cam.yaw = wrap(cam.yaw - lx);
      cam.pitch = clamp(cam.pitch + ly, -0.62, 1.15);
      // gentle follow when running without touching the camera
      const moving = p.vel ? Math.hypot(p.vel.x, p.vel.z) : 0;
      recenter = Math.abs(lx) + Math.abs(ly) > 0.0005 ? 0 : recenter + dt;
      if (recenter > 1.4 && moving > 2.5) {
        const heading = Math.atan2(p.vel.x, p.vel.z);
        const diff = wrap(heading - cam.yaw);
        if (Math.abs(diff) < 2.2) cam.yaw = wrap(cam.yaw + diff * Math.min(1, dt * 0.7));
      }
      cam.height = 0.55;
    }

    // over the shoulder when locked on: the knight must not stand in front of what he fights
    shoulder = damp(shoulder, lock ? 0.95 : 0.35, 4, dt);

    // stay inside the ring of teeth
    const cy = Math.cos(cam.pitch), sy = Math.sin(cam.pitch);
    const vp = cam.pitch + (lock ? 0 : Math.atan2(lift, cam.dist) * 0.85), vcy = Math.cos(vp), vsy = Math.sin(vp);
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    cam.dist = damp(cam.dist, wantDist, 4, dt);
    let dist = cam.dist;
    const limit = (G.arenaRadius || 24) + 2.8;
    const orbitP = lock ? 0 : cam.pitch;
    const ex = pivot.x - fx * dist * Math.cos(orbitP), ez = pivot.z - fz * dist * Math.cos(orbitP);
    if (Math.hypot(ex, ez) > limit) {
      let lo = 0.8, hi = dist;
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) / 2;
        Math.hypot(pivot.x - fx * m * Math.cos(orbitP), pivot.z - fz * m * Math.cos(orbitP)) > limit ? (hi = m) : (lo = m);
      }
      dist = lo;
    }
    // behind the wall of teeth: rise until the knight can be seen over it
    const wall = (G.arenaRadius || 24) + 0.6, rk = Math.min(wall - 0.9, Math.hypot(pivot.x, pivot.z));
    const rc = Math.hypot(pivot.x - fx * dist * Math.cos(orbitP), pivot.z - fz * dist * Math.cos(orbitP));
    const wantLift = rc > wall - 0.5 ? clamp(0.45 + 1.55 * (rc - rk) / (wall - rk) - 2.75, 0, 0.45) : 0;       // the teeth in between dissolve (arena.js), so a little is enough
    lift = damp(lift, wantLift, 5, dt);
    realDist = damp(realDist, dist, 8, dt);
    const h = (cam.height0 = damp(cam.height0 ?? 0.6, cam.height, 5, dt)) + (lock ? 0 : lift);
    if (lock || lockBlend > 0.5) {
      pos.set(pivot.x - fx * dist, pivot.y + h + (cam.dist - dist) * 0.35, pivot.z - fz * dist);
    } else {
      pos.set(pivot.x - fx * dist * cy, pivot.y + (h - lift) * 0.6 + lift + dist * sy, pivot.z - fz * dist * cy);
    }
    pos.y = Math.max(0.35, pos.y);
    // soft position when switching between the two rigs
    if (cam.sy === undefined) cam.sy = pos.y;
    cam.sy = damp(cam.sy, pos.y, 14, dt);
    pos.y = cam.sy;

    // directional shove spring
    kickVel.addScaledVector(kick, -170 * dt); kickVel.multiplyScalar(Math.exp(-13 * dt));
    kick.addScaledVector(kickVel, dt);

    camera.position.copy(pos).add(kick);
    camera.position.x -= fz * shoulder; camera.position.z += fx * shoulder;
    // turn back in a little, so that both stay around the middle
    const toe = lock ? Math.atan2(shoulder, cam.dist + clamp(Math.hypot(lp.x - pivot.x, lp.z - pivot.z), 0, 14)) * 0.9 : 0;
    toeIn = damp(toeIn, toe, 5, dt);
    const ax = Math.sin(cam.yaw + toeIn), az = Math.cos(cam.yaw + toeIn);
    v.set(ax * vcy, -vsy, az * vcy);
    look.copy(camera.position).add(v);
    camera.lookAt(look);

    fovKick = damp(fovKick, 0, 6, dt);
    const speed = p.vel ? Math.hypot(p.vel.x, p.vel.z) : 0;
    const run = clamp((speed - 5) / 4, 0, 1) * 3.5;
    cam.runFov = damp(cam.runFov ?? 0, Math.max(run, wideFov), 4, dt);
    setFov(BASE_FOV + fovKick + cam.runFov);
  }

  const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const noise = (t, seed) => {
    const i = Math.floor(t), f = smooth(t - i);
    return (hash(i + seed * 57) * (1 - f) + hash(i + 1 + seed * 57) * f) * 2 - 1;
  };

  function titleShot() {
    const t = performance.now() / 1000 * 0.045;
    const r = 13.5 + Math.sin(t * 1.7) * 2;
    camera.position.set(Math.sin(t) * r * 0.62, 2.1 + Math.sin(t * 1.3) * 0.7, 11 + Math.cos(t * 0.9) * 3.4);
    look.set(Math.sin(t * 0.7) * 1.2, 4.6, -4);
    camera.lookAt(look);
    setFov(46);
  }

  function update(dt, raw) {
    const realDt = Math.min(raw ?? dt, 0.05);
    if (cam.shot) runShot(realDt);
    else if (G.state === 'title') titleShot();
    else follow(realDt * Math.max(G.timeScale ?? 1, 0.25));

    if (blendLeft > 0 && !cam.shot) {
      blendLeft -= realDt;
      const u = smooth(clamp(blendLeft / blendTime, 0, 1));
      camera.position.lerp(blendPos, u);
      camera.quaternion.slerp(blendQuat, u);
      setFov(camera.fov + (blendFov - camera.fov) * u);
    }

    if (trauma > 0.001) {
      noiseT += realDt * 26;
      const s = trauma * trauma;
      camera.position.x += noise(noiseT, 1) * s * 0.34;
      camera.position.y += noise(noiseT, 2) * s * 0.30;
      camera.rotation.z += noise(noiseT, 3) * s * 0.055;
      camera.rotation.x += noise(noiseT, 4) * s * 0.022;
      trauma = Math.max(0, trauma - traumaDecay * realDt * (0.35 + trauma));
    }

    camera.updateMatrixWorld();
    cam.forward.set(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
    cam.right.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
  }

  // --------------------------------------------------------------- the camera feels the fight
  G.on('player:hit', (d) => {
    const heavy = (d.dmg || 1) >= 5;
    shake(heavy ? 0.75 : 0.5, heavy ? 0.55 : 0.35);
    if (d.dir) punch(d.dir, heavy ? 0.5 : 0.28);
    G.hitstop(heavy ? 0.11 : 0.07);
    G.rumble?.(heavy ? 1 : 0.6, 0.6, heavy ? 320 : 180);
  });
  G.on('boss:hit', (d) => {
    const kind = d.kind;
    const big = kind === 'heavy' || kind === 'silver' || kind === 'riposte' || kind === 'crit' || d.crit;
    shake(big ? 0.5 : 0.24, big ? 0.4 : 0.2);
    if (d.dir) punch(d.dir, big ? 0.32 : 0.12);
    G.hitstop(kind === 'riposte' || kind === 'silver' ? 0.16 : big ? 0.1 : 0.055);
    if (big) fovPunch(-4);
    G.rumble?.(big ? 0.7 : 0.25, big ? 0.7 : 0.4, big ? 200 : 90);
  });
  G.on('boss:slam', (d) => {
    const p = G.player?.pos;
    const far = p && d.pos ? Math.hypot(p.x - d.pos.x, p.z - d.pos.z) : 6;
    shake(clamp((d.heavy ? 0.95 : 0.7) - far * 0.03, 0.15, 1), d.heavy ? 0.7 : 0.45);
    G.rumble?.(0.8, 0.3, 220);
  });
  G.on('player:parry', () => { G.hitstop(0.12); G.slowmo(0.35, 0.28); shake(0.45, 0.3); fovPunch(-7); G.rumble?.(0.5, 1, 160); });
  G.on('player:perfectDodge', () => { G.slowmo(0.3, 0.32); fovPunch(6); G.rumble?.(0, 0.5, 120); });
  G.on('player:silver', () => { fovPunch(10); });
  G.on('boss:stagger', () => { G.slowmo(0.35, 0.45); shake(0.5, 0.5); });
  G.on('boss:scream', () => { shake(0.8, 1.4); });

  reset();
  return cam;
}
