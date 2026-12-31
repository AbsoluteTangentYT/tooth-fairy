// Morning: every tooth she ever took comes up out of the linen and goes where the stars go.
import * as THREE from 'three';
import { bigTooth } from './props.js';
import { mulberry } from './noise.js';
import { sheetHeight, RADIUS } from './terrain.js';

const LOOP = 24;

export function createRising(scene, sunDir, quality) {
  const n = quality === 'low' ? 60 : 120, rnd = mulberry(31), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const q = rnd() * 6.283, r = 2 + Math.pow(rnd(), .6) * (RADIUS + 3), x = Math.cos(q) * r, z = Math.sin(q) * r;
    a.set([x, sheetHeight(x, z), z, i < n * .5 ? rnd() * 7 : 5 + rnd() * 17], i * 4); b.set([rnd(), rnd(), rnd(), .13 + Math.pow(rnd(), 2) * .20], i * 4);
  }
  const aP = new THREE.InstancedBufferAttribute(a, 4), aR = new THREE.InstancedBufferAttribute(b, 4);
  const U = { uT: { value: 0 }, uSun: { value: sunDir }, uPx: { value: 700 } };
  // where a tooth is, a given time after it let go of the sheet
  const PATH = `attribute vec4 aP, aR; uniform float uT; uniform vec3 uSun; varying float vK;
    vec3 path() { float t = uT - aP.w; float age = t < 0. ? -1. : mod( t, ${LOOP.toFixed(1)} ); vK = smoothstep( 0., 1.2, age ) * smoothstep( ${LOOP.toFixed(1)}, ${(LOOP * .7).toFixed(1)}, age );
      float up = age < 0. ? 0. : .10 * age + .16 * pow( age, 1.75 ); float s = aR.x * 6.283; vec3 p = aP.xyz + vec3( sin( age * .55 + s ) * ( .25 + age * .05 ), up - .15, cos( age * .47 + s * 1.7 ) * ( .25 + age * .05 ) );
      p += vec3( uSun.x, 0., uSun.z ) * age * age * .035; vK *= smoothstep( 2., 5., length( p - cameraPosition ) ); return p; }`;
  const src = bigTooth(2, 12, 9, 9), alt = new THREE.InstancedBufferGeometry(); alt.index = src.index; for (const k of ['position', 'normal']) alt.setAttribute(k, src.attributes[k]);
  alt.setAttribute('aP', aP); alt.setAttribute('aR', aR); alt.instanceCount = n;
  const teeth = new THREE.Mesh(alt, new THREE.ShaderMaterial({
    uniforms: U, name: 'rising-tooth',
    vertexShader: `${PATH} varying vec3 vN, vV; mat3 rot( vec3 r ) { vec3 s = sin( r ), c = cos( r ); return mat3( c.y*c.z, c.y*s.z, -s.y, s.x*s.y*c.z-c.x*s.z, s.x*s.y*s.z+c.x*c.z, s.x*c.y, c.x*s.y*c.z+s.x*s.z, c.x*s.y*s.z-s.x*c.z, c.x*c.y ); }
      void main() { vec3 w = path(); mat3 R = rot( vec3( aR.x * 6. + uT * ( aR.y - .5 ) * 1.3, aR.y * 6. + uT * .4, aR.z * 6. + uT * ( aR.x - .5 ) ) ); vN = R * normal; w += R * ( ( position - vec3( 0., .5, 0. ) ) * aR.w * 1.9 * vK ); vV = cameraPosition - w; gl_Position = projectionMatrix * viewMatrix * vec4( w, 1. ); if ( vK <= 0. ) gl_Position = vec4( 2., 2., 2., 1. ); }`,
    fragmentShader: `varying float vK; varying vec3 vN, vV; uniform vec3 uSun; void main() { vec3 N = normalize( vN ), V = normalize( vV ); float d = clamp( dot( N, uSun ) * .6 + .4, 0., 1. ), rim = pow( 1. - max( dot( N, V ), 0. ), 2. );
      gl_FragColor = vec4( vec3( .92, .78, .70 ) * ( .16 + d * 1.0 ) + vec3( 1.6, .80, .44 ) * ( rim * .62 + .08 ), 1. ); }`,
  }));
  const pt = new THREE.InstancedBufferGeometry(); pt.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pt.setIndex([0, 1, 2, 0, 2, 3]); pt.setAttribute('aP', aP); pt.setAttribute('aR', aR); pt.instanceCount = n;
  const halo = new THREE.Mesh(pt, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, name: 'rising-halo',
    vertexShader: `${PATH} varying vec2 vQ; void main() { vec4 v = viewMatrix * vec4( path(), 1. ); vQ = position.xy; float tw = .8 + .2 * sin( uT * ( 2. + aR.y * 2. ) + aR.x * 20. ); v.xy += position.xy * max( aR.w * 4.2, -v.z * .011 ) * tw; gl_Position = projectionMatrix * v; if ( vK <= 0. ) gl_Position = vec4( 2., 2., 2., 1. ); }`,
    fragmentShader: 'varying vec2 vQ; varying float vK; void main() { float r = length( vQ ), k = max( 1. - r, 0. ); gl_FragColor = vec4( vec3( 1.6, .82, .46 ) * ( k * k * k * .30 + exp( -r * r * 60. ) * .8 ) * vK, 1. ); }',
  }));
  teeth.frustumCulled = halo.frustumCulled = false; halo.renderOrder = 6; teeth.name = 'rising'; halo.name = 'rising-halo'; teeth.visible = halo.visible = false; scene.add(teeth, halo);
  let on = false;
  return {
    start() { if (!on) { on = true; U.uT.value = 0; teeth.visible = halo.visible = true; } }, get on() { return on; }, get t() { return U.uT.value; },
    update(dt) { if (on) U.uT.value += dt; },
    reset() { on = false; teeth.visible = halo.visible = false; U.uT.value = 0; },
  };
}
