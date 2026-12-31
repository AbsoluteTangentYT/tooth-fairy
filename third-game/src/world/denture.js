// Somebody else's smile, in a glass of water: gums of pink wax, twenty-eight teeth, one of them gold, and a tablet fizzing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR_GLSL } from './atmosphere.js';
import { ROT_GLSL } from '../core/rot.js';
import { gridGeometry, toothGeometry } from '../boss/parts/shape.js';
import { mulberry } from './noise.js';

const H = 74, WATER = H * .78;
const sm = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
// one half of a jaw from the middle outwards: kind, width, length of the crown, depth
const TOP = [['incisor', 3.3, 7.2, 3.3], ['incisor', 2.6, 6.5, 3.0], ['canine', 2.7, 7.4, 3.8], ['molar', 2.7, 5.6, 3.7], ['molar', 2.7, 5.3, 3.9], ['molar', 3.6, 5.0, 4.4], ['molar', 3.5, 4.6, 4.3]];
const LOW = [['incisor', 2.2, 6.2, 2.9], ['incisor', 2.4, 6.2, 2.9], ['canine', 2.6, 6.9, 3.6], ['molar', 2.7, 5.5, 3.6], ['molar', 2.8, 5.2, 3.8], ['molar', 3.8, 4.9, 4.4], ['molar', 3.7, 4.5, 4.3]];
const CROWN = { incisor: [.47, .5, .3], canine: [.36, .56, .32], molar: [.62, .42, .58] };

// kind: 0 gum, 1 tooth, 2 gold. at: place inside one tooth and its seed, for the rot
function dress(g, color, kind, at) {
  const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), k = new Float32Array(n), t = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c.set(color(i), i * 3); k[i] = kind; t.set(at(i), i * 4); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('kind', new THREE.BufferAttribute(k, 1)); g.setAttribute('at', new THREE.BufferAttribute(t, 4));
  g.deleteAttribute('uv');
  return g;
}

function jaw(top, rnd) {
  const s = top ? 1 : -1, list = top ? TOP : LOW, parts = [], y0 = 33 + s * 7.6, tilt = top ? -.05 : .07, wide = top ? 1 : .96;
  const curve = (a, r = 1) => new THREE.Vector3(Math.sin(a) * 13 * r * wide, 0, -4.5 + Math.cos(a) * 15.5 * r * wide);
  // where every tooth stands: walk along the arch, tooth by tooth
  const spots = [];
  for (const side of [1, -1]) {
    let a = 0;
    for (const [i, [kind, w, h, d]] of list.entries()) {
      const pace = (x) => curve(x + .01).distanceTo(curve(x)) / .01;
      const half = w * .5 / pace(a); a += half; spots.push({ a: a * side, half, kind, w, h, d, i, side }); a += w * .5 / pace(a);
    }
  }
  const end = Math.max(...spots.map((q) => Math.abs(q.a) + q.half)) + .03;
  const near = (a) => spots.reduce((x, q) => (Math.abs(q.a - a) < Math.abs(x.a - a) ? q : x));
  // the gum: a roll along the arch, scalloped round every neck, with the roots showing through it
  const cols = 180, rows = 22, tone = [];
  const roll = gridGeometry(cols, rows, (u, v, p) => {
    const a = (u * 2 - 1) * end, q = near(a), f = Math.max(-1, Math.min(1, (a - q.a) / q.half)), ph = v * Math.PI * 2, out = Math.cos(ph), up = Math.sin(ph);
    const taper = Math.pow(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 14), .5), root = Math.cos(f * Math.PI / 2) ** 2, lip = Math.max(0, -up);
    const c = curve(a), n = new THREE.Vector3(Math.sin(a) * 15.5, 0, Math.cos(a) * 13).normalize();
    const r = (out > 0 ? 2.5 + .75 * root * (1 - .6 * lip) : 2.3) * taper;
    p.copy(c).addScaledVector(n, out * r);
    p.y = y0 + s * (up * 4.1 * taper - lip ** 2 * (1.5 * Math.abs(f) ** 2.4 - .5) * taper);
    tone.push(sm(.05, .9, lip) * (1 - Math.abs(f) ** 3 * .5) + (1 - root) * .22 * Math.max(0, out));
  }, { wrapU: false, flip: top });
  parts.push(dress(roll, (i) => { const k = 1 - .5 * Math.min(1, tone[i] ?? 0); return [.62 * k, .2 * k * k, .21 * k * k]; }, 0, () => [0, 0, 0, 0]));
  if (top) { // the plate, vaulted like a palate
    const plate = gridGeometry(48, 12, (u, v, p) => { const a = (u * 2 - 1) * end; p.copy(curve(a, 1 - v * .985)); p.y = y0 + 1 + 5.2 * (1 - (1 - v) ** 2) + .22 * Math.sin(v * 24) * (1 - v); }, { flip: true });
    parts.push(dress(plate, () => [.42, .12, .13], 0, () => [0, 0, 0, 0]));
  }
  const m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  for (const q of spots) {
    const g = toothGeometry(q.kind, { seg: 16, rows: 16, root: .4 }), [cw, ch, cd] = CROWN[q.kind], own = rnd(), local = g.attributes.position.clone();
    Z.set(Math.sin(q.a) * 15.5, 0, Math.cos(q.a) * 13).normalize();                 // out of the mouth
    Y.set(0, -s, 0).addScaledVector(Z, .13 + (rnd() - .5) * .07).addScaledVector(X.set(Z.z, 0, -Z.x), (rnd() - .5) * .07).normalize(); // the crown
    X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y);
    m.makeBasis(X, Y, Z).scale(new THREE.Vector3(q.w * .99 / cw, q.h / ch, q.d / cd));
    const c = curve(q.a).addScaledVector(Z, .25); c.y = y0 - s * (3.1 + rnd() * .25);
    g.applyMatrix4(m.setPosition(c));
    const gold = top && q.i === 3 && q.side === 1, w = .93 + own * .1;
    parts.push(dress(g, (i) => {
      const y = local.getY(i) / ch, x = Math.abs(local.getX(i)) / (cw * .5), k = (.45 + .55 * sm(-.05, .3, y)) * (1 - .4 * sm(.62, 1, x));   // shade at the neck and where it touches its neighbour
      return gold ? [1 * k, .66 * k, .24 * k] : [.93 * w * k, .89 * w * k * (.93 + .07 * sm(0, .5, y)), .79 * w * k * (.8 + .25 * sm(0, .8, y))];
    }, gold ? 2 : 1, (i) => [local.getX(i), local.getY(i), local.getZ(i), own]));
  }
  const g = mergeGeometries(parts);
  g.translate(0, -y0, 0); g.rotateX(tilt); g.translate(0, y0, 0);
  if (top) { g.rotateZ(-.035); g.translate(.5, 1.6, .4); }
  return g;
}

// frame: where the glass stands. U: the uniforms of the sky. Returns a group with the smile, the glass and the bubbles.
export function makeDenture(frame, U, moonDir) {
  const group = new THREE.Group(), rnd = mulberry(28), low = jaw(false, rnd);
  group.name = 'denture'; group.applyMatrix4(frame); group.updateMatrixWorld(true);
  low.translate(0, -2.2, 0);
  const world = 'vec4 w = modelMatrix * vec4( position, 1. ); vR = w.xyz - cameraPosition; vN = mat3( modelMatrix ) * normal; gl_Position = projectionMatrix * viewMatrix * w;';
  const smile = new THREE.Mesh(mergeGeometries([jaw(true, rnd), low]), new THREE.ShaderMaterial({
    uniforms: { ...U, uKeyDir: { value: moonDir } }, vertexColors: true, side: THREE.DoubleSide, name: 'denture',
    vertexShader: `attribute float kind; attribute vec4 at; varying vec3 vN, vR, vC, vP; varying vec4 vAt; varying float vK; void main(){ vC = color; vP = position; vAt = at; vK = kind; ${world} }`,
    fragmentShader: /* glsl */`varying vec3 vN, vR, vC, vP; varying vec4 vAt; varying float vK; uniform vec3 uKeyDir; uniform float uRot, uTime; ${AIR_GLSL} ${ROT_GLSL}
      void main() {
        vec3 N = normalize( vN ), V = normalize( -vR ); if ( dot( N, V ) < 0. ) N = -N;
        float gum = 1. - step( .5, vK ), gold = step( 1.5, vK ), tooth = 1. - gum - gold, sick = 0.;
        vec3 c0 = vC;
        if ( uRot > .01 ) {
          float ho, st, hh;
          if ( tooth > .5 ) { c0 *= rotStain( vAt.xyz * 1.1 + vAt.w * vec3( 37., 11., 23. ), smoothstep( .45, -.1, vAt.y ), min( uRot * ( .55 + .7 * vAt.w ), 1. ), ho, st, hh ); sick = max( st, ho ); }
          else if ( gum > .5 ) { float n = rotN( vP * .35 ) * .65 + rotN( vP * 1.1 ) * .35, b = smoothstep( .62, .3, n + ( 1. - uRot ) * .45 ); c0 = mix( c0, vec3( .10, .06, .05 ), b * .85 ); sick = b; }
        }
        float fine = rotN( vP * 2.6 ); N = normalize( N + gum * .16 * ( vec3( fine, rotN( vP * 2.6 + 9. ), rotN( vP * 2.6 + 17. ) ) - .5 ) );  // stippled like orange peel
        vec3 S = normalize( vec3( uKeyDir.x, .22, uKeyDir.z ) ), Hv = normalize( uKeyDir + V ), Hl = normalize( normalize( vec3( V.x, .75, V.z ) + S * .55 ) + V );
        float nv = max( dot( N, V ), 0. ), side = dot( N, S ), rim = pow( 1. - nv, 2.6 ), front = max( dot( N, normalize( V + vec3( 0., .7, 0. ) + S * .4 ) ), 0. );
        vec3 c = c0 * ( uAirMoon * ( .12 + 1.35 * smoothstep( -.25, 1., dot( N, uKeyDir ) ) + .7 * max( side, 0. ) + .85 * front * front ) + uAirFar * 2. );
        c += c0 * vec3( 1., .32, .28 ) * uAirMoon * gum * .35 * smoothstep( -.6, .3, side ) * smoothstep( .8, .2, side );              // light that goes through the wax
        // light through the moving water
        vec2 q = vP.xz * .32 + vP.y * vec2( .11, .17 ); float t = uTime * .5;
        float ca = sin( q.x * 2.1 + t + 1.7 * sin( q.y * 1.7 - t * .7 ) ) + sin( q.y * 2.6 - t * 1.2 + 1.5 * sin( q.x * 1.9 + t * .6 ) );
        c *= .86 + .5 * pow( max( 1. - abs( ca ) * .8, 0. ), 3. ) * max( N.y * .6 + .5, 0. );
        float wet = ( 1. - .85 * sick );
        float gl = pow( max( dot( N, Hl ), 0. ), 70. ) * 1.5 + pow( max( dot( N, Hv ), 0. ), 38. ) * 1.4;
        c += uAirMoon * gl * wet * mix( vec3( 1. ), c0 * 2.2, gold ) * ( 1. + gold * 1.4 );
        c += uAirMoon * rim * smoothstep( -.35, .7, side ) * ( .25 + c0 * 1.3 ) * 1.7 * ( .3 + .7 * wet );
        float fa = airAmount( vR, cameraPosition.y ); vec3 d = -V;
        gl_FragColor = vec4( mix( c, airHorizon( d ), clamp( fa * .50, 0., 1. ) ), 1. );
      }` }));
  smile.name = 'false teeth';

  // the glass: a cut tumbler, twelve facets below, a thick foot and a rolled rim; inside it the water with its skin
  const outer = [[0, 0], [20, 0], [21.2, .8], [22, 3], [22.5, 10], [23.4, H * .44], [23.7, H * .48], [23.9, H * .52], [24.8, H * .8], [25.4, H - .9], [25.3, H - .2], [24.9, H], [24.4, H - .5], [23.8, H * .8], [22.6, H * .5], [21, 8], [19.6, 5.2], [12, 4.2], [0, 3.8]].map((p) => new THREE.Vector2(...p));
  const cup = new THREE.LatheGeometry(outer, 96), p = cup.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z), f = ((a / (Math.PI / 6)) % 1 + 1.5) % 1 - .5;
    if (r > 21 && y > 1 && y < H * .5) { const k = 1 - .022 * (1 - Math.abs(f) * 2) * sm(H * .5, H * .44, y); p.setX(i, x * k); p.setZ(i, z * k); }
  }
  cup.computeVertexNormals();
  const water = new THREE.CylinderGeometry(23.3, 20.2, WATER - 5, 64, 1, true); water.translate(0, (WATER + 5) / 2, 0);
  const skin = gridGeometry(64, 8, (u, v, o) => { const r = v * 23.4, a = u * Math.PI * 2; o.set(Math.sin(a) * r, WATER + .9 * sm(.86, 1, v), Math.cos(a) * r); }, { wrapU: true });
  const what = (g, k) => { const n = g.attributes.position.count; for (const q of Object.keys(g.attributes)) if (q !== 'position' && q !== 'normal') g.deleteAttribute(q); g.setAttribute('what', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1)); return g; };
  const glass = new THREE.Mesh(mergeGeometries([what(water, 1), what(skin, 2), what(cup, 0)]), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, name: 'glass',
    vertexShader: `attribute float what; varying vec3 vN, vR, vP; varying float vW; void main(){ vP = position; vW = what; ${world} }`,
    fragmentShader: /* glsl */`varying vec3 vN, vR, vP; varying float vW; uniform float uTime; ${AIR_GLSL}
      void main() {
        vec3 V = normalize( -vR ), N = normalize( vN ); if ( dot( N, V ) < 0. ) N = -N;
        if ( vW > 1.5 ) N = normalize( N + vec3( sin( vP.x * .7 + uTime * .8 ), 0., cos( vP.z * .6 - uTime * .7 ) ) * .035 );
        float f = pow( 1. - max( dot( N, V ), 0. ), 2.8 ), cup = 1. - step( .5, vW ), body = step( .5, vW ) * ( 1. - step( 1.5, vW ) ), top = step( 1.5, vW );
        vec3 R = reflect( -V, N ); float s = pow( max( dot( R, uAirMoonDir ), 0. ), 60. );
        float pane = smoothstep( .025, .0, abs( abs( R.x * .8 + R.y * .25 ) - .42 ) ) * step( .0, R.y );                                     // the window, bent round the glass
        float edge = smoothstep( ${(H - 1.6).toFixed(1)}, ${H.toFixed(1)}, vP.y ) + smoothstep( 3.2, .6, vP.y ) * .6;
        vec3 c = uAirMoon * ( .22 + f * 1.7 + edge * .9 + pane * .8 ) + uAirMoon * s * 9.; float a = .06 + f * .62 + s + edge * .30 + pane * .16;
        if ( body > .5 ) { c = mix( uAirFar * 1.6, uAirMoon * .55, .4 + .3 * vP.y / ${H.toFixed(1)} ); a = .10 + f * .22; }
        if ( top > .5 ) { float m = smoothstep( 21.6, 23.2, length( vP.xz ) ); c = uAirMoon * ( .5 + f * .8 + m * 1.2 ) + uAirMoon * s * 6.; a = .14 + f * .3 + m * .45 + s; }
        float fa = airAmount( vR, cameraPosition.y );
        gl_FragColor = vec4( mix( c, airHorizon( -V ), fa * .75 ), clamp( a, 0., 1. ) * ( 1. - fa * .40 ) );
      }` }));
  glass.renderOrder = -60; glass.name = 'tumbler';

  // the tablet on the bottom and what rises from it
  const n = 170, seed = new Float32Array(n * 3), zero = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) seed.set([rnd(), rnd(), rnd()], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(zero, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const bubbles = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, name: 'bubbles',
    vertexShader: `attribute vec3 seed; uniform float uTime; varying float vA; varying vec3 vR; void main(){
      float k = fract( seed.x + uTime * ( .035 + .05 * seed.y ) ), a = seed.z * 6.283, r = mix( 2. + 3. * seed.y, 6. + 13. * fract( seed.z * 7.7 ), smoothstep( 0., .5, k ) );
      vec3 p = vec3( 7. + sin( a ) * r * .9 - 7. * smoothstep( 0., .6, k ), 5.5 + k * ${(WATER - 5.5).toFixed(1)}, 9. + cos( a ) * r * .8 - 8. * smoothstep( 0., .6, k ) ); p.xz += .6 * sin( uTime * 1.6 + seed.yx * 40. + k * 20. );
      vA = smoothstep( 0., .04, k ) * smoothstep( 1., .97, k ); vec4 w = modelMatrix * vec4( p, 1. ); vR = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w;
      gl_PointSize = projectionMatrix[1][1] * ( .5 + .8 * seed.y * seed.y ) * ( .6 + .6 * k ) * 1000. / gl_Position.w; }`,
    fragmentShader: `varying float vA; varying vec3 vR; ${AIR_GLSL} void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length( q ); if ( r > 1. ) discard;
      float a = smoothstep( .45, .9, r ) * .55 + smoothstep( .35, .0, length( q - vec2( -.3, -.35 ) ) ) * .9 + .08; gl_FragColor = vec4( mix( uAirMoon * 1.5, airHorizon( normalize( vR ) ), airAmount( vR, cameraPosition.y ) * .5 ), a * vA * .8 ); }` }));
  bubbles.frustumCulled = false; bubbles.renderOrder = -61;
  group.add(smile, bubbles, glass);
  return group;
}
