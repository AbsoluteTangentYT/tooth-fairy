// One illness for everything that rots: a clean tooth turns yellow from the gum line up, gets brown spots, and the
// spots open into black holes. All of it is a multiplier on the surface underneath, so 0 is exactly the old picture.
//
//   const rot = addRot(material, { size, base, height, ... })   patches any MeshStandard/PhysicalMaterial
//   rot.value = 0..1                                            how bad it is
//   rotAttribute(instancedMesh)                                 per instance: x = extra amount, y = seed 0..1
//   ROT_GLSL (fragment), ROT_VERT_GLSL (vertex)                 the same as functions, for shaders of your own
//
// Matt, ochre, brown and black. It never glows: whatever glows underneath goes out where the rot is.
import * as THREE from 'three';

// Shared by everything in the world. level: 0 clean .. 1 worst. wash: the front of morning light that crosses the
// field from the window: clean where dot(pos.xz, dir) > front.
export const ROT = {
  uRotLevel: { value: 0 },
  uRotWash: { value: new THREE.Vector4(0.124, -0.992, 70, 3) },     // xy = towards the window, z = front, w = softness
};

// Once per frame. night: how bad it was before the morning, wash: 0..1, the front does the cleaning.
export function rotFrame(night, wash) {
  ROT.uRotLevel.value = wash >= 1 ? 0 : night;
  ROT.uRotWash.value.z = 70 - 125 * wash;
}

// for vertex shaders: noise, pace and the morning
export const ROT_VERT_GLSL = /* glsl */`
#ifndef ROT_VERT
#define ROT_VERT
float rotH1(vec3 p) { p = fract(p * vec3(.1031, .1130, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 rotH3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float rotN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  vec2 e = vec2(0., 1.);
  return mix(mix(mix(rotH1(i), rotH1(i + e.yxx), f.x), mix(rotH1(i + e.xyx), rotH1(i + e.yyx), f.x), f.y),
             mix(mix(rotH1(i + e.xxy), rotH1(i + e.yxy), f.x), mix(rotH1(i + e.xyy), rotH1(i + e.yyy), f.x), f.y), f.z);
}
// The spots. x: brown, y: black, > 0 inside. g: how far it is here, w: noise that frays the edges
vec2 rotSpots(vec3 p, float g, float w) {
  p -= .5; vec3 i = floor(p), f = fract(p); vec2 r = vec2(-9.);
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)), h = rotH3(i + o);
    float id = fract(h.x * 7.31 + h.y * 3.17), d = length(o + (h - .5) * .5 - f) + w;
    vec2 a = clamp(vec2(g * 1.6 - .30 - id * .60, g * 1.8 - .86 - id * .55), 0., 1.);
    r = max(r, a * vec2(.60, .52) - d - .25 * (1. - smoothstep(0., .1, a)));
  }
  return r;
}
// Every tooth has its own pace: the first ones are bad when others have only begun. level 0 = all clean.
float rotPace(float level, float seed) { return clamp(level * (.62 + .95 * seed * seed) + .10 * level * step(.8, seed), 0., 1.); }
// 0 where the morning has already been
float rotLeft(vec2 xz, vec4 wash) { float s = dot(xz, wash.xy); return 1. - smoothstep(wash.z - wash.w, wash.z + wash.w, s + 1.6 * sin(xz.x * .9 + 2. * sin(xz.y * .37))); }
#endif
`;

// for fragment shaders: everything
export const ROT_GLSL = ROT_VERT_GLSL + /* glsl */`
#ifndef ROT_FRAG
#define ROT_FRAG
// p: place on the surface in units of one tooth (rest pose), low: 1 where it starts .. 0 where it comes last, k: 0..1
// returns the colour to multiply with. hole: 0..1 black cavity, stain: 0..1 how matt it is, h: depth for rotDent.
vec3 rotStain(vec3 p, float low, float k, out float hole, out float stain, out float h) {
  hole = 0.; stain = 0.; h = 0.;
  if (k < .004) return vec3(1.);
  float n = rotN(p * 2.3), m = rotN(p * 7.1 + 5.), far = 1. - clamp(low, 0., 1.);
  float yel = smoothstep(0., .42, pow(k, .6) * 2.3 - far * .85 - n * .40 - m * .12);      // the first blows already show
  vec2 s = rotSpots(p * 2.3 + (vec3(n, m, 1. - n) - .5) * .5, k - far * .13, (m - .5) * .24 + (n - .5) * .10);
  float brown = smoothstep(-.13, .07, s.x), rim = smoothstep(-.20, -.02, s.y);
  hole = smoothstep(-.035, .045, s.y);
  vec3 old = mix(vec3(.96, .69, .19), vec3(.50, .30, .10), smoothstep(.2, 1., k) * (.6 + .4 * low) + (m - .5) * .2);
  vec3 col = mix(vec3(1.), old, yel);
  col *= mix(vec3(1.), vec3(.56, .58, .70), smoothstep(.82, 1., k));             // the ones that are lost are dull and dark, not amber
  col = mix(col, vec3(.26, .13, .045) * (.65 + .7 * m), brown * .93);
  col = mix(col, vec3(.085, .038, .015), rim * .8);
  col = mix(col, vec3(.013, .009, .007), hole);
  stain = max(yel * .45, max(brown * .8, hole)); h = -hole - rim * .25 - brown * .06 - yel * m * .03;
  return col;
}
// The hollow in the light. vp = -vViewPosition, p as above, depth in teeth.
vec3 rotDent(vec3 nrm, vec3 vp, vec3 p, float h, float depth) {
  vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, nrm), r2 = cross(nrm, sx);
  float det = dot(sx, r1), unit = (length(sx) + length(sy)) / max(length(dFdx(p)) + length(dFdy(p)), 1e-6) * depth;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * unit; float a = abs(det);
  g *= min(1., .7 * a / max(length(g), 1e-9));                       // never a wall: its edge would catch every light there is
  return normalize(a * nrm - g);
}
// Cloth: a tea stain with a dark tide line. in01: 0 outside, 1 deep inside. returns the colour to multiply with.
vec3 rotTea(vec2 xz, float in01) {
  if (in01 <= 0.) return vec3(1.);
  float n = rotN(vec3(xz * .9, 3.)), m = rotN(vec3(xz * 3.7, 9.)), a = in01 + (n - .5) * .34 + (m - .5) * .12;
  float wet = smoothstep(.10, .30, a), tide = smoothstep(.10, .20, a) * smoothstep(.42, .22, a), old = smoothstep(.45, .95, a);
  vec3 c = mix(vec3(1.), vec3(.86, .70, .45), wet * .80);
  c *= mix(vec3(1.), vec3(.66, .47, .27), tide * .75);
  return c * mix(vec3(1.), vec3(.50, .34, .20) * (.8 + .5 * m), old * .75);
}
#endif
`;

// opts:  size    height of one tooth in the geometry's own units            (1)
//        base    its own y where the rot starts, the gum line               (0)
//        height  how far it climbs from there, negative when it hangs down  (size)
//        world   follows the fight by itself (ROT), each tooth at its own pace; rot.value comes on top
//        instanced  reads attribute aRot (see rotAttribute); otherwise seed is one number for the whole mesh.
//                   The morning washes both, each tooth when the light gets there
//        crumble    the worst ones break down by up to this part of their height
//        depth   how deep the holes look (.10)
export function addRot(mat, { size = 1, base = 0, height = size, world = false, instanced = false, seed = 0.5, crumble = 0, depth = 0.10 } = {}) {
  const rot = { value: 0 }, before = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
  const f = (n) => { const s = String(+n.toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };
  mat.onBeforeCompile = (s, r) => {
    before?.call(mat, s, r);
    s.uniforms.uRot = rot; s.uniforms.uRotLevel = ROT.uRotLevel; s.uniforms.uRotWash = ROT.uRotWash;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${instanced ? 'attribute vec2 aRot;' : ''} uniform float uRot, uRotLevel; uniform vec4 uRotWash; varying vec3 vRotP; varying vec3 vRotK; ${ROT_VERT_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float rotSeed = ${instanced ? 'aRot.y' : f(seed)}, rotAmt = uRot${instanced ? ' + aRot.x' : ''};
      ${world || instanced ? `{ vec4 rw = vec4( 0., 0., 0., 1. );
        #ifdef USE_INSTANCING
          rw = instanceMatrix * rw;
        #endif
        rw = modelMatrix * rw; ${world ? 'rotAmt += rotPace( uRotLevel, rotSeed );' : ''} rotAmt *= rotLeft( rw.xz, uRotWash ); }` : ''}
      rotAmt = clamp( rotAmt, 0., 1. );
      vRotP = position * ${f(1 / size)} + vec3( rotSeed * 37., rotSeed * 11., rotSeed * 23. );
      vRotK = vec3( rotAmt, 1. - clamp( ( position.y - ${f(base)} ) * ${f(1 / height)}, 0., 1. ), 0. );
      ${crumble ? `float rotUp = ( position.y - ${f(base)} ) * ${f(1 / height)}, rotCut = 9.;
      if ( rotAmt > .8 ) { rotCut = 1.05 - ( rotAmt - .8 ) * 5. * ${f(crumble)} * ( .55 + .9 * rotN( vRotP * vec3( 3.1, 0., 3.1 ) + 2. ) );
        if ( rotUp > rotCut ) { vRotK.z = 1.; objectNormal = normalize( objectNormal * .35 + vec3( 0., ${f(Math.sign(height))}, 0. ) ); } }` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${crumble ? `if ( rotUp > rotCut ) transformed.y = ${f(base)} + ( rotCut + ( rotUp - rotCut ) * .10 ) * ${f(height)};` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRotP; varying vec3 vRotK; ${ROT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float rotHole, rotMatt, rotDeep; vec3 rotMul = rotStain( vRotP, vRotK.y, vRotK.x, rotHole, rotMatt, rotDeep );
      rotMul = mix( rotMul, vec3( .13, .07, .03 ), smoothstep( .2, .9, vRotK.z ) * .85 ); diffuseColor.rgb *= rotMul;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, .92, rotMatt );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n if ( vRotK.x > .3 ) normal = rotDent( normal, -vViewPosition, vRotP, rotDeep, ${f(depth)} );`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= rotMul * ( 1. - rotMatt * .6 ) * ( 1. - .9 * vRotK.x );')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoat *= 1. - rotMatt * .9;
      #endif`);
  };
  mat.customProgramCacheKey = () => `${key}|rot${[size, base, height, world, instanced, seed, crumble, depth]}`;
  mat.needsUpdate = true;
  return rot;
}

// Gives every instance its own amount and seed. Write with .setXY(i, amount, seed) and set .needsUpdate.
export function rotAttribute(mesh, seed = Math.random) {
  const n = mesh.instanceMatrix.count, a = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
  for (let i = 0; i < n; i++) a.setXY(i, 0, seed(i));
  mesh.geometry.setAttribute('aRot', a);
  return a;
}
