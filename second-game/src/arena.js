// The place: a child's bed at night, seen from the height of a tooth.
// Linen dunes, a window like a cathedral, molars like standing stones, and a jaw that closes around the fight.
import * as THREE from 'three';
import { meshSDF, smin, smax, sdCapsule, sdEllipsoid, sdBox, sdSphere, noise3, fbm3, rng, clamp, mix, smoothstep } from './sdf.js';
import { NOISE, FLOOR, SLOPE, TILE, HEAP, SHARD, WEAVE, COIN, SKY_VERT, SKY_FRAG } from './arenaShaders.js';

const MOON_DIR = new THREE.Vector3(-0.1, 0.6, -0.79).normalize();
const FLOOR_R = 26;
const JAW_R = 24.7;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- fog: lies low, glows towards the moon
function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogPos;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogPos = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogPos;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    float fogD = length(vFogPos);
    vec3 fogDir = vFogPos / max(fogD, 1e-3);
    #ifdef FOG_EXP2
      float fogK = fogDir.y / 16.0;
      float fogOpt = (abs(fogK) < 1e-4 ? fogD : (1.0 - exp(-clamp(fogK * fogD, -20.0, 20.0))) / fogK) * exp(-clamp(cameraPosition.y, 0.0, 60.0) / 16.0);
      float fogFactor = 1.0 - exp(-fogDensity * max(fogOpt - 6.0, 0.0));
    #else
      float fogFactor = smoothstep(fogNear, fogFar, fogD);
    #endif
    float fogMoon = max(dot(fogDir, normalize(vec3(-0.13, 0.19, -1.0))), 0.0);
    vec3 fogCol = fogColor * (1.0 + 1.6 * pow(fogMoon, 3.0) + 3.2 * pow(fogMoon, 24.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogCol, fogFactor);
  #endif`;
}

// ---------------------------------------------------------------- textures drawn by the graphics card at load
// asking for a picture only starts its shader compiling (in the driver's own threads). flush() draws them all, in order
function makeBaker(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), jobs = [];
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const mips = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) };
  const compile = (what, rt) => { const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.compile(what, cam); renderer.setRenderTarget(old); };
  const queue = (body, rt, o) => {
    const mat = quad.material = new THREE.ShaderMaterial({
      ...o, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: NOISE + body,
    });
    compile(scene, rt);
    jobs.push(() => { quad.material = mat; renderer.setRenderTarget(rt); renderer.render(scene, cam); mat.dispose(); });
  };
  const bake = (size, body, wrap = true, uniforms = {}) => {
    const w = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, rt = new THREE.WebGLRenderTarget(size, size, { ...mips, wrapS: w, wrapT: w, colorSpace: THREE.NoColorSpace });
    queue(body, rt, { uniforms });
    return rt.texture;
  };
  /** expensive pictures: colour and height come out of one pass, the slope out of a cheap second one */
  bake.relief = (size, body, metres, noise) => {
    const rt = new THREE.WebGLRenderTarget(size, size, { ...mips, count: 2 }), [colour, height] = rt.textures;
    colour.colorSpace = THREE.SRGBColorSpace;
    Object.assign(height, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, anisotropy: 1 });
    queue(body, rt, { glslVersion: THREE.GLSL3, uniforms: { tT: { value: noise } } });
    const slope = bake(size, SLOPE, false, { tH: { value: height }, uMetres: { value: metres } });
    jobs.push(() => { // nobody needs the height any more: give its memory back
      const gl = renderer.getContext(), of = renderer.properties;
      renderer.setRenderTarget(null); gl.deleteTexture(of.get(height).__webglTexture); gl.deleteFramebuffer(of.get(rt).__webglFramebuffer);
    });
    return [colour, slope];
  };
  bake.warm = (what) => compile(what, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  bake.flush = () => { const old = renderer.getRenderTarget(); for (const j of jobs.splice(0)) j(); renderer.setRenderTarget(old); };
  return bake;
}

// ---------------------------------------------------------------- teeth, sculpted. y: crown top ~ +1, root tips ~ -1
const IVORY = [0.84, 0.8, 0.71], DENTINE = [0.5, 0.39, 0.27], ROT = [0.035, 0.022, 0.02];
function molarField(cavity) {
  return (x, y, z) => {
    let d = sdBox(x, y, z, 0, 0.4, 0, 0.56 - 0.1 * smoothstep(0.35, 0, y), 0.4, 0.5 - 0.08 * smoothstep(0.35, 0, y), 0.27);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1;
      d = smin(d, sdEllipsoid(x, y, z, sx * 0.29, 0.76, sz * 0.25, 0.25, 0.2 + 0.03 * i, 0.23), 0.12);
    }
    const g = Math.min(Math.abs(x + 0.05 * Math.sin(z * 8)), Math.abs(z + 0.05 * Math.sin(x * 7 + 1)));
    d = smax(d, 0.085 - Math.hypot(g, (y - 0.87) * 0.7), 0.1);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1;
      d = smin(d, sdCapsule(x, y, z, sx * 0.27, 0.12, sz * 0.24, sx * (0.4 + 0.05 * i), -1, sz * 0.4, 0.25, 0.09), 0.16);
    }
    if (cavity) d = smax(d, -(sdSphere(x, y, z, 0.42, 0.5, 0.42, 0.37) + 0.07 * noise3(x * 6, y * 6, z * 6)), 0.05);
    return d + 0.014 * noise3(x * 5, y * 5, z * 5);
  };
}
function molarColor(cavity) {
  return (x, y, z) => {
    const n = fbm3(x * 4, y * 4, z * 4, 3);
    let k = smoothstep(0.1, -0.35, y + n * 0.3), c = IVORY.map((v, i) => mix(v, DENTINE[i], k * 0.75));
    k = smoothstep(0.62, 0.95, y) * smoothstep(0.1, 0.0, Math.min(Math.abs(x + 0.05 * Math.sin(z * 8)), Math.abs(z + 0.05 * Math.sin(x * 7 + 1))));
    if (cavity) k = Math.max(k, smoothstep(0.5, 0.4, Math.hypot(x - 0.42, y - 0.5, z - 0.42) + n * 0.08));
    return c.map((v, i) => mix(v, ROT[i], k * 0.92) * (0.86 + 0.3 * n));
  };
}
const incisorField = (x, y, z) => {
  const top = 0.92 + 0.022 * Math.cos(x * 15) - 0.3 * x * x, w = 0.27 + 0.2 * smoothstep(-0.3, 0.75, y);
  let d = sdEllipsoid(x, 0, z - 0.05 * y, 0, 0, -0.03, w, 1, 0.3 - 0.21 * smoothstep(0, 0.95, y));
  d = smax(smax(d, y - top, 0.09), -0.1 - y, 0.2);
  d = smin(d, sdCapsule(x, y, z, 0, 0.1, 0, 0.03, -1, -0.04, 0.25, 0.08), 0.22);
  return d + 0.012 * noise3(x * 5 + 9, y * 5, z * 5);
};
const plainToothColor = (x, y, z) => {
  const n = fbm3(x * 4 + 5, y * 4, z * 4, 3), k = smoothstep(0.1, -0.3, y + n * 0.3);
  return IVORY.map((v, i) => mix(v, DENTINE[i], k * 0.7) * (0.9 + 0.3 * n));
};

export function createArena(G) {
  const { scene, renderer } = G;
  installFog();
  const T0 = performance.now(), lap = (n) => { if (G.query?.has('prof')) { renderer.getContext().finish(); console.log('[arena]', n, (performance.now() - T0).toFixed(0)); } };
  const bake = makeBaker(renderer);
  const rand = rng(77);
  const U = { uTime: { value: 0 }, uDawn: { value: 0 }, uRage: { value: 0 }, uWind: { value: 0 }, uMoonCol: { value: new THREE.Color(0.82, 0.9, 1.12) } };

  const tTile = bake(512, TILE), tWeave = bake(512, WEAVE), tHeap = bake(512, HEAP), tShard = bake(512, SHARD);
  const [tFloorA, tFloorB] = bake.relief(3072, FLOOR, 52, tTile);
  const [tCoinA, tCoinN] = bake.relief(512, COIN, 0, tTile);
  G.coinArt = { map: tCoinA, normal: tCoinN };

  // ---------------------------------------------------------------- sky
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { ...U, tN: { value: tTile } }, vertexShader: SKY_VERT, fragmentShader: NOISE + SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), skyMat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(dome.geometry, skyMat));
  const warmBox = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.4) }));
  for (let i = 0; i < 7; i++) {
    const m = warmBox.clone(), a = 0.5 + i * 0.86;
    m.position.set(Math.sin(a) * 30, 1.2, Math.cos(a) * 30);
    m.scale.setScalar(1.1);
    envScene.add(m);
  }
  const envFloor = new THREE.Mesh(new THREE.CircleGeometry(300, 32), new THREE.MeshBasicMaterial({ color: 0x141a2e }));
  envFloor.rotation.x = -Math.PI / 2; envFloor.position.y = -3;
  envScene.add(envFloor);
  bake.warm(envScene);
  let envRT = null;
  scene.environmentIntensity = 0.85;
  const refreshEnv = () => { const n = pmrem.fromScene(envScene, 0.015, 0.1, 900); scene.environment = n.texture; envRT?.dispose(); envRT = n; };

  lap('sky+env');
  // ---------------------------------------------------------------- light
  scene.fog = new THREE.FogExp2(0x1a2348, 0.0085);
  const moon = new THREE.DirectionalLight(0xbfd2ff, 3.6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 130 });
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 2.2;
  scene.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(0x8494c8, 0x2a2436, 0.85);
  const bounce = new THREE.DirectionalLight(0xd9c8e8, 1.0); // moonlight thrown back by the pillow
  bounce.position.set(8, 14, 30);
  scene.add(hemi, bounce);

  // ---------------------------------------------------------------- floor
  const glow = { value: [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector4(0, 0, 0, 0)) };
  const shock = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -99, 0)) }; // x, z, start time, strength
  const scars = { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 1, 0)) }; // x, z, radius, depth: where the floor is broken, until the fight starts again
  const scarBorn = { value: new Array(10).fill(-99) };
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, envMapIntensity: 0.6 });
  floorMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tFloorA: { value: tFloorA }, tFloorB: { value: tFloorB }, tTile: { value: tTile }, uGlow: glow, uShock: shock, uScar: scars, uScarBorn: scarBorn, tShard: { value: tShard }, uTime: U.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D tFloorA, tFloorB, tTile, tShard; uniform vec4 uGlow[8]; uniform vec4 uShock[4]; uniform vec4 uScar[10]; uniform float uScarBorn[10]; uniform float uTime; float heat; vec4 fA, fB, fD, fE; vec2 shockN, scarN; float shockL;`)
      .replace('#include <map_fragment>', `
        vec2 fuv = vW.xz / ${(FLOOR_R * 2).toFixed(1)} + 0.5;
        shockN = vec2(0.0); shockL = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 sd = vW.xz - uShock[i].xy; float sr = length(sd), age = uTime - uShock[i].z;
          float w = sr - age * 17.0, e = exp(-w * w * 1.6) * uShock[i].w * exp(-age * 2.6) * step(0.0, age);
          shockN += sd / max(sr, 0.1) * w * e * 1.5; shockL += e;
        }
        fuv += shockN * 0.0016;
        fA = texture2D(tFloorA, fuv); fB = texture2D(tFloorB, fuv);
        fD = texture2D(tTile, vW.xz * 0.61); fE = texture2D(tTile, vW.xz * 0.083 + 0.3);
        vec2 gx = dFdx(vW.xz), gy = dFdy(vW.xz); float scar = 0.0; scarN = vec2(0.0); heat = 0.0;
        for (int i = 0; i < 10; i++) {
          float k = uScar[i].w * (1.0 - smoothstep(0.1, 1.0, length(vW.xz - uScar[i].xy) / uScar[i].z + (fE.r - 0.5) * 0.5 + (fD.r - 0.5) * 0.3));
          scar = max(scar, k); heat = max(heat, k * exp(-0.75 * max(uTime - uScarBorn[i], 0.0)));
        }
        if (scar > 0.01) { // slabs far out, shards further in, and a few pieces gone for good
          vec2 jig = (fD.zw - 0.5) * 0.012; vec4 sa = textureGrad(tShard, vW.xz * 0.15 + jig, gx * 0.15, gy * 0.15), sb = textureGrad(tShard, vW.zx * 0.38 + 0.3 + jig, gx.yx * 0.38, gy.yx * 0.38);
          float on = smoothstep(0.02, 0.15, scar), near = smoothstep(0.42, 0.62, scar + (sa.a - 0.5) * 0.35), gone = step(0.87, sb.a) * near;
          float gap = max(smoothstep(0.03 + 0.07 * scar, 0.01, sa.r) * on, smoothstep(0.03 + 0.09 * scar, 0.01, sb.r) * near);
          scarN = ((sa.yz - 0.5) * 0.34 * on + (sb.yz - 0.5) * 0.62 * near) * (1.0 - gone);
          fA.rgb = mix(fA.rgb * (1.0 - 0.45 * near * fract(sb.a * 7.0)) * (1.0 - 0.8 * gone), vec3(0.008, 0.008, 0.014), gap * 0.92);
          fA.a = mix(fA.a, 0.95, max(gap, gone)); fB.z *= 1.0 - 0.75 * max(gap, gone * 0.8); fB.a *= 1.0 - max(gap, gone); heat *= gap;
        }
        diffuseColor.rgb = fA.rgb * (0.62 + 0.76 * fD.r) * (0.62 + 0.6 * fE.r) * 0.86;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(fA.a * (0.72 + 0.7 * fD.r) - 0.24 * smoothstep(0.5, 0.7, fE.r), 0.24, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fB.a;')
      .replace('#include <normal_fragment_maps>', `
        vec2 fn = (fB.xy - 0.5) * 1.7 + (fD.zw - 0.5) * 0.2 * (1.0 - fB.a * 0.6) + shockN * 0.5 + scarN;
        normal = normalize((viewMatrix * vec4(normalize(vec3(fn.x, 1.0, fn.y)), 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `
        float warm = 0.0;
        for (int i = 0; i < 8; i++) { vec2 gd = vW.xz - uGlow[i].xy; warm += uGlow[i].z / (1.0 + dot(gd, gd) * uGlow[i].w); }
        totalEmissiveRadiance += fA.rgb * vec3(1.0, 0.46, 0.15) * warm * fB.z + vec3(0.35, 0.5, 0.8) * shockL * 0.05 + vec3(0.16, 1.0, 0.72) * heat * heat * 3.0;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= fB.z; reflectedLight.indirectSpecular *= fB.z; reflectedLight.directDiffuse *= 0.4 + 0.6 * fB.z;');
  };
  const floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R, 96), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------------------------------------------------------------- where the standing stones are. angle 0 = the pillow (+Z), PI = the window (-Z)
  const stones = [];
  for (const [a, r, s, tilt, kind] of [
    [0.36, 33, 5.1, 0.05, 'plain'], [0.8, 31.5, 4.6, -0.08, 'cavity'], [1.22, 32, 5.0, 0.04, 'gold'], [1.66, 31, 4.3, 0.1, 'plain'], [2.1, 32, 5.2, -0.05, 'plain'], [2.62, 31.5, 5.6, 0.06, 'cavity'],
    [-0.4, 32, 4.7, 0.09, 'gold'], [-0.86, 32.5, 5.3, -0.04, 'plain'], [-1.27, 31, 4.5, 0.06, 'plain'], [-1.7, 32, 5.2, 0.03, 'cavity'], [-2.14, 31.5, 4.6, -0.1, 'plain'], [-2.6, 31.5, 5.8, 0.04, 'gold'],
  ]) stones.push({ a, r, s, tilt, kind, x: Math.sin(a) * r, z: Math.cos(a) * r });

  // coins lie in drifts against the stones
  const heaps = stones.flatMap((t, i) => {
    const out = [];
    for (let k = 0; k < 2; k++) {
      const a = t.a + (k ? 0.17 : -0.12) + (rand() - 0.5) * 0.08, r = 28.3 + rand() * 1.4;
      if (Math.abs(Math.abs(a) - Math.PI) < 0.24 || Math.abs(a) < 0.12) continue;
      out.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, r: 1.9 + rand() * 1.5, h: 0.9 + rand() * 1.5 });
    }
    return out;
  });
  const heapAt = (x, z) => { let h = 0; for (const p of heaps) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (d < 1.6) h = Math.max(h, p.h * Math.pow(Math.max(0, 1 - d / 1.6), 1.25)); } return h; };
  const linenAt = (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(x, z), gate = smoothstep(0.75, 0.2, Math.PI - Math.abs(a));
    const wx = x + 16 * noise3(x * 0.018, 3.1, z * 0.018), wz = z + 16 * noise3(x * 0.018, 9.7, z * 0.018);
    const ridge = (f, o) => { const n = 1 - Math.abs(noise3(wx * f + o, 1.7, wz * f)); return n * n * n; };
    const far = smoothstep(29, 95, r), fold = ridge(0.026, 5) * 13 + ridge(0.06, 21) * 4.6 * smoothstep(120, 50, r);
    let h = far * (fold + 3.5 + smoothstep(90, 230, r) * 24) * mix(1, 0.3, gate);
    h += smoothstep(26, 33, r) * (ridge(0.16, 40) * 1.0 + 0.15 * noise3(x * 0.8, 0, z * 0.8)) - 0.12;
    return h;
  };
  {
    const A = 256, R = 84, pos = [], coin = [], ind = [];
    for (let j = 0; j <= R; j++) {
      const t = j / R, r = 25.4 + 9 * t + 215 * t * t * t;
      for (let i = 0; i <= A; i++) {
        const a = i / A * TAU, x = Math.sin(a) * r, z = Math.cos(a) * r, hp = heapAt(x, z);
        pos.push(x, linenAt(x, z) + hp, z);
        coin.push(smoothstep(0.03, 0.25, hp));
        if (i < A && j < R) { const o = i + j * (A + 1); ind.push(o, o + A + 1, o + 1, o + 1, o + A + 1, o + A + 2); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aCoin', new THREE.Float32BufferAttribute(coin, 1));
    geo.setIndex(ind);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x9ba1b8, roughness: 0.95, metalness: 0, envMapIntensity: 0.45 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tWeave: { value: tWeave }, tTile: { value: tTile }, tHeap: { value: tHeap } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCoin; varying float vCoin; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vCoin = aCoin;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCoin; varying vec3 vW; uniform sampler2D tWeave, tTile, tHeap; vec4 wv, wt, hp;')
        .replace('#include <map_fragment>', `
          wv = texture2D(tWeave, vW.xz * 0.21); wt = texture2D(tTile, vW.xz * 0.05);
          hp = texture2D(tHeap, vW.xz * 0.52);
          float wk = smoothstep(0.40, 0.46, vCoin + (hp.b - 0.5) * 0.7);
          float wfar = exp(-length(vFogPos) * 0.012);
          diffuseColor.rgb *= mix(1.0, 0.62 + 0.5 * wv.b, wfar) * (0.72 + 0.56 * wt.r);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.53, 0.60) * (0.25 + hp.b) * hp.a, wk);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.36, wk);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.62 * wk;')
        .replace('#include <normal_fragment_maps>', `
          vec2 wn = mix((wv.xy - 0.5) * 0.9 * wfar, (hp.xy - 0.5) * 1.7, wk) + (wt.zw - 0.5) * 0.35;
          normal = normalize(normal + (viewMatrix * vec4(wn.x, 0.0, wn.y, 0.0)).xyz);`);
    };
    const linen = new THREE.Mesh(geo, mat);
    linen.receiveShadow = true;
    scene.add(linen);
  }

  lap('linen');
  // ---------------------------------------------------------------- enamel
  const enamel = (o = {}, crackle = 0.04) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0, envMapIntensity: 0.9, ...o });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tTile: { value: tTile }, uCrack: { value: crackle } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vO = position; vON = normal;
        #ifdef USE_INSTANCING
          vO += vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z) * 0.37;
        #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON; uniform sampler2D tTile; uniform float uCrack; vec4 tr;')
        .replace('#include <map_fragment>', `
          vec3 tb = pow(abs(normalize(vON)), vec3(4.0)); tb /= tb.x + tb.y + tb.z;
          tr = texture2D(tTile, vO.zy * 0.55) * tb.x + texture2D(tTile, vO.xz * 0.55) * tb.y + texture2D(tTile, vO.xy * 0.55) * tb.z;
          float crack = smoothstep(0.045, 0.0, tr.g) * smoothstep(0.52, 0.74, tr.r + uCrack);
          diffuseColor.rgb *= (0.72 + 0.62 * tr.r) * mix(vec3(1.0), vec3(0.26, 0.18, 0.14), crack * 0.8);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * (0.5 + tr.r), 0.1, 1.0);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4((tr.z - 0.5), (tr.w - 0.5), (tr.z - tr.w), 0.0)).xyz * 0.32);')
        // light bleeds through the thin edges of a tooth
        .replace('#include <emissivemap_fragment>', 'float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.42, 0.55, 0.95) * edge * edge * 0.55;');
    };
    return mat;
  };
  /** nothing at the rim may stand between the camera and the fight. ring: a whole tooth of the jaw goes, else whatever part is near */
  const dissolve = (mat, ring) => {
    const inner = mat.onBeforeCompile;
    mat.onBeforeCompile = (s) => {
      inner.call(mat, s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSee;').replace('#include <fog_vertex>', `#include <fog_vertex>
        ${ring ? `float out1 = length(cameraPosition.xz) - ${JAW_R.toFixed(1)}, near1 = max(out1, 0.0) + 2.6, dT = distance(instanceMatrix[3].xz, cameraPosition.xz);
        vSee = mix(smoothstep(0.9, 1.5, dT), smoothstep(near1 + 0.4, near1 * 1.12 + 1.3, dT), smoothstep(-1.6, -0.4, out1));`
        : 'vSee = smoothstep(1.2, 3.8, distance((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz, cameraPosition));'}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSee;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vSee < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
    };
    mat.customProgramCacheKey = () => 'dissolve' + !!ring + inner.toString();
    return mat;
  };
  const B = [[-0.95, -1.2, -0.9], [0.95, 1.12, 0.9]];
  const molarGeo = meshSDF(molarField(false), ...B, 0.062, { color: molarColor(false), ao: 0.3, aoAmount: 1.1 });
  const cavityGeo = meshSDF(molarField(true), ...B, 0.055, { color: molarColor(true), ao: 0.34, aoAmount: 1.2 });
  const mf = molarField(false);
  const goldGeo = meshSDF((x, y, z) => smax(mf(x, y, z) - 0.022, 0.42 + 0.05 * Math.sin(Math.atan2(x, z) * 4) - y, 0.03), ...B, 0.065, { color: () => [1, 1, 1], ao: 0.25, aoAmount: 1.1 });
  const enamelMat = dissolve(enamel());
  const goldMat = dissolve(enamel({ color: 0xffc061, metalness: 1, roughness: 0.4, envMapIntensity: 1.3 }));
  const dummy = new THREE.Object3D();
  const instanced = (geo, mat, list, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); if (o.q) dummy.quaternion.copy(o.q); else dummy.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); dummy.scale.set(o.sx ?? o.s, o.sy ?? o.s, o.sz ?? o.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); });
    m.castShadow = shadow; m.receiveShadow = true;
    m.computeBoundingSphere();
    scene.add(m);
    return m;
  };
  const placed = stones.map((t) => ({ x: t.x, z: t.z, y: t.s * 0.55, s: t.s, ry: t.a + Math.PI + (t.kind === 'cavity' ? -0.78 : (rand() - 0.5) * 0.7), rz: t.tilt, rx: (rand() - 0.5) * 0.12, kind: t.kind }));
  instanced(molarGeo, enamelMat, placed.filter((p) => p.kind !== 'cavity'), false);
  instanced(cavityGeo, enamelMat, placed.filter((p) => p.kind === 'cavity'), false);
  instanced(goldGeo, goldMat, placed.filter((p) => p.kind === 'gold'), false);
  // only the ones between us and the moon throw a shadow we can see, and a rougher twin does it for them
  instanced(meshSDF((x, y, z) => mf(x, y, z) + 0.05, ...B, 0.15), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), placed.filter((p) => p.z < -4)).receiveShadow = false;
  // lintels, and stones that fell long ago
  const incisorGeo = meshSDF(incisorField, [-0.62, -1.2, -0.45], [0.62, 1.05, 0.45], 0.075, { color: plainToothColor, ao: 0.25 });
  const lintel = (a, b) => {
    const p = stones[a], q = stones[b], along = new THREE.Vector3(q.x - p.x, (q.s - p.s) * 1.5, q.z - p.z), len = along.length(), up = new THREE.Vector3(0, 1, 0);
    along.normalize(); const side = new THREE.Vector3().crossVectors(along, up).normalize(); up.crossVectors(side, along);
    return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, y: (p.s + q.s) * 0.5 * 1.5 + 0.7, s: len * 0.56, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, up)) };
  };
  instanced(incisorGeo, enamelMat, [
    lintel(1, 2), lintel(8, 9),
    { x: 41, z: 22, y: 2.6, s: 5.4, rx: 1.2, ry: 0.6, rz: 0.5 }, { x: -43, z: 9, y: 2.9, s: 5.8, rx: 1.35, ry: 2.2, rz: 0.2 }, { x: -37, z: -32, y: 4.6, s: 5.6, rx: 0.25, ry: 0.8, rz: 0.3 },
    { x: 36, z: -40, y: 4.2, s: 6.2, rx: -0.2, ry: -0.4, rz: -0.35 }, { x: 58, z: -28, y: 9, s: 8, rx: 0.1, ry: 0.4, rz: 0.12 }, { x: -62, z: -20, y: 10, s: 8.6, rx: -0.1, ry: 1.0, rz: -0.14 },
  ], false);

  lap('stones');
  // ---------------------------------------------------------------- the jaw: milk teeth that close around the fight
  const loft = (rows, seg) => { // rows from the root up: height, half width, half depth, squareness, lean
    const pos = [], col = [], ind = [], n = rows.length, bent = (v, q) => Math.sign(v) * Math.pow(Math.abs(v), 2 / q);
    rows.forEach(([y, w, d, q, lean], j) => {
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * TAU, x = bent(Math.cos(a), q) * w, z = bent(Math.sin(a), q) * d + lean, tip = smoothstep(0.4, 0.9, y);
        pos.push(x, y + tip * (0.012 * Math.cos(x * 17) - 0.12 * x * x), z);
        const c = plainToothColor(x, y * 0.9 + 0.1, z), g = mix(0.42, 1, smoothstep(-0.02, 0.32, y));
        col.push(c[0] * g, c[1] * g * 0.97, c[2] * g * 0.93);
        if (i < seg && j < n - 1) { const o = i + j * (seg + 1); ind.push(o, o + seg + 1, o + 1, o + 1, o + seg + 1, o + seg + 2); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ind); g.computeVertexNormals();
    for (let j = 0, N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(); j < n; j++) { // no seam up the side
      const o = j * (seg + 1), e = o + seg;
      v.fromBufferAttribute(N, o).add(w.fromBufferAttribute(N, e)).normalize(); N.setXYZ(o, v.x, v.y, v.z); N.setXYZ(e, v.x, v.y, v.z);
    }
    return g;
  };
  const smallIncisorGeo = loft([[-0.35, 0.2, 0.2, 2, 0], [0, 0.34, 0.27, 2.2, 0], [0.12, 0.4, 0.29, 2.4, 0], [0.35, 0.45, 0.25, 2.7, 0.01], [0.6, 0.48, 0.18, 3, 0.03], [0.82, 0.48, 0.115, 3.2, 0.05], [0.92, 0.46, 0.085, 3, 0.055], [0.965, 0.4, 0.05, 2.6, 0.058], [0.975, 0.001, 0.001, 2, 0.06]], 16);
  const canineGeo = loft([[-0.35, 0.2, 0.2, 2, 0], [0, 0.34, 0.31, 2, 0], [0.18, 0.41, 0.36, 2, 0], [0.42, 0.4, 0.33, 2, 0.01], [0.68, 0.3, 0.25, 2, 0.03], [0.9, 0.18, 0.16, 2, 0.05], [1.06, 0.08, 0.08, 2, 0.06], [1.12, 0.001, 0.001, 2, 0.065]], 14);
  const jawMat = dissolve(enamel({ roughness: 0.34 }, -0.19), true);
  const jaw = [];
  const JAWS = 126;
  for (let i = 0; i < JAWS; i++) {
    const a = i / JAWS * TAU, k = i % 9 === 4 ? 1 : 0;
    jaw.push({ a, k, s: (k ? 1.34 : 1.16) * (0.92 + rand() * 0.2), tall: 1.32 + rand() * 0.22, lean: 0.1 + rand() * 0.14, ry: (rand() - 0.5) * 0.35, rz: (rand() - 0.5) * 0.12, y: 0, v: 0, up: 1, order: Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / Math.PI });
  }
  const jawMesh = [smallIncisorGeo, canineGeo].map((g, k) => {
    const m = new THREE.InstancedMesh(g, jawMat, jaw.filter((t) => t.k === k).length);
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    scene.add(m);
    return m;
  });
  { const n = [0, 0]; for (const t of jaw) t.i = n[t.k]++; }
  {
    const geo = new THREE.TorusGeometry(JAW_R + 0.12, 0.5, 9, 220), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, y), n = 1 + 0.12 * noise3(Math.sin(a) * 22, Math.cos(a) * 22, z * 2) + 0.1 * Math.cos(a * JAWS), r = Math.hypot(x, y) - JAW_R - 0.12;
      p.setXYZ(i, Math.sin(a) * (JAW_R + 0.12 + r * n), Math.cos(a) * (JAW_R + 0.12 + r * n), z * n * 0.8 + 0.02);
    }
    geo.rotateX(-Math.PI / 2); geo.computeVertexNormals();
    const gum = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x7a3247, roughness: 0.34, envMapIntensity: 0.9 }));
    gum.receiveShadow = true;
    scene.add(gum);
  }
  let jawTarget = 1, jawClock = 99, jawAwake = 2;
  const drawJaw = () => {
    for (const t of jaw) {
      const r = JAW_R + 0.1;
      dummy.position.set(Math.sin(t.a) * r, t.s * (0.02 + t.y), Math.cos(t.a) * r);
      dummy.rotation.set(-t.lean, t.a + t.ry, t.rz, 'YXZ');
      dummy.scale.set(t.s * 1.07, t.s * t.tall, t.s);
      dummy.updateMatrix();
      jawMesh[t.k].setMatrixAt(t.i, dummy.matrix);
    }
    jawMesh[0].instanceMatrix.needsUpdate = jawMesh[1].instanceMatrix.needsUpdate = true;
  };
  const setJaw = (up, instant) => {
    jawTarget = up; jawClock = instant ? 99 : 0; jawAwake = 3;
    if (instant) for (const t of jaw) { t.y = up ? 0 : -1.9; t.v = 0; t.up = up; }
    drawJaw();
  };

  lap('jaw');
  // ---------------------------------------------------------------- silver: drifts of small coins, and the child's own, as big as houses
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xcdd6e6, metalness: 1, roughness: 0.34, envMapIntensity: 1.5 });
  const coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.035, 8);
  const coins = [];
  for (const p of heaps) for (let i = 0; i < 66; i++) {
    const a = rand() * TAU, d = Math.sqrt(rand()) * p.r * 1.45, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    if (Math.hypot(x, z) < 25.4) continue;
    coins.push({ x, z, y: linenAt(x, z) + heapAt(x, z) + 0.02 + rand() * 0.05, s: 0.8 + rand() * 0.75, rx: (rand() - 0.5) * 1.5, ry: rand() * 6, rz: (rand() - 0.5) * 1.5 });
  }
  const coinMesh = instanced(coinGeo, coinMat, coins, false);
  const colossusMat = [
    new THREE.MeshStandardMaterial({ color: 0xb9c2d2, metalness: 1, roughness: 0.42, envMapIntensity: 1.2 }),
    new THREE.MeshStandardMaterial({ map: tCoinA, normalMap: tCoinN, normalScale: new THREE.Vector2(1.6, 1.6), metalness: 1, roughness: 0.46, envMapIntensity: 1.7, emissive: 0x4a5c9a, emissiveMap: tCoinA, emissiveIntensity: 0.22 }),
  ];
  colossusMat.push(colossusMat[1]);
  const colossusGeo = new THREE.CylinderGeometry(1, 1, 0.13, 96);
  for (const [x, z, y, s, rx, ry, rz] of [[44, -6, 5.6, 9.5, 1.36, -1.5, 0], [-50, -46, 9, 12, 1.25, 0.7, 0.1], [-46, 30, 5, 8, 0.7, 1.9, 0.35], [24, 52, 4.5, 8.5, 1.2, -2.7, 0.2], [78, -70, 15, 15, 1.35, -0.8, 0]]) {
    const m = new THREE.Mesh(colossusGeo, colossusMat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.scale.setScalar(s);
    scene.add(m);
  }

  // ---------------------------------------------------------------- the pillow, a mountain that leans over the arena
  {
    const N = 120, M = 60, pos = [], ind = [], uv = [];
    const at = (u, v) => {
      const f = (t) => 1 - Math.pow(Math.abs(t), 3.2), puff = Math.pow(Math.max(0, f(u) * f(v)), 0.42);
      const ear = Math.pow(Math.abs(u * v), 6), x = u * (118 + 16 * ear) * (1 - 0.06 * v * v);
      const crease = (1 - Math.abs(noise3(u * 6 + 3, v * 2.2, 7))), wr = fbm3(u * 5 + 4, v * 3.4, 2.5, 3) * 7 * (1.1 - puff * 0.8) + crease * crease * 4.5 * (1 - puff * 0.75);
      return [x, 32 + v * (31 + 7 * ear) + 5 * Math.cos(u * 2.2) + wr * 0.3 * puff, 92 + v * 13 - puff * 36 - wr * puff];
    };
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, v = j / M * 2 - 1;
      pos.push(...at(u, v));
      uv.push(u, v);
      if (i < N && j < M) { const o = i + j * (N + 1); ind.push(o, o + 1, o + N + 1, o + 1, o + N + 2, o + N + 1); }
    }
    const seam = [];
    for (let i = 0; i < 160; i++) { const t = i / 40, k = Math.floor(t), f = (t - k) * 2 - 1; seam.push(new THREE.Vector3(...(k === 0 ? at(f, -1) : k === 1 ? at(1, f) : k === 2 ? at(-f, 1) : at(-1, -f)))); }
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam, true), 420, 1.5, 7, true), new THREE.MeshStandardMaterial({ color: 0x5fa7a4, roughness: 0.7, envMapIntensity: 0.6 }));
    cord.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <map_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.78), smoothstep(0.42, 0.5, abs(fract(vC.x * 190.0 + vC.y) - 0.5) * 2.0));');
    };
    scene.add(cord);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(ind);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xa0a6bc, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.6 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tWeave: { value: tWeave }, tTile: { value: tTile } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = uv; vW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vP; varying vec3 vW; uniform sampler2D tWeave, tTile;`)
        .replace('#include <map_fragment>', `
          vec4 wt = texture2D(tTile, vW.xy * 0.018), wv = texture2D(tWeave, vW.xy * 0.11);
          diffuseColor.rgb *= (0.74 + 0.5 * wt.r) * (0.86 + 0.2 * wv.b);
          // the hem: two rows of stitches and a band of mint piping
          float hem = min(1.0 - abs(vP.x), (1.0 - abs(vP.y)) * 0.6);
          float st = smoothstep(0.004, 0.002, abs(hem - 0.06)) * step(0.35, fract((abs(vP.x) > abs(vP.y) * 0.9 ? vW.y : vW.x) * 0.45));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.3, 0.42), max(st, smoothstep(0.022, 0.016, hem) * 0.7));
          // little embroidered moons
          vec2 em = vec2(vW.x, vW.y) / 17.0; em.x += 0.5 * mod(floor(em.y), 2.0); vec2 ef = (fract(em) - 0.5) * 2.0;
          float moonS = max(length(ef) - 0.3, 0.27 - length(ef - vec2(0.15, 0.08)));
          float thread = 0.8 + 0.35 * sin((ef.x + ef.y) * 120.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.26, 0.5) * thread, smoothstep(0.012, -0.012, moonS) * 0.75);`);
    };
    const pillow = new THREE.Mesh(geo, mat);
    scene.add(pillow);
  }

  lap('pillow');
  // ---------------------------------------------------------------- candles
  const flames = [], candles = [], pools = [];
  const cluster = (x, z, n, spread, y0 = null) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, d = Math.sqrt(i / n) * spread, cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
      if (Math.hypot(cx, cz) < 25.5) continue;
      const h = 0.25 + rand() * 0.75 * (1 - d / spread * 0.6), w = 0.075 + rand() * 0.06, y = y0 ?? linenAt(cx, cz) + heapAt(cx, cz) - 0.03;
      candles.push({ x: cx, z: cz, y, sx: w, sy: h, sz: w });
      flames.push(cx, y + h + 0.13, cz, 0.8 + rand() * 0.5);
    }
    pools.push({ x, z, y: (y0 ?? linenAt(x, z)) + 1.1, n });
  };
  for (const [i, off, n] of [[0, 0.2, 13], [2, -0.16, 15], [4, 0.2, 13], [5, -0.18, 9], [7, 0.18, 15], [9, -0.17, 13], [10, 0.2, 11], [6, -0.16, 10]]) {
    const a = stones[i].a + off, r = 27.1;
    cluster(Math.sin(a) * r, Math.cos(a) * r, n, 1.25);
  }
  for (const q of placed.filter((o) => o.kind === 'cavity')) {
    const c = Math.cos(q.ry), n = Math.sin(q.ry);
    for (let i = 0; i < 7; i++) {
      const lx = (0.4 + 0.2 * Math.sin(i * 2.4)) * q.s, lz = (0.4 + 0.2 * Math.cos(i * 2.4)) * q.s, h = 0.3 + rand() * 0.5, x = q.x + lx * c + lz * n, z = q.z - lx * n + lz * c, y = q.y + 0.17 * q.s;
      candles.push({ x, z, y, sx: 0.12, sy: h, sz: 0.12 });
      flames.push(x, y + h + 0.16, z, 1.5 + rand() * 0.5);
    }
  }
  { // wax with drips
    const pts = [[0, 1], [0.72, 1], [0.95, 1.03], [1.05, 0.98], [1, 0.8], [1.12, 0.6], [1.02, 0.4], [1.2, 0.12], [1.7, 0.0]].map(([x, y]) => new THREE.Vector2(x, y));
    const geo = new THREE.LatheGeometry(pts.reverse(), 8);
    instanced(geo, dissolve(new THREE.MeshStandardMaterial({ color: 0xe8d6b8, roughness: 0.55, emissive: 0xff7a2a, emissiveIntensity: 0.16 })), candles, false);
  }
  const flameGeo = new THREE.InstancedBufferGeometry();
  flameGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  flameGeo.setIndex([0, 1, 2, 0, 2, 3]);
  flameGeo.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array(flames), 4));
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: `attribute vec4 aF; varying vec2 vQ; varying float vS; uniform float uTime, uWind;
      void main(){ vQ = position.xy; float t = uTime * 9.0 + aF.x * 7.0 + aF.z * 3.0; vS = 0.82 + 0.12 * sin(t) + 0.1 * sin(t * 2.7);
        vec4 mv = viewMatrix * vec4(aF.xyz, 1.0); vec2 q = position.xy * vec2(0.30, 0.42) * aF.w; float up = position.y * 0.5 + 0.5;
        q.x += up * up * (0.05 * sin(t * 0.7) + uWind * 0.32); q.y *= vS * (1.0 - 0.35 * abs(uWind)); mv.xy += q; vS *= smoothstep(1.2, 3.8, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vQ; varying float vS; uniform float uRage;
      void main(){ vec2 q = vQ; float y = q.y * 0.5 + 0.5, w = 0.30 * (1.0 - smoothstep(0.15, 0.85, y)) * smoothstep(0.02, 0.3, y) + 0.001;
        float core = smoothstep(1.0, 0.0, abs(q.x) / w) * step(abs(q.x), w), halo = exp(-dot(q * vec2(1.0, 0.8), q) * 5.0) - 0.006;
        vec3 warm = mix(vec3(1.0, 0.42, 0.12), vec3(0.3, 1.0, 0.8), uRage), c = warm * max(halo, 0.0) * 0.55 + mix(warm, vec3(1.0, 0.86, 0.6), 0.6) * core * 5.0;
        gl_FragColor = vec4(c * vS, 1.0); }`,
  });
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.frustumCulled = false;
  scene.add(flameMesh);
  pools.slice(0, 8).forEach((p, i) => glow.value[i].set(p.x * 0.97, p.z * 0.97, 5.5, 0.22));
  const candleLights = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a4a, 0, 17, 1.7); scene.add(l); return l; });

  // ---------------------------------------------------------------- down: feathers that lie about, and mind every step you take
  const FEATHERS = 380;
  const featherTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const x = c.getContext('2d'); x.lineCap = 'round';
    for (let i = 0; i < 260; i++) {
      const t = Math.random(), y = 122 - t * 112, w = Math.sin(Math.pow(t, 0.7) * Math.PI) * 29 + 1, s = i & 1 ? 1 : -1, v = 200 + Math.random() * 55 | 0;
      x.strokeStyle = `rgba(${v},${v},${Math.min(255, v + 10)},.8)`; x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(32, y); x.quadraticCurveTo(32 + s * w * 0.6, y - 3, 32 + s * w * (0.7 + Math.random() * 0.3), y - 13); x.stroke();
    }
    x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(32, 127); x.lineTo(32, 12); x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  const featherGeo = new THREE.PlaneGeometry(0.17, 0.36, 2, 4);
  { const p = featherGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, y * y * 1.1 - x * x * 3.2); } featherGeo.rotateX(-Math.PI / 2); featherGeo.computeVertexNormals(); }
  const featherMesh = new THREE.InstancedMesh(featherGeo, new THREE.MeshStandardMaterial({ map: featherTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x8fa4e0, emissiveIntensity: 0.12, emissiveMap: featherTex }), FEATHERS);
  featherMesh.frustumCulled = false;
  scene.add(featherMesh);
  const F = Array.from({ length: FEATHERS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, b: 0, c: 0, spin: 0, s: 1, awake: true, ph: 0 }));
  const layFeather = (f, sky) => {
    const a = rand() * TAU, r = Math.sqrt(rand()) * 24;
    f.x = Math.sin(a) * r; f.z = Math.cos(a) * r; f.y = sky ? 7 + rand() * 9 : 0.03;
    f.vx = f.vy = f.vz = 0; f.a = (rand() - 0.5) * 0.5; f.b = rand() * TAU; f.c = (rand() - 0.5) * 0.5; f.s = 0.65 + rand() * 0.9; f.ph = rand() * 9; f.spin = (rand() - 0.5) * 4; f.awake = true;
  };
  F.forEach((f) => layFeather(f, false));
  /** a push of air. dir may be null: then it blows outwards */
  function gust(pos, dir, strength = 6, radius = 4) {
    const px = pos.x, pz = pos.z, r2 = radius * radius;
    for (const f of F) {
      const dx = f.x - px, dz = f.z - pz, d2 = dx * dx + dz * dz;
      if (d2 > r2 || f.y > 4) continue;
      const d = Math.sqrt(d2) + 0.01, k = (1 - d / radius) * strength * (0.6 + 0.8 * Math.random());
      f.vx += (dir ? dir.x * 0.8 + dx / d * 0.45 : dx / d) * k; f.vz += (dir ? dir.z * 0.8 + dz / d * 0.45 : dz / d) * k;
      f.vy += k * (0.35 + 0.5 * Math.random()); f.spin = (Math.random() - 0.5) * 16; f.awake = true;
    }
  }
  function stepFeathers(dt, t) {
    const p = G.player, storm = mood.storm;
    if (p?.pos && p.vel) {
      const v = Math.hypot(p.vel.x, p.vel.z);
      if (v > 2.2) for (const f of F) {
        const dx = f.x - p.pos.x, dz = f.z - p.pos.z;
        if (f.y < 1 && dx * dx + dz * dz < 0.6) { f.vx += (p.vel.x * 0.5 + dx * 3) * dt * 9; f.vz += (p.vel.z * 0.5 + dz * 3) * dt * 9; f.vy += v * dt * 3.2; f.spin = (Math.random() - 0.5) * 8; f.awake = true; }
      }
    }
    let dirty = false;
    for (let i = 0; i < FEATHERS; i++) {
      const f = F[i];
      if (storm > 0 && !f.awake && Math.random() < dt * 0.045 * storm) layFeather(f, true);
      if (!f.awake) continue;
      dirty = true;
      const drag = Math.exp(-dt * 2.6), air = f.y > 0.05;
      f.vx *= drag; f.vz *= drag; f.vy = f.vy * drag - dt * 2.5;
      if (air) {
        const sway = Math.sin(t * 2.3 + f.ph);
        f.vx += dt * (sway * 1.5 + storm * (-f.z * 0.10)); f.vz += dt * (Math.cos(t * 1.9 + f.ph) * 1.3 + storm * (f.x * 0.10));
        f.a = sway * 0.7; f.c = Math.cos(t * 2.3 + f.ph) * 0.6; f.b += f.spin * dt; f.spin *= Math.exp(-dt * 0.7);
      }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      const r = Math.hypot(f.x, f.z);
      if (r > 24.2) { f.x *= 24.2 / r; f.z *= 24.2 / r; f.vx *= -0.3; f.vz *= -0.3; }
      if (f.y < 0.03) { f.y = 0.03; f.vy = 0; f.a *= 0.8; f.c *= 0.8; f.vx *= 0.8; f.vz *= 0.8; if (Math.abs(f.vx) + Math.abs(f.vz) < 0.05 && Math.abs(f.a) + Math.abs(f.c) < 0.16) f.awake = false; }
      dummy.position.set(f.x, f.y, f.z); dummy.rotation.set(f.a, f.b, f.c); dummy.scale.setScalar(f.s); dummy.updateMatrix();
      featherMesh.setMatrixAt(i, dummy.matrix);
    }
    if (dirty) featherMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- dust in the moonlight
  const motes = (() => {
    const n = 520, p = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) p[i] = rand();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uScale: { value: 1 } },
      vertexShader: `uniform float uTime, uWind, uScale; varying float vA;
        void main(){ vec3 b = vec3(26.0, 9.0, 26.0), c = vec3(cameraPosition.x, 4.2, cameraPosition.z);
          vec3 w = position * b + vec3(sin(uTime * 0.3 + position.z * 40.0) + uTime * 0.25, sin(uTime * 0.23 + position.x * 50.0) * 0.8 - uTime * 0.06, cos(uTime * 0.27 + position.y * 60.0));
          w = mod(w - c + b * 0.5, b) - b * 0.5 + c; vec4 mv = viewMatrix * vec4(w, 1.0); float d = -mv.z;
          vA = smoothstep(0.8, 2.5, d) * smoothstep(13.0, 7.0, d) * (0.35 + 0.65 * fract(position.x * 91.7)); gl_PointSize = clamp(uScale * (0.012 + 0.02 * fract(position.y * 77.0)) / max(d, 0.1), 1.0, 9.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; uniform vec3 uMoonCol; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uMoonCol * vA * 0.7 * smoothstep(1.0, 0.0, r), 1.0); }`,
    }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  })();

  // ---------------------------------------------------------------- mood: what the night does as she loses her temper, and what morning does after
  const C = (r, g, b) => new THREE.Color(r, g, b);
  const MOODS = {
    1: { fog: C(0.034, 0.047, 0.105), key: C(0.70, 0.82, 1.12), hemi: 0.85, dens: 0.0085, storm: 0, rage: 0, dawn: 0, inten: 3.6 },
    2: { fog: C(0.055, 0.036, 0.135), key: C(0.74, 0.80, 1.16), hemi: 0.74, dens: 0.0105, storm: 1, rage: 0.45, dawn: 0, inten: 3.8 },
    3: { fog: C(0.100, 0.026, 0.090), key: C(0.90, 0.84, 1.10), hemi: 0.66, dens: 0.0120, storm: 2.4, rage: 1, dawn: 0, inten: 4.2 },
    dawn: { fog: C(0.42, 0.24, 0.20), key: C(1.25, 0.84, 0.58), hemi: 1.5, dens: 0.0070, storm: 0.7, rage: 0, dawn: 1, inten: 4.2 },
  };
  const mood = { fog: MOODS[1].fog.clone(), key: MOODS[1].key.clone(), hemi: 0.85, dens: 0.0085, storm: 0, rage: 0, dawn: 0, inten: 3.6 };
  let target = MOODS[1], speed = 0.6, windKick = 0, envDue = 0, phaseNow = 1;
  function setPhase(p, instant) {
    if (!MOODS[p]) return;
    phaseNow = p; target = MOODS[p]; speed = p === 'dawn' ? 0.22 : 0.7;
    if (instant) { mood.fog.copy(target.fog); mood.key.copy(target.key); for (const k of ['hemi', 'dens', 'storm', 'rage', 'dawn', 'inten']) mood[k] = target[k]; }
    envDue = instant ? 0.01 : p === 'dawn' ? 5 : 2;
  }

  let shockI = 0;
  /** something heavy landed: the floor rings, down flies up, the jaw rattles */
  function impact(pos, r = 4, heavy = true) {
    const k = heavy ? 1 : 0.5;
    shock.value[shockI = (shockI + 1) % 4].set(pos.x, pos.z, U.uTime.value, k);
    gust(pos, null, 7 * k, r + 3.5);
    for (const t of jaw) { const d = Math.hypot(Math.sin(t.a) * JAW_R - pos.x, Math.cos(t.a) * JAW_R - pos.z); t.v += 5.5 * k * Math.exp(-d * 0.13) * (0.6 + 0.8 * Math.random()); }
    jawAwake = 2;
    windKick = Math.max(windKick, 0.7 * k);
  }

  let scarI = 0;
  /** the floor remembers. a second blow on the same spot digs deeper instead */
  function scarAt(pos, r) {
    const old = scars.value.find((q) => q.w > 0 && Math.hypot(q.x - pos.x, q.y - pos.z) < 1.3);
    if (old) { old.z = Math.min(6.5, Math.max(old.z, r) + 0.5); old.w = Math.min(1.3, old.w + 0.12); } else scars.value[scarI = (scarI + 1) % 10].set(pos.x, pos.z, r, 1);
    scarBorn.value[old ? scars.value.indexOf(old) : scarI] = U.uTime.value;
  }
  const mend = () => scars.value.forEach((q) => { q.w = 0; });

  G.on('boss:slam', (e) => { if (!e.pos) return; impact(e.pos, e.r || 4, e.heavy !== false); if (e.heavy) scarAt(e.pos, clamp(e.r || 3, 1.8, 4.6)); });
  G.on('boss:land', (e) => e.pos && impact(e.pos, 4, true));
  G.on('boss:swing', (e) => { if (e.pos) { gust(e.pos, null, e.heavy ? 3.4 : 2.2, 5.5); windKick = Math.max(windKick, 0.3); } });
  G.on('boss:gust', (e) => { if (e.pos) gust(e.pos, e.dir || null, 13, e.r || 14); windKick = 1.4; });
  G.on('boss:scream', (e) => { const p = e.pos || G.boss?.pos; if (p) gust(p, null, 15, 26); windKick = 1.8; });
  G.on('boss:fly', (e) => { const p = e.pos || G.boss?.pos; if (p) gust(p, null, 8, 8); windKick = 1; });
  G.on('boss:teleport', (e) => { if (e.from) gust(e.from, null, 5, 4); if (e.to) gust(e.to, null, 5, 4); });
  G.on('player:roll', (e) => e.pos && gust(e.pos, e.dir || null, 5.5, 1.9));
  G.on('player:silver', (e) => e.pos && gust(e.pos, e.dir || null, 10, 6));
  G.on('player:swing', (e) => e.pos && gust(e.pos, e.dir || null, 2.2, 2.4));
  G.on('boss:phase', (e) => { setPhase(e.phase); const p = G.boss?.pos; if (p) { gust(p, null, 17, 30); impact(p, 8); scarAt(p, 5.2); } windKick = 2; });
  G.on('boss:death', () => { setPhase('dawn'); });
  G.on('state', (e) => {
    if (e.to === 'title') { mend(); setPhase(1); setJaw(0, true); }
    if (e.to === 'intro') { setPhase(G.startPhase || 1, true); setJaw(0, true); jawClock = -1; }
    if (e.to === 'fight') { if (phaseNow !== (G.startPhase || 1)) setPhase(G.startPhase || 1, true); if (jawTarget !== 1) setJaw(1, false); }
    if (e.to === 'victory') { setPhase('dawn'); setTimeout(() => G.state === 'victory' && setJaw(0, false), 2500); }
  });
  G.on('intro:beat', (e) => { if (e.name === 'point' && jawTarget !== 1) setJaw(1, false); }); // "Open wide."

  const mid = new THREE.Vector3(), camR = new THREE.Vector3(), camU = new THREE.Vector3(), basis = new THREE.Matrix4();
  basis.lookAt(MOON_DIR, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  camR.setFromMatrixColumn(basis, 0); camU.setFromMatrixColumn(basis, 1);

  function update(dt) {
    const t = (U.uTime.value += dt);
    dome.position.copy(G.camera.position);
    const k = 1 - Math.exp(-dt * speed * 2.2);
    mood.fog.lerp(target.fog, k); mood.key.lerp(target.key, k);
    for (const n of ['hemi', 'dens', 'storm', 'rage', 'dawn', 'inten']) mood[n] += (target[n] - mood[n]) * k;
    scene.fog.color.copy(mood.fog); scene.fog.density = mood.dens;
    moon.color.copy(mood.key); moon.intensity = mood.inten; hemi.intensity = mood.hemi;
    hemi.color.setRGB(0.46 + mood.dawn * 0.46, 0.53 + mood.dawn * 0.14, 0.76 - mood.dawn * 0.12);
    U.uDawn.value = mood.dawn; U.uRage.value = mood.rage; U.uMoonCol.value.copy(mood.key).multiplyScalar(1.05);
    windKick *= Math.exp(-dt * 1.6);
    U.uWind.value = (Math.sin(t * 1.3) * 0.25 + 0.3) * mood.storm * 0.4 + windKick * Math.sin(t * 13) * 0.6 + windKick * 0.6;
    if (envDue > 0 && (envDue -= dt) <= 0) refreshEnv();

    // the shadow box walks with the fight, one texel at a time
    const p = G.player?.pos, b = G.boss?.pos;
    if (p && b) { mid.lerpVectors(p, b, 0.45); if (mid.distanceTo(p) > 11) mid.sub(p).setLength(11).add(p); } else if (p) mid.copy(p); else mid.set(0, 0, 0);
    mid.y = 1;
    const tex = 34 / 2048, u = mid.dot(camR), v = mid.dot(camU);
    mid.addScaledVector(camR, Math.round(u / tex) * tex - u).addScaledVector(camU, Math.round(v / tex) * tex - v);
    moon.target.position.copy(mid);
    moon.position.copy(mid).addScaledVector(MOON_DIR, 70);

    // two real lights stand in for the candles nearest to you
    if (p) {
      let a = null, c = null, da = 1e9, dc = 1e9;
      for (const q of pools) { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < da) { c = a; dc = da; a = q; da = d; } else if (d < dc) { c = q; dc = d; } }
      [a, c].forEach((q, i) => { if (!q) return; const l = candleLights[i]; if (l.position.distanceToSquared(q) > 0.5) { l.position.set(q.x * 0.97, q.y, q.z * 0.97); l.intensity = 0; } l.intensity += (26 * (0.86 + 0.14 * Math.sin(t * 11 + i * 3) * Math.sin(t * 7.3)) - l.intensity) * Math.min(1, dt * 4); l.color.setRGB(1 - mood.rage * 0.6, 0.52 + mood.rage * 0.4, 0.2 + mood.rage * 0.5); });
    }

    // the jaw
    if (jawAwake > 0) {
      jawClock += dt; jawAwake -= dt * 0.5;
      for (const q of jaw) {
        const go = jawClock > q.order * 0.9 ? jawTarget : q.up;
        if (go !== q.up) { q.up = go; if (go) { q.v = 9; G.emit('arena:tooth', { pos: { x: Math.sin(q.a) * JAW_R, y: 0, z: Math.cos(q.a) * JAW_R }, order: q.order }); } }
        const rest = q.up ? 0 : -1.9;
        q.v += ((rest - q.y) * 190 - q.v * 15) * Math.min(dt, 0.03); q.y += q.v * Math.min(dt, 0.03);
      }
      drawJaw();
    }
    stepFeathers(Math.min(dt, 0.04), t);
  }

  function reset() { mend(); setPhase(G.startPhase || 1, true); setJaw(1, true); F.forEach((f) => layFeather(f, false)); windKick = 0; shock.value.forEach((s) => { s.z = -99; }); }
  setJaw(0, true);
  lap('rest');
  bake.flush();
  lap('pictures');
  refreshEnv();
  lap('env');
  motes.material.uniforms.uScale.value = 1080;

  return {
    update, reset, setPhase, gust, impact, setJaw, moonDir: MOON_DIR, moonColor: mood.key, mood, moonLight: moon, hemi, bounce,
    /** where the moon stands in the picture, for light shafts */
    moonPos: new THREE.Vector3(-0.13, 0.19, -1).multiplyScalar(600), stones, candlePools: pools, tTile,
  };
}
