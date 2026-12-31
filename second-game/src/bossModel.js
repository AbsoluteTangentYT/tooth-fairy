// Odontia: a ball-jointed porcelain moth, 4.5 m tall. Body, scythe, wings and gown are all built here,
// and the poses in bossPoses.js are played on them. boss.js only moves the root and says which clip to play.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOVES } from './bossMoves.js';
import { CLIPS, IDLE, CH, NCH, IX } from './bossPoses.js';
import { buildMask, buildMaw } from './bossMask.js';
import { paintWing, paintGown, paintBodice, paintUnder, paintCracks, paintKnurl, paintVeil } from './bossPaint.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);

const HIP_Y = 2.42, UPPER = 0.78, FORE = 0.74, THIGH = 0.98, SHIN = 0.98;
const NECK_S = 3.55, TIP_S = 4.05, BUTT_S = -1.75;   // along the scythe, 0 = where the right hand rests

// ---------------------------------------------------------------- geometry helpers

function cr(a, b, c, d, t) { return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }

// rings: [y, rx, rz, cx, cz]; a smooth skin is pulled over them
export function loft(rings, segs = 16, steps = 20, bump = null) {
  const n = rings.length, pos = [], uv = [], idx = [];
  for (let j = 0; j <= steps; j++) {
    const f = (j / steps) * (n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i;
    const A = rings[Math.max(0, i - 1)], B = rings[i], C = rings[i + 1], D = rings[Math.min(n - 1, i + 2)];
    const v = [0, 1, 2, 3, 4].map(k => cr(A[k] || 0, B[k] || 0, C[k] || 0, D[k] || 0, t));
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2, b = bump ? bump(a, j / steps) : 1;
      pos.push(v[3] + Math.sin(a) * Math.max(0.0005, v[1]) * b, v[0], v[4] + Math.cos(a) * Math.max(0.0005, v[2]) * b);
      uv.push(s / segs, j / steps);
    }
  }
  const w = segs + 1, flip = rings[0][0] > rings[n - 1][0];
  for (let j = 0; j < steps; j++) for (let s = 0; s < segs; s++) {
    const a = j * w + s, b = a + 1, c = a + w, d = c + 1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let j = 0; j <= steps; j++) {
    const a = j * w, b = a + segs, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

const put = (g, p, r = null, s = null) => {
  const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(r || new THREE.Euler()), s || V(1, 1, 1));
  return g.applyMatrix4(m);
};
const along = (g, from, to, s = 1) => {           // a piece built along -y goes from -> to
  const q = new THREE.Quaternion().setFromUnitVectors(DOWN, to.clone().sub(from).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(from, q, V(s, s, s)));
};
export function toothGeo(len = 0.12, w = 0.05, fang = 0) {   // crown at -y, root at +y
  return loft([[len * 0.45, w * 0.12, w * 0.12], [len * 0.2, w * 0.5, w * 0.42], [0, w * 0.72, w * 0.55], [-len * 0.25, w * 0.95, w * 0.6],
    [-len * 0.45, w * lerp(0.9, 0.35, fang), w * lerp(0.4, 0.3, fang)], [-len * 0.55, w * lerp(0.4, 0.04, fang), 0.004]], 8, 9);
}

// normals of a sheet, straight from its grid: down x right
function sheetNormals(P, N, w, h, loop, s) {
  for (let j = 0; j < h; j++) {
    const u = (j > 0 ? j - 1 : 0) * w, d = (j < h - 1 ? j + 1 : j) * w;
    for (let i = 0; i < w; i++) {
      const a = (j * w + (i > 0 ? i - 1 : loop ? w - 2 : 0)) * 3, b = (j * w + (i < w - 1 ? i + 1 : loop ? 1 : i)) * 3, c = (u + i) * 3, e = (d + i) * 3, o = (j * w + i) * 3;
      const rx = P[b] - P[a], ry = P[b + 1] - P[a + 1], rz = P[b + 2] - P[a + 2], dx = P[e] - P[c], dy = P[e + 1] - P[c + 1], dz = P[e + 2] - P[c + 2];
      const x = dy * rz - dz * ry, y = dz * rx - dx * rz, z = dx * ry - dy * rx, l = Math.sqrt(x * x + y * y + z * z);
      if (l > 1e-8) { const k = s / l; N[o] = x * k; N[o + 1] = y * k; N[o + 2] = z * k; }
      else if (j > 0) { const q = o - w * 3; N[o] = N[q]; N[o + 1] = N[q + 1]; N[o + 2] = N[q + 2]; } else { N[o] = N[o + 1] = 0; N[o + 2] = 1; }
    }
  }
}

// ---------------------------------------------------------------- the model

export function createBossModel(G) {
  const root = new THREE.Group(); root.name = 'odontia';
  const world = new THREE.Group(); world.name = 'odontia-cloth';   // cloth lives in world space
  G.scene.add(root, world);

  // ---- shared shader bits: rim light, hit flash, cracks that spread with damage
  const U = {
    uFlash: { value: 0 }, uDamage: { value: 0 }, uCrackGlow: { value: 0 }, uTime: { value: 0 },
    uCrackMap: { value: paintCracks() }, uRimCol: { value: new THREE.Color('#9fc8ff') }, uCrackCol: { value: new THREE.Color('#8ff5e0') },
    uDust: { value: 0 },
  };
  function patch(mat, { rim = 0.7, crack = 0, dust = 0 } = {}) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U); sh.uniforms.uRim = { value: rim };
      sh.vertexShader = 'varying vec2 vBuv; varying vec3 vBpos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBuv = uv; vBpos = position;');
      sh.fragmentShader = `uniform float uFlash,uDamage,uCrackGlow,uRim,uDust,uTime; uniform vec3 uRimCol,uCrackCol; uniform sampler2D uCrackMap; varying vec2 vBuv; varying vec3 vBpos;\n`
        + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float bfr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += uRimCol * bfr * uRim;
        ${crack ? `
        float ck = texture2D(uCrackMap, vBuv * vec2(${crack.toFixed(1)}, 1.0)).r;
        float on = step(0.02, ck) * smoothstep(1.0 - uDamage - 0.04, 1.0 - uDamage + 0.02, ck);
        outgoingLight = mix(outgoingLight, vec3(0.05,0.035,0.03) + uCrackCol * uCrackGlow * 2.2, on * 0.92);` : ''}
        ${dust ? `
        float dn = fract(sin(dot(floor(vBuv * 90.0), vec2(12.9898, 78.233))) * 43758.5453);
        float edge = uDust * 1.35 - (1.0 - vBuv.${dust === 2 ? 'x' : 'y'}) * 0.35 ;
        if (uDust > 0.001 && dn < edge) discard;
        outgoingLight += uCrackCol * step(dn, edge + 0.06) * step(0.001, uDust) * 1.6;` : ''}
        outgoingLight += vec3(1.0, 0.8, 0.76) * uFlash * (0.1 + bfr * 0.75);
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `odontia${crack}|${dust}`;
    return mat;
  }
  const porcelain = patch(new THREE.MeshStandardMaterial({ color: '#f6f0f6', roughness: 0.24, metalness: 0.02, emissive: '#5a5f86', emissiveIntensity: 0.22 }), { rim: 1.0, crack: 1 });
  const enamel = patch(new THREE.MeshStandardMaterial({ color: '#f6ead0', roughness: 0.33, emissive: '#5a5560', emissiveIntensity: 0.16 }), { rim: 0.65 });
  const gold = patch(new THREE.MeshStandardMaterial({ color: '#c9a56a', roughness: 0.3, metalness: 1 }), { rim: 0.35 });
  const dark = patch(new THREE.MeshStandardMaterial({ color: '#1c1a33', roughness: 0.5, metalness: 0.4 }), { rim: 0.5 });
  const silver = patch(new THREE.MeshStandardMaterial({ color: '#d6deea', roughness: 0.2, metalness: 1, bumpMap: null }), { rim: 0.5 });
  const knurl = patch(new THREE.MeshStandardMaterial({ color: '#aab4c6', roughness: 0.38, metalness: 1, bumpMap: paintKnurl(), bumpScale: 1.6 }), { rim: 0.4 });
  const bladeMat = patch(new THREE.MeshStandardMaterial({ color: '#e8f0fb', roughness: 0.14, metalness: 1, emissive: '#bfe8ff', emissiveIntensity: 0.12 }), { rim: 0.8 });

  const velvet = patch(new THREE.MeshStandardMaterial({ ...paintBodice(), roughness: 0.72, metalness: 0.05 }), { rim: 0.75 });

  const mesh = (geo, mat, parent, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = false; parent.add(m); return m; };

  // ---- skeleton
  const body = new THREE.Group(); root.add(body);
  const hips = new THREE.Group(); body.add(hips); hips.position.y = HIP_Y;
  const spine = new THREE.Group(); hips.add(spine); spine.position.y = 0.26;
  const chest = new THREE.Group(); spine.add(chest); chest.position.y = 0.34;
  const neck = new THREE.Group(); chest.add(neck); neck.position.set(0, 0.52, -0.02);
  const head = new THREE.Group(); neck.add(head); head.position.set(0, 0.33, 0.03); head.scale.setScalar(1.16);
  const weapon = new THREE.Group(); body.add(weapon);

  // ---- torso
  mesh(loft([[-0.34, 0.05, 0.05], [-0.26, 0.24, 0.2], [-0.08, 0.35, 0.26], [0.08, 0.31, 0.23], [0.22, 0.2, 0.17], [0.3, 0.12, 0.1]], 22, 18), velvet, hips);
  mesh(new THREE.SphereGeometry(0.17, 20, 14), dark, spine).scale.set(1.05, 1.1, 0.9);
  {                                        // a belt of the coins she pays with
    const coins = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, c = Math.max(0, Math.cos(a)); coins.push(put(new THREE.CylinderGeometry(0.052, 0.052, 0.012, 14).rotateX(Math.PI / 2), V(Math.sin(a) * 0.355, 0.05 - 0.13 * c * c - (i % 2) * 0.03, Math.cos(a) * 0.29), new THREE.Euler(-0.12, a, 0, 'YXZ'))); }
    mesh(mergeGeometries(coins), silver, hips, false);
  }
  mesh(loft([[-0.24, 0.1, 0.09], [-0.18, 0.185, 0.15], [0.0, 0.225, 0.18, 0, 0.01], [0.2, 0.29, 0.225, 0, 0.025], [0.36, 0.32, 0.215, 0, 0.0], [0.46, 0.27, 0.15, 0, -0.02], [0.54, 0.14, 0.115, 0, -0.03], [0.59, 0.1, 0.095, 0, -0.045], [0.63, 0.1, 0.095, 0, -0.05]], 26, 28,
    (a, v) => 1 + 0.035 * Math.exp(-(((v - 0.5) / 0.16) ** 2)) * Math.max(0, Math.cos(a))), velvet, chest);
  mesh(loft([[-0.02, 0.085, 0.085, 0, -0.03], [0.05, 0.078, 0.076, 0, -0.05], [0.1, 0.075, 0.07, 0, -0.07], [0.13, 0.05, 0.045, 0, -0.08]], 16, 8), porcelain, neck);

  // corset: ribs made of the teeth she took
  {
    const parts = [], golds = [];
    const RINGS = [[-0.24, 0.1, 0.09, 0], [-0.18, 0.185, 0.15, 0], [0, 0.225, 0.18, 0.01], [0.2, 0.29, 0.225, 0.025], [0.36, 0.32, 0.215, 0], [0.46, 0.27, 0.15, -0.02], [0.55, 0.14, 0.12, -0.02]];
    const skin = (a, y, out) => {          // a point on the velvet, `out` in front of it
      let i = 0; while (i < RINGS.length - 2 && RINGS[i + 1][0] < y) i++;
      const A = RINGS[i], B = RINGS[i + 1], f = clamp((y - A[0]) / (B[0] - A[0]), 0, 1), k = 1 + 0.03 * Math.max(0, Math.cos(a));
      return V(Math.sin(a) * (lerp(A[1], B[1], f) * k + out), y, Math.cos(a) * (lerp(A[2], B[2], f) * k + out) + lerp(A[3], B[3], f));
    };
    const ribY = [-0.13, -0.02, 0.09, 0.2];
    ribY.forEach((y, r) => {
      const n = 11 - r;
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const a = (0.1 + (i / n) * 2.2) * s, sag = -0.05 * Math.cos(a) + 0.07 * (i / n), k = 1 - 0.45 * (i / n);
        const g = toothGeo(0.105 * k, 0.042 * k);
        parts.push(put(g, skin(a, y + sag, 0.02), new THREE.Euler(-0.12, a, 0, 'YXZ')));
      }
      const pts = []; for (let i = 0; i <= 24; i++) { const a = -2.4 + i * 0.2; pts.push(skin(a, y + 0.045 - 0.05 * Math.cos(a) + 0.07 * Math.abs(a) / 2.4, 0.008)); }
      golds.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 6));
    });
    // two strings of milk teeth round the neck
    for (const [rad, drop, n] of [[0.17, 0.1, 17], [0.23, 0.26, 23]]) for (let i = 0; i < n; i++) {
      const a = -1.9 + (3.8 * i) / (n - 1), c = Math.max(0, Math.cos(a));
      const g = toothGeo(0.09 + 0.05 * c, 0.036 + 0.014 * c, i % 3 === 0 ? 0.8 : 0.1);
      parts.push(put(g, skin(a * (rad < 0.2 ? 0.8 : 0.72), 0.53 - drop * (0.25 + 0.8 * c), 0.026), new THREE.Euler(-0.3, a * 0.75, (i % 2 ? 0.12 : -0.12), 'YXZ')));
    }
    // shoulders: a fan of molars and fangs on each side
    for (const s of [-1, 1]) for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
      const a = -1.0 + i * 0.4, k = 1.5 - r * 0.22;
      parts.push(put(toothGeo(0.17 * k, 0.05 * k, 0.55), V(s * (0.33 + r * 0.055), 0.485 - r * 0.045 + 0.02 * Math.cos(a), Math.sin(a) * (0.13 + 0.025 * r) - 0.02), new THREE.Euler(a * 0.75, 0, s * (1.1 - r * 0.3), 'ZXY')));
    }
    mesh(mergeGeometries(parts), enamel, chest);
    golds.push(new THREE.TorusGeometry(0.2, 0.014, 6, 32).rotateX(Math.PI / 2).translate(0, -0.19, 0), new THREE.TorusGeometry(0.102, 0.011, 6, 28).rotateX(Math.PI / 2).translate(0, 0.625, -0.05));
    mesh(mergeGeometries(golds), gold, chest, false);
  }

  // ---- arms (placed by IK each frame, in body space)
  const ballGeo = r => new THREE.SphereGeometry(r, 18, 12);
  const upperGeo = loft([[0.02, 0.04, 0.04], [-0.04, 0.085, 0.085], [-0.2, 0.092, 0.088], [-0.45, 0.07, 0.07], [-0.68, 0.058, 0.058], [-UPPER + 0.03, 0.045, 0.045]], 14, 14);
  const foreGeo = loft([[-0.02, 0.045, 0.045], [-0.09, 0.068, 0.066], [-0.26, 0.07, 0.062], [-0.52, 0.046, 0.042], [-FORE + 0.05, 0.036, 0.034], [-FORE, 0.02, 0.02]], 14, 14);
  const finger = (x, z, curl, len, thumb = 0) => {     // three little porcelain links
    const out = []; let p = V(x, -0.12, z), a = thumb ? 0.2 : 0.1, side = thumb;
    for (let k = 0; k < 3; k++) {
      const l = len * [0.42, 0.33, 0.3][k], d = V(side * Math.cos(a) * 0.5, -Math.cos(a), Math.sin(a)).normalize(), q = p.clone().addScaledVector(d, l), r = 0.017 - k * 0.0035;
      out.push(along(loft([[0.004, r * 0.6, r * 0.6], [-l * 0.2, r, r], [-l * 0.8, r * 0.8, r * 0.8], [-l, k === 2 ? 0.002 : r * 0.6, k === 2 ? 0.002 : r * 0.6]], 7, 6), p, q));
      p = q; a += curl; side *= 0.5;
    }
    return out;
  };
  const handGeo = (curl, s) => mergeGeometries([
    loft([[0.0, 0.026, 0.026], [-0.05, 0.05, 0.03], [-0.12, 0.052, 0.026], [-0.155, 0.03, 0.018]], 12, 8),
    ...finger(-0.036, 0, curl, 0.24), ...finger(-0.012, 0.004, curl, 0.27), ...finger(0.012, 0.004, curl, 0.26), ...finger(0.036, 0, curl, 0.22),
    ...finger(s * 0.05, 0.01, curl * 0.7, 0.17, s)]);
  const arms = [-1, 1].map(s => {
    const a = { s, shoulder: V(s * 0.37, 0.4, -0.01), S: V(), E: V(), T: V(), dir: V() };
    a.upper = mesh(upperGeo, porcelain, body); a.fore = mesh(foreGeo, porcelain, body);
    a.ball = mesh(ballGeo(0.1), dark, body); a.elbow = mesh(ballGeo(0.062), gold, body); a.wrist = mesh(ballGeo(0.036), gold, body, false);
    a.hand = new THREE.Group(); body.add(a.hand);
    a.open = mesh(handGeo(0.22, -s), porcelain, a.hand); a.grip = mesh(handGeo(1.35, -s), porcelain, a.hand);
    return a;
  });
  const [armR, armL] = arms;

  // ---- legs: seen through the slit of the gown and when she leaves the ground
  const legs = [-1, 1].map(s => {
    const thigh = new THREE.Group(); hips.add(thigh); thigh.position.set(s * 0.15, -0.16, 0);
    mesh(loft([[0.04, 0.06, 0.06], [-0.05, 0.13, 0.13], [-0.3, 0.125, 0.125], [-0.7, 0.085, 0.085], [-THIGH + 0.04, 0.06, 0.06]], 14, 12), porcelain, thigh);
    const knee = new THREE.Group(); thigh.add(knee); knee.position.y = -THIGH; mesh(ballGeo(0.072), gold, knee);
    mesh(loft([[-0.03, 0.055, 0.055], [-0.2, 0.082, 0.088, 0, -0.015], [-0.45, 0.066, 0.07, 0, -0.01], [-0.8, 0.036, 0.036], [-SHIN + 0.02, 0.03, 0.03]], 14, 12), porcelain, knee);
    const foot = new THREE.Group(); knee.add(foot); foot.position.y = -SHIN;
    mesh(loft([[0.02, 0.02, 0.02], [-0.05, 0.04, 0.042], [-0.18, 0.042, 0.034, 0, 0.02], [-0.32, 0.028, 0.02, 0, 0.04], [-0.42, 0.006, 0.006, 0, 0.05]], 10, 10), porcelain, foot);
    return { s, thigh, knee, foot };
  });

  // ---- head: split mask, maw behind it, halo, antennae
  const mask = buildMask({ patch, U, loft, gold });
  head.add(mask.group);
  const maw = buildMaw({ patch, toothGeo, put, mergeGeometries, enamel });
  head.add(maw.group);
  {                                        // the hood behind the face; open in front, where the maw is
    const g = loft([[0.31, 0.02, 0.02, 0, -0.07], [0.29, 0.1, 0.1, 0, -0.07], [0.2, 0.19, 0.19, 0, -0.07], [0.05, 0.225, 0.21, 0, -0.07], [-0.1, 0.2, 0.18, 0, -0.08], [-0.24, 0.13, 0.12, 0, -0.07], [-0.36, 0.1, 0.1, 0, -0.04]], 28, 24), P = g.attributes.position, I = g.index.array, keep = [];
    for (let i = 0; i < I.length; i += 3) { const x = (P.getX(I[i]) + P.getX(I[i + 1]) + P.getX(I[i + 2])) / 3, y = (P.getY(I[i]) + P.getY(I[i + 1]) + P.getY(I[i + 2])) / 3, z = (P.getZ(I[i]) + P.getZ(I[i + 1]) + P.getZ(I[i + 2])) / 3; if (z < -0.02 || Math.hypot(x / 0.175, (y + 0.01) / 0.235) > 1) keep.push(I[i], I[i + 1], I[i + 2]); }
    g.setIndex(keep); mesh(g, dark, head);
  }
  const halo = new THREE.Group(); head.add(halo); halo.position.set(0, 0.1, -0.2);
  const haloRays = [];
  {
    mesh(new THREE.TorusGeometry(0.42, 0.022, 8, 48), silver, halo, false);
    mesh(new THREE.TorusGeometry(0.34, 0.008, 6, 48), gold, halo, false);
    const probe = l => loft([[0, 0.018, 0.018], [l * 0.3, 0.026, 0.026], [l * 0.36, 0.014, 0.014], [l * 0.75, 0.0105, 0.0105], [l * 0.92, 0.008, 0.008, 0.035], [l, 0.001, 0.001, 0.13]], 7, 14);
    for (let i = 0; i < 19; i++) {
      const a = (i / 18 - 0.5) * 4.5, big = i % 2 === 0, l = big ? 0.6 + 0.34 * Math.max(0, Math.cos(a * 0.8)) : 0.3;
      const ray = new THREE.Group(); ray.rotation.z = -a; halo.add(ray);
      mesh(big ? probe(l).translate(0, 0.42, 0) : put(toothGeo(0.2, 0.07), V(0, 0.52, 0), new THREE.Euler(Math.PI, 0, 0)), big ? silver : enamel, ray, false);
      haloRays.push(ray);
    }
  }
  const antennae = [-1, 1].map(s => {
    const g = new THREE.Group(); head.add(g); g.position.set(s * 0.07, 0.24, 0.09);
    const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(V(s * (0.05 + 0.78 * t + 0.26 * Math.sin(t * 3)), 0.86 * Math.sin(t * 1.75), 0.42 * t - 0.6 * t * t)); }
    const c = new THREE.CatmullRomCurve3(pts), parts = [new THREE.TubeGeometry(c, 24, 0.012, 5)];
    for (let i = 3; i < 44; i++) for (const k of [-1, 1]) {
      const t = i / 44, p = c.getPoint(t), l = 0.27 * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.7, tan = c.getTangent(t), side = V(-tan.y * s, tan.x * s, 0.35).normalize();
      parts.push(along(new THREE.ConeGeometry(0.0085, l, 3).rotateX(Math.PI).translate(0, -l / 2, 0), p, p.clone().addScaledVector(side, k).addScaledVector(tan, 0.75)));
    }
    parts.forEach(p => { p.deleteAttribute('uv'); });
    mesh(mergeGeometries(parts.map(p => { const q = p.index ? p.toNonIndexed() : p; q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; })), enamel, g, false);
    return g;
  });

  // ---- the scythe: a dentist's scaler, five and a half metres of it. +y along the shaft, +z where the hook points
  {
    const parts = [], grips = [];
    parts.push(loft([[BUTT_S + 0.1, 0.03, 0.03], [-1.2, 0.036, 0.036], [-0.95, 0.06, 0.06], [-0.9, 0.05, 0.05], [1.55, 0.05, 0.05], [1.62, 0.062, 0.062], [1.8, 0.038, 0.038], [2.9, 0.032, 0.032], [3.2, 0.05, 0.05], [NECK_S, 0.05, 0.05]], 12, 46));
    for (const s of [-0.93, -0.35, 0.3, 0.95, 1.58]) parts.push(new THREE.TorusGeometry(0.056, 0.014, 6, 16).rotateX(Math.PI / 2).translate(0, s, 0));
    mesh(mergeGeometries(parts), silver, weapon);
    for (const [a, b] of [[-0.88, -0.4], [-0.3, 0.25], [0.35, 0.9], [1.0, 1.53]]) grips.push(new THREE.CylinderGeometry(0.058, 0.058, b - a, 16, 1, true).translate(0, (a + b) / 2, 0));
    mesh(mergeGeometries(grips), knurl, weapon, false);
    // mirror on the other end
    const mir = new THREE.Group(); weapon.add(mir); mir.position.y = BUTT_S; mir.rotation.x = 0.55;
    mesh(new THREE.TorusGeometry(0.2, 0.026, 8, 32), silver, mir); mesh(new THREE.CircleGeometry(0.195, 32), new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.03, side: THREE.DoubleSide }), mir, false);
    // blade: a crescent with a diamond section, drawn along a hook
    const c = new THREE.CatmullRomCurve3([V(0, NECK_S - 0.08, -0.06), V(0, NECK_S + 0.2, -0.05), V(0, NECK_S + 0.46, 0.14), V(0, NECK_S + 0.55, 0.52), V(0, NECK_S + 0.44, 0.96), V(0, NECK_S + 0.16, 1.36), V(0, NECK_S - 0.24, 1.66)]);
    const n = 40, pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = c.getPoint(t), tan = c.getTangent(t), nrm = V(0, tan.z, -tan.y), w = 0.25 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8 * (1 - t ** 5) + 0.02 * (1 - t), th = 0.042 * (1 - t * 0.85);
      const out = p.clone().addScaledVector(nrm, w * 0.45), inn = p.clone().addScaledVector(nrm, -w);
      for (const q of [out, V(th, p.y, p.z), inn, V(-th, p.y, p.z)]) { pos.push(q.x, q.y, q.z); uv.push(t, 0); }
      if (i < n) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); idx.push(a, a + 4, b, b, a + 4, b + 4); }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g = g.toNonIndexed(); g.computeVertexNormals();
    bladeMat.side = THREE.DoubleSide;
    mesh(g, bladeMat, weapon);
    // little fangs set where blade and shaft meet
    const fangs = []; for (let i = 0; i < 5; i++) fangs.push(put(toothGeo(0.3 - i * 0.03, 0.06, 0.9), V(0, NECK_S - 0.04 - i * 0.13, 0.07), new THREE.Euler(-1.9, 0, 0)));
    mesh(mergeGeometries(fangs), enamel, weapon);
  }
  // ---- extraction forceps, in her left hand (built along -y so they continue the forearm)
  const pliers = new THREE.Group(); body.add(pliers);
  const jaws = [-1, 1].map(s => {
    const j = new THREE.Group(); pliers.add(j); j.position.y = -0.5;
    mesh(mergeGeometries([
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-s * 0.02, 0.46, 0), V(-s * 0.1, 0.32, 0), V(-s * 0.075, 0.12, 0), V(0, 0, 0)]), 16, 0.021, 7),
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(s * 0.085, -0.14, 0), V(s * 0.1, -0.32, 0.01), V(s * 0.045, -0.5, 0.02), V(s * 0.012, -0.58, 0.02)]), 18, 0.024, 7),
      loft([[-0.42, 0.02, 0.05, s * 0.07, 0.02], [-0.5, 0.026, 0.06, s * 0.045, 0.02], [-0.6, 0.014, 0.05, s * 0.012, 0.02]], 8, 6)]), silver, j);
    return j;
  });
  mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 14).rotateX(Math.PI / 2).translate(0, -0.5, 0), enamel, pliers, false);

  // ---- wings: luna moth, four sheets bent on the CPU
  const wingMat = kind => patch(new THREE.MeshStandardMaterial({ ...paintWing(kind), roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.45, emissive: '#ffffff', emissiveIntensity: 0.55 }), { rim: 0.45, dust: 2 });
  const foreMat = wingMat('fore'), hindMat = wingMat('hind');
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(p => V(p[0], p[1], 0)));
  const OUT = {
    fore: [curve([[0, 0.05], [0.62, 0.5], [1.4, 1.02], [2.25, 1.42], [2.95, 1.55], [3.42, 1.22]]), curve([[0, -0.28], [0.55, -0.42], [1.2, -0.42], [1.85, -0.22], [2.5, 0.16], [3.05, 0.66], [3.42, 1.22]])],
    hind: [curve([[0, -0.05], [0.7, -0.12], [1.35, -0.3], [1.85, -0.75], [1.95, -1.3], [1.72, -1.9], [1.5, -2.45], [1.52, -2.95], [1.72, -3.35]]), curve([[0, -0.35], [0.12, -0.85], [0.36, -1.3], [0.72, -1.62], [0.98, -1.85], [1.14, -2.2], [1.2, -2.6], [1.36, -3.02], [1.72, -3.35]])],
  };
  const NU = 20, NV = 8;
  const wings = [];
  for (const kind of ['hind', 'fore']) for (const s of [-1, 1]) {
    const g = new THREE.BufferGeometry(), n = (NU + 1) * (NV + 1), base = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= NU; i++) {
      const a = OUT[kind][0].getPoint(i / NU), b = OUT[kind][1].getPoint(i / NU);
      for (let j = 0; j <= NV; j++) {
        const k = i * (NV + 1) + j, v = j / NV; base[k * 3] = lerp(a.x, b.x, v); base[k * 3 + 1] = lerp(a.y, b.y, v); uv[k * 2] = i / NU; uv[k * 2 + 1] = 1 - v;
        if (i < NU && j < NV) { const q = k + NV + 1; s > 0 ? idx.push(k, k + 1, q, q, k + 1, q + 1) : idx.push(k, q, k + 1, q, q + 1, k + 1); }
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    const m = mesh(g, kind === 'fore' ? foreMat : hindMat, chest); m.frustumCulled = false; m.position.set(s * 0.1, 0.3, kind === 'fore' ? -0.2 : -0.23);
    wings.push({ kind, s, m, g, base, ang: 0.9, vel: 0, lag: 0 });
  }
  const table = new Float32Array(2 * 33);
  function bendWing(w, open, bend, up, t) {
    const L = w.kind === 'fore' ? 3.42 : 1.96, P = w.g.attributes.position.array, B = w.base, n = B.length / 3, big = 1 + 0.38 * st.grow;
    table[0] = table[1] = 0;
    for (let i = 1; i <= 32; i++) { const f = i / 32, a = open + bend * f * f; table[i * 2] = table[i * 2 - 2] + Math.cos(a) * L / 32; table[i * 2 + 1] = table[i * 2 - 1] - Math.sin(a) * L / 32; }
    const cu = Math.cos(up), su = Math.sin(up);
    for (let k = 0; k < n; k++) {
      const x = B[k * 3], y = B[k * 3 + 1], f = clamp(x / L, 0, 1) * 32, i = Math.min(31, f | 0), r = f - i;
      let X = lerp(table[i * 2], table[i * 2 + 2], r), Z = lerp(table[i * 2 + 1], table[i * 2 + 3], r);
      const down = w.kind === 'hind' ? Math.max(0, -y - 1.2) : 0;
      Z += Math.sin(t * 2.1 + x * 1.7 + y * 1.3) * 0.035 * f / 32 - down * (0.14 + 0.1 * Math.sin(t * 1.7 + w.s + y * 1.6)) - down * clamp(st.vz * 0.06, -0.3, 0.45);
      X += down * 0.06 * Math.sin(t * 1.3 + y * 2 + w.s);
      P[k * 3] = w.s * (X * cu - y * su) * big; P[k * 3 + 1] = (X * su + y * cu) * big; P[k * 3 + 2] = Z * big;
    }
    w.g.attributes.position.needsUpdate = w.g.attributes.normal.needsUpdate = true; sheetNormals(P, w.g.attributes.normal.array, NV + 1, NU + 1, false, w.s > 0 ? -1 : 1);
  }

  // ---- cloth: gown, two sleeves, veil. Plain verlet in world space.
  function cloth({ cols, rows, loop, len, tex, matOpts, dust = 1, iter = 4, drag = 0.985, wind = 1, shadow = true, rest }) {
    const w = cols, h = rows, n = w * h, p = new Float32Array(n * 3), q = new Float32Array(n * 3), cons = [];
    const local = new Float32Array(n * 3);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const r = rest(i / (loop ? w : w - 1), j / (h - 1)); local.set(r, (j * w + i) * 3); }
    const add = (a, b, k) => { const d = Math.hypot(local[a * 3] - local[b * 3], local[a * 3 + 1] - local[b * 3 + 1], local[a * 3 + 2] - local[b * 3 + 2]); cons.push(a, b, d, k); };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = j * w + i, r = loop ? j * w + (i + 1) % w : i < w - 1 ? a + 1 : -1;
      if (j < h - 1) add(a, a + w, 1);
      if (r >= 0 && j > 0) add(a, r, 0.8);
      if (r >= 0 && j < h - 1) { add(a, r + w, 0.35); add(r, a + w, 0.35); }
      if (j < h - 2) add(a, a + 2 * w, 0.18);
    }
    const C = new Float32Array(cons), nc = C.length / 4;
    const vw = loop ? w + 1 : w, g = new THREE.BufferGeometry(), uv = [], idx = [], vp = new Float32Array(vw * h * 3);
    for (let j = 0; j < h; j++) for (let i = 0; i < vw; i++) { uv.push(i / (vw - 1), 1 - j / (h - 1)); if (j < h - 1 && i < vw - 1) { const a = j * vw + i; idx.push(a, a + vw, a + 1, a + 1, a + vw, a + vw + 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(vp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vp.length), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    const mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, ...tex, ...matOpts }), { rim: 0.32, dust });
    const m = mesh(g, mat, world, shadow); m.frustumCulled = false;
    const c = { p, q, local, w, h, n, m, mat, pins: [], first: true };
    c.snap = mtx => { const v = V(); for (let k = 0; k < n; k++) { v.fromArray(local, k * 3).applyMatrix4(mtx); v.toArray(p, k * 3); v.toArray(q, k * 3); } c.first = false; };
    c.shift = (dx, dy, dz) => { for (let k = 0; k < n * 3; k += 3) { p[k] += dx; q[k] += dx; p[k + 1] += dy; q[k + 1] += dy; p[k + 2] += dz; q[k + 2] += dz; } };
    c.step = (dt, t, pin, collide, wx, wz, lift = 0) => {
      const g2 = -11 * dt * dt, wa = wind * dt * dt;
      for (let k = w; k < n; k++) {
        const o = k * 3, x = p[o], y = p[o + 1], z = p[o + 2], nw = Math.sin(t * 1.9 + x * 1.7 + z * 1.1) + Math.sin(t * 3.1 + y * 2.3 + x) * 0.6;
        p[o] = x + (x - q[o]) * drag + (wx + nw * 1.5) * wa; p[o + 1] = y + (y - q[o + 1]) * drag + g2 + lift * dt * dt; p[o + 2] = z + (z - q[o + 2]) * drag + (wz + Math.cos(t * 2.3 + z * 1.9 + y) * 1.5) * wa;
        q[o] = x; q[o + 1] = y; q[o + 2] = z;
      }
      pin(c);
      for (let it = 0; it < iter; it++) {
        for (let i = 0; i < nc; i++) {
          const a = C[i * 4] * 3, b = C[i * 4 + 1] * 3, L = C[i * 4 + 2], k = C[i * 4 + 3], dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
          const wA = a < w * 3 ? 0 : 1, wB = b < w * 3 ? 0 : 1, s = wA + wB; if (!s) continue;
          const f = ((d - L) / d) * k / s;
          if (wA) { p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; } if (wB) { p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f; }
        }
        if (collide && (it === iter - 1 || it === 1)) for (let k = w; k < n; k++) collide(p, q, k * 3);
      }
    };
    c.draw = () => {
      for (let j = 0; j < h; j++) for (let i = 0; i < vw; i++) { const a = (j * w + (i % w)) * 3, b = (j * vw + i) * 3; vp[b] = p[a]; vp[b + 1] = p[a + 1]; vp[b + 2] = p[a + 2]; }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; sheetNormals(vp, g.attributes.normal.array, vw, h, loop, 1);
    };
    return c;
  }
  const FOLDS = 11;
  const gown = cloth({
    cols: 44, rows: 14, loop: true, tex: paintGown(), matOpts: { alphaTest: 0.5, roughness: 0.55, metalness: 0.05 }, iter: 4,
    rest: (u, v) => {                       // u=0 is straight ahead; the back is longer: a train
      const a = u * Math.PI * 2, back = (1 - Math.cos(a)) / 2, L = 2.35 + 1.25 * back ** 2, e = v ** 0.85;
      const r = lerp(0.33, 1.2 + 0.35 * back, e) * (1 + 0.09 * v * Math.cos(a * FOLDS));
      return [Math.sin(a) * r, 0.1 - v * L, Math.cos(a) * r * 0.9 - 0.25 * back * v];
    },
  });
  {                                        // the same cloth once more, darker and just inside, so there is never bare leg behind a tear
    const um = patch(new THREE.MeshStandardMaterial({ ...paintUnder(), side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.75 }), { rim: 0.2, dust: 1 }), was = um.onBeforeCompile;
    um.onBeforeCompile = sh => { was(sh); sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed -= normal * 0.045;'); };
    um.customProgramCacheKey = () => 'odontia-under';
    const u = mesh(gown.m.geometry, um, world, false); u.frustumCulled = false;
  }
  const sleeves = arms.map(a => {
    const c = cloth({ cols: 7, rows: 9, tex: paintVeil(1), matOpts: { alphaTest: 0.4, roughness: 0.6 }, iter: 3, rest: (u, v) => [0, -v * (0.95 - 0.35 * Math.abs(u - 0.6)), u * 0.66] });
    c.arm = a; return c;
  });
  const veil = cloth({ cols: 13, rows: 13, tex: paintVeil(0), matOpts: { transparent: true, depthWrite: false, opacity: 0.86, roughness: 0.7 }, iter: 3, shadow: false,
    rest: (u, v) => { const a = (u - 0.5) * 3.1; return [Math.sin(a) * lerp(0.23, 0.85, v), 0.12 + 0.12 * Math.cos(a) - v * 2.5, -0.08 - Math.cos(a) * lerp(0.2, 0.5, v)]; } });
  const cloths = [gown, veil, ...sleeves];

  // ---- light she carries: eyes, maw
  const eyeMat = mask.eyeMat;

  // ---- sockets
  const sock = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const points = {
    bladeBase: sock(weapon, 0, 1.9, 0), bladeMid: sock(weapon, 0, NECK_S, 0.1), bladeTip: sock(weapon, 0, NECK_S + 0.3, 1.1), hookTip: sock(weapon, 0, NECK_S - 0.24, 1.66), mirror: sock(weapon, 0, BUTT_S, 0),
    pliers: sock(pliers, 0, -1.1, 0.02), head: sock(head, 0, 0, 0.1), chest: sock(chest, 0, 0.3, 0), maw: sock(head, 0, -0.04, 0.16), handR: sock(armR.hand, 0, -0.1, 0), handL: sock(armL.hand, 0, -0.1, 0),
    wingTipL: sock(chest, 2.6, 1.4, -0.9), wingTipR: sock(chest, -2.6, 1.4, -0.9), back: sock(chest, 0, 0.3, -0.25),
  };

  // ---------------------------------------------------------------- playing poses
  const cur = new Float32Array(NCH), from = new Float32Array(NCH), soft = new Float32Array(NCH), tmp = new Float32Array(NCH);
  const st = { clip: null, t: 0, dur: 1, speed: 1, keys: null, hold: false, time: 0, vx: 0, vz: 0, mvx: 0, mvz: 0, phase: 1, grow: 0, mask: 0, maskWant: 0, shatter: 0, flash: 0, glow: 0, glowCol: new THREE.Color('#bfe8ff'), damage: 0, look: null, lookYaw: 0, lookPitch: 0, flinch: 0, flinchV: 0, visible: true };
  const EASE = {
    l: t => t, i: t => t * t, ii: t => t * t * t, o: t => 1 - (1 - t) * (1 - t), oo: t => 1 - (1 - t) ** 3, io: t => t * t * (3 - 2 * t),
    b: t => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  };
  const cache = {};
  function keysOf(name) {
    if (cache[name]) return cache[name];
    const make = CLIPS[name]; if (!make) return null;
    const m = MOVES[name] || { dur: 1.5, hits: [] }, list = make(m);
    let prev = IDLE; const keys = [];
    for (const [t, ch, ease] of list) { const p = Float32Array.from(prev); for (const k in ch) { if (!(k in IX)) throw new Error('bad channel ' + k + ' in ' + name); p[IX[k]] = ch[k]; } keys.push({ t, p, e: EASE[ease] || EASE.io }); prev = p; }
    return (cache[name] = { keys, dur: m.dur || keys[keys.length - 1].t, hold: make.hold });
  }
  for (const k in CLIPS) keysOf(k);

  function play(name, { speed = 1, fade } = {}) {
    if (name === 'idle') return stop(fade ?? 0.3);
    const k = keysOf(name) || keysOf('taunt');
    from.set(cur); from[IX.spin] = ((from[IX.spin] + 180) % 360 + 360) % 360 - 180;
    st.clip = name; st.keys = k.keys; st.dur = k.dur; st.hold = k.hold; st.speed = speed; st.t = 0;
  }
  function stop(fade = 0.3) { if (!st.clip) return; from.set(cur); st.clip = null; st.back = 0; st.backDur = fade; }

  function sample(t) {
    const K = st.keys; let i = 0; while (i < K.length && K[i].t <= t) i++;
    if (i >= K.length) { cur.set(K[K.length - 1].p); return; }
    const a = i ? K[i - 1].p : from, t0 = i ? K[i - 1].t : 0, b = K[i], f = b.e(clamp((t - t0) / Math.max(1e-4, b.t - t0), 0, 1));
    for (let c = 0; c < NCH; c++) cur[c] = a[c] + (b.p[c] - a[c]) * f;
  }

  // ---------------------------------------------------------------- frame
  const qa = new THREE.Quaternion(), mt = new THREE.Matrix4(), mi = new THREE.Matrix4(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), C0 = V(), dir = V(), side = V(), grip = V(), pole = V();
  const lastRoot = V(1e9, 0, 0), rootVel = V(), legPts = [V(), V(), V(), V(), V(), V()], bx = V(), by = V(), bz = V();
  const g = k => cur[IX[k]];

  function ik(arm, target) {
    const { S, E, T } = arm; T.copy(target);
    dir.subVectors(T, S); let len = dir.length(); dir.divideScalar(len || 1); len = clamp(len, 0.25, (UPPER + FORE) * 0.998); T.copy(S).addScaledVector(dir, len);
    const a = (UPPER * UPPER - FORE * FORE + len * len) / (2 * len), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
    pole.set(arm.s * 0.75, -0.55, -0.55).applyQuaternion(qa); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    E.copy(S).addScaledVector(dir, a).addScaledVector(pole, h);
    arm.upper.position.copy(S); arm.upper.quaternion.setFromUnitVectors(DOWN, v1.subVectors(E, S).normalize());
    arm.dir.subVectors(T, E).normalize();
    arm.fore.position.copy(E); arm.fore.quaternion.setFromUnitVectors(DOWN, arm.dir);
    arm.ball.position.copy(S); arm.elbow.position.copy(E); arm.wrist.position.copy(T); arm.hand.position.copy(T);
  }
  function handOnShaft(arm, shaft) {          // fingers wrap the shaft: palm across it
    bz.copy(shaft).multiplyScalar(arm.s > 0 ? 1 : -1); by.copy(arm.dir).multiplyScalar(-1); by.addScaledVector(bz, -by.dot(bz)).normalize(); bx.crossVectors(by, bz);
    mt.makeBasis(bz, by, bx.crossVectors(bz, by)); arm.hand.quaternion.setFromRotationMatrix(mt);
  }

  function update(dt) {
    dt = Math.min(dt || 0, 0.05); st.time += dt; const t = st.time; U.uTime.value = t;
    // clip clock
    if (st.clip) {
      if (st.held) st.held = false; else st.t += dt * st.speed;
      sample(st.t);
      if (st.t >= st.dur && !st.hold) { from.set(cur); st.clip = null; st.back = 0; st.backDur = 0.25; }
    } else {
      st.back = Math.min(1, (st.back ?? 1) + dt / (st.backDur || 0.3)); const f = EASE.io(st.back);
      from[IX.spin] = ((from[IX.spin] + 180) % 360 + 360) % 360 - 180;
      for (let c = 0; c < NCH; c++) cur[c] = from[c] + (IDLE[c] - from[c]) * f;
    }
    const calm = g('calm');       // how much of the idle life shows through
    st.vx = damp(st.vx, st.mvx, 6, dt); st.vz = damp(st.vz, st.mvz, 6, dt);
    st.flinchV += (-st.flinch * 190 - st.flinchV * 17) * dt; st.flinch += st.flinchV * dt;
    st.grow = damp(st.grow, st.phase >= 2 ? 1 : 0, 2.2, dt);

    // follow-through: torso and head trail the pose a little, the weapon never does (it is what hits you)
    for (const [k, r] of SOFT) { const i = IX[k]; soft[i] = damp(soft[i], cur[i], r, dt); }
    const s = k => soft[IX[k]];

    // ---- body
    const hov = (0.07 * Math.sin(t * 1.55) + 0.02 * Math.sin(t * 3.7)) * calm;
    body.rotation.y = g('spin') * D2R;
    hips.position.set(g('hx'), HIP_Y + 0.16 * (1 - g('kneel')) + s('hy') + hov, g('hz'));
    hips.rotation.set((s('pitch') + st.vz * 1.9 * calm) * D2R, s('yaw') * D2R, (s('roll') - st.vx * 1.7 * calm + 1.2 * Math.sin(t * 0.8) * calm) * D2R, 'YXZ');
    const breath = Math.sin(t * 1.7), shake = g('shake');
    const sx = (s('sp') + breath * 1.1 - st.flinch * 26) * D2R, sy = (s('sy') + 2.2 * Math.sin(t * 0.7) * calm) * D2R, sz = s('sr') * D2R;
    spine.rotation.set(sx * 0.5, sy * 0.45, sz * 0.5, 'YXZ');
    chest.rotation.set(sx * 0.5 + breath * 0.012 + shake * Math.sin(t * 27) * 0.03, sy * 0.55, sz * 0.5, 'YXZ');
    // head keeps its eyes on the player
    let ly = 0, lp = 0;
    if (st.look) {
      chest.updateWorldMatrix(true, false); v1.copy(st.look); mi.copy(chest.matrixWorld).invert(); v1.applyMatrix4(mi); v1.sub(v2.set(0, 0.8, 0));
      ly = clamp(Math.atan2(v1.x, v1.z), -1.15, 1.15); if (v1.z < 0 && Math.abs(v1.x) < 0.6) ly = 0; lp = clamp(Math.atan2(-v1.y, Math.hypot(v1.x, v1.z)), -0.7, 0.85);
    }
    const lw = g('look'); st.lookYaw = damp(st.lookYaw, ly * lw, 7, dt); st.lookPitch = damp(st.lookPitch, lp * lw, 7, dt);
    const tick = Math.max(0, Math.sin(t * 0.61) - 0.86) * 5 * calm;                       // a small insect tilt now and then
    neck.rotation.set(s('hp') * 0.4 * D2R + st.lookPitch * 0.4, s('hw') * 0.4 * D2R + st.lookYaw * 0.45, s('hr') * 0.4 * D2R, 'YXZ');
    head.rotation.set(s('hp') * 0.6 * D2R + st.lookPitch * 0.6 - st.flinch * 0.5 + shake * Math.sin(t * 41) * 0.05, s('hw') * 0.6 * D2R + st.lookYaw * 0.55 + shake * Math.sin(t * 33) * 0.06, s('hr') * 0.6 * D2R + tick * 0.35 + shake * Math.sin(t * 37) * 0.05, 'YXZ');
    halo.rotation.z = Math.sin(t * 0.4) * 0.05 + st.damage * 0.16; halo.rotation.x = -0.12 - st.flinch * 0.6;
    antennae.forEach((a, i) => { a.rotation.set(0.1 * Math.sin(t * 2.3 + i) + st.flinch * 1.5 - st.vz * 0.03, 0, (i ? -1 : 1) * 0.08 * Math.sin(t * 1.9 + i * 2)); });

    // ---- legs
    const kn = g('kneel'), tuck = g('tuck');
    for (const L of legs) {
      L.thigh.visible = root.position.y < 1.8;          // high in the air there is only gown to be seen
      const front = L.s < 0 ? 1 : 0, sw = 0.05 * Math.sin(t * 1.55 + L.s) * calm;
      L.thigh.rotation.set(lerp(-0.06 + sw + st.vz * 0.03 + (front ? -0.16 : 0.1) * (1 - tuck) - tuck * (front ? 1.25 : 0.55), front ? -1.5 : 0.12, kn) - hips.rotation.x * lerp(0.75, 1, kn), 0, L.s * 0.05 + st.vx * 0.02);
      L.knee.rotation.x = lerp(0.12 + (front ? 0.3 : 0.12) * (1 - tuck) + tuck * (front ? 1.7 : 1.1), front ? 1.55 : 1.75, kn); L.foot.rotation.x = lerp(0.12, front ? -0.9 : 0.35, kn);
    }

    // ---- weapon: aimed around the point between her shoulders, never by the hands
    root.updateWorldMatrix(true, false); body.updateMatrixWorld(true);
    mi.copy(body.matrixWorld).invert();
    C0.set(0, 0.4, 0).applyMatrix4(chest.matrixWorld).applyMatrix4(mi);
    const az = g('az') * D2R, gs = g('gs'); let el = g('el') * D2R; const ht = g('ht'), r = g('r');
    grip.set(C0.x + g('gx') * Math.cos(az * g('gfollow')), C0.y + g('gy'), C0.z - g('gx') * Math.sin(az * g('gfollow')) + g('gz'));
    if (ht > 0.001) { const want = Math.asin(clamp((g('th') - root.position.y - grip.y) / (r + TIP_S - gs), -0.98, 0.98)); el = lerp(el, want, ht); }
    const ce = Math.cos(el), se = Math.sin(el);
    dir.set(Math.sin(az) * ce, se, Math.cos(az) * ce); grip.addScaledVector(dir, r);
    side.set(Math.cos(az), 0, -Math.sin(az)); v1.set(Math.sin(az) * se, -ce, Math.cos(az) * se);
    const tw = g('tw') * D2R; bz.copy(side).multiplyScalar(Math.cos(tw)).addScaledVector(v1, Math.sin(tw)); by.copy(dir); bx.crossVectors(by, bz);
    mt.makeBasis(bx, by, bz); weapon.quaternion.setFromRotationMatrix(mt); weapon.position.copy(grip).addScaledVector(by, -gs);
    const drop = g('drop'); if (drop > 0) { weapon.position.y = lerp(weapon.position.y, 0.1 - root.position.y, drop * drop); weapon.quaternion.slerp(DROPQ, drop); }
    v4.copy(by).applyQuaternion(qa.identity());

    // ---- arms
    chest.getWorldQuaternion(qa); body.getWorldQuaternion(arms.bq || (arms.bq = new THREE.Quaternion())); qa.premultiply(arms.bq.invert());
    for (const a of arms) a.S.copy(a.shoulder).applyMatrix4(chest.matrixWorld).applyMatrix4(mi);
    const rg = g('rg'), lg = g('lg');
    v2.copy(grip); if (rg < 1) { v3.set(g('rx'), g('ry'), g('rz')).add(C0); v2.lerp(v3, 1 - rg); } ik(armR, v2);
    const shaft = v4.copy(by);
    v2.copy(weapon.position).addScaledVector(shaft, gs + g('lh')); v3.set(g('lx') + 0.03 * Math.sin(t * 1.3) * calm, g('ly') + 0.03 * Math.sin(t * 1.1 + 1) * calm, g('lz')).add(C0); v2.lerp(v3, 1 - lg); ik(armL, v2);
    armR.grip.visible = rg > 0.5; armR.open.visible = !armR.grip.visible; armL.grip.visible = lg > 0.5 || g('pl') > 0.5; armL.open.visible = !armL.grip.visible;
    if (armR.grip.visible) handOnShaft(armR, shaft); else armR.hand.quaternion.copy(armR.fore.quaternion).multiply(qa.setFromEuler(EU.set(g('rb') * D2R, 0, 0)));
    if (lg > 0.5) handOnShaft(armL, shaft); else armL.hand.quaternion.copy(armL.fore.quaternion).multiply(qa.setFromEuler(EU.set(g('lb') * D2R, 0, 0)));
    const pl = clamp(g('pl') * (1 - lg * 1.4), 0, 1); pliers.visible = pl > 0.03;
    if (pliers.visible) { pliers.scale.setScalar(pl * 1.15); pliers.position.copy(armL.T); pliers.quaternion.copy(armL.fore.quaternion).multiply(qa.setFromEuler(EU.set(g('lb') * D2R, g('plr') * D2R, 0))); pliers.translateY(0.1); const o = g('plo') * 0.42 + 0.03; jaws[0].rotation.z = -o; jaws[1].rotation.z = o; }

    // ---- face
    const gl = g('glow') * 0.4;
    const want = clamp(Math.max(g('mask'), st.maskWant), 0, 1); st.mask = damp(st.mask, want, 9, dt);
    mask.set(st.mask, st.shatter, t, U.uCrackGlow.value); maw.set(st.mask, st.shatter, t, gl);
    U.uCrackGlow.value = damp(U.uCrackGlow.value, (st.phase - 1) * 0.36 + gl + 0.1 * Math.sin(t * 2.2) * (st.phase - 1), 5, dt);
    st.flash = Math.max(0, st.flash - Math.min(G.rawDt || dt, 0.05) * 7); U.uFlash.value = st.flash; U.uDust.value = g('dust');
    st.glow = Math.max(0, st.glow - dt * 1.6); bladeMat.emissive.copy(st.glowCol); bladeMat.emissiveIntensity = 0.12 + Math.min(1.2, st.glow) * 1.5 + (st.phase - 1) * 0.1;
    eyeMat.color.copy(EYE[Math.min(2, st.phase - 1)]).lerp(st.glowCol, Math.min(1, st.glow)).multiplyScalar(1.2 + Math.min(1, st.glow) * 0.9 + gl * 1.2);

    // ---- wings
    const flapRate = 3.1 + Math.abs(st.vz) * 0.35 + g('wrate'), amp = g('wfl');
    st.fl = (st.fl || 0) + dt * flapRate;
    for (const w of wings) {
      const lag = w.kind === 'hind' ? 0.55 : 0, flap = Math.sin(st.fl - lag);
      const target = lerp(1.32, 0.02, g('wsp')) + flap * amp * 0.62 + clamp(st.vz, -8, 12) * 0.025 + (w.kind === 'hind' ? 0.12 : 0);
      w.vel += ((target - w.ang) * 260 - w.vel * 24) * dt; w.ang += w.vel * dt;
      bendWing(w, w.ang, clamp(w.vel * -0.075 + 0.16 + Math.cos(st.fl - lag - 0.6) * amp * 0.3, -1.1, 1.1), (g('wup') + flap * amp * 0.16) * (w.kind === 'hind' ? 0.45 : 1) - 0.06, t);
    }

    // ---- cloth
    body.updateMatrixWorld(true);
    if (lastRoot.x > 1e8 || lastRoot.distanceTo(root.position) > 4) { if (lastRoot.x < 1e8) cloths.forEach(c => c.shift(root.position.x - lastRoot.x, root.position.y - lastRoot.y, root.position.z - lastRoot.z)); lastRoot.copy(root.position); }
    if (dt > 0) { rootVel.subVectors(root.position, lastRoot).divideScalar(dt); lastRoot.copy(root.position); }
    world.visible = root.visible;
    if (root.visible && dt > 0) {
      legs.forEach((L, i) => { L.thigh.getWorldPosition(legPts[i * 3]); L.knee.getWorldPosition(legPts[i * 3 + 1]); L.foot.getWorldPosition(legPts[i * 3 + 2]); });
      const steps = dt > 0.036 ? 2 : 1, h = dt / steps, lift = g('lift') * 11;
      const wx = clamp(-rootVel.x * 0.5, -5, 5), wz = clamp(-rootVel.z * 0.5, -5, 5);
      hips.getWorldPosition(e1); bell.y = e1.y; bell.x = e1.x - clamp(rootVel.x * 0.03, -0.5, 0.5); bell.z = e1.z - clamp(rootVel.z * 0.03, -0.5, 0.5); bell.k = lerp(1, 0.8, kn); bell.up = lerp(0.62, 0.05, clamp(g('kneel') + Math.max(0, -g('hy') - 0.5), 0, 1));
      const mSkirt = hips.matrixWorld, mHead = head.matrixWorld;
      points.chest.getWorldPosition(backA); points.back.getWorldPosition(backB); backB.y -= 0.7;
      if (gown.first) { gown.snap(mSkirt); veil.snap(mHead); sleeves.forEach(c => c.snap(c.arm.elbow.matrixWorld)); }
      for (let k = 0; k < steps; k++) {
        gown.step(h, t, pinTo(mSkirt), collideLegs, wx, wz, lift);
        veil.step(h, t, pinTo(mHead), collideBack, wx, wz, lift * 0.8);
        for (const c of sleeves) c.step(h, t, pinSleeve, null, wx, wz, lift * 0.6);
      }
      cloths.forEach(c => c.draw());
    }
    root.updateMatrixWorld(true);
  }
  const EU = new THREE.Euler(), DROPQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0.6, 0.2));
  const EYE = [new THREE.Color('#a8dcff'), new THREE.Color('#8ff5e0'), new THREE.Color('#ff9fb4')];
  const SOFT = [['hy', 13], ['pitch', 12], ['yaw', 14], ['roll', 10], ['sp', 13], ['sy', 17], ['sr', 11], ['hp', 9], ['hw', 9], ['hr', 8]];

  const pinM = { m: null }, pv = V();
  const pinFn = c => { for (let k = 0; k < c.w; k++) { pv.fromArray(c.local, k * 3).applyMatrix4(pinM.m); c.p[k * 3] = c.q[k * 3] = pv.x; c.p[k * 3 + 1] = c.q[k * 3 + 1] = pv.y; c.p[k * 3 + 2] = c.q[k * 3 + 2] = pv.z; } };
  function pinTo(m) { pinM.m = m; return pinFn; }
  const e1 = V(), e2 = V();
  const pinSleeve = c => { c.arm.elbow.getWorldPosition(e1); c.arm.wrist.getWorldPosition(e2); for (let k = 0; k < c.w; k++) { pv.lerpVectors(e1, e2, -0.12 + (k / (c.w - 1)) * 1.04); c.p[k * 3] = c.q[k * 3] = pv.x; c.p[k * 3 + 1] = c.q[k * 3 + 1] = pv.y - 0.03; c.p[k * 3 + 2] = c.q[k * 3 + 2] = pv.z; } };
  function pushCapsule(p, o, A, B, R) {
    const ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, u = clamp(((p[o] - A.x) * ax + (p[o + 1] - A.y) * ay + (p[o + 2] - A.z) * az) / (ax * ax + ay * ay + az * az || 1), 0, 1);
    const dx = p[o] - A.x - ax * u, dy = p[o + 1] - A.y - ay * u, dz = p[o + 2] - A.z - az * u, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
    if (d < R) { const f = (R - d) / d; p[o] += dx * f; p[o + 1] += dy * f; p[o + 2] += dz * f; }
  }
  const bell = { x: 0, z: 0, y: 0, k: 1, up: 0.62 };
  function collideLegs(p, q, o) {
    const top = bell.y + gown.local[o + 1] * bell.up; if (p[o + 1] > top) p[o + 1] += (top - p[o + 1]) * 0.8;      // it may billow, it may not fly up
    const hd = clamp((bell.y - p[o + 1]) / 2.5, 0, 1), dx = p[o] - bell.x, dz = p[o + 2] - bell.z, R = (0.3 + 0.78 * hd ** 0.8) * bell.k, d = Math.sqrt(dx * dx + dz * dz) || 1e-4;
    if (d < R) { const f = ((R - d) / d) * 0.5; p[o] += dx * f; p[o + 2] += dz * f; }
    pushCapsule(p, o, legPts[0], legPts[1], 0.2); pushCapsule(p, o, legPts[3], legPts[4], 0.2); pushCapsule(p, o, legPts[1], legPts[2], 0.13); pushCapsule(p, o, legPts[4], legPts[5], 0.13);
    if (p[o + 1] < 0.03) { p[o + 1] = 0.03; q[o] += (p[o] - q[o]) * 0.35; q[o + 2] += (p[o + 2] - q[o + 2]) * 0.35; }
  }
  const backA = V(), backB = V();
  function collideBack(p, q, o) { pushCapsule(p, o, backA, backB, 0.3); if (p[o + 1] < 0.03) p[o + 1] = 0.03; }

  function setDamage(d) {
    st.damage = clamp(d, 0, 1); U.uDamage.value = clamp(d, 0, 1) * 0.92;
    haloRays.forEach((r, i) => { r.visible = (i * 7) % 19 >= st.damage * 11; });           // her crown loses its rays
    const tear = 0.45 + st.damage * 0.12; foreMat.alphaTest = hindMat.alphaTest = tear;
  }
  function reset() {
    st.clip = null; st.back = 1; st.phase = 1; st.grow = 0; st.maskWant = 0; st.mask = 0; st.shatter = 0; st.flash = st.glow = st.flinch = st.flinchV = 0; st.mvx = st.mvz = st.vx = st.vz = 0;
    cur.set(IDLE); from.set(IDLE); soft.set(IDLE); setDamage(0); U.uCrackGlow.value = 0; U.uDust.value = 0; mask.reset(); maw.reset(); root.visible = true; lastRoot.x = 1e9; cloths.forEach(c => { c.first = true; });
    const p = clamp(G.startPhase || 1, 1, 3); setPhase(p); st.mask = st.maskWant; st.grow = p > 1 ? 1 : 0; if (p > 1) setDamage(p === 2 ? 0.34 : 0.67);
  }
  function setPhase(p) { st.phase = p; st.maskWant = p >= 3 ? 1 : p === 2 ? 0.34 : 0; if (p >= 3) st.shatter = 1; }
  reset();

  const api = {
    root, points, sockets: points, body, update, reset, play, stop, setDamage,
    get clip() { return st.clip; }, get t() { return st.t; },
    setMove(vx, vz) { st.mvx = vx || 0; st.mvz = vz || 0; },
    setTime(sec) { if (st.clip) { st.t = sec; st.held = true; } },        // boss.js owns the clock: pose and hitbox never drift apart
    lookAt(v) { st.look = v; },
    setPhase,
    setMask(v) { st.maskWant = v; }, shatterMask() { st.shatter = 1; st.maskWant = 1; },
    flash(a = 1) { st.flash = Math.max(st.flash, Math.min(0.7, a)); }, flinch(a = 1) { st.flinchV += a * 2.2; },
    setGlow(color, amount = 1) { if (color) st.glowCol.set(color); st.glow = amount; },
    point(name, out) { return points[name].getWorldPosition(out); },
    state: st, materials: { porcelain, enamel, silver, bladeMat },
  };
  return api;
}
