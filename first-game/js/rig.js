// Bones without bones: hands and weapons are animated, arms and legs follow by reaching for them. Cloth hangs off the rest.
import * as THREE from 'three';
const V = THREE.Vector3;
export const v3 = (x = 0, y = 0, z = 0) => new V(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const turnTo = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
export const rnd = (a, b) => a + Math.random() * (b - a);

const _d = v3(), _p = v3(), _x = v3(), _y = v3(), _z = v3(), _m = new THREE.Matrix4();
export function ik(S, T, a, b, pole, E) { // reach from S to T with two bones, elbow towards pole. T is pulled in if it is too far
  _d.subVectors(T, S); let L = _d.length() || 0.001; _d.divideScalar(L); L = clamp(L, Math.abs(a - b) + 0.02, (a + b) * 0.997); T.copy(S).addScaledVector(_d, L);
  const c = (a * a + L * L - b * b) / (2 * a * L), pr = a * c, h = Math.sqrt(Math.max(0, a * a - pr * pr));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1); _p.normalize(); return E.copy(S).addScaledVector(_d, pr).addScaledVector(_p, h);
}
export function aim(o, from, to, pole) { // o's -Y points from -> to, its +Z leans to pole
  _y.subVectors(from, to).normalize(); _z.copy(pole).addScaledVector(_y, -pole.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z); _z.normalize(); _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z); o.quaternion.setFromRotationMatrix(_m); o.position.copy(from);
}
const EASE = { o: s => 1 - Math.pow(1 - s, 3), i: s => s * s * s, s: s => s * s * (2.2 - 1.2 * s), l: s => s, x: s => s < 0.5 ? 4 * s * s * s : 1 - Math.pow(-2 * s + 2, 3) / 2 };
const _a = v3(), _b = v3();
const slerpV = (a, b, t, out) => { const la = a.length() || 1e-4, lb = b.length() || 1e-4; _a.copy(a).divideScalar(la); _b.copy(b).divideScalar(lb); const d = clamp(_a.dot(_b), -1, 1), th = Math.acos(d); if (th < 0.02) return out.copy(a).lerp(b, t); const s = Math.sin(th) || 1e-4; return out.copy(_a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(_b, Math.sin(t * th) / s).multiplyScalar(lerp(la, lb, t)); };
export const SC = ['tw', 'ln', 'cr', 'hop', 'ro', 'jaw', 'wing', 'hd', 'two'];
export const newPose = () => ({ g: v3(-0.3, 1, 0.3), d: v3(0, 1, 0), lh: v3(0.3, 1, 0.2), tw: 0, ln: 0, cr: 0, hop: 0, ro: 0, jaw: 0, wing: 0, hd: 0, two: 0 });
// keys use (right, up, forward) and are turned into local space (x = left)
export const clip = (keys, pivotY) => keys.map(k => { const o = { t: k.t, e: k.e }; o.g = v3(-k.g[0], k.g[1] - pivotY, k.g[2]); o.d = v3(-k.d[0], k.d[1], k.d[2]).normalize(); o.lh = k.lh ? v3(-k.lh[0], k.lh[1] - pivotY, k.lh[2]) : null; for (const s of SC) o[s] = k[s] || 0; return o; });
export function sample(keys, t, pivotY, out) {
  let i = 0; while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], raw = b.t > a.t ? clamp((t - a.t) / (b.t - a.t)) : 1, s = b.e ? EASE[b.e](raw) : raw * raw * (3 - 2 * raw);
  slerpV(a.g, b.g, s, out.g); out.g.y += pivotY; slerpV(a.d, b.d, s, out.d); out.d.normalize();
  const la = a.lh || b.lh, lb = b.lh || a.lh; if (la) { out.lh.copy(la).lerp(lb, s); out.lh.y += pivotY; out.hasL = 1; } else out.hasL = 0;
  for (const k of SC) out[k] = lerp(a[k], b[k], s); return out;
}
export function blendPose(a, b, t, out) { out.g.copy(a.g).lerp(b.g, t); slerpV(a.d, b.d, t, out.d); out.d.normalize(); out.lh.copy(a.lh).lerp(b.lh, t); out.hasL = b.hasL; for (const k of SC) out[k] = lerp(a[k], b[k], t); return out; }
export const copyPose = (a, b) => { b.g.copy(a.g); b.d.copy(a.d); b.lh.copy(a.lh); b.hasL = a.hasL; for (const k of SC) b[k] = a[k]; return b; };

export class Cloth {
  constructor(cols, rows, wrap, init, mat, o = {}) {
    Object.assign(this, { cols, rows, wrap, grav: 9, dragK: 1.6, stiff: 4, floor: 0.03, top: 99 }, o); const n = cols * rows; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.links = []; this.pin = o.pin || (j => j === 0);
    const c = v3(); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { init(i, j, c); const k = (j * cols + i) * 3; this.p[k] = this.q[k] = c.x; this.p[k + 1] = this.q[k + 1] = c.y; this.p[k + 2] = this.q[k + 2] = c.z; }
    const L = (a, b, s) => { const d = Math.hypot(this.p[a * 3] - this.p[b * 3], this.p[a * 3 + 1] - this.p[b * 3 + 1], this.p[a * 3 + 2] - this.p[b * 3 + 2]); this.links.push([a, b, d, s]); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * cols + i, r = i + 1 < cols ? a + 1 : wrap ? j * cols : -1; if (j + 1 < rows) L(a, a + cols, 1); if (r >= 0) L(a, r, j === 0 ? 0 : 0.8); if (r >= 0 && j + 1 < rows) { L(a, r + cols, 0.35); L(r, a + cols, 0.35); } if (j + 2 < rows) L(a, a + cols * 2, 0.25); }
    const g = this.g = new THREE.BufferGeometry(), W = wrap ? cols + 1 : cols; this.W = W; this.vp = new Float32Array(W * rows * 3); g.setAttribute('position', new THREE.BufferAttribute(this.vp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(W * rows * 3), 3)); const uv = []; for (let j = 0; j < rows; j++) for (let i = 0; i < W; i++) uv.push(i / (W - 1), 1 - j / (rows - 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const I = []; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; I.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } g.setIndex(I);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.acc = 0;
  }
  shift(dx, dy, dz) { for (let i = 0; i < this.p.length; i += 3) { this.p[i] += dx; this.p[i + 1] += dy; this.p[i + 2] += dz; this.q[i] += dx; this.q[i + 1] += dy; this.q[i + 2] += dz; } }
  step(dt, pinAt, wind, cols) { // cols: colliders [x,y,z,r] spheres or [ax,ay,az,bx,by,bz,ra,rb] cones
    const h = Math.min(dt, 1 / 30), { p, q, cols: C, rows: R } = this, n = C * R, k = Math.exp(-this.dragK * h), c = v3();
    if (h > 0) for (let i = 0; i < n; i++) { const o = i * 3, w = 0.6 + 0.4 * Math.sin(shT * 3 + i * 1.7); for (let a = 0; a < 3; a++) { const x = p[o + a], vel = (x - q[o + a]) * k; q[o + a] = x; p[o + a] = x + clamp(vel, -0.35, 0.35) + ((a === 1 ? -this.grav : 0) + (a === 0 ? wind.x : a === 1 ? wind.y : wind.z) * w) * h * h; } }
    for (let it = 0; it < this.stiff; it++) {
      for (let j = 0; j < R; j++) if (this.pin(j)) for (let i = 0; i < C; i++) { pinAt(i, j, c); const o = (j * C + i) * 3; p[o] = c.x; p[o + 1] = c.y; p[o + 2] = c.z; } else break;
      for (const [a, b, d, s] of this.links) { if (!s) continue; const A = a * 3, B = b * 3, x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-5, f = (l - d) / l * 0.5 * s, pa = this.pin((a / C) | 0), pb = this.pin((b / C) | 0), fa = pa ? 0 : pb ? 2 * f : f, fb = pb ? 0 : pa ? 2 * f : f; p[A] += x * fa; p[A + 1] += y * fa; p[A + 2] += z * fa; p[B] -= x * fb; p[B + 1] -= y * fb; p[B + 2] -= z * fb; }
      for (let i = 0; i < n; i++) { const o = i * 3; for (const s of cols) { let cx, cy, cz, r; if (s.length === 4) [cx, cy, cz, r] = s; else { const ax = s[3] - s[0], ay = s[4] - s[1], az = s[5] - s[2], t = clamp(((p[o] - s[0]) * ax + (p[o + 1] - s[1]) * ay + (p[o + 2] - s[2]) * az) / (ax * ax + ay * ay + az * az)); cx = s[0] + ax * t; cy = s[1] + ay * t; cz = s[2] + az * t; r = lerp(s[6], s[7], t); } const x = p[o] - cx, y = p[o + 1] - cy, z = p[o + 2] - cz, l = Math.sqrt(x * x + y * y + z * z); if (l < r && l > 1e-5) { const f = r / l; p[o] = cx + x * f; p[o + 1] = cy + y * f; p[o + 2] = cz + z * f; } } if (p[o + 1] > this.top) p[o + 1] = this.top; if (p[o + 1] < this.floor) { p[o + 1] = this.floor; q[o] = lerp(q[o], p[o], 0.4); q[o + 2] = lerp(q[o + 2], p[o + 2], 0.4); } }
    }
    this.sync();
  }
  sync() { const { cols: C, rows: R, W } = this; for (let j = 0; j < R; j++) for (let i = 0; i < W; i++) { const o = (j * C + (i % C)) * 3, v = (j * W + i) * 3; this.vp[v] = this.p[o]; this.vp[v + 1] = this.p[o + 1]; this.vp[v + 2] = this.p[o + 2]; } this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals(); if (this.wrap) { const N = this.g.attributes.normal; for (let j = 0; j < R; j++) { const a = j * W, b = a + W - 1, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } } }
}
let shT = 0; export const clothTime = t => { shT = t; };
