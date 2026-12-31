// Position-based cloth for the gown, and simulated strands for hair and sleeves. World space, so every move drags them.
import * as THREE from 'three';
import { mulberry } from '../../core/math.js';

const m4 = new THREE.Matrix4(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3();
const vg = new THREE.Vector3(), vh = new THREE.Vector3(), vi = new THREE.Vector3(), W1 = [0, 0, 0, 0];
const lerpKeys = (keys, t) => {
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [a, x] = keys[i - 1], [b, y] = keys[i], k = (t - a) / (b - a);
    return x + (y - x) * k * k * (3 - 2 * k) * 0.5 + (y - x) * k * 0.5;
  }
  return keys[keys.length - 1][1];
};

const COLS = 48, ROWS = 14, PIN = 2, UPC = 4, UPR = 3;

// How far the silk stands out (+) or falls in (-) at each point of the render grid, in metres: some fifty folds, each
// with its own place, width and drift, some from the waist down, some that open only near the hem.
function drape(nx, ny, seed = 5) {
  const out = new Float32Array(nx * ny), rnd = mulberry(seed), list = [];
  for (let i = 0; i < 54; i++) list.push({ u: (i + rnd() * 0.9) / 54, drift: (rnd() - 0.5) * 0.03, from: i % 3 ? rnd() * 0.12 - 0.1 : 0.2 + rnd() * 0.4, till: i % 5 ? 2 : 0.5 + rnd() * 0.4, w: 0.006 + rnd() * 0.007, k: 0.5 + rnd() * 0.6 });
  for (let j = 0; j < ny; j++) {
    const v = j / (ny - 1), round = 1.9 + 7 * v;
    let sum = 0;
    for (let i = 0; i < nx - 1; i++) {
      let h = 0;
      for (const f of list) {
        let d = i / (nx - 1) - f.u - f.drift * v + 0.006 * Math.sin(v * 5 + f.u * 40);
        d = Math.abs(d - Math.round(d)) / f.w;
        if (d > 3) continue;
        const a = Math.min(Math.max((v - f.from) / 0.25, 0), 1) * Math.min(Math.max((f.till - v) / 0.25, 0), 1);
        h += Math.exp(-d * d) * f.k * a * f.w * round * 0.72;
      }
      out[j * nx + i] = h; sum += h;
    }
    for (let i = 0; i < nx - 1; i++) out[j * nx + i] -= sum / (nx - 1);
    out[j * nx + nx - 1] = out[j * nx];
  }
  return out;
}

export class Gown {
  constructor(rig, overMat, underMat) {
    this.rig = rig;
    const N = COLS * ROWS;
    this.rest = new Float32Array(N * 3); // in the frame of the hips
    this.p = new Float32Array(N * 3);
    this.q = new Float32Array(N * 3);
    this.v = new Float32Array(N * 3);
    this.hold = new Float32Array(ROWS);
    const width = [[0, 0.29], [0.06, 0.37], [0.14, 0.45], [0.35, 0.66], [0.65, 0.98], [1, 1.42]];
    for (let j = 0; j < ROWS; j++) {
      const v = j / (ROWS - 1);
      this.hold[j] = 0.16 * (1 - v) ** 1.5 + 0.012;
      for (let i = 0; i < COLS; i++) {
        const th = (i / COLS) * Math.PI * 2, back = Math.max(0, -Math.cos(th)) ** 1.5;
        const pleat = 1 + (0.085 + 0.03 * Math.sin(th * 3 + 1)) * Math.cos(th * 10 + 0.9 * Math.sin(th * 2 + 0.7) + 0.5 * Math.sin(th * 5 + 2)) * Math.min(v * 2, 1);
        const r = (lerpKeys(width, v) + back * (0.15 * v + 1.6 * v ** 4)) * pleat, k = (j * COLS + i) * 3;
        const flat = 1 - 0.18 * (1 - v);
        this.rest[k] = Math.sin(th) * r;
        this.rest[k + 1] = 0.13 - v * (2.74 - 0.02 * Math.cos(th * 5)) - 0.12 * back * v ** 6; // the train lies on the floor
        this.rest[k + 2] = Math.cos(th) * r * flat - 0.02;
      }
    }
    // springs: down, around, and both diagonals, coloured by order so one pass is stable
    const ia = [], ib = [], len = [], st = [];
    const link = (a, b, s) => {
      ia.push(a * 3); ib.push(b * 3); st.push(s);
      len.push(Math.hypot(this.rest[a * 3] - this.rest[b * 3], this.rest[a * 3 + 1] - this.rest[b * 3 + 1], this.rest[a * 3 + 2] - this.rest[b * 3 + 2]));
    };
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const a = j * COLS + i, r = j * COLS + (i + 1) % COLS;
      if (j < ROWS - 1) {
        link(a, a + COLS, 1);
        if (j >= PIN - 1) { link(a, r + COLS, 0.25); link(r, a + COLS, 0.25); }
      }
      if (j >= PIN) link(a, r, 0.8);
      if (j < ROWS - 2 && j >= PIN - 1) link(a, a + COLS * 2, 0.12);
    }
    this.ia = Uint32Array.from(ia); this.ib = Uint32Array.from(ib);
    this.len = Float32Array.from(len); this.st = Float32Array.from(st);
    this.lastRoot = new THREE.Vector3(1e9, 0, 0);
    this.flare = 0;

    // render grid, finer than what is simulated, with folds of its own
    const nx = COLS * UPC + 1, ny = (ROWS - 1) * UPR + 1;
    this.nx = nx; this.ny = ny;
    this.pos = new Float32Array(nx * ny * 3); this.nor = new Float32Array(nx * ny * 3);
    this.tmp = new Float32Array(nx * ROWS * 3);
    this.fold = drape(nx, ny);
    const deep = new Float32Array(nx * ny); // -1 in a valley .. 1 on a ridge
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v = j / (ny - 1), th = (i / (nx - 1)) * Math.PI * 2;
      deep[j * nx + i] = Math.max(-1, Math.min(1, this.fold[j * nx + i] / (0.012 + 0.045 * v) + 0.5 * Math.cos(th * 10 + 0.9 * Math.sin(th * 2 + 0.7) + 0.5 * Math.sin(th * 5 + 2)) * Math.min(v * 2, 1)));
    }
    const uv = new Float32Array(nx * ny * 2), idx = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { uv[(j * nx + i) * 2] = i / (nx - 1); uv[(j * nx + i) * 2 + 1] = j / (ny - 1); }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('fold', new THREE.BufferAttribute(deep, 1));
    g.setIndex(idx);
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    for (const mat of [underMat, overMat]) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; mesh.castShadow = mat === overMat; mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.caps = Array.from({ length: 4 }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.2 }));
  }

  reset() {
    const M = this.rig.joints.hips.matrixWorld;
    for (let k = 0; k < this.p.length; k += 3) {
      va.fromArray(this.rest, k).applyMatrix4(M);
      if (va.y < 0.02) va.y = 0.02;
      va.toArray(this.p, k); va.toArray(this.q, k);
    }
    this.v.fill(0);
    this.lastRoot.setFromMatrixPosition(M);
  }

  // The place on the cloth nearest to a point in the world: x around, y down, z how far away.
  spot(at, out) {
    out.set(0, 0, 1e9);
    for (let k = 0, n = 0; n < COLS * ROWS; n++, k += 3) {
      const d = Math.hypot(this.p[k] - at.x, this.p[k + 1] - at.y, this.p[k + 2] - at.z);
      if (d < out.z) out.set((n % COLS) / COLS, Math.floor(n / COLS) / (ROWS - 1), d);
    }
    return out;
  }

  // A blow drives the silk before it.
  blow(at, dir, speed, reach = 0.75) {
    for (let k = PIN * COLS * 3; k < this.p.length; k += 3) {
      const d = Math.hypot(this.p[k] - at.x, this.p[k + 1] - at.y, this.p[k + 2] - at.z) / reach;
      if (d >= 1) continue;
      const s = speed * (1 - d * d);
      this.v[k] += dir.x * s; this.v[k + 1] += s * 0.25; this.v[k + 2] += dir.z * s;
    }
  }

  update(dt, time, ground) {
    const J = this.rig.joints, M = J.hips.matrixWorld;
    va.setFromMatrixPosition(M);
    const jump = vb.subVectors(va, this.lastRoot).length();
    if (jump > 3) this.reset();
    else { // she drags most of the cloth with her, the rest lags behind, but never so much that it bares her legs
      const lag = (d, share, most) => d - Math.sign(d) * Math.min(Math.abs(d) * share, most * dt);
      const dx = lag(vb.x, 0.5, 2.6), dy = lag(vb.y, vb.y < 0 ? 0.12 : 0.4, vb.y < 0 ? 0.5 : 2.4), dz = lag(vb.z, 0.5, 2.6);
      for (let k = PIN * COLS * 3; k < this.p.length; k += 3) { this.p[k] += dx; this.p[k + 1] += dy; this.p[k + 2] += dz; }
    }
    this.lastRoot.copy(va);
    if (dt > 0) {
      const n = Math.min(3, Math.max(1, Math.round(dt * 60))), h = Math.min(dt, 0.05) / n;
      for (let i = 0; i < n; i++) this.step(h, time + i * h, M, ground);
    }
    this.skin();
  }

  step(h, time, M, ground) {
    const { p, q, v, rest, ia, ib, len, st, caps } = this, J = this.rig.joints, e = M.elements;
    [['thighL', 'shinL', 0.2], ['thighR', 'shinR', 0.2], ['shinL', 'footL', 0.15], ['shinR', 'footR', 0.15]].forEach(([a, b, r], i) => {
      caps[i].a.setFromMatrixPosition(J[a].matrixWorld); caps[i].b.setFromMatrixPosition(J[b].matrixWorld); caps[i].r = r;
    });
    const damp = Math.exp(-1.5 * h), flare = 1 + this.flare * 0.5;
    const target = (k, out) => {
      const x = rest[k] * flare, y = rest[k + 1], z = rest[k + 2] * flare;
      out[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
      out[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    };
    const t = this.t3 || (this.t3 = [0, 0, 0]);
    const wx = Math.sin(time * 0.7) * 0.7 + Math.sin(time * 1.9) * 0.3, wz = Math.cos(time * 0.53) * 0.5;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const k = (j * COLS + i) * 3;
      target(k, t);
      if (j < PIN) { p[k] = q[k] = t[0]; p[k + 1] = q[k + 1] = t[1]; p[k + 2] = q[k + 2] = t[2]; continue; }
      q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2];
      const g = Math.sin(time * 2.1 + i * 0.5 + j * 0.7) * 0.5;
      v[k] = v[k] * damp + (wx + g) * h; v[k + 1] = v[k + 1] * damp - 12 * h; v[k + 2] = v[k + 2] * damp + (wz + g) * h;
      p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
      const s = 1 - (1 - this.hold[j]) ** (h * 60);
      p[k] += (t[0] - p[k]) * s; p[k + 1] += (t[1] - p[k + 1]) * s * 0.6; p[k + 2] += (t[2] - p[k + 2]) * s;
    }
    const pinned = PIN * COLS * 3;
    for (let it = 0; it < 5; it++) {
      for (let c = 0; c < ia.length; c++) {
        const a = ia[c], b = ib[c];
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
        const wa = a < pinned ? 0 : 1, wb = b < pinned ? 0 : 1, w = wa + wb;
        if (!w) continue;
        const f = ((d - len[c]) / d) * st[c] / w;
        p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa;
        p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb;
      }
    }
    for (let k = pinned; k < p.length; k += 3) {
      for (const c of caps) {
        const ax = c.a.x, ay = c.a.y, az = c.a.z, bx = c.b.x - ax, by = c.b.y - ay, bz = c.b.z - az;
        let px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az;
        let s = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz);
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        px -= bx * s; py -= by * s; pz -= bz * s;
        const d2 = px * px + py * py + pz * pz;
        if (d2 < c.r * c.r && d2 > 1e-8) {
          const d = Math.sqrt(d2), f = (c.r - d) / d;
          p[k] += px * f; p[k + 1] += py * f; p[k + 2] += pz * f;
        }
      }
      const gy = ground ? ground(p[k], p[k + 2]) + 0.025 : 0.025;
      if (p[k + 1] < gy) { p[k + 1] = gy; p[k] += (q[k] - p[k]) * 0.25; p[k + 2] += (q[k + 2] - p[k + 2]) * 0.25; }
      const ih = 1 / h, lim = 14;
      v[k] = Math.max(-lim, Math.min(lim, (p[k] - q[k]) * ih));
      v[k + 1] = Math.max(-lim, Math.min(lim, (p[k + 1] - q[k + 1]) * ih));
      v[k + 2] = Math.max(-lim, Math.min(lim, (p[k + 2] - q[k + 2]) * ih));
    }
  }

  // simulation grid -> smooth render grid
  skin() {
    const { p, tmp, pos, nor, nx, ny, fold } = this, w = W1, row = nx * 3;
    for (let u = 0; u < UPC; u++) {
      cr(u / UPC, w);
      const [w0, w1, w2, w3] = w;
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const o = (j * nx + i * UPC + u) * 3, r = j * COLS * 3;
        const a = r + ((i - 1 + COLS) % COLS) * 3, b = r + i * 3, c = r + ((i + 1) % COLS) * 3, d = r + ((i + 2) % COLS) * 3;
        for (let k = 0; k < 3; k++) tmp[o + k] = p[a + k] * w0 + p[b + k] * w1 + p[c + k] * w2 + p[d + k] * w3;
      }
    }
    for (let j = 0; j < ROWS; j++) { const s = j * row, e = s + row - 3; tmp[e] = tmp[s]; tmp[e + 1] = tmp[s + 1]; tmp[e + 2] = tmp[s + 2]; }
    for (let j = 0; j < ny; j++) {
      const r = Math.min(Math.floor(j / UPR), ROWS - 2), o = j * row;
      cr(j / UPR - r, w);
      const [w0, w1, w2, w3] = w, a = Math.max(r - 1, 0) * row, b = r * row, c = b + row, d = Math.min(r + 2, ROWS - 1) * row;
      for (let k = 0; k < row; k++) pos[o + k] = tmp[a + k] * w0 + tmp[b + k] * w1 + tmp[c + k] * w2 + tmp[d + k] * w3;
    }
    this.normals();
    for (let n = 0, k = 0; n < fold.length; n++, k += 3) {
      const f = fold[n];
      pos[k] += nor[k] * f; pos[k + 1] = Math.max(pos[k + 1] + nor[k + 1] * f, pos[k + 1] < 0.2 ? pos[k + 1] - 0.01 : -9); pos[k + 2] += nor[k + 2] * f;
    }
    this.normals();
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  normals() {
    const { pos, nor, nx, ny } = this, row = nx * 3;
    for (let j = 0; j < ny; j++) {
      const up = Math.max(j - 1, 0) * row, dn = Math.min(j + 1, ny - 1) * row;
      for (let i = 0; i < nx; i++) {
        const il = (i === 0 ? nx - 2 : i - 1) * 3, ir = (i === nx - 1 ? 1 : i + 1) * 3, o = j * row, k = i * 3;
        const ax = pos[o + ir] - pos[o + il], ay = pos[o + ir + 1] - pos[o + il + 1], az = pos[o + ir + 2] - pos[o + il + 2];
        const bx = pos[dn + k] - pos[up + k], by = pos[dn + k + 1] - pos[up + k + 1], bz = pos[dn + k + 2] - pos[up + k + 2];
        const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax;
        const l = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
        nor[o + k] = x * l; nor[o + k + 1] = y * l; nor[o + k + 2] = z * l;
      }
    }
  }
}

// Catmull-Rom weights at u
const cr = (u, w) => {
  const u2 = u * u, u3 = u2 * u;
  w[0] = -0.5 * u3 + u2 - 0.5 * u; w[1] = 1.5 * u3 - 2.5 * u2 + 1; w[2] = -1.5 * u3 + 2 * u2 + 0.5 * u; w[3] = 0.5 * u3 - 0.5 * u2;
  return w;
};

// Locks of hair that hang from joints. list: {joint, at:[x,y,z], dir:[x,y,z], len, width, taper, face:[x,y,z]}
export class Strands {
  constructor(rig, list, material, { nodes = 9, gravity = 6, stiff = 0.35, drag = 2.2, shadow = false, fine = 3, follow = 0.4, top = 16, split = 1 } = {}) {
    this.rig = rig; this.list = list; this.nodes = nodes; this.gravity = gravity; this.stiff = stiff; this.drag = drag; this.fine = fine; this.follow = follow; this.top = top; this.split = split;
    const n = list.length * nodes;
    this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.lastAt = new Float32Array(list.length * 3).fill(1e9);
    this.tame = 1; // 1: never stands on end, 0: may float
    this.wind = new THREE.Vector3();
    this.body = [['chest', 0, 0.1, -0.02, 0.33], ['chest', 0, -0.25, 0, 0.27], ['hips', 0, 0.0, 0, 0.42], ['head', 0, 0.42, -0.02, 0.34]];
    this.balls = this.body.map(() => new THREE.Vector4());
    this.buildMesh(material);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.matrixAutoUpdate = false;
  }

  // Each simulated strand carries `split` locks, three points across, the middle one raised.
  buildMesh(material) {
    const rows = this.rows = (this.nodes - 1) * this.fine + 1, locks = this.list.length * this.split, n = locks * rows * 3, uv = new Float32Array(n * 2), idx = [];
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    for (let a = 0; a < locks; a++) for (let i = 0; i < rows; i++) for (let c = 0; c < 3; c++) {
      const k = (a * rows + i) * 3 + c;
      uv[k * 2] = a % 2 ? 1 - c / 2 : c / 2; uv[k * 2 + 1] = 1 - i / (rows - 1);
      if (i < rows - 1 && c < 2) idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
    }
    this.finish(uv, idx, material);
  }

  finish(uv, idx, material) {
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
  }

  anchor(s, out, dir) {
    m4.copy(this.rig.joints[s.joint].matrixWorld);
    out.set(...s.at).applyMatrix4(m4);
    dir.set(...s.dir).transformDirection(m4);
  }

  // His blade goes through the lock nearest to it. What it takes off falls, and stays lying there.
  shear(at, reach) {
    const { p, v, nodes, list } = this;
    let a = -1, best = reach;
    list.forEach((s, i) => {
      if (s.loose || s.short) return;
      for (let j = 2; j < nodes; j++) {
        const k = (i * nodes + j) * 3, d = Math.hypot(p[k] - at.x, p[k + 1] - at.y, p[k + 2] - at.z);
        if (d < best) { best = d; a = i; }
      }
    });
    const spare = list.filter((s) => s.loose).sort((x, y) => x.since - y.since)[0];
    if (a < 0 || !spare) return false;
    const s = list[a], b = list.indexOf(spare), keep = 0.3 + (a % 4) * 0.06, stay = [], fall = [];
    for (let j = 0; j < nodes; j++) { stay.push(this.sample(a, j * keep, new THREE.Vector3())); fall.push(this.sample(a, (keep + (1 - keep) * j / (nodes - 1)) * (nodes - 1), new THREE.Vector3())); }
    for (let j = 0; j < nodes; j++) {
      stay[j].toArray(p, (a * nodes + j) * 3); fall[j].toArray(p, (b * nodes + j) * 3);
      v.copyWithin((b * nodes + j) * 3, (a * nodes + j) * 3, (a * nodes + j) * 3 + 3);
    }
    spare.len = s.len * (1 - keep); spare.width = s.width; spare.since = ++this.shorn; spare.gone = false;
    s.short = s.len; s.len *= keep;
    return true;
  }

  // Grown again for the next night.
  mend() {
    this.shorn = 0;
    for (const s of this.list) if (s.loose) { s.gone = true; s.since = 0; } else if (s.short) { s.len = s.short; s.short = 0; }
  }

  reset() {
    this.list.forEach((s, a) => {
      if (s.loose) return;
      this.anchor(s, va, vb);
      const seg = s.len / (this.nodes - 1);
      for (let i = 0; i < this.nodes; i++) {
        va.toArray(this.p, (a * this.nodes + i) * 3); va.toArray(this.q, (a * this.nodes + i) * 3);
        vb.y -= 0.35; vb.normalize();
        va.addScaledVector(vb, seg);
      }
    });
    this.v.fill(0);
    this.list.forEach((s, a) => { if (!s.loose) this.anchor(s, va, vb); va.toArray(this.lastAt, a * 3); });
  }

  update(dt, time, eye) {
    const { p, nodes, follow, lastAt } = this;
    for (let a = 0; a < this.list.length; a++) {
      if (this.list[a].loose) continue;
      this.anchor(this.list[a], va, vb);
      const x = va.x - lastAt[a * 3], y = va.y - lastAt[a * 3 + 1], z = va.z - lastAt[a * 3 + 2];
      if (x * x + y * y + z * z > 9) { this.reset(); break; }
      const fy = y < 0 ? y * (follow + (0.95 - follow) * this.tame) : y * follow;
      for (let k = a * nodes * 3, e = k + nodes * 3; k < e; k += 3) { p[k] += x * follow; p[k + 1] += fy; p[k + 2] += z * follow; }
      va.toArray(lastAt, a * 3);
    }
    if (dt > 0) {
      const n = Math.min(3, Math.max(1, Math.round(dt * 60))), h = Math.min(dt, 0.05) / n;
      for (let i = 0; i < n; i++) this.step(h, time + i * h);
    }
    this.skin(eye);
    if (!this.nor) return; // the hair is drawn by the graphics card, see hair.js
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  step(h, time) {
    const { p, q, v, nodes, wind } = this, damp = Math.exp(-this.drag * h), ih = 1 / h, windy = wind.lengthSq() > 0.01, top = this.top + (windy ? 6 : 0);
    this.body.forEach(([j, x, y, z, r], i) => { va.set(x, y, z).applyMatrix4(this.rig.joints[j].matrixWorld); this.balls[i].set(va.x, va.y, va.z, r); });
    this.list.forEach((s, a) => {
      if (s.loose) { if (!s.gone) this.fall(s, a, h); return; }
      this.anchor(s, va, vb);
      const seg = s.len / (nodes - 1), o = a * nodes * 3, calm = s.calm || 0;
      va.toArray(p, o); va.toArray(q, o);
      for (let i = 1; i < nodes; i++) {
        const k = o + i * 3;
        q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2];
        const ph = calm ? s.phase : a * 1.3, w = Math.sin(time * 1.7 + ph + i * 0.6) * 0.8 + Math.sin(time * 0.6 + ph) * 0.7;
        v[k] = v[k] * damp + w * h; v[k + 1] = v[k + 1] * damp - this.gravity * h; v[k + 2] = v[k + 2] * damp + Math.cos(time * 1.1 + ph * 1.6 + i * 0.4) * 0.7 * h;
        if (windy) { const g = h * (0.4 + (0.6 * i) / nodes) * (1 + 0.45 * Math.sin(time * 27 + a * 1.9 + i * 0.9)); v[k] += wind.x * g; v[k + 1] += wind.y * g; v[k + 2] += wind.z * g; }
        p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
        const up = p[k + 1] - p[o + 1] - 0.06;
        if (up > 0) p[k + 1] -= up * this.tame * (1 - Math.exp(-14 * h));
      }
      // the first links follow the direction they grow in
      const s1 = this.stiff;
      for (let i = 1; i < 4 && i < nodes; i++) {
        const k = o + i * 3, w = s1 / i;
        p[k] += (p[k - 3] + vb.x * seg - p[k]) * w; p[k + 1] += (p[k - 2] + vb.y * seg - p[k + 1]) * w; p[k + 2] += (p[k - 1] + vb.z * seg - p[k + 2]) * w;
      }
    });
    for (let it = 0; it < 2; it++) {
      if (this.across) this.across();
      this.list.forEach((s, a) => {
        if (s.loose) return;
        const seg = s.len / (nodes - 1), o = a * nodes * 3;
        for (let i = 1; i < nodes; i++) {
          const k = o + i * 3;
          if (!s.free) for (const b of this.balls) {
            const dx = p[k] - b.x, dy = p[k + 1] - b.y, dz = p[k + 2] - b.z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < b.w * b.w) { const d = Math.sqrt(d2) + 1e-6, f = (b.w - d) / d; p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; }
          }
          if (p[k + 1] < 0.04) p[k + 1] = 0.04;
          const dx = p[k] - p[k - 3], dy = p[k + 1] - p[k - 2], dz = p[k + 2] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, f = seg / d;
          p[k] = p[k - 3] + dx * f; p[k + 1] = p[k - 2] + dy * f; p[k + 2] = p[k - 1] + dz * f;
        }
      });
    }
    for (let a = 0; a < this.list.length; a++) for (let i = 1; i < nodes; i++) {
      if (this.list[a].loose) break;
      const k = (a * nodes + i) * 3;
      const x = (p[k] - q[k]) * ih, y = (p[k + 1] - q[k + 1]) * ih, z = (p[k + 2] - q[k + 2]) * ih, l = Math.sqrt(x * x + y * y + z * z), c = l > top ? top / l : 1;
      v[k] = x * c; v[k + 1] = y * c; v[k + 2] = z * c;
    }
  }

  // A lock that is cut off: it sails down, coils up on the linen and lies still.
  fall(s, a, h) {
    const { p, v, nodes } = this, seg = s.len / (nodes - 1), o = a * nodes * 3, drag = Math.exp(-2.6 * h);
    for (let i = 0; i < nodes; i++) {
      const k = o + i * 3, floor = (this.ground ? this.ground(p[k], p[k + 2]) : 0) + 0.035;
      const x = p[k], y = p[k + 1], z = p[k + 2];
      p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
      if (i) {
        const dx = p[k] - p[k - 3], dy = p[k + 1] - p[k - 2], dz = p[k + 2] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, f = Math.min(1, seg / d);
        p[k] = p[k - 3] + dx * f; p[k + 1] = p[k - 2] + dy * f; p[k + 2] = p[k - 1] + dz * f;
      }
      const lies = p[k + 1] <= floor, rub = lies ? Math.exp(-14 * h) : drag;
      if (lies) p[k + 1] = floor;
      v[k] = (p[k] - x) / h * rub; v[k + 1] = lies ? 0 : (p[k + 1] - y) / h * drag - 9 * h; v[k + 2] = (p[k + 2] - z) / h * rub;
    }
  }

  // point on strand a, f nodes from its root
  sample(a, f, out) {
    const { p, nodes } = this, i = Math.min(Math.floor(f), nodes - 2), w = cr(f - i, W1), o = a * nodes * 3;
    const k0 = o + Math.max(i - 1, 0) * 3, k1 = o + i * 3, k2 = k1 + 3, k3 = o + Math.min(i + 2, nodes - 1) * 3;
    return out.set(p[k0] * w[0] + p[k1] * w[1] + p[k2] * w[2] + p[k3] * w[3], p[k0 + 1] * w[0] + p[k1 + 1] * w[1] + p[k2 + 1] * w[2] + p[k3 + 1] * w[3],
      p[k0 + 2] * w[0] + p[k1 + 2] * w[1] + p[k2 + 2] * w[2] + p[k3 + 2] * w[3]);
  }

  skin(eye) {
    const { pos, nor, rows, fine, split } = this;
    this.list.forEach((s, a) => {
      const wide = s.face ? vd.set(...s.face).transformDirection(this.rig.joints[s.joint].matrixWorld) : null;
      if (s.loose && s.gone) { if (!s.empty) { s.empty = true; pos.fill(0, a * split * rows * 9, (a + 1) * split * rows * 9); } return; }
      s.empty = false;
      this.sample(a, 0, vh); this.sample(a, 1 / fine, vi);
      vg.copy(vh).multiplyScalar(2).sub(vi); // before, here, after
      for (let i = 0; i < rows; i++) {
        va.subVectors(vi, vg).normalize(); // along
        vb.subVectors(eye, vh).normalize();
        if (wide) vb.lerp(wide, 0.7).normalize();
        const t = i / (rows - 1), w = s.width * 0.5 * Math.min(1, 0.55 + t * 4) * (1 - t * t * (s.taper ?? 0.5));
        vc.crossVectors(va, vb).normalize(); vb.crossVectors(vc, va).normalize();
        for (let j = 0; j < split; j++) {
          const k = ((a * split + j) * rows + i) * 9, f = split > 1 ? j - (split - 1) / 2 : 0, id = a * 2.1 + j * 2.4;
          const wave = split > 1 ? t * s.width : 0, thin = split > 1 ? w * (0.62 + 0.12 * ((a + j) % 3)) : w;
          const ox = f * w * 1.05 + Math.sin(t * (8 + (a % 3)) + id) * wave * 0.42, oz = (j % 2 ? 0.5 : 0) * w + Math.cos(t * 7 + id * 1.7) * wave * 0.34;
          for (let c = 0; c < 3; c++) {
            const e = (c - 1) * thin + ox, up = (c === 1 ? 0.42 * thin : 0) + oz, n = k + c * 3, r = (c - 1) * 0.9 + f * 0.35;
            pos[n] = vh.x + vc.x * e + vb.x * up; pos[n + 1] = vh.y + vc.y * e + vb.y * up; pos[n + 2] = vh.z + vc.z * e + vb.z * up;
            nor[n] = vb.x + vc.x * r; nor[n + 1] = vb.y + vc.y * r; nor[n + 2] = vb.z + vc.z * r;
          }
        }
        vg.copy(vh); vh.copy(vi);
        if (i < rows - 2) this.sample(a, (i + 2) / fine, vi); else vi.multiplyScalar(2).sub(vg);
      }
    });
  }
}

// Sheets of cloth that hang from an arc of points: every `cols` strands in the list make one sheet. Used for the sleeves.
export class Drape extends Strands {
  constructor(rig, list, material, opts) {
    super(rig, list, material, opts);
  }

  buildMesh(material) {
    const cols = this.cols = this.list.findIndex((s) => s.sheet !== this.list[0].sheet) , nodes = this.nodes, sheets = this.sheets = this.list.length / cols;
    const nx = this.nx = (cols - 1) * 4 + 1, ny = this.ny = (nodes - 1) * 2 + 1, n = nx * ny * sheets, uv = new Float32Array(n * 2), idx = [];
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    for (let s = 0; s < sheets; s++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = (s * ny + j) * nx + i;
      uv[k * 2] = i / (nx - 1); uv[k * 2 + 1] = 1 - j / (ny - 1);
      if (i < nx - 1 && j < ny - 1) { if (s % 2) idx.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx); else idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1); }
    }
    this.finish(uv, idx, material);
  }

  // neighbours keep their distance, wider towards the hem
  across() {
    const { p, nodes, cols, sheets } = this;
    for (let s = 0; s < sheets; s++) for (let c = 0; c < cols - 1; c++) {
      const a = (s * cols + c) * nodes * 3, b = a + nodes * 3, x = this.list[s * cols + c];
      for (let i = 1; i < nodes; i++) {
        const k = a + i * 3, m = b + i * 3, want = x.gap * (1 + (x.spread * i) / nodes);
        const dx = p[m] - p[k], dy = p[m + 1] - p[k + 1], dz = p[m + 2] - p[k + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, f = ((d - want) / d) * 0.3;
        p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; p[m] -= dx * f; p[m + 1] -= dy * f; p[m + 2] -= dz * f;
      }
    }
  }

  // Fine cloth over the few strands: smooth across them, and thrown into soft flutes that deepen towards the hem.
  skin() {
    const { pos, nor, nx, ny, cols, sheets } = this, F = 4, line = this.line ??= new Float32Array(cols * 3);
    for (let s = 0; s < sheets; s++) {
      const base = s * nx * ny * 3, side = s % 2 ? -1 : 1;
      for (let j = 0; j < ny; j++) {
        for (let c = 0; c < cols; c++) this.sample(s * cols + c, j / 2, va).toArray(line, c * 3);
        for (let i = 0; i < nx; i++) {
          const c = Math.min(Math.floor(i / F), cols - 2), w = cr(i / F - c, W1), n = base + (j * nx + i) * 3;
          const a = Math.max(c - 1, 0) * 3, b = c * 3, d = b + 3, e = Math.min(c + 2, cols - 1) * 3;
          for (let k = 0; k < 3; k++) pos[n + k] = line[a + k] * w[0] + line[b + k] * w[1] + line[d + k] * w[2] + line[e + k] * w[3];
        }
      }
      this.normals(base, side);
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const n = base + (j * nx + i) * 3, t = j / (ny - 1), u = i / (nx - 1);
        const f = (Math.sin(u * 50.3 + s) + 0.45 * Math.sin(u * 81.7 + t * 1.6 + s * 2)) * 0.026 * Math.sqrt(t) * (0.55 + 0.45 * t);
        pos[n] += nor[n] * f; pos[n + 1] += nor[n + 1] * f; pos[n + 2] += nor[n + 2] * f;
      }
      this.normals(base, side);
    }
  }

  normals(base, side) {
    const { pos, nor, nx, ny } = this;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = base + (j * nx + i) * 3, r = i < nx - 1 ? n + 3 : n, l = i ? n - 3 : n, d = j < ny - 1 ? n + nx * 3 : n, u = j ? n - nx * 3 : n;
      const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2];
      const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, q = side / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
      nor[n] = x * q; nor[n + 1] = y * q; nor[n + 2] = z * q;
    }
  }
}
