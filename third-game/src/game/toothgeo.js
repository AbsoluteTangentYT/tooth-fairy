// A milk tooth: a crown with four cusps on two short roots, about 1 unit tall, standing on its roots.
import * as THREE from 'three';

export function toothGeometry({ seg = 32, rings = 24, roots = 2, wide = 1 } = {}) {
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hump = (x, w) => Math.exp(-(x * x) / (w * w));
  const pos = [], col = [], index = [];
  const enamel = [0.99, 0.975, 0.93], clear = [0.86, 0.93, 1], neckTone = [0.97, 0.87, 0.7], bone = [0.93, 0.79, 0.58], raw = [0.64, 0.28, 0.21], groove = [0.76, 0.66, 0.54];
  const mix = (a, b, k) => a.map((c, i) => c + (b[i] - c) * k);
  const grid = (cols, rows, at) => {
    const from = pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const { p, c } = at(i / cols * Math.PI * 2, j / rows); pos.push(...p); col.push(...c); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = from + j * cols + i, b = from + j * cols + (i + 1) % cols;
      index.push(a, b, a + cols, b, b + cols, a + cols);
    }
  };
  // the crown, from the middle of the chewing face over the edge down to the gum line and closed underneath
  const across = (a) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 3) + Math.pow(Math.abs(Math.sin(a)), 3), 1 / 3);
  grid(seg, rings, (a, t) => {
    const c = Math.cos(a), s = Math.sin(a), sq = 1 + (across(a) - 1) * 0.8;
    const line = 0.035 * Math.cos(2 * a);                                // the gum line dips at the front and the back
    const cusp = (x, z) => hump(Math.abs(x) - 0.2, 0.17) * hump(Math.abs(z) - 0.175, 0.155);
    const fissure = (x, z, k) => Math.max(hump(z + 0.02 * Math.sin(x * 14), 0.05), hump(x, 0.042) * 0.8) * (1 - smooth(0.8, 1, k) * 0.6);
    const nick = hump(c, 0.2) * 0.03;                                      // the fissure runs on over the edge
    let r, y, tone;
    if (t < 0.45) {                                                      // the chewing face: four cusps round a cross of fissures
      const k = t / 0.45;
      r = 0.36 * Math.pow(k, 0.85) * sq - nick * k * k;
      const x = c * r, z = s * r * 0.88;
      const cusps = cusp(x, z), cut = fissure(x, z, k);
      y = 0.315 + cusps * 0.145 - cut * 0.075 - hump(k, 0.45) * 0.03 - smooth(0.7, 1, k) * 0.035;
      tone = mix(mix(enamel, clear, cusps * 0.8), groove, Math.min(1, cut * 0.8) * (1 - cusps * 0.6));
    } else {                                                             // the side: full in the belly, narrow at the neck
      const k = (t - 0.45) / 0.55, d = smooth(0.86, 1, k);
      const belly = 0.36 + 0.095 * Math.sin(Math.PI * Math.pow(Math.min(1, k / 0.86), 0.72)) - 0.02 * smooth(0.4, 0.86, k);
      const dent = nick * (1 - smooth(0.25, 0.8, k)), rim = 0.36 * sq - nick, rx = c * rim, rz = s * rim * 0.88;
      r = (belly * (1 - d) + 0.12 * d) * (sq + (1 - sq) * smooth(0.5, 1, k) * 0.6) - dent;
      const top = (cusp(rx, rz) * 0.145 - fissure(rx, rz, 1) * 0.075) * (1 - smooth(0, 0.5, k));
      y = 0.28 + top - 0.355 * Math.min(1, k / 0.86) + line * smooth(0.45, 0.86, k) - d * 0.03;
      tone = mix(mix(clear, enamel, smooth(0.02, 0.3, k)), neckTone, smooth(0.4, 0.8, k));
      tone = mix(tone, bone, smooth(0.8, 0.88, k));
    }
    return { p: [c * r * wide, y, s * r * 0.88], c: tone };
  });
  // the roots of a milk tooth: short, spread like a wishbone, eaten away at the tip, still a little raw
  for (const side of roots === 1 ? [0] : [-1, 1]) grid(12, 9, (a, t) => {
    const c = Math.cos(a), s = Math.sin(a), end = smooth(0.86, 1, t), rough = 1 + 0.07 * Math.sin(a * 3 + side + t * 9) * t;
    const r = (0.205 - 0.12 * Math.pow(t, 1.15)) * (1 - end * 0.75) * rough;
    const x = side * (0.165 + 0.12 * Math.sin(t * 2.2)) + c * r * (side ? 0.82 : 1.25), z = 0.03 * Math.sin(t * 3 + side) + s * r * 1.22;
    const y = -0.02 - 0.43 * t + end * (0.03 + 0.02 * Math.sin(a * 2 + side));
    return { p: [x * wide, y, z], c: mix(mix(bone, neckTone, 0.35 * (1 - t)), raw, smooth(0.62, 1, t) * 0.75 + (side ? smooth(0, 1, -c * side) * 0.22 * (1 - t) : 0)) };
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A silver coin with a raised rim, lying flat, radius 1. Its uv is the view on either face, for coinMaps().
// thin = no step inside the rim, that is left to coinShader(): for the hundreds in the towers.
export function coinGeometry(seg = 40, thin = false) {
  const h = thin ? 0.092 : 0.09, pos = [], nor = [], uv = [], idx = [];
  const strip = (rows, side) => {                                              // rows of [r, y, normal out, normal up], from the middle of a face outwards
    rows.forEach(([r, y, no, nu], j) => {
      const at = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(c * r, y * side, s * r); nor.push(c * no, nu * side, s * no); uv.push(0.5 + c * r * 0.5, 0.5 - s * r * 0.5 * side);
        if (!j || i === seg) continue;
        const p = at + i - seg - 1, q = at + i, tri = (u, v, w) => (side > 0 ? idx.push(u, v, w) : idx.push(u, w, v));
        tri(p, q + 1, q); if (rows[j - 1][0]) tri(p, p + 1, q + 1);
      }
    });
  };
  for (const side of [1, -1]) {
    if (thin) strip([[0, h, 0, 1], [0.95, h, 0, 1], [1, h - 0.036, 1, 0]], side);
    else { strip([[0, 0.05, 0, 1], [0.795, 0.05, 0, 1]], side); strip([[0.795, 0.05, -0.5, 0.86], [0.835, h, 0, 1], [0.95, h, 0, 1], [1, h - 0.036, 1, 0]], side); }
  }
  strip([[1, h - 0.036, 1, 0], [1, 0.036 - h, 1, 0]], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// The stamp on the coin: a crescent holding a milk tooth, stars, and her motto round the edge. Heights from 0 (the field) to 1.
function strike(size) {
  const draw = (blur) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, size, size);
    x.translate(size / 2, size / 2); x.scale(size / 2, size / 2);
    x.filter = `blur(${blur * size / 256}px)`;
    x.fillStyle = '#fff';
    x.beginPath(); x.arc(-0.05, 0, 0.5, 0.75, Math.PI * 2 - 0.75, false); x.arc(0.13, 0, 0.42, Math.PI * 2 - 0.98, 0.98, true); x.fill();
    x.beginPath();
    x.moveTo(0.02, -0.18); x.bezierCurveTo(0.12, -0.27, 0.2, -0.17, 0.25, -0.17); x.bezierCurveTo(0.3, -0.17, 0.38, -0.27, 0.48, -0.18);
    x.bezierCurveTo(0.55, -0.08, 0.46, 0.05, 0.44, 0.16); x.bezierCurveTo(0.42, 0.3, 0.34, 0.3, 0.32, 0.14);
    x.bezierCurveTo(0.3, 0.04, 0.2, 0.04, 0.18, 0.14); x.bezierCurveTo(0.16, 0.3, 0.08, 0.3, 0.06, 0.16); x.bezierCurveTo(0.04, 0.05, -0.05, -0.08, 0.02, -0.18);
    x.fill();
    for (const [sx, sy, sr] of [[0.27, -0.4, 0.075], [0.47, -0.31, 0.05], [0.3, 0.42, 0.06]]) {
      x.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? sr * 0.42 : sr; x.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } x.fill();
    }
    x.font = '700 0.165px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const word = 'FAIR · IS · FAIR · ';
    for (let k = 0; k < 2; k++) for (let i = 0; i < word.length; i++) {
      x.save(); x.rotate(((k + i / word.length) / 2) * Math.PI * 2); x.translate(0, -0.665); x.fillText(word[i], 0, 0); x.restore();
    }
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; x.beginPath(); x.arc(Math.cos(a) * 0.775, Math.sin(a) * 0.775, 0.016, 0, 7); x.fill(); }
    return x.getImageData(0, 0, size, size).data;
  };
  const sharp = draw(0.7), soft = draw(5), H = new Float32Array(size * size);    // sharp outline, round inside
  for (let i = 0; i < H.length; i++) H[i] = (sharp[i * 4] / 255) * (0.4 + 0.6 * Math.min(1, soft[i * 4] / 215));
  return H;
}

// As a picture: grey field, bright relief.
export function coinMaps(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d'), im = x.createImageData(size, size), H = strike(size);
  for (let i = 0; i < H.length; i++) { im.data.fill(88 + 150 * H[i], i * 4, i * 4 + 3); im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// As relief: slope in red and green, wear and tarnish in blue, height in alpha. The rim is in it too.
let relief = null;
function coinRelief(size = 512) {
  if (relief) return relief;
  const H = strike(size), out = new Uint8Array(size * size * 4), c = document.createElement('canvas');
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const t = Math.min(1, Math.max(0, (Math.hypot(i + 0.5 - size / 2, j + 0.5 - size / 2) / (size / 2) - 0.795) / 0.04));
    H[j * size + i] = Math.max(H[j * size + i], t * t * (3 - 2 * t));
  }
  c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true });
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  x.filter = `blur(${size / 42}px)`;
  for (let i = 0; i < 90; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.34)' : 'rgba(0,0,0,.34)'; x.beginPath(); x.ellipse(rnd() * size, rnd() * size, size * (0.02 + rnd() * 0.09), size * (0.02 + rnd() * 0.05), rnd() * 3, 0, 7); x.fill(); }
  x.filter = 'none';
  for (let i = 0; i < 130; i++) { const a = rnd() * 6.3, l = size * (0.03 + rnd() * 0.22), px = rnd() * size, py = rnd() * size; x.strokeStyle = `rgba(0,0,0,${0.08 + rnd() * 0.22})`; x.lineWidth = 0.6 + rnd(); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  const worn = x.getImageData(0, 0, size, size).data, at = (i, j) => H[Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = size * 0.0075, dx = (at(i - 1, j) - at(i + 1, j)) * k, dy = (at(i, j + 1) - at(i, j - 1)) * k, l = Math.hypot(dx, dy, 1), o = ((size - 1 - j) * size + i) * 4;
    out[o] = 127.5 + (dx / l) * 127.5; out[o + 1] = 127.5 + (dy / l) * 127.5; out[o + 2] = worn[(j * size + i) * 4]; out[o + 3] = H[j * size + i] * 255;
  }
  relief = new THREE.DataTexture(out, size, size);
  relief.magFilter = THREE.LinearFilter; relief.minFilter = THREE.LinearMipmapLinearFilter; relief.generateMipmaps = true; relief.anisotropy = 8;
  relief.needsUpdate = true;
  return relief;
}

// Old silver, struck and handled: relief on both faces, a milled edge, black in the hollows, and the moon in all of it.
// own = how much one coin differs from the next, shine = how much of the moon it gives back. For onBeforeCompile, on coinGeometry().
export function coinShader(s, own = 1, shine = 1) {
  s.uniforms.uRelief = { value: coinRelief() };
  const pars = '#include <common>\nvarying vec3 vCo, vTx, vTz; varying float vCi;';
  s.vertexShader = s.vertexShader.replace('#include <common>', pars).replace('#include <begin_vertex>', `#include <begin_vertex>
    vCo = position; vCi = fract( float( gl_InstanceID ) * .618 ); mat3 lie = mat3( 1. );
    #ifdef USE_INSTANCING
      lie = mat3( instanceMatrix );
    #endif
    vTx = normalize( normalMatrix * lie[ 0 ] ); vTz = normalize( normalMatrix * lie[ 2 ] );`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', pars + ' uniform sampler2D uRelief;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      float cr = length( vCo.xz ), ca = atan( vCo.z, vCo.x ), onTop = vCo.y < 0. ? -1. : 1., face = smoothstep( .965, .945, cr ), px = length( fwidth( vCo ) );
      vec4 st = texture2D( uRelief, vec2( vCo.x, - onTop * vCo.z ) * .5 + .5 );
      float mill = ( 1. - smoothstep( .02, .06, px ) ) * smoothstep( .975, .995, cr ), ridge = .5 + .5 * cos( ca * 84. ), joint = smoothstep( .052, .09, abs( vCo.y ) ) * ( 1. - face );
      float age = mix( .5, fract( vCi * 7.31 ), ${own.toFixed(2)} ), black = clamp( ( 1. - st.a ) * ( .35 + .5 * age ) + ( .5 - st.b ) * 1.5, 0., 1. ) * face;
      diffuseColor.rgb *= mix( vec3( 1. ), vec3( .24, .235, .29 ), black ) * mix( 1., .66 + .4 * vCi, ${own.toFixed(2)} );
      diffuseColor.rgb *= mix( vec3( 1. ), vec3( 1., .87, .70 ), step( .78, fract( vCi * 3.7 ) ) * .7 * ${own.toFixed(2)} );
      diffuseColor.rgb *= ( 1. - .72 * joint ) * ( 1. - .55 * mill * ( 1. - ridge ) );`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( .24 + .10 * age, .58, black );')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 sl = st.rg * 2. - 1.; sl *= face / max( .35, sqrt( max( 0., 1. - dot( sl, sl ) ) ) );
        normal = normalize( normal + vTx * sl.x - vTz * onTop * sl.y + ( vTz * cos( ca ) - vTx * sin( ca ) ) * sin( ca * 84. ) * .6 * mill ); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #if NUM_DIR_LIGHTS > 0
      { vec3 back = reflect( - normalize( vViewPosition ), normal ); vec3 tall = viewMatrix[ 1 ].xyz * .8, moon = directionalLights[ 0 ].direction; float win = max( 0., dot( normalize( back - tall * dot( back, viewMatrix[ 1 ].xyz ) ), normalize( moon - tall * dot( moon, viewMatrix[ 1 ].xyz ) ) ) ); // a window is tall
        totalEmissiveRadiance += diffuseColor.rgb * directionalLights[ 0 ].color * ( pow( win, 7. ) * .42 + pow( 1. - abs( dot( normal, normalize( vViewPosition ) ) ), 3. ) * .08 + .05 ) * ${shine.toFixed(2)}; }
      #endif`);
}
