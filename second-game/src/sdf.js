// Signed distance field -> smooth indexed mesh (naive surface nets), plus the noise and
// distance helpers the sculpted things in the game are made from.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

export const sdSphere = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
export function sdEllipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz;
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
export function sdCapsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - mix(ra, rb, t);
}
export function sdBox(x, y, z, cx, cy, cz, hx, hy, hz, r = 0) {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// value noise, -1..1
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); w = w * w * w * (w * (w * 6 - 15) + 10);
  const l = (a, b, t) => a + (b - a) * t;
  return 2 * l(
    l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w) - 1;
}
export function fbm3(x, y, z, oct = 4) {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; }
  return s;
}

const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
/**
 * f(x,y,z) -> distance (negative inside). min/max: [x,y,z] bounds that contain the surface. cell: size of a cell in metres.
 * opts.color(x,y,z,nx,ny,nz) -> [r,g,b] (linear) writes vertex colours. opts.ao: metres, darkens creases into the vertex colours.
 */
export function meshSDF(f, min, max, cell, opts = {}) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const sy = nx, sz = nx * ny, v = new Float32Array(nx * ny * nz);
  for (let k = 0, p = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[p++] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const id = new Int32Array(v.length).fill(-1), pos = [], ind = [], g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * sy + k * sz;
    let m = 0;
    for (let c = 0; c < 8; c++) { g[c] = v[o + (c & 1) + ((c >> 1) & 1) * sy + ((c >> 2) & 1) * sz]; if (g[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of EDGES) {
      if (((m >> a) & 1) === ((m >> b) & 1)) continue;
      const t = g[a] / (g[a] - g[b]);
      x += mix(a & 1, b & 1, t); y += mix((a >> 1) & 1, (b >> 1) & 1, t); z += mix((a >> 2) & 1, (b >> 2) & 1, t); n++;
    }
    id[o] = pos.length / 3;
    pos.push(min[0] + (i + x / n) * cell, min[1] + (j + y / n) * cell, min[2] + (k + z / n) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ind.push(a, c, b, a, d, c); else ind.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + j * sy + k * sz, s = v[o] < 0;
    if (s !== v[o + 1] < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !s);
    if (s !== v[o + sy] < 0) quad(id[o - 1 - sz], id[o - 1], id[o], id[o - sz], !s);
    if (s !== v[o + sz] < 0) quad(id[o - 1 - sy], id[o - sy], id[o], id[o - 1], !s);
  }
  const N = pos.length / 3, P = new Float32Array(pos), nor = new Float32Array(N * 3), e = cell * 0.35;
  const col = opts.color || opts.ao ? new Float32Array(N * 3) : null;
  for (let i = 0; i < N; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a, b, c, l;
    for (let pass = 0; pass < 2; pass++) {
      a = f(x + e, y, z) - f(x - e, y, z); b = f(x, y + e, z) - f(x, y - e, z); c = f(x, y, z + e) - f(x, y, z - e);
      l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
      if (!pass) { const d = clamp(f(x, y, z), -cell * 0.5, cell * 0.5); x -= a * d; y -= b * d; z -= c * d; }
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    nor[i * 3] = a; nor[i * 3 + 1] = b; nor[i * 3 + 2] = c;
    if (col) {
      let [r, gg, bb] = opts.color ? opts.color(x, y, z, a, b, c) : [1, 1, 1];
      if (opts.ao) {
        let o = 0;
        for (let q = 1; q <= 4; q++) { const h = opts.ao * q / 4; o += (h - f(x + a * h, y + b * h, z + c * h)) / h / 4; }
        o = clamp(1 - o * (opts.aoAmount ?? 1)); r *= o; gg *= o; bb *= o;
      }
      col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = bb;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(N > 65535 ? new THREE.BufferAttribute(new Uint32Array(ind), 1) : new THREE.BufferAttribute(new Uint16Array(ind), 1));
  return geo;
}
