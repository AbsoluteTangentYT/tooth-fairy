// Odontia's face. The porcelain is sculpted as a distance field and pressed into a mask by shooting rays at it;
// it is made in two halves that swing apart in phase 2, and only a broken rim is left in phase 3.
import * as THREE from 'three';
import { paintFace } from './bossPaint.js';

const len = Math.hypot, D = Math.PI / 180;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, rx, ry, rz) => { const k0 = len(x / rx, y / ry, z / rz), k1 = len(x / (rx * rx), y / (ry * ry), z / (rz * rz)); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
function cap(x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az, h = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return len(px - dx * h, py - dy * h, pz - dz * h) - (ra + (rb - ra) * h);
}
function face(x, y, z) {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.07, z, 0.198, 0.225, 0.2);
  d = smin(d, ell(x, y + 0.12, z - 0.045, 0.118, 0.16, 0.128), 0.11);
  d = smin(d, len(x, y + 0.238, z - 0.115) - 0.034, 0.07);                       // chin
  d = smin(d, len(ax - 0.1, y + 0.035, z - 0.13) - 0.042, 0.07);                 // cheekbones
  d = smin(d, cap(ax, y, z, 0.02, 0.066, 0.196, 0.13, 0.082, 0.142, 0.014, 0.01), 0.05);   // brow
  d = smax(d, -ell(ax - 0.079, y - 0.018, z - 0.225, 0.056, 0.033, 0.05), 0.045); // sockets
  d = smin(d, cap(x, y, z, 0, 0.066, 0.188, 0, -0.045, 0.232, 0.011, 0.018), 0.032);        // nose
  d = smin(d, len(ax - 0.018, y + 0.056, z - 0.212) - 0.0115, 0.016);
  d = smin(d, cap(ax, y, z, 0, -0.112, 0.197, 0.036, -0.122, 0.176, 0.0115, 0.004), 0.014); // lips
  d = smin(d, cap(ax, y, z, 0, -0.138, 0.193, 0.026, -0.131, 0.18, 0.0135, 0.005), 0.014);
  d = smax(d, -cap(ax, y, z, 0, -0.1255, 0.214, 0.042, -0.123, 0.19, 0.0035), 0.008);
  return d;
}

const NA = 72, NE = 76;
const jag = v => (Math.sin(v * 23) * 0.5 + Math.sin(v * 57 + 1.3) * 0.32 + Math.sin(v * 91 + 0.4) * 0.2) * 0.02;

export function buildMask({ patch, loft, gold }) {
  const group = new THREE.Group(), W = NA + 1, P = new Float32Array(W * (NE + 1) * 3), UVs = new Float32Array(W * (NE + 1) * 2);
  for (let j = 0; j <= NE; j++) for (let i = 0; i <= NA; i++) {
    const v = j / NE, el = (-75 + 147 * v) * D, u = i / NA - 0.5, az = (u * 168 + jag(v) * 900 * Math.exp(-((u / 0.09) ** 2)) * D * 6) * D;
    const dx = Math.sin(az) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(az) * Math.cos(el);
    let t = 0.46; for (let k = 0; k < 44; k++) { const d = face(dx * t, dy * t, dz * t); if (d < 0.0004) break; t -= d * 0.85; }
    const o = (j * W + i) * 3; P[o] = dx * t; P[o + 1] = dy * t; P[o + 2] = dz * t;
    UVs[(j * W + i) * 2] = P[o] / 0.46 + 0.5; UVs[(j * W + i) * 2 + 1] = (P[o + 1] + 0.02) / 0.62 + 0.5;
  }
  const all = new THREE.BufferGeometry(), idx = [];
  for (let j = 0; j < NE; j++) for (let i = 0; i < NA; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
  all.setAttribute('position', new THREE.BufferAttribute(P, 3)); all.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); all.setIndex(idx); all.computeVertexNormals();
  const N = all.attributes.normal.array;
  const mat = patch(new THREE.MeshStandardMaterial({ map: paintFace(), roughness: 0.2, metalness: 0.02, side: THREE.DoubleSide, emissive: '#6a6c94', emissiveIntensity: 0.24 }), { rim: 0.9, crack: 1 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#a8dcff' });
  const eyeGeo = new THREE.SphereGeometry(1, 12, 8);

  const halves = [-1, 1].map(s => {
    const hinge = new THREE.Group(); group.add(hinge); hinge.position.set(s * 0.19, 0, 0.0);
    const g = new THREE.BufferGeometry(), id = [];
    for (let j = 0; j < NE; j++) for (let i = s < 0 ? 0 : NA / 2; i < (s < 0 ? NA / 2 : NA); i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; id.push(a, b, c, b, d, c); }
    g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); g.setIndex(id);
    g.translate(-s * 0.19, 0, 0);
    const m = new THREE.Mesh(g, mat); m.castShadow = true; hinge.add(m);
    // golden seam where the halves were once joined
    const pts = []; for (let j = 2; j <= NE - 1; j += 2) { const o = (j * W + NA / 2) * 3; pts.push(new THREE.Vector3(P[o] - s * 0.19, P[o + 1], P[o + 2] + 0.0005)); }
    hinge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.0028, 5), gold));
    let ez = 0.3; while (face(0.077, 0.021, ez) > 0 && ez > 0) ez -= 0.001;
    const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(s * 0.077 - s * 0.19, 0.021, ez + 0.001); eye.scale.set(0.02, 0.0095, 0.004); eye.rotation.z = s * 0.2; hinge.add(eye);
    return { s, hinge, eye };
  });
  // what is left after it shatters: a jagged rim
  const rimIdx = [];
  for (let j = 0; j < NE; j++) for (let i = 0; i < NA; i++) {
    const u = i / NA - 0.5, v = j / NE - 0.47, r = len(u * 2.0, v * 2.15), a = Math.atan2(v, u), cut = 0.74 + 0.11 * Math.sin(a * 5 + 0.6) + 0.08 * Math.sin(a * 11 + 2) + 0.05 * Math.sin(a * 23);
    if (r > cut) { const q = j * W + i, b = q + 1, c = q + W, d = c + 1; rimIdx.push(q, b, c, b, d, c); }
  }
  const rg = all.clone(); rg.setIndex(rimIdx); const rim = new THREE.Mesh(rg, mat); rim.castShadow = true; rim.visible = false; group.add(rim);

  return {
    group, eyeMat, mat,
    set(open, shatter, t, glow) {
      const gone = shatter > 0.5; rim.visible = gone;
      for (const h of halves) { h.hinge.visible = !gone; h.hinge.rotation.set(-0.12 * open, h.s * open * 1.05 + h.s * 0.012 * Math.sin(t * 9) * open, h.s * -0.16 * open); h.hinge.position.x = h.s * (0.19 + 0.03 * open); }
    },
    reset() { rim.visible = false; for (const h of halves) { h.hinge.visible = true; h.hinge.rotation.set(0, 0, 0); } },
  };
}

// Behind the mask: rows and rows of children's teeth, and light.
export function buildMaw({ patch, toothGeo, put, mergeGeometries, enamel }) {
  const group = new THREE.Group(); group.position.set(0, -0.01, 0); group.visible = false;
  const flesh = patch(new THREE.MeshStandardMaterial({ color: '#3a0c22', roughness: 0.3, emissive: '#8a1c3c', emissiveIntensity: 0.3, side: THREE.DoubleSide }), { rim: 0.4 });
  const pts = [[0.185, 0.1], [0.172, 0.06], [0.14, 0.0], [0.1, -0.06], [0.05, -0.1], [0.001, -0.115]].map(p => new THREE.Vector2(p[0], p[1]));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 36).rotateX(Math.PI / 2), flesh); bowl.scale.set(0.98, 1.3, 1); group.add(bowl);
  const rings = [[0.168, 0.105, 24, 0.085], [0.148, 0.062, 21, 0.078], [0.122, 0.018, 17, 0.07], [0.092, -0.03, 13, 0.062], [0.06, -0.07, 9, 0.05]].map(([r, z, n, l], k) => {
    const parts = []; for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.4, w = (l * 0.52) * (0.85 + 0.3 * Math.abs(Math.sin(i * 7.3 + k)));
      parts.push(put(toothGeo(l * (0.85 + 0.35 * Math.abs(Math.sin(i * 3.1 + k * 2))), w, i % 4 === 1 ? 0.85 : 0.12), new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z), new THREE.Euler(-0.62, 0, a - Math.PI / 2, 'ZYX')));
    }
    const m = new THREE.Mesh(mergeGeometries(parts), enamel); m.scale.set(0.98, 1.3, 1); group.add(m); return m;
  });
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), cg = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  cg.addColorStop(0, '#fff'); cg.addColorStop(0.22, '#9dd'); cg.addColorStop(0.5, '#244'); cg.addColorStop(1, '#000'); cx.fillStyle = cg; cx.fillRect(0, 0, 64, 64);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); core.position.z = -0.06; core.scale.y = 1.3; group.add(core);
  const base = new THREE.Color('#49e8c8');
  return {
    group,
    set(open, shatter, t, glow) {
      group.visible = open > 0.015 || shatter > 0;
      if (!group.visible) return;
      rings.forEach((m, k) => { m.rotation.z = (k % 2 ? 1 : -1) * t * (0.1 + 0.25 * glow); const b = 1 + 0.05 * Math.sin(t * 5 - k * 0.9) * (0.4 + glow); m.scale.set(0.98 * b, 1.3 * b, 1); });
      core.material.color.copy(base).multiplyScalar(0.9 + 0.3 * Math.sin(t * 3) + glow * 1.6 + open * 0.5); flesh.emissiveIntensity = 0.3 + glow * 1.1 + open * 0.3;
    },
    reset() { group.visible = false; },
  };
}
