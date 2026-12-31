// The linen. One mesh for the whole plain, its own cheap light model, live ripples, dents, stitches and rips.
import * as THREE from 'three';
import { noise, fbm, smooth, clamp } from './noise.js';
import { AIR_GLSL, air } from './atmosphere.js';
import { bakeCreases, bakeWeave, bakeStitch, drawMotto, drawCrest } from './bake.js';

export const RADIUS = 26;
export const RIPPLES = 8;
const STATE_SPAN = 60;      // metres covered by the rip / dent / stain map

const ridge = (x, sharp) => Math.pow(1 - Math.abs(Math.sin(x)), sharp);

// height of the resting sheet
export function sheetHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = noise(x * .085 + 3.3, z * .085) * .11 + noise(x * .21, z * .21 + 8) * .045;
  if (r < 13) return h;
  const a = Math.atan2(x, -z);                                   // 0 = towards the moon
  const wob = noise(Math.cos(a) * 3.1 + 5, Math.sin(a) * 3.1);
  const gather = ridge(a * 17 + wob * 3.4 + r * .012, 2.2);       // pleats pulled towards the middle
  h += smooth(14, 27, r) * gather * .16;
  if (r < 24.5) return h;
  const moonside = smooth(.95, .22, Math.abs(a));                 // lower towards the moon: the horizon stays open
  const rim = smooth(25.2, 34 + wob * 3, r) * smooth(74, 38, r);
  h += rim * (2.5 + wob * 1.3 + gather * 1.5) * (1 - moonside * .52);
  const out = smooth(31, 68, r);
  if (out > 0) {
    const w1 = fbm(x * .016 + 4, z * .016) * 3.1, w2 = fbm(x * .021 - 9, z * .021 + 3) * 2.6;
    const big = ridge(z * .046 + x * .011 + w1, 1.45), mid = ridge(x * .072 - z * .038 + w2, 1.7);
    const small = ridge(z * .15 + x * .05 + w1 * 2.4, 2.0) * smooth(150, 60, r);
    h += out * ((big * 9.5 + mid * 4.6) * (1 - moonside * .60) + small * 1.25 + noise(x * .02, z * .02) * 2.2 - .6);
  }
  return h;
}

const VERT = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
attribute vec3 aBake;
uniform vec4 uRip[ ${RIPPLES} ];      // x, z, age, strength
uniform float uTime;
varying vec3 vW, vN, vBake;
void main() {
  vec3 p = position; vec3 n = normal;
  float r = length( p.xz );
  float inside = 1. - smoothstep( 30., 46., r );
  float h = 0.; vec2 g = vec2( 0. );
  if ( inside > 0. ) for ( int i = 0; i < ${RIPPLES}; i++ ) {
    vec4 q = uRip[ i ]; if ( q.w == 0. ) continue;
    vec2 d = p.xz - q.xy; float l = max( length( d ), .001 );
    float x = l - q.z * 13.; float w = 1.5;
    float amp = q.w * exp( -q.z * 1.5 ) * exp( -x * x / ( w * w ) );
    float c = cos( x * 2.1 ), s = sin( x * 2.1 );
    h += amp * c; g += d / l * amp * ( -2. * x / ( w * w ) * c - 2.1 * s );
  }
  p.y += h * inside; n = normalize( n + vec3( -g.x, 0., -g.y ) * inside );
  vW = p; vN = n; vBake = aBake;
  vec4 worldPosition = vec4( p, 1. );
  vec3 transformedNormal = ( viewMatrix * vec4( n, 0. ) ).xyz;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`;

const FRAG = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#define MOTTO_R 22.35
#define MOTTO_H 1.75
#define CREST_R 6.6
uniform sampler2D uCrease, uWeave, uState, uMotto, uCrest;
uniform float uMaw, uTime, uGlow, uDetail, uWash;
varying vec3 vW, vN, vBake;
${AIR_GLSL}
void main() {
  vec3 toCam = cameraPosition - vW; float dist = length( toCam ); vec3 V = toCam / dist;
  float r = length( vW.xz );
  vec3 N = normalize( vN );
  // --- creases at two sizes, then the weave itself up close
  vec2 p = vW.xz, px = dFdx( p ), py = dFdy( p );
  vec4 c1 = texture2D( uCrease, p * .046 );
  vec4 c2 = texture2D( uCrease, vec2( p.x * .8 + p.y * .6, p.y * .8 - p.x * .6 ) * .137 + .31 );
  float rough = 1. + smoothstep( 24., 40., r ) * .9;
  vec2 s2 = c2.xy - .5; s2 = vec2( s2.x * .8 - s2.y * .6, s2.x * .6 + s2.y * .8 );
  vec2 sl = ( c1.xy - .5 ) * .78 * rough + s2 * .46;
  float ao = vBake.x * ( .62 + .38 * smoothstep( .1, .62, c1.b * .6 + c2.b * .4 ) );
  vec4 wv = texture2D( uWeave, p * .62 );
  float near = exp( -dist * .17 );
  sl += ( wv.xy - .5 ) * 1.35 * near;
  vec3 alb = vec3( .165, .195, .275 ) * ( .90 + .16 * c1.a ) * mix( 1., .78 + .30 * wv.b + .08 * wv.a, near );
  // slubs: here and there a thicker thread, along and across, all the way to the horizon of the arena
  float slub = texture2D( uCrease, vec2( p.x * .035, p.y * 1.7 ) ).b + texture2D( uCrease, vec2( p.x * 1.7, p.y * .035 ) + .37 ).b;
  alb *= .90 + .20 * smoothstep( .35, 1.15, slub );
  // the sheet lay folded in a drawer for years: pressed lines both ways
  vec2 fq = ( fract( p / 7.4 + .5 ) - .5 ) * 7.4 + ( c1.b - .5 ) * .16, fs = sign( fract( p / 14.8 + .25 ) - .5 );
  vec2 press = exp( -abs( fq ) * 5. ) * fs; sl += press * .34 * rough; ao *= 1. - .22 * max( exp( -fq.x * fq.x * 260. ), exp( -fq.y * fq.y * 260. ) );
  // and it is sewn together from widths of cloth: a flat seam with two rows of stitches
  float across = abs( p.x + 3.7 + ( c1.b - .5 ) * .12 ) , wide = mod( across + 5.6, 11.2 ) - 5.6, aw = max( fwidth( p.x ), .004 );
  if ( abs( wide ) < .3 ) {
    float body = smoothstep( .105 + aw, .105 - aw, abs( wide ) ), lie = smoothstep( .10, .0, abs( abs( wide ) - .115 ) );
    sl.x += sign( wide ) * lie * .5; ao *= 1. - .35 * lie * ( 1. - body );
    float row = smoothstep( .014 + aw, .014 - aw, abs( abs( wide ) - .07 ) ) * smoothstep( .36, .30, abs( fract( p.y * 7. ) - .5 ) ) * exp( -dist * .07 );
    alb = mix( alb * ( 1. + .10 * body ), vec3( .40, .43, .52 ), row * .8 ); sl += vec2( sign( abs( wide ) - .07 ), 0. ) * row * .35;
  }
  float gloss = .34, metal = 0.; vec3 emi = vec3( 0. );
  // --- embroidery: the motto round the ring and the crest in the middle
  float inkMask = 0.;
  if ( r > MOTTO_R - MOTTO_H * .5 && r < MOTTO_R + MOTTO_H * .5 ) {
    float a = atan( p.x, -p.y ) / 6.2831853 + .5;                 // 0..1 clockwise seen from above
    float u = a * 4.; float row = floor( u );
    vec2 uv = vec2( fract( u ), ( row > 1.5 ? row - 2. : row ) * .5 + ( .5 - ( ( r - MOTTO_R ) / MOTTO_H + .5 ) * .5 ) );
    uv.y = 1. - uv.y;
    vec2 er = normalize( p ), et = vec2( -er.y, er.x );
    vec4 e = textureGrad( uMotto, uv, vec2( dot( px, et ) * .0285, dot( px, er ) * .2857 ) * .8, vec2( dot( py, et ) * .0285, dot( py, er ) * .2857 ) * .8 );
    inkMask = e.r; vec2 s = ( e.ba - .5 ) * 2.4 / ( 1. + dist * .05 ); sl = mix( sl, sl * .4 + et * s.x + er * s.y, e.r );
    alb *= mix( 1., .62 + .5 * e.g, e.r );
  } else if ( r < CREST_R ) {
    vec4 e = texture2D( uCrest, p / CREST_R * vec2( .5, -.5 ) + .5 );
    inkMask = e.r; sl = mix( sl, sl * .4 + ( e.ba - .5 ) * vec2( 3.4, -3.4 ), smoothstep( 0., .6, e.r + abs( e.b - .5 ) + abs( e.a - .5 ) ) );
    alb *= mix( 1., .62 + .5 * e.g, e.r );
  }
  inkMask *= 1. - .55 * smoothstep( 9., 30., dist );                      // silver thread: a glint nearby, not a neon sign far away
  ao *= 1. - .45 * inkMask * ( 1. - inkMask ) * 4.;                          // the padding presses the cloth down round every shape
  alb = mix( alb, vec3( .36, .40, .52 ) * ( .7 + .5 * wv.a ), inkMask * .85 ); metal = inkMask * .55; gloss = mix( gloss, .50, inkMask );
  // --- what the fight did to the sheet: r rip, g stain, b dent
  float deep = 0.;
  if ( r < 29.5 ) {
    vec2 suv = p / ${STATE_SPAN.toFixed(1)} + .5; float t = 1. / 1024.;
    vec4 st = texture2D( uState, suv );
    if ( st.a > .004 ) {                                                       // rot: tea-brown, creeping out from under the teeth, a dark line where it dried
      float q = st.a + ( ( c2.b - .5 ) * .34 + ( c1.b - .5 ) * .30 + ( texture2D( uCrease, p * .47 ).b - .5 ) * .30 ) * smoothstep( 0., .2, st.a );
      float keep = smoothstep( -3.5, 3.5, uWash - dot( vW.xz, normalize( uAirMoonDir.xz ) ) + ( c1.a - .5 ) * 7. ), m = smoothstep( .13, .21, q ) * keep, core = smoothstep( .34, .95, q );
      float tide = smoothstep( .12, .18, q ) * smoothstep( .31, .20, q ) * keep + smoothstep( .40, .45, q ) * smoothstep( .55, .47, q ) * keep * .6;
      alb *= mix( vec3( 1. ), mix( vec3( .86, .52, .19 ), vec3( .34, .165, .055 ), core ), m ); alb *= mix( vec3( 1. ), vec3( .50, .34, .20 ), tide ); gloss = mix( gloss, .12, m ); inkMask *= 1. - m * .7; metal *= 1. - m * .8;
    }
    if ( st.r + st.b + st.g > .012 ) {
      float sx = texture2D( uState, suv + vec2( t, 0. ) ).b - texture2D( uState, suv - vec2( t, 0. ) ).b;
      float sy = texture2D( uState, suv + vec2( 0., t ) ).b - texture2D( uState, suv - vec2( 0., t ) ).b;
      sl += -vec2( sx, sy ) * 1.7; ao *= 1. - st.b * .42;
      float fray = ( c2.b - .5 ) * .20 + ( texture2D( uCrease, p * .83 ).b - .5 ) * .34 + ( wv.b - .5 ) * .30 * near;
      float rip = st.r + fray * smoothstep( .02, .3, st.r );                 // a narrow dark slit, its edges in pale threads
      float open = smoothstep( .60, .68, rip ), lip = smoothstep( .22, .56, rip ) * ( 1. - open );
      float hair = smoothstep( .42, .60, texture2D( uCrease, vec2( p.x * .6 - p.y * .8, p.x * .8 + p.y * .6 ) * 1.9 ).b );
      alb = mix( alb, vec3( .34, .37, .46 ), lip * ( .25 + .75 * hair ) ); alb = mix( alb, vec3( .010, .012, .024 ), open ); ao *= 1. - open * .8; inkMask *= 1. - open; metal *= 1. - open; gloss *= 1. - open * .9;
      deep = open;
      float sr = texture2D( uState, suv + vec2( t * 1.5, 0. ) ).r - texture2D( uState, suv - vec2( t * 1.5, 0. ) ).r;
      float su = texture2D( uState, suv + vec2( 0., t * 1.5 ) ).r - texture2D( uState, suv - vec2( 0., t * 1.5 ) ).r;
      sl += vec2( -sr, -su ) * ( lip * 2.2 - open * 1.2 );
      float stain = smoothstep( .1, .5, st.g + fray * .6 );
      alb = mix( alb, vec3( .30, .015, .035 ), stain * .88 ); gloss = mix( gloss, .75, stain * .6 );
    }
  }
  // --- phase two: linen turns to gum from the rim inwards
  float gum = 0.;
  if ( uMaw > 0. ) {
    float edge = mix( 33., 20.6, uMaw ) + ( c1.b - .5 ) * 5.5 + ( c2.a - .5 ) * 3.;
    gum = smoothstep( edge, edge + 2.4, r ) * smoothstep( 0., .08, uMaw );
    float vein = smoothstep( .50, .47, abs( c2.b - .42 ) + .42 );
    vec3 flesh = mix( vec3( .30, .045, .055 ), vec3( .17, .014, .028 ), c1.b ); flesh = mix( flesh, vec3( .20, .012, .05 ), vein * .5 );
    alb = mix( alb, flesh, gum ); alb = mix( alb, alb * vec3( 1.05, .50, .52 ), uMaw * .8 * ( 1. - gum ) * smoothstep( 6., 24., r ) );
    gloss = mix( gloss, .74, gum ); inkMask *= 1. - gum; metal *= 1. - gum;
    sl = mix( sl, sl * .62, gum );
  }
  N = normalize( N + vec3( -sl.x, 0., -sl.y ) );
  // --- light
  vec3 Nv = normalize( ( viewMatrix * vec4( N, 0. ) ).xyz ), Vv = normalize( ( viewMatrix * vec4( V, 0. ) ).xyz );
  vec3 F0 = mix( vec3( .04 ), vec3( .75, .82, .95 ), metal );
  float nv = clamp( dot( Nv, Vv ), 0., 1. ), fres = pow( 1. - nv, 4. );
  vec3 diff = vec3( 0. ), spec = vec3( 0. );
  #if NUM_DIR_LIGHTS > 0
    float sh = 1.;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow ds = directionalLightShadows[ 0 ];
      sh = r < 34. ? getShadow( directionalShadowMap[ 0 ], ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.;
    #endif
    vec3 L = directionalLights[ 0 ].direction, H = normalize( L + Vv );
    float nl = dot( Nv, L ), key = sh * vBake.y;
    float wrap = clamp( ( nl + .22 ) / 1.22, 0., 1. ); wrap *= wrap;
    vec3 lc = directionalLights[ 0 ].color * key;
    diff += lc * mix( clamp( nl, 0., 1. ), wrap, .6 );
    float e = exp2( gloss * 8.5 );
    spec += lc * F0 * pow( max( dot( Nv, H ), 0. ), e ) * ( e + 2. ) * .16 * clamp( nl * 4., 0., 1. ) * ( 1. + 7. * fres );
    diff += lc * fres * .30 * clamp( nl * 3. + .4, 0., 1. ) * ( 1. - gum );           // the fuzz of the cloth catches the moon
    #if NUM_DIR_LIGHTS > 1
      vec3 L1 = directionalLights[ 1 ].direction; float n1 = clamp( dot( Nv, L1 ), 0., 1. );
      diff += directionalLights[ 1 ].color * n1; spec += directionalLights[ 1 ].color * F0 * pow( max( dot( Nv, normalize( L1 + Vv ) ), 0. ), e ) * ( e + 2. ) * .10 * n1;
    #endif
  #endif
  #if NUM_POINT_LIGHTS > 0
    vec3 gp = ( viewMatrix * vec4( vW, 1. ) ).xyz; IncidentLight il; float np;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      getPointLightInfo( pointLights[ i ], gp, il ); np = dot( Nv, il.direction );
      diff += il.color * clamp( np * .8 + .2, 0., 1. ); spec += il.color * F0 * pow( max( dot( Nv, normalize( il.direction + Vv ) ), 0. ), 24. ) * 2. * clamp( np * 4., 0., 1. );
    }
    #pragma unroll_loop_end
  #endif
  vec3 amb = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    amb += getHemisphereLightIrradiance( hemisphereLights[ 0 ], Nv );
  #endif
  vec3 bounce = mix( vec3( 1. ), vec3( 1.10, .98, .92 ), 1. - ao );
  vec3 rd = reflect( -V, N ); rd.y = abs( rd.y );
  vec3 col = alb * ( 1. - metal * .8 ) * RECIPROCAL_PI * ( diff + amb * ao * bounce ) + spec * ao * mix( .17, .085, inkMask ) * mix( vec3( 1. ), vec3( .30, .055, .05 ), gum );      // wet flesh shines red, white would look like lamps
  col += airSky( rd ) * ( F0 + fres * .25 ) * ( metal * 1.3 + gloss * .22 ) * ao * mix( vec3( 1. ), vec3( .8, .3, .3 ), gum );
  col += inkMask * uGlow * vec3( .55, .75, 1.3 ) * .5;
  col += emi + alb * uAirMoon * 9. * exp( -pow2( dot( vW.xz, normalize( uAirMoonDir.xz ) ) - uWash ) * .05 ) * step( uWash, 66. );   // morning comes across the field as a line of light
  col = mix( col, airHorizon( -V ), airAmount( -toCam, cameraPosition.y ) );
  gl_FragColor = vec4( col, 1. );
}`;

export function createTerrain(renderer, scene, moonLightDir, quality) {
  // --- mesh: square rings bent into circles, dense in the arena, wide outside
  const low = quality === 'low';
  const inner = low ? 54 : 66, outer = low ? 32 : 40, N = inner + outer;
  const rad = [0]; let step = 28 / inner;
  for (let k = 1; k <= N; k++) { if (k > inner) step *= low ? 1.12 : 1.094; rad.push(rad[k - 1] + step); }
  const far = rad[N];

  // a height grid for the light bake
  const GN = 384, G = new Float32Array(GN * GN), gs = far * 2 / (GN - 1);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) G[j * GN + i] = sheetHeight(-far + i * gs, -far + j * gs);
  const gh = (x, z) => {
    const u = clamp((x + far) / gs, 0, GN - 1.001), v = clamp((z + far) / gs, 0, GN - 1.001), i = u | 0, j = v | 0, fu = u - i, fv = v - j, o = j * GN + i;
    return (G[o] * (1 - fu) + G[o + 1] * fu) * (1 - fv) + (G[o + GN] * (1 - fu) + G[o + GN + 1] * fu) * fv;
  };

  const W = 2 * N + 1, count = W * W;
  const pos = new Float32Array(count * 3), bk = new Float32Array(count * 3);
  const L = moonLightDir, lh = Math.hypot(L.x, L.z), lx = L.x / lh, lz = L.z / lh, slope = L.y / lh;
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    const o = (j + N) * W + (i + N), k = Math.max(Math.abs(i), Math.abs(j));
    let x = 0, z = 0;
    if (k) {
      let t;                                                     // position along the square ring, 0..8
      if (j === -k && i < k) t = (i + k) / k; else if (i === k && j < k) t = 2 + (j + k) / k; else if (j === k && i > -k) t = 4 + (k - i) / k; else t = 6 + (k - j) / k;
      const a = t / 8 * Math.PI * 2; x = Math.cos(a) * rad[k]; z = Math.sin(a) * rad[k];
    }
    const y = sheetHeight(x, z);
    pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
    // moonlight that reaches this spot past the folds
    let vis = 1;
    for (let s = 1; s < 20; s++) { const d = 1.2 * s + s * s * .16, hh = gh(x + lx * d, z + lz * d), ray = y + .25 + slope * d; vis = Math.min(vis, clamp((ray - hh) / (d * .10) + .5, 0, 1)); if (!vis) break; }
    let occ = 0;
    if (k > inner * .7) for (let q = 0; q < 8; q++) { const ca = Math.cos(q * .7854), sa = Math.sin(q * .7854); let m = 0; for (let d = 1.4; d < 14; d *= 2.1) m = Math.max(m, (gh(x + ca * d, z + sa * d) - y) / d); occ += m / Math.sqrt(1 + m * m); }
    bk[o * 3] = clamp(1.04 - occ / 8 * 1.35, .18, 1); bk[o * 3 + 1] = vis; bk[o * 3 + 2] = 0;
  }
  const idx = new Uint32Array(4 * N * N * 6); let q = 0;
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if ((i < N) === (j < N)) { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
    else { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aBake', new THREE.BufferAttribute(bk, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), far + 20);

  // --- textures
  const stateRT = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const M1 = ['*', 'W', 'H', 'A', 'T', '+', 'F', 'A', 'L', 'L', 'S', '+', 'B', 'E', 'N', 'E', 'A', 'T', 'H'];
  const M2 = ['+', 'T', 'H', 'E', '+', 'P', 'I', 'L', 'L', 'O', 'W', '*', 'I', 'S', '+', 'H', 'E', 'R', 'S'];
  const motto = bakeStitch(renderer, drawMotto(4096, 512, 2, [M1, M2]), 4096, 512, .135);
  const crest = bakeStitch(renderer, drawCrest(2048), 2048, 2048, .25, 4);
  const rip = Array.from({ length: RIPPLES }, () => new THREE.Vector4());
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {}]);
  Object.assign(uniforms, air, {
    uCrease: { value: bakeCreases(renderer, 1024) }, uWeave: { value: bakeWeave(renderer, 1024) },
    uState: { value: stateRT.texture }, uMotto: { value: motto }, uCrest: { value: crest },
    uRip: { value: rip }, uTime: { value: 0 }, uMaw: { value: 0 }, uGlow: { value: 0 }, uDetail: { value: 1 }, uWash: { value: 70 },
  });
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, lights: true, name: 'linen' });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'linen';
  scene.add(mesh);

  // --- stamps into the state map
  const MAXS = 64, sGeo = new THREE.InstancedBufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  sGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const sA = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 4), 4), sB = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 4), 4), sC = new THREE.InstancedBufferAttribute(new Float32Array(MAXS), 1);
  sGeo.setAttribute('aSeg', sA); sGeo.setAttribute('aInk', sB); sGeo.setAttribute('aRotS', sC);          // seg: x0 z0 x1 z1   ink: radius r g b
  const sMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `attribute vec4 aSeg, aInk; attribute float aRotS; varying vec2 vP; varying vec4 vS; varying vec4 vI; varying float vA;
      void main(){ vec2 a = aSeg.xy, b = aSeg.zw; vec2 c = ( a + b ) * .5; float l = length( b - a ) * .5; vec2 d = l > 1e-4 ? ( b - a ) / ( 2. * l ) : vec2( 1., 0. ); vec2 n = vec2( -d.y, d.x );
      vec2 p = c + d * position.x * ( l + aInk.x ) + n * position.y * aInk.x; vP = p; vS = aSeg; vI = aInk; vA = aRotS; gl_Position = vec4( p / ${(STATE_SPAN / 2).toFixed(1)}, 0., 1. ); }`,
    fragmentShader: `varying vec2 vP; varying vec4 vS; varying vec4 vI; varying float vA;
      void main(){ vec2 a = vS.xy, d = vS.zw - a; float t = clamp( dot( vP - a, d ) / max( dot( d, d ), 1e-5 ), 0., 1. ); float taper = length( d ) > .3 ? smoothstep( 0., .22, t ) * smoothstep( 1., .78, t ) * .55 + .45 : 1.;
      float k = 1. - length( vP - a - d * t ) / ( vI.x * taper ); if ( k <= 0. ) discard; gl_FragColor = vec4( vI.y * min( k * 1.6, 1. ), vI.z * min( k * 2., 1. ), vI.w * smoothstep( 0., .8, k ), vA * k ); }`,
  });
  const sMesh = new THREE.Mesh(sGeo, sMat); sMesh.frustumCulled = false;
  const sScene = new THREE.Scene(); sScene.add(sMesh);
  const fMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'void main(){ gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: 'void main(){ gl_FragColor = vec4( 1., 1., .93, 1. ); }',
  });
  const fScene = new THREE.Scene(), fMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fMat); fMesh.frustumCulled = false; fScene.add(fMesh);
  const sCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), black = new THREE.Color(0);
  let ns = 0, fadeT = 0, dents = 0, wipe = true, live = 0;
  const oldC = new THREE.Color();

  function flush(dt) {
    fadeT += dt;
    const fade = dents > 0 && fadeT > .22;
    if (!ns && !fade && !wipe) return;
    const prev = renderer.getRenderTarget(), ac = renderer.autoClear, sa = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(stateRT);
    if (wipe) { renderer.getClearColor(oldC); const al = renderer.getClearAlpha(); renderer.setClearColor(black, 0); renderer.clear(true, false, false); renderer.setClearColor(oldC, al); wipe = false; }
    if (fade) { fadeT = 0; dents--; renderer.render(fScene, sCam); }
    if (ns) { sGeo.instanceCount = ns; sA.needsUpdate = sB.needsUpdate = sC.needsUpdate = true; renderer.render(sScene, sCam); ns = 0; }
    renderer.setRenderTarget(prev); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sa;
  }
  const stamp = (x0, z0, x1, z1, rad, r, g, b, a = 0) => {
    if (ns >= MAXS) return;
    sA.array.set([x0, z0, x1, z1], ns * 4); sB.array.set([rad, r, g, b], ns * 4); sC.array[ns] = a; ns++;
    if (b > 0) dents = 60;
  };

  function rippleAt(x, z) {
    if (!live) return 0;
    let h = 0;
    for (const q of rip) {
      if (!q.w) continue;
      const d = Math.hypot(x - q.x, z - q.y) - q.z * 13;
      if (d > 4 || d < -4) continue;
      h += q.w * Math.exp(-q.z * 1.5) * Math.exp(-d * d / 2.25) * Math.cos(d * 2.1);
    }
    return h;
  }

  return {
    mesh, uniforms, rip, far,
    height: (x, z) => sheetHeight(x, z) + rippleAt(x, z),
    rippleAt,
    ripple(x, z, strength = .3) {
      for (const q of rip) if (q.w && q.z < .16 && Math.hypot(q.x - x, q.y - z) < 2.5) { q.w = Math.max(q.w, clamp(strength, 0, .75)); return; }      // a fresh one close by only grows
      let slot = rip[0];
      for (const q of rip) { if (!q.w) { slot = q; break; } if (q.z > slot.z) slot = q; }
      slot.set(x, z, 0, clamp(strength, 0, .75));
    },
    press: (x, z, r = .3, depth = .6) => stamp(x, z, x, z, r, 0, 0, depth),
    drag: (x0, z0, x1, z1, r = .3, depth = .6) => stamp(x0, z0, x1, z1, r, 0, 0, depth),
    tear: (x0, z0, x1, z1, w = .3) => { stamp(x0, z0, x1, z1, w, 1, 0, 0); stamp(x0, z0, x1, z1, w * 2.6, 0, 0, .5); },
    stain: (x, z, r = .5, k = 1) => stamp(x, z, x, z, r, 0, k, 0),
    rot: (x, z, r = 1, k = 1) => stamp(x, z, x, z, r, 0, 0, 0, k),
    soil: (x0, z0, x1, z1, r = .14, k = 1) => stamp(x0, z0, x1, z1, r, 0, 0, 0, k),
    update(dt, t) {
      uniforms.uTime.value = t; live = 0;
      for (const q of rip) if (q.w) { q.z += dt; if (q.z > 3.2) q.w = 0; else live++; }
      flush(dt);
    },
    wipe() { wipe = true; ns = 0; dents = 0; for (const q of rip) q.w = 0; },
  };
}
