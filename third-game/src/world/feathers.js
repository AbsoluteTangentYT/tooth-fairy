// Down: falling like snow, lying about, and jumping whenever something hits the sheet.
import * as THREE from 'three';
import { bakeFeather } from './bake.js';
import { mulberry } from './noise.js';
import { sheetHeight, RIPPLES } from './terrain.js';

export function createFeathers(renderer, scene, terrain, quality) {
  const tex = bakeFeather(renderer);
  const rnd = mulberry(8), nFall = quality === 'low' ? 150 : 270, nLie = quality === 'low' ? 150 : 300, n = nFall + nLie;
  const base = new THREE.PlaneGeometry(.36, .9, 2, 4); { const p = base.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, x * x * 1.6 + y * y * .28); } base.computeVertexNormals(); }
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, base.attributes[k]);
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (i < nFall) { a.set([rnd() * 46, rnd() * 17, rnd() * 46, 0], i * 4); b.set([rnd(), rnd(), rnd(), .20 + Math.pow(rnd(), 2) * .34], i * 4); }
    else { const q = rnd() * 6.283, r = Math.pow(rnd(), .6) * 31, x = Math.cos(q) * r, z = Math.sin(q) * r; a.set([x, sheetHeight(x, z) + .035, z, 1], i * 4); b.set([rnd(), rnd(), rnd(), .22 + rnd() * .30], i * 4); }
  }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const gusts = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 99, 0));
  const U = {
    uTex: { value: tex }, uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uRip: terrain.uniforms.uRip, uGust: { value: gusts }, uMoonDir: terrain.uniforms.uAirMoonDir,
    uLit: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(.2, .25, .4) }, uGlow: { value: 0 }, uRot: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide, name: 'feather', alphaToCoverage: false,
    vertexShader: /* glsl */`
      attribute vec4 aP, aR; uniform float uTime; uniform vec3 uEye; uniform vec4 uRip[ ${RIPPLES} ]; uniform vec4 uGust[ 4 ];
      varying vec2 vUv; varying vec3 vN; varying float vFade; varying vec3 vV;
      mat3 rot( vec3 r ) { vec3 s = sin( r ), c = cos( r ); return mat3( c.y*c.z, c.y*s.z, -s.y, s.x*s.y*c.z-c.x*s.z, s.x*s.y*s.z+c.x*c.z, s.x*c.y, c.x*s.y*c.z+s.x*s.z, c.x*s.y*s.z-s.x*c.z, c.x*c.y ); }
      void main() {
        vUv = uv; vec3 w; vec3 r; float t = uTime; vFade = 1.;
        if ( aP.w < .5 ) {
          float sp = .55 + aR.x * .55; vec3 q = aP.xyz; q.y -= t * sp; float ph = aR.y * 6.283 + t * ( 1.1 + aR.z * .8 );
          q.x += sin( ph ) * ( .7 + aR.x ) + t * .16; q.z += cos( ph * .77 + aR.z * 9. ) * .8;
          vec3 lo = uEye - vec3( 23., 5.5, 23. ); q = mod( q - lo, vec3( 46., 17., 46. ) ) + lo; w = q;
          r = vec3( 1.2 + cos( ph ) * .85, aR.z * 6.283 + sin( ph * .5 ) * 1.2, sin( ph ) * .95 );
          vec3 e = abs( q - uEye - vec3( 0., 3., 0. ) ) / vec3( 23., 8.5, 23. ); vFade = 1. - smoothstep( .82, 1., max( e.x, max( e.y, e.z ) ) );
          vFade *= smoothstep( .02, .5, w.y );
        } else { w = aP.xyz; r = vec3( 1.5708 + ( aR.x - .5 ) * .28, aR.z * 6.283, ( aR.y - .5 ) * .3 ); }
        float lift = 0.; vec2 push = vec2( 0. );
        for ( int i = 0; i < ${RIPPLES}; i++ ) { vec4 k = uRip[ i ]; if ( k.w == 0. ) continue; vec2 d = w.xz - k.xy; float l = max( length( d ), .01 );
          float since = k.z - l / 13.; if ( since > 0. && since < 2.4 ) { float s = k.w * exp( -l * .075 ); float hop = ( since * ( 2.4 - since ) ) * s * ( 1.6 + aR.x * 2.2 ); lift += hop * ( aP.w > .5 ? 1. : .45 ); push += d / l * s * since * exp( -since * 1.1 ) * 3.2; } }
        for ( int i = 0; i < 4; i++ ) { vec4 k = uGust[ i ]; if ( k.z > 3. ) continue; vec2 d = w.xz - k.xy; float l = max( length( d ), .01 ); float s = k.w * exp( -l * .22 ) * k.z * exp( -k.z * 1.7 ) * 3.; push += d / l * s * 2.4 + vec2( -d.y, d.x ) / l * s * 1.6; lift += s * ( .8 + aR.y * 1.5 ); }
        w.xz += push; w.y += lift; r += vec3( push.y, lift * 1.4, push.x ) * ( 1. + aR.x );
        mat3 R = rot( r ); float eyeD = length( cameraPosition - w ); if ( aP.w < .5 ) vFade *= mix( step( .72, aR.z ), 1., smoothstep( 4., 8., eyeD ) );       // few of them close to the lens
        vec3 p = R * ( position * aR.w * 2.1 * mix( .55, 1., smoothstep( 1., 9., eyeD ) ) ); vN = R * normal; vV = cameraPosition - w;
        vFade *= smoothstep( 1.4, 3., eyeD );
        gl_Position = projectionMatrix * viewMatrix * vec4( w + p, 1. ); if ( vFade <= 0. ) gl_Position = vec4( 2., 2., 2., 1. );
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform vec3 uMoonDir, uLit, uAmb; uniform float uGlow, uRot; varying vec2 vUv; varying vec3 vN; varying float vFade; varying vec3 vV;
      void main() {
        vec4 t = texture2D( uTex, vUv ); float bay = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) );
        if ( t.a * vFade < .28 + bay * .34 ) discard;
        t.rgb *= mix( vec3( 1. ), mix( vec3( .46, .36, .24 ), vec3( .30, .24, .19 ), vUv.y ), uRot );
        vec3 N = normalize( vN ); float d = dot( N, uMoonDir ); float back = pow( max( dot( -normalize( vV ), uMoonDir ), 0. ), 3. );
        vec3 c = t.rgb * ( uAmb + uLit * ( abs( d ) * .42 + back * .75 ) ); c += t.rgb * uGlow * vec3( 1.3, .82, .40 );
        gl_FragColor = vec4( c, 1. );
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.name = 'feathers'; scene.add(mesh);
  let gi = 0;
  return {
    mesh, U,
    gust(x, z, k = 1) { gusts[gi].set(x, z, 0, k); gi = (gi + 1) % 4; },
    update(dt, t, eye) { U.uTime.value += dt; if (eye) U.uEye.value.copy(eye); for (const q of gusts) q.z += dt; },
    reset() { for (const q of gusts) q.z = 99; },
  };
}
