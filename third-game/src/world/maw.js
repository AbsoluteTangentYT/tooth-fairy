// Phase two: the hollow in the sheet was a mouth all along. Two rows of teeth, gums, and jaws that listen to the fight.
import * as THREE from 'three';
import { fadeable } from './props.js';
import { noise, smooth, mulberry, lerp } from './noise.js';
import { sheetHeight } from './terrain.js';
import { addRot } from '../core/rot.js';
import { bakeEnamel, bakeGum } from './bake.js';

const LOW = 32, R0 = 30.4;

// a smooth line through the points, without steps at them
const at = (q, t) => { const f = Math.min(1, Math.max(0, t)) * (q.length - 1), i = Math.min(f | 0, q.length - 2), k = f - i, b = q[i], c = q[i + 1], a = q[i - 1] ?? 2 * b - c, d = q[i + 2] ?? 2 * c - b; return b + .5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a))); };
const bell = (x, w) => Math.exp(-x * x / (w * w));

// One tooth of the giant jaws, one wide and one high: neck at 0, edge at 1, root below, +z looks into the mouth. 0 incisor, 1 canine, 2 molar, 3 premolar.
// worn: its own shape (chips, slope, asymmetry). cut: broken off at that height. The colour carries masks: r light that gets there, g how thin it is, b pits, fissures and breaks.
const SHAPE = [      // half width, front and back from neck to edge, squareness at neck and edge
  { w: [.365, .43, .465, .488, .50, .485], f: [.27, .315, .30, .245, .175, .085], b: [.27, .29, .19, .11, .075, .055], sq: [2.2, 3.6] },
  { w: [.35, .425, .48, .50, .49, .455], f: [.33, .39, .385, .335, .25, .13], b: [.33, .36, .27, .19, .14, .10], sq: [2.1, 2.6] },
  { w: [.405, .455, .49, .50, .49, .455], f: [.40, .455, .47, .455, .42, .36], b: [.40, .45, .465, .45, .41, .35], sq: [2.7, 3.3] },
  { w: [.365, .44, .485, .50, .48, .435], f: [.35, .415, .425, .395, .335, .26], b: [.35, .41, .42, .39, .33, .26], sq: [2.2, 2.7] }];
function jawTooth(kind, segU, segV, seed, chipped, cut = 9) {
  const pos = [], col = [], uv = [], idx = [], F = SHAPE[kind], rnd = mulberry(seed), W = segU + 1;
  const skew = (rnd() - .5) * .14, wear = rnd() * .05, turn = rnd() < .5 ? -1 : 1, chips = chipped ? [[(rnd() < .5 ? -1 : 1) * (.16 + rnd() * .2), .13 + rnd() * .12, .09 + rnd() * .09]] : [];
  const cusps = kind === 2 ? [[-.27, .25, .17], [.20, .27, .15], [-.25, -.24, .19], [.23, -.23, .16], [.43, .10, .10]] : [[.02, .20, .17], [0, -.20, .12]];
  // how high the top is over a point of the crown
  const crown = (x, z) => {
    const u = x * 2 * turn, au = Math.abs(u), chip = chips.reduce((s, [c, w, d]) => Math.max(s, d * Math.min(1, 1.5 * Math.max(0, 1 - Math.abs(x - c + .03 * noise(z * 9, seed)) / w))), 0);
    if (kind === 0) return 1 - (u > 0 ? .16 * au ** 4.5 : .07 * au ** 7) + skew * x - wear * au * .6 - chip + .010 * Math.cos(x * 13) + .012 * noise(x * 15 + seed, 3);
    if (kind === 1) return 1.05 - (u > 0 ? .44 : .37) * Math.pow(au * au + .012, .43) - chip * .5 + .010 * noise(x * 13 + seed, 3);
    let c = 0; for (const [cx, cz, h] of cusps) c = Math.max(c, h - Math.hypot(x - cx, (z - cz) * .8) * (kind === 2 ? .62 : .60)); const n = noise(x * 9 + seed, z * 9);
    return (kind === 2 ? .85 : .86) + Math.max(c, -.10) + n * .018 - chip * .6 - (kind === 3 ? .05 * au ** 3 : .06 * au ** 6);
  };
  const ROOT = Math.round(segV * .24), CAP = Math.round(segV * .24), SIDE = segV - ROOT - CAP;
  for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) {
    const an = (i / segU - .25) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), below = Math.max(0, 1 - j / ROOT), t = Math.min(1, Math.max(0, (j - ROOT) / SIDE)), over = Math.max(0, (j - ROOT - SIDE) / CAP);
    const sq = lerp(F.sq[0], F.sq[1], smooth(0, .8, t)), R = 1 / Math.pow(Math.abs(ca) ** sq + Math.abs(sa) ** sq, 1 / sq), close = Math.cos(over * Math.PI / 2) ** .8, face = Math.abs(sa) ** .7, front = sa > 0;
    let x = ca * R * at(F.w, t), z = sa * R * at(front ? F.f : F.b, t), groove = 0;
    const u = x / .5;
    if (front || kind > 1) {                                                               // what the light runs over: three lobes, one strong ridge, or furrows between the cusps
      if (kind === 0) z += Math.sign(sa) * face * (.017 * Math.cos(u * 6.2 + skew * 4) * smooth(.12, .7, t) + .012 * bell(t - .10, .1));
      if (kind === 1) z += face * (.060 * bell(u + .05 * turn, .34) * smooth(.02, .5, t) - .02 * bell(Math.abs(u) - .55, .2) * smooth(.2, .7, t));
      if (kind === 2) { groove = Math.max(bell(x + .035, .036), bell(x - .335, .028) * .8) * smooth(.16, .62, t); z *= 1 - .17 * groove * face; }
      if (kind === 3) z += Math.sign(sa) * face * .035 * bell(u, .4) * smooth(.1, .6, t);
    }
    if (below) {                                                                          // roots: narrower, a hollow down the middle, two of them under a molar
      const k = 1 - .52 * below ** 1.4, fork = kind === 2 ? bell(x, .13) * smooth(.12, .6, below) : bell(x, .10) * .25 * below; z *= k * (1 - .8 * fork) ; x *= kind === 2 ? 1 - .24 * below : k; groove = Math.max(groove, fork * .7);
    }
    x *= close; z *= close;
    let top = crown(x, z), y = below ? -.46 * below ** .9 : t * (top - .05 * (kind === 2 ? 1 : .6)) + Math.sin(over * Math.PI / 2) * .05 * (kind === 2 ? 1 : .6), broke = 0;
    if (t < 1 && !below) y = lerp(t * .95, y, smooth(.25, .95, t));
    const crag = cut + .35 * x + .15 * noise(x * 5 + seed, z * 5) + .06 * noise(x * 15, z * 15 + seed); if (y > crag) { y = crag + (y - crag) * .03 - .12 * bell(Math.hypot(x, z), .13); broke = 1; }
    const n = noise(x * 5 + seed * 7, y * 5 + z * 4) * .6 + noise(x * 12 + seed, y * 10 - z * 9) * .4; x += n * .011 * ca; z += n * .013 * sa;
    const tight = smooth(.33, .5, Math.abs(x)), fiss = kind > 1 && over > .05 ? smooth(.03, -.07, top - (kind === 2 ? .89 : .90)) * smooth(.05, .5, over) : 0;
    const light = (1 - .62 * tight) * lerp(.58, 1, smooth(-.24, .12, y)) * (front ? 1 : .8), thin = broke ? 0 : (kind === 0 ? smooth(.60, .97, t) : kind === 1 ? smooth(.74, 1, y) * .8 : smooth(.86, 1.02, y) * .6);
    pos.push(x, y, z); uv.push(i / segU * 2, (y + .5) / 1.6); col.push(light, thin, Math.max(broke * (.30 + .7 * bell(Math.hypot(x, z), .10)), fiss, groove * .55 * (below ? 1 : smooth(.3, .8, t))));
    if (i < segU && j < segV) { const a = j * W + i, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return solid(pos, col, uv, idx, Array.from({ length: segV + 1 }, (_, j) => [j * W, j * W + segU]));
}

// pairs: vertices that lie on each other where the picture begins again. They get the same normal, so that there is no seam in the light
function solid(pos, col, uv, idx, pairs) {
  const g = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', pos, 3], ['color', col, 3], ['uv', uv, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  g.setIndex(idx); g.computeVertexNormals(); const q = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [i, j] of pairs) { a.fromBufferAttribute(q, i).add(b.fromBufferAttribute(q, j)).normalize(); q.setXYZ(i, a.x, a.y, a.z); q.setXYZ(j, a.x, a.y, a.z); }
  return g;
}

// Wet flesh. It lies in a rolled edge round the neck of every tooth, swells over its root and climbs to a point between two of them.
function gumRing(row, up) {
  const US = 20, line = [], pos = [], col = [], uv = [], idx = [], N = row.length, SV = 18, s = up ? -1 : 1;
  for (let q = 0; q <= N; q++) for (let i = 0; i < (q < N ? US : 1); i++) line.push([row[q % N], row[(q + N - 1) % N], row[(q + 1) % N], Math.sin((i / US - .5) * Math.PI) * .75 + (i / US * 2 - 1) * .25, q === N ? Math.PI * 2 : 0]);
  line.forEach(([o, prev, next, u, plus], i) => {
    const au = Math.abs(u), side = u < 0 ? prev : next, a = o.a + u * (u < 0 ? o.left : o.right) + plus, m = au * au * au * .5, mix = (p) => lerp(p(o), p(side), m);      // half of each where they meet
    const em = 1 - au ** 2.2, ground = mix(p => p.gum), r = mix(p => p.r), gone = o.stub === 0, tip = .5 * (o.h + side.h) * (gone || side.stub === 0 ? .18 : .43) * (1 - .16 * noise(a * 9, up ? 5 : 1));
    const H = ground + lerp(o.h * o.rec, tip, au ** 2.2) + .09 * noise(a * 17, up ? 9 : 2), deep = o.dz * Math.pow(Math.max(0, 1 - (au / .86) ** 2.4), 1 / 2.4) * (gone ? .8 : 1), f = r - Math.max(deep, lerp(deep, .5 * (o.dz + side.dz) * .46, smooth(.45, 1, au))), foot = up ? ground - 4.6 : -1.7, fat = .85 + .25 * noise(a * 13, 4) + (o.puff || 0) * em;
    const pts = [[R0 - 3.9, foot], [R0 - 3.35 - .25 * em, lerp(foot, H, .32)], [f - (.70 + .52 * em) * fat, lerp(foot, H, .66)], [f - (.52 + .24 * em) * fat, H - .82], [f - .40 * fat, H - .30], [f - .20, H - .02], [f + .05, H - .04], [Math.min(f + .34, r - .02), H - .40 * em - .12],
      [r, H - .15 - (gone ? 1.5 : 1.1) * em], [Math.max(r + deep - .34, r + .02), H - .40 * em - .12], [r + deep + .20, H], [r + deep + .9, H - 1], [R0 + 3.3, lerp(foot, H, .3)], [R0 + 3.9, foot]];
    let along = 0, ox = 0, oy = 0;
    for (let j = 0; j <= SV; j++) {
      const v = j / SV, w = v * .5 + .5 * smooth(0, 1, v) , x = at(pts.map(p => p[0]), w), y = at(pts.map(p => p[1]), w), lump = noise(a * 26, v * 5 + (up ? 30 : 0)) * .10 * smooth(0, .25, v) * smooth(.55, .35, v); if (j) along += Math.hypot(x - ox, y - oy); ox = x; oy = y;
      const rr = x - lump; pos.push(Math.sin(a) * rr, y * s, Math.cos(a) * rr); uv.push(a / Math.PI * 16, along / 6);
      const lip = smooth(1.5, .1, Math.abs(H - y)) * (w < .62 ? 1 : 0), hollow = 1 - smooth(.42, .56, w) * em; col.push(lip, au ** 3, hollow * lerp(.26, 1, smooth(ground - 1.1, H + .1, y)));
      if (i < line.length - 1 && j < SV) { const p = i * (SV + 1) + j, q = p + SV + 1; up ? idx.push(p, p + 1, q, p + 1, q + 1, q) : idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  });
  const last = (line.length - 1) * (SV + 1); return solid(pos, col, uv, idx, Array.from({ length: SV + 1 }, (_, j) => [j, last + j]));
}

// a normal out of a painted slope. Painted beforehand, so that it is smooth from far away too
const SKIN = `vec3 skinBump( vec3 n, vec3 p, vec2 uv, vec2 slope ) {
  vec3 q0 = dFdx( p ), q1 = dFdy( p ), a = cross( q1, n ), b = cross( n, q0 ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float m = max( dot( T, T ), dot( B, B ) );
  return m == 0. ? n : normalize( n - ( T * slope.x + B * slope.y ) * inversesqrt( m ) ); }`;

// Threads of spit from the upper gum, each with a drop at its end.
function spit(row) {
  const rnd = mulberry(91), pos = [], idx = [], S = 5, N = 9;
  for (let q = 0; q < 30; q++) {
    const o = row[Math.floor(rnd() * row.length)], a = o.a + o.right * (1 + (rnd() - .5) * .3), r = R0 - .75 + rnd() * .5, long = 3 + rnd() * rnd() * 11, w = .035 + rnd() * .05, top = -o.gum - o.h * .28 + .4, base = pos.length / 3;
    for (let j = 0; j <= N; j++) for (let i = 0; i < S; i++) {
      const t = j / N, b = i / S * Math.PI * 2, rad = w * (2.6 * (1 - t) ** 6 + .45 + 2.4 * Math.exp(-((t - .93) ** 2) / .0022)) * (j === N ? .1 : 1), sway = Math.sin(t * 2.2 + q) * .12;
      pos.push(Math.sin(a) * r + Math.cos(b) * rad + sway, top - t * long, Math.cos(a) * r + Math.sin(b) * rad);
      if (j < N) { const k = base + j * S + i, l = base + j * S + (i + 1) % S; idx.push(k, l, k + S, l, l + S, k + S); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function createMaw(renderer, scene, quality) {
  const group = new THREE.Group(); group.name = 'maw'; group.visible = false; scene.add(group);
  const low = quality === 'low', lod = low ? [24, 22] : [36, 32], uEnamel = { value: bakeEnamel(renderer, low ? 512 : 1024) }, uGum = { value: bakeGum(renderer, low ? 512 : 1024) };
  // two of every kind, and one that is only a stump
  const geos = [...[0, 0, 1, 1, 2, 2, 3, 3].map((k, i) => jawTooth(k, ...lod, 21 + i * 13, i & 1)), jawTooth(3, ...lod, 5, 0, .36)], STUMP = 8;
  const mat = fadeable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .30, metalness: 0, name: 'maw-tooth' }), s => {
    s.uniforms.uEnamel = uEnamel;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec4 aT; varying vec4 vT; varying vec3 vTl; varying vec2 vEn; varying float vFr;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vT = aT; vTl = position; vEn = vec2( uv.x + aT.x * 7., uv.y ); vFr = smoothstep( -8., -26., instanceMatrix[ 3 ].z );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n uniform sampler2D uEnamel; varying vec4 vT; varying vec3 vTl; varying vec2 vEn; varying float vFr; float goldT, hT, wetT, thinT; vec4 en; ${SKIN}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float y = vTl.y, sd = vT.x * 40., k = smoothstep( .0, .55, vRotK.x ), pit = vColor.b; en = texture2D( uEnamel, vEn ); thinT = vColor.g;
        float up = y + ( en.b - .5 ) * .34, crownT = smoothstep( -.012, .02, y - .03 - .22 * vTl.x * vTl.x + ( en.b - .5 ) * .05 );      // where the enamel ends and the root begins, in a bow
        vec3 c = mix( vec3( .84, .76, .64 ), vec3( .93, .90, .84 ), smoothstep( .05, .6, up ) );                                          // clean, as the morning finds them
        c = mix( c, mix( vec3( .72, .55, .28 ), vec3( .90, .84, .68 ), smoothstep( -.10, .55, up - vT.y * .26 ) ) * mix( vec3( 1. ), vec3( .90, .84, .72 ), vT.y ), k );      // years of sugar: ivory, yellow towards the gum
        c = mix( c, mix( vec3( .74, .80, .86 ), vec3( .74, .68, .58 ), k ), thinT * .55 );                                                 // clear as horn at the edge
        c = mix( mix( vec3( .78, .66, .48 ), vec3( .56, .37, .17 ), k ) * ( .55 + .8 * en.b ), c, crownT );
        c = mix( c, vec3( .135, .078, .040 ), smoothstep( .23, .02, y - ( en.b - .40 ) * 1.0 ) * crownT * k * .92 );                      // brown climbs up from the gum in the growth lines
        c = mix( c, vec3( .085, .040, .018 ), pit * mix( .28, .9, k ) );
        c *= 1. - en.a * mix( .14, .66, k );
        c = mix( c, vec3( .30, .165, .062 ) * ( .5 + en.b ), smoothstep( .42, .86, rotMatt ) * .66 ); c = mix( c, vec3( .30, .17, .07 ) * ( .5 + en.b ), smoothstep( .2, .9, vRotK.z ) * .85 );
        hT = 0.; float hole = rotHole;
        float bad = smoothstep( .02, .2, vRotK.x );
        if ( vT.z > 0. ) { vec3 q = vTl - vec3( ( vT.x - .5 ) * .66, .16 + .50 * fract( vT.x * 7. ), .42 ); q.z *= .55; float qa = atan( q.y, q.x ), d = length( q ) * ( 1. + .13 * sin( qa * 2. + sd ) + .08 * sin( qa * 3. - sd * 2. ) + .05 * sin( qa * 9. + sd ) ) + ( en.b - .5 ) * .06, r = .10 + .07 * vT.z;
          c = mix( c, vec3( .17, .075, .028 ), smoothstep( r * 2.1, r * 1.05, d ) * .9 * bad ); c = mix( c, vec3( .42, .27, .12 ), smoothstep( .025, .0, abs( d - r * 1.06 ) ) * smoothstep( .1, -.1, q.y ) * .5 * bad );      // the lower lip of the hole catches the light
          hole = max( hole, smoothstep( r, r * .74, d ) * bad ); hT = -smoothstep( r * 1.25, r * .55, d ) * bad; }
        c = mix( c, vec3( .012, .007, .006 ), hole ); wetT = ( 1. - hole ) * ( 1. - pit * .8 ) * mix( .35, 1., crownT );
        c *= vColor.r * mix( .44, .48, vFr ) * mix( vec3( .74, .44, .38 ), vec3( 1. ), smoothstep( -.20, .20, y ) );                                      // no light gets in between them, and she must be brighter than they are
        goldT = vT.w * crownT; diffuseColor.rgb = mix( c, vec3( .78, .50, .19 ) * vColor.r, goldT ); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( .16 + .34 * en.b, .88, 1. - wetT );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = goldT; roughnessFactor = mix( roughnessFactor, .24, goldT );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = skinBump( normal, -vViewPosition, vEn, ( en.rg * 2. - 1. ) * mix( .55, 1.2, vRotK.x ) ); if ( vT.z > 0. ) normal = rotDent( normal, -vViewPosition, vTl, hT, .03 );')
      .replace('#include <opaque_fragment>', `
      { vec3 Vj = normalize( vViewPosition ), Lj = normalize( vec3( -.45, .70, .50 ) ); outgoingLight /= 1. + .5 * outgoingLight.r; float lampJ = saturate( dot( normal, Lj ) * .8 + .2 ), rimJ = 1. - saturate( dot( normal, Vj ) );
        outgoingLight = mix( outgoingLight, outgoingLight.r * mix( diffuseColor.rgb / max( diffuseColor.r, .02 ), vec3( 1., .74, .36 ), goldT ), .62 );                      // red light, but on ivory: they stay paler than the flesh
        outgoingLight += diffuseColor.rgb * vec3( 1., .80, .66 ) * lampJ * lampJ * .85 * ( 1. - .7 * goldT );                                                                     // a little light of their own, so that they are round and wet and not cut out of paper
        outgoingLight += vec3( 1., .78, .68 ) * pow( saturate( dot( normal, normalize( Lj + Vj ) ) ), 48. ) * .52 * wetT * smoothstep( .28, .62, en.b );      // spit, not varnish: the light breaks up in it
        outgoingLight += vec3( .95, .34, .17 ) * thinT * diffuseColor.r * ( .22 + .55 * vFr ) * wetT;                                                      // the edge is thin: it glows
        outgoingLight += ( diffuseColor.rgb * vec3( .5, .20, .16 ) * pow( rimJ, 2.5 ) + vec3( 1.15, .36, .22 ) * pow( rimJ, 3.6 ) * vFr * .40 * vColor.r ) * wetT; }
      #include <opaque_fragment>`);
  });
  addRot(mat, { instanced: true, crumble: .17, depth: .03 });
  const gumMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: 0, name: 'gum', side: THREE.DoubleSide });
  gumMat.onBeforeCompile = s => {
    s.uniforms.uGum = uGum;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vGu;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vGu = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n uniform sampler2D uGum; varying vec2 vGu; vec4 gm; ${SKIN}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { gm = texture2D( uGum, vGu ); float n = texture2D( uGum, vGu * .23 + .4 ).b, lip = vColor.r;                  // vColor: r the rolled edge, g between two teeth, b how much light gets there
        vec3 c = mix( vec3( .26, .040, .064 ), vec3( .46, .145, .152 ), smoothstep( .3, .7, gm.b * .5 + n * .5 ) );      // blood under a thin skin
        c = mix( c, vec3( .30, .018, .040 ), max( lip * .72, vColor.g * .5 ) );                                      // sore where it touches them
        c = mix( c, vec3( .15, .008, .035 ), gm.a * .5 ); diffuseColor.rgb = c * vColor.b * .8; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( .50, .28, vColor.r ) + ( gm.b - .5 ) * .2;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = skinBump( normal, -vViewPosition, vGu, ( gm.rg * 2. - 1. ) * 1. );')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= vec3( .75, .32, .30 ); reflectedLight.indirectSpecular *= vec3( .6, .2, .2 );')      // wet flesh shines red
      .replace('#include <opaque_fragment>', `{ vec3 Vj = normalize( vViewPosition ), Lj = normalize( vec3( -.45, .70, .50 ) ); outgoingLight = mix( outgoingLight, outgoingLight.r * diffuseColor.rgb / max( diffuseColor.r, .02 ), .4 ); float l = saturate( dot( normal, Lj ) * .8 + .2 );
        outgoingLight += diffuseColor.rgb * vec3( 1., .9, .9 ) * l * l * .75 + vec3( 1., .50, .46 ) * pow( saturate( dot( normal, normalize( Lj + Vj ) ) ), 80. ) * .34 * vColor.b; }
      #include <opaque_fragment>`);
  };
  // the jaw from the front teeth back on both sides, and round the back again: thirty-two to a row, as it should be, and twice as many as there is room for
  const HALF = [[0, 6.5, 7.7], [0, 5.1, 6.9], [1, 5.5, 8.3], [3, 5.1, 6.7], [3, 5.0, 6.4], [2, 7.2, 6.1], [2, 7.2, 5.9], [2, 6.8, 5.8], [2, 6.8, 5.8], [2, 6.8, 5.9], [2, 6.4, 5.9], [3, 5.0, 6.5], [3, 5.1, 6.7], [1, 5.4, 8.1], [0, 5.2, 6.9], [0, 6.3, 7.5]];
  const rnd = mulberry(66), teeth = [], rows = [], perGeo = geos.map(() => 0);
  for (const up of [0, 1]) {
    const row = [...HALF].reverse().concat(HALF).map(([kind, w, h]) => ({ up, kind, wide: w * (.95 + rnd() * .10), h: h * (.93 + rnd() * .15) })), sum = row.reduce((s, o) => s + o.wide, 0); let run = 0;      // a = PI is the front of the mouth, under the moon
    for (const o of row) {
      const half = o.wide / sum * Math.PI, a = run + half, sx = Math.sin(a), cz = Math.cos(a), front = Math.max(0, -cz); run += half * 2;
      let y = 0; if (up) y = -front * front * 4.5; else for (const d of [-.07, 0, .07]) y += (sheetHeight(Math.sin(a + d) * (R0 - 1.6), Math.cos(a + d) * (R0 - 1.6)) * .8 + .30) / 3;
      const sick = rnd(), w = half * 2 * R0 * (1.025 + rnd() * .07);
      Object.assign(o, { a, left: half, right: half, w, dz: SHAPE[o.kind].f[0] * w * .96, rec: sick > .66 ? -.03 : .07 + .05 * rnd(), gum: y, y: y + (sick > .66 ? .45 + .5 * rnd() : 0), puff: sick < .3 ? .35 : 0, tilt: (rnd() - .5) * .13, lean: (rnd() - .5) * .10, yaw: (rnd() - .5) * (rnd() > .8 ? .62 : .26), r: R0 + (rnd() - .5) * .9, late: rnd() * .12 + Math.abs(((a / Math.PI + 1) % 2) - 1) * .5, bob: rnd() * 6, pace: rnd(), stub: 1 });
      teeth.push(o);
    }
    rows.push(row);
  }
  // twenty-six of them make a sound when they come through
  rows[0].forEach((o, i) => { o.mute = i * 26 % LOW >= 26; });
  // a few are gone already, broken off at the gum, and three more hang loose. The places are counted in twenty-sixths of a turn
  const near = (up, n) => rows[up].reduce((b, o) => Math.abs(o.a - (n + .5) / 26 * Math.PI * 2) < Math.abs(b.a - (n + .5) / 26 * Math.PI * 2) ? o : b);
  for (const [up, n, k] of [[0, 3, 0], [0, 9, .30], [0, 17, .26], [0, 21, 0], [1, 6, .24], [1, 20, 0], [1, 14, .36]]) near(up, n).stub = k;
  const loose = [near(1, 4), near(1, 22), near(1, 8)];
  for (const o of teeth) { o.g = o.stub < 1 ? STUMP : o.kind * 2 + (rnd() > .5 ? 1 : 0); o.i = perGeo[o.g]++; }
  const molars = teeth.filter(o => o.stub === 1 && o.kind === 2 && !loose.includes(o)), fangs = teeth.filter(o => o.stub === 1 && o.kind === 1 && !loose.includes(o)); for (const o of [molars[9], fangs[3]]) o.gold = true;
  geos.forEach((g, k) => {
    g.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, perGeo[k]) * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const t = new Float32Array(Math.max(1, perGeo[k]) * 4);
    for (const o of teeth) if (o.g === k) t.set([rnd(), rnd() * .9, k !== STUMP && !o.gold && rnd() > .76 ? .15 + .8 * rnd() : 0, o.gold ? 1 : 0], o.i * 4);
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(t, 4));
  });
  const meshes = geos.map((g, k) => { const m = new THREE.InstancedMesh(g, mat, Math.max(1, perGeo[k])); m.count = perGeo[k]; m.castShadow = k !== 4 && k !== 5; m.receiveShadow = true; m.frustumCulled = false; m.name = 'maw' + k; group.add(m); return m; });
  const gumLow = new THREE.Mesh(gumRing(rows[0], false), gumMat), gumHigh = new THREE.Mesh(gumRing(rows[1], true), gumMat); gumLow.receiveShadow = true; gumLow.frustumCulled = gumHigh.frustumCulled = false; group.add(gumLow, gumHigh);
  const wet = new THREE.Mesh(spit(rows[1]), new THREE.MeshStandardMaterial({ color: 0xd8a098, roughness: .12, metalness: 0, transparent: true, opacity: .42, depthWrite: false, name: 'spit' })); wet.frustumCulled = false; gumHigh.add(wet);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();
  const grow = x => { const c = 1.5; x = Math.min(1, Math.max(0, x)) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };   // shoots up past its place, settles
  let k = 0, jaw = 0, jawNow = 0, onTooth = null, onFall = null, rot = 0, rotAt = -1;
  function place(t, dt) {
    // jaw: 0 wide open .. 1 the teeth nearly meet
    const ceil = lerp(27, 17.5, jawNow) + Math.sin(t * .55) * .35;
    for (const o of teeth) {
      const g = grow((k * 1.62 - o.late) / .55), sx = Math.sin(o.a), cz = Math.cos(o.a);
      const lift = Math.sin(t * .55 + o.a) * .08;
      if (!o.out && g > .45) { o.out = true; if (!o.up && !o.mute) onTooth?.(o, sx * o.r, cz * o.r); }
      if (!o.up) {
        E.set(.07 + o.lean - .02 * Math.sin(t * .5 + o.bob), o.a + o.yaw + Math.PI, o.tilt); P.set(sx * o.r, o.y - (1 - g) * (o.h + 5) + lift, cz * o.r); S.set(o.w, o.h * (1 + jawNow * .12), o.w * .92);
      } else {
        E.set(Math.PI - .07 - o.lean, o.a + o.yaw, o.tilt); P.set(sx * o.r, ceil - o.y + (1 - g) * 22, cz * o.r); S.set(o.w, o.h * 1.12, o.w * .92);
      }
      if (o.stub < 1) { S.y *= o.stub / .30; if (!o.stub) S.set(0, 0, 0); }
      if (o.fall) {
        const f = o.fall; f.t += dt; if (f.t < 1.1) { E.z += Math.sin(f.t * 47) * .035 * f.t; E.x += Math.sin(f.t * 31) * .03 * f.t; f.y = P.y; }
        else { if (f.y > 2.2) { f.v += 24 * dt; f.y -= f.v * dt; f.a += dt * 1.3; if (f.y <= 2.2) { f.y = 2.2; onFall?.(o, sx * o.r, cz * o.r); } } P.y = f.y; E.x += Math.min(f.a, 1.25); P.x *= 1 + Math.min(f.a, 1) * .06; P.z *= 1 + Math.min(f.a, 1) * .06; }
      }
      if (o.drop) {                                              // it lets go, comes down where the ring is, stands there for a breath and falls to pieces
        const f = o.drop, u = Math.min(1, Math.max(0, (f.t += dt) - f.hang) / (f.time - f.hang)), w = Math.min(1, f.t / f.hang), after = f.t - f.time, sc = lerp(1, Math.min(.60, 3.95 / o.w), u);
        if (u <= 0) { E.z += Math.sin(f.t * 43) * .05 * w; E.x += Math.sin(f.t * 29) * .045 * w; P.y -= .5 * w * w; f.x = P.x; f.y = P.y; f.z = P.z; }
        else {
          const sink = smooth(.55, 1.5, after); S.multiplyScalar(sc); P.set(lerp(f.x, f.to.x, u), lerp(f.y, f.to.y + S.y * .86, Math.pow(u, 1.8)) - sink * S.y * 1.1, lerp(f.z, f.to.z, u));
          E.x += .5 * Math.sin(u * Math.PI) + sink * .5; E.z += .12 * u + (after > 0 ? Math.sin(after * 50) * .05 * Math.exp(-after * 7) : 0);
          if (sink >= 1) { o.gone = true; o.drop = null; }
        }
      }
      if (o.gone) S.set(0, 0, 0);
      M.compose(P, Q.setFromEuler(E), S); meshes[o.g].setMatrixAt(o.i, M);
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    const gg = smooth(.08, .7, k); gumLow.position.y = lerp(-7, 0, gg); gumHigh.position.y = ceil + (1 - gg) * 24;
  }
  return {
    group, mat, gumMat, get amount() { return k; },
    set onTooth(f) { onTooth = f; }, set onFall(f) { onFall = f; },
    // 0..1 how far the night has gone: the jaw is bad from the start and gets worse
    setRot(v) { rot = v; if (Math.abs(v - rotAt) < .008) return; rotAt = v; const base = .80 + .20 * Math.max(0, v * 2 - 1);
      for (const o of teeth) geos[o.g].attributes.aRot.setXY(o.i, o.gold ? 0 : Math.min(1, Math.max(0, o.stub < 1 ? .72 * Math.min(1, v * 3) : (base * 1.16 - o.pace * .60) * Math.min(1, v * 3))), o.pace); for (const g of geos) g.attributes.aRot.needsUpdate = true; },
    // one from the upper row, the one nearest to the place it has to hit. Returns where it hangs
    drop(to, time) {
      let best = null, least = 1e9;
      for (const o of teeth) { if (!o.up || o.stub < 1 || o.fall || o.drop || o.gone || o.gold) continue; const d = Math.hypot(Math.sin(o.a) * o.r - to.x, Math.cos(o.a) * o.r - to.z) - 9 * Math.max(0, -Math.cos(o.a)); if (d < least) { least = d; best = o; } }
      if (!best) return null;
      best.drop = { t: 0, time, hang: time - .95, to: to.clone(), x: 0, y: 0, z: 0 };
      return new THREE.Vector3(Math.sin(best.a) * best.r, lerp(27, 17.5, jawNow) - 2, Math.cos(best.a) * best.r);
    },
    setJaw(j) { jaw = Math.min(1, Math.max(0, j)); },
    update(dt, t, amount) {
      k = amount; const on = k > .001; if (group.visible !== on) group.visible = on;
      jawNow += (jaw - jawNow) * (1 - Math.exp(-dt * .7)); if (on) { place(t, dt); if (k > .99) loose.forEach((o, i) => { if (!o.fall && rot > .66 + i * .12) o.fall = { t: 0, v: 0, y: 0, a: 0 }; }); }
    },
    reset() { jaw = jawNow = 0; k = 0; group.visible = false; for (const o of teeth) { o.out = o.gone = false; o.fall = o.drop = null; } rot = 0; rotAt = -1; },
  };
}
