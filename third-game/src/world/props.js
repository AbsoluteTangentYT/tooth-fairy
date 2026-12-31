// Things that stand on the linen and do not survive the evening: tooth gravestones and towers of silver.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry, noise, smooth, clamp, lerp } from './noise.js';
import { sheetHeight } from './terrain.js';
import { addRot } from '../core/rot.js';
import { trophyGeo, maskGeo, shillingGeo } from './trophies.js';
import { coinGeometry, coinShader } from '../game/toothgeo.js';

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// kind: 0 incisor (a born headstone), 1 canine, 2 molar. Unit height, stands on y = 0, a little root goes below.
export function bigTooth(kind, segU = 30, segV = 22, seed = 1) {
  const pos = [], col = [], uv = [], idx = [];
  const neck = [.72, .81, .90], body = [.82, .92, .99], tip = [.78, .91, 1.0], grime = [.55, .61, .69];      // clean and cold: every yellow in this place is rot
  const prof = [
    { wx: [.30, .335, .40, .455, .47, .455], wz: [.23, .245, .215, .155, .10, .062], n: 2.7, cap: .93 },
    { wx: [.27, .315, .345, .30, .195, .05], wz: [.27, .315, .33, .28, .18, .05], n: 2.2, cap: .97 },
    { wx: [.40, .45, .515, .53, .50, .44], wz: [.37, .42, .475, .49, .46, .40], n: 3.0, cap: .80 },
  ][kind];
  const at = (arr, t) => { const f = clamp(t, 0, 1) * (arr.length - 1), i = Math.min(f | 0, arr.length - 2), k = f - i, s = k * k * (3 - 2 * k); return lerp(arr[i], arr[i + 1], s); };
  for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) {
    const q = j / segV, v = kind === 2 ? q : q < .66 ? q / .66 * prof.cap : lerp(prof.cap, 1, (q - .66) / .34), a = i / segU * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const cap = prof.cap, up = v < cap ? v / cap : 1, over = v < cap ? 0 : (v - cap) / (1 - cap);
    let y = lerp(-.22, 1, up * (kind === 2 ? .86 : .97));
    const sq = 1 / Math.pow(Math.pow(Math.abs(ca), prof.n) + Math.pow(Math.abs(sa), prof.n), 1 / prof.n);
    const t = clamp((y + .06) / 1.06, 0, 1), close = Math.cos(over * Math.PI / 2);
    let x = ca * sq * at(prof.wx, t) * close, z = sa * sq * at(prof.wz, t) * close;
    if (y < 0) { const k = 1 + y * .9; x *= k; z *= k; }
    if (kind === 0) {
      y += over * .03 + (Math.cos(x * 20) * .017 - x * x * .24) * smooth(.75, 1, t);                      // three lobes along the edge, as in every new incisor
      const groove = Math.exp(-(((Math.abs(x) - .165) / .06) ** 2)) * smooth(.45, .95, t); z -= Math.sign(z) * Math.min(groove * .016, Math.abs(z) * .4);
      z += Math.sign(z) * .02 * Math.exp(-(((t - .2) / .06) ** 2)) * close;                                // the collar where the enamel ends
    }
    if (kind === 1) y += over * .03;
    if (kind === 2) {
      const cusp = Math.exp(-((Math.abs(x) - .27) ** 2 + (Math.abs(z) - .23) ** 2) / .016);
      const edge = smooth(.80, 1, up);
      y += edge * (cusp * .17 - .02) + Math.sin(over * Math.PI / 2) * .02 - Math.exp(-(x * x + z * z) / .030) * .09 * over;
      const g = 1 - .06 * Math.exp(-((Math.abs(Math.sin(a * 2)) - 0) ** 2) / .05) * t; x *= g; z *= g;   // grooves down the sides
    }
    const nn = noise(x * 5 + seed * 7, y * 5 + z * 4) * .5 + noise(x * 13 + seed, y * 11 - z * 9) * .5;
    x += nn * .010 * ca; z += nn * .010 * sa;
    let c = mix3(neck, body, smooth(.0, .34, t + nn * .08)); c = mix3(c, tip, smooth(.66, 1, t) * (kind === 2 ? .35 : .75));
    c = mix3(c, grime, clamp(smooth(.17, -.02, t + nn * .10) * .85 + smooth(.35, .75, nn) * .22, 0, 1));
    pos.push(x, y, z); col.push(...c); uv.push(x / .92 + .5, y);
    if (i < segU && j < segV) { const p = j * (segU + 1) + i, q = p + segU + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g = mergeVertices(g, 1e-4); g.computeVertexNormals();
  return g;
}

const EPITAPHS = [
  ['WOBBLED', 'on a tuesday'], ['STRING', '& door'], ['AN APPLE', 'did it'], ['SWALLOWED', 'recovered'],
  ['LEFT', 'INCISOR', 'sorely missed'], ['TOFFEE', 'worth it'], ['ONE', 'SHILLING', 'paid in full'], ['HE WAS', 'BRAVE', 'about it'],
  ['GONE', 'BUT NOT', 'BRUSHED'], ['HER FIRST'], ['PULLED', 'too soon'], ['AGED 6 3/4'],
  ['FELL OUT', 'laughing'], ['NO. 4', 'of twenty'], ['BICYCLE'], ['HERE', 'YOU FELL', 'ASLEEP'],
];

// four by four from the stonemason, below them room for the ones he earns himself
const CELL = 384, ROWS = 8, OWN = 16;
function epitaphTexture() {
  const c = document.createElement('canvas'); c.width = CELL * 4; c.height = CELL * ROWS;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.textAlign = 'center';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  // the mason's frame: a double line that follows the tooth, a milk tooth between two wings on top, a sprig at the foot
  const frame = () => {
    g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round';
    for (const [d, w, c] of [[0, 3, '#fff'], [7, 1.4, '#aaa']]) {
      g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(-82 + d, 226 - d); g.bezierCurveTo(-92 + d, 160, -106 + d, 110, -105 + d, 62 + d);
      g.quadraticCurveTo(-100 + d, 30 + d, -58, 28 + d); g.moveTo(58, 28 + d); g.quadraticCurveTo(100 - d, 30 + d, 105 - d, 62 + d); g.bezierCurveTo(106 - d, 110, 92 - d, 160, 82 - d, 226 - d);
      g.lineTo(26, 226 - d); g.moveTo(-26, 226 - d); g.lineTo(-82 + d, 226 - d); g.stroke();
    }
    g.beginPath(); g.moveTo(-9, 24); g.quadraticCurveTo(-5, 19, 0, 23); g.quadraticCurveTo(5, 19, 9, 24); g.quadraticCurveTo(11, 33, 6, 46); g.quadraticCurveTo(3, 44, 0, 36); g.quadraticCurveTo(-3, 44, -6, 46); g.quadraticCurveTo(-11, 33, -9, 24); g.fill();
    g.lineWidth = 2; g.strokeStyle = '#ddd';
    for (const q of [-1, 1]) {
      for (let j = 0; j < 4; j++) { g.beginPath(); g.moveTo(q * 14, 29 + j * 3); g.quadraticCurveTo(q * (32 - j * 3), 17 + j * 6, q * (50 - j * 8), 24 + j * 6); g.stroke(); }
      for (let j = 0; j < 3; j++) { g.beginPath(); g.ellipse(q * (6 + j * 7), 226 - (j % 2 ? 4 : -3), 4.6, 2, q * (j % 2 ? -.6 : .6), 0, 7); g.fill(); }
    }
  };
  t.carve = (i, lines) => {
    const x0 = (i % 4) * CELL, y0 = (i >> 2) * CELL; let y = 98 - (lines.length - 2) * 14;
    g.fillStyle = '#000'; g.fillRect(x0, y0, CELL, CELL); g.save(); g.translate(x0 + CELL / 2, y0); g.scale(CELL / 256, CELL / 256); frame(); g.fillStyle = '#fff';
    for (const l of lines) {
      const big = l === l.toUpperCase(); let s = big ? 50 : 34;
      do { g.font = `${big ? 700 : 'italic 600'} ${s}px 'Cormorant Garamond',Georgia,'Times New Roman',serif`; s -= 2; } while (g.measureText(l).width > 166);
      g.fillText(l, 0, y + (big ? 14 : 6)); y += big ? 48 : 38;
    }
    g.restore();
    t.needsUpdate = true;
  };
  EPITAPHS.forEach((lines, i) => t.carve(i, lines));
  return t;
}

// lets the camera look through whatever stands between it and the knight
export const NEAR_FADE = {
  uniforms: { uFocus: { value: new THREE.Vector3() } },
  pars: 'uniform vec3 uFocus; varying vec3 vWp;',
  frag: `{ vec3 ab = uFocus - cameraPosition; vec3 ap = vWp - cameraPosition; float tt = clamp( dot( ap, ab ) / dot( ab, ab ), 0., 1. );
    float dd = length( ap - ab * tt ); float keep = mix( 1., smoothstep( .55, 1.5, dd ), smoothstep( .97, .80, tt ) ); keep = min( keep, smoothstep( .5, 1.7, length( ap ) ) );
    if ( keep < .99 ) { float bay = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ); if ( bay > keep ) discard; } }`,
};
export function fadeable(mat, extra) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, NEAR_FADE.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n vec4 wpF = vec4( transformed, 1. );\n#ifdef USE_INSTANCING\n wpF = instanceMatrix * wpF;\n#endif\n vWp = ( modelMatrix * wpF ).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NEAR_FADE.pars).replace('void main() {', 'void main() {\n' + NEAR_FADE.frag);
    extra?.(s);
  };
  mat.customProgramCacheKey = () => 'fade-' + mat.name;      // same wrapper, different insides
  return mat;
}

// what the enamel of the headstones is made of: cheap noise, and a normal out of a height in metres
const STONE = /* glsl */`
float gsR( vec3 p ) { p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float gsN( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f );
  return mix( mix( mix( gsR( i ), gsR( i + vec3( 1., 0., 0. ) ), f.x ), mix( gsR( i + vec3( 0., 1., 0. ) ), gsR( i + vec3( 1., 1., 0. ) ), f.x ), f.y ),
    mix( mix( gsR( i + vec3( 0., 0., 1. ) ), gsR( i + vec3( 1., 0., 1. ) ), f.x ), mix( gsR( i + vec3( 0., 1., 1. ) ), gsR( i + vec3( 1. ) ), f.x ), f.y ), f.z ); }
vec3 gsBump( vec3 n, vec3 p, float h ) { vec3 a = dFdx( p ), b = dFdy( p ), r1 = cross( b, n ), r2 = cross( n, a ); float d = dot( a, r1 );
  return normalize( abs( d ) * n - sign( d ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) ); }
`;

export function createProps(scene, game, quality) {
  const group = new THREE.Group(); group.name = 'props'; scene.add(group);
  const rnd = mulberry(1912), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  // ---------------------------------------------------------------- headstones
  const MAXG = 12, stones = [], KN = [24, 12, 14];
  const epi = epitaphTexture();
  const toothMat = fadeable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: 0, emissive: 0x9fc4ff, emissiveIntensity: .05, name: 'tooth-stone' }), s => {
    s.uniforms.uEpi = { value: epi };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEpi; varying vec3 vEp; varying float vLow; varying vec4 vGs;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEp = vec3( ( position.x / .92 + .5 ) * step( 0., normal.z ), clamp( ( position.y - .16 ) / .84, 0., 1. ), aEpi ); if ( normal.z < .25 ) vEp.z = -1.; vLow = position.y; vGs = vec4( position, .5 );\n#ifdef USE_INSTANCING\n vGs.w = fract( instanceMatrix[3].x * .37 + instanceMatrix[3].z * .61 );\n#endif\n');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uEpi; varying vec3 vEp; varying float vLow; varying vec4 vGs;' + STONE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cut = 0.;
        if ( vEp.z > -.2 ) { float id = floor( vEp.z + .5 ); vec2 c = vec2( mod( id, 4. ), ${ROWS - 1}. - floor( id / 4. ) ); vec2 u = ( c + clamp( vEp.xy, .02, .98 ) ) * vec2( .25, ${1 / ROWS} ); cut = texture2D( uEpi, u ).r; }
        float soft = vEp.z > -.2 ? texture2D( uEpi, ( vec2( mod( floor( vEp.z + .5 ), 4. ), ${ROWS - 1}. - floor( floor( vEp.z + .5 ) / 4. ) ) + clamp( vEp.xy, .02, .98 ) ) * vec2( .25, ${1 / ROWS} ), 2.5 ).r : 0.;
        vec3 gp = vGs.xyz + vGs.w * 17.; float near = smoothstep( 16., 5., vViewPosition.z );
        float n1 = gsN( gp * 3.2 ), n2 = gsN( gp * vec3( 12., 7., 12. ) ), nj = ( gsN( gp * vec3( 17., 9., 17. ) ) - .5 ) * .2, n3 = gsN( gp * vec3( 5.5, 1.7, 5.5 ) + n1 ) + nj, n4 = gsN( gp * vec3( 2.6, 3.8, 2.6 ) + 9. ) + nj;
        float root = smoothstep( .02, -.02, vGs.y - .15 - .03 * cos( vGs.x * 9. ) - ( n1 - .5 ) * .05 );        // below the scalloped line there is no enamel
        float tip = smoothstep( .66, 1., vGs.y ) * ( .55 + .45 * smoothstep( .2, .8, .5 - .5 * cos( vGs.x * 20. ) + n1 - .5 ) );
        float craze = ( smoothstep( .013, .002, abs( n3 - .5 ) ) + smoothstep( .009, .002, abs( n4 - .6 ) ) * .7 ) * ( 1. - root );
        diffuseColor.rgb *= mix( .68, 1.08, n1 ) * ( 1. - .22 * smoothstep( .55, .1, n2 ) * smoothstep( .75, .2, vGs.y ) ) * mix( vec3( 1. ), vec3( .62, .82, 1.12 ), tip * .6 );                 // clear as glass towards the edge
        diffuseColor.rgb *= mix( vec3( 1. ), vec3( .8, .84, .95 ) * ( .7 + .6 * n2 ), root );
        diffuseColor.rgb *= 1. - .42 * craze * ( .15 + .85 * near );
        diffuseColor.rgb *= 1. - .4 * smoothstep( .45, .75, n2 ) * smoothstep( .42, .1, vGs.y );                       // damp creeps up from the sheet
        diffuseColor.rgb *= mix( vec3( 1. ), vec3( .16, .16, .21 ), cut ) * ( 1. - .3 * soft );
        float gsH = - .02 * soft - .0022 * craze * near + .010 * ( n1 - .5 ) - .014 * root + ( n2 - .5 ) * mix( .002, .012, root ) + sin( vGs.y * 130. + n1 * 9. ) * .0009 * near * ( 1. - root ) * ( 1. - cut );
        diffuseColor.rgb *= .42 + .32 * smoothstep( -.02, .26, vLow );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( mix( .2 + .22 * n2, .85, root ), .9, max( cut, craze * .5 ) );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = gsBump( normal, -vViewPosition, gsH );')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * pow( 1. - saturate( dot( normal, normalize( vViewPosition ) ) ), 3. ) * .16 + diffuseColor.rgb * vec3( .25, .42, .8 ) * tip * .16;\n#include <opaque_fragment>');
  });
  addRot(toothMat, { instanced: true, crumble: .42, depth: .16 });
  const tGeo = [0, 1, 2].map(k => bigTooth(k, quality === 'low' ? 16 : k ? 26 : 34, quality === 'low' ? 11 : k ? 18 : 22, k + 3));
  const tMesh = tGeo.map((g, k) => {
    const n = KN[k] + (k ? 2 : MAXG); g.setAttribute('aEpi', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-1), 1)); g.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, toothMat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = 'stones' + k; group.add(m);
    for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO); return m;
  });
  // his helmet hangs on his own stones and his needle stands beside them; the stone for a won night has her mask on it, or the coin
  const trophyMat = fadeable(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .62, roughness: .36, envMapIntensity: 1.4, name: 'trophy' }));
  const maskMat = fadeable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .30, side: THREE.DoubleSide, emissive: 0x9fc4ff, emissiveIntensity: .03, name: 'trophy-mask' }));
  const trophies = Object.fromEntries([['his', trophyGeo(), trophyMat], ['struck', maskGeo(), maskMat], ['paid', shillingGeo(), trophyMat]].map(([kind, g, mat]) => {
    const m = new THREE.InstancedMesh(g, mat, MAXG); m.castShadow = true; m.frustumCulled = false; m.name = 'trophies-' + kind; group.add(m);
    for (let i = 0; i < MAXG; i++) m.setMatrixAt(i, ZERO); m.count = 0; return [kind, m];
  }));
  const setTrophy = s => { if (s.grave) for (const k in trophies) { const m = trophies[k]; if (s.n >= m.count) continue; m.setMatrixAt(s.n, s.dead || s.kind !== k ? ZERO : M); m.instanceMatrix.needsUpdate = true; } };
  const setStone = (s, sink = 0) => {
    if (s.hid || (s.dead && !s.stump)) M.copy(ZERO); else if (s.dead) { E.set(s.rx * 2, s.ry, s.rz * 2, 'YXZ'); M.compose(P.set(s.x, s.y - s.h * .04, s.z), Q.setFromEuler(E), S.set(s.h * s.w * .92, s.h * .24, s.h * s.w * .92)); } else { E.set(s.rx, s.ry, s.rz, 'YXZ'); M.compose(P.set(s.x, s.y - sink * s.h, s.z), Q.setFromEuler(E), S.set(s.h * s.w, s.h, s.h * s.w)); }
    tMesh[s.k].setMatrixAt(s.i, M); tMesh[s.k].instanceMatrix.needsUpdate = true; setTrophy(s);
  };
  const setRot = (s, v) => { if (Math.abs(v - s.shown) < .006) return; s.shown = v; const a = tMesh[s.k].geometry.attributes.aRot; a.setXY(s.i, v, s.pace); a.needsUpdate = true; };
  const used = [0, 0, 0];
  const addStone = (k, x, z, h, epiId = -1, yaw = null) => {
    const i = used[k]++; const s = { k, i, x, z, y: sheetHeight(x, z) - .04, h, w: .92 + rnd() * .22, r: h * (k === 2 ? .50 : .38), rx: (rnd() - .5) * .22, rz: (rnd() - .5) * .30, ry: yaw ?? rnd() * 6.283, dead: false, stump: false, grave: false, rise: 1, rot: 0, shown: 0, stain: 0, pace: rnd() };
    tMesh[k].geometry.attributes.aRot.setXY(i, 0, s.pace); tMesh[k].geometry.attributes.aEpi.setX(i, epiId); tMesh[k].geometry.attributes.aEpi.needsUpdate = true;
    stones.push(s); setStone(s); return s;
  };
  // a churchyard: rows that lean, thickest away from the moon, middle left open for the duel
  const far = (x, z, d) => stones.every(s => Math.hypot(s.x - x, s.z - z) > d + s.r) && towers.every(t => Math.hypot(t.x - x, t.z - z) > d + t.r + .3);
  const towers = [];
  const layout = () => {
    let guard = 0;
    while (towers.length < 9 && guard++ < 400) {
      const a = rnd() * 6.283, r = 18.6 + rnd() * 5.6, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 5 && z < 0) continue; if (towers.some(t => Math.hypot(t.x - x, t.z - z) < (towers.length % 3 ? 2.2 : 9))) continue;
      const cr = .46 + rnd() * .20; towers.push({ x, z, r: cr, n: 11 + (rnd() * 15 | 0), first: 0, dead: false, y: sheetHeight(x, z) });
    }
    guard = 0; let e = 0;
    while (used[0] < KN[0] && guard++ < 900) {
      const a = rnd() * 6.283, r = 15.5 + Math.pow(rnd(), .7) * 9.2, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 4.4) continue; if (!far(x, z, .9)) continue;
      const s = addStone(0, x, z, 1.35 + rnd() * .95, e++ % 15, Math.atan2(-x, -z) + (rnd() - .5) * .9); s.rx = -.04 - rnd() * .16;
    }
    for (const [k, h0, h1] of [[1, 1.1, 1.9], [2, .8, 1.35]]) { guard = 0; while (used[k] < KN[k] && guard++ < 700) { const a = rnd() * 6.283, r = 16.5 + rnd() * 9, x = Math.sin(a) * r, z = Math.cos(a) * r; if (Math.abs(x) < 4.4 || !far(x, z, .7)) continue; addStone(k, x, z, h0 + rnd() * (h1 - h0)); } }
    for (const [k, x, z, h] of [[2, -10.2, 5.6, 1.05], [1, 11.4, 4.4, 1.5], [2, 11.6, -5.8, 1.15], [1, -11.8, -4.6, 1.55]]) addStone(k, x, z, h);      // four strays close to the ring
  };

  // ---------------------------------------------------------------- shards of enamel
  const SH = 150, shards = Array.from({ length: SH }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: 1, t: 0 }));
  // one splinter of a tooth: smooth enamel outside, broken yellow edges, the hollow of the root inside
  const shGeo = (() => {
    const pos = [], nor = [], col = [], n = 8, R = 1.35, r3 = mulberry(5), V = () => new THREE.Vector3(), low = .84 * R, out = [], mid = [], inn = [];
    const cap = (x, z) => V().set(x, Math.sqrt(Math.max(0, R * R - x * x - z * z)) - low, z), round = p => V().set(p.x, p.y + low, p.z).normalize();
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + r3() * .3, r = .60 + .48 * r3(), x = Math.cos(a) * r, z = Math.sin(a) * r * .78, k = .52 + .3 * r3();
      out.push(cap(x, z)); mid.push(cap(x * .52, z * .52)); inn.push(V().set(x * k, out[i].y - .26 - .26 * r3(), z * k));
    }
    const tri = (a, b, c, tint, smoothly) => { const f = V().subVectors(b, a).cross(V().subVectors(c, a)).normalize(); for (const p of [a, b, c]) { const m = smoothly ? round(p) : f; pos.push(p.x, p.y, p.z); nor.push(m.x, m.y, m.z); col.push(...tint); } };
    const top = cap(0, 0), pit = V().set(.05, -.06, 0), white = [1, 1, 1], edge = [.80, .60, .36], hollow = [.52, .33, .22];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = edge.map(v => v * (.8 + .35 * r3()));
      tri(top, mid[j], mid[i], white, true); tri(mid[i], mid[j], out[j], white, true); tri(mid[i], out[j], out[i], white, true);
      tri(out[i], out[j], inn[j], e, false); tri(out[i], inn[j], inn[i], e, false); tri(inn[i], inn[j], pit, hollow, false);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  })();
  const shMesh = new THREE.InstancedMesh(shGeo, new THREE.MeshStandardMaterial({ color: 0xded3b8, roughness: .42, vertexColors: true, name: 'shard' }), SH); shMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SH * 3).fill(1), 3); shMesh.castShadow = true; shMesh.receiveShadow = true; shMesh.frustumCulled = false; group.add(shMesh);
  for (let i = 0; i < SH; i++) shMesh.setMatrixAt(i, ZERO);
  let shNext = 0, shLive = 0;
  const ink = new THREE.Color();
  const burst = (x, y, z, h, n, dx, dz, f, rot = 0) => {
    for (let i = 0; i < n; i++) {
      const s = shards[shNext]; shNext = (shNext + 1) % SH; if (!s.on) shLive++; s.on = true; s.t = 0; s.rest = false;
      const bad = clamp(rot * 1.5 - Math.random() * .5, 0, 1); shMesh.setColorAt(shNext ? shNext - 1 : SH - 1, ink.setRGB(lerp(1, .15, bad), lerp(1, .075, bad), lerp(1, .035, bad)));
      const a = Math.random() * 6.283, u = Math.random(); s.s = h * (.07 + Math.pow(Math.random(), 2) * .19);
      s.p.set(x + Math.cos(a) * h * .22, y + .1 + u * h * .9, z + Math.sin(a) * h * .22);
      s.v.set(Math.cos(a) * 2.2 + dx * f * (2.5 + 6 * Math.random()), 1.5 + Math.random() * 4.5 * (.4 + u), Math.sin(a) * 2.2 + dz * f * (2.5 + 6 * Math.random()));
      s.w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(26); s.q.setFromEuler(E.set(a, u * 6, a * 2));
    }
  };

  // ---------------------------------------------------------------- silver
  layout();
  let total = 0; for (const t of towers) { t.first = total; total += t.n; } const LOOSE = 26, loose = total; total += LOOSE;
  const coinGeo = coinGeometry(quality === 'low' ? 14 : 28, true);
  const coinMat = fadeable(new THREE.MeshStandardMaterial({ color: 0xd9dde4, metalness: .86, roughness: .34, envMapIntensity: 2.1, name: 'old-silver' }), s => coinShader(s));
  const coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, total); coinMesh.receiveShadow = true; coinMesh.frustumCulled = false; coinMesh.name = 'coins'; group.add(coinMesh);
  // the towers throw their shadow as three plain drums each: nobody counts coins in a shadow
  const drums = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, name: 'drum' }), towers.length * 3); drums.castShadow = true; drums.frustumCulled = false; drums.name = 'drums'; group.add(drums);
  const setDrums = (t, k) => {
    for (let j = 0; j < 3; j++) {
      const a = Math.floor(t.n * j / 3), b = Math.max(a + 1, Math.floor(t.n * (j + 1) / 3)), p = coins[t.first + (a + b >> 1)].p;
      drums.setMatrixAt(k * 3 + j, t.dead ? ZERO : M.compose(P.set(p.x, t.y + t.r * (a + b) * .093, p.z), Q.identity(), S.set(t.r, t.r * (b - a) * .186, t.r)));
    }
    drums.instanceMatrix.needsUpdate = true;
  };
  const coins = Array.from({ length: total }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), r: .5, awake: false, t: 0 }));
  const setCoin = i => { const c = coins[i]; M.compose(c.p, c.q, S.set(c.r, c.r, c.r)); coinMesh.setMatrixAt(i, M); };
  let awake = 0;
  const stack = () => {
    const r2 = mulberry(77);
    for (const t of towers) {
      t.dead = false; let ox = 0, oz = 0; const lean = (r2() - .5) * .05, la = r2() * 6.283;
      for (let i = 0; i < t.n; i++) {
        const c = coins[t.first + i]; ox += Math.cos(la) * lean + (r2() - .5) * .07; oz += Math.sin(la) * lean + (r2() - .5) * .07;
        c.r = t.r; c.p.set(t.x + ox * t.r * 1.6, t.y + t.r * (.1 + i * .186), t.z + oz * t.r * 1.6); c.q.setFromEuler(E.set((r2() - .5) * .03, r2() * 6.283, (r2() - .5) * .03)); c.v.set(0, 0, 0); c.awake = false; setCoin(t.first + i);
      }
      setDrums(t, towers.indexOf(t));
    }
    for (let i = 0; i < LOOSE; i++) {
      const t = towers[i % towers.length], c = coins[loose + i], a = r2() * 6.283, d = t.r * (1.7 + r2() * 3.6); c.r = t.r * (.9 + r2() * .15);
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; c.p.set(x, sheetHeight(x, z) + c.r * .05, z); c.q.setFromEuler(E.set((r2() - .5) * .34, r2() * 6, (r2() - .5) * .34)); c.awake = false; setCoin(loose + i);
    }
    awake = 0; coinMesh.instanceMatrix.needsUpdate = true;
  };
  stack();
  const topple = (t, dx, dz, f) => {
    t.dead = true; setDrums(t, towers.indexOf(t));
    for (let i = 0; i < t.n; i++) {
      const c = coins[t.first + i], h = i / t.n; c.awake = true; c.t = 0; awake++;
      const k = f * (1.2 + h * 5.2) * (.7 + Math.random() * .6);
      c.v.set(dx * k + (Math.random() - .5) * 2.2, 1 + Math.random() * 2.6 * f, dz * k + (Math.random() - .5) * 2.2);
      c.w.set(dz * 1.2 + (Math.random() - .5), (Math.random() - .5) * 2, -dx * 1.2 + (Math.random() - .5)).multiplyScalar(3 + Math.random() * 7);
    }
  };

  // ---------------------------------------------------------------- physics for both
  const up = new THREE.Vector3(), dq = new THREE.Quaternion(), ax = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), flat = new THREE.Quaternion();
  const spin = (o, dt) => { const l = o.w.length(); if (l > 1e-4) { dq.setFromAxisAngle(ax.copy(o.w).divideScalar(l), l * dt); o.q.premultiply(dq); } };
  let ground = sheetHeight, clinkT = 0, lifting = 0, onRise = null;
  function update(dt, t) {
    clinkT -= dt;
    if (awake) {
      let clink = 0;
      for (let i = 0; i < loose; i++) {
        const c = coins[i]; if (!c.awake) continue;
        c.t += dt; c.v.y -= 21 * dt; c.p.addScaledVector(c.v, dt); spin(c, dt);
        const g = ground(c.p.x, c.p.z); up.copy(Y).applyQuaternion(c.q); const tilt = Math.sqrt(Math.max(0, 1 - up.y * up.y)), foot = g + c.r * (tilt * .95 + .07);
        if (c.p.y < foot) {
          if (c.v.y < -2) clink = Math.max(clink, -c.v.y);
          c.p.y = foot; c.v.y = c.v.y < -1.6 ? -c.v.y * .34 : 0; c.v.x *= Math.exp(-3.2 * dt * 3); c.v.z *= Math.exp(-3.2 * dt * 3);
          flat.setFromUnitVectors(up, up.y >= 0 ? Y : ax.set(0, -1, 0)); dq.identity().slerp(flat, Math.min(1, dt * (5 + c.t * 5))); c.q.premultiply(dq); c.w.multiplyScalar(Math.exp(-5 * dt));
          if (c.t > .9 && tilt < .05 && c.v.lengthSq() < .05) { c.awake = false; awake--; c.p.y = g + c.r * .055; }
        }
        if (c.t > 6) { c.awake = false; awake--; }
        setCoin(i);
      }
      if (clink && clinkT <= 0) { clinkT = .07; game.events?.emit?.('prop:clink', { pos: null, v: clink }); }
      coinMesh.instanceMatrix.needsUpdate = true;
    }
    if (shLive) {
      for (let i = 0; i < SH; i++) {
        const s = shards[i]; if (!s.on) continue; s.t += dt;
        if (!s.rest) {
          s.v.y -= 20 * dt; s.p.addScaledVector(s.v, dt); spin(s, dt);
          const g = ground(s.p.x, s.p.z) + s.s * .34;
          if (s.p.y < g) { s.p.y = g; if (s.v.y < -2.2) { s.v.y *= -.36; s.v.x *= .6; s.v.z *= .6; s.w.multiplyScalar(.55); } else { s.v.y = 0; s.v.multiplyScalar(Math.exp(-9 * dt)); s.w.multiplyScalar(Math.exp(-10 * dt)); if (s.v.lengthSq() < .02) s.rest = true; } }
        }
        const k = s.t > 7 ? Math.max(0, 1 - (s.t - 7) / 1.5) : 1;
        if (k <= 0) { s.on = false; shLive--; M.copy(ZERO); } else M.compose(s.p, s.q, S.setScalar(s.s * (.3 + .7 * k)));
        shMesh.setMatrixAt(i, M);
      }
      shMesh.instanceMatrix.needsUpdate = true;
    }
    if (lifting) {                                                              // morning: even the headstones let go
      lifting += dt;
      stones.forEach((s, i) => { if ((s.dead && !s.stump) || s.hid) return; if (s.stump) { s.dead = s.stump = false; } const t = lifting - (i * 37 % 61) * .13; if (t <= 0) return; const up = .05 * t + .085 * Math.pow(t, 1.8), z = smooth(60, 30, up); s.lift = up;
        E.set(s.rx + Math.sin(t * .31 + i) * .035 * t, s.ry + t * .12 * (i % 2 ? 1 : -1), s.rz + Math.sin(t * .27 + i * 2) * .035 * t, 'YXZ'); M.compose(P.set(s.x, s.y + up, s.z), Q.setFromEuler(E), S.set(s.h * s.w * z, s.h * z, s.h * s.w * z)); tMesh[s.k].setMatrixAt(s.i, M); setTrophy(s); });
      for (const m of tMesh) m.instanceMatrix.needsUpdate = true;
    }
    for (const s of stones) if (s.rise < 1) {
      if (s.wait) { s.wait -= dt; if (s.wait > 0) continue; s.wait = 0; onRise?.(s); }
      s.rise = Math.min(1, s.rise + dt * .62); s.rz += Math.sin(s.rise * 38) * .012 * (1 - s.rise); setStone(s, 1.2 * Math.pow(1 - s.rise, 3));
    }
  }

  function breakStone(s, dx, dz, f) {
    s.dead = true; s.stump = s.rot > .45; setStone(s); burst(s.x, s.y, s.z, s.h, s.k === 2 ? 15 : 12, dx, dz, f, s.rot); shMesh.instanceColor.needsUpdate = true;
    game.events?.emit?.('prop:break', { kind: s.grave ? 'grave' : 'tooth', pos: new THREE.Vector3(s.x, s.y + s.h * .5, s.z), size: s.h, rotten: s.rot > .45 });
  }
  // everything in reach goes. Returns what broke.
  function smash(x, z, r, dx = 0, dz = 0, force = 1) {
    let out = null;
    for (const s of stones) { if (s.dead || s.rise < .4) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < r + s.r) { const l = d || 1; breakStone(s, dx || (s.x - x) / l, dz || (s.z - z) / l, force); (out ||= []).push('tooth'); } }
    for (const t of towers) { if (t.dead) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < r + t.r) { const l = d || 1; topple(t, dx || (t.x - x) / l, dz || (t.z - z) / l, clamp(force, .4, 2)); (out ||= []).push('coins'); game.events?.emit?.('prop:break', { kind: 'coins', pos: new THREE.Vector3(t.x, t.y + 1, t.z), size: t.n }); } }
    return out;
  }
  const shatter = (x, z, h = 2, n = 10, rot = 0) => { burst(x, ground(x, z), z, h, n, 0, 0, 1, rot); shMesh.instanceColor.needsUpdate = true; };
  // solid while they stand. breaking = the knight goes through instead of round
  function collide(pos, radius, breaking) {
    for (const s of stones) { if (s.dead || s.grave || s.rise < .6) continue; const R = s.r * .82 + radius, dx = pos.x - s.x, dz = pos.z - s.z, d2 = dx * dx + dz * dz; if (d2 < R * R) { const d = Math.sqrt(d2) || .001; if (breaking) breakStone(s, -dx / d, -dz / d, .8); else { pos.x = s.x + dx / d * R; pos.z = s.z + dz / d * R; } } }
    for (const t of towers) { if (t.dead) continue; const R = t.r + radius, dx = pos.x - t.x, dz = pos.z - t.z, d2 = dx * dx + dz * dz; if (d2 < R * R) { const d = Math.sqrt(d2) || .001; if (breaking) smash(t.x, t.z, .05, -dx / d, -dz / d, .8); else { pos.x = t.x + dx / d * R; pos.z = t.z + dz / d * R; } } }
    return pos;
  }

  // a stone of his own for every time he nodded off. Left and right are where he fell, but it stands where he looks when the next night begins
  let graves = 0;
  function addGrave(x, z, lines, kind = 'his') {
    const a0 = Math.atan2(x, -z) * .36, mine = stones.filter(q => q.grave), n = graves % MAXG, old = mine.length < MAXG ? null : mine[n]; let a = a0, r = 20.5;
    const free = () => {
      const gx = Math.sin(a) * r, gz = -Math.cos(a) * r;
      return Math.abs(gx) > 3 && stones.every(q => q === old || Math.hypot(q.x - gx, q.z - gz) > q.r + (q.grave ? 1.5 : 1)) && towers.every(q => Math.hypot(q.x - gx, q.z - gz) > q.r + 1.1);
    };
    for (let i = 0; i < 60 && !free(); i++) { a = a0 + (i % 2 ? 1 : -1) * (i >> 1) * .035; r = 20.5 - (i % 5) * .7; }
    x = Math.sin(a) * r; z = -Math.cos(a) * r;
    const s = old || addStone(0, x, z, 1, OWN + n, 0);
    s.grave = true; s.n = n; s.kind = kind; trophies[kind].count = Math.max(trophies[kind].count, n + 1); s.x = x; s.z = z; s.y = sheetHeight(x, z) - .04; s.ry = Math.atan2(-x, 13 - z); s.dead = s.stump = false; s.lines = lines;
    s.h = 2.05 + rnd() * .3; s.w = 1; s.r = s.h * .36; s.rx = -.05; s.rz = (rnd() - .5) * .16; s.pace = rnd() * .1; s.rise = 0; s.wait = 1e9; setStone(s, 1.2);
    epi.carve(OWN + n, lines || EPITAPHS[15]); graves++;
    return s;
  }
  // the next night: the new one grows out of the linen
  function raise() { let d = 1.1; for (const s of stones) if (s.wait) { s.wait = d; d += .5; } }

  // the title is a portrait of the sleeping knight: no graves between him and the lens
  function portrait(on) { for (const s of stones) { if (!s.grave) continue; const h = on && (Math.hypot(s.x + 2.6, s.z - 13.84) < 4.5 || (s.z > 13 && Math.abs(s.x) < 7)); if (h !== !!s.hid) { s.hid = h; setStone(s, 1 - smooth(0, 1, s.rise)); } } }

  function reset() {
    lifting = 0; for (const s of stones) { s.dead = s.stump = false; s.rot = s.stain = s.shake = 0; setRot(s, 0); if (s.rise >= 1) setStone(s); }
    for (const s of shards) if (s.on) { s.on = false; } shLive = 0; for (let i = 0; i < SH; i++) shMesh.setMatrixAt(i, ZERO); shMesh.instanceMatrix.needsUpdate = true;
    stack();
  }
  return { group, stones, towers, setRot, setStone, crumble: s => breakStone(s, 0, 0, .22), smash, shatter, collide, addGrave, raise, sweep() { for (const q of shards) if (q.on) q.t = Math.max(q.t, 6.6); }, set onRise(f) { onRise = f; }, portrait, lift() { lifting ||= .001; }, update, reset, setGround: f => { ground = f; }, toothMat, coinMat, toothGeos: tGeo, get count() { return stones.filter(s => !s.dead).length; } };
}
