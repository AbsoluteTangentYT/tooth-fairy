// Her surfaces. All of them share one set of uniforms: hit flash, cracks, phase colour, dissolve.
import * as THREE from 'three';
import { coinMaps } from '../../game/toothgeo.js';
import { ROT_GLSL } from '../../core/rot.js';
import { HAIR_HEAD, HAIR_LIGHT, hairUniforms } from './hair.js';
import { crackMap, engraveMap, gownLace, hairMap, wingMap, maskPaint, brocadeMap, plumeMap, sleeveLace, WINGS, wingAtlasUV } from './textures.js';

const COMMON = /* glsl */`
  uniform float uTime, uPhase, uDissolve, uRim, uCrack, uCrackGlow;
  uniform vec4 uFlash;
  uniform vec3 uRimColor, uGlowColor;
  uniform float uKey;
  uniform sampler2D uCrackMap;
  varying vec3 vRest;
`;

// Where he has cut her: a gash in porcelain and satin, and the sore place round it, where the rot begins.
const WOUND = /* glsl */`
  uniform vec4 uHurt[6]; uniform vec3 uGash[6]; // where and how fresh, and half the cut as a vector
  vec2 wound(vec3 p, float reach) { // x: sore, y: the gash
    vec2 w = vec2(0.);
    for (int i = 0; i < 6; i++) {
      if (uHurt[i].w <= 0.) continue;
      vec3 d = p - uHurt[i].xyz, g = uGash[i];
      float t = clamp(dot(d, g) / dot(g, g), -1., 1.), l = length(d - g * t);
      w = max(w, vec2(smoothstep(reach, reach * .15, l), smoothstep(reach * .09, reach * .04, l / (1.06 - t * t))) * uHurt[i].w);
    }
    return w;
  }
`;
// The same in silk: x: metres to the edge of the nearest cut, below 0 it gapes, y: sore.
const CUTS = /* glsl */`
  uniform vec4 uCuts[12]; uniform int uCutN; // where on the cloth, and half the cut in metres
  vec2 slashed(vec2 at) {
    vec2 o = vec2(9., 0.);
    if (uCutN == 0) return o;
    float fray = (texture2D(uCrackMap, at * vec2(23., 7.)).b - .5) * .05 + (fract(sin(floor(at.x * 620.) * 12.9898) * 43758.5) - .5) * .03;
    for (int i = 0; i < 12; i++) {
      if (i >= uCutN) break;
      vec2 a = uCuts[i].zw, d = vec2(fract(at.x - uCuts[i].x + .5) - .5, at.y - uCuts[i].y) * vec2(2.26 + 6.6 * at.y, 2.74);
      float s2 = dot(a, a) + 1e-6, s = sqrt(s2), l = dot(d, a) / s2;
      o.x = min(o.x, max(abs(a.x * d.y - a.y * d.x) / s - s * .13 * (1. - l * l), (abs(l) - 1.) * s) + fray);
      o.y = max(o.y, smoothstep(s * 1.6, s * .15, length(d)));
    }
    return o;
  }
`;

// She must never hide the knight from the player: whatever of her comes close to the lens, or stands before him,
// thins out. The blade stays longest.
const SEE = /* glsl */`
  uniform vec4 uSee; // xy: where he is on the picture plane, z: how deep, w: how much of this is wanted
  float seen(float share) {
    float near = min(4.2, uSee.z - 1.2) * share, d = vViewPosition.z;
    float solid = smoothstep(near * .4, near, d);
    float before = smoothstep(uSee.z - .5, uSee.z - 1.3, d) * smoothstep(.42, .2, length((-vViewPosition.xy / d - uSee.xy) * vec2(1.25, 1.)));
    return min(1., 1.3 * mix(1., min(solid, 1. - before * step(.9, share)), uSee.w)); // no single dots where it only just begins
  }
`;

// What is hard rots like every tooth in the game (core/rot.js), what is soft goes mouldy and falls into holes.
// `grow` 0..1+ says how far it got at this point.
const ROT = /* glsl */`
  uniform float uRot;
  uniform vec4 uWash; // the morning: a clean sphere that grows, xyz centre, w radius
  // x: stain, y: umber rot, z: black hole. It comes in patches: pale islands hold out to the end.
  vec3 decay(vec2 uv, float grow) {
    float a = texture2D(uCrackMap, uv).b, b = texture2D(uCrackMap, uv * 3.7 + .31).b;
    float isle = smoothstep(.44, .6, texture2D(uCrackMap, uv * .47 + .57).b);
    float t = mix(.16, .66, clamp(grow, 0., 1.15) * (1. - .4 * isle)) - (a * .7 + b * .3);
    return vec3(smoothstep(-.34, -.04, t) * smoothstep(0., .12, grow), smoothstep(-.03, .1, t), smoothstep(.15, .2, t));
  }
  // grey bone, a thin rim of ochre, umber, black
  vec3 rotten(vec3 c, vec3 d) {
    float l = dot(c, vec3(.3, .5, .2));
    c = mix(c, c * vec3(.84, .79, .66) + l * vec3(.02, .018, .008), d.x * .85);
    c = mix(c, vec3(.44, .28, .1) * (.12 + l), d.y * (1. - d.y) * 2.);
    c = mix(c, vec3(.2, .125, .09) * (.14 + l), d.y * d.y * .9);
    return mix(c, vec3(.012, .008, .008), d.z);
  }
`;

// The hard parts of her: the same rot as every tooth in the world, but bone instead of mustard, with pale islands.
const AILING = /* glsl */`
  vec3 ailing(vec3 p, float low, float grow, inout vec3 d, out float depth) {
    float isle = smoothstep(.46, .66, rotN(p * .62 + 9.));
    vec3 m = rotStain(p, low, clamp(grow * (1. - .42 * isle), 0., 1.), d.z, d.y, depth);
    float only = (1. - smoothstep(.45, .62, d.y)) * smoothstep(0., .4, d.y);
    m = mix(m, mix(vec3(.66, .62, .53), vec3(.95, .93, .88), isle), only * .86);
    return mix(m * vec3(.92, .97, 1.2), m, only);
  }
`;

// Small night sky with a moon, used only for reflections in silver and glaze.
function nightEnvironment(renderer) {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d;
      float pane(vec3 n, float az, float w, float lo, float hi){ // a lit window: where round the horizon, how wide, from where to where
        float a = atan(n.x, n.z) - az; a = abs(atan(sin(a), cos(a)));
        return smoothstep(w, w * .72, a) * smoothstep(lo, lo + .08, n.y) * smoothstep(hi, hi - .1, n.y); }
      void main(){ vec3 n = normalize(d);
        vec3 c = mix(vec3(.15,.19,.31), vec3(.02,.03,.075), smoothstep(-.02,.6,n.y));
        c = mix(c, vec3(.20,.20,.27), smoothstep(.02,-.12,n.y)); c = mix(c, vec3(.05,.045,.065), smoothstep(-.15,-.8,n.y)); // the linen, dark right under her
        c += vec3(5.,5.8,7.) * smoothstep(.9,.96,dot(n, normalize(vec3(.1,.6,-.8)))); // the moon, and the tall window it stands in
        c += vec3(1.5,1.9,2.7) * pane(n, 3.02, .42, .05, .8) * step(.035, abs(n.x + .01)) * step(.03, abs(n.y - .4));
        c += vec3(1.6,1.9,2.4) * pane(n, -1.45, .2, -.05, .85) + vec3(1.2,1.3,1.7) * pane(n, 1.3, .13, -.05, .75); // soft light down either side: it draws every rounded edge
        c += vec3(4.4,2.3,1.) * pane(n, -.45, .1, -.1, .7) + vec3(.9,.5,.28) * pane(n, -.45, .42, -.1, .55); // the door left ajar
        c += vec3(.85,.9,1.05) * smoothstep(.55,.95,dot(n, normalize(vec3(.3,.75,.6)))); // and a high soft one over his shoulder
        gl_FragColor = vec4(c,1.); }`,
  }));
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  return rt.texture;
}

export function createMaterials({ renderer }) {
  const maps = { crack: crackMap(), engrave: engraveMap(), lace: gownLace(), hair: hairMap(), wing: wingMap(), ...maskPaint(), brocade: brocadeMap(), plume: plumeMap(), sleeve: sleeveLace() };
  const env = renderer ? nightEnvironment(renderer) : null;
  const U = {
    uTime: { value: 0 }, uPhase: { value: 0 }, uDissolve: { value: 0 },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uRim: { value: 0.55 }, uRimColor: { value: new THREE.Color(0.55, 0.72, 1.0) }, uKey: { value: 1 },
    uCrack: { value: 0 }, uCrackGlow: { value: 0.15 }, uGlowColor: { value: new THREE.Color(1.0, 0.16, 0.12) },
    uCrackMap: { value: maps.crack },
    uRot: { value: 0 }, uWash: { value: new THREE.Vector4() }, uSee: { value: new THREE.Vector4(0, 0, 6, 0) },
  };

  // Adds the shared look to a built-in material. Hooks are glsl snippets; `rot` sets grow (and ruv, or low and rp for
  // the hard ones: hard = spots per metre), `eaten` runs after it. near = how soon it thins out before the lens.
  // rim = how much the rot takes from the light on her outline.
  // The light on her: key = a soft lamp high beside the lens, so that her front is modelled also with the moon behind her;
  // edge = moon and door along her outline; shade = how dark a shadow may fall on it; skin = light that bleeds through, thru = moon behind something thin.
  const dress = (mat, name, { rest = 'position', head = '', vertHead = '', normal = '', vertex = '', color = '', surface = '', bump = '', emissive = '', rot = '', eaten = '', hard = 0, near = 1, rim = 1, key = 0.5, edge = 1, shade = 0.8, skin = 0, thru = 0, uniforms = {} } = {}) => {
    mat.defines = { ...mat.defines, FOG_K: '.62' }; // the haze takes less of her than of the world
    if (env && mat.isMeshStandardMaterial) mat.envMap = env;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, uniforms);
      s.vertexShader = COMMON + vertHead + '\n' + s.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${normal}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = ${rest};\n${vertex}`);
      s.fragmentShader = COMMON + head + '\n' + s.fragmentShader
        .replace('void main() {', `${ROT}${SEE}${hard ? ROT_GLSL + AILING : ''} void main() {`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (uSee.w > 0. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= seen(float(${near}))) discard;
          float dissolveEdge = 0., ash = 0.;
          if (uDissolve > 0.) { // from the hem up, in flakes as small as the scales of a moth; her face goes last
            float dn = texture2D(uCrackMap, vRest.xy * .31 + vRest.z * .17).b * .62 + texture2D(uCrackMap, vRest.zy * 1.3 + vRest.x).b * .38;
            dn += (fract(sin(dot(floor(vRest * 42.), vec3(12.9898, 78.233, 37.719))) * 43758.5453) - .5) * float(${name.startsWith('hair') ? '0.' : '.1'});
            float dd = dn * .6 + .4 * smoothstep(.0, 5., (vec4(-vViewPosition - viewMatrix[3].xyz, 0.) * viewMatrix).y) - mix(.08, .9, uDissolve);
            if (dd < 0.) discard;
            dissolveEdge = smoothstep(.022, .0, dd); ash = smoothstep(.16, .02, dd) * smoothstep(0., .1, uDissolve);
          }
          ${color}
          vec3 dk = vec3(0.), rp = vRest * float(${hard}); float ill = uRot, dawn = 0., rd = 0.;
          if (uWash.w > 0.) {
            vec3 wp = (vec4(-vViewPosition - viewMatrix[3].xyz, 0.) * viewMatrix).xyz;
            float ws = distance(wp, uWash.xyz) + texture2D(uCrackMap, vRest.xy * .5).b * .5;
            ill *= smoothstep(uWash.w - .5, uWash.w, ws); dawn = ill * smoothstep(uWash.w, uWash.w - .25, ws);
          }
          if (ill > .002) {
            float grow = ill, low = .5; vec2 ruv = vRest.xy;
            ${rot}
            ${hard ? 'diffuseColor.rgb *= ailing(rp, low, grow, dk, rd);'
    : 'dk = decay(ruv, grow) * smoothstep(0., .08, ill); diffuseColor.rgb = rotten(diffuseColor.rgb, dk);'}
            ${eaten}
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .41, .4) * (.4 + dot(diffuseColor.rgb, vec3(.33))), ash * .75);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${surface}
          roughnessFactor = mix(roughnessFactor, .97, max(dk.x * .5, dk.y)); metalnessFactor *= 1. - dk.y * .8;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}
          ${hard ? 'if (ill > .1) normal = rotDent(normal, -vViewPosition, rp, rd, .09);' : ''}`)
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('directionalLightShadow.shadowIntensity', `directionalLightShadow.shadowIntensity * float(${shade})`))
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat *= 1. - max(dk.x * .5, dk.y);
          #endif`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 viewN = normalize(vViewPosition);
          float fres = pow(1. - clamp(abs(dot(normal, viewN)), 0., 1.), 3.) * (1. - float(${rim}) * max(dk.y, dk.z)); // rot never shines
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 mL = directionalLights[0].direction, mC = directionalLights[0].color;
            mC = mix(mC, dot(mC, vec3(.333)) * vec3(.86, 1., 1.2), uPhase * .75); // cold silver round her when everything else is red
            float thin = 1. - clamp(abs(dot(normal, viewN)), 0., 1.), line = thin * thin * (.35 + .65 * thin) * (1. - float(${rim}) * max(dk.y, dk.z));
            vec3 pale = mix(vec3(.55), diffuseColor.rgb, .55) * uRim * float(${edge}) * line;
            totalEmissiveRadiance += pale * mC * smoothstep(-.25, .8, dot(normal, mL)) * .85;
            #if NUM_DIR_LIGHTS > 1
              totalEmissiveRadiance += pale * directionalLights[1].color * smoothstep(-.1, .8, dot(normal, directionalLights[1].direction)) * 1.7;
            #endif
            float lamp = dot(normal, normalize(vec3(-.5, .62, .6))) * .5 + .5, night = clamp(dot(mC, vec3(.333)) * .26, .3, 1.3);
            float high = ((vec4(-vViewPosition - viewMatrix[3].xyz, 0.) * viewMatrix).y);
            lamp *= lamp * night * mix(.5, 1.12, smoothstep(.4, 4.6, high)) * // it is meant for her face and lets go of her towards the hem
              mix(1., .4, smoothstep(-.1, .7, mL.z)); // less of it where the moon does it already
            totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1., .97, .95), vec3(1.12, 1.1, 1.12), uPhase) * lamp * uKey * float(${key}) * (1. - metalnessFactor * .7);
            ${thru ? `float behind = pow(clamp(dot(viewN, -mL), 0., 1.), 3.);
            totalEmissiveRadiance += diffuseColor.rgb * mC * behind * (.4 + .6 * thin) * .5 * float(${thru}) * (1. - max(dk.y, dk.z));` : ''}
            ${skin ? `float bleed = dot(normal, mL); bleed = smoothstep(-.5, .05, bleed) * smoothstep(.6, .05, bleed);
            totalEmissiveRadiance += diffuseColor.rgb * mC * vec3(.34, .12, .09) * bleed * .22 * float(${skin});` : ''}
          }
          #endif
          ${emissive}
          totalEmissiveRadiance += uFlash.rgb * uFlash.a * (.03 + smoothstep(.6, 1., uFlash.a) * .35 + fres * 1.8); // light hits only catch her outline
          totalEmissiveRadiance += mix(vec3(.5, .8, 1.), vec3(1., .5, .35), uPhase * smoothstep(0., .2, uRot)) * dissolveEdge * 5. + vec3(1., .86, .6) * dawn * 1.6;`);
    };
    mat.customProgramCacheKey = () => 'fairy-' + name;
    return mat;
  };

  // Glazed bisque: fine craquelure always, deep breaks as she is worn down, light inside them.
  const CRACKS = /* glsl */`
    vec2 cuv = vUv * .9;
    vec4 ck = texture2D(uCrackMap, cuv);
    vec2 sore = wound(vRest, .34);
    float craze = smoothstep(.16, .02, ck.g) * .16;
    float gate = smoothstep(ck.b + .06, ck.b - .06, 1. - max(uCrack * 1.05, sore.x * .85));
    gate *= step(.001, uCrack + sore.x);
    float deep = max(smoothstep(.13, .035, ck.r) * gate, sore.y);
    float lip = smoothstep(.3, .08, ck.r) * gate;
    diffuseColor.rgb *= 1. - craze;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .018, .022), deep * .95);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.82, .68, .66), lip * (1. - deep));
  `;
  const CRACK_GLOW = /* glsl */`
    totalEmissiveRadiance += uGlowColor * deep * (1. - sore.x) * uCrackGlow * (2.2 + sin(uTime * 2.4 + vRest.y * 3.) * .9);
    totalEmissiveRadiance += uGlowColor * lip * uCrackGlow * .16;
  `;

  const wounds = () => ({ uHurt: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uGash: { value: Array.from({ length: 6 }, () => new THREE.Vector3(1, 0, 0)) } });
  const hurt = { body: wounds(), mask: wounds() };
  const porcelain = dress(new THREE.MeshPhysicalMaterial({
    color: 0xcbc5c0, roughness: 0.42, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.16, envMapIntensity: 0.75, vertexColors: true,
    defines: { USE_UV: '' },
  }), 'porcelain', { hard: 4.2, rim: 0.6, key: 0.5, shade: 0.7, skin: 1, head: WOUND, uniforms: hurt.body,
    rot: 'low = clamp((1. - vColor.g) * 2.2 + lip * .6 + smoothstep(1.6, .5, vRest.y) + sore.x, 0., 1.); grow = ill * (.7 + .5 * low) + sore.x * min(ill * 2.5, .45);',
    // old glaze: worn matt in places, blue-grey veins under it, tea-brown in the oldest craquelure; the breaks are cut into it
    color: CRACKS + `float worn = smoothstep(.45, .7, texture2D(uCrackMap, vUv * .37 + .2).b), veins = smoothstep(.1, .0, texture2D(uCrackMap, vUv * vec2(.5, .34) + .4).r) * (1. - deep);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.86, .9, .97), veins * .55);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.8, .72, .66), smoothstep(.09, .02, ck.g) * worn * .5);`,
    bump: 'if (gate > .01 || sore.y > .01) normal = rotDent(normal, -vViewPosition, rp, -deep - lip * .35, .1);',
    emissive: CRACK_GLOW, surface: 'roughnessFactor = mix(clamp(roughnessFactor - .08 + worn * .22, 0., 1.), .9, deep);' });

  // The mask is a Voronoi of shards. Its seams open as she is worn down: it breaks where you saw it crack.
  const maskUniforms = { ...hurt.mask, uGold: { value: 0 }, uSeeds: { value: Array.from({ length: 17 }, () => new THREE.Vector2()) } };
  const gaze = { uLook: { value: new THREE.Vector2() }, uBlink: { value: 0 }, uIris: { value: new THREE.Color(0.55, 1.5, 1.35) } }; // her eyes light the sockets
  const mask = dress(new THREE.MeshPhysicalMaterial({
    map: maps.paint, bumpMap: maps.relief, bumpScale: 0.016, color: 0xf6f3f0, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.09, envMapIntensity: 0.9, side: THREE.DoubleSide,
    alphaTest: 0.5, defines: { USE_UV: '' },
  }), 'mask', {
    key: '(1.8 - 1.3 * uPhase)', shade: 0.15, skin: 0.8,
    uniforms: { ...maskUniforms, ...gaze }, vertHead: 'attribute float shard; varying float vShard;', vertex: 'vShard = shard;',
    head: WOUND + 'varying float vShard; uniform vec2 uSeeds[17]; uniform float uGold, uBlink; uniform vec3 uIris;', rim: 0.5,
    // it seeps out of the sockets, the mouth and the seams, and runs down the cheeks
    hard: 5.5,
    rot: `vec2 fq = vUv * 2. - 1.; float ax = abs(fq.x) - .355, run = smoothstep(.4, .7, texture2D(uCrackMap, vec2(fq.x * 1.7 + .3, fq.y * .09)).b);
      float eyes = exp(-(ax * ax + (fq.y - .1) * (fq.y - .1)) * 11.), lips = exp(-(fq.x * fq.x + (fq.y + .5) * (fq.y + .5)) * 10.);
      // from the jaw on her right side, where it will break; round the eyes, the brow and the lips it stays ivory longest
      float jaw = smoothstep(-.25, .95, -fq.x * .75 - fq.y * .6), spare = 1. - .75 * clamp(eyes + lips * .6, 0., 1.);
      low = clamp(jaw + smoothstep(.1, .0, seam) * .3 + smoothstep(.8, 1., length(fq)) * .3, 0., 1.);
      low = max(low, sore.x); grow = ill * (.3 + 1.15 * low) * spare + sore.x * min(ill * 2.5, .4);`,
    eaten: `float tears = run * smoothstep(.1, -.06, fq.y) * smoothstep(-1., -.3, fq.y) * exp(-ax * ax * 12.) * smoothstep(.08, .45, ill);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.24, .12, .045), tears * .85); dk.y = max(dk.y, tears * .7);`,
    color: `vec2 fp = vUv * 2. - 1.; float fw = sin(fp.x * 19. + fp.y * 7.) * .03 + sin(fp.y * 23. - fp.x * 5.) * .03;
      fp += vec2(-fw, fw);
      float d1 = 9., d2 = 9., own = 0.;
      for (int i = 0; i < 17; i++) { float d = distance(uSeeds[i], fp); if (d < d1) { d2 = d1; d1 = d; own = float(i); } else if (d < d2) d2 = d; }
      float shell = fract(vShard + .01); // the layers behind the glaze: raw bisque
      if (abs(own - floor(vShard + .01)) > .5) discard;
      vec3 inlay = texture2D(bumpMap, vUv).rgb;
      float split = smoothstep(.1, .34, uCrack) + uPhase, seam = (d2 - d1) + .02 * texture2D(uCrackMap, vUv * 3.).b;
      float gap = smoothstep(.012 + .035 * split, .006 + .01 * split, seam) * smoothstep(0., .25, split);
      ` + CRACKS.replace('vUv * .9', 'vUv * .62 + .13').replace('.34)', '.2)').replace('* .16;', '* .06;') + `
      deep = max(deep, gap * (1. - uPhase)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .018, .022), gap * (1. - uPhase));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .7, .64), gap * uPhase);
      // broken once already, on an earlier night, and mended with gold
      float gold = uGold * smoothstep(.052, .036, seam + .012 * texture2D(uCrackMap, vUv * 1.3).b) * (1. - uPhase);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .56, .17), gold);
      if (shell > .05) { diffuseColor.rgb = vec3(.8, .73, .68) * (1.05 - shell * .9); inlay = vec3(0.); deep = lip = 0.; }
      if (!gl_FrontFacing) { diffuseColor.rgb = vec3(.2, .13, .12); inlay = vec3(0.); }`,
    emissive: CRACK_GLOW + `
      vec2 so = vec2(abs(vUv.x * 2. - 1.) - .38, (vUv.y * 2. - 1.15) * 1.5);
      float socket = exp(-dot(so, so) * 26.) * step(shell, .05);
      if (vUv.x < .5) socket *= 1. - uPhase;
      totalEmissiveRadiance += uIris * socket * (1. - uBlink) * (.03 + .05 * uPhase) + diffuseColor.rgb * vec3(.075, .08, .095) * (1. - metalnessFactor) * (1. - dk.y);`,
    // the edges of the cracks are bevelled, so that they catch the moon
    bump: `float bevel = .004 * smoothstep(.0, .12, ck.r) * gate + .005 * smoothstep(0., .05, seam) * smoothstep(0., .25, split);
      if (split + gate > .01 && shell < .05) normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(bevel), dFdy(bevel)), faceDirection);`,
    surface: `roughnessFactor = mix(mix(roughnessFactor, .9, deep), .3, gold); metalnessFactor = max(metalnessFactor, gold * .85);
      roughnessFactor = mix(mix(roughnessFactor, .26, inlay.g), .16, inlay.b); metalnessFactor = max(metalnessFactor, inlay.g * .45); if (shell > .05) roughnessFactor = .95;`,
  });

  const telegraph = { uTell: { value: new THREE.Vector4(1, 1, 1, 0) }, uWeapon: { value: -1 }, uNotch: { value: 0 } };
  const silver = dress(new THREE.MeshStandardMaterial({
    color: 0xd4d9e2, roughness: 0.24, metalness: 1, envMapIntensity: 1.7, vertexColors: true, defines: { USE_UV: '' },
  }), 'silver', {
    near: 'mix(1., .4, vWeapon)',
    uniforms: { ...telegraph, uEngrave: { value: maps.engrave } }, head: 'uniform sampler2D uEngrave; uniform vec4 uTell; uniform float uNotch; varying float vWeapon;',
    vertHead: 'uniform float uWeapon; varying float vWeapon;', vertex: 'vWeapon = step(abs(skinIndex.x - uWeapon), .5);',
    rot: 'ruv = vUv * vec2(2., .9); grow = ill * .75 * (1. - clamp((vColor.b - 1.) * 4., 0., 1.));', // the edge stays clean: it has to warn you
    surface: `vec4 sc = texture2D(uCrackMap, vUv * vec2(3.1, 1.3));
      roughnessFactor = clamp(roughnessFactor + (sc.b - .5) * .3 + smoothstep(.1, .0, sc.g) * .2, .08, 1.);
      diffuseColor.rgb *= .72 + .4 * sc.b;
      // marks in the vertex colour, see buildWeapon: engraved flats, cut black in the hollows, and teeth set in the silver
      float set = step(1.2, vColor.g), carve = smoothstep(1.01, 1.08, vColor.g) * (1. - set), whet = clamp((vColor.b - 1.) * 2., 0., 1.) * step(vColor.r, 1.1);
      diffuseColor.gb /= max(vColor.gb, vec2(1.));
      vec2 euv = vUv * 5.; float engraved = texture2D(uEngrave, euv).r; vec2 dh = vec2(texture2D(uEngrave, euv + dFdx(euv)).r, texture2D(uEngrave, euv + dFdy(euv)).r) - engraved;
      diffuseColor.rgb *= 1. - carve * (1. - engraved) * .82; roughnessFactor = mix(roughnessFactor, .6, carve * (1. - engraved));
      roughnessFactor = mix(roughnessFactor, .13, whet); // the edge is freshly whetted
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .8, .68), set); roughnessFactor = mix(roughnessFactor, .28, set); metalnessFactor *= 1. - set;
      // every parry has left a notch in the edge
      if (uNotch > 0. && vWeapon > .5 && vColor.b > 1.001 && vColor.r > .93 && vColor.r < 1.1) {
        float along = vUv.y / 2.3, off = vUv.x * 7., bite = 9.;
        for (float i = 0.; i < 7.; i++) if (i < uNotch) bite = min(bite, off * .05 + abs(along - .3 - fract(i * .618 + .2) * .62) * (.8 + .5 * fract(i * .37)));
        if (bite < .013) discard;
        diffuseColor.rgb *= mix(.12, 1., smoothstep(.013, .024, bite));
      }
      float glass = step(1.1, vColor.r); // the dentist's mirror: dark, and there is always a mouth in it
      if (glass > 0.) { roughnessFactor = .07; diffuseColor.rgb = vec3(.07, .08, .1); }`,
    bump: `if (carve > .01) {
        vec3 ex = dFdx(-vViewPosition), ey = dFdy(-vViewPosition), r1 = cross(ey, normal), r2 = cross(normal, ex); float ed = dot(ex, r1);
        normal = normalize(abs(ed) * normal - sign(ed) * (dh.x * r1 + dh.y * r2) * .006 * carve);
      }`,
    // vertex colour blue channel above 1 marks the cutting edge and the rim of the mirror: that is where the tell burns
    emissive: `float hot = clamp((vColor.b - 1.) * 2., 0., 1.);
      totalEmissiveRadiance += uTell.rgb * uTell.a * (hot * 7. + fres * .9) * (1. - glass);
      totalEmissiveRadiance += vec3(.55, .74, 1.) * whet * (.5 + .4 * fres) * (1. - uTell.a); // it holds what moonlight there is
      if (glass > 0.) {
        vec2 m = (vUv * 2. - 1.) * 1.05 + viewN.xy * vec2(.3, .3);
        float open = max(1. - m.x * m.x * .95, .04), y = m.y / open, tw = abs(fract(m.x * 3.2) - .5);
        float mouth = smoothstep(.8, .68, abs(y)), row = smoothstep(.1, .2, abs(y - .02)) * smoothstep(.62, .5, abs(y)) * smoothstep(.49, .38, tw);
        vec3 pic = mix(vec3(.30, .20, .22) * (.6 + .4 * m.y), mix(vec3(.10, .008, .012), mix(vec3(.62, .6, .55), vec3(.42, .29, .1), ill), row), mouth);
        totalEmissiveRadiance += pic * .8 * mix(vec3(1.), uTell.rgb, uTell.a * .4) + smoothstep(.06, .0, abs(m.x + m.y * .6 - .7)) * .12;
      }`,
  });

  const belly = { uSwallow: { value: Array.from({ length: 5 }, () => new THREE.Vector2()) } };
  const satin = dress(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.8, vertexColors: true, defines: { USE_UV: '' },
  }), 'satin', {
    rim: 0.5, key: 0.6, shade: 0.7, uniforms: { ...hurt.body, ...belly, uBrocade: { value: maps.brocade } }, head: WOUND + 'uniform sampler2D uBrocade; uniform vec2 uSwallow[5];', // x: there, y: gone bad
    rot: 'ruv = vUv * .8; grow = ill * 1.05 + (3.1 - vRest.y) * .3 * ill + max(sore.x, sick) * min(ill * 3., .6);',
    // the teeth she has swallowed show through the silk as a grin in her belly; one after the other their light goes out
    // brocade over the bones: eight figures round her, silver thread that stands up from the silk
    color: `vec2 sore = wound(vRest, .26);
      vec2 bro = texture2D(uBrocade, vec2(vUv.x * 3.6925, vUv.y * 1.6)).rg * step(2.4, vRest.y) * step(abs(vRest.x), .42) * smoothstep(.2, .12, vColor.b);
      diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .5 * bro.g), vec3(.4, .29, .3), bro.r * .55);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .5 * sore.x), vec3(.4, .35, .28), sore.y);
      vec3 inside = vec3(0.); float sick = 0., dead = 0.;
      if (vRest.z > .04) for (int i = 0; i < 5; i++) {
        float n = float(i) - 2.; vec2 sw = uSwallow[i];
        if (sw.x < .01) continue;
        vec2 d = vRest.xy - vec2(n * .066, 3.19 + n * n * .014), p = vec2(d.x + d.y * n * .12, d.y) / vec2(.033, .07);
        float root = smoothstep(-.05, -1., p.y), side = abs(p.x) / (.95 - .25 * root - .2 * smoothstep(.6, 1., p.y));
        float tooth = smoothstep(1.1, .55, side) * smoothstep(1.05, .7, abs(p.y)) * smoothstep(.0, .12, abs(p.x) - root * .3 + .06) * sw.x;
        inside = max(inside, mix(mix(vec3(.6, .56, .47), vec3(.34, .19, .05), smoothstep(0., .5, sw.y)), vec3(.0), smoothstep(.55, 1., sw.y)) * (tooth + .22 * exp(-dot(p, p) * .5) * sw.x));
        dead = max(dead, tooth * smoothstep(.4, 1., sw.y));
        sick = max(sick, exp(-dot(d, d) * 70.) * sw.y * sw.x);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .12, .04), sick * .75) * (1. - dead * .9);`,
    surface: 'roughnessFactor = mix(roughnessFactor, .3, bro.r); metalnessFactor = mix(metalnessFactor, .55, bro.r);',
    bump: `vec3 bx = dFdx(-vViewPosition), by = dFdy(-vViewPosition), b1 = cross(by, normal), b2 = cross(normal, bx);
      float bd = dot(bx, b1); normal = normalize(abs(bd) * normal - sign(bd) * (dFdx(bro.r) * b1 + dFdy(bro.r) * b2) * .0035);`,
    emissive: `float gleam = dot(normal, normalize(vec3(-.42, .34, .84))); // the long gleam of heavy silk
      totalEmissiveRadiance += (diffuseColor.rgb * 1.3 + .03) * pow(clamp(gleam, 0., 1.), 14.) * .5 * (1. - max(dk.y, dk.z)) + diffuseColor.rgb * fres * .5 + inside * .8;`,
  });

  // Overskirt and lace petticoat are the same cloth, one a little inside the other.
  const gownUniforms = { uSlit: { value: 1 }, uTorn: { value: 0 }, uCuts: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uCutN: { value: 0 } };
  const GOWN_HEAD = 'uniform sampler2D uLace; uniform float uSlit, uTorn; varying vec2 vCloth; varying float vFold;';
  const GOWN_FRAG = GOWN_HEAD + /* glsl */`
    // bends the normal as if the surface stood out by h metres
    vec3 relief(vec3 p, vec3 n, float h) {
      vec3 a = dFdx(p), b = dFdy(p), r1 = cross(b, n), r2 = cross(n, a);
      float det = dot(a, r1);
      return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) + n * 1e-9);
    }
    // where the overskirt opens in front, in shares of the way round
    float opening(vec2 c) { return min(c.x, 1. - c.x) - uSlit * (.015 + .1 * smoothstep(.02, 1., c.y)); }
    // long soft creases of heavy silk, -1..1
    float creases(vec2 c) {
      float a = c.x * 6.28318;
      return .5 * sin(a * 23. + 1.7 * sin(a * 3. + c.y * 4.) + c.y * 3.) + .32 * sin(a * 41. - 2.2 * sin(a * 5. + c.y * 6.)) + .18 * sin(a * 17. + c.y * 9. + 2. * sin(a * 7. - c.y * 5.));
    }
  `;
  // from the hem up: a thin tide line of ochre, mould behind it, and the silk falling into long shreds.
  // It climbs in tongues, so clean silk is left between them.
  const GOWN_ROT = (climb) => `ruv = vCloth * vec2(8., .9) + ${climb};
    float up = ill * 1.05 - (1. - vCloth.y) * ${climb} + (texture2D(uCrackMap, vCloth * vec2(4., .4)).b - .5) * 1.1 * min(ill * 2.5, 1.);
    up = max(up, (cut.y - 1. + ill * 1.6 + (texture2D(uCrackMap, vCloth * vec2(11., 3.)).b - .5) * .3) * smoothstep(0., .06, ill) * step(.01, cut.y)); // and out of every cut
    float tide = smoothstep(.0, .04, up) * smoothstep(.15, .05, up), mould = smoothstep(.03, .3, up) * (.45 + .55 * smoothstep(.3, .65, texture2D(uCrackMap, vCloth * vec2(17., 5.)).b));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.4, .27, .16) + vec3(.028, .018, .01), mould);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .18, .055), tide * .75); grow = min(up, .78);`;
  const gown = (name, { vertex, color, bump, emissive, shade = .8 }, extra = {}) => dress(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.6, ...extra,
  }), name, {
    uniforms: { ...gownUniforms, uLace: { value: maps.lace } },
    rest: 'vec3(uv.x * 7., uv.y * 2.6, 0.)',
    vertHead: GOWN_HEAD + ' attribute float fold;',
    vertex: `vCloth = uv; vFold = fold; float fall = smoothstep(0., .25, uv.y); ${vertex}`,
    head: GOWN_FRAG + CUTS,
    color, rot: GOWN_ROT(name === 'overskirt' ? '.95' : '1.3'),
    eaten: 'if (dk.z > .55) discard;',
    bump: `float side = gl_FrontFacing ? 1. : -1.; ${bump}`,
    emissive, shade,
  });
  // vCloth: x 0..1 around (0 = front), y 0 waist .. 1 hem
  // Heavy silk: pearl at the waist, ash mauve below, plum in the depth of the folds, silver embroidery that grows from the hem.
  const overskirt = gown('overskirt', {
    // the edges of the opening roll outwards
    vertex: `float roll = min(uv.x, 1. - uv.x) - uSlit * (.015 + .1 * smoothstep(.02, 1., uv.y));
      transformed += objectNormal * fall * (.035 + .05 * exp(-roll * roll * 3000.) * smoothstep(.1, .5, uv.y));`,
    color: /* glsl */`
      float torn = texture2D(uCrackMap, vCloth * vec2(5., 1.7)).b;
      float slit = opening(vCloth) - (torn - .5) * .012 * uTorn;
      vec4 L = texture2D(uLace, vec2(vCloth.x * 8., 1. - vCloth.y));
      float rag = smoothstep(.72, 1., vCloth.y) * (.12 + uTorn * .7);
      vec2 cut = slashed(vCloth);
      if (slit < 0. || L.b < .5 || torn < rag * .62 || cut.x < 0.) discard;
      float cr = creases(vCloth), deep = smoothstep(-.75, .7, vFold + cr * .3);
      // a braid along the opening: a cord, a row of beads, a cord
      float at = slit * (2.26 + 6.6 * vCloth.y), bead = length(vec2(at - .034, (fract(vCloth.y * 90.) - .5) * .03));
      float braid = max(smoothstep(.014, .009, abs(at - .009)), max(smoothstep(.011, .008, bead), smoothstep(.006, .003, abs(at - .059))));
      float hem = smoothstep(.45, 1., vCloth.y);
      vec3 silk = mix(vec3(.43, .345, .345), vec3(.27, .15, .18), smoothstep(.04, .55, vCloth.y));
      silk = mix(silk, vec3(.13, .042, .072), hem);
      silk *= mix(vec3(1.), vec3(.86, .66, .62), uPhase);
      silk = mix(silk * vec3(.2, .11, .17), silk, deep) * (.94 + .12 * texture2D(uCrackMap, vCloth * vec2(14., .6)).b);
      silk = mix(silk, silk * vec3(.62, .5, .58), smoothstep(.45, .1, L.r) * smoothstep(.02, .3, L.g) * .6);
      vec3 thread = vec3(.6, .54, .49) * (.45 + .55 * deep);
      float sewn = clamp(L.r * (.55 + .4 * hem) + braid + smoothstep(.055, .018, cut.x) * .85, 0., 1.);
      diffuseColor.rgb = mix(silk, thread, sewn);
      if (!gl_FrontFacing) diffuseColor.rgb *= vec3(.32, .2, .26);`,
    bump: `float h = cr * .022 * (.2 + .8 * vCloth.y) + L.r * .004 + braid * .006 + sin(vCloth.x * 540. + 2. * sin(vCloth.x * 63.)) * .0035 * smoothstep(.24, .0, vCloth.y);
      normal = relief(-vViewPosition, normal, h * side);
      roughnessFactor = mix(.4, .3, sewn) + .12 * hem;`,
    // shot silk: it turns rose where it bends away from you
    emissive: `float bend = 1. - abs(dot(normal, viewN));
      totalEmissiveRadiance += diffuseColor.rgb * (fres * .8 + bend * bend * vec3(.34, .2, .3)) * (1. - max(dk.x, dk.y));`,
  });
  // Six and a half flounces of old ivory lace, each gathered under the one above.
  const petticoat = gown('petticoat', {
    vertex: `float ty = uv.y * 6.5 + .5, tf = fract(ty + 1e-4), ti = floor(ty + 1e-4), ta = uv.x * 6.28318;
      transformed += objectNormal * fall * (-.075 + .04 * smoothstep(0., .8, tf) + sin(ta * (38. + ti * 5.) + 1.5 * sin(ta * 7. + ti)) * .016 * tf);`,
    color: /* glsl */`
      float ty = vCloth.y * 6.5 + .5, tf = fract(ty), ti = floor(ty), ta = vCloth.x * 6.28318;
      vec2 per = vec2(8. + ti * 2., -.55);
      vec4 L = textureGrad(uLace, vec2(vCloth.x * per.x + ti * .37, (1. - tf) * .55 + .004), dFdx(vCloth) * per * vec2(1., 6.5), dFdy(vCloth) * per * vec2(1., 6.5));
      L.r *= smoothstep(.55, .66, tf); // plain silk above, lace only along its hem
      float torn = texture2D(uCrackMap, vCloth * vec2(4., 1.3) + .3).b, below = step(L.b, .5);
      if (vCloth.y > .93 && (below > .5 || torn < uTorn * .55)) discard;
      vec2 cut = slashed(vCloth);
      float ruff = sin(ta * (38. + ti * 5.) + 1.5 * sin(ta * 7. + ti)), under = mix(.35, 1., smoothstep(.0, .26, tf)) * (1. - .75 * below);
      vec3 ivory = mix(vec3(.9, .87, .87), vec3(.7, .56, .62), smoothstep(.4, 1., vCloth.y));
      vec3 lace = ivory * mix(.8, 1.12, L.r) * mix(1., .72 + .28 * max(L.g, L.r), smoothstep(.55, .7, tf));
      diffuseColor.rgb = lace * mix(vec3(.5, .42, .48), vec3(1.), under * (.9 + .1 * ruff) * (.75 + .25 * smoothstep(-.8, .4, vFold)));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.4 + vec3(.1, .08, .065), smoothstep(.06, -.02, cut.x)); // pale where the silk over it gapes
      if (!gl_FrontFacing) diffuseColor.rgb *= .35;`,
    bump: `normal = relief(-vViewPosition, normal, (ruff * .006 + creases(vCloth) * .012) * side); roughnessFactor = .7;`,
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (fres * .5 + .16 * vec3(.85, .92, 1.1) * (1. - max(dk.x, dk.y)));',
    shade: .45,
  });

  // Platinum hair: dark at the root and underneath, each hair a little lighter or darker than the next, a highlight that
  // runs along it. hair: the locks round her forehead, hairLong: what hangs from the guides (hair.js), hairCap: the scalp.
  const ALONG = `vec3 hT = normalize(dFdx(vViewPosition) * dFdx(HV) + dFdy(vViewPosition) * dFdy(HV) + 1e-9);`;
  // whole locks go brown while others stay pale, and it always climbs from the ends
  const HAIR_ROT = `float lk = fract(sin(lock * 12.9898) * 43758.5); grow = ill * (.7 + .5 * lk) - (1. - along) * (1.05 - .25 * ill) + (.5 - streak) * .25 * ill; grow = min(grow, .42 + .3 * lk);`;
  const hair = dress(new THREE.MeshStandardMaterial({
    map: maps.hair, color: 0xf6f2ee, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.4, envMapIntensity: 0.45,
  }), 'hair', { rim: 0.4, key: 0.85, edge: 0.35, shade: 0.08, thru: 0.4, rot: `ruv = vMapUv * vec2(1.7, .45); float lock = floor(vRest.x * 9.), along = 1. - vMapUv.y;${HAIR_ROT}`,
    color: 'float streak = diffuseColor.r, hDeep = .8; diffuseColor.rgb = vec3(.64, .65, .68) * mix(.5, 1.12, streak) * mix(vec3(.7, .67, .67), vec3(1.), smoothstep(1., .75, vMapUv.y));', emissive: ALONG.replaceAll('HV', 'vMapUv.y') + HAIR_LIGHT });
  const hairLong = dress(new THREE.MeshStandardMaterial({
    map: maps.hair, color: 0xf6f2ee, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.4, envMapIntensity: 0.45,
  }), 'hairlong', { rim: 0.4, key: 0.85, edge: 0.35, shade: 0.08, thru: 0.4, uniforms: hairUniforms, vertHead: HAIR_HEAD, rest: 'vec3(0.)',
    normal: 'hairGrow(cameraPosition); objectNormal = hairN;', vertex: 'transformed = hairP; vRest = vec3(hairA.x * .13 + hairB.x * .1, position.y * 1.6, hairA.w * .2);',
    head: 'varying vec3 vHairT; varying vec4 vHair;',
    color: `float streak = mix(diffuseColor.r, fract(vHair.y * 91.7), .45), hDeep = mix(.25, 1., vHair.z) * smoothstep(-.05, .3, vHair.x);
      diffuseColor.rgb = vec3(.64, .65, .68) * mix(.5, 1.16, streak) * mix(vec3(.36, .35, .38), vec3(1.), smoothstep(.0, .6, vHair.z)) * mix(vec3(.7, .67, .67), vec3(1.), smoothstep(0., .2, vHair.x));`,
    rot: `ruv = vec2(vHair.w * .31 + vMapUv.x * .12, vHair.x * .6); float lock = vHair.w, along = vHair.x;${HAIR_ROT}`,
    emissive: 'vec3 hT = normalize((viewMatrix * vec4(vHairT, 0.)).xyz);' + HAIR_LIGHT });

  const hairCap = dress(new THREE.MeshStandardMaterial({
    color: 0xc6c1be, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.45, defines: { USE_UV: '' },
  }), 'haircap', { rim: 0.4, key: 0.85, edge: 0.4, shade: 0.08, rot: 'ruv = vUv * vec2(.5, .4); grow = ill * .6;', color: `float streak = texture2D(uCrackMap, vec2(vUv.x * 1.7, vUv.y * .03)).b * .4 + texture2D(uCrackMap, vec2(vUv.x * 5.3, vUv.y * .05)).b * .6, hDeep = .8;
      streak = smoothstep(.25, .75, streak); diffuseColor.rgb = vec3(.64, .65, .68) * (.5 + .42 * streak);
      diffuseColor.rgb *= mix(vec3(.42, .36, .36), vec3(1.), smoothstep(.0, .05, abs(vUv.y)));`, emissive: ALONG.replaceAll('HV', 'vUv.y') + HAIR_LIGHT });
  const feeler = dress(new THREE.MeshStandardMaterial({ color: 0xcdbfae, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6, vertexColors: true }), 'feeler', { edge: 0.4, rot: 'grow = ill * .9;' });
  // The light round her head: a cold ring behind the halo, an ember once the mask is off, and hardly there when she is rotten.
  const nimbus = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 q; varying float seen; void main(){ q = position.xy; vec4 p = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * vec3(0., 0., 1.)); seen = smoothstep(.1, .8, abs(dot(n, normalize(p.xyz)))) * smoothstep(1.5, 4.5, -p.z); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 q; varying float seen; uniform float uTime, uPhase, uRot, uDissolve; uniform sampler2D uCrackMap;
      void main(){
        float r = length(q), a = atan(q.y, q.x) / 6.2832, out1 = max(r - .68, 0.), in1 = max(.68 - r, 0.);
        float beams = texture2D(uCrackMap, vec2(a * 3., uTime * .012)).b * texture2D(uCrackMap, vec2(a * 5. + .3, .4 - uTime * .009)).b * 2.6;
        float k = exp(-in1 * 9.) * step(r, .68) + exp(-out1 * 6.5) * step(.68, r) * (.35 + beams);
        k = (k * .62 + .07 * smoothstep(.7, .2, r)) * smoothstep(1.5, 1.0, r) * (.92 + .08 * sin(uTime * 1.7));
        vec3 c = mix(vec3(.5, .72, 1.), vec3(1., .3, .16), uPhase);
        gl_FragColor = vec4(c * k * seen * (1. - .6 * uRot) * (1. - uDissolve), 1.);
      }`,
  });
  // one for single things and one for the rays, which are instanced: shared, three.js would switch programs twice a picture
  const [plainSilver, raySilver] = [0, 1].map(() => dress(new THREE.MeshStandardMaterial({ color: 0xd4d9e2, roughness: 0.26, metalness: 1, envMapIntensity: 1.9 }), 'plainsilver', { emissive: 'totalEmissiveRadiance += vec3(.1, .14, .2) * (1. - dk.x);', rot: 'ruv = vRest.xy * .9; grow = ill * .8;' }));
  const shilling = dress(new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.32, metalness: 0.9, bumpMap: coinMaps(128), bumpScale: 2, envMapIntensity: 1.6 }), 'shilling', { rot: 'ruv = vRest.xz * .9; grow = ill * .8;' }); // his, see buildNecklace
  // sleeves: the same lace, cut into ribbons
  const sleeve = dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 }), 'sleeve', {
    uniforms: { uLace: { value: maps.sleeve } }, vertHead: 'varying vec2 vCloth;', vertex: 'vCloth = uv;', head: 'varying vec2 vCloth; uniform sampler2D uLace;',
    rest: 'vec3(uv * 3., 0.)',
    rot: 'ruv = vCloth * vec2(1.9, .5); grow = min(ill * 1.4 - vCloth.y * .8, .8);', eaten: 'if (dk.z > .55) discard;',
    // gossamer: pearl where it leaves the elbow, dusty mauve below, a deep border of pale lace
    color: `vec4 L = texture2D(uLace, vec2(vCloth.x * 2., vCloth.y));
      float torn = texture2D(uCrackMap, vCloth * vec2(1.6, 1.1)).b;
      if (L.b < .5 || (vCloth.y < .16 && torn < .2 - vCloth.y)) discard;
      vec3 silk = mix(vec3(.33, .21, .25), vec3(.66, .57, .57), smoothstep(.05, .8, vCloth.y));
      silk *= .82 + .36 * texture2D(uCrackMap, vCloth * vec2(9., .5)).b;
      diffuseColor.rgb = mix(silk, vec3(.86, .8, .75), clamp(L.r * .8 + L.g * .25 + smoothstep(.485, .494, abs(vCloth.x - .5)) * .6, 0., 1.));
      if (!gl_FrontFacing) diffuseColor.rgb *= vec3(.76, .66, .7);`,
    // thin cloth glows where it turns away
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * fres * .5 + diffuseColor.rgb * vec3(.5, .6, .85) * pow(1. - abs(dot(normal, viewN)), 1.5) * .16;',
  });

  const furSway = { value: new THREE.Vector3() };
  // Moth plumes: pale at the tip, dark where they grow, leaning with the wind.
  const plume = dress(new THREE.MeshStandardMaterial({
    map: maps.plume, color: 0xe9e2dc, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.35, envMapIntensity: 0.55, vertexColors: true,
  }), 'plume', {
    key: 0.9, edge: 0.5, shade: 0.4, thru: 1,
    vertHead: 'uniform vec3 uFurSway;', uniforms: { uFurSway: furSway },
    vertex: `float pk = 1. - uv.y; transformed += uFurSway * pk * pk * .16 + objectNormal * sin(uTime * 2.6 + position.x * 9. + position.y * 7.) * pk * pk * .006;`,
    rot: 'ruv = vRest.xz * .9 + vMapUv * .2; grow = ill * 1.25 - vMapUv.y * .35;',
    color: /* glsl */`
      float pt = 1. - vMapUv.y;
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.33))), diffuseColor.rgb, .7);
      diffuseColor.rgb *= mix(vec3(.24, .21, .22), vec3(1.3, 1.22, 1.2), smoothstep(.04, .9, pt)); // ash, so that it frames the mask
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.1, .2, .2), vec3(1., .74, .7), smoothstep(.2, .9, pt)), uPhase * .85);`,
    emissive: 'totalEmissiveRadiance += vec3(.5,.62,.85) * fres * pt * .25;',
  });

  const wingUniforms = {
    uBendU: { value: new THREE.Vector4() }, uBendL: { value: new THREE.Vector4() },
    uTatter: { value: new THREE.Vector2(0.06, 0.06) }, uMoon: { value: new THREE.Vector3(-0.3, 0.45, -0.85) },
    uEyeU: { value: new THREE.Vector4() }, uEyeL: { value: new THREE.Vector4() }, uWingGlow: { value: 0 },
    uWingMap: { value: maps.wing.userData.detail }, uSlits: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uSlitIn: { value: new Float32Array(8) },
  };
  for (const [k, key] of [['upper', 'uEyeU'], ['lower', 'uEyeL']]) {
    const [x, y, r] = WINGS[k].eye, a = wingAtlasUV(k, x, y), b = wingAtlasUV(k, x + r, y + r);
    wingUniforms[key].value.set(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  }
  // wing attribute: x span 0..1, y distance to the edge 0..1, z +1 left / -1 right, w 0 upper / 1 lower
  const WING_BEND = /* glsl */`
    float wSpan = wing.x, wSide = wing.z;
    vec4 wb = wing.w > .5 ? uBendL : uBendU;          // x: curl L, y: curl R, z: twist L, w: twist R
    float curl = wSide > 0. ? wb.x : wb.y, twist = wSide > 0. ? wb.z : wb.w;
    float wt = uTime * 2.3 + wing.w * 1.3 + wSide * .4;
    float ripple = sin(wt * 2.1 - wSpan * 5.) * .045 * wSpan + sin(wt * 3.7 - wSpan * 9. + wingAt.y * 2.) * .02 * wSpan;
    float wa = atan(wingAt.y, wingAt.x), pleat = wa * 21. + wing.w * 2.;   // folded like a fan, a fold between every two veins
    float off = curl * wSpan * wSpan + twist * wingAt.y * wSpan * .35 + ripple - wingAt.y * wingAt.y * .035 * wSpan + sin(pleat) * .03 * wSpan;
    float slope = 2. * curl * wSpan / 3.4 + cos(wt * 2.1 - wSpan * 5.) * -.05;
  `;
  const wing = dress(new THREE.MeshStandardMaterial({
    map: maps.wing, color: 0xffffff, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.45,
  }), 'wing', {
    uniforms: wingUniforms, rest: 'vec3(wingAt * vec2(wing.z, 1.), wing.w)', edge: 0.45, key: 0.35,
    vertHead: 'attribute vec4 wing; attribute vec2 wingAt; uniform vec4 uBendU, uBendL; varying vec4 vWing;',
    normal: `${WING_BEND} vec3 wn = vec3(-slope * wSide, .07 * wingAt.y - twist * .3 * wSpan, 1.);
      wn.xy -= vec2(-sin(wa) * wSide, cos(wa)) * cos(pleat) * .2; objectNormal = normalize(wing.y > 1.5 ? objectNormal + vec3(wn.xy, 0.) : wn);`,
    vertex: 'vWing = wing; transformed.z += off;',
    // vWing.y: 0..1 on the membrane, 2 on a vein, 3 in the fur. uSlits: where he cut through, and in which wing
    head: `varying vec4 vWing; uniform vec2 uTatter; uniform vec3 uMoon; uniform vec4 uEyeU, uEyeL; uniform float uWingGlow; uniform vec4 uSlits[8]; uniform float uSlitIn[8]; uniform sampler2D uWingMap;
      float wingH(vec2 uv) { vec3 h = texture2D(uWingMap, uv).rgb; return h.r * .02 + h.g * .0045; }`,
    color: /* glsl */`
      vec3 wm = texture2D(uWingMap, vMapUv).rgb;
      float rib = step(1.5, vWing.y), fur = step(2.7, vWing.y), film = 1. - rib;
      float tat = (vWing.z > 0. ? uTatter.x : uTatter.y) + uRot * .2;
      float hole = texture2D(uCrackMap, vRest.xy * .33).b * .65 + texture2D(uCrackMap, vRest.xy * 1.1).b * .35;
      // the membrane goes first, the veins stand a while longer, like the ribs of a dead leaf
      float keep = min(vWing.y, 1.) * .55 + hole - tat + wm.r * film * .09 + rib * (.02 + .3 * smoothstep(1.05, .3, vWing.x)), me = vWing.z * (1. + step(.5, vWing.w));
      float worn = wm.b + (wm.g - .35) * .7;               // the outline frays along the scales
      if (vWing.y < 2.2 && worn < mix(.5, .12, rib)) discard;
      for (int i = 0; i < 8; i++) {
        if (abs(uSlitIn[i] - me) > .5) continue;
        vec2 a = uSlits[i].zw, d = vRest.xy - uSlits[i].xy;
        float s2 = dot(a, a) + 1e-6, s = sqrt(s2), l = dot(d, a) / s2;
        keep = min(keep, .22 + (max(abs(a.x * d.y - a.y * d.x) / s - s * .15 * (1. - l * l), (abs(l) - 1.) * s) + (hole - .5) * .16 + (wm.g - .3) * .05) * .9);
      }
      if (keep < .22) discard;
      float burn = smoothstep(.29, .22, keep);
      vec3 albedo = diffuseColor.rgb;
      albedo *= mix(1., .5 + .5 * smoothstep(.05, .55, vWing.x), film * .55);                    // darker into the root
      albedo = mix(albedo, mix(vec3(.2, .12, .13), vec3(.46, .38, .31), uPhase), (rib - fur) * .75);   // bare, they are pale as bone
      albedo = mix(albedo, vec3(.42, .37, .34) * (.55 + wm.g * .9), fur * .8);
      float lum = dot(albedo, vec3(.35, .45, .2));
      // unmasked: burnt umber and wine, islands of bone where the powder still holds
      float blot = smoothstep(.40, .60, texture2D(uCrackMap, vRest.xy * .21 + vRest.z * .4 + .13).b + (hole - .5) * .55);
      vec3 ill2 = mix(mix(vec3(.020, .008, .013), vec3(.125, .045, .050), smoothstep(.04, .7, lum)), albedo * vec3(.62, .55, .47), blot * smoothstep(.12, .4, lum));
      ill2 = mix(ill2, vec3(.10, .012, .018), wm.r * .55 * film);
      albedo = mix(albedo, ill2, uPhase * .94 * (1. - (rib - fur)));
      diffuseColor.rgb = albedo * .92 * (1. - burn * .8);`,
    surface: 'roughnessFactor = mix(roughnessFactor, .5, wm.g * film * .6);',
    // veins and scales in relief
    bump: `{
      vec3 bx = dFdx(-vViewPosition), by = dFdy(-vViewPosition), b1 = cross(by, normal), b2 = cross(normal, bx); float bd = dot(bx, b1), h0 = wingH(vMapUv);
      vec3 bg = sign(bd) * ((wingH(vMapUv + dFdx(vMapUv)) - h0) * b1 + (wingH(vMapUv + dFdy(vMapUv)) - h0) * b2) * film;
      bg *= min(1., .9 * abs(bd) / max(length(bg), 1e-9)); normal = normalize(abs(bd) * normal - bg);
    }`,
    // eaten from the edge inwards; the tooth in each wing-eye goes bad as well
    rot: `ruv = vRest.xy * .3 + vRest.z * .37; vec4 RE = vWing.w > .5 ? uEyeL : uEyeU; float rr = length((vMapUv - RE.xy) / RE.zw);
      grow = ill * mix(2., 1.25, uPhase) - smoothstep(0., .8, vWing.y) * .55 + smoothstep(.5, .22, keep) * min(ill * 2., .4) - rib * .2;
      if (rr < .8) { ruv *= 2.6; grow = ill * .8; }`,
    eaten: 'if (dk.z > .5 && rr > .8 && rib < .5 && wm.r < .4) discard; albedo = rotten(albedo, dk);',
    emissive: /* glsl */`
      // moon behind the membrane: it shines through where the wing is thin, not through veins, fur and the dark bands
      vec3 mv = normalize((viewMatrix * vec4(uMoon, 0.)).xyz);
      float thin = film * (1. - .8 * wm.r) * (.65 + .7 * wm.g), behind = pow(clamp(dot(-viewN, mv) * .5 + .5, 0., 1.), 2.);
      float through = behind * abs(dot(normal, mv)) + .55 * clamp(-dot(normal, mv), 0., 1.);
      vec3 glowC = mix(vec3(.98, .92, .86), vec3(1., .46, .26), uPhase);
      vec4 E = vWing.w > .5 ? uEyeL : uEyeU;
      vec2 ed = (vMapUv - E.xy) / E.zw; float er = length(ed);
      totalEmissiveRadiance += (albedo * albedo * 1.35 + albedo * .06) * glowC * through * thin * (1. - .4 * uPhase);
      // powder: a cool sheen at a flat angle, single scales that catch the light close by
      float sheen = pow(1. - abs(dot(normal, viewN)), 2.5) * film;
      totalEmissiveRadiance += (vec3(.32, .36, .46) * lum + .012) * sheen * (1. - .75 * uPhase) * (1. - dk.y);
      float eye = (smoothstep(.8, .55, er) * .7 + smoothstep(.12, .0, abs(er - .76))) * film;
      // unmasked, the mark is a black tooth in a burning eye, and the holes in it let the fire through
      eye *= 1. - .92 * uPhase * smoothstep(.45, .7, lum) * smoothstep(.62, .5, er) * (1. - dk.z);
      float tooth = smoothstep(.35, .6, dot(texture2D(map, vMapUv).rgb, vec3(.35, .45, .2))) * smoothstep(.62, .5, er);
      totalEmissiveRadiance += tooth * film * vec3(.30, .27, .22) * (1. - uPhase * .5) * (1. - dk.y);                  // it carries across the arena
      totalEmissiveRadiance += mix(vec3(.4, 1., .85) * (uWingGlow * 2.6 + .012), vec3(1., .2, .07) * (uWingGlow * 2.6 + .085), uPhase) * eye * (1. - tooth * .7);
      totalEmissiveRadiance += vec3(1., .25, .09) * burn * uPhase * (.35 + .4 * wm.g);`,
  });

  const flesh = dress(new THREE.MeshPhysicalMaterial({
    color: 0x8a1d2a, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.14, envMapIntensity: 0.9, vertexColors: true, side: THREE.DoubleSide, defines: { USE_UV: '' },
  }), 'flesh', {
    rim: 0.5, key: 0.6, edge: 0.5,
    rot: 'ruv = vUv * vec2(1.1, 1.3); grow = ill * .5;',
    color: `float deepIn = smoothstep(.5, .95, vUv.y), wet = texture2D(uCrackMap, vUv * vec2(3., 1.2)).b;
      float fibre = texture2D(uCrackMap, vec2(vUv.x * 9., vUv.y * .35)).b * .6 + texture2D(uCrackMap, vec2(vUv.x * 23., vUv.y * .5 + .3)).b * .4;
      float outside = smoothstep(.36, .2, vUv.y);
      diffuseColor.rgb *= mix(.72 + .5 * wet, .35 + 1.3 * smoothstep(.32, .68, fibre), outside);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .24), outside * smoothstep(.62, .74, fibre) * .55); // sinew
      float vein = smoothstep(.17, .02, texture2D(uCrackMap, vUv * vec2(2., 2.6)).g) * (1. - outside);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.4, .12, .3), vein * .55);`,
    surface: 'dk.y = max(dk.y, deepIn);',
    bump: `vec3 fx = dFdx(-vViewPosition), fy = dFdy(-vViewPosition); float fh = (fibre * outside * 1.4 + wet * .5) * .012;
      vec3 f1 = cross(fy, normal), f2 = cross(normal, fx); float fd = dot(fx, f1);
      vec3 fg = sign(fd) * (dFdx(fh) * f1 + dFdy(fh) * f2);
      normal = normalize(abs(fd) * normal - fg * min(1., .7 * abs(fd) / max(length(fg), 1e-9)) + 1e-12);`,
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .22, .2) * .22 * (1. - deepIn);',
  });
  const spit = dress(new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.06, transparent: true, opacity: 0.55, envMapIntensity: 1.8, depthWrite: false }), 'spit', { rot: 'grow = 0.;', edge: 0.4 });

  // Every tooth at its own pace (attribute seed), from the gum up. Those in the maw (seed above 1) stay the palest thing
  // on her: stained at the neck, one in six gone black, and dark only where they stand deep in the throat.
  const enamel = dress(new THREE.MeshPhysicalMaterial({
    color: 0xeae2cf, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 0.9,
  }), 'enamel', {
    hard: 1, key: 0.8, shade: 0.4,
    vertHead: 'attribute float seed; varying float vSeed;', vertex: 'vSeed = seed;', head: 'varying float vSeed;',
    color: `float inMaw = step(1., vSeed), up01 = vRest.y; vec2 euv = vec2(atan(vRest.z, vRest.x) * .16 + vSeed * 3.7, up01 * .55 + vSeed);
      float ridge = texture2D(uCrackMap, euv * vec2(3.2, .22)).b, craze = smoothstep(.09, .015, texture2D(uCrackMap, euv * .8).g);
      diffuseColor.rgb *= .88 + .24 * ridge;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.62, .5, .4), craze * .5);
      diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.3, .1, .09), vec3(1.), smoothstep(-.1, .15, up01)), inMaw); // the gum's shadow on its neck
      diffuseColor.rgb *= mix(1., mix(.3, 1., smoothstep(.3, .13, abs(vRest.x)) * .75 + .25 * smoothstep(.0, .4, up01)), inMaw); // and the next tooth's on its side
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.84, .92, 1.02), smoothstep(.34, .5, up01));`,
    rot: `rp += fract(vSeed) * vec3(37., 11., 23.); float own = fract(vSeed * 7.3);
      low = smoothstep(.4, -.1, vRest.y) * mix(1., .8, inMaw);
      grow = ill * mix(.4 + .5 * own, .11 + .14 * own + .5 * step(.87, own), inMaw);`,
    surface: 'dk.y = max(dk.y, inMaw * (1. - smoothstep(.05, .75, vColor.r)));',
    emissive: 'totalEmissiveRadiance += vec3(.16, .13, .09) * diffuseColor.rgb;' });

  // Black glass with a burning iris: fibres, a dark ring round it, a slit that widens in the second half, wet light on top.
  const eye = new THREE.ShaderMaterial({
    uniforms: { ...U, ...gaze },
    vertexShader: 'varying vec3 q; varying vec3 vN; void main(){ q = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 q; varying vec3 vN; uniform vec2 uLook; uniform float uBlink, uTime, uPhase; uniform vec3 uIris;
      uniform float uDissolve; uniform sampler2D uCrackMap;
      void main(){ if (length(q.xy) > 1.1 - uDissolve * 1.8) discard;
        vec2 e = q.xy * vec2(1.3, 1.2), p = e - uLook * vec2(.42, .2); float r = length(p), a = atan(p.y, p.x);
        float fl = .92 + .08 * sin(uTime * 9.) * sin(uTime * 3.1);
        float fibre = texture2D(uCrackMap, vec2(a * .95, r * .35)).b * .6 + texture2D(uCrackMap, vec2(a * 2.07, r * .22 + .4)).b * .4;
        float disc = smoothstep(.43, .38, r), slit = length(p * vec2(2.5 - uPhase * .9, 1.)), pupil = smoothstep(.24, .17, slit);
        vec3 c = mix(vec3(.012, .009, .016), vec3(.05, .02, .035), smoothstep(.55, 1., length(e)));
        c += uIris * disc * (.3 + .8 * smoothstep(.36, .75, fibre)) * mix(1.3, .45, smoothstep(.18, .41, r));
        c += uIris * exp(-pow((slit - .27) * 14., 2.)); // the rim of the pupil burns
        c *= 1. - pupil * .93;
        c += uIris * .025 / (r * r * 5. + .25);
        c *= fl * smoothstep(.75, .3, q.y); // the lid throws a shadow
        c += vec3(.75, .9, 1.) * smoothstep(.1, .05, length((e - vec2(-.16, .2)) * vec2(1., 1.25))) * 1.2 + vec3(.3, .4, .5) * smoothstep(.07, .02, length(e - vec2(.2, -.16)));
        float edge = mix(.85, -.8, uBlink) + e.x * e.x * .15, lid = smoothstep(-.01, .01, q.y - edge); // she can close them
        vec3 skin = vec3(.2, .12, .17) * (.55 + .5 * vN.y) + vec3(.1) * pow(max(vN.z, 0.), 8.);
        gl_FragColor = vec4(mix(c, mix(vec3(.01), skin, smoothstep(.0, .06, q.y - edge)), lid), 1.); }`,
  });

  return {
    maps, env, uniforms: U, maskUniforms, telegraph, hurt, belly, gownUniforms, wingUniforms, furSway,
    porcelain, mask, silver, plainSilver, raySilver, nimbus, shilling, satin, overskirt, petticoat, sleeve, hair, hairLong, hairCap, feeler, plume, wing, flesh, spit, enamel, eye,
  };
}
