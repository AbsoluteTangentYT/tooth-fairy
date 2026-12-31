// Colour, haze and sky of the Underpillow. Everything that melts into the distance
// (folds, monuments, characters) uses the same horizon function as the sky dome.
import * as THREE from 'three';

// shared by reference with every built-in material (Float32Array survives cloneUniforms)
const f3 = (r, g, b) => new Float32Array([r, g, b]);
export const air = {
  uAirFar: { value: f3(0.02, 0.03, 0.07) },    // horizon, away from the moon
  uAirMoon: { value: f3(0.2, 0.27, 0.46) },    // horizon, under the moon
  uAirWarm: { value: f3(0.4, 0.19, 0.06) },    // the door left ajar, opposite the moon
  uAirZenith: { value: f3(0.004, 0.007, 0.02) },
  uAirMoonDir: { value: f3(0, 0.29, -0.957) },
  uAirDens: { value: f3(0.0125, 0.05, 3.5) },  // distance haze, ground mist, mist height
};

export const AIR_GLSL = /* glsl */`
uniform vec3 uAirFar, uAirMoon, uAirWarm, uAirZenith, uAirMoonDir, uAirDens;
vec3 airHorizon( vec3 d ) {
  vec2 h = d.xz / max( length( d.xz ), 1e-4 );
  vec2 mh = uAirMoonDir.xz / max( length( uAirMoonDir.xz ), 1e-4 );
  float m = dot( h, mh ) * .5 + .5;
  float m2 = m * m, m6 = m2 * m2 * m2;
  float w = 1. - m; w *= w; w *= w; w *= w;
  return mix( uAirFar, uAirMoon, m6 * .85 + m2 * .15 ) + uAirWarm * w * w;
}
vec3 airSky( vec3 d ) {
  float y = max( d.y, 0. );
  vec3 c = mix( uAirZenith, airHorizon( d ), exp( -y * 4.2 ) );
  float g = max( dot( d, uAirMoonDir ), 0. );
  float g8 = g * g; g8 *= g8; g8 *= g8;
  float g32 = g8 * g8; g32 *= g32;
  return c + uAirMoon * ( g8 * .22 + g32 * .75 );
}
float airAmount( vec3 v, float camY ) {
  float d = length( v );
  float haze = 1. - exp( -pow( d * uAirDens.x, 1.6 ) );
  float H = uAirDens.z;
  float y0 = max( camY, 0. ), y1 = max( camY + v.y, 0. );
  float mid = exp( -min( y0, y1 ) / H ) * .5 + exp( -( y0 + y1 ) * .5 / H ) * .5;
  float mist = 1. - exp( -uAirDens.y * mid * max( d - 9., 0. ) * .55 );
  return clamp( 1. - ( 1. - haze ) * ( 1. - mist * .8 ), 0., 1. );
}
`;

let patched = false;
export function patchFog() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogRel;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogRel = ( vec4( mvPosition.xyz, 0. ) * viewMatrix ).xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogRel;
${AIR_GLSL}
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
 {
  float fa = airAmount( vFogRel, cameraPosition.y );
  #ifdef FOG_K
   fa *= FOG_K;
  #endif
  vec3 fd = vFogRel / max( length( vFogRel ), 1e-4 );
  vec3 fc = airHorizon( fd );
  #ifdef OPAQUE
   gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, fa );
  #else
   gl_FragColor.rgb = mix( gl_FragColor.rgb, fc * ( gl_FragColor.a > 0. ? 1. : 0. ), fa );
  #endif
 }
#endif`;
  for (const k in THREE.ShaderLib) {
    const u = THREE.ShaderLib[k].uniforms;
    if (u && u.fogColor) for (const n in air) u[n] = air[n];
  }
}

// palettes: [far, moon, warm, zenith, dens(haze, mist, height)]  +  lights
export const PALETTE = {
  1: {
    far: [0.014, 0.021, 0.055], moon: [0.17, 0.235, 0.43], warm: [0.36, 0.165, 0.05], zenith: [0.0035, 0.006, 0.02],
    dens: [0.0112, 0.030, 2.6],
    key: [0.80, 0.89, 1.0], keyI: 4.3, sky: [0.23, 0.32, 0.62], ground: [0.30, 0.33, 0.47], hemiI: 1.5,
    door: [1.0, 0.60, 0.29], doorI: 1.05, env: 0.85, stars: 1,
  },
  2: {
    far: [0.040, 0.004, 0.010], moon: [0.34, 0.046, 0.052], warm: [0.09, 0.0, 0.01], zenith: [0.012, 0.001, 0.005],
    dens: [0.0098, 0.024, 2.8],
    key: [1.0, 0.86, 0.74], keyI: 4.4, sky: [0.50, 0.13, 0.18], ground: [0.46, 0.15, 0.17], hemiI: 1.15,
    door: [1.0, 0.16, 0.13], doorI: 0.95, env: 0.85, stars: 0.12,
  },
  dawn: {
    far: [0.115, 0.085, 0.150], moon: [0.78, 0.335, 0.105], warm: [0.10, 0.05, 0.06], zenith: [0.030, 0.062, 0.165],
    dens: [0.0082, 0.015, 3.0],
    key: [1.0, 0.66, 0.34], keyI: 5.6, sky: [0.40, 0.47, 0.80], ground: [0.60, 0.42, 0.34], hemiI: 1.5,
    door: [1.0, 0.72, 0.55], doorI: 0.8, env: 1.15, stars: 0,
  },
};
