// Teeth and coins on the floor. A tooth knocked out of you lies there for a few seconds: walk over it and it is
// yours again. Leave it and it drifts to her, she keeps it, and because rules are rules she pays: one silver coin.
import * as THREE from 'three';
import { meshSDF, sdEllipsoid, sdCapsule, smin, smax } from './sdf.js';

const REACH = 1.25;          // walk this close and you have it
const GRAB_AFTER = 0.65;     // seconds before a fresh one can be picked up
const RESTLESS = 4.6;        // it starts to tremble
const LEAVES = 6.4;          // it lifts off towards her
const FLIGHT = 1.15;         // and arrives
const MAX = 64;

const HVERT = /* glsl */`
attribute vec4 aP, aC; attribute vec2 aK;          // position+size, colour+alpha, kind+seed
uniform float uTime;
varying vec2 vUv; varying vec4 vC; varying float vK;
void main(){
  vUv = position.xy*2.0; vC = aC; vK = aK.x;
  vec3 p = aP.xyz;
  if (aK.x < 0.5) {
    vec4 mv = viewMatrix*vec4(p, 1.0); mv.xy += position.xy*aP.w*(1.0+0.12*sin(uTime*5.0+aK.y*6.0)); mv.z += 0.12;
    gl_Position = projectionMatrix*mv;
  } else {                                         // a thin upright shaft
    vec3 side = normalize(cross(vec3(0.0,1.0,0.0), cameraPosition-p));
    p += side*position.x*0.16 + vec3(0.0, (position.y+0.5)*aP.w, 0.0);
    gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.0);
  }
}`;
const HFRAG = /* glsl */`
varying vec2 vUv; varying vec4 vC; varying float vK;
void main(){
  float a;
  if (vK < 0.5) { float r = length(vUv); a = exp(-r*r*5.0)*(1.0-smoothstep(0.7,1.0,r)); }
  else { float x = abs(vUv.x), y = clamp(vUv.y*0.5+0.5, 0.0, 1.0); a = exp(-x*x*9.0)*(1.0-smoothstep(0.8,1.0,x))*pow(1.0-y, 1.5)*1.2; }
  a *= vC.a; if (a < 0.003) discard;
  gl_FragColor = vec4(vC.rgb*a, 0.0);
}`;

export function createPickups(G) {
  const list = [], teeth = [], coins = [], spare = [];
  const root = new THREE.Group(); root.name = 'pickups'; G.scene.add(root);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), one = new THREE.Vector3(), M = new THREE.Matrix4(), dq = new THREE.Quaternion();
  const gold = new THREE.Color(0xffc46b), mint = new THREE.Color(0x8ff5e0), silver = new THREE.Color(0xcfe0ff), col = new THREE.Color();
  let time = 0;

  // a milk incisor: spade crown, soft neck, one stubby root
  const toothGeo = meshSDF((x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0.20, 0, 0.27, 0.30, 0.17 - 0.10 * Math.max(0, y));
    d = smin(d, sdCapsule(x, y, z, 0, 0.02, 0, 0.02, -0.42, -0.02, 0.17, 0.05), 0.14);
    return smax(d, y - 0.44 + 0.05 * Math.cos(x * 18), 0.05);
  }, [-0.36, -0.58, -0.28], [0.36, 0.56, 0.28], 0.05, {
    color: (x, y) => { const k = Math.min(1, Math.max(0, (y + 0.12) * 3.2)); return [0.72 + 0.24 * k, 0.55 + 0.38 * k, 0.40 + 0.46 * k]; }, ao: 0.08,
  });
  G.toothGeo = toothGeo;
  const toothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, emissive: 0xffb45e, emissiveIntensity: 0.34 });
  const coinGeo = G.coinGeo || new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24);
  const coinMat = G.silverMat || new THREE.MeshStandardMaterial({ color: 0xe8eefc, metalness: 1, roughness: 0.25 });
  const toothMesh = new THREE.InstancedMesh(toothGeo, toothMat, MAX), coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, 32);
  for (const m of [toothMesh, coinMesh]) { m.count = 0; m.castShadow = true; m.frustumCulled = false; root.add(m); }

  const quad = new THREE.PlaneGeometry(1, 1), hGeo = new THREE.InstancedBufferGeometry();
  hGeo.index = quad.index; hGeo.setAttribute('position', quad.getAttribute('position'));
  const HN = MAX * 2, aP = new THREE.InstancedBufferAttribute(new Float32Array(HN * 4), 4), aC = new THREE.InstancedBufferAttribute(new Float32Array(HN * 4), 4), aK = new THREE.InstancedBufferAttribute(new Float32Array(HN * 2), 2);
  hGeo.setAttribute('aP', aP); hGeo.setAttribute('aC', aC); hGeo.setAttribute('aK', aK); hGeo.instanceCount = 0;
  const uTime = { value: 0 };
  const halo = new THREE.Mesh(hGeo, new THREE.ShaderMaterial({ vertexShader: HVERT, fragmentShader: HFRAG, uniforms: { uTime }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  halo.frustumCulled = false; halo.renderOrder = 17; root.add(halo);

  function make(type, x, y, z) {
    const it = spare.pop() || { pos: new THREE.Vector3(), vel: new THREE.Vector3(), from: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3() };
    it.type = it.kind = type; it.pos.set(x, y, z); it.vel.set(0, 0, 0); it.t = 0; it.state = 'loose'; it.grounded = it.settled = false; it.dead = false; it.alive = true;
    it.f = 0; it.seed = Math.random(); it.rest = Math.random() * 6.28; it.hers = false;
    it.q.setFromAxisAngle(v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), Math.random() * 6);
    it.spin.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22);
    list.push(it); (type === 'coin' ? coins : teeth).push(it);
    return it;
  }
  function remove(it) {
    if (it.dead) return;
    it.dead = true; it.alive = false;
    for (const a of [list, it.type === 'coin' ? coins : teeth]) { const i = a.indexOf(it); if (i >= 0) a.splice(i, 1); }
    spare.push(it);
  }

  // n teeth fly out of him, thrown the way the blow went, close enough to be worth the risk
  function dropTeeth(pos, n = 1, dir) {
    const base = dir && (dir.x || dir.z) ? Math.atan2(dir.x, dir.z) : Math.random() * 6.28;
    n = Math.min(n, 20);
    for (let i = 0; i < n; i++) {
      if (teeth.length >= MAX) remove(teeth[0]);
      const it = make('tooth', pos.x, Math.max(0.9, pos.y || 1.2), pos.z);
      const a = base + (i / n - 0.5 + (Math.random() - 0.5) / n) * 4.6, s = 4.0 + Math.random() * 2.8;
      it.vel.set(Math.sin(a) * s, 3.6 + Math.random() * 2.8, Math.cos(a) * s);
    }
    G.emit('tooth:lost', { pos: v.copy(pos).clone(), n });
  }
  // what she took bursts out of her again
  function spill(pos, n = 3) {
    for (let i = 0; i < n; i++) {
      const it = make('tooth', pos.x, Math.max(1.4, pos.y || 0), pos.z), a = Math.random() * 6.28, s = 2.5 + Math.random() * 3;
      it.vel.set(Math.sin(a) * s, 5 + Math.random() * 3, Math.cos(a) * s); it.t = -2.0; it.hers = true;
    }
    if (n > 0) G.emit('tooth:spill', { pos: v.copy(pos).clone(), n });
  }
  function nearest(type, pos, maxR = 1e9) {
    let best = null, bd = maxR * maxR;
    for (const it of type === 'coin' ? coins : teeth) {
      if (it.state !== 'loose' || !it.grounded) continue;
      const dx = it.pos.x - pos.x, dz = it.pos.z - pos.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  // hers now. she pays, always.
  function collect(it) {
    const at = it.pos.clone();
    remove(it);
    G.boss?.onTooth?.(1);
    G.emit('tooth:collected', { pos: at, n: 1 });
    pay(at);
  }
  function pay(at) {
    const c = make('coin', at.x, Math.max(at.y, 0.4), at.z);
    c.state = 'toPlayer'; c.from.copy(c.pos); c.f = 0; c.len = 0.75;
    G.emit('coin:spawn', { pos: at });
  }
  function takeTeeth(pos, radius = 2.4) {
    let n = 0;
    for (let i = teeth.length - 1; i >= 0; i--) {
      const it = teeth[i]; if (it.state === 'toPlayer') continue;
      if (Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z) < radius) { collect(it); n++; }
    }
    return n;
  }
  function blow(pos, radius, power = 10) {
    for (const it of list) {
      if (it.state !== 'loose') continue;
      const dx = it.pos.x - pos.x, dz = it.pos.z - pos.z, d = Math.hypot(dx, dz) || 1;
      if (d > radius) continue;
      const k = power * (1 - d / radius) * 0.7;
      it.vel.x += dx / d * k; it.vel.z += dz / d * k; it.vel.y += 1.5 + k * 0.35; it.grounded = it.settled = false;
    }
  }
  function hop(pos, radius, power) {
    for (const it of list) {
      if (it.state !== 'loose' || !it.grounded) continue;
      const d = Math.hypot(it.pos.x - pos.x, it.pos.z - pos.z); if (d > radius) continue;
      it.vel.y = power * (1 - d / radius) + 1; it.vel.x += (Math.random() - 0.5) * 2; it.vel.z += (Math.random() - 0.5) * 2; it.grounded = it.settled = false;
      it.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    }
  }
  G.on('boss:slam', (e) => { if (e.pos) hop(e.pos, (e.r ?? 3) * 3.2, e.heavy ? 6.5 : 4); });
  G.on('boss:stagger', () => {
    const b = G.boss; if (!b?.pos || !b.hoard) return;
    const n = Math.min(4, b.hoard); b.hoard -= n;
    v.copy(b.pos); v.y = 2.2; spill(v, n);
  });

  function bossHand(out) {
    const p = G.bossModel?.points, o = p?.pliers || p?.handL || p?.chest;
    if (o) return o.getWorldPosition(out);
    return out.copy(G.boss?.pos ?? out).setY(2.2);
  }
  const smooth = (x) => x * x * (3 - 2 * x);

  function update(dt) {
    time += dt; uTime.value = time % 1000;
    const p = G.player, fight = G.state === 'fight', alive = p && p.alive !== false;
    const R = (G.arenaRadius ?? 24) - 0.8;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i]; if (!it) continue;
      it.t += dt;
      if (it.state === 'loose') {
        if (!it.grounded) {
          it.vel.y -= 19 * dt; it.pos.addScaledVector(it.vel, dt);
          const l = it.spin.length(); if (l > 0.01) it.q.premultiply(dq.setFromAxisAngle(w.copy(it.spin).divideScalar(l), l * dt));
          const floor = it.type === 'coin' ? 0.05 : 0.12;
          if (it.pos.y < floor) {
            it.pos.y = floor;
            if (it.vel.y < -1.6) { if (it.vel.y < -3) G.emit('tooth:land', { pos: it.pos, kind: it.type }); it.vel.y *= -0.36; it.vel.x *= 0.62; it.vel.z *= 0.62; it.spin.multiplyScalar(0.6); }
            else { it.vel.set(0, 0, 0); it.grounded = it.settled = true; }
          }
          const r = Math.hypot(it.pos.x, it.pos.z);
          if (r > R) { const nx = it.pos.x / r, nz = it.pos.z / r, d = it.vel.x * nx + it.vel.z * nz; it.pos.x = nx * R; it.pos.z = nz * R; if (d > 0) { it.vel.x -= 1.5 * d * nx; it.vel.z -= 1.5 * d * nz; } }
        } else if (it.type === 'tooth') {
          // stands up a little and turns, so you can find it
          dq.setFromEuler(E.set(0.28, time * 1.2 + it.rest, 0.18)); it.q.slerp(dq, Math.min(1, dt * 5));
          const nerv = Math.max(0, Math.min(1, (it.t - RESTLESS) / (LEAVES - RESTLESS)));
          it.pos.y = 0.30 + 0.05 * Math.sin(time * 2.4 + it.rest) + nerv * nerv * 0.5 + (nerv > 0 ? Math.sin(time * 40 + it.rest) * 0.015 * nerv : 0);
          if (it.t > LEAVES && fight && G.boss?.alive !== false && !G.boss?.staggered) { it.state = 'toBoss'; it.from.copy(it.pos); it.f = 0; }
        }
        if (alive && fight && it.t > (it.hers ? -1.6 : GRAB_AFTER) && Math.hypot(it.pos.x - p.pos.x, it.pos.z - p.pos.z) < REACH && it.pos.y < 2) take(it);
      } else if (it.state === 'toBoss') {
        it.f += dt / FLIGHT; const f = Math.min(1, it.f), e = f * f * (0.4 + 0.6 * f);
        bossHand(v); it.pos.lerpVectors(it.from, v, e); it.pos.y += Math.sin(f * Math.PI) * 1.3;
        it.q.premultiply(dq.setFromAxisAngle(UP, dt * 14));
        if (G.fx?.P && Math.random() < dt * 40) G.fx.glitter(it.pos, 1, G.fx.C.mint, 0.6);
        // still yours if you are quick
        if (alive && fight && f < 0.55 && Math.hypot(it.pos.x - p.pos.x, it.pos.z - p.pos.z) < REACH * 0.9 && it.pos.y < 2.3) take(it);
        else if (f >= 1) collect(it);
      } else if (it.state === 'toPlayer') {
        it.f += dt / it.len; const f = Math.min(1, it.f);
        if (!p?.pos) { remove(it); continue; }
        v.copy(p.pos); v.y += 1.15; it.pos.lerpVectors(it.from, v, smooth(f)); it.pos.y += Math.sin(f * Math.PI) * (it.type === 'coin' ? 2.4 : 0.35);
        it.q.premultiply(dq.setFromAxisAngle(it.type === 'coin' ? X : UP, dt * 22));
        if (f >= 1) { const at = it.pos.clone(), type = it.type; remove(it); if (type === 'coin' && alive) p.gainCoin?.(1, at); }
      }
    }
    draw();
  }
  function take(it) {
    it.state = 'toPlayer'; it.from.copy(it.pos); it.f = 0; it.len = 0.16;
    if (it.type === 'tooth') { G.player.gainTooth?.(1); G.emit('tooth:recovered', { pos: it.pos.clone(), n: 1 }); }
  }

  function draw() {
    let nt = 0, nc = 0, nh = 0;
    const glow = (it, c, size, a, kind) => { aP.setXYZW(nh, it.pos.x, kind ? 0.02 : it.pos.y, it.pos.z, size); aC.setXYZW(nh, c.r, c.g, c.b, a); aK.setXY(nh, kind, it.seed); nh++; };
    for (const it of list) {
      if (it.type === 'tooth') {
        if (nt >= MAX) continue;
        const s = 0.40; toothMesh.setMatrixAt(nt++, M.compose(it.pos, it.q, one.set(s, s, s)));
        const n = it.state === 'toBoss' ? 1 : Math.max(0, Math.min(1, (it.t - RESTLESS) / (LEAVES - RESTLESS)));
        col.copy(gold).lerp(mint, n);
        const blink = n > 0 && it.state === 'loose' ? 0.7 + 0.5 * Math.sin(time * (10 + n * 22)) : 1;
        if (nh < HN - 2) { glow(it, col, it.state === 'toBoss' ? 0.75 : 0.85 + n * 0.25, (0.55 + n * 0.3) * blink, 0); if (it.state === 'loose' && it.grounded) glow(it, col, 1.9 + n, 0.75 * blink, 1); }
      } else {
        if (nc >= 32) continue;
        const s = 0.36; coinMesh.setMatrixAt(nc++, M.compose(it.pos, it.q, one.set(s, s, s)));
        if (nh < HN - 1) glow(it, silver, 0.9, 0.65, 0);
      }
    }
    toothMesh.count = nt; coinMesh.count = nc; hGeo.instanceCount = nh; halo.visible = nh > 0;
    if (nt) toothMesh.instanceMatrix.needsUpdate = true;
    if (nc) coinMesh.instanceMatrix.needsUpdate = true;
    if (nh) aP.needsUpdate = aC.needsUpdate = aK.needsUpdate = true;
  }
  const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), E = new THREE.Euler();

  function clear() { while (list.length) remove(list[list.length - 1]); draw(); }

  return {
    list, teeth, coins, update, reset: clear, clear, dropTeeth, spill, blow, takeTeeth, pay,
    dropTooth: (pos, dir) => dropTeeth(pos, 1, dir),
    nearest, nearestTooth: (pos, r) => nearest('tooth', pos, r),
    take: (it, by) => { if (by === 'boss') collect(it); else take(it); },
    count: (type = 'tooth') => (type === 'coin' ? coins : teeth).length,
  };
}
