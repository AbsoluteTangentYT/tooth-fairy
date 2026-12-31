// Her head: the porcelain mask that breaks into shards, the maw behind it, eyes, antennae, and the halo of teeth.
import * as THREE from 'three';
import { gridGeometry, loft, pipe, toothGeometry } from './shape.js';
import { mulberry } from '../../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const bump = (x, y, sx, sy) => Math.exp(-((x / sx) ** 2) - (y / sy) ** 2);
const sm = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const WHITE = new THREE.Color(1, 1, 1);
const FACE = { w: 0.315, h: 0.45, y: 0.36, z: 0.0, depth: 0.3 };

// The open eye in face space, inner corner, height of the lid, outer corner, lower lid (quadratic curves, for x > 0).
// Paint, lids, lashes and the hole all follow it.
export const EYE = { inner: [0.118, 0.04], up: [0.27, 0.385], outer: [0.65, 0.235], low: [0.45, -0.05] };
const almond = (t, grow = 0) => { // 0..1 the upper lid outwards, 1..2 back along the lower one
  const low = t > 1, k = low ? 2 - t : t, c = low ? EYE.low : EYE.up, q = (i) => EYE.inner[i] * (1 - k) ** 2 + 2 * c[i] * k * (1 - k) + EYE.outer[i] * k * k;
  const x = q(0), y = q(1), dx = x - 0.38, dy = (y - 0.15) * 1.7, l = Math.hypot(dx, dy) || 1;
  return [x + (dx / l) * grow, y + (dy / l) * grow];
};

// Height of the face at fx, fy in -1..1: an egg with a doll's features pressed into it.
export function faceZ(x, y) {
  const a = Math.abs(x), r2 = Math.min(x * x + y * y, 1);
  let z = FACE.depth * Math.pow(1 - r2 ** 1.35, 0.5);
  z += 0.018 * bump(a - 0.35, y - 0.44, 0.26, 0.085);
  z -= 0.052 * bump(a - 0.32, y - 0.18, 0.21, 0.15);
  z += 0.03 * bump(a - 0.37, y - 0.15, 0.19, 0.13);
  const ridge = sm(0.5, 0.2, y) * sm(-0.285, -0.175, y);
  z += (0.026 + 0.046 * sm(0.34, -0.16, y)) * Math.exp(-((x / (0.052 + 0.026 * sm(0.2, -0.2, y))) ** 2)) * ridge;
  z += 0.02 * bump(x, y + 0.165, 0.058, 0.055) + 0.017 * bump(a - 0.088, y + 0.2, 0.038, 0.04);
  z += 0.026 * bump(a - 0.52, y + 0.07, 0.2, 0.13) - 0.013 * bump(a - 0.5, y + 0.43, 0.15, 0.16);
  z += 0.018 * bump(x, y + 0.47, 0.2, 0.15) - 0.007 * bump(x, y + 0.33, 0.028, 0.06);
  z += 0.022 * bump(a - 0.045, y + 0.425, 0.08, 0.036) + 0.03 * bump(x, y + 0.525, 0.09, 0.044) - 0.02 * bump(x, y + 0.472, 0.16, 0.014);
  z -= 0.012 * bump(a - 0.2, y + 0.465, 0.035, 0.045) + 0.015 * bump(x, y + 0.63, 0.11, 0.045);
  z += 0.036 * bump(x, y + 0.8, 0.14, 0.11);
  return z;
}
const facePoint = (x, y, out) => {
  const narrow = 1 - 0.35 * sm(-0.05, -1, y) + 0.03 * sm(0, 0.8, y);
  return out.set(x * FACE.w * narrow, FACE.y + y * FACE.h, FACE.z + faceZ(x, y));
};

const SHARDS = 17;

export class Head {
  constructor(rig, mats, scene) {
    this.rig = rig; this.mats = mats;
    this.rnd = mulberry(77);
    this.maw = 0; this.mawGoal = 0; this.shown = 1;
    this.group = new THREE.Group();
    rig.joints.head.add(this.group);
    this.loose = new THREE.Group(); // shards live in the world once they fly
    this.buildMask();
    this.buildMaw();
    this.buildEyes();
    this.buildAntennae();
    this.buildHalo();
    this.buildCap();
  }

  // Every shard owns a few cells beyond its border; the shader cuts it along the exact line (materials.js, mask).
  buildMask() {
    const seeds = [[0.42, 0.62], [0.5, 0.16], [0.14, 0.33], [0.66, -0.2]].map(([x, y]) => ({ x, y, keep: y > 0 }));
    while (seeds.length < SHARDS) {
      const x = this.rnd() * 1.9 - 0.95, y = this.rnd() * 1.9 - 0.95;
      if (x * x + y * y < 0.95 && seeds.every((s) => Math.hypot(s.x - x, s.y - y) > 0.33)) seeds.push({ x, y, keep: false });
      else if (this.rnd() < 0.002) seeds.push({ x, y, keep: false });
    }
    const n = 64, p = V(0, 0, 0);
    const pos = [], uv = [], nor = [], si = [], sw = [], idx = [], shard = [], a = V(0, 0, 0), b = V(0, 0, 0);
    const map = (u, v) => { const x = u * 2 - 1, y = v * 2 - 1; return [x * Math.sqrt(1 - y * y / 2), y * Math.sqrt(1 - x * x / 2)]; };
    const seen = new Map();
    const vertex = (i, j, s) => {
      const key = (j * (n + 1) + i) * 64 + s;
      if (seen.has(key)) return seen.get(key);
      const [x, y] = map(i / n, j / n);
      facePoint(x, y, p); pos.push(p.x, p.y, p.z);
      const e = 0.012;
      facePoint(Math.min(x + e, 1), y, a); facePoint(Math.max(x - e, -1), y, b); const dx = a.clone().sub(b);
      facePoint(x, Math.min(y + e, 1), a); facePoint(x, Math.max(y - e, -1), b); const dy = a.clone().sub(b);
      dx.cross(dy).normalize(); nor.push(dx.x, dx.y, dx.z);
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
      si.push(s, 0, 0, 0); sw.push(1, 0, 0, 0); shard.push(s);
      seen.set(key, pos.length / 3 - 1);
      return pos.length / 3 - 1;
    };
    const count = new Array(SHARDS).fill(0), mid = seeds.map(() => V(0, 0, 0));
    const near = (i, j) => {
      const [x, y] = map((i + 0.5) / n, (j + 0.5) / n), w = Math.sin(x * 19 + y * 7) * 0.03 + Math.sin(y * 23 - x * 5) * 0.03;
      const d = seeds.map((s) => Math.hypot(s.x - x + w, s.y - y - w)), min = Math.min(...d);
      return d.flatMap((q, k) => (q - min < 0.1 ? [k] : []));
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const s of near(i, j)) {
      const q = [vertex(i, j, s), vertex(i + 1, j, s), vertex(i, j + 1, s), vertex(i + 1, j + 1, s)];
      idx.push(q[0], q[1], q[2], q[1], q[3], q[2]);
      mid[s].x += pos[q[0] * 3]; mid[s].y += pos[q[0] * 3 + 1]; mid[s].z += pos[q[0] * 3 + 2]; count[s]++;
    }
    // which shard a point of the face belongs to, as the shader sees it
    const owner = (x, y) => {
      const w = Math.sin(x * 19 + y * 7) * 0.03 + Math.sin(y * 23 - x * 5) * 0.03, d = seeds.map((s) => Math.hypot(s.x - x + w, s.y - y - w));
      return d.indexOf(Math.min(...d));
    };
    const put = (q, m, x, y, s) => { pos.push(q.x, q.y, q.z); nor.push(m.x, m.y, m.z); uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5); si.push(Math.floor(s + 0.01), 0, 0, 0); sw.push(1, 0, 0, 0); shard.push(s); return pos.length / 3 - 1; };
    // the shards she keeps are as thick as real bisque: the same shape again, a little further in each time
    const face = idx.length, inside = new Map();
    for (let l = 1; l <= 3; l++) for (let i = 0; i < face; i++) {
      const o = idx[i], s = shard[o], key = o * 8 + l;
      if (!seeds[s].keep) continue;
      if (!inside.has(key)) {
        a.fromArray(nor, o * 3); p.fromArray(pos, o * 3).addScaledVector(a, -0.007 * l);
        inside.set(key, put(p, a, uv[o * 2] * 2 - 1, uv[o * 2 + 1] * 2 - 1, s + l * 0.1));
      }
      idx.push(inside.get(key));
    }
    // lids: a rolled lacquer rim round each eye that goes back into the mask, and lashes that stand out from it
    const rim = [[0.034, -0.004], [0.022, 0.007], [0.006, 0.011], [-0.006, 0.004], [-0.004, -0.014], [-0.055, -0.052]], N = 44;
    for (const side of [1, -1]) {
      const at = (i, j, out) => { const [x, y] = almond((((i + N) % N) / N) * 2, rim[j][0]); facePoint(side * x, y, out); out.z += rim[j][1] * (i < N / 2 ? 1.25 : 0.8); return out; };
      const corner = (i, j) => {
        at(i + 1, j, a); at(i - 1, j, b); const du = a.clone().sub(b);
        at(i, Math.min(j + 1, 5), a); at(i, Math.max(j - 1, 0), b);
        const m = du.cross(a.clone().sub(b)).normalize().multiplyScalar(-side);
        return [at(i, j, V(0, 0, 0)), m];
      };
      for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) {
        const [x, y] = almond(((i + 0.5) / N) * 2, 0.02), s = owner(side * x, y);
        const k = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([e, f]) => put(...corner(e, f), side * x, y, s));
        if (side > 0) idx.push(k[0], k[2], k[1], k[1], k[2], k[3]); else idx.push(k[0], k[1], k[2], k[1], k[3], k[2]);
      }
      for (let i = 0; i < 24; i++) {
        const low = i > 15, t = low ? 1.12 + ((i - 16) / 7) * 0.5 : 0.2 + (i / 15) * 0.8, f = low ? 2 - t : t;
        const [x, y] = almond(t, 0.012), [ux, uy] = almond(t, 0.02), s = owner(side * ux, uy), len = (low ? 0.02 : 0.03 + 0.04 * f * f) * (0.85 + 0.3 * this.rnd());
        facePoint(side * x, y, a); a.z += 0.006;
        const dir = V(side * (low ? 0.35 : -0.25 + f * 1.5), low ? -0.75 : 0.32, low ? 0.5 : 0.8).normalize(), lift = low ? -0.3 : 0.6, w = low ? 0.0016 : 0.0027, m = V(side * 0.3, 0.5, 0.8).normalize();
        let last = null;
        for (let j = 0; j <= 4; j++) {
          const h = j / 4, r = w * (1 - h * 0.92);
          p.copy(a).addScaledVector(dir, len * h); p.y += len * lift * h * h * 0.6;
          const e = [-1, 1].map((d) => put(V(p.x + d * r, p.y - d * r * 0.4 * side, p.z), m, side * ux, uy, s));
          if (last) idx.push(last[0], last[1], e[0], last[1], e[1], e[0]);
          last = e;
        }
      }
    }
    seeds.forEach((s, k) => this.mats.maskUniforms.uSeeds.value[k].set(s.x, s.y));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setAttribute('shard', new THREE.Float32BufferAttribute(shard, 1));
    g.setIndex(idx);
    this.shards = seeds.map((s, k) => {
      const bone = new THREE.Bone();
      bone.position.copy(mid[k].multiplyScalar(1 / Math.max(count[k], 1)));
      this.group.add(bone);
      return { bone, home: bone.position.clone(), keep: s.keep, vel: V(0, 0, 0), spin: V(0, 0, 0), free: false, rest: false };
    });
    // bind in head space: the mesh lives in the world, bones carry it
    this.group.updateWorldMatrix(true, true);
    const inv = this.shards.map((s) => new THREE.Matrix4().makeTranslation(-s.home.x, -s.home.y, -s.home.z));
    this.mask = new THREE.SkinnedMesh(g, this.mats.mask);
    this.mask.bind(new THREE.Skeleton(this.shards.map((s) => s.bone), inv), new THREE.Matrix4());
    this.mask.bindMode = THREE.DetachedBindMode;
    this.mask.frustumCulled = false; this.mask.castShadow = true;
    this.mask.matrixAutoUpdate = false;
  }

  // The throat: u goes round, v from the outer cheek over the lip and down the funnel, k = how far open.
  mawPoint(u, v, k, out) {
    const th = u * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const rows = [[0, 0.3, 0.4, -0.05], [0.16, 0.3, 0.39, 0.1], [0.3, 0.235, 0.325, 0.215], [0.4, 0.19, 0.27, 0.215], [0.55, 0.15, 0.21, 0.12], [0.75, 0.1, 0.14, 0.0], [1, 0, 0, -0.14]];
    let i = 1;
    while (i < rows.length - 1 && v > rows[i][0]) i++;
    const A = rows[i - 1], B = rows[i], t = sm(0, 1, (v - A[0]) / (B[0] - A[0]));
    const inner = sm(0.12, 0.45, v);
    const open = 1 + inner * (-0.42 + 0.76 * k), rx = (A[1] + (B[1] - A[1]) * t) * open, ry = (A[2] + (B[2] - A[2]) * t) * (1 + inner * (-0.3 + 0.6 * k));
    let z = A[3] + (B[3] - A[3]) * t;
    const low = Math.max(0, -s);
    const wrinkle = 1 + 0.035 * Math.sin(th * 13 + v * 6) * sm(0.05, 0.3, v) * (1 - sm(0.6, 1, v));
    let y = 0.33 + s * ry * wrinkle - low * k * (0.3 * (1 - v * 0.35)) * sm(-0.1, 0.35, v + 0.2);
    z += low * k * 0.1 * (1 - v);
    y -= 0.015;
    z += (Math.max(z, 0.12) - z) * sm(0.14, 0.02, y); // stay in front of the neck
    return out.set(c * rx * wrinkle, y, z);
  }

  buildMaw() {
    // rows of teeth down the throat, every kind she ever took
    this.teeth = ['incisor', 'canine', 'molar'].map((kind) => ({ kind, at: [] }));
    const gums = [];
    for (const [v, count, size] of [[0.32, 21, 0.225], [0.42, 21, 0.155], [0.52, 19, 0.13], [0.62, 16, 0.1], [0.71, 11, 0.08]]) for (let i = 0; i < count; i++) {
      // each ring is set like a real jaw: incisors in the middle, canines beside them, molars at the sides
      const u = (i + this.rnd() * 0.25 + v * 7) / count, side = 1 - Math.abs(Math.sin(u * Math.PI * 2)), stray = this.rnd(), front = v < 0.37;
      const kind = stray < (front ? 0.07 : 0.12) ? Math.floor(this.rnd() * 3) : side < 0.1 ? 0 : side < 0.34 ? 1 : 2;
      const t = { u, v: v + (this.rnd() - 0.5) * 0.02, size: size * (kind === 2 ? 0.7 : 1) * (0.85 + this.rnd() * 0.3), tall: kind === 1 ? (front ? 1.55 : 1.35) : kind ? 1.12 : 1.22, lean: (this.rnd() - 0.5) * 0.36, roll: (this.rnd() - 0.5) * 0.4, front };
      this.teeth[kind].at.push(t); gums.push({ ...t, wide: 0.6 / count });
    }
    // the gum swells into a cuff round the neck of every tooth and sinks between two of them
    const swell = (u, v) => {
      let k = 0;
      for (const g of gums) {
        const dv = (v - g.v + 0.012) / 0.034; if (dv > 2.5 || dv < -2.5) continue;
        const du = (((u - g.u) % 1 + 1.5) % 1 - 0.5) / g.wide; if (du > 2.5 || du < -2.5) continue;
        k = Math.max(k, Math.exp(-du * du - dv * dv) * g.size);
      }
      return k;
    };
    const cols = 88, rows = 44, cuff = new Float32Array((cols + 1) * (rows + 1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) cuff[j * (cols + 1) + i] = swell((i % cols) / cols, j / rows);
    const make = (k) => gridGeometry(cols, rows, (u, v, p) => {
      this.mawPoint(u, v, k, p);
      const c = cuff[Math.round(v * rows) * (cols + 1) + Math.round(u * cols)], x = -p.x, y = 0.3 - k * 0.14 - p.y, l = Math.hypot(x, y) || 1;
      p.x += (x / l) * c * 0.3; p.y += (y / l) * c * 0.3; p.z += c * 0.3;
    }, { wrapU: true, uvScale: [3, 1.4], flip: true });
    const closed = make(0), open = make(1), n = closed.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // wine on the lip, paler where a tooth stretches the gum, black down the throat
      const v = closed.attributes.uv.getY(i) / 1.4, k = 1 - 0.995 * sm(0.36, 0.7, v), c = Math.min(1, cuff[i] / 0.13);
      col.set([k * (0.5 + c * 1.05), k * (0.42 + c * 1.25), k * (0.5 + c * 1.15)], i * 3);
    }
    closed.setAttribute('color', new THREE.BufferAttribute(col, 3));
    closed.morphAttributes.position = [open.attributes.position];
    closed.morphAttributes.normal = [open.attributes.normal];
    this.flesh = new THREE.Mesh(closed, this.mats.flesh);
    this.flesh.morphTargetInfluences = [0];
    // stays in the scene, only tiny, while the mask is whole: nothing to compile when it bursts
    this.inner = new THREE.Group();
    this.inner.position.set(0, FACE.y, 0); this.inner.scale.setScalar(1e-4);
    this.throat = new THREE.Group(); this.throat.position.set(0, -FACE.y, 0);
    this.inner.add(this.throat);
    this.throat.add(this.flesh);
    this.group.add(this.inner);
    for (const t of this.teeth) {
      const g = toothGeometry(t.kind, { seg: 10, rows: 10, root: 0.35 }), at = g.attributes.position;
      if (t.kind === 'canine') for (let i = 0; i < at.count; i++) { const y = Math.max(0, at.getY(i)); at.setZ(i, at.getZ(i) - y * y * 0.55); } // hooked, back towards the throat
      t.mesh = new THREE.InstancedMesh(g, this.mats.enamel, t.at.length);
      t.mesh.frustumCulled = false;
      const c = new THREE.Color();
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from(t.at, () => 1 + this.rnd()), 1));
      // the first row catches the light, every row behind it stands deeper in the dark
      t.at.forEach((a, i) => { const y = this.rnd(), d = a.front ? 1 : 0.62 * (1 - sm(0.36, 0.76, a.v)) + 0.04; t.mesh.setColorAt(i, c.setRGB(d, d * (0.97 - y * 0.08), d * (0.92 - y * 0.18))); });
      this.throat.add(t.mesh);
    }
    // spit between the upper and the lower row; it tears when she opens wide and is back when she has closed
    const thread = new THREE.CylinderGeometry(1, 1, 1, 6, 14, true), at = thread.attributes.position;
    for (let i = 0; i < at.count; i++) { const y = at.getY(i), r = 0.22 + 0.78 * (y * 2) ** 4 + 0.5 * Math.exp(-(((y + 0.18) / 0.05) ** 2)); at.setX(i, at.getX(i) * r); at.setZ(i, at.getZ(i) * r); }
    this.spit = new THREE.InstancedMesh(thread, this.mats.spit, 8);
    this.spit.frustumCulled = false;
    const first = this.teeth.flatMap((t) => t.at).filter((a) => a.front), up = first.filter((a) => Math.sin(a.u * Math.PI * 2) > 0.45), low = first.filter((a) => Math.sin(a.u * Math.PI * 2) < -0.3);
    this.threads = Array.from({ length: 8 }, (_, i) => ({ a: up[Math.floor(this.rnd() * up.length)], b: low[Math.floor(this.rnd() * low.length)], limit: i < 4 ? 2 : 0.55 + this.rnd() * 0.4, k: 0 }));
    this.throat.add(this.spit);
    this.poseTeeth(0, 0);
  }

  // Teeth out of her own mouth, the ones next to `at` (world) first. Returns where the last one stood.
  lose(n, at) {
    const p = V(0, 0, 0), q = V(0, 0, 0), all = this.teeth.flatMap((t) => t.at), front = all.filter((a) => a.v < 0.37);
    this.throat.updateWorldMatrix(true, false);
    const want = this.throat.worldToLocal(at.clone());
    let left = Math.min(n, 13 - front.filter((a) => a.out).length), last = null;
    while (left-- > 0) {
      let best = null, d = 1e9;
      for (const a of front) {
        if (a.out) continue;
        this.mawPoint(a.u, a.v, this.maw, p);
        const l = Math.hypot(p.x - want.x, p.y - want.y);
        if (l < d) { d = l; best = a; q.copy(p); }
      }
      // and the one behind it, so that the gap is dark
      for (const a of all) if (a === best || (a.v > 0.37 && a.v < 0.47 && Math.abs(((a.u - best.u + 1.5) % 1) - 0.5) < 0.022)) a.out = true;
      last = q;
    }
    return last && this.throat.localToWorld(last);
  }

  poseTeeth(k, time) {
    const { p, q, up, side, out, m } = this.tmp || (this.tmp = { p: V(0, 0, 0), q: V(0, 0, 0), up: V(0, 0, 0), side: V(0, 0, 0), out: V(0, 0, 0), m: new THREE.Matrix4() });
    for (const t of this.teeth) {
      t.at.forEach((a, i) => {
        this.mawPoint(a.u, a.v, k, p); this.mawPoint(a.u + 0.01, a.v, k, q);
        side.subVectors(q, p).normalize(); out.set(0, 0, 1);
        up.set(-p.x, 0.3 - k * 0.14 - p.y, 0).normalize(); // towards the middle of the mouth, and out at you
        // a swallow runs down through the rows, and none of them ever stands quite still
        up.z = (a.front ? 0.42 + 0.2 * k : 0.62 - a.v * 0.5) + (a.front ? 0.05 : 0.24) * Math.sin(time * 4.2 - a.v * 24) * (0.3 + 0.7 * k) + 0.05 * Math.sin(time * 3 + i * 1.7) * k;
        up.addScaledVector(side, a.lean).normalize();
        side.crossVectors(up, out).normalize().applyAxisAngle(up, a.roll); out.crossVectors(side, up).normalize();
        m.makeBasis(side, up, out);
        const eye = Math.hypot(p.x + up.x * 0.06 - 0.112, p.y + up.y * 0.06 - 0.416); // none in front of the eye she keeps
        const s = (a.out ? 0.01 : a.size) * (1 + 0.28 * k) * (0.05 + 0.95 * sm(0.07, 0.13, eye));
        m.scale(q.set(s, s * a.tall, s));
        m.setPosition(p.addScaledVector(up, a.size * 0.08));
        if (a.front) (a.tip ??= V(0, 0, 0)).copy(p).addScaledVector(up, s * a.tall * 0.42);
        t.mesh.setMatrixAt(i, m);
      });
      t.mesh.instanceMatrix.needsUpdate = true;
    }
    this.threads.forEach((h, i) => {
      if (k > h.limit || h.a.out || h.b.out) h.torn = true; else if (k < 0.2) h.torn = false;
      h.k += ((h.torn ? 0 : 1) - h.k) * 0.2;
      up.subVectors(h.a.tip, h.b.tip); const l = up.length() || 1e-3; up.multiplyScalar(1 / l);
      side.set(0, 0, 1).cross(up).normalize(); out.crossVectors(side, up);
      p.addVectors(h.a.tip, h.b.tip).multiplyScalar(0.5); p.x += Math.sin(time * 2.1 + i * 2) * 0.004;
      m.makeBasis(side, up, out).scale(q.set(0.0065 * h.k + 1e-5, l * (0.02 + 0.98 * h.k), 0.0065 * h.k + 1e-5)).setPosition(p);
      this.spit.setMatrixAt(i, m);
    });
    this.spit.instanceMatrix.needsUpdate = true;
  }

  buildEyes() {
    this.eyes = [1, -1].map((s) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), this.mats.eye);
      m.position.set(s * 0.12, FACE.y + 0.15 * FACE.h, 0.162);
      m.rotation.y = s * 0.26; m.scale.set(0.112, 0.104, 0.075);
      this.group.add(m);
      return m;
    });
  }

  // Moth's feathers: each stem carries two combs of soft barbs that curl towards the tip and hang back a little.
  buildAntennae() {
    this.antennae = [1, -1].map((s) => {
      const pts = [V(0, 0, 0), V(s * 0.1, 0.24, 0.05), V(s * 0.34, 0.5, 0.06), V(s * 0.66, 0.62, -0.04), V(s * 0.98, 0.56, -0.2)];
      const curve = new THREE.CatmullRomCurve3(pts), stem = pipe(pts, (t) => 0.019 * (1 - t * 0.8), { seg: 7, rows: 26 });
      const pos = [...stem.attributes.position.array], nor = [...stem.attributes.normal.array], uv = [...stem.attributes.uv.array], idx = [...stem.index.array];
      const col = pos.map(() => 0.42), n = 66, R = 4;
      const c = V(0, 0, 0), t = V(0, 0, 0), side = V(0, 0, 0), z = V(0, 0, 1), p = V(0, 0, 0);
      for (let i = 0; i < n; i++) {
        const f = 0.1 + 0.895 * (i / (n - 1));
        curve.getPointAt(f, c); curve.getTangentAt(f, t);
        for (const d of [1, -1]) {
          side.crossVectors(t, z).normalize().multiplyScalar(d);
          const l = (0.035 + 0.215 * Math.sin(Math.PI * Math.min(1, (f - 0.06) / 0.94) ** 0.62) ** 0.8) * (0.92 + 0.16 * ((i * 7) % 5) / 5), k = pos.length / 3;
          for (let j = 0; j <= R; j++) {
            const g = j / R, w = 0.0085 * (1 - g ** 3) + 0.0012, tone = 0.55 + 0.75 * sm(0, 0.5, g) - 0.35 * sm(0.72, 1, g);
            p.copy(c).addScaledVector(side, l * g * (1 - 0.16 * g)).addScaledVector(t, l * (0.28 * g + 0.5 * g * g)); p.z -= l * (0.12 * g + 0.4 * g * g);
            for (const e of [-1, 1]) { pos.push(p.x + t.x * w * e, p.y + t.y * w * e, p.z + 0.004 * e); nor.push(side.x * 0.35 * g, 0.35 + side.y * 0.35 * g, 0.85); uv.push(g, f); col.push(tone, tone, tone); }
            if (j < R) { const m = k + j * 2; idx.push(m, m + 1, m + 2, m + 1, m + 3, m + 2); }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, this.mats.feeler);
      m.position.set(s * 0.09, FACE.y + 0.4, 0.13);
      m.castShadow = true;
      this.group.add(m);
      return m;
    });
    this.lean = { x: 0, z: 0, vx: 0, vz: 0, at: V(0, 0, 0), to: V(0, 0, 0), q: new THREE.Quaternion() };
  }

  // The feathers lag behind her head and swing back.
  swayAntennae(dt, time) {
    const L = this.lean;
    this.group.getWorldPosition(L.to);
    if (dt > 0) {
      const h = Math.min(dt, 0.04), far = L.to.distanceTo(L.at) > 2;
      L.at.sub(L.to).multiplyScalar(far ? 0 : -0.07 / dt).clampLength(0, 0.5).applyQuaternion(this.group.getWorldQuaternion(L.q).invert());
      L.vx += ((-L.at.z - L.x) * 95 - L.vx * 9) * h; L.vz += ((L.at.x - L.z) * 95 - L.vz * 9) * h;
      L.x += L.vx * h; L.z += L.vz * h;
      L.at.copy(L.to);
    }
    for (const [i, a] of this.antennae.entries()) {
      a.rotation.z = L.z + Math.sin(time * 1.3 + i) * 0.05 + (i ? -1 : 1) * Math.max(0, Math.sin(time * 0.9 + i * 2)) ** 20 * 0.18;
      a.rotation.x = L.x + Math.sin(time * 0.9 + i * 0.7) * 0.06;
    }
  }

  // A saint's ring in orthodontic silver: molars for stars, eye teeth between them, a blade of light behind each.
  buildHalo() {
    this.halo = new THREE.Group();
    this.halo.position.set(0, FACE.y + 0.16, -0.24);
    const R = 0.68, silver = this.mats.plainSilver, n = 13;
    const band = new THREE.TorusGeometry(R, 0.03, 10, 90); band.scale(1, 1, 0.5);
    this.halo.add(new THREE.Mesh(band, silver), new THREE.Mesh(new THREE.TorusGeometry(R - 0.095, 0.01, 6, 72), silver));
    const spokes = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI / 2, b = Math.PI / n;
      spokes.push([a, R, R + 0.42, 0.02], [a, R + 0.02, R - 0.13, 0.017], [a + b, R, R + 0.26, 0.017], [a + b * 0.5, R, R + 0.15, 0.011], [a + b * 1.5, R, R + 0.15, 0.011]);
    }
    const ray = new THREE.InstancedMesh(loft([[1, 0], [0.98, 0.1], [0.3, 1], [0.02, 0.6], [0, 0]], { seg: 4, rows: 6 }), this.mats.raySilver, spokes.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = V(0, 0, 1);
    spokes.forEach(([a, r0, r1, w], i) => ray.setMatrixAt(i, m.compose(V(Math.cos(a) * r0, Math.sin(a) * r0, -0.012), q.setFromAxisAngle(z, a - Math.PI / 2 * Math.sign(r1 - r0)), V(w, Math.abs(r1 - r0), w * 0.6))));
    this.halo.add(ray);
    const crown = (kind, turn, size, r) => {
      const teeth = new THREE.InstancedMesh(toothGeometry(kind, { seg: 12, rows: 11, root: 0.8 }), this.mats.enamel, n);
      for (let i = 0; i < n; i++) {
        const a = ((i + turn) / n) * Math.PI * 2 + Math.PI / 2, k = size * (0.94 + 0.12 * this.rnd());
        teeth.setMatrixAt(i, m.compose(V(Math.cos(a) * r, Math.sin(a) * r, 0.03), q.setFromAxisAngle(z, a - Math.PI / 2 + (this.rnd() - 0.5) * 0.12), V(k, k, k)));
        teeth.setColorAt(i, WHITE); // like the teeth in the maw, so that they can share a material
      }
      teeth.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => this.rnd()), 1));
      this.halo.add(teeth);
      return teeth;
    };
    this.stars = crown('molar', 0, 0.215, R + 0.015);
    this.fangs = crown('canine', 0.5, 0.15, R + 0.01);
    this.nimbus = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), this.mats.nimbus);
    this.nimbus.position.z = -0.05; this.nimbus.renderOrder = 2;
    this.halo.add(this.nimbus);
    this.halo.traverse((o) => { o.frustumCulled = false; }); // no shadows: they would fall on her face
    this.group.add(this.halo);
  }

  // Back of the skull, combed from a centre parting.
  buildCap() {
    // combed: u runs along the parting, v from the parting (0) down to the ears
    const comb = (g, cy) => {
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / 0.352, y = (p.getY(i) - cy) / 0.468, z = p.getZ(i) / 0.335;
        uv.setXY(i, Math.atan2(z, Math.max(y, -0.2)) * 1.6 + (x > 0 ? 0.37 : 0), Math.asin(Math.max(-1, Math.min(1, x))));
      }
      return g;
    };
    const g = comb(gridGeometry(40, 18, (u, v, p) => {
      const th = (u - 0.5) * Math.PI * 1.36 + Math.PI * 1.5, ph = v * 1.75, r = 1 + 0.008 * Math.sin(u * 90);
      p.set(Math.cos(th) * Math.sin(ph) * 0.35 * r, FACE.y + 0.06 + Math.cos(ph) * 0.46, Math.sin(th) * Math.sin(ph) * 0.33 * r - 0.02);
      const front = Math.max(0, Math.sin(th));
      p.z -= front * 0.02;
    }, { uvScale: [7, 0.9], flip: false }), FACE.y + 0.06);
    this.cap = new THREE.Mesh(g, this.mats.hairCap);
    this.cap.castShadow = true;
    // the front: parted in the middle, low on the forehead; it slides back when the maw opens
    this.fringe = new THREE.Group();
    this.fringe.position.set(0, FACE.y + 0.06, 0);
    const skull = (ph, th, r, p) => p.set(Math.sin(th) * Math.sin(ph) * 0.352 * r, Math.cos(ph) * 0.468 * r, Math.cos(th) * Math.sin(ph) * 0.335 * r - 0.012);
    const front = new THREE.Mesh(comb(gridGeometry(48, 14, (u, v, p) => {
      const th = (u - 0.5) * 2.7, side = Math.abs(th) / 1.35, ph = v * (0.82 + 0.79 * side ** 1.5);
      skull(ph, th, 1.012 + 0.002 * Math.sin(u * 70) - 0.022 * Math.exp(-((th / 0.06) ** 2)) - 0.012 * v ** 6, p);
    }, { uvScale: [6, 0.9], flip: true }), 0), this.mats.hairCap);
    // locks over it, and single hairs over the locks; the lowest ones fray the hairline
    const pos = [], nor = [], uv = [], idx = [], p = V(0, 0, 0), q = V(0, 0, 0), t = V(0, 0, 0), n = V(0, 0, 0), w = V(0, 0, 0), R = 15, LOCKS = 15, HAIRS = 190;
    for (const s of [1, -1]) for (let i = 0; i < LOCKS + HAIRS; i++) {
      const hair = i >= LOCKS, k = hair ? this.rnd() ** 1.3 * 1.08 - 0.05 : i / (LOCKS - 1), wob = this.rnd() * 0.08, len = (hair ? 0.12 : 0.25) + this.rnd() * 0.32, lift = hair ? 0.012 + this.rnd() ** 3 * 0.05 : 0;
      const pts = [skull(0.88 - 0.8 * k, s * (0.012 + 0.03 * k), 1.012 + lift * 0.3, V(0, 0, 0)), skull(1.02 - 0.47 * k + wob, s * (0.52 + 0.33 * k), 1.045 + lift, V(0, 0, 0)),
        skull(1.36 - 0.2 * k + wob, s * (1.04 + 0.4 * k), 1.07 + lift, V(0, 0, 0)), skull(1.85 + wob, s * (1.28 + 0.5 * k), 1.07 + lift, V(0, 0, 0))];
      const last = pts[3]; pts.push(V(last.x * 1.03, last.y - len * 0.5, last.z * 0.93), V(last.x * (1 + this.rnd() * 0.06), last.y - len, last.z * 0.85));
      const curve = new THREE.CatmullRomCurve3(pts), at = pos.length / 3, wide = hair ? 0.003 + this.rnd() * 0.004 : 0.05 + this.rnd() * 0.04, u0 = 0.3 + this.rnd() * 0.4;
      for (let j = 0; j < R; j++) {
        const f = j / (R - 1); curve.getPoint(f, p); curve.getTangent(f, t);
        n.copy(p).setY(p.y * 0.6).normalize(); w.crossVectors(t, n).normalize(); n.crossVectors(w, t).normalize(); if (n.dot(p) < 0) n.negate();
        const h = wide * 0.5 * Math.min(1, 0.2 + f * 4) * (1 - 0.6 * f * f);
        for (let e = -1; e <= 1; e++) {
          q.copy(p).addScaledVector(w, e * h).addScaledVector(n, (e ? 0 : 0.3 * h) + (hair ? 0.006 : 0.003 * (i % 3))); pos.push(q.x, q.y, q.z);
          q.copy(n).addScaledVector(w, e * (hair ? 0.3 : 0.6)).normalize(); nor.push(q.x, q.y, q.z); uv.push(hair ? u0 : 0.5 + e * 0.5, 1 - f * (hair ? 0.5 : 1));
          if (j < R - 1 && e < 1) { const m = at + j * 3 + e + 1; idx.push(m, m + 3, m + 1, m + 1, m + 3, m + 4); }
        }
      }
    }
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    f.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    f.setIndex(idx);
    const locks = new THREE.Mesh(f, this.mats.hair);
    front.castShadow = true;
    this.fringe.add(front, locks);
    this.group.add(this.cap, this.fringe);
  }

  // All shards except the ones round her left eye fly off.
  shatter(world, dir, floor = 0) {
    const w = V(0, 0, 0);
    for (const s of this.shards) if (!s.free && !s.keep) {
      world.attach(s.bone);
      s.free = true; s.rest = false; s.floor = floor;
      w.copy(s.home).sub(V(0, FACE.y, 0)).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion()));
      s.vel.copy(w).multiplyScalar(5 + this.rnd() * 5).addScaledVector(dir, 2.5 + this.rnd() * 3); s.vel.y += 1.5 + this.rnd() * 3;
      s.spin.set(this.rnd() * 14 - 7, this.rnd() * 14 - 7, this.rnd() * 14 - 7);
    }
    this.open();
  }

  open() {
    this.eyes[1].visible = false;
    this.inner.scale.setScalar(1);
    this.broken = true;
  }

  // Phase 2 look without the flying pieces.
  hideBroken() {
    for (const s of this.shards) if (!s.keep) { s.bone.scale.setScalar(1e-4); }
    this.open();
  }

  reset() {
    for (const s of this.shards) {
      this.group.add(s.bone);
      s.bone.position.copy(s.home); s.bone.quaternion.identity(); s.bone.scale.setScalar(1);
      s.free = s.rest = false;
    }
    for (const t of this.teeth) for (const a of t.at) a.out = false;
    this.eyes[1].visible = true; this.inner.scale.setScalar(1e-4); this.broken = false; this.maw = this.mawGoal = 0;
  }

  update(dt, time, look) {
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const s of this.shards) if (s.free && !s.rest && dt > 0) {
      s.vel.y -= 11 * dt;
      s.bone.position.addScaledVector(s.vel, dt);
      s.bone.quaternion.premultiply(q.setFromEuler(e.set(s.spin.x * dt, s.spin.y * dt, s.spin.z * dt)));
      if (s.bone.position.y < s.floor + 0.05) {
        s.bone.position.y = s.floor + 0.05; s.vel.y *= -0.3; s.vel.x *= 0.5; s.vel.z *= 0.5; s.spin.multiplyScalar(0.4);
        if (s.vel.lengthSq() < 0.4) s.rest = true;
      }
    }
    // an unposed jaw still answers to setMaw
    const goal = Math.max(this.mawGoal, Math.min(1, Math.max(0, this.rig.joints.jaw.rotation.x) / 0.9));
    this.maw += (Math.max(goal, this.broken ? 0.42 + 0.06 * Math.sin(time * 1.9) : 0) - this.maw) * (1 - Math.exp(-18 * dt));
    if (this.broken) {
      this.flesh.morphTargetInfluences[0] = this.maw + Math.sin(time * 2.2) * 0.03;
      this.poseTeeth(this.maw, time);
    }
    this.back = (this.back ?? 0) + ((this.broken ? 0.3 + this.maw * 0.25 : 0) - (this.back ?? 0)) * (1 - Math.exp(-14 * dt));
    this.fringe.rotation.x = -this.back;
    this.halo.rotation.z = Math.sin(time * 0.23) * 0.12 + time * 0.05;
    this.swayAntennae(dt, time);
    this.mats.eye.uniforms.uLook.value.lerp(look, 1 - Math.exp(-10 * dt));
  }
}
