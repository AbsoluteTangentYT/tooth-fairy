// Her hair. A few dozen simulated guides (Strands) are written into a small texture; the graphics card hangs everything
// that is drawn on them: soft cards for the mass and thousands of single hairs, each somewhere between two guides.
import * as THREE from 'three';
import { mulberry } from '../../core/math.js';
import { Strands } from './cloth.js';

const ROWS = 21, CARDS = 7, THREADS = 46;
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3(), vg = new THREE.Vector3(), vh = new THREE.Vector3(), vi = new THREE.Vector3();
const inv = new THREE.Matrix4(), size = new THREE.Vector2();

export const hairUniforms = { uGuide: { value: null }, uHigh: { value: 1080 } };

// position: x across -1..1, y along 0..1, z 1 for a single hair. hairA: guide, its neighbour, how far between them, seed.
// hairB: place in the lock (sideways, outwards), length, half width.
export const HAIR_HEAD = /* glsl */`
  attribute vec4 hairA, hairB; uniform highp sampler2D uGuide; uniform float uHigh;
  varying vec3 vHairT; varying vec4 vHair; // along, seed, how far outside in the lock, lock
  void guide(float g, float f, out vec4 p, out vec3 t, out vec3 s) {
    float n = ${ROWS - 1}., i = min(floor(f * n), n - 1.), k = f * n - i; int y = int(g + .5) * 2, x = int(i);
    vec4 a = texelFetch(uGuide, ivec2(x, y), 0), b = texelFetch(uGuide, ivec2(x + 1, y), 0);
    p = mix(a, b, k); t = b.xyz - a.xyz;
    s = mix(texelFetch(uGuide, ivec2(x, y + 1), 0).xyz, texelFetch(uGuide, ivec2(x + 1, y + 1), 0).xyz, k);
  }
  vec3 hairN, hairP;
  void hairGrow(vec3 eye) {
    float f = position.y * hairB.z, sd = hairA.w, k = mix(hairA.z, step(.5, hairA.z), smoothstep(.2, 1., f) * .6);
    vec4 pa, pb; vec3 ta, tb, sa, sb;
    guide(hairA.x, f, pa, ta, sa); guide(hairA.y, f, pb, tb, sb);
    vec4 p = mix(pa, pb, k); vec3 T = normalize(mix(ta, tb, k) + vec3(0., -1e-5, 0.)), S = normalize(mix(sa, sb, k) + 1e-5), N = normalize(cross(S, T));
    float W = p.w, fly = step(.92, sd) * position.z, w1 = f * (7. + mod(hairA.x, 3.)) + hairA.x * 2.1, w2 = f * (10. + sd * 7.) + sd * 40.;
    float ox = hairB.x * (1. + fly * f * 1.7) + sin(w1) * .55 * f + sin(w2) * (.12 + .3 * fly) * f;
    float oz = hairB.y * (1. + fly * f) + cos(w1 * .9) * .4 * f + cos(w2 * 1.3) * .1 * f + fly * f * .5;
    vec3 P = p.xyz + (S * ox + N * oz) * W;
    vec3 across = S; float hw = hairB.w * min(1., .5 + position.y * 5.) * (1. - .45 * position.y * position.y);
    if (position.z > .5) {
      float d = distance(eye, P), px = 1.1 * d / (projectionMatrix[1][1] * uHigh);
      across = normalize(cross(T, eye - P)); hw = max(hairB.w * (1. - .7 * pow(position.y, 4.)), px);
      if (fract(sd * 57.3) > clamp(hairB.w / px * 1.7, .4, 1.)) hw = 0.; // far away fewer, never thinner than the picture can show
    } else P += N * (1. - abs(position.x)) * hw * .35;
    if (W < 1e-4) hw = 0.;
    hairP = P + across * position.x * hw;
    hairN = normalize(N + S * (ox * .75 + position.x * .35));
    vHairT = T; vHair = vec4(f, sd, clamp(hairB.y * .5 + .5, 0., 1.), hairA.x);
  }
`;

// Two shifted highlights along the hair, and the moon that comes through from behind.
// Wants hT: along the hair, in view space, streak: light and dark hairs, hDeep: how open it lies.
export const HAIR_LIGHT = /* glsl */`
    vec3 hLit = vec3(0.); float hj = streak - .5;
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 hL = directionalLights[i].direction, hH = normalize(hL + viewN);
      float s1 = dot(normalize(hT + normal * (.10 + hj * .35)), hH), s2 = dot(normalize(hT - normal * (.16 - hj * .5)), hH), face = smoothstep(-.3, .55, dot(normal, hL));
      hLit += min(directionalLights[i].color, vec3(2.5)) * (face * (pow(max(0., 1. - s1 * s1), 60.) * .13 + pow(max(0., 1. - s2 * s2), 9.) * .075 * diffuseColor.rgb)
        + pow(max(0., dot(-viewN, hL)), 5.) * .22 * diffuseColor.rgb);
    }
    #endif
    totalEmissiveRadiance += hLit * hDeep * (1. - max(dk.y, dk.z) * .85);`;

export class Hair extends Strands {
  constructor(rig, list, material, opts) {
    super(rig, list, material, opts);
    this.part = 0; this.open = 0; // 0: kept off her face, 1: two curtains that frame the maw
  }

  buildMesh(material) {
    const L = this.list, rnd = mulberry(77);
    this.data = new Float32Array(ROWS * L.length * 2 * 4);
    this.tex = new THREE.DataTexture(this.data, ROWS, L.length * 2, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    hairUniforms.uGuide.value = this.tex;
    const grow = (each, across, thread) => {
      const at = [], uv = [], A = [], B = [], idx = [];
      L.forEach((s, a) => {
        const mate = !s.loose && L[a + 1] && L[a + 1].ring === s.ring ? a + 1 : a;
        for (let j = 0; j < each; j++) {
          const seed = rnd(), k0 = at.length / 3, ang = rnd() * 6.283, r = Math.sqrt(rnd());
          const mix = thread ? rnd() : (j + rnd() * 0.6) / each;
          const deep = !thread && j < 2; // two wide dark cards underneath
          const b = thread ? [Math.cos(ang) * r * 1.05, Math.sin(ang) * r * 0.6 + 0.3, 0.72 + rnd() * 0.28, 0.0016 + rnd() ** 2 * 0.0032]
            : [(j / (each - 1) - 0.5) * 1.3, deep ? -0.7 : (rnd() - 0.4) * 0.9, 0.84 + rnd() * 0.16, s.width * (deep ? 0.42 : 0.17 + rnd() * 0.17)];
          const u0 = thread ? 0.3 + rnd() * 0.4 : 0, flip = rnd() < 0.5;
          for (let i = 0; i < ROWS; i++) for (let c = 0; c < across; c++) {
            const x = (c / (across - 1)) * 2 - 1, k = k0 + i * across + c;
            at.push(x, i / (ROWS - 1), thread ? 1 : 0); A.push(a, mate, mate === a ? 0 : mix, seed); B.push(...b);
            uv.push(thread ? u0 : flip ? 0.5 - x * 0.5 : 0.5 + x * 0.5, 1 - (i / (ROWS - 1)) * (thread ? 0.5 : 1));
            if (i < ROWS - 1 && c < across - 1) idx.push(k, k + across, k + 1, k + 1, k + across, k + across + 1);
          }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('hairA', new THREE.Float32BufferAttribute(A, 4));
      g.setAttribute('hairB', new THREE.Float32BufferAttribute(B, 4));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, material);
      m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true;
      return m;
    };
    this.mesh = grow(CARDS, 3, false);
    const threads = grow(THREADS, 2, true);
    threads.onBeforeRender = this.mesh.onBeforeRender = (r) => { hairUniforms.uHigh.value = r.getRenderTarget()?.height || r.getDrawingBufferSize(size).y; };
    this.mesh.add(threads);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map, alphaTest: 0.4, side: THREE.DoubleSide });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, hairUniforms);
      s.vertexShader = HAIR_HEAD + s.vertexShader.replace('#include <begin_vertex>', 'hairGrow(cameraPosition); vec3 transformed = hairP;');
    };
    this.mesh.customDepthMaterial = depth;
    this.geometry = this.mesh.geometry;
  }

  update(dt, time, eye) {
    this.part += (this.open - this.part) * (1 - Math.exp(-3 * dt));
    super.update(dt, time, eye);
    this.tex.needsUpdate = true;
  }

  // nothing hangs before her face: locks slide off to the sides, further once the mouth is there
  across() {
    const { p, nodes, list, part } = this, M = this.rig.joints.head.matrixWorld;
    inv.copy(M).invert();
    const bow = Math.min(1, Math.max(0, (0.88 - M.elements[5]) / 0.35)); // her head hangs: the lengths stay beside it
    const wide = 0.33 + 0.14 * Math.max(part, bow * 0.7), low = -0.3 - 0.15 * Math.max(part, bow), back = 0.07 - 0.13 * part;
    list.forEach((s, a) => {
      if (s.loose) return;
      for (let i = 1; i < nodes; i++) {
        const k = (a * nodes + i) * 3;
        va.fromArray(p, k).applyMatrix4(inv);
        if (va.z < back || va.y < low || va.y > 0.95 || Math.abs(va.x) > wide) continue;
        const side = Math.abs(va.x) > 0.04 ? Math.sign(va.x) : Math.sign(s.at[0]) || 1, soft = Math.min(1, (va.y - low) / 0.12);
        va.x += (side * wide - va.x) * 0.6 * soft; va.z += (back - va.z) * 0.25 * soft;
        va.applyMatrix4(M).toArray(p, k);
      }
    });
  }

  // guides -> texture: where, how wide, and which way is sideways
  skin(eye) {
    const { data, list } = this, f = (this.nodes - 1) / (ROWS - 1);
    list.forEach((s, a) => {
      const o = a * 2 * ROWS * 4, q = o + ROWS * 4;
      if (s.loose && s.gone) { if (!s.empty) { s.empty = true; data.fill(0, o, o + ROWS * 8); } return; }
      s.empty = false;
      const wide = s.face ? vd.set(...s.face).transformDirection(this.rig.joints[s.joint].matrixWorld) : null;
      this.sample(a, 0, vh); this.sample(a, f, vi);
      vg.copy(vh).multiplyScalar(2).sub(vi);
      for (let i = 0; i < ROWS; i++) {
        va.subVectors(vi, vg).normalize();
        vb.subVectors(eye, vh).normalize();
        if (wide) vb.lerp(wide, 0.7).normalize();
        vc.crossVectors(va, vb).normalize();
        const t = i / (ROWS - 1), k = i * 4;
        data[o + k] = vh.x; data[o + k + 1] = vh.y; data[o + k + 2] = vh.z;
        data[o + k + 3] = s.width * 0.5 * Math.min(1, 0.6 + t * 3) * (1 - t * t * (s.taper ?? 0.5));
        data[q + k] = vc.x; data[q + k + 1] = vc.y; data[q + k + 2] = vc.z;
        vg.copy(vh); vh.copy(vi);
        if (i < ROWS - 2) this.sample(a, (i + 2) * f, vi); else vi.multiplyScalar(2).sub(vg);
      }
    });
  }
}
