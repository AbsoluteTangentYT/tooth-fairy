// Simulated cloth of the knight: the quilt cape and the red thread in the needle's eye. Position based, in world space.
import * as THREE from 'three';
import { ROT_GLSL } from '../core/rot.js';

const { sin, cos, PI, min, max, sqrt, ceil, abs } = Math, D = PI / 180, mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// what the cape may not enter: [boneA, x,y,z, boneB, x,y,z, radiusA, radiusB]
const CAPS = [
  ['chest', .06, .13, -.012, 'hips', .06, .0, -.018, .150, .160], ['chest', -.06, .13, -.012, 'hips', -.06, .0, -.018, .150, .160],
  ['hips', 0, -.02, -.02, 'hips', 0, -.32, -.035, .160, .182],
  ['thighL', 0, 0, -.03, 'shinL', 0, .06, -.035, .155, .140], ['thighR', 0, 0, -.03, 'shinR', 0, .06, -.035, .155, .140],
  ['shinL', 0, 0, -.01, 'footL', 0, 0, -.02, .092, .075], ['shinR', 0, 0, -.01, 'footR', 0, 0, -.02, .092, .075],
  ['upperArmL', 0, 0, 0, 'foreArmL', 0, 0, 0, .10, .085], ['upperArmR', 0, 0, 0, 'foreArmR', 0, 0, 0, .10, .085],
];
const NX = 15, NY = 20, PIN = 4, UP = 2, LEN = 1.06, RIPS = 8;

// Every blow he takes stays in the cape. uRip: place, angle, half length in metres (below 0: her teeth went in). uSewn: 1 = closed again with red thread
const RIP_GLSL = /* glsl */`
uniform vec4 uRip[${RIPS}]; uniform float uSewn[${RIPS}];
void capeRips(vec2 uv, inout vec4 col) {
  float open = 1., thread = 0., n = rotN(vec3(uv * 46., 3.)) - .5;
  for (int i = 0; i < ${RIPS}; i++) {
    vec4 T = uRip[i]; if (T.w == 0.) continue;
    vec2 d = (uv - T.xy) * vec2(.80, 1.25); float L = abs(T.w), sewn = uSewn[i], g;
    if (dot(d, d) > L * L * 2.) continue;
    if (T.w > 0.) {
      float c = cos(T.z), s = sin(T.z); d = vec2(c * d.x + s * d.y, c * d.y - s * d.x); float x = clamp(d.x / L, -1., 1.); d.y += .020 * sin(x * 3.);
      g = max(abs(d.y) - (.016 + L * .10) * (1. - x * x) * (1. - sewn * .97), abs(d.x) - L) + n * .014 * (1. - sewn);
      thread = max(thread, sewn * step(abs(d.x), L * .96) * step(abs(d.y + (fract(d.x * 34.) - .5) * .016), .017) * step(.62, fract(d.x * 34.)));
    } else {
      float r = length(d * vec2(1., 1.3)), k = fract(atan(d.y, d.x) * 1.5915) - .5;                    // ten to the round, like hers
      g = length(vec2(k * .628 * L, r - L)) - (.019 + n * .012) * (1. - sewn); thread = max(thread, sewn * step(length(vec2(abs(k * .628 * L) - abs(r - L), 0.)), .004) * step(abs(r - L), .014));
    }
    open = min(open, g);
  }
  if (open < 0.) col.a = 0.;
  col.rgb = mix(col.rgb, vec3(.60, .53, .43) * (.75 + n), (1. - smoothstep(.001, .013, open)) * .9);     // the wadding comes out at the edges
  col.rgb = mix(col.rgb, vec3(.62, .03, .04), thread);
}`;

export class Cape {
  constructor({ root, bones, textures, flash, low }) {
    this.root = root; this.bones = bones; this.low = low;
    const n = NX * NY; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3);
    this.pin = new Float32Array(NX * PIN * 3); this.pin0 = new Float32Array(NX * PIN * 3); this.pin1 = new Float32Array(NX * PIN * 3); this.floorAt = null;
    // the part that lies on the shoulders, in chest space: [angle, x radius, y, z radius]
    const rows = [[86, .155, .262, .130], [74, .188, .226, .172], [62, .198, .165, .199], [56, .203, .095, .206]];
    rows.forEach(([a, rx, y, rz], r) => { for (let i = 0; i < NX; i++) { const u = i / (NX - 1), q = mix(a, -a, u) * D, k = (r * NX + i) * 3; this.pin[k] = rx * sin(q); this.pin[k + 1] = y - .012 * (1 - cos(q)); this.pin[k + 2] = -rz * cos(q) - .010; } });
    const seg = this.seg = LEN / (NY - 1), half = (r) => mix(.185, .485, ((r - PIN + 1) / (NY - PIN)) ** .8);
    // rest shape, used for lengths and to start from
    this.rest = new Float32Array(n * 3);
    for (let r = 0; r < NY; r++) for (let i = 0; i < NX; i++) {
      const k = (r * NX + i) * 3, u = i / (NX - 1);
      if (r < PIN) for (let c = 0; c < 3; c++) this.rest[k + c] = this.pin[k + c];
      else { this.rest[k] = mix(1, -1, u) * half(r); this.rest[k + 1] = .095 - (r - PIN + 1) * seg; this.rest[k + 2] = -.215 - .004 * (r - PIN); }
    }
    const A = [], add = (a, b, len, k) => A.push([a, b, len, k]);
    for (let r = PIN - 1; r < NY; r++) for (let i = 0; i < NX; i++) {
      const a = r * NX + i, w = r < PIN ? 0 : 2 * half(r) / (NX - 1);
      if (r + 1 < NY) add(a, a + NX, seg, 1);
      if (r >= PIN && i + 1 < NX) add(a, a + 1, w, .9);
      if (r + 1 < NY && i + 1 < NX) { const w2 = 2 * half(max(PIN, r + 1)) / (NX - 1), dg = sqrt(seg * seg + w2 * w2); add(a, a + NX + 1, dg, .45); add(a + 1, a + NX, dg, .45); }
      if (r >= PIN && i + 2 < NX) add(a, a + 2, w * 2 * .985, .22);
      if (r >= PIN && i + 4 < NX) add(a, a + 4, w * 4 * .93, .06);
      if (r + 2 < NY) add(a, a + 2 * NX, seg * 2, .12);
    }
    this.cA = new Uint16Array(A.length); this.cB = new Uint16Array(A.length); this.cL = new Float32Array(A.length); this.cK = new Float32Array(A.length); A.forEach(([a, b, l, k], i) => { this.cA[i] = a; this.cB[i] = b; this.cL[i] = l; this.cK[i] = k; });
    this.caps = new Float32Array(CAPS.length * 8); this._v = new THREE.Vector3(); this._f = new THREE.Vector3(); this._h = new THREE.Vector3();
    this.foul = { value: 0 }; this.wind = new THREE.Vector3();         // what blows besides the dream
    this.rips = { value: Array.from({ length: RIPS }, () => new THREE.Vector4()) }; this.sewn = { value: new Float32Array(RIPS) }; this.mend = new Float32Array(RIPS);
    this.mesh = this.makeMesh(textures, flash); this.fresh = true; this.acc = 0;
    this.sh = new Float32Array(7); this.last = new Float32Array(4);   // carried along: dx, dy, dz, yaw, centre
  }
  makeMesh(t, flash) {
    const W = this.W = (NX - 1) * UP + 1, H = this.H = (NY - 1) * UP + 1, g = new THREE.BufferGeometry(), uv = [], idx = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) uv.push(i / (W - 1), j / (H - 1));
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    this.pa = new THREE.BufferAttribute(new Float32Array(W * H * 3), 3).setUsage(THREE.DynamicDrawUsage); this.na = new THREE.BufferAttribute(new Float32Array(W * H * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('normal', this.na); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: .93, metalness: 0, side: THREE.DoubleSide, alphaTest: .5 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFlash = flash; s.uniforms.uFoul = this.foul; s.uniforms.uArms = { value: t.arms }; s.uniforms.uRip = this.rips; s.uniforms.uSewn = this.sewn;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform vec3 uFlash; uniform float uFoul; uniform sampler2D uArms; ${ROT_GLSL} ${RIP_GLSL}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (uFoul > .002) { vec2 q = (vMapUv - vec2(.5, .455)) / vec2(.1172, .1611);       // the tooth on his back is as bad as the ones in his mouth
            if (max(abs(q.x), abs(q.y)) < 1.) { float a, b, c; vec3 ill = rotStain(vec3(q * vec2(.42, .58), .37) + 4.2, .5 - q.y * .5, uFoul, a, b, c); diffuseColor.rgb *= mix(vec3(1.), ill, texture2D(uArms, q * .5 + .5).r); } }
          capeRips(vMapUv, diffuseColor);
          if (!gl_FrontFacing) {                                                             // the lining: old plum silk, quilted in diamonds
            vec2 q = vMapUv * vec2(9., 14.); q = vec2(q.x + q.y, q.x - q.y); vec2 e = abs(fract(q) - .5); float m = max(e.x, e.y);
            diffuseColor.rgb = vec3(.074, .026, .044) * (.4 + .9 * smoothstep(.5, .3, m)) * (.75 + .6 * diffuseColor.g) + vec3(.13, .10, .07) * step(.478, m) * step(.45, fract((e.x > e.y ? q.y : q.x) * 6.)); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(.98, .34, gl_FrontFacing ? texture2D(normalMap, vNormalMapUv).a : .45);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float fr = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.2); totalEmissiveRadiance += uFlash * (.12 + fr * .6) + (diffuseColor.rgb * .34 + vec3(.010, .012, .020)) * fr; }`);
    };
    this.puff = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) this.puff[j * W + i] = .011 * t.puff(i / (W - 1), j / (H - 1));   // the stuffing, seen at the outline
    const mesh = new THREE.Mesh(g, m); mesh.name = 'cape'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false;
    return mesh;
  }
  reset() { this.fresh = true; }
  whole() { for (const r of this.rips.value) r.set(0, 0, 0, 0); this.sewn.value.fill(0); this.mend.fill(0); }
  // kind: 'bite', 'down' (a blow from above) or 'across'. n: teeth it cost him
  tear(kind, n) {
    const all = this.rips.value; let k = all.findIndex((r) => r.w === 0);
    if (k < 0) k = this.mend.findIndex((m) => m > 0);                                       // no room: a seam bursts open again
    if (k < 0) { const r = all[(Math.random() * RIPS) | 0]; r.w = clamp(r.w * 1.2, -.13, .30); return; }
    let best = -1, x = .5, y = .5;                                                          // as far from the others as it finds, and not through the middle of the tooth
    for (let i = 0; i < 8; i++) {
      const u = mix(.16, .84, Math.random()), v = mix(.27, .86, Math.random()); let d = Math.hypot((u - .5) * 1.4, v - .455) * 1.3;
      for (const r of all) if (r.w) d = min(d, Math.hypot(u - r.x, v - r.y));
      if (d > best) { best = d; x = u; y = v; }
    }
    const lean = (Math.random() - .5) * .9; this.mend[k] = this.sewn.value[k] = 0;
    if (kind === 'bite') all[k].set(x, y, 0, -.10); else all[k].set(x, y, (kind === 'down' ? PI / 2 : 0) + lean, min(.25, .08 + .045 * n));
  }
  // a tooth back in its place: he has the thread at hand
  sew() { let k = -1; this.rips.value.forEach((r, i) => { if (r.w && !this.mend[i] && (k < 0 || abs(r.w) > abs(this.rips.value[k].w))) k = i; }); if (k >= 0) this.mend[k] = 1; }
  pins(out) {
    const e = this.bones.chest.matrixWorld.elements, q = this.pin;
    for (let i = 0; i < q.length; i += 3) { const x = q[i], y = q[i + 1], z = q[i + 2]; out[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
  }
  start() {
    this.sh.fill(0); { const e = this.bones.chest.matrixWorld.elements, l = this.last; l[0] = e[12]; l[1] = e[13]; l[2] = e[14]; l[3] = Math.atan2(e[8], e[10]); this.sh[6] = e[5]; }
    const e = this.bones.chest.matrixWorld.elements, q = this.rest, p = this.p;
    for (let i = 0; i < q.length; i += 3) { const x = q[i], y = q[i + 1], z = q[i + 2]; p[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    this.v.fill(0); this.pins(this.pin1); this.pin0.set(this.pin1); this.fresh = false;
  }
  update(dt, time, first) {
    const s = this.sewn.value; for (let i = 0; i < RIPS; i++) if (s[i] < this.mend[i]) s[i] = min(1, s[i] + dt * 1.6);
    this.collect();
    if (this.fresh || first) { this.start(); for (let i = 0; i < 40; i++) this.step(1 / 90, time, 1); }
    this.pin0.set(this.pin1); this.pins(this.pin1);
    // moved too far in one frame: somebody put him elsewhere
    const jx = this.pin1[0] - this.pin0[0], jy = this.pin1[1] - this.pin0[1], jz = this.pin1[2] - this.pin0[2];
    if (jx * jx + jy * jy + jz * jz > 2.2) { this.start(); for (let i = 0; i < 30; i++) this.step(1 / 90, time, 1); }
    this.acc += dt;
    if (this.acc > .003) { const t = min(.06, this.acc), n = max(1, ceil(t / (this.low ? .0125 : .0092))), h = t / n; this.acc = 0; this.carry(n); for (let i = 0; i < n; i++) this.step(h, time, (i + 1) / n); }
    else for (let i = 0; i < NX * PIN * 3; i++) this.p[i] = this.pin1[i];
    this.skin();
  }
  // part of his own movement is handed to the cloth directly: heavy quilt, no whipping over the head
  carry(n) {
    const e = this.bones.chest.matrixWorld.elements, l = this.last, s = this.sh, yaw = Math.atan2(e[8], e[10]); let dy = Math.atan2(sin(yaw - l[3]), cos(yaw - l[3])); if (e[5] < .4) dy = 0;
    s[0] = (e[12] - l[0]) * .62 / n; s[1] = (e[13] - l[1]) * .80 / n; s[2] = (e[14] - l[2]) * .62 / n; s[3] = clamp(dy, -.6, .6) * .42 / n; s[4] = l[0]; s[5] = l[2]; s[6] = e[5];
    l[0] = e[12]; l[1] = e[13]; l[2] = e[14]; l[3] = yaw;
  }
  collect() {
    const c = this.caps, v = this._v;
    CAPS.forEach((q, i) => { v.set(q[1], q[2], q[3]).applyMatrix4(this.bones[q[0]].matrixWorld); c[i * 8] = v.x; c[i * 8 + 1] = v.y; c[i * 8 + 2] = v.z; v.set(q[5], q[6], q[7]).applyMatrix4(this.bones[q[4]].matrixWorld); c[i * 8 + 3] = v.x; c[i * 8 + 4] = v.y; c[i * 8 + 5] = v.z; c[i * 8 + 6] = q[8]; c[i * 8 + 7] = q[9]; });
    const e = this.bones.hips.matrixWorld.elements; this._f.set(e[8], e[9], e[10]).normalize(); this._h.set(e[12], e[13], e[14]);
  }
  step(h, time, k) {
    const { p, o, v, nrm, pin0, pin1 } = this, n = NX * NY, np = NX * PIN;
    // wind of the dream: slow breaths
    const gust = .55 + .45 * sin(time * .7) * sin(time * .31 + 1), g = this.wind, gs = .8 + .3 * sin(time * 13) + .2 * sin(time * 21 + 1), wx = .55 * gust + .25 * sin(time * 1.9) + g.x * gs, wy = .10 * sin(time * 1.3) + g.y * gs, wz = .35 * gust + .22 * sin(time * 1.4 + 2) + g.z * gs, fk = .3 + .12 * g.length();
    for (let i = 0; i < np * 3; i++) { o[i] = p[i]; p[i] = mix(pin0[i], pin1[i], k); }
    const sh = this.sh, ih0 = 1 / h, cy = cos(sh[3]), sy = sin(sh[3]);
    for (let i = np; i < n; i++) {
      const a = i * 3, col = i % NX, row = (i / NX) | 0, qx = p[a] - sh[4], qz = p[a + 2] - sh[5], mx = qx * cy + qz * sy - qx + sh[0], mz = -qx * sy + qz * cy - qz + sh[2], my = sh[1];
      p[a] += mx; p[a + 1] += my; p[a + 2] += mz;
      let vx = v[a], vy = v[a + 1], vz = v[a + 2];
      const flut = .5 * sin(time * 5.3 + col * .9 + row * .55), rx = wx - vx - mx * ih0 + flut * fk, ry = wy - vy - my * ih0 * .6, rz = wz - vz - mz * ih0 + flut * fk, nx = nrm[a], ny = nrm[a + 1], nz = nrm[a + 2], dn = (rx * nx + ry * ny + rz * nz) * 2.3;
      vx += (nx * dn + rx * .4) * h; vy += (ny * dn + ry * .4 - 13.5) * h; vz += (nz * dn + rz * .4) * h;
      const s2 = vx * vx + vy * vy + vz * vz; if (s2 > 196) { const s = 14 / sqrt(s2); vx *= s; vy *= s; vz *= s; }
      o[a] = p[a]; o[a + 1] = p[a + 1]; o[a + 2] = p[a + 2]; p[a] += vx * h; p[a + 1] += vy * h; p[a + 2] += vz * h;
    }
    const { cA, cB, cL, cK } = this, m = cA.length, its = this.low ? 3 : 4, seg = this.seg;
    for (let it = 0; it < its; it++) {
      for (let q = 0; q < m; q++) {
        const i = cA[q], j = cB[q], a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, L = cL[q], pinned = i < np;
        const e = (l - L) / l * cK[q] * (l < L ? .55 : 1), f = pinned ? 0 : e * .5, g = j < np ? 0 : pinned ? e : e * .5;
        p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; p[b] -= dx * g; p[b + 1] -= dy * g; p[b + 2] -= dz * g;
      }
      if (it >= its - 2) this.collide(it === its - 1);
    }
    // never longer than the cloth is
    for (let i = np; i < n; i++) {
      const col = i % NX, row = (i / NX) | 0, a = i * 3, b = ((PIN - 1) * NX + col) * 3, dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], l = sqrt(dx * dx + dy * dy + dz * dz), L = (row - PIN + 1) * seg * 1.05 + .012 * row;
      if (sh[6] > .35 && dy > -.16 * l) p[a + 1] -= (dy + .16 * l) * .5;
      if (l > L) { const s = L / l; p[a] = p[b] + dx * s; p[a + 1] = p[b + 1] + dy * s; p[a + 2] = p[b + 2] + dz * s; }
    }
    const ih = 1 / h, damp = .988; for (let i = np * 3; i < n * 3; i++) v[i] = (p[i] - o[i]) * ih * damp;
  }
  collide(last) {
    const { p, o, caps, _f: f, _h: hp } = this, n = NX * NY, nc = CAPS.length;
    for (let i = NX * PIN; i < n; i++) {
      const a = i * 3; let x = p[a], y = p[a + 1], z = p[a + 2];
      for (let c = 0; c < nc; c++) {
        const q = c * 8, ax = caps[q], ay = caps[q + 1], az = caps[q + 2], bx = caps[q + 3] - ax, by = caps[q + 4] - ay, bz = caps[q + 5] - az, t = clamp(((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz + 1e-6), 0, 1);
        const dx = x - ax - bx * t, dy = y - ay - by * t, dz = z - az - bz * t, r = mix(caps[q + 6], caps[q + 7], t) + .012, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r * r) { const d = sqrt(d2) || 1e-4, s = (r - d) / d; x += dx * s; y += dy * s; z += dz * s; }
      }
      // stays behind him, whatever he does
      const lx = x - hp.x, ly = y - hp.y, lz = z - hp.z, fz = lx * f.x + ly * f.y + lz * f.z, side = lx * lx + ly * ly + lz * lz - fz * fz;
      if (fz > -.05 && side < .55) { const s = (fz + .05) * .45; x -= f.x * s; y -= f.y * s; z -= f.z * s; }
      const fl = (this.floorAt ? this.floorAt(x, z) : 0) + .022; if (y < fl) { y = fl; if (last) { o[a] += (x - o[a]) * .5; o[a + 2] += (z - o[a + 2]) * .5; } }
      p[a] = x; p[a + 1] = y; p[a + 2] = z;
    }
  }
  // smooth surface through the simulated points
  skin() {
    const { p, W, H, nrm } = this, P = this.pa.array, N = this.na.array, C = (i, j) => (j * NX + i) * 3;
    for (let j = 0; j < H; j++) {
      const r = j >> 1, hj = j & 1, r0 = max(0, r - 1), r1 = min(NY - 1, r + 1), r2 = min(NY - 1, r + 2);
      for (let i = 0; i < W; i += 2) { const c = i >> 1, k = (j * W + i) * 3; if (!hj) { const a = C(c, r); P[k] = p[a]; P[k + 1] = p[a + 1]; P[k + 2] = p[a + 2]; } else { const a = C(c, r0), b = C(c, r), d = C(c, r1), e = C(c, r2); for (let q = 0; q < 3; q++) P[k + q] = (9 * (p[b + q] + p[d + q]) - p[a + q] - p[e + q]) / 16; } }
      for (let i = 1; i < W; i += 2) { const k = (j * W + i) * 3, a = i > 2 ? k - 9 : k - 3, e = i < W - 2 ? k + 9 : k + 3; for (let q = 0; q < 3; q++) P[k + q] = (9 * (P[k - 3 + q] + P[k + 3 + q]) - P[a + q] - P[e + q]) / 16; }
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 3, l = i ? k - 3 : k, r = i < W - 1 ? k + 3 : k, u = j ? k - W * 3 : k, d = j < H - 1 ? k + W * 3 : k;
      const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[d] - P[u], by = P[d + 1] - P[u + 1], bz = P[d + 2] - P[u + 2];
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, s = 1 / (sqrt(nx * nx + ny * ny + nz * nz) || 1); N[k] = nx * s; N[k + 1] = ny * s; N[k + 2] = nz * s;
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = C(i, j), k = (j * 2 * W + i * 2) * 3; nrm[a] = N[k]; nrm[a + 1] = N[k + 1]; nrm[a + 2] = N[k + 2]; }
    for (let i = 0, k = 0, f = this.puff; i < f.length; i++, k += 3) { P[k] += N[k] * f[i]; P[k + 1] += N[k + 1] * f[i]; P[k + 2] += N[k + 2] * f[i]; }
    this.pa.needsUpdate = this.na.needsUpdate = true;
  }
}

// red thread, still in the needle: writes every cut into the air
export class Thread {
  constructor({ anchor }) {
    const n = this.n = 18; this.seg = .058; this.anchor = anchor; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.a0 = new THREE.Vector3(); this.a1 = new THREE.Vector3(); this.fresh = true; this.acc = 0; this.floorAt = null;
    const R = this.R = (n - 1) * 3 + 1, S = this.S = 5, g = new THREE.BufferGeometry(), idx = []; for (let j = 0; j < R - 1; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + (i + 1) % S; idx.push(a, b, a + S, b, b + S, a + S); }
    this.pa = new THREE.BufferAttribute(new Float32Array(R * S * 3), 3).setUsage(THREE.DynamicDrawUsage); this.na = new THREE.BufferAttribute(new Float32Array(R * S * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pa); g.setAttribute('normal', this.na); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb01214, roughness: .75, emissive: 0x5a0505, emissiveIntensity: .8 })); this.mesh.name = 'thread'; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.matrixAutoUpdate = false; this.mesh.matrixWorldAutoUpdate = false;
  }
  reset() { this.fresh = true; }
  update(dt, time, first) {
    const { p, o, n, seg, a0, a1 } = this; a0.copy(a1); this.anchor.getWorldPosition(a1);
    if (this.fresh || first || a0.distanceToSquared(a1) > 9) { a0.copy(a1); for (let i = 0; i < n; i++) { p[i * 3] = o[i * 3] = a1.x; p[i * 3 + 1] = o[i * 3 + 1] = a1.y - i * seg; p[i * 3 + 2] = o[i * 3 + 2] = a1.z; } this.fresh = false; }
    this.acc += dt;
    if (this.acc > .003) {
      const T = min(.05, this.acc), m = max(1, ceil(T / .009)), h = T / m; this.acc = 0;
      for (let s = 1; s <= m; s++) {
        const k = s / m; p[0] = mix(a0.x, a1.x, k); p[1] = mix(a0.y, a1.y, k); p[2] = mix(a0.z, a1.z, k);
        const f = Math.exp(-2.6 * h);
        for (let i = 1; i < n; i++) { const a = i * 3, w = .012 * sin(time * 3.1 + i * .5); for (let c = 0; c < 3; c++) { let vv = (p[a + c] - o[a + c]) * f; vv = clamp(vv, -.2, .2); o[a + c] = p[a + c]; p[a + c] += vv + (c === 1 ? -5.2 * h * h : w * h * .6); } }
        for (let it = 0; it < 6; it++) for (let i = 1; i < n; i++) {
          const b = i * 3, a = b - 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-5; if (l < seg) continue;
          const e = (l - seg) / l, g = i === 1 ? 1 : .5; if (i > 1) { p[a] += dx * e * .5; p[a + 1] += dy * e * .5; p[a + 2] += dz * e * .5; } p[b] -= dx * e * g; p[b + 1] -= dy * e * g; p[b + 2] -= dz * e * g;
        }
        for (let i = 1; i < n; i++) { const a = i * 3, fl = (this.floorAt ? this.floorAt(p[a], p[a + 2]) : 0) + .015; if (p[a + 1] < fl) { p[a + 1] = fl; o[a] += (p[a] - o[a]) * .4; o[a + 2] += (p[a + 2] - o[a + 2]) * .4; } }
      }
    } else { p[0] = a1.x; p[1] = a1.y; p[2] = a1.z; }
    this.skin();
  }
  skin() {
    const { p, n, R, S } = this, P = this.pa.array, N = this.na.array; let ux = 1, uy = .2, uz = .1;
    const at = (i, c) => p[clamp(i, 0, n - 1) * 3 + c], q = [0, 0, 0], t = [0, 0, 0];
    for (let j = 0; j < R; j++) {
      const i = min(n - 2, (j / 3) | 0), f = j / 3 - i, f2 = f * f, f3 = f2 * f;
      for (let c = 0; c < 3; c++) { const a = at(i - 1, c), b = at(i, c), d = at(i + 1, c), e = at(i + 2, c), m0 = (d - a) / 2, m1 = (e - b) / 2; q[c] = (2 * f3 - 3 * f2 + 1) * b + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * d + (f3 - f2) * m1; t[c] = (6 * f2 - 6 * f) * b + (3 * f2 - 4 * f + 1) * m0 + (6 * f - 6 * f2) * d + (3 * f2 - 2 * f) * m1; }
      let l = 1 / (sqrt(t[0] ** 2 + t[1] ** 2 + t[2] ** 2) || 1); t[0] *= l; t[1] *= l; t[2] *= l;
      const dd = ux * t[0] + uy * t[1] + uz * t[2]; ux -= t[0] * dd; uy -= t[1] * dd; uz -= t[2] * dd; l = 1 / (sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= l; uy *= l; uz *= l;
      const vx = t[1] * uz - t[2] * uy, vy = t[2] * ux - t[0] * uz, vz = t[0] * uy - t[1] * ux, r = .0062 * (1 - .35 * j / R);
      for (let s = 0; s < S; s++) { const a = s / S * PI * 2, ca = cos(a), sa = sin(a), k = (j * S + s) * 3, nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa; P[k] = q[0] + nx * r; P[k + 1] = q[1] + ny * r; P[k + 2] = q[2] + nz * r; N[k] = nx; N[k + 1] = ny; N[k + 2] = nz; }
    }
    this.pa.needsUpdate = this.na.needsUpdate = true;
  }
}
