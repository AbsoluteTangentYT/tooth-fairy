// Geometry tools: lofted tubes, teeth, and a builder that merges many small parts into one skinned mesh.
import * as THREE from 'three';

const catmull = (a, b, c, d, t) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
};

// keys: arrays of equal length. t runs 0..1 over all of them.
export function sampleKeys(keys, t, out = []) {
  const n = keys.length - 1, f = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(f), n - 1), u = f - i;
  const a = keys[Math.max(i - 1, 0)], b = keys[i], c = keys[i + 1], d = keys[Math.min(i + 2, n)];
  for (let k = 0; k < b.length; k++) out[k] = catmull(a[k], b[k], c[k], d[k], u);
  return out;
}

// A grid of points (cols x rows) from fn(u, v, out) with smooth normals and uv. wrapU closes it into a tube.
export function gridGeometry(cols, rows, fn, { wrapU = false, uvScale = [1, 1], flip = false } = {}) {
  const nx = cols + 1, ny = rows + 1;
  const pos = new Float32Array(nx * ny * 3), nor = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
  const p = new THREE.Vector3();
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = wrapU && i === cols ? 0 : i / cols, k = j * nx + i;
    fn(u, j / rows, p);
    pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
    uv[k * 2] = (i / cols) * uvScale[0]; uv[k * 2 + 1] = (j / rows) * uvScale[1];
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  const at = (i, j, v) => v.fromArray(pos, (j * nx + i) * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const il = wrapU ? (i - 1 + cols) % cols : Math.max(i - 1, 0), ir = wrapU ? (i + 1) % cols : Math.min(i + 1, cols);
    at(ir, j, a).sub(at(il, j, q));
    if (a.lengthSq() < 1e-12) { // pole: borrow the direction of the neighbouring ring
      const jj = j === 0 ? 1 : j - 1;
      at(ir, jj, a).sub(at(il, jj, q));
    }
    at(i, Math.min(j + 1, rows), b).sub(at(i, Math.max(j - 1, 0), q));
    c.crossVectors(b, a);
    if (flip) c.negate();
    if (c.lengthSq() < 1e-16) c.set(0, 1, 0);
    c.normalize().toArray(nor, (j * nx + i) * 3);
  }
  const idx = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * nx + i;
    if (flip) idx.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
    else idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Tube along Y. keys: [y, rx, rz, cx, cz], listed from top to bottom. mod(theta, v, p) may push points around.
export function loft(keys, { seg = 18, rows = 24, mod = null, pow = 1 } = {}) {
  const k = keys.map((r) => [r[0], r[1], r[2] ?? r[1], r[3] ?? 0, r[4] ?? 0]);
  const s = [];
  const len = Math.abs(k[k.length - 1][0] - k[0][0]);
  const rad = Math.max(...k.map((r) => r[1]));
  return gridGeometry(seg, rows, (u, v, p) => {
    sampleKeys(k, v, s);
    const th = u * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
    const cx = Math.sign(c) * Math.abs(c) ** pow, sz = Math.sign(sn) * Math.abs(sn) ** pow;
    p.set(s[3] + Math.max(s[1], 0) * cx, s[0], s[4] + Math.max(s[2], 0) * sz);
    if (mod) mod(th, v, p);
  }, { wrapU: true, uvScale: [Math.max(rad * 6.28, 0.1), len], flip: k[0][0] > k[k.length - 1][0] });
}

export const ball = (r, seg = 16) => loft(
  Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * r, Math.sin((i / 8) * Math.PI) * r]),
  { seg, rows: Math.round(seg * 0.75) });

// Tube that follows points (Vector3 list) with radius r(t).
export function pipe(points, r, { seg = 8, rows = 24, closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const frames = curve.computeFrenetFrames(rows, closed);
  const radius = typeof r === 'function' ? r : () => r;
  const len = curve.getLength(), c = new THREE.Vector3();
  return gridGeometry(seg, rows, (u, v, p) => {
    const j = Math.round(v * rows), th = u * Math.PI * 2, rr = radius(v);
    curve.getPointAt(v, c);
    p.copy(c).addScaledVector(frames.normals[j], Math.cos(th) * rr).addScaledVector(frames.binormals[j], Math.sin(th) * rr);
  }, { wrapU: true, uvScale: [0.2, len], flip: true });
}

// One human tooth, crown up (+Y), about 1 unit tall. kind: 'incisor' | 'canine' | 'molar'
export function toothGeometry(kind = 'incisor', { seg = 12, rows = 14, root = 1 } = {}) {
  const shape = {
    incisor: [[0.5, 0], [0.485, 0.19, 0.05], [0.4, 0.235, 0.075], [0.2, 0.225, 0.13], [0.02, 0.17, 0.15],
      [-0.08, 0.15, 0.135], [-0.3 * root, 0.1, 0.1], [-0.5 * root, 0.035, 0.035], [-0.52 * root, 0]],
    canine: [[0.56, 0], [0.5, 0.05, 0.045], [0.36, 0.135, 0.11], [0.16, 0.18, 0.16], [0.0, 0.15, 0.15],
      [-0.1, 0.13, 0.13], [-0.34 * root, 0.09, 0.09], [-0.56 * root, 0.03, 0.03], [-0.58 * root, 0]],
    molar: [[0.36, 0], [0.37, 0.15, 0.14], [0.36, 0.255, 0.24], [0.2, 0.31, 0.29], [0.02, 0.25, 0.235],
      [-0.06, 0.23, 0.215], [-0.24 * root, 0.21, 0.17], [-0.42 * root, 0.16, 0.1], [-0.48 * root, 0]],
  }[kind];
  return loft(shape, {
    seg, rows,
    mod: kind === 'molar' ? (th, v, p) => {
      const r = Math.hypot(p.x, p.z);
      if (p.y > 0.24) p.y += 0.05 * Math.cos(th * 4) * Math.min(r * 5, 1) - 0.05 * (1 - Math.min(r * 4.5, 1));
      if (p.y < -0.1) p.x += Math.sign(p.x) * 0.06 * Math.min(1, (-0.1 - p.y) * 4);
    } : null,
  });
}

// Collects geometries given in the space of a joint, ends up as one SkinnedMesh.
export class SkinBuilder {
  constructor(rig) {
    this.rig = rig;
    this.parts = [];
    this.count = 0;
  }

  // color: hex, or fn(x, y, z, out Color) in joint space.
  // blend: fn(y, x, z) in root space -> [joint, weight, joint, weight]; without joint the geometry is already in root space.
  add(geo, joint, { color = 0xffffff, at = null, rot = null, scale = 1, blend = null } = {}) {
    const g = geo.clone(), pos = g.attributes.position, n = pos.count;
    if (at || rot || scale !== 1) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(...(at || [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))),
        Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale));
      g.applyMatrix4(m);
      if (m.determinant() < 0) flipWinding(g);
    }
    const col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      if (typeof color === 'function') { c.set(0xffffff); color(pos.getX(i), pos.getY(i), pos.getZ(i), c); } else c.set(color);
      c.toArray(col, i * 3);
    }
    if (joint) g.applyMatrix4(this.rig.rest.get(joint));
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      if (blend) {
        const b = blend(pos.getY(i), pos.getX(i), pos.getZ(i));
        for (let k = 0; k * 2 < b.length; k++) { si[i * 4 + k] = this.rig.index.get(b[k * 2]); sw[i * 4 + k] = b[k * 2 + 1]; }
      } else { si[i * 4] = this.rig.index.get(joint); sw[i * 4] = 1; }
    }
    this.parts.push({ g, col, si, sw, base: this.count });
    this.count += n;
    return this;
  }

  build(material, { shadow = true } = {}) {
    const N = this.count;
    const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), uv = new Float32Array(N * 2), col = new Float32Array(N * 3);
    const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), idx = [];
    for (const p of this.parts) {
      pos.set(p.g.attributes.position.array, p.base * 3);
      nor.set(p.g.attributes.normal.array, p.base * 3);
      uv.set(p.g.attributes.uv.array, p.base * 2);
      col.set(p.col, p.base * 3);
      si.set(p.si, p.base * 4);
      sw.set(p.sw, p.base * 4);
      const ix = p.g.index.array;
      for (let i = 0; i < ix.length; i++) idx.push(ix[i] + p.base);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(idx);
    const mesh = new THREE.SkinnedMesh(g, material);
    this.rig.bind(mesh);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function flipWinding(g) {
  const a = g.index.array;
  for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
}

// Gives the rig its rest matrices, bone indices and the shared skeleton.
export function prepareSkin(rig) {
  rig.root.updateMatrixWorld(true);
  const bones = [];
  rig.root.traverse((o) => { if (o.isBone) bones.push(o); });
  rig.rest = new Map(bones.map((b) => [b.name, b.matrixWorld.clone()]));
  rig.index = new Map(bones.map((b, i) => [b.name, i]));
  rig.skeleton = new THREE.Skeleton(bones);
  rig.bind = (mesh) => {
    mesh.bind(rig.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
  };
  return rig;
}
