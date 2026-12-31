// Night over the bed: dome, stars, the moon, and the furniture of a nursery standing on the horizon like cathedrals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { air, AIR_GLSL } from './atmosphere.js';
import { bakeMoon } from './bake.js';
import { mulberry, NOISE_GLSL } from './noise.js';
import { sheetHeight } from './terrain.js';
import { ROT_GLSL } from '../core/rot.js';
import { makeDenture } from './denture.js';

const SKY_R = 420;

export function createSky(renderer, scene, moonDir, quality) {
  const group = new THREE.Group(); group.name = 'sky'; scene.add(group);
  const U = {
    ...air, uTime: { value: 0 }, uMaw: { value: 0 }, uStars: { value: 1 }, uDawn: { value: 0 }, uFlash: { value: 0 },
    uCrack: { value: 0 }, uRot: { value: 0 }, uWane: { value: 0 }, uMoonCol: { value: new THREE.Color(1, 1, 1) }, uMoonI: { value: 2.3 },
  };

  // --- dome: horizon colours shared with the haze, slow clouds, and in phase two the roof of a mouth
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: true, name: 'sky',
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4( ( viewMatrix * vec4( position, 0. ) ).xyz, 1. ); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform float uTime, uMaw, uDawn, uFlash;
      ${NOISE_GLSL}${AIR_GLSL}
      float cl( vec2 p ) { return vn( p, 256. ) * .55 + vn( p * 2.1 + 7., 256. ) * .28 + vn( p * 4.3 + 3., 256. ) * .17; }
      void main() {
        vec3 d = normalize( vD ); vec3 c = airSky( d );
        float up = max( d.y, 0. );
        if ( up > .015 && uMaw < .99 ) {
          vec2 q = d.xz / ( up + .16 ) * 1.35 + 40.;
          float n = cl( q + vec2( uTime * .012, uTime * .004 ) + ( cl( q * .7 + 9. ) - .5 ) * 1.6 );
          float cov = smoothstep( .44, .78, n ) * smoothstep( .015, .16, up );
          float lit = pow( max( dot( d, uAirMoonDir ), 0. ), 5. );
          vec3 cc = mix( uAirFar * 1.5, uAirMoon * 1.15, lit * .8 + .08 );
          cc += uAirMoon * lit * smoothstep( .6, .44, n ) * .9;                   // silver lining
          c = mix( c, cc, cov * .62 * ( 1. - uMaw ) );
        }
        if ( uMaw > 0. ) {                                                        // palate
          float a = atan( d.x, -d.z ), rr = acos( clamp( d.y, -1., 1. ) );
          float rib = .5 + .5 * sin( rr * 17. + abs( d.x ) * 5. + ( vn( d.xz * 5. + 30., 256. ) - .5 ) * 3.4 );
          float mid = exp( -abs( d.x ) * 15. ) * .8;
          vec3 fl = mix( vec3( .020, .0012, .005 ), vec3( .135, .010, .020 ), rib * .75 + mid * .4 );
          fl *= .35 + 1.5 * pow( max( -d.z * .6 + .45, 0. ), 1.6 );
          fl += uAirMoon * pow( rib, 6. ) * pow( max( dot( d, uAirMoonDir ), 0. ), 3. ) * .35;
          float roof = smoothstep( .16, .46, up + ( vn( vec2( a * 5. + 40., 3. ), 256. ) - .5 ) * .14 ) * uMaw;
          c = mix( c, fl, roof );
        }
        c += mix( vec3( .5, .62, 1. ), vec3( 1., .62, .60 ), uMaw ) * uFlash * ( .05 + .3 * up + .75 * pow( max( dot( d, uAirMoonDir ), 0. ), 9. ) );
        gl_FragColor = vec4( c, 1. );
      }` }));
  dome.frustumCulled = false; dome.renderOrder = -100; group.add(dome);

  // --- stars
  const rnd = mulberry(44), SN = 1500, sp = new Float32Array(SN * 3), sa = new Float32Array(SN * 2);
  for (let i = 0; i < SN; i++) {
    const a = rnd() * 6.283, y = Math.pow(rnd(), .8) * .97 + .03, q = Math.sqrt(1 - y * y);
    sp.set([Math.cos(a) * q * 400, y * 400, Math.sin(a) * q * 400], i * 3);
    sa.set([Math.pow(rnd(), 7) * 2.6 + .7, rnd() * 6.283], i * 2);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aS', new THREE.BufferAttribute(sa, 2));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, name: 'stars',
    vertexShader: `attribute vec2 aS; uniform float uTime, uStars; uniform vec3 uAirMoonDir; varying float vA; varying float vH; void main(){
      vec3 d = normalize( position ); vec4 p = projectionMatrix * vec4( ( viewMatrix * vec4( position, 0. ) ).xyz, 1. ); gl_Position = p.xyww; gl_Position.z = p.w * .99999;
      float tw = .72 + .28 * sin( uTime * ( 1.2 + aS.y * .5 ) + aS.y * 9. );
      vA = uStars * tw * min( aS.x, 1.4 ) * smoothstep( .02, .3, d.y ) * ( 1. - smoothstep( .90, .985, dot( d, uAirMoonDir ) ) * .9 ); vH = fract( aS.y * 7. ); gl_PointSize = 1.2 + aS.x * 1.25; }`,
    fragmentShader: 'varying float vA; varying float vH; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float k = max( 1. - dot( q, q ), 0. ); gl_FragColor = vec4( mix( vec3( .65, .78, 1.2 ), vec3( 1.15, .92, .72 ), vH * vH ) * k * k * vA * 1.1, 1. ); }' }));
  stars.frustumCulled = false; stars.renderOrder = -99; group.add(stars);

  // --- the moon
  const moonTex = bakeMoon(renderer, quality === 'low' ? 512 : 1024);
  const visDir = new THREE.Vector3(moonDir.x, .285 * Math.hypot(moonDir.x, moonDir.z), moonDir.z).normalize();   // drawn lower than it shines: it has to stay in the picture
  const MOON_D = 390, MOON_R = 53;
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: moonTex } }, transparent: true, depthWrite: false, name: 'moon',
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 p = projectionMatrix * vec4( ( viewMatrix * modelMatrix * vec4( position, 0. ) + viewMatrix * vec4( modelMatrix[3].xyz, 0. ) ).xyz, 1. ); gl_Position = p.xyww; gl_Position.z = p.w * .99998; }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D uTex; uniform vec3 uMoonCol; uniform float uCrack, uTime, uMaw, uMoonI, uDawn, uRot, uWane; uniform vec3 uAirMoon; ${ROT_GLSL}
      void main() {
        vec4 t = texture2D( uTex, vUv ); if ( t.a <= .002 ) discard;
        vec2 q = vUv * 2. - 1.; float z = sqrt( max( 0., 1. - dot( q, q ) ) );
        vec3 c = uMoonCol * mix( t.r * ( t.g / .7 ), .92, uDawn * .93 ) * uMoonI * ( .55 + .45 * z );      // by morning it is the sun
        float w = uCrack * .085; float ck = 1. - smoothstep( w * .35, w, t.b + ( 1. - uCrack ) * .10 );
        float edge = smoothstep( w * 3.2, w, t.b ) * uCrack;
        c = mix( c, c * vec3( .62, .30, .26 ), edge * .55 );
        c = mix( c, vec3( 2.6, .16, .10 ) * ( .8 + .2 * sin( uTime * 2.1 ) ), ck * step( .01, uCrack ) );
        if ( uRot > .02 ) { float ho, st, hh; vec3 bad = rotStain( vec3( q, z ) * .92 + vec3( 1.7, .4, 2.3 ), .72 - .4 * q.y, min( uRot * 1.3, .97 ), ho, st, hh ); bad *= 1. - .62 * smoothstep( .5, .85, st );      // the biggest tooth of all
          c *= mix( vec3( 1. ), bad, 1. - uDawn * .9 ); c += uMoonCol * vec3( .10, .055, .03 ) * ho * ( .4 + .6 * z ); }
        c = mix( c, uAirMoon * mix( 1.2, 2.4, uDawn ), ( 1. - z ) * mix( .35, .6, uDawn ) );
        if ( uWane > .01 ) {      // with every night he wins there is less of it, and on the last one only a ring is left
          float a = uWane * 1.12, lit = smoothstep( -.05, .16, dot( vec3( q, z ), vec3( -sin( a ), 0., cos( a ) ) ) ), last = step( 2.5, uWane );
          vec3 dark = c * mix( mix( vec3( .045, .06, .10 ), vec3( .10, .035, .05 ), uMaw ), vec3( .16, .045, .035 ), last ) + uAirMoon * last * pow( 1. - z, 5. ) * 1.6;
          c = mix( c, dark, ( 1. - lit * ( 1. - last ) ) * ( 1. - uDawn ) );
        }
        gl_FragColor = vec4( c, t.a );
      }` }));
  moon.position.copy(visDir).multiplyScalar(MOON_D); moon.scale.setScalar(MOON_R); moon.lookAt(0, 0, 0); moon.renderOrder = -98; moon.frustumCulled = false; group.add(moon);

  // --- monuments: window, bedposts, door, bear, glass of teeth
  const parts = [], glass = [], V = new THREE.Vector3(), Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const col = (g, r, gg, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([r, gg, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const put = (list, g, frame, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    g = g.index ? g.toNonIndexed() : g; for (const k in g.attributes) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    Mx.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); g.applyMatrix4(Mx); g.applyMatrix4(frame); list.push(g);
  };
  const frameAt = (azDeg, dist, sink = 4, yaw = 0) => {                        // az 0 = under the moon, + = right of it
    const a = azDeg * Math.PI / 180, x = Math.sin(a) * dist, z = -Math.cos(a) * dist;
    return new THREE.Matrix4().makeRotationY(-a + yaw).setPosition(x, sheetHeight(x, z) - sink, z);   // local +z looks at the arena
  };
  const paint = [.30, .30, .34], wood = [.17, .115, .085], brass = [.36, .27, .13];
  const box = (w, h, d, c) => col(new THREE.BoxGeometry(w, h, d), ...c);
  {
    const F = frameAt(0, 172, 3), W = 66, H = 104, b = 5.4;                    // the window
    for (const s of [-1, 1]) { put(parts, box(b, H, 7, paint), F, s * W / 2, H / 2, 0); put(parts, box(b * .5, H, 10, paint), F, s * (W / 2 + 3.4), H / 2, .5); }
    put(parts, box(W + 15, 6.5, 13, paint), F, 0, 3, 1.5); put(parts, box(W + 11, 7, 9, paint), F, 0, H + 1.5, .5); put(parts, box(W + 17, 2.6, 13, paint), F, 0, H + 6, .5);
    put(parts, box(2.7, H, 3.4, paint), F, 0, H / 2, 0);
    for (const y of [.335, .665]) put(parts, box(W, 2.7, 3.4, paint), F, 0, H * y, 0);
    put(parts, col(new THREE.CylinderGeometry(1.5, 1.5, W + 44, 10), ...brass), F, 0, H + 15, 5, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) put(parts, col(new THREE.SphereGeometry(3.6, 14, 10), ...brass), F, s * (W / 2 + 23), H + 15, 5);
  }
  // door, bedposts and bear have a surface of their own: aL = the place on the thing itself, w = what it is made of
  const mine = [], TURNED = 0, DOOR = 1, FRAME = 2, BRASS = 3, FUR = 4, HOLE = 5, SHINY = 6, SILK = 7;
  const own = (g, frame, kind, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, inner = null) => {
    g = g.index ? g.toNonIndexed() : g; for (const k in g.attributes) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    Mx.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); g.applyMatrix4(Mx);
    const p = g.attributes.position, l = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) l.set([p.getX(i), p.getY(i), p.getZ(i), kind], i * 4);
    g.setAttribute('aL', new THREE.BufferAttribute(l, 4)); if (inner) g.applyMatrix4(inner); g.applyMatrix4(frame); mine.push(g);
  };
  const raised = (w, h, d, b, c) => {                                         // a board whose front edges are planed off
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setXY(i, Math.sign(p.getX(i)) * (w / 2 - b), Math.sign(p.getY(i)) * (h / 2 - b));
    g.computeVertexNormals(); return col(g, ...c);
  };
  const post = pts => {                                                       // rounded between the turner's cuts
    const out = [], n = pts.length, at = i => pts[Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n - 1; i++) {
      const [r0] = at(i - 1), [r1, y1] = at(i), [r2, y2] = at(i + 1), [r3] = at(i + 2), S = y2 - y1 < .01 ? 1 : 5;
      for (let k = 0; k < S; k++) { const t = k / S, tt = t * t, t3 = tt * t; out.push(new THREE.Vector2(Math.max(0, .5 * (2 * r1 + (r2 - r0) * t * .7 + (2 * r0 - 5 * r1 + 4 * r2 - r3) * tt * .7 + (3 * r1 - r0 - 3 * r2 + r3) * t3 * .7) + (r2 - r1) * .3 * (3 * tt - 2 * t3)), y1 + (y2 - y1) * t)); }
    }
    out.push(new THREE.Vector2(...pts[n - 1])); return col(new THREE.LatheGeometry(out, 26), ...wood);
  };
  const turned = [[0, 0], [7.5, 0], [7.5, 26], [5.2, 28], [6.4, 31], [6.4, 34], [3.9, 37], [5.6, 46], [6.6, 56], [5.9, 66], [4.3, 80], [3.6, 88], [5, 90.5], [5, 93], [3.4, 96], [3.1, 128], [3.9, 131], [3.9, 134], [2.4, 137], [3.2, 141], [4.6, 146], [4.4, 151], [2.5, 155], [0, 157]];
  for (const [az, d] of [[-47, 150], [47, 150], [-131, 165], [126, 172]]) own(post(turned), frameAt(az, d, 6), TURNED);
  {
    const a = frameAt(-47, 150, 6), b = frameAt(47, 150, 6), pa = V.setFromMatrixPosition(a).clone(), pb = new THREE.Vector3().setFromMatrixPosition(b);   // the rail between the foot posts
    const len = pa.distanceTo(pb), I = new THREE.Matrix4().setPosition((pa.x + pb.x) / 2, 0, (pa.z + pb.z) / 2);
    own(raised(len, 7, 5, .8, wood), I, DOOR, 0, 131, 0); own(raised(len, 2.4, 7, .7, wood), I, DOOR, 0, 135.4, 0); own(raised(len, 1.4, 6, .5, wood), I, DOOR, 0, 126.6, 0);
  }
  const doorGlow = [];
  {
    const F = frameAt(180, 196, 6, .0), W = 74, H = 150;                        // the door, left ajar
    for (const s of [-1, 1]) {                                                 // stepped mouldings on foot blocks, and a cornice
      own(raised(8, H, 9, .6, paint), F, FRAME, s * (W / 2 + 4), H / 2, 0); own(raised(4.4, H, 3, 1.1, paint), F, FRAME, s * (W / 2 + 6.4), H / 2, 5.2); own(raised(1.6, H, 2, .6, paint), F, FRAME, s * (W / 2 + 1.6), H / 2, 5);
      own(raised(11, 17, 13, 1, paint), F, FRAME, s * (W / 2 + 4.6), 8.5, 1);
    }
    for (const [w, h, d, y, z] of [[26, 9, 10, 4, 0], [20, 2.6, 13, 1.4, 1], [32, 2.4, 15, 9.4, 1.4], [38, 3.4, 19, 12.4, 2.4]]) own(raised(W + w, h, d, .8, paint), F, FRAME, 0, H + y, z);
    const D = new THREE.Matrix4().makeTranslation(-W / 2, 0, 0).multiply(new THREE.Matrix4().makeRotationY(.50)), leaf = (g, kind, x, y, z, rx = 0) => own(g, F, kind, x, y, z, rx, 0, 0, 1, 1, 1, D);
    leaf(raised(W, H, 3.4, .5, wood), DOOR, W / 2, H / 2, 0);
    for (const [y, h] of [[.22, .30], [.72, .42]]) for (const x of [.27, .73]) {
      const w = W * .35, t = H * h, X = W * x, Y = H * y;
      for (const s of [-1, 1]) { leaf(raised(2.6, t, 2, 1, wood), DOOR, X + s * (w / 2 - 1.3), Y, 2.4); leaf(raised(w, 2.6, 2, 1, wood), DOOR, X, Y + s * (t / 2 - 1.3), 2.4); }
      leaf(raised(w - 8, t - 8, 2.2, 1.9, wood), DOOR, X, Y, 2.2);
    }
    leaf(raised(6, 19, 1, .5, brass), BRASS, W * .925, H * .435, 2.1);
    leaf(col(new THREE.CylinderGeometry(1.1, 1.9, 4, 14), ...brass), BRASS, W * .925, H * .46, 4, Math.PI / 2); leaf(col(new THREE.SphereGeometry(3.3, 20, 14), ...brass), BRASS, W * .925, H * .46, 7);
    leaf(col(new THREE.CircleGeometry(.95, 14), 1, 1, 1), HOLE, W * .925, H * .402, 2.75); leaf(raised(.9, 3.2, .1, .1, [1, 1, 1]), HOLE, W * .925, H * .387, 2.72);
    for (const y of [.1, .5, .9]) leaf(col(new THREE.CylinderGeometry(1.2, 1.2, 9, 10), ...brass), BRASS, .2, H * y, 2.4);
    const x0 = -W / 2 + W * Math.cos(.50) - .6, z0 = -W * Math.sin(.50), g = new THREE.BufferGeometry();       // the gap itself is the lamp
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, z0, W / 2, 0, -2, W / 2, H, -2, x0, H, z0, -W / 2, H, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 2.2], 2)); g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 2]); g.applyMatrix4(F); doorGlow.push(g);
  }
  {
    const F = frameAt(-93, 142, 9, .25), fur = [.16, .115, .085];                 // the bear who has seen everything
    const pale = [.25, .185, .135], ball = (r, kind, c, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) => own(col(new THREE.SphereGeometry(r, kind < 5 ? 26 : 16, kind < 5 ? 18 : 12), ...c), F, kind, x, y, z, 0, 0, rz, sx, sy, sz);
    const s = (r, x, y, z, sx = 1, sy = 1, sz = 1, c = fur) => { for (let k = 0; k < 3; k++) ball(r + k * .75, FUR + k * .3, c, x, y, z, sx, sy, sz); };   // three coats: the outer two are only tips of hair
    s(25, 0, 25, 0, 1, 1.08, .92); s(17.5, 0, 62, 3, 1.1, .96, 1); s(7.4, 0, 57, 18, 1.12, .82, .9, pale); s(15, 0, 23, 11.5, 1, 1.15, .9, pale);
    ball(2.5, SHINY, [.03, .025, .03], 0, 60.2, 24.4, 1.3, .8, .8);
    for (const q of [-1, 1]) {
      s(6.6, q * 14.5, 77, 1, 1, 1, .55); s(4.4, q * 14.5, 77, 3.2, 1, 1, .5, pale);
      s(9.6, q * 24, 33, 10, .82, 1.5, .85); s(11, q * 17, 8, 24, .9, .86, 1.7); s(7, q * 17, 10, 41, 1, 1, .35, pale);
      own(col(new THREE.CylinderGeometry(2.3, 2.5, 1, 20), .05, .045, .055), F, SHINY, q * 7, 65.6, 20, Math.PI / 2 - .12, 0, -q * .32);
      ball(5.6, SILK, [.26, .05, .07], q * 6.6, 45, 21.5, 1.25, .8, .42, q * .35); ball(4.2, SILK, [.2, .035, .055], q * 4.4, 38, 22.6, .5, 1.5, .3, q * .3);
    }
    ball(2.6, SILK, [.3, .06, .08], 0, 45, 23.4, 1, 1, .8); own(col(new THREE.TorusGeometry(14.6, 2, 8, 34), .24, .045, .065), F, SILK, 0, 46.5, 5, Math.PI / 2 + .12, 0, 0, 1.06, 1, 1);
  }
  group.add(makeDenture(frameAt(90, 138, 6), U, moonDir));                       // somebody else's smile, in a glass
  // big dark shapes with moonlight along their edges; the door side gets a little of the warm light
  const furnMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uKeyDir: { value: moonDir } }, vertexColors: true, name: 'furniture',
    vertexShader: 'varying vec3 vN, vR, vC, vP; varying float vY; void main(){ vN = normal; vC = color; vP = position; vec4 w = modelMatrix * vec4( position, 1. ); vY = w.y; vR = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vN, vR, vC, vP; varying float vY; uniform vec3 uKeyDir; uniform float uRot; ${AIR_GLSL} ${ROT_GLSL}
      void main() {
        vec3 vC2 = vC; if ( vC.b > .6 && uRot > .01 ) { float ho, st, hh; vC2 *= rotStain( vP / 7.5, .5, min( uRot * 1.15, 1. ), ho, st, hh ); }             // the false teeth are no better
        vec3 N = normalize( vN ), V = normalize( -vR ); vec3 S = normalize( vec3( uKeyDir.x, .22, uKeyDir.z ) );
        float nv = max( dot( N, V ), 0. ), side = dot( N, S ), rim = pow( 1. - nv, 2.6 );
        vec3 c = vC2 * ( uAirMoon * ( .14 + 1.5 * smoothstep( -.25, 1., dot( N, uKeyDir ) ) + .8 * max( side, 0. ) ) + uAirFar * 2.2 );
        c += uAirMoon * rim * smoothstep( -.35, .7, side ) * ( .35 + vC * 2. ) * 3.0;
        c += vC * uAirWarm * ( 1.6 * max( N.z * -1., 0. ) + 2.2 * rim * max( -N.z + .3, 0. ) );
        float fa = airAmount( vR, cameraPosition.y ); vec3 d = -V; float mo = max( dot( d, uAirMoonDir ), 0. );
        gl_FragColor = vec4( mix( c, airHorizon( d ), clamp( fa * mix( .62, .50, mo * mo ) + .5 * exp( -max( vY, 0. ) / 9. ), 0., 1. ) ), 1. );
      }` });
  const furniture = new THREE.Mesh(mergeGeometries(parts), furnMat); furniture.name = 'furniture'; furniture.matrixAutoUpdate = false; group.add(furniture);

  const uDoor = { value: 1 };
  const woodwork = new THREE.Mesh(mergeGeometries(mine), new THREE.ShaderMaterial({
    uniforms: { ...U, uKeyDir: { value: moonDir }, uDoor }, vertexColors: true, name: 'woodwork',
    vertexShader: 'attribute vec4 aL; varying vec4 vL; varying vec3 vN, vR, vC; varying float vY; void main(){ vN = normal; vC = color; vL = aL; vec4 w = modelMatrix * vec4( position, 1. ); vY = w.y; vR = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec4 vL; varying vec3 vN, vR, vC; varying float vY; uniform vec3 uKeyDir; uniform float uDoor; ${AIR_GLSL} ${ROT_GLSL}
      void main() {
        float kind = floor( vL.w + .01 ), coat = vL.w - kind, h = 0., gloss = 0., shine = 24., ao = 1.; vec3 l = vL.xyz, alb = vC, N = normalize( vN ), V = normalize( -vR );
        if ( kind < .5 ) {                                                        // turned by hand: reeds up the thin shaft, carved leaves round the belly, old varnish
          float a = atan( l.x, l.z ), g = rotN( vec3( l.x * .9, l.y * .07, l.z * .9 ) ), reed = abs( sin( a * 7. ) ) * smoothstep( 95., 98., l.y ) * smoothstep( 129., 126., l.y );
          float u = fract( a * 1.2732 ) * 2. - 1., tip = 63. - 15. * u * u, leaf = smoothstep( tip + .8, tip - 1.2, l.y ) * smoothstep( 37., 39., l.y );
          float rows = smoothstep( .3, 1., abs( sin( a * 4. ) ) ) * smoothstep( 2., 4., l.y ) * smoothstep( 25., 23., l.y );
          h = reed * .8 + leaf * ( 1.1 - .5 * abs( u ) - .35 * smoothstep( .1, .0, abs( u ) ) ) + rows * .5 + g * .12;
          ao = mix( 1., .5 + .5 * reed, step( 95., l.y ) * step( l.y, 129. ) ) * ( 1. - .45 * smoothstep( 1.4, 0., abs( l.y - tip ) ) * step( 39., l.y ) * step( l.y, 66. ) );
          alb *= .65 + .7 * g; alb = mix( alb, vec3( .30, .20, .10 ), leaf * .35 ); gloss = .55;
        } else if ( kind < 1.5 ) {
          float g = rotN( vec3( l.x * .75, l.y * .045, l.z * .7 ) ), f = rotN( vec3( l.x * 3.2, l.y * .10, l.z * 3. ) );
          alb *= ( .35 + .75 * g + .35 * f ) * vec3( 1.12, .92, .74 ); h = ( g + f * .5 ) * .14; gloss = .5;
          if ( abs( N.z ) < .93 && l.y < 149. && l.y > 2. && abs( N.x ) + abs( N.y ) > .2 ) ao = N.y > .3 ? 1.5 : N.y < -.3 ? .3 : .55;     // the planed edges of the panels
        } else if ( kind < 2.5 ) {                                                // painted many times, and chipped where hands and toys have been
          float g = rotN( l * .16 ), chip = smoothstep( .70, .74, rotN( l * vec3( .3, .16, .3 ) ) * .75 + rotN( l * 1.3 ) * .25 + smoothstep( 45., 0., l.y ) * .10 );
          alb = mix( alb * ( .85 + .3 * g ), vec3( .16, .115, .09 ), chip ); h = -chip * .2; gloss = .25;
        } else if ( kind < 3.5 ) { alb *= .8 + .5 * rotN( l * .8 ); gloss = 2.6; shine = 40.; }
        else if ( kind < 4.5 ) {                                                  // mohair, worn thin, with the seam down the middle
          vec3 q = l * vec3( 1.05, .55, 1.05 ) + vec3( 0., sin( l.x * .3 ) * 1.5, 0. ); float hair = rotN( q ) * .6 + rotN( q * 2.1 + 7. ) * .4, bald = rotN( l * .09 + 3. );
          if ( coat > .1 && hair < .28 + coat * .55 + bald * .16 ) discard;
          float seam = smoothstep( .55, .15, abs( l.x ) ) * step( 8., l.z );
          alb *= ( .62 + .5 * hair + coat * .5 ) * mix( 1.2, .75, bald ); alb *= 1. - .6 * seam; h = hair * .3 - seam * .5; ao = .62 + .55 * coat + .2 * hair;
        } else if ( kind < 5.5 ) { gl_FragColor = vec4( mix( vec3( .02 ), vec3( 2.6, 1.35, .55 ), uDoor ), 1. ); return; } // the light behind it looks through the keyhole
        else if ( kind < 6.5 ) { vec2 q = abs( l.xy - vec2( sign( l.x ) * 7., 65.6 ) ); alb *= 1. - .8 * smoothstep( .45, .3, length( q - .62 ) ) * step( 62.5, l.y ); gloss = 3.; shine = 60.; }
        else { float f = sin( atan( l.x, l.y - 45. ) * 9. ); h = f * .35; alb *= .8 + .3 * f; gloss = .5; shine = 10.; }
        vec3 sx = dFdx( vR ), sy = dFdy( vR ), r1 = cross( sy, N ), r2 = cross( N, sx ); float det = dot( sx, r1 );
        vec3 gr = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); gr *= min( 1., .55 * abs( det ) / max( length( gr ), 1e-9 ) ); N = normalize( abs( det ) * N - gr );
        vec3 S = normalize( vec3( uKeyDir.x, .22, uKeyDir.z ) ), H = normalize( S + V ), warm = vec3( 1., .47, .17 );
        float nv = max( dot( kind > 3.5 && kind < 4.5 ? normalize( vN ) : N, V ), 0. ), side = dot( N, S ), rim = pow( 1. - nv, 2.6 );
        vec3 c = alb * ao * ( uAirMoon * ( .18 + 1.6 * smoothstep( -.25, 1., dot( N, uKeyDir ) ) + 1.1 * max( side, 0. ) ) + uAirFar * 2.2 );
        c += uAirMoon * rim * smoothstep( -.35, .7, side ) * ( .35 + alb * 2. ) * ( kind < .5 ? 2.6 : 1.6 ) * ao;
        c += alb * uAirWarm * ( 1.6 * max( -N.z, 0. ) + 2.2 * rim * max( -N.z + .3, 0. ) ) * ao;
        c += uAirMoon * gloss * ( pow( max( dot( N, H ), 0. ), shine ) * .9 + .10 * pow( max( dot( reflect( -V, N ), vec3( 0., 1., 0. ) ), 0. ), 2. ) ) * ( .3 + alb );
        if ( kind > .5 && kind < 3.5 && vR.z > 90. && abs( vR.x ) < 70. ) {        // lamplight licks round the edge of the leaf and the frame
          float gap = 32., near = exp( -abs( abs( vR.x + cameraPosition.x ) - gap ) / 7. );
          near = max( near * ( .3 + .7 * max( 1. - abs( N.z ), 0. ) ), 2.2 * exp( -length( vec2( vR.x + cameraPosition.x + 25., l.y - 150. ) ) / 26. ) * step( .3, -N.y ) );
          c += warm * ( .02 + alb * 2.6 ) * near * uDoor;
        }
        float fa = airAmount( vR, cameraPosition.y ); vec3 d = -V; float mo = max( dot( d, uAirMoonDir ), 0. );
        gl_FragColor = vec4( mix( c, airHorizon( d ), clamp( fa * mix( .52, .46, mo * mo ) + .5 * exp( -max( vY, 0. ) / 9. ), 0., 1. ) ), 1. );
      }` }));
  woodwork.name = 'woodwork'; woodwork.matrixAutoUpdate = false; group.add(woodwork);
  // light behind the door
  const doorMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uDoor }, name: 'door',
    vertexShader: 'varying vec2 vUv; varying vec3 vR; void main(){ vUv = uv; vec4 w = modelMatrix * vec4( position, 1. ); vR = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vR; uniform float uDoor; ${AIR_GLSL} void main(){ vec2 u = vUv; float up = clamp( u.y, 0., 1. ), over = max( u.y - 1., 0. );
      vec3 c = mix( vec3( 1.5, .60, .19 ), vec3( 2.7, 1.62, .78 ), smoothstep( .0, .75, up ) ); c *= .72 + .75 * exp( -pow( ( u.x - .45 ) * 2.4, 2. ) - pow( ( up - .74 ) * 2.6, 2. ) );   // a lamp on the landing
      c *= mix( .62, 1., smoothstep( .0, .22, u.x ) * smoothstep( 1., .84, u.x ) ); c *= 1. - .10 * smoothstep( .35, .65, abs( fract( u.x * 5. ) - .5 ) * 2. ) * step( .22, up ); c *= 1. - .3 * smoothstep( .012, .004, abs( up - .22 ) );   // wallpaper and rail
      c *= exp( -over * 1.3 ); gl_FragColor = vec4( mix( c * uDoor, airHorizon( normalize( vR ) ), .25 ), 1. ); }` });
  const door = new THREE.Mesh(doorGlow[0], doorMat); group.add(door);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(190, 230), new THREE.ShaderMaterial({                   // what the light does to the air in front of it
    uniforms: { uDoor }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, name: 'doorHalo',
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: `varying vec2 vP; uniform float uDoor; void main(){ vec2 d = vec2( max( abs( vP.x ) - 5., 0. ), max( abs( vP.y ) - 66., 0. ) ); float r = length( d ), e = smoothstep( 95., 45., abs( vP.x ) ) * smoothstep( 115., 80., abs( vP.y ) );
      gl_FragColor = vec4( vec3( 1., .50, .19 ) * ( .34 * exp( -r / 7. ) + .17 * exp( -r / 26. ) ) * e * uDoor, 1. ); }` }));
  halo.position.set(-28, 72, 184); halo.rotation.y = Math.PI; halo.renderOrder = -55; group.add(halo);

  // curtains breathing in the window
  const curtains = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 26, 18), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, side: THREE.DoubleSide, depthWrite: false, name: 'curtain',
    vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vR; varying vec3 vN; void main(){ vUv = uv; float s = instanceMatrix[0][0] < 0. ? 1. : 0.; vec3 p = position; float k = 1. - uv.y; float t = uTime * .55 + s * 1.7;
      float fold = sin( uv.x * 30. + sin( uv.y * 4. + t ) * .8 ); float bil = pow( k, 1.4 ) * ( .62 + .38 * sin( t * 1.1 + uv.x * 2. ) );
      vec4 w = instanceMatrix * vec4( p, 1. ); w.z += fold * 1.6 * ( .4 + k ) + bil * 26. * ( .4 + uv.x ); w.x += instanceMatrix[0][0] * bil * uv.x * .20; w.y += bil * uv.x * 5.; vN = normalize( vec3( cos( uv.x * 30. + sin( uv.y * 4. + t ) * .8 ) * .9, .15, 1. ) );
      vR = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vR; varying vec3 vN; ${AIR_GLSL} void main(){ vec3 d = normalize( vR ); float b = pow( max( dot( d, uAirMoonDir ), 0. ), 7. ); float f = .5 + .5 * vN.x; vec3 c = uAirMoon * ( .35 + b * 1.5 ) * ( .45 + .75 * f ); float fa = airAmount( vR, cameraPosition.y );
      gl_FragColor = vec4( mix( c, airHorizon( d ), fa * .6 ), ( .50 + .32 * f ) * smoothstep( 0., .05, vUv.y ) ); }` }), 2);
  for (const s of [0, 1]) { Mx.compose(V.set(s ? 40 : -40, 62 + sheetHeight(0, -172) - 3, -166), Q.identity(), new THREE.Vector3(s ? -34 : 34, 116, 1)); curtains.setMatrixAt(s, Mx); }
  curtains.frustumCulled = false; curtains.renderOrder = -61; group.add(curtains);

  return { group, U, visDir, moon, furniture, furnMat, doorMat, curtains, stars, dome, moonRadius: MOON_R / MOON_D };
}
