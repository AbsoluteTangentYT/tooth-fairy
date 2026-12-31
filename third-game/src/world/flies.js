// Where a tooth has gone bad, flies come. They sit over the worst ones, burst apart when somebody comes near, and drift back.
import * as THREE from 'three';
import { mulberry } from './noise.js';

export function createFlies(scene, props, quality) {
  const N = quality === 'low' ? 96 : 192, PER = 12, rnd = mulberry(404);
  const at = new Float32Array(N * 4), seed = new Float32Array(N * 4), flies = [];
  for (let i = 0; i < N; i++) { seed.set([rnd(), rnd(), rnd(), rnd()], i * 4); flies.push({ on: null, k: 0, fear: 0 }); }
  const g = new THREE.BufferGeometry(), aAt = new THREE.BufferAttribute(at, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aAt', aAt); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const U = { uTime: { value: 0 }, uPx: { value: 1000 } };
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, name: 'flies',
    vertexShader: `attribute vec4 aAt, aSeed; uniform float uTime, uPx; varying float vA; void main() {
      float t = uTime * ( 1.5 + aSeed.x * 1.7 ) + aSeed.y * 40., wide = .22 + aSeed.z * .42 + aAt.w * 2.6;
      vec3 q = aAt.xyz + vec3( sin( t * 1.7 ) + .45 * sin( t * 5.3 + aSeed.w * 9. ), .55 * sin( t * 2.3 + aSeed.x * 7. ) + .3 * sin( t * 6.1 ) + aAt.w * .9, cos( t * 1.3 + aSeed.z * 5. ) + .45 * cos( t * 4.7 ) ) * wide;
      vec4 p = viewMatrix * vec4( q, 1. ); gl_Position = projectionMatrix * p; float s = uPx * .070 / max( -p.z, .5 ); gl_PointSize = clamp( s, 2., 12. ); vA = min( 1., s / 1.6 ) * step( .5, aAt.y + 90. ); }`,
    fragmentShader: 'varying float vA; void main() { vec2 q = gl_PointCoord * 2. - 1.; float k = smoothstep( 1., .5, length( q ) ); gl_FragColor = vec4( .012, .010, .010, k * vA * .92 ); }',
  }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'flies'; scene.add(mesh);
  const bad = []; let look = 0, size = new THREE.Vector2();
  return {
    // wash: morning. p: the knight
    update(dt, wash, p, renderer) {
      U.uTime.value += dt; look -= dt;
      if (look <= 0) {
        look = .6; bad.length = 0; renderer.getDrawingBufferSize(size); U.uPx.value = size.y;
        if (!wash) for (const s of props.stones) if (s.rot > .5 && !s.hid && !s.wait) bad.push(s);
        bad.sort((a, b) => b.rot - a.rot + (Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)) * .03); bad.length = Math.min(bad.length, Math.floor(N / PER));
        for (let i = 0; i < N; i++) { const f = flies[i], s = bad[i / PER | 0] || null; if (s !== f.on && f.k < .02) f.on = s; f.stay = f.on && bad.includes(f.on) && !wash; }
      }
      let any = false;
      for (let i = 0; i < N; i++) {
        const f = flies[i], s = f.on; f.k += ((f.stay ? 1 : 0) - f.k) * Math.min(1, dt * (f.stay ? .7 : 1.6)); if (!s || f.k < .01) { at[i * 4 + 1] = -99; continue; }
        any = true; const near = p && Math.hypot(p.x - s.x, p.z - s.z) < 2.8 + s.r; f.fear += ((near || s.dead !== f.dead ? 1 : 0) - f.fear) * Math.min(1, dt * (near ? 6 : .55)); if (s.dead !== f.dead) { f.fear = 1; f.dead = s.dead; }
        at[i * 4] = s.x; at[i * 4 + 1] = s.y + (s.dead ? .3 : s.h * .95) + (1 - f.k) * 9; at[i * 4 + 2] = s.z; at[i * 4 + 3] = f.fear;
      }
      aAt.needsUpdate = any; mesh.visible = any;
    },
    reset() { for (const f of flies) { f.on = null; f.k = f.fear = 0; } mesh.visible = false; look = 0; },
  };
}
