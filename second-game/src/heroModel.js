// The Milk Knight: sculpted armour, a pose solver (IK limbs, world-locked feet), and a real cloth cape.
import * as THREE from 'three';
import { meshSDF, smin, smax, sdCapsule, sdEllipsoid, sdSphere, sdBox, noise3, rng } from './sdf.js';
import { CLIPS, CH, N, GUARD, RELAX, pose } from './heroClips.js';

export { CLIPS as HERO_CLIPS };

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// where every bone sits in the bind pose (metres, model space, all rotations zero, facing +Z, his left = +X)
const BIND = {
  hips: [0, 0.98, 0], spine: [0, 1.10, 0], chest: [0, 1.28, 0], neck: [0, 1.53, 0], head: [0, 1.61, 0.01], crest: [0, 1.72, 0],
  armL: [0.22, 1.47, 0], foreL: [0.22, 1.18, 0], handL: [0.22, 0.835, 0],
  armR: [-0.22, 1.47, 0], foreR: [-0.22, 1.18, 0], handR: [-0.22, 0.835, 0],
  legL: [0.11, 0.94, 0], shinL: [0.11, 0.50, 0], footL: [0.11, 0.08, 0],
  legR: [-0.11, 0.94, 0], shinR: [-0.11, 0.50, 0], footR: [-0.11, 0.08, 0],
  weapon: [0, 0, 0], flask: [0, 0, 0],
};
const NAMES = Object.keys(BIND), ID = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const L_UARM = 0.29, L_FARM = 0.26, L_THIGH = 0.44, L_SHIN = 0.42, WRIST = 0.085;

// ---------------------------------------------------------------- sculpting
const ENAMEL = [0.86, 0.79, 0.66], ENAMEL_D = [0.55, 0.45, 0.33], GOLD = [0.95, 0.60, 0.20], CLOTH = [0.045, 0.055, 0.12], LEATHER = [0.10, 0.055, 0.035], IRON = [0.10, 0.11, 0.14];
const M = { // colour, metal, rough, glow, enamel
  enamel: { c: ENAMEL, m: 0.0, r: 0.34, g: 0, e: 1 }, gold: { c: GOLD, m: 1, r: 0.3, g: 0, e: 0 },
  cloth: { c: CLOTH, m: 0, r: 0.92, g: 0, e: 0 }, leather: { c: LEATHER, m: 0, r: 0.7, g: 0, e: 0 }, iron: { c: IRON, m: 0.7, r: 0.5, g: 0, e: 0 },
};

const GRAIN = 1.6, THIN = 1.25; // size of the sculpting grid, bigger is coarser and loads faster; thin plates need the fine one or they get holes

class Sculpt {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.si = []; this.sw = []; this.ix = []; }
  // skin(x,y,z) -> [boneA, boneB, weightB] or a bone name. mat(x,y,z,nx,ny,nz) -> entry of M, or an entry
  add(geo, skin, mat, { mirror = false, xf = null } = {}) {
    if (xf) { geo.applyMatrix4(xf); }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const P = geo.attributes.position, Nn = geo.attributes.normal, C = geo.attributes.color, base = this.p.length / 3;
    for (let i = 0; i < P.count; i++) {
      const x0 = P.getX(i), y = P.getY(i), z = P.getZ(i), nx0 = Nn.getX(i), ny = Nn.getY(i), nz = Nn.getZ(i);
      const m = typeof mat === 'function' ? mat(x0, y, z, nx0, ny, nz) : mat;
      const x = mirror ? -x0 : x0, nx = mirror ? -nx0 : nx0;
      this.p.push(x, y, z); this.n.push(nx, ny, nz);
      const ao = C ? C.getX(i) : 1;
      this.c.push(m.c[0] * ao, m.c[1] * ao, m.c[2] * ao); this.m.push(m.m, m.r, m.g, m.e);
      let s = typeof skin === 'function' ? skin(x0, y, z) : skin;
      if (typeof s === 'string') s = [s, s, 0];
      const nm = (b) => ID[mirror ? b.replace(/L$/, 'R') : b];
      this.si.push(nm(s[0]), nm(s[1]), 0, 0); this.sw.push(1 - s[2], s[2], 0, 0);
    }
    const I = geo.index;
    const cnt = I ? I.count : P.count;
    for (let i = 0; i < cnt; i += 3) {
      const a = base + (I ? I.getX(i) : i), b = base + (I ? I.getX(i + 1) : i + 1), c = base + (I ? I.getX(i + 2) : i + 2);
      if (mirror) this.ix.push(a, c, b); else this.ix.push(a, b, c);
    }
    geo.dispose();
  }
  sdf(f, min, max, cell, skin, mat, o = {}) { this.add(meshSDF(f, min, max, cell * (o.thin ? THIN : GRAIN), { ao: o.ao ?? 0.035, aoAmount: 0.9 }), skin, mat, o); }
  pair(f, min, max, cell, skin, mat, o = {}) {
    const g = meshSDF(f, min, max, cell * (o.thin ? THIN : GRAIN), { ao: o.ao ?? 0.035, aoAmount: 0.9 });
    this.add(g.clone(), skin, mat, o); this.add(g, skin, mat, { ...o, mirror: true });
  }
  tube(pts, r, skin, mat, closed = false, seg = 48) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)), closed);
    this.add(new THREE.TubeGeometry(curve, seg, r, 6, closed), skin, mat);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.ix);
    g.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 3);
    return g;
  }
}

const superE = (x, y, z, rx, ry, rz, p) => { // boxy egg, the shape of a crown
  const k = Math.pow(Math.pow(Math.abs(x / rx), p) + Math.pow(Math.abs(y / ry), p) + Math.pow(Math.abs(z / rz), p), 1 / p);
  return (k - 1) * Math.min(rx, ry, rz);
};

function sculptKnight() {
  const S = new Sculpt(), R = rng(7);

  // ---- helm: a molar crown worn as a barbute, its roots are the cheek guards
  const helmOuter = (x, y, z) => {
    const ax = Math.abs(x);
    let d = superE(x, y - 1.735, z - 0.012, 0.128, 0.128, 0.148, 2.9);
    d = smin(d, sdSphere(ax, y, z, 0.066, 1.835, 0.075, 0.052), 0.05);
    d = smin(d, sdSphere(ax, y, z, 0.064, 1.830, -0.062, 0.054), 0.05);
    d = smin(d, sdCapsule(ax, y, z, 0.088, 1.68, 0.095, 0.040, 1.515, 0.150, 0.046, 0.014), 0.05);
    d = smin(d, sdCapsule(ax, y, z, 0.075, 1.66, -0.095, 0.045, 1.49, -0.175, 0.05, 0.016), 0.06);
    d = smax(d, -sdCapsule(ax, y, z, 0, 1.872, -0.2, 0, 1.872, 0.2, 0.016), 0.03);
    d = smax(d, -sdCapsule(x, y, z, -0.2, 1.868, 0.008, 0.2, 1.868, 0.008, 0.013), 0.03);
    return d;
  };
  const slit = (x, y, z) => Math.min(sdBox(Math.abs(x), y, z, 0.048, 1.727 + Math.abs(x) * 0.12, 0.15, 0.047, 0.0105, 0.09, 0.006), sdBox(x, y, z, 0, 1.63, 0.16, 0.0085, 0.10, 0.09, 0.005));
  const helm = (x, y, z) => smax(smax(helmOuter(x, y, z), -superE(x, y - 1.725, z - 0.012, 0.112, 0.118, 0.131, 2.9), 0.006), -slit(x, y, z), 0.004);
  S.sdf(helm, [-0.17, 1.46, -0.22], [0.17, 1.92, 0.21], 0.0082, 'head', (x, y, z) => (slit(x, y, z) < 0.0085 && z > 0.06 ? M.gold : y > 1.852 && Math.min(Math.abs(x), Math.abs(z - 0.008)) < 0.012 ? M.gold : M.enamel), { ao: 0.04 });
  S.add(new THREE.SphereGeometry(0.102, 14, 10), 'head', { c: [0.004, 0.004, 0.01], m: 0, r: 1, g: 0, e: 0 }, { xf: new THREE.Matrix4().makeTranslation(0, 1.715, 0.0) });
  for (const s of [-1, 1]) S.add(new THREE.SphereGeometry(1, 10, 8), 'head', { c: [1, 0.72, 0.32], m: 0, r: 1, g: 5, e: 0 }, { xf: new THREE.Matrix4().compose(new V3(s * 0.043, 1.729, 0.104), new Q4(), new V3(0.017, 0.0065, 0.006)) });

  // ---- crest: rows of brush bristles
  for (let i = 0; i < 46; i++) {
    const u = i / 45, a = lerp(-0.62, 2.05, u), cy = 1.715, rr = 0.135 + 0.022 * Math.sin(u * 3.1);
    for (let j = -2; j <= 2; j++) {
      const len = (0.085 + 0.095 * Math.pow(Math.sin(clamp(u * 0.92 + 0.10) * Math.PI), 0.8)) * (1 - Math.abs(j) * 0.07) * lerp(0.93, 1.07, R());
      const g = new THREE.CylinderGeometry(0.0058, 0.0044, len, 4, 3); g.translate(0, len / 2, 0);
      const stripe = Math.floor(i / 6) % 2, tint = stripe ? [0.80, 0.92, 0.95] : [0.12, 0.55, 0.56];
      const m = new THREE.Matrix4().makeRotationX(-a + (R() - 0.5) * 0.05).multiply(new THREE.Matrix4().makeRotationZ(-j * 0.055 + (R() - 0.5) * 0.05));
      m.premultiply(new THREE.Matrix4().makeTranslation(j * 0.0098, cy + Math.cos(a) * rr, -Math.sin(a) * rr));
      S.add(g, (x, y, z) => ['head', 'crest', smooth((Math.hypot(y - cy, z) - rr) / 0.14)], (x, y, z) => { const k = clamp((Math.hypot(y - cy, z) - rr) / 0.17); return { c: tint.map((c) => c * lerp(0.35, 1.05, k)), m: 0, r: 0.55, g: 0, e: 0 }; }, { xf: m });
    }
  }
  S.tube(Array.from({ length: 12 }, (_, i) => { const a = lerp(-0.72, 2.12, i / 11); return [0, 1.715 + Math.cos(a) * 0.142, -Math.sin(a) * 0.142]; }), 0.017, 'head', M.gold);

  // ---- cuirass
  const cuir = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 1.335, -0.005, 0.205, 0.215, 0.148);
    d = smin(d, sdEllipsoid(x, y, z, 0, 1.13, 0, 0.150, 0.16, 0.118), 0.10);
    d = smin(d, sdEllipsoid(x, y, z, 0, 1.30, 0.085, 0.028, 0.17, 0.082), 0.07);
    d = smin(d, sdEllipsoid(Math.abs(x), y, z, 0.085, 1.385, 0.075, 0.075, 0.07, 0.07), 0.06);
    const groove = Math.abs(((y * 14.2) % 1 + 1) % 1 - 0.5); // lames at the waist
    if (y < 1.2) d += 0.006 * smooth((1.2 - y) / 0.05) * smooth(1 - groove * 7);
    return smax(d, 1.075 - y, 0.01);
  };
  S.sdf(cuir, [-0.24, 1.05, -0.18], [0.24, 1.58, 0.2], 0.0105, (x, y) => ['spine', 'chest', smooth((y - 1.08) / 0.16)],
    (x, y, z) => { const g = Math.abs(((y * 14.2) % 1 + 1) % 1 - 0.5); return y < 1.2 && g < 0.10 ? M.gold : M.enamel; });
  // a small gold tooth on the breast
  const badge = (x, y, z) => { const ax = Math.abs(x); let d = Math.hypot(Math.max(ax - 0.016, 0), (y - 1.405) * 1.05) - 0.022; d = smin(d, sdCapsule(ax, y, 0, 0.022, 1.395, 0, 0.017, 1.350, 0, 0.013, 0.006), 0.012); d = smax(d, -Math.hypot(ax, y - 1.352) + 0.010, 0.01); return smax(d, Math.abs(cuir(x, y, z)) - 0.008, 0.004); };
  S.sdf(badge, [-0.06, 1.32, 0.09], [0.06, 1.45, 0.21], 0.0045, 'chest', M.gold);

  // ---- cowl: the hem of the blanket, wound round the neck
  const cowl = (x, y, z) => {
    const a = Math.atan2(x, z), rx = 0.165, rz = 0.128, rr = Math.hypot(x / rx, z / rz), top = 1.505 - 0.028 * Math.cos(a) + 0.014 * Math.sin(a * 2 + 0.6);
    const q = (rr - 1) * 0.145, t = 0.050 + 0.010 * Math.sin(a * 3 + 1) + 0.005 * Math.sin(a * 11 + y * 50) + 0.006 * noise3(x * 14, y * 22, z * 14);
    let d = Math.hypot(q, (y - top) * 0.86) - t;
    d = smin(d, Math.hypot(q - 0.012, (y - top + 0.050) * 0.8) - t * 0.86, 0.018);
    return d * 0.8;
  };
  S.sdf(cowl, [-0.27, 1.36, -0.24], [0.27, 1.62, 0.24], 0.0105, (x, y, z) => ['chest', 'neck', 0.25 * smooth((y - 1.48) / 0.08)], (x, y, z, nx, ny) => ({ c: [0.40 + 0.08 * ny, 0.040 + 0.01 * ny, 0.042 + 0.01 * ny], m: 0, r: 0.95, g: 0, e: 0 }), { ao: 0.05 });

  // ---- pauldrons: stacked crowns
  const pauld = (k) => (x, y, z) => {
    const X = x - 0.262;
    let d = superE(X, y - 1.475, z, 0.098 * k, 0.078 * k, 0.112 * k, 2.6);
    for (const [cx, cz] of [[0.030, 0.052], [0.030, -0.052], [-0.035, 0.05], [-0.035, -0.05]]) d = smin(d, sdSphere(X, y, z, cx * k, 1.475 + 0.056 * k, cz * k, 0.036 * k), 0.035);
    d = smax(d, -sdCapsule(X, y, z, 0, 1.475 + 0.092 * k, -0.12, 0, 1.475 + 0.092 * k, 0.12, 0.014), 0.02);
    d = smax(d, 1.452 - y - X * 0.10, 0.008);
    for (let i = 0; i < 3; i++) {
      const yy = 1.425 - i * 0.042, r = (0.104 - i * 0.009) * k;
      let l = sdEllipsoid(X, y, z, 0.004, yy, 0, r * 0.93, 0.06, r * 1.06);
      l = smax(l, yy - 0.016 - y - X * 0.16, 0.004);
      d = Math.min(d, l);
    }
    return smax(d, -X - 0.075, 0.01);
  };
  const pm = (k) => (x, y, z) => { const X = x - 0.262; for (let i = 0; i < 4; i++) { const e = i ? 1.425 - (i - 1) * 0.042 - 0.016 - X * 0.16 : 1.452 - X * 0.10; if (Math.abs(y - e) < 0.0085) return M.gold; } return y > 1.475 + 0.068 * k && Math.abs(X) < 0.013 ? M.gold : M.enamel; };
  const pskin = (b) => (x, y) => ['chest', b, 0.45 + 0.45 * smooth((1.47 - y) / 0.10)];
  S.sdf(pauld(1.14), [0.14, 1.27, -0.16], [0.40, 1.62, 0.16], 0.009, pskin('armL'), pm(1.14));
  S.sdf(pauld(0.98), [0.14, 1.27, -0.14], [0.39, 1.60, 0.14], 0.009, pskin('armL'), pm(0.98), { mirror: true });

  // ---- arms
  const quilt = (y, k = 34) => 0.0035 * Math.sin(y * k * Math.PI);
  S.pair((x, y, z) => sdCapsule(x, y, z, 0.22, 1.47, 0, 0.22, 1.19, 0, 0.056, 0.046) - quilt(y), [0.14, 1.12, -0.08], [0.30, 1.54, 0.08], 0.0115, (x, y) => ['armL', 'foreL', 0.5 * smooth((1.22 - y) / 0.07)], M.cloth);
  S.pair((x, y, z) => { // elbow cop with a fan
    let d = sdEllipsoid(x, y, z, 0.22, 1.18, -0.008, 0.055, 0.058, 0.062);
    d = smin(d, sdEllipsoid(x, y, z, 0.278, 1.182, 0.0, 0.012, 0.052, 0.055), 0.02);
    return smax(d, z - 0.04, 0.01);
  }, [0.14, 1.09, -0.09], [0.31, 1.26, 0.08], 0.0085, ['armL', 'foreL', 0.5], (x, y, z) => (x > 0.268 && Math.hypot(y - 1.182, z) > 0.036 ? M.gold : M.enamel));
  S.pair((x, y, z) => { // vambrace and flared cuff
    const t = clamp((1.15 - y) / 0.21), r = lerp(0.051, 0.043, t) + 0.024 * Math.pow(smooth((t - 0.62) / 0.38), 1.6) + 0.004 * smooth(1 - Math.abs(t - 0.5) * 14);
    return smax(Math.hypot(x - 0.22, (z + 0.002) * 0.95) - r, Math.abs(y - 1.045) - 0.108, 0.006) * 0.9;
  }, [0.12, 0.91, -0.10], [0.32, 1.17, 0.10], 0.0085, 'foreL', (x, y) => (y < 0.951 || y > 1.143 || Math.abs(y - 1.045) < 0.006 ? M.gold : M.enamel));
  S.pair((x, y, z) => { // gauntlet, a closed fist round the grip (grip runs along z)
    const X = x - 0.22, Y = y - 0.835;
    let d = sdBox(X, Y, z, 0, 0.004, 0, 0.036, 0.044, 0.044, 0.024);
    for (let i = 0; i < 4; i++) d = smin(d, sdCapsule(X, Y, z, -0.010, -0.044, -0.033 + i * 0.022, 0.026, -0.036, -0.033 + i * 0.022, 0.0125), 0.006);
    d = smin(d, sdCapsule(X, Y, z, -0.034, 0.018, 0.020, -0.020, -0.030, 0.040, 0.013), 0.010);
    return smin(d, sdCapsule(X, Y, z, 0, 0.03, 0, 0, 0.095, 0, 0.032, 0.030), 0.02);
  }, [0.15, 0.75, -0.08], [0.29, 0.96, 0.08], 0.0072, 'handL', (x, y, z) => (y < 0.812 && Math.abs(((z + 0.044) / 0.022) % 1 - 0.5) > 0.42 ? M.iron : y > 0.90 ? M.leather : M.enamel), { thin: true });

  // ---- pelvis, belt, petals of the skirt
  S.sdf((x, y, z) => smin(sdEllipsoid(x, y, z, 0, 0.98, 0, 0.148, 0.125, 0.115), sdCapsule(Math.abs(x), y, z, 0.075, 0.93, 0, 0.105, 0.84, 0, 0.088, 0.084), 0.05), [-0.22, 0.74, -0.15], [0.22, 1.13, 0.15], 0.0135, (x, y) => ['hips', x > 0 ? 'legL' : 'legR', 0.75 * smooth((0.96 - y) / 0.14) * smooth(Math.abs(x) / 0.06)], M.cloth);
  S.sdf((x, y, z) => { const r = Math.hypot(x / 0.168, z / 0.135); return smax((r - 1) * 0.145 - 0.013, Math.abs(y - 1.062) - 0.024, 0.008) * 0.9; }, [-0.21, 1.02, -0.18], [0.21, 1.11, 0.18], 0.0095, ['hips', 'spine', 0.3], M.leather);
  S.sdf((x, y, z) => { const d = Math.hypot(x, y - 1.062); return smax(Math.abs(d - 0.026) - 0.007, Math.abs(z - 0.152) - 0.010, 0.006); }, [-0.05, 1.01, 0.12], [0.05, 1.115, 0.18], 0.006, ['hips', 'spine', 0.3], M.gold);
  const PET = 8;
  const petal = (x, y, z) => {
    const a = Math.atan2(x, z), t = clamp((1.05 - y) / 0.29), R0 = lerp(0.158, 0.252, Math.pow(t, 0.9)), rx = R0, rz = R0 * (z < 0 ? 0.74 : 0.86);
    const cell = (a / (Math.PI * 2)) * PET, f = Math.abs(cell - Math.round(cell)) * 2; // 0 middle of a petal, 1 gap
    const len = 0.79 + 0.075 * f * f;
    let d = Math.abs((Math.hypot(x / rx, z / rz) - 1) * R0 - 0.010 * (1 - f * f) - 0.003 * Math.sin(y * 150)) - 0.0105;
    d = smax(d, len - y, 0.006); d = smax(d, y - 1.05, 0.006);
    return smax(d, (f - lerp(0.99, 0.84, t)) * 0.10, 0.004) * 0.75;
  };
  S.sdf(petal, [-0.31, 0.76, -0.27], [0.31, 1.07, 0.27], 0.0080, (x, y, z) => ['hips', x > 0 ? 'legL' : 'legR', 0.62 * smooth((1.0 - y) / 0.2) * smooth(Math.abs(x) / 0.09)],
    (x, y, z) => { const a = Math.atan2(x, z), c = (a / (Math.PI * 2)) * PET, f = Math.abs(c - Math.round(c)) * 2; return y < 0.79 + 0.075 * f * f + 0.013 ? M.gold : M.enamel; }, { ao: 0.03, thin: true });

  // ---- legs
  S.pair((x, y, z) => sdCapsule(x, y, z, 0.11, 0.92, 0, 0.11, 0.50, 0, 0.088, 0.060) - quilt(y, 26), [0.0, 0.42, -0.11], [0.22, 1.0, 0.11], 0.0135, (x, y) => ['legL', 'shinL', 0.5 * smooth((0.55 - y) / 0.09)], M.cloth);
  S.pair((x, y, z) => { let d = sdCapsule(x, y, z, 0.112, 0.90, 0.004, 0.11, 0.56, 0.006, 0.106, 0.078); d = smax(d, -z - 0.012 + Math.abs(y - 0.72) * 0.1, 0.006); return smax(d, Math.abs(y - 0.70) - 0.135, 0.006); }, [-0.01, 0.55, -0.06], [0.235, 0.85, 0.13], 0.0095, 'legL', (x, y, z) => (y < 0.578 || z < 0.006 ? M.gold : M.enamel));
  S.pair((x, y, z) => { // knee: one more little cusp
    let d = sdEllipsoid(x, y, z, 0.11, 0.505, 0.022, 0.066, 0.070, 0.066);
    d = smin(d, sdSphere(x, y, z, 0.11, 0.512, 0.085, 0.020), 0.035);
    d = smin(d, sdEllipsoid(x, y, z, 0.180, 0.505, 0.0, 0.012, 0.045, 0.048), 0.02);
    return smax(d, -z - 0.02, 0.01);
  }, [0.02, 0.41, -0.07], [0.22, 0.60, 0.13], 0.0085, ['legL', 'shinL', 0.5], (x, y, z) => (x > 0.172 && Math.hypot(y - 0.505, z) > 0.03 ? M.gold : M.enamel));
  S.pair((x, y, z) => { // greave
    const t = clamp((0.47 - y) / 0.37), r = lerp(0.062, 0.046, t) + 0.012 * Math.sin(clamp(t * 1.5) * Math.PI) * (z < 0 ? 1 : 0.3);
    let d = Math.hypot(x - 0.11, z + 0.004) - r; d = smin(d, Math.hypot(x - 0.11, (z - r * 0.72) * 0.75) - 0.016, 0.03);
    return smax(d, Math.abs(y - 0.285) - 0.185, 0.006) * 0.9;
  }, [0.02, 0.085, -0.10], [0.20, 0.49, 0.10], 0.0098, 'shinL', (x, y) => (y < 0.114 || y > 0.455 ? M.gold : M.enamel));
  S.pair((x, y, z) => { // sabaton
    const t = clamp((z + 0.07) / 0.28), w = 0.047 + 0.012 * Math.sin(t * 2.6), h = lerp(0.092, 0.030, smooth(t * 1.05));
    let d = sdBox(x, y, z, 0.11 + 0.012 * t, h * 0.5, 0.065, w * (1 - 0.55 * t * t * t), h * 0.5, 0.145, 0.026);
    d = smin(d, sdCapsule(x, y, z, 0.11, 0.07, -0.005, 0.11, 0.13, -0.004, 0.05, 0.05), 0.03);
    const s = ((z * 24) % 1 + 1) % 1;
    return d + (z > 0.02 ? 0.004 * smooth(1 - Math.abs(s - 0.5) * 6) : 0);
  }, [0.03, -0.015, -0.10], [0.20, 0.17, 0.23], 0.0085, 'footL', (x, y, z) => (y < 0.012 ? M.leather : z > 0.02 && Math.abs((((z * 24) % 1) + 1) % 1 - 0.5) < 0.10 ? M.gold : M.enamel));

  // ---- the greatsword: a baby tooth drawn out into a blade, a crescent for a guard
  const G2 = [];
  const sec = (z, w, th, f) => { const h = th / 2; return [[0, w], [h, w * 0.45], [h * f, w * 0.16], [h * f, -w * 0.16], [h, -w * 0.45], [0, -w], [-h, -w * 0.45], [-h * f, -w * 0.16], [-h * f, w * 0.16], [-h, w * 0.45]].map(([x, y]) => [x, y, z]); };
  const rows = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, z = lerp(0.105, 1.31, t), tip = t > 0.86 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) : 1;
    const chip = 0.0022 * noise3(z * 22, 0, 3) + (Math.abs(z - 0.74) < 0.018 ? -0.007 : 0);
    rows.push(sec(z, Math.max(0.0006, (lerp(0.052, 0.040, t) + 0.009 * Math.sin(t * Math.PI) + chip) * tip), Math.max(0.0008, lerp(0.027, 0.017, t) * (0.25 + 0.75 * tip)), t < 0.80 ? 0.45 : 1));
  }
  for (let i = 0; i < 40; i++) for (let j = 0; j < 10; j++) { const k = (j + 1) % 10, a = rows[i][j], b = rows[i][k], c = rows[i + 1][k], d = rows[i + 1][j]; G2.push(...a, ...c, ...b, ...a, ...d, ...c); }
  const blade = new THREE.BufferGeometry(); blade.setAttribute('position', new THREE.Float32BufferAttribute(G2, 3)); blade.computeVertexNormals();
  S.add(blade, 'weapon', (x, y, z) => (Math.abs(y) < 0.0095 && z < 1.09 ? { c: [0.95, 0.66, 0.28], m: 0.9, r: 0.3, g: -2.2, e: 0 } : { c: [0.93, 0.90, 0.82], m: 0.12, r: 0.20, g: -0.32, e: 0.85 }));
  const crescent = (x, y, z) => { const r = Math.hypot(y, z - 0.215), t = lerp(0.020, 0.004, clamp(Math.abs(y) / 0.16)); return smax(Math.hypot(Math.abs(r - 0.145), x * 0.8) - t, z - 0.175, 0.01); };
  S.sdf((x, y, z) => smin(crescent(x, y, z), sdBox(x, y, z, 0, 0, 0.092, 0.020, 0.040, 0.026, 0.012), 0.02), [-0.04, -0.18, 0.04], [0.04, 0.18, 0.20], 0.0075, 'weapon', M.gold);
  S.sdf((x, y, z) => { const a = Math.atan2(y, x); return smax(Math.hypot(x, y) - 0.0165 - 0.0022 * Math.sin(a + z * 190), Math.abs(z + 0.09) - 0.165, 0.004); }, [-0.03, -0.03, -0.27], [0.03, 0.03, 0.09], 0.0065, 'weapon', M.leather);
  S.sdf((x, y, z) => { let d = superE(x, y, z + 0.285, 0.026, 0.030, 0.030, 2.6); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) d = smin(d, sdSphere(x, y, z, a * 0.013, b * 0.016, -0.312, 0.012), 0.01); return d; }, [-0.045, -0.05, -0.34], [0.045, 0.05, -0.24], 0.0058, 'weapon', M.gold);

  // ---- night-milk
  const bottle = [[0.001, 0], [0.028, 0.002], [0.031, 0.012], [0.031, 0.072], [0.024, 0.092], [0.013, 0.104], [0.013, 0.124]].map((p) => new THREE.Vector2(...p));
  S.add(new THREE.LatheGeometry(bottle, 14), 'flask', { c: [0.92, 0.95, 1.0], m: 0, r: 0.15, g: 0.55, e: 0 });
  S.add(new THREE.CylinderGeometry(0.017, 0.017, 0.016, 12), 'flask', M.gold, { xf: new THREE.Matrix4().makeTranslation(0, 0.128, 0) });
  return S.build();
}

// ---------------------------------------------------------------- the material: enamel cracks filled with gold, edge light, blade glow
function knightMaterial(U) {
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, clearcoat: 0.75, clearcoatRoughness: 0.18 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat; varying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat=aMat; vBind=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vMat; varying vec3 vBind; uniform float uGlow,uFlash,uDirt; uniform vec3 uGlowCol,uFlashCol,uRim,uFill; float kVein, kCrack;
vec3 kh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float kn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(kh(i).x,kh(i+vec3(1,0,0)).x,f.x),mix(kh(i+vec3(0,1,0)).x,kh(i+vec3(1,1,0)).x,f.x),f.y),mix(mix(kh(i+vec3(0,0,1)).x,kh(i+vec3(1,0,1)).x,f.x),mix(kh(i+vec3(0,1,1)).x,kh(i+1.).x,f.x),f.y),f.z);}
float kedge(vec3 p){vec3 i=floor(p),f=fract(p);float a=9.,b=9.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),d=g+kh(i+g)-f;float q=dot(d,d);if(q<a){b=a;a=q;}else if(q<b)b=q;}return sqrt(b)-sqrt(a);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
kVein=0.; kCrack=0.;
if(vMat.w>.05){ vec3 q=vBind+.018*vec3(kn(vBind*21.),kn(vBind.yzx*21.),kn(vBind.zxy*21.));
 float m=smoothstep(.44,.60,kn(vBind*5.5+4.)); kVein=(1.-smoothstep(.018,.045,kedge(q*8.5)))*m*vMat.w;
 kCrack=(1.-smoothstep(.0,.075,kedge(q*30.)))*vMat.w*smoothstep(.35,.7,kn(vBind*9.));
 float grime=kn(vBind*13.)*.6+kn(vBind*37.)*.4;
 diffuseColor.rgb*=mix(1.,.62+.55*grime,.55+.35*uDirt); diffuseColor.rgb*=1.-.30*kCrack-.25*uDirt*smoothstep(.45,.7,grime);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.58,.18),kVein); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(vMat.y+.14*kCrack+.10*uDirt*vMat.w,.26,kVein);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=max(vMat.x,kVein);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if(vMat.z>0.) totalEmissiveRadiance+=vColor.rgb*vMat.z; else totalEmissiveRadiance+=uGlowCol*(-vMat.z)*uGlow;
totalEmissiveRadiance+=uFlashCol*uFlash;`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=vMat.w;')
      .replace('#include <opaque_fragment>', `float kRim=pow(1.-saturate(dot(normalize(normal),normalize(vViewPosition))),3.2);
outgoingLight+=uRim*kRim*(.35+.65*smoothstep(-.4,.8,normal.y))*(.35+vMat.w*.65+vMat.x*.3);
outgoingLight+=diffuseColor.rgb*uFill*(.45+.55*smoothstep(-.7,.9,normal.y))*(.75+.25*vMat.w);
#include <opaque_fragment>`);
  };
  return mat;
}

// a light twin of the mesh that only throws the shadow: vertices of one bone that share a cell become one
function shadowTwin(g, cell = 0.027) {
  const P = g.attributes.position.array, B = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, I = g.index.array, n = P.length / 3, cells = new Map(), to = new Uint32Array(n), keep = [], ix = [];
  const c = (v) => (Math.floor(v / cell) + 100) & 255;
  for (let i = 0; i < n; i++) {
    const k = (c(P[i * 3]) + c(P[i * 3 + 1]) * 256 + c(P[i * 3 + 2]) * 65536) * 32 + B[i * 4]; let v = cells.get(k);
    if (v === undefined) { v = keep.length; cells.set(k, v); keep.push(i); }
    to[i] = v;
  }
  for (let i = 0; i < I.length; i += 3) { const a = to[I[i]], b = to[I[i + 1]], d = to[I[i + 2]]; if (a !== b && b !== d && a !== d) ix.push(a, b, d); }
  const pick = (A, s, T) => { const o = new T(keep.length * s); for (let i = 0; i < keep.length; i++) for (let j = 0; j < s; j++) o[i * s + j] = A[keep[i] * s + j]; return new THREE.BufferAttribute(o, s); };
  const t = new THREE.BufferGeometry(); t.setAttribute('position', pick(P, 3, Float32Array)); t.setAttribute('skinIndex', pick(B, 4, Uint16Array)); t.setAttribute('skinWeight', pick(W, 4, Float32Array)); t.setIndex(ix);
  return t;
}

// the child's blanket: patchwork of warm reds with stitched stars and moons, a frayed hem. The only red cloth in the blue night: you always find him
function blanketTexture() {
  const W = 512, H = 768, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), R = rng(21), cols = ['#a43c39', '#b54841', '#96332f', '#bf5348', '#a83e43', '#b84a4a', '#9b3834'];
  const nx = 6, ny = 9, sx = W / nx, sy = H / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(i * sx, j * sy, sx + 1, sy + 1);
    const cx = (i + 0.5 + (R() - 0.5) * 0.25) * sx, cy = (j + 0.5 + (R() - 0.5) * 0.25) * sy, k = R() * 1.55, big = lerp(0.62, 1.05, R());
    g.save(); g.translate(cx, cy); g.rotate((R() - 0.5) * 0.9); g.scale(big, big);
    g.fillStyle = k < 0.55 ? '#ffe3a8' : '#d3f1ea';
    if (k < 0.62) { g.beginPath(); for (let q = 0; q < 10; q++) { const r = q % 2 ? 11 : 26, a = (q / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); } else if (k < 0.82) { g.beginPath(); g.arc(0, 0, 24, 0.6, 5.4); g.arc(9, 0, 18, 5.1, 0.9, true); g.fill(); }
    g.restore();
    g.strokeStyle = 'rgba(255,222,196,.6)'; g.lineWidth = 2; g.setLineDash([8, 7]); g.strokeRect(i * sx + 6, j * sy + 6, sx - 12, sy - 12); g.setLineDash([]);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.10)'; g.fillRect(R() * W, R() * H, 1 + R() * 2, 3 + R() * 9); }
  const gr = g.createLinearGradient(0, H * 0.55, 0, H); gr.addColorStop(0, 'rgba(10,6,14,0)'); gr.addColorStop(1, 'rgba(14,8,14,.62)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'destination-out'; // tears
  for (let x = 0; x < W; x += 3) { const d = 14 + 34 * Math.abs(noise3(x * 0.021, 5, 1)) + 46 * Math.max(0, noise3(x * 0.013, 9, 2)) + R() * 16; g.fillRect(x, H - d, 3.5, d); }
  for (const [tx, ty, w, h] of [[120, 610, 9, 120], [372, 560, 12, 170], [300, 690, 8, 80]]) { g.beginPath(); g.moveTo(tx - w, H); g.lineTo(tx, ty); g.lineTo(tx + w, H); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------------------------------------------------------------- cloth
class Cape {
  constructor(U) {
    const W = (this.W = 13), H = (this.H = 15), n = W * H;
    this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.acc = 0; this.t = 0; this.fresh = true; this.wind = new V3(); this.seen = new V3();
    const uv = new Float32Array(n * 2), ix = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { uv[(j * W + i) * 2] = i / (W - 1); uv[(j * W + i) * 2 + 1] = 1 - j / (H - 1); }
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.MeshStandardMaterial({ map: blanketTexture(), side: THREE.DoubleSide, roughness: 0.93, metalness: 0, alphaTest: 0.5 });
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uRim: U.uRim, uFill: U.uFill, uFlash: U.uFlash, uFlashCol: U.uFlashCol });
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim,uFill,uFlashCol; uniform float uFlash;').replace('#include <opaque_fragment>', `float kRim=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),3.);\noutgoingLight+=uRim*kRim*.26*(.4+diffuseColor.rgb*2.)+diffuseColor.rgb*vec3(.34,.27,.27)+uFlashCol*uFlash*.6;\n#include <opaque_fragment>`); };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    // slung over the left shoulder: the sword arm and the back plate stay free, the hem climbs to the right
    this.anchors = Array.from({ length: W }, (_, i) => { const a = lerp(1.62, -0.62, i / (W - 1)); return new V3(Math.sin(a) * 0.238, 0.187 - 0.028 * Math.cos(a), -Math.cos(a) * 0.174 + 0.01); });
    this.rest = Array.from({ length: W }, (_, i) => lerp(1.26, 0.92, Math.pow(i / (W - 1), 1.3)) / (H - 1));
    this.wid = Array.from({ length: H }, (_, j) => lerp(0.46, 0.92, Math.pow(j / (H - 1), 0.8)) / (W - 1));
    this.back = Array.from({ length: H }, () => new THREE.Vector4()); this.top = new THREE.Vector4(); // half spaces the cloth may not leave
    this.pins = this.anchors.map(() => new V3());
    this.col = Array.from({ length: 11 }, () => ({ p: new V3(), r: 0 })); // world spheres
  }
  step(dt, gy) {
    const { W, H, p, o, pins, col } = this, h2 = dt * dt, w = this.wind;
    this.t += dt;
    for (let i = 0; i < W; i++) { p[i * 3] = pins[i].x; p[i * 3 + 1] = pins[i].y; p[i * 3 + 2] = pins[i].z; }
    for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 3, f = 0.982, gust = 0.6 + 0.6 * Math.sin(this.t * 1.7 + i * 0.35 + j * 0.5) + 0.35 * Math.sin(this.t * 4.3 + i * 0.9 - j * 0.6);
      const vx = (p[k] - o[k]) * f, vy = (p[k + 1] - o[k + 1]) * f, vz = (p[k + 2] - o[k + 2]) * f;
      o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
      p[k] += vx + w.x * gust * h2; p[k + 1] += vy + (-9.2 + w.y * gust) * h2; p[k + 2] += vz + w.z * gust * h2;
    }
    for (let it = 0; it < 5; it++) {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const a = j * W + i;
        if (j + 1 < H) this.link(a, a + W, this.rest[i], j === 0 ? 0 : 0.5);
        if (j + 2 < H) this.open(a, a + 2 * W, this.rest[i] * 1.62, j === 0 ? 0 : 0.5);
        if (i + 1 < W && j > 0) this.link(a, a + 1, this.wid[j], 0.5);
        if (j + 1 < H && i + 1 < W && j > 0) { const q = Math.hypot(this.rest[i], this.wid[j]); this.link(a, a + W + 1, q, 0.5, 0.35); this.link(a + 1, a + W, q, 0.5, 0.35); }
      }
      for (let k = W * 3; k < p.length; k += 3) {
        for (const c of col) { const dx = p[k] - c.p.x, dy = p[k + 1] - c.p.y, dz = p[k + 2] - c.p.z, d = dx * dx + dy * dy + dz * dz; if (d < c.r * c.r && d > 1e-8) { const s = c.r / Math.sqrt(d); p[k] = c.p.x + dx * s; p[k + 1] = c.p.y + dy * s; p[k + 2] = c.p.z + dz * s; } }
        const B = this.back[(k / 3 / W) | 0], T = this.top; let s = p[k] * B.x + p[k + 1] * B.y + p[k + 2] * B.z - B.w;
        if (s < 0) { p[k] -= B.x * s; p[k + 1] -= B.y * s; p[k + 2] -= B.z * s; o[k] -= B.x * s * 0.9; o[k + 1] -= B.y * s * 0.9; o[k + 2] -= B.z * s * 0.9; }
        s = p[k] * T.x + p[k + 1] * T.y + p[k + 2] * T.z - T.w; if (s > 0) { p[k] -= T.x * s; p[k + 1] -= T.y * s; p[k + 2] -= T.z * s; o[k] -= T.x * s * 0.8; o[k + 1] -= T.y * s * 0.8; o[k + 2] -= T.z * s * 0.8; }
        if (p[k + 1] < gy + 0.015) { p[k + 1] = gy + 0.015; o[k] += (p[k] - o[k]) * 0.4; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.4; }
      }
    }
  }
  link(a, b, rest, wa, stiff = 1) {
    const p = this.p; a *= 3; b *= 3;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, s = ((d - rest) / d) * stiff;
    p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa; const wb = 1 - wa;
    p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
  }
  open(a, b, least, wa) { // folds, but never into a ball
    const p = this.p; a *= 3; b *= 3; const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > least * least) return;
    const d = Math.sqrt(d2) || 1e-6, s = ((d - least) / d) * 0.6, wb = 1 - wa; p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa; p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
  }
  drape(back) { // hang it straight down behind him
    const { W, H, p, o, pins } = this;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, q = pins[i], s = j * this.rest[i], sp = 1 + 0.35 * (j / (H - 1)), m = pins[W >> 1]; p[k] = m.x + (q.x - m.x) * sp + back.x * s * 0.25; p[k + 1] = Math.max(0.03, q.y - s * 0.96); p[k + 2] = m.z + (q.z - m.z) * sp + back.z * s * 0.25; }
    o.set(p); this.fresh = false; this.seen.copy(pins[W >> 1]);
  }
  update(dt, inv, gy, back) {
    if (this.fresh) this.drape(back);
    const mx = this.pins[this.W >> 1], k0 = (this.W >> 1) * 3;
    if (Math.hypot(this.p[k0] - mx.x, this.p[k0 + 1] - mx.y, this.p[k0 + 2] - mx.z) > 1.4) this.drape(back);
    // half of his own travel is given to the cloth for free, so a sudden sprint does not throw it flat into the air
    const { p: P0, o: O0, seen } = this, q = 0.5, sx = (mx.x - seen.x) * q, sy = (mx.y - seen.y) * q * 0.5, sz = (mx.z - seen.z) * q; seen.copy(mx);
    if (Math.abs(sx) + Math.abs(sy) + Math.abs(sz) < 0.6) for (let k = this.W * 3; k < P0.length; k += 3) { P0[k] += sx; P0[k + 1] += sy; P0[k + 2] += sz; O0[k] += sx; O0[k + 1] += sy; O0[k + 2] += sz; }
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= 1 / 90) { this.step(1 / 90, gy); this.acc -= 1 / 90; }
    const P = this.geo.attributes.position, Nn = this.geo.attributes.normal, a = P.array, n = Nn.array, p = this.p, e = inv.elements, { W, H } = this;
    for (let k = 0; k < p.length; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; a[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; a[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const l = (j * W + Math.max(0, i - 1)) * 3, r = (j * W + Math.min(W - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * W + i) * 3, d = (Math.min(H - 1, j + 1) * W + i) * 3, k = (j * W + i) * 3;
      const ax = a[r] - a[l], ay = a[r + 1] - a[l + 1], az = a[r + 2] - a[l + 2], bx = a[d] - a[u], by = a[d + 1] - a[u + 1], bz = a[d + 2] - a[u + 2];
      const cx = by * az - bz * ay, cy = bz * ax - bx * az, cz = bx * ay - by * ax, s = 1 / (Math.hypot(cx, cy, cz) || 1); n[k] = cx * s; n[k + 1] = cy * s; n[k + 2] = cz * s;
    }
    P.needsUpdate = Nn.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the model
export function createHeroModel(G) {
  const root = new THREE.Group(); root.name = 'MilkKnight'; root.rotation.order = 'YXZ';
  const U = { uGlow: { value: 0 }, uGlowCol: { value: new THREE.Color(0.75, 0.9, 1.0) }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) }, uDirt: { value: 0 }, uRim: { value: new THREE.Color(0.62, 0.78, 1.0).multiplyScalar(0.62) }, uFill: { value: new THREE.Color(0.15, 0.19, 0.29) } };
  const bones = {}, list = NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.set(...BIND[n]); bones[n] = b; root.add(b); return b; });
  const skeleton = new THREE.Skeleton(list, NAMES.map((n) => new THREE.Matrix4().makeTranslation(-BIND[n][0], -BIND[n][1], -BIND[n][2])));
  const body = new THREE.SkinnedMesh(sculptKnight(), knightMaterial(U));
  body.frustumCulled = false; body.receiveShadow = true;
  root.add(body); body.bind(skeleton, new THREE.Matrix4());
  const shade = new THREE.SkinnedMesh(shadowTwin(body.geometry), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  shade.frustumCulled = false; shade.castShadow = true; shade.name = 'heroShadow'; root.add(shade); shade.bind(skeleton, new THREE.Matrix4());
  const cape = new Cape(U); root.add(cape.mesh);

  // his life, on a string: twenty milk teeth round the shoulders
  const TEETH = 20, toothGeo = meshSDF((x, y, z) => { let d = superE(x, y - 0.006, z, 0.0165, 0.0135, 0.0125, 2.5); const ax = Math.abs(x); d = smin(d, sdCapsule(ax, y, z, 0.008, -0.002, 0, 0.0055, -0.027, 0, 0.0085, 0.003), 0.008); return d; }, [-0.022, -0.035, -0.018], [0.022, 0.024, 0.018], 0.0032);
  const teeth = new THREE.InstancedMesh(toothGeo, new THREE.MeshStandardMaterial({ color: 0xfff6e2, roughness: 0.22, emissive: 0xffe2b0, emissiveIntensity: 0.22 }), TEETH);
  teeth.frustumCulled = false; bones.chest.add(teeth);
  const toothAt = [], tm = new THREE.Matrix4();
  for (let i = 0; i < TEETH; i++) {
    const a = ((i + 0.5) / TEETH) * Math.PI * 2, fx = Math.sin(a), fz = Math.cos(a);
    toothAt.push({ p: new V3(fx * 0.262, 0.150 - 0.055 * fz * (fz > 0 ? 1 : 0.55) - 0.008 * Math.abs(fx), fz * (fz > 0 ? 0.192 : 0.208)), q: new Q4().setFromEuler(new THREE.Euler(-0.35, a, 0, 'YXZ')), s: 1, want: 1 });
  }
  const placeTeeth = () => { for (let i = 0; i < TEETH; i++) { const t = toothAt[i]; teeth.setMatrixAt(i, tm.compose(t.p, t.q, V.setScalar(Math.max(0.0001, t.s * 1.12)))); } teeth.instanceMatrix.needsUpdate = true; };
  const V = new V3();
  // lose them front-back alternating so the gaps are seen from every side
  const order = Array.from({ length: TEETH }, (_, i) => (i * 7 + 3) % TEETH);

  const sock = (bone, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); bones[bone].add(o); return o; };
  const sockets = { bladeBase: sock('weapon', 0, 0, 0.16), bladeTip: sock('weapon', 0, 0, 1.30), handL: sock('handL', 0, 0, 0), handR: sock('handR', 0, 0, 0), chest: sock('chest', 0, 0.05, 0), head: sock('head', 0, 0.12, 0), flask: sock('flask', 0, 0.06, 0) };

  // ---- animation state
  const cur = new Float32Array(N), snap = new Float32Array(N), loco = new Float32Array(N), act = new Float32Array(N);
  cur.set(RELAX);
  let clip = null, clipName = null, T = 0, tw = 0.2, ta = 0.1, tr = 0.3, held = false, xf = 1, xfDur = 0.15, last = null;
  const vel = new V3(), velS = new V3(), accS = new V3(); let sprint = false, locked = false, speed = 0, gaitW = 0, phase = 0, guardW = 0, runW = 0, sprintW = 0, idleT = 0, moving = 0;
  let flash = 0, flashDur = 0.1, glow = 0, glowT = 0, yawPrev = 0, yawRate = 0, crestA = 0, crestV = 0, crestB = 0, crestBV = 0; const headPrev = new V3();
  const hit = { p: 0, r: 0, pv: 0, rv: 0 };

  const wrap = (a) => { a %= 360; return a > 180 ? a - 360 : a < -180 ? a + 360 : a; };
  function begin(fade) { snap.set(cur); snap[CH.tumble] = wrap(snap[CH.tumble]); snap[CH.spin] = wrap(snap[CH.spin]); xf = 0; xfDur = Math.max(0.0001, fade); }

  const api = {
    root, bones, sockets, cape, HERO_CLIPS: CLIPS,
    get playing() { return clipName; }, get phase() { return clip ? T : 0; },
    setLocomotion(vx, vz, o = {}) { vel.set(vx, 0, vz); sprint = !!o.sprint; locked = !!o.locked; },
    play(name, o = {}) {
      const c = CLIPS[name]; if (!c) return false;
      clip = c; clipName = name; T = 0; held = false; last = name;
      const w0 = o.windup ?? c.w, a0 = o.active ?? c.a, r0 = o.recovery ?? c.r;
      const total = o.duration ? o.duration / (c.w + c.a + c.r) : 1;
      tw = Math.max(0.01, (o.duration ? c.w * total : w0)); ta = Math.max(0.01, (o.duration ? c.a * total : a0)); tr = Math.max(0.01, (o.duration ? c.r * total : r0));
      begin(o.fade ?? c.fade ?? clamp(tw * 0.6, 0.05, 0.16));
      return true;
    },
    stop(fade = 0.16) { if (!clip) return; begin(fade); clip = null; clipName = null; held = false; },
    hold(b) { held = !!b; },
    getBlade(a, b) { root.updateMatrixWorld(); sockets.bladeBase.getWorldPosition(a); sockets.bladeTip.getWorldPosition(b); },
    setGlow(k, color) { glowT = k; if (color !== undefined) U.uGlowCol.value.set(color); },
    flash(color = 0xffffff, sec = 0.12) { if (typeof color === 'number' && color <= 1 && color > 0) { color = 0xffffff; } U.uFlashCol.value.set(color); flash = 1; flashDur = sec; },
    impulse(x, z, k = 1) { hit.pv += z * 260 * k; hit.rv -= x * 260 * k; },
    setTeeth(n, max = 20) { const k = Math.round((n / max) * TEETH); for (let i = 0; i < TEETH; i++) toothAt[order[i]].want = i < k ? 1 : 0; U.uDirt.value = 0.9 * (1 - n / max); },
    reset() {
      clip = null; clipName = null; held = false; xf = 1; T = 0; cur.set(locked ? GUARD : RELAX); vel.set(0, 0, 0); velS.set(0, 0, 0); accS.set(0, 0, 0); gaitW = 0; flash = 0; glow = glowT = 0; hit.p = hit.r = hit.pv = hit.rv = 0;
      feet[0].fresh = feet[1].fresh = true; cape.fresh = true; shown = -1; api.setTeeth(20, 20); for (const t of toothAt) t.s = 1; placeTeeth();
    },
    update,
  };

  // ---- feet that stay where they were put
  const feet = [1, -1].map((side) => ({ side, w: new V3(), yaw: 0, y: 0, pitch: 0, u: 1, from: new V3(), fy: 0, dur: 0.18, lift: 0.08, fresh: true, down: true }));

  function gait(dt, out) { // writes a locomotion pose for the current velocity
    speed = velS.length();
    const want = speed > 0.25 ? 1 : 0;
    gaitW = damp(gaitW, want, want ? 14 : 11, dt);
    runW = damp(runW, smooth((speed - 2.6) / 2.0), 9, dt); sprintW = damp(sprintW, sprint && speed > 4 ? 1 : 0, 7, dt); guardW = damp(guardW, locked && !(sprint && speed > 3) ? 1 : 0, 8, dt);
    idleT += dt;
    for (let i = 0; i < N; i++) out[i] = lerp(RELAX[i], GUARD[i], guardW);
    const br = Math.sin(idleT * 1.75), H = CH;
    out[H.hip + 1] += br * 0.0045; out[H.tor] += br * 1.1; out[H.hr + 1] += br * 0.006; out[H.hl + 1] += br * 0.006; out[H.head] -= br * 0.8; out[H.tor + 1] += Math.sin(idleT * 0.61) * 1.6;
    if (gaitW < 0.002) return;
    const stride = lerp(1.25, lerp(2.5, 3.5, sprintW), runW), duty = lerp(0.62, lerp(0.40, 0.34, sprintW), runW), cad = Math.max(speed, 0.6) / stride;
    phase = (phase + cad * dt) % 1;
    const dx = speed > 0.01 ? velS.x / speed : 0, dz = speed > 0.01 ? velS.z / speed : 1, half = (stride * duty) / 2, back = dz < -0.2 ? 1 : 0, w = gaitW;
    const base = new_(tmpA, out);
    for (let f = 0; f < 2; f++) {
      const o = f ? H.fr : H.fl, side = f ? -1 : 1; let p = (phase + (f ? 0.5 : 0)) % 1, s, y = 0, pit = 0;
      if (p < duty) { const q = p / duty; s = lerp(half, -half, q) - runW * half * 0.22; y = 0; pit = q > 0.55 ? smooth((q - 0.55) / 0.45) * lerp(26, 48, runW) * (back ? 0.3 : 1) : -smooth(1 - q / 0.22) * lerp(16, 4, runW) * Math.max(0, dz);
        if (!feet[f].down && w > 0.6) { feet[f].down = true; stepEvent(f); } } else {
        const q = (p - duty) / (1 - duty), e = smooth(q); s = lerp(-half - runW * half * 0.22, half - runW * half * 0.22, e); feet[f].down = false;
        y = lerp(0.085, lerp(0.30, 0.36, sprintW), runW) * Math.pow(Math.sin(Math.PI * Math.pow(q, 0.72)), 1.15); pit = lerp(lerp(26, 62, runW) * (back ? 0.3 : 1), -10 * Math.max(0, dz), smooth(q * 1.25)); }
      const nx = side * lerp(0.115, 0.075, runW * Math.abs(dz)), nz = -side * 0.10 * Math.abs(dx) * (1 - Math.abs(dz) * 0.5);
      out[o] = lerp(base[o], nx + dx * s * 0.92, w); out[o + 1] = lerp(base[o + 1], y, w); out[o + 2] = lerp(base[o + 2], nz + dz * s, w);
      out[o + 3] = lerp(base[o + 3], side * 7 + clamp(Math.atan2(dx, Math.abs(dz) + 0.35) / D2R, -48, 48) * 0.7 * (back ? -1 : 1), w); out[o + 4] = lerp(base[o + 4], pit, w);
    }
    const c1 = Math.sin(phase * Math.PI * 2), c2 = Math.cos(phase * Math.PI * 4 + (runW > 0.5 ? 0.4 : 0)), A = lerp(0.4, 1, runW);
    out[H.hip + 1] += w * (lerp(-0.045, -0.085, runW) - 0.03 * sprintW + c2 * lerp(0.014, -0.036, runW)); out[H.hip] += w * Math.cos(phase * Math.PI * 2) * 0.018;
    out[H.hrot] += w * dz * lerp(2, lerp(9, 17, sprintW), runW); out[H.hrot + 1] = lerp(out[H.hrot + 1], lerp(out[H.hrot + 1], 0, runW) - c1 * 9 * A * dz + dx * 14 * runW, w); out[H.hrot + 2] += w * (-dx * 5 * A + Math.cos(phase * Math.PI * 2) * 2.2);
    out[H.tor] += w * dz * lerp(2, lerp(8, 14, sprintW), runW); out[H.tor + 1] = lerp(out[H.tor + 1], lerp(out[H.tor + 1], 0, runW) + c1 * 14 * A * dz - dx * 8 * runW, w); out[H.tor + 2] += w * dx * -3 * A;
    // carry: a walk keeps the stance, a run lets the blade trail
    const tr = runW * w * lerp(1, 0.35, guardW * (1 - sprintW)) , R = RUN;
    for (const [k, n] of ARMCH) for (let i = 0; i < n; i++) out[H[k] + i] = lerp(out[H[k] + i], R[H[k] + i], tr);
    out[H.hr + 2] += w * -c1 * 0.05 * A; out[H.hr + 1] += w * Math.abs(c1) * 0.03 * A; out[H.hl + 2] += w * c1 * lerp(0.10, 0.24, runW) * dz; out[H.hl + 1] += w * lerp(0.0, 0.11, runW) * (0.5 + 0.5 * c1); out[H.head] -= w * 5 * runW;
  }
  const RUN = pose({ hr: [-0.37, -0.30, -0.10], bd: [-0.34, -0.30, -0.89], hl: [0.30, -0.20, 0.10], g: 0 }, RELAX), ARMCH = [['hr', 3], ['bd', 3], ['hl', 3], ['g', 1]];
  const tmpA = new Float32Array(N), new_ = (a, b) => { a.set(b); return a; };
  const stepPos = new V3();
  function stepEvent(f) { if (!G || !G.emit || G.state !== 'fight') return; const o = f ? CH.fr : CH.fl; stepPos.set(cur[o], 0, cur[o + 2]).applyMatrix4(root.matrixWorld); G.emit('player:step', { pos: stepPos.clone(), run: runW > 0.5 }); }

  function sample(c, t, out) { // cubic hermite through the keys
    const K = c.k; let i = 0; while (i < K.length - 1 && t > K[i + 1].t) i++;
    const a = K[i], b = K[Math.min(i + 1, K.length - 1)], d = b.t - a.t;
    if (d <= 0) { out.set(a.p); return; }
    const u = clamp((t - a.t) / d), u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (let n = 0; n < N; n++) out[n] = h00 * a.p[n] + h10 * d * a.v[n] + h01 * b.p[n] + h11 * d * b.v[n];
  }

  // ---- solver scratch
  const hipP = new V3(), qHip = new Q4(), qTor = new Q4(), qSpine = new Q4(), qChest = new Q4(), qHead = new Q4(), qA = new Q4(), qB = new Q4(), spineP = new V3(), chestP = new V3(), neckP = new V3(), headP = new V3();
  const e1 = new THREE.Euler(0, 0, 0, 'YXZ'), sh = new V3(), tg = new V3(), pole = new V3(), mid = new V3(), end = new V3(), dir = new V3(), bdir = new V3(), hx = new V3(), hy = new V3(), hz = new V3(), mB = new THREE.Matrix4(), grip = new V3(), wp = new V3(), t1 = new V3(), t2 = new V3(), inv = new THREE.Matrix4();
  const euler = (q, x, y, z) => q.setFromEuler(e1.set(x * D2R, y * D2R, z * D2R, 'YXZ'));
  const set = (n, p, q) => { bones[n].position.copy(p); bones[n].quaternion.copy(q); };
  function orient(q, down, fwd) { hy.copy(down).negate(); hz.copy(fwd).addScaledVector(hy, -fwd.dot(hy)); if (hz.lengthSq() < 1e-7) hz.set(hy.y, -hy.x, 0.01); hz.normalize(); hx.crossVectors(hy, hz); return q.setFromRotationMatrix(mB.makeBasis(hx, hy, hz)); }
  function aim(q, z, up) { hz.copy(z); hy.copy(up).addScaledVector(hz, -up.dot(hz)); if (hy.lengthSq() < 1e-6) hy.set(0, 1, 0.02).addScaledVector(hz, -hz.y); hy.normalize(); hx.crossVectors(hy, hz); return q.setFromRotationMatrix(mB.makeBasis(hx, hy, hz)); }
  function limb(a, target, l1, l2) { // pole must be set; fills mid and end
    dir.subVectors(target, a); let d = dir.length() || 1e-5; dir.multiplyScalar(1 / d); d = clamp(d, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9985);
    end.copy(a).addScaledVector(dir, d); const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), s = Math.sqrt(Math.max(0, 1 - c * c));
    pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-7) pole.set(0.01, 0, 1); pole.normalize();
    mid.copy(a).addScaledVector(dir, l1 * c).addScaledVector(pole, l1 * s);
  }

  function solve(p) {
    const H = CH;
    hipP.set(p[H.hip], 0.98 + p[H.hip + 1], p[H.hip + 2]);
    // never stretch a leg: drop the hips instead
    if (p[H.air] < 0.5) for (const o of [H.fl, H.fr]) { const hd = Math.hypot(p[o] * 0.8 - hipP.x, p[o + 2] - hipP.z), up = p[o + 1] + Math.max(0, Math.sin(Math.max(0, p[o + 4]) * D2R)) * 0.13 + 0.08, mx = Math.sqrt(Math.max(0.02, 0.853 * 0.853 - hd * hd)) + up + 0.04; if (hipP.y > mx) hipP.y = mx; }
    euler(qHip, p[H.hrot] + hit.p * 0.35, p[H.hrot + 1], p[H.hrot + 2] + hit.r * 0.35); euler(qTor, p[H.tor] + hit.p, p[H.tor + 1], p[H.tor + 2] + hit.r);
    qSpine.copy(qHip).multiply(qA.identity().slerp(qTor, 0.45)); qChest.copy(qHip).multiply(qTor);
    spineP.set(0, 0.12, 0).applyQuaternion(qHip).add(hipP); chestP.set(0, 0.18, 0).applyQuaternion(qSpine).add(spineP);
    euler(qA, p[H.head], p[H.head + 1], p[H.head + 2]); qB.copy(qChest).multiply(qA); qHead.copy(qB).slerp(qA, clamp(p[H.hk])); const ang = qChest.angleTo(qHead); if (ang > 1.25) qHead.copy(qChest).slerp(t_q.copy(qA), 1.25 / ang);
    qA.copy(qChest).slerp(qHead, 0.5); neckP.set(0, 0.25, 0).applyQuaternion(qChest).add(chestP); headP.set(0, 0.08, 0.01).applyQuaternion(qA).add(neckP);
    set('hips', hipP, qHip); set('spine', spineP, qSpine); set('chest', chestP, qChest); set('neck', neckP, qA); set('head', headP, qHead);
    // sword hand
    tg.set(p[H.hr], p[H.hr + 1], p[H.hr + 2]).applyQuaternion(qChest).add(chestP); bdir.set(p[H.bd], p[H.bd + 1], p[H.bd + 2]).applyQuaternion(qChest).normalize();
    sh.set(-0.22, 0.19, 0).applyQuaternion(qChest).add(chestP); t1.subVectors(tg, sh); sh.addScaledVector(t1, 0.05 / Math.max(0.3, t1.length()));
    t2.subVectors(sh, tg).normalize(); hy.copy(t2).addScaledVector(bdir, -t2.dot(bdir)); if (hy.lengthSq() < 0.02) hy.add(t1.set(0, 0.2, 0)); hy.normalize(); wp.copy(tg).addScaledVector(hy, WRIST);
    pole.set(-0.55, -0.62, -0.55).applyQuaternion(qChest); limb(sh, wp, L_UARM, L_FARM);
    t1.subVectors(mid, sh).normalize(); t2.copy(pole).negate(); set('armR', sh, orient(qA, t1, t2)); t1.subVectors(end, mid).normalize(); set('foreR', mid, orient(qA, t1, t2));
    t2.subVectors(mid, end).normalize(); aim(qB, bdir, t2); grip.set(0, -WRIST, 0).applyQuaternion(qB).add(end); set('handR', grip, qB); set('weapon', grip, qB);
    // free or gripping hand
    const g = clamp(p[H.g]); tg.set(p[H.hl], p[H.hl + 1], p[H.hl + 2]).applyQuaternion(qChest).add(chestP); t1.copy(grip).addScaledVector(bdir, -0.155); tg.lerp(t1, g);
    sh.set(0.22, 0.19, 0).applyQuaternion(qChest).add(chestP); t1.subVectors(tg, sh); sh.addScaledVector(t1, 0.05 / Math.max(0.3, t1.length()));
    t2.subVectors(sh, tg).normalize(); wp.copy(tg).addScaledVector(t2, WRIST * 0.9); pole.set(0.6, -0.62, -0.5).applyQuaternion(qChest); limb(sh, wp, L_UARM, L_FARM);
    t1.subVectors(mid, sh).normalize(); t2.copy(pole).negate(); set('armL', sh, orient(qA, t1, t2)); t1.subVectors(end, mid).normalize(); orient(qA, t1, t2); set('foreL', mid, qA);
    if (g > 0.01) { t2.subVectors(mid, end).normalize(); aim(qB, bdir, t2); qA.slerp(qB, g); } t1.set(0, -WRIST, 0).applyQuaternion(qA).add(end); set('handL', t1, qA);
    // flask: at the belt, or in the left hand
    const fk = clamp(p[H.flask]); t2.set(0.176, -0.015, 0.055).applyQuaternion(qHip).add(hipP); euler(qB, 0, 0, -9).premultiply(qHip); if (fk > 0) { t1.set(0.012, -0.03, 0.02).applyQuaternion(qA).add(bones.handL.position); euler(t_q, 78, 0, 0).premultiply(qA); t2.lerp(t1, fk); qB.slerp(t_q, fk); } set('flask', t2, qB);
    // legs
    for (let f = 0; f < 2; f++) {
      const o = f ? H.fr : H.fl, s = f ? -1 : 1, yaw = p[o + 3], pit = p[o + 4]; euler(qB, pit, yaw, 0);
      if (pit >= 0) { t1.set(0, 0, 0.13).applyQuaternion(euler(qA, 0, yaw, 0)); t2.set(0, 0.08, -0.13).applyQuaternion(qB); } else { t1.set(0, 0, -0.06).applyQuaternion(euler(qA, 0, yaw, 0)); t2.set(0, 0.08, 0.06).applyQuaternion(qB); }
      tg.set(p[o], p[o + 1], p[o + 2]).add(t1).add(t2); sh.set(s * 0.11, -0.04, 0).applyQuaternion(qHip).add(hipP);
      pole.set(s * 0.22, 0.12, 1).applyQuaternion(qHip); t1.set(0, 0, 1).applyQuaternion(euler(qA, 0, yaw, 0)); pole.addScaledVector(t1, 0.8); limb(sh, tg, L_THIGH, L_SHIN);
      t2.copy(pole); t1.subVectors(mid, sh).normalize(); set(f ? 'legR' : 'legL', sh, orient(qA, t1, t2)); t1.subVectors(end, mid).normalize(); set(f ? 'shinR' : 'shinL', mid, orient(qA, t1, t2)); set(f ? 'footR' : 'footL', end, qB);
    }
    // whole-body tumble and spin
    const tum = p[H.tumble], spin = p[H.spin];
    if (Math.abs(tum) > 0.01 || Math.abs(spin) > 0.01) { euler(qA, tum, 0, 0); euler(qB, 0, spin, 0); t1.set(0, p[H.piv], 0.02); for (const b of list) { if (Math.abs(tum) > 0.01) { b.position.sub(t1).applyQuaternion(qA).add(t1); b.quaternion.premultiply(qA); } if (Math.abs(spin) > 0.01) { b.position.applyQuaternion(qB); b.quaternion.premultiply(qB); } } }
  }
  const t_q = new Q4();

  function placeFeet(dt, p, lockW) {
    root.updateMatrixWorld(); inv.copy(root.matrixWorld).invert(); const ry = root.rotation.y / D2R;
    for (let f = 0; f < 2; f++) {
      const F = feet[f], O = feet[1 - f], o = f ? CH.fr : CH.fl;
      t1.set(p[o], 0, p[o + 2]).applyMatrix4(root.matrixWorld); const wy = ry + p[o + 3];
      if (F.fresh || lockW < 0.5) { F.w.copy(t1); F.yaw = wy; F.u = 1; F.fresh = false; if (lockW <= 0.001) continue; if (lockW < 0.5) { continue; } }
      if (F.u >= 1) {
        const err = Math.hypot(t1.x - F.w.x, t1.z - F.w.z), dy = Math.abs(wrap(wy - F.yaw));
        if (err > 1.6) { F.w.copy(t1); F.yaw = wy; } else if ((err > (clip ? 0.13 : 0.10) || dy > 24) && (O.u >= 0.75 || err > 0.42)) { F.u = 0; F.from.copy(F.w); F.fy = F.yaw; F.dur = clamp(0.25 - err * 0.16, 0.10, 0.24); F.lift = Math.min(0.045 + err * 0.12, 0.15); }
      }
      let lift = 0, pit = p[o + 4];
      if (F.u < 1) { F.u = Math.min(1, F.u + dt / F.dur); const e = smooth(F.u); F.w.x = lerp(F.from.x, t1.x, e); F.w.z = lerp(F.from.z, t1.z, e); F.yaw = F.fy + wrap(wy - F.fy) * e; lift = Math.sin(Math.PI * F.u) * F.lift; pit += Math.sin(Math.PI * F.u) * 16; if (F.u >= 1 && F.lift > 0.07) stepEvent(f); }
      t2.copy(F.w).applyMatrix4(inv); p[o] = lerp(p[o], t2.x, lockW); p[o + 2] = lerp(p[o + 2], t2.z, lockW); p[o + 1] = p[o + 1] + lift * lockW; p[o + 3] = lerp(p[o + 3], wrap(F.yaw - ry), lockW); p[o + 4] = pit;
    }
  }

  const STRIKES = new Set(['light1', 'light2', 'light3', 'light4', 'heavy', 'runAttack', 'rollAttack', 'riposte']); // the edge catches light while it can cut
  const out = new Float32Array(N); let shown = -1, heldT = 0;
  function update(dt) {
    dt = Math.min(dt, 0.06);
    const me = G?.player; heldT = held ? heldT + dt : 0;
    if (me && me.teeth !== undefined) { if (me.teeth !== shown) api.setTeeth(shown = me.teeth, 20); glowT = Math.max(me.coins >= 3 ? 0.6 : 0, clamp(heldT / 0.9) * 0.8, clipName === 'silver' ? 1.6 : 0, clip && STRIKES.has(clipName) && T > 0.8 && T < 2.15 ? 0.42 : 0); }
    if (dt > 0) {
      const k = 1 - Math.exp(-14 * dt); const px = velS.x, pz = velS.z; velS.lerp(vel, k);
      accS.x = damp(accS.x, (velS.x - px) / dt, 9, dt); accS.z = damp(accS.z, (velS.z - pz) / dt, 9, dt);
      const yr = wrap((root.rotation.y - yawPrev) / D2R) / dt; yawPrev = root.rotation.y; yawRate = damp(yawRate, clamp(yr, -400, 400), 8, dt);
      if (clip) {
        const seg = T < 1 ? tw : T < 2 ? ta : tr; let left = dt;
        T += left / seg; if (T > 1 && T - left / seg < 1) { if (held) T = 1; else T = 1 + (T - 1) * (tw / ta); } else if (T > 2 && T - left / seg < 2) T = 2 + (T - 2) * (ta / tr);
        if (T >= 3) { T = 3; if (!clip.stay) { begin(0.2); clip = null; clipName = null; } }
      }
      xf = Math.min(1, xf + dt / xfDur);
    }
    gait(dt, loco);
    if (clip) { sample(clip, T, act); if (held && T >= 1) { const j = Math.sin(idleT * 47) * 0.0035; act[CH.hr] += j; act[CH.hr + 1] -= j; act[CH.tor] += Math.sin(idleT * 5) * 0.6; }
      if (clip.upper) for (let i = CH.hip; i < CH.tor; i++) act[i] = loco[i] + (clip.dip ? act[i] - GUARD[i] : 0); if (clip.upper) for (let i = CH.fl; i < CH.tumble; i++) act[i] = loco[i]; out.set(act); } else out.set(loco);
    if (xf < 1) { const e = smooth(xf); for (let i = 0; i < N; i++) out[i] = lerp(snap[i], out[i], e); }
    cur.set(out);
    // weight shifts with acceleration and turning
    const lw = 1 - clamp(out[CH.air]); out[CH.hrot] += clamp(accS.z * 0.32, -9, 9) * lw; out[CH.hrot + 2] += (clamp(-accS.x * 0.32, -8, 8) - clamp(yawRate * 0.012 * speed * 0.3, -7, 7)) * lw;
    hit.pv += (-hit.p * 260 - hit.pv * 19) * dt; hit.p += hit.pv * dt; hit.rv += (-hit.r * 260 - hit.rv * 19) * dt; hit.r += hit.rv * dt;
    const full = clip && !clip.upper, lock = (full ? 1 : 1 - smooth(gaitW * 1.6)) * (1 - clamp(out[CH.air]));
    placeFeet(dt, out, lock);
    solve(out);
    // crest: a springy lag behind the head
    if (dt > 0) { t1.copy(bones.head.position).applyMatrix4(root.matrixWorld); t2.subVectors(t1, headPrev).multiplyScalar(1 / dt); headPrev.copy(t1); if (t2.lengthSq() > 900) t2.set(0, 0, 0); t2.applyQuaternion(qA.copy(root.quaternion).invert()); crestV += (-(crestA) * 190 - crestV * 13 + clamp(-t2.z, -9, 9) * 9) * dt; crestA += crestV * dt; crestBV += (-(crestB) * 190 - crestBV * 13 + clamp(t2.x, -9, 9) * 9) * dt; crestB += crestBV * dt; }
    t1.set(0, 0.11, -0.01).applyQuaternion(bones.head.quaternion).add(bones.head.position); euler(qA, clamp(crestA, -0.5, 0.5) / D2R, 0, clamp(crestB, -0.5, 0.5) / D2R).premultiply(bones.head.quaternion); set('crest', t1, qA);
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    // cape
    const mw = root.matrixWorld;
    for (let i = 0; i < cape.pins.length; i++) cape.pins[i].copy(cape.anchors[i]).applyQuaternion(bones.chest.quaternion).add(bones.chest.position).applyMatrix4(mw);
    const C = cape.col, put = (i, b, x, y, z, r) => { C[i].p.set(x, y, z).applyQuaternion(bones[b].quaternion).add(bones[b].position).applyMatrix4(mw); C[i].r = r; };
    put(0, 'chest', 0, 0.06, -0.02, 0.185); put(1, 'chest', 0.10, 0.10, -0.01, 0.15); put(2, 'chest', -0.10, 0.10, -0.01, 0.15); put(3, 'hips', 0, 0.10, 0, 0.18); put(4, 'hips', 0, -0.10, -0.02, 0.255); put(5, 'legL', 0, -0.20, 0, 0.13); put(6, 'legR', 0, -0.20, 0, 0.13); put(7, 'legL', 0, -0.38, 0, 0.10); put(8, 'legR', 0, -0.38, 0, 0.10); put(9, 'shinL', 0, -0.2, 0, 0.09); put(10, 'shinR', 0, -0.2, 0, 0.09);
    t1.set(0, 0, -1).applyQuaternion(root.quaternion); const wv = G?.arena?.wind; cape.wind.set(t1.x * 1.6 + 1.1 + (wv?.x || 0), 0.3 + (wv?.y || 0), t1.z * 1.6 + 0.5 + (wv?.z || 0));
    // the cloth lives behind his back: chest above, hips below, never over the shoulders
    qA.copy(root.quaternion).multiply(bones.chest.quaternion); qB.copy(root.quaternion).multiply(bones.hips.quaternion); hx.copy(bones.chest.position).applyMatrix4(mw); hy.copy(bones.hips.position).applyMatrix4(mw);
    t2.set(0, 0, -1).applyQuaternion(qA); hz.set(0, 0, -1).applyQuaternion(qB);
    for (let j = 0; j < cape.back.length; j++) { const e = smooth((j - 3) / 5), d = e > 0.99 ? 0.03 : 0.0; dir.copy(t2).lerp(hz, e).normalize(); pole.copy(hx).lerp(hy, e); cape.back[j].set(dir.x, dir.y, dir.z, dir.dot(pole) + d); }
    t2.set(0, 1, 0).applyQuaternion(qA); cape.top.set(t2.x, t2.y, t2.z, t2.dot(hx) + 0.27);
    cape.update(dt, inv, root.position.y * 0, t1);
    // teeth on the string pop off and back on
    let dirty = false; for (const t of toothAt) if (t.s !== t.want) { t.s = Math.abs(t.s - t.want) < 0.02 ? t.want : damp(t.s, t.want, t.want ? 9 : 26, dt); dirty = true; } if (dirty) placeTeeth();
    glow = damp(glow, glowT, 9, dt); U.uGlow.value = glow * (1 + 0.18 * Math.sin(idleT * 9)); flash = Math.max(0, flash - dt / flashDur); U.uFlash.value = flash * flash * 0.9;
  }

  placeTeeth(); update(0.016);
  return api;
}
