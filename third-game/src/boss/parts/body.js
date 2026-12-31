// Jointed porcelain body, corset, moth-fur mantle, hands with silver claws, and the great scaler she carries.
import * as THREE from 'three';
import { addRot } from '../../core/rot.js';
import { SkinBuilder, loft, ball, pipe, gridGeometry, sampleKeys, toothGeometry } from './shape.js';
import { DIM, FINGERS } from './rig.js';
import { mulberry } from '../../core/math.js';
import { coinGeometry } from '../../game/toothgeo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// Rose blush and shadow where doll joints meet.
const blush = (...ys) => (x, y, z, c) => {
  let k = 0;
  for (const j of ys) k = Math.max(k, 1 - Math.min(Math.abs(y - j) / 0.13, 1));
  c.setRGB(1 - 0.16 * k, 1 - 0.4 * k, 1 - 0.4 * k);
};
const JOINT = 0xb98f88;

// Flat silk that follows points, its face to the front, a little rounded and thinner at the edges.
const ribbon = (points, wide, rows = 8) => {
  const curve = new THREE.CatmullRomCurve3(points), t = V(0, 0, 0), side = V(0, 0, 0), c = V(0, 0, 0), up = V(0, 0, 1);
  return gridGeometry(6, rows, (u, v, p) => {
    const a = u * Math.PI * 2;
    curve.getPoint(v, c); curve.getTangent(v, t); side.crossVectors(up, t).normalize();
    p.copy(c).addScaledVector(side, Math.cos(a) * wide * 0.5); p.z += Math.sin(a) * 0.0035;
  }, { wrapU: true, uvScale: [0.05, 0.3], flip: true });
};

export function buildBody(rig, mats) {
  const skin = new SkinBuilder(rig), silver = new SkinBuilder(rig), satin = new SkinBuilder(rig);
  const D = DIM;

  // arms
  for (const k of ['L', 'R']) {
    skin.add(ball(0.122, 18), 'upperArm' + k, { color: JOINT });
    skin.add(loft([[-0.05, 0.02], [-0.055, 0.1], [-0.13, 0.112], [-0.3, 0.098], [-0.55, 0.08], [-0.8, 0.068], [-0.93, 0.074], [-0.985, 0.066], [-0.99, 0.02]], { rows: 26 }),
      'upperArm' + k, { color: blush(-0.06, -0.98) });
    skin.add(ball(0.076, 14), 'foreArm' + k, { color: JOINT });
    skin.add(loft([[-0.045, 0.02], [-0.05, 0.066], [-0.13, 0.078], [-0.27, 0.083, 0.076], [-0.5, 0.066, 0.06], [-0.8, 0.047, 0.043], [-0.98, 0.045, 0.04], [-1.045, 0.046, 0.04], [-1.05, 0.01]], { rows: 28 }),
      'foreArm' + k, { color: blush(-0.05, -1.05) });
    // cuff and bangles
    for (const [y, r] of [[-0.86, 0.058], [-0.9, 0.062], [-0.94, 0.06]]) silver.add(new THREE.TorusGeometry(r, 0.009, 8, 28), 'foreArm' + k, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
    silver.add(loft([[-0.02, 0.1], [0.0, 0.115], [0.035, 0.118], [0.06, 0.1]], { rows: 6 }), 'foreArm' + k, { at: [0, 0.02, 0] });

    // fine silver seams where the doll is jointed
    for (const [j, y, r] of [['upperArm', -0.135, 0.1135], ['upperArm', -0.15, 0.1125], ['foreArm', -0.135, 0.079]]) silver.add(new THREE.TorusGeometry(r, 0.0042, 4, 24), j + k, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });

    // hand: fan-shaped palm with tendons on its back, five fingers of three pieces, the last one a claw
    skin.add(ball(0.046, 14), 'hand' + k, { color: JOINT });
    silver.add(new THREE.TorusGeometry(0.043, 0.0045, 6, 24), 'hand' + k, { at: [0, -0.034, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1] });
    skin.add(loft([[-0.026, 0.02], [-0.032, 0.038, 0.032], [-0.075, 0.056, 0.033], [-0.13, 0.077, 0.034], [-0.19, 0.088, 0.031], [-0.235, 0.084, 0.025], [-0.262, 0.068, 0.016], [-0.268, 0.01]], {
      rows: 18, seg: 30,
      mod: (th, v, p) => {
        const w = sm(0.15, 0.75, v), x = p.x * (k === 'L' ? 1 : -1);
        if (p.z < 0) for (const f of [0.062, 0.022, -0.022, -0.06]) p.z -= 0.0085 * w * Math.exp(-(((x - f * (0.35 + 0.65 * v)) / 0.0085) ** 2)); // tendons
        else p.z -= 0.013 * Math.sin(Math.min(v * 1.15, 1) * Math.PI) * Math.exp(-((p.x / 0.045) ** 2)); // hollow of the palm
        if (p.z > 0 && x > 0.02) p.z += 0.012 * Math.exp(-(((v - 0.4) / 0.22) ** 2)) * sm(0.02, 0.05, x); // ball of the thumb
      },
    }), 'hand' + k, { color: (x, y, z, c) => {
      blush(-0.02, -0.25)(x, y, z, c);
      const xx = x * (k === 'L' ? 1 : -1); let g = 0;
      if (z < 0) for (const f of [0.042, 0, -0.041]) g = Math.max(g, Math.exp(-(((xx - f) / 0.009) ** 2)) * sm(-0.1, -0.2, y));
      c.r *= 1 - 0.14 * g; c.g *= 1 - 0.3 * g; c.b *= 1 - 0.24 * g;
    } });
    FINGERS.forEach((f, i) => {
      const n = `finger${k}${i}`, r = i === 0 ? 0.0235 : i === 4 ? 0.0185 : 0.0205;
      // a slim bone between two knuckles, its joint a ball in a thin silver socket
      const bone = (joint, len, r0, r1) => {
        skin.add(ball(r0 * 1.04, 9), joint, { color: JOINT });
        silver.add(new THREE.TorusGeometry(r0 * 0.93, 0.0026, 4, 10), joint, { at: [0, -r0 * 0.62, 0], rot: [Math.PI / 2, 0, 0] });
        skin.add(loft([[-r0 * 0.55, r0 * 0.5], [-r0 * 0.62, r0 * 0.94], [-r0 * 1.3, r0 * 0.96], [-len * 0.52, (r0 + r1) * 0.385, (r0 + r1) * 0.4], [-len * 0.82, r1 * 0.9, r1 * 0.94, 0, -0.001], [-len + r1 * 0.62, r1 * 0.96], [-len + r1 * 0.5, r1 * 0.4]], { seg: 10, rows: 10 }), joint, { color: blush(0, -len) });
      };
      bone(n + 'a', f.len[0], r, r * 0.88);
      bone(n + 'b', f.len[1], r * 0.88, r * 0.78);
      skin.add(ball(r * 0.82, 9), n + 'c', { color: JOINT });
      // the claw: a chased thimble, then a ridged talon that hooks towards the palm
      const L = f.len[2];
      for (const [y, q] of [[-0.004, 1.02], [-L * 0.2, 0.99], [-L * 0.24, 0.96]]) silver.add(new THREE.TorusGeometry(r * q * 0.9, 0.0034, 4, 12), n + 'c', { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
      silver.add(loft([[0.002, r * 0.7], [-0.006, r * 0.96], [-L * 0.2, r * 0.9, r * 0.9, 0, 0.0], [-L * 0.45, r * 0.72, r * 0.74, 0, -0.002], [-L * 0.75, r * 0.46, r * 0.5, 0, 0.004], [-L * 1.0, r * 0.2, r * 0.24, 0, 0.019], [-L * 1.17, 0.0008, 0.0008, 0, 0.037]], {
        seg: 10, rows: 15,
        mod: (th, v, p) => { if (v > 0.22 && p.z < 0) p.z -= 0.0035 * Math.exp(-((p.x / 0.0045) ** 2)) * (1 - v); }, // a keel along the back
      }), n + 'c', { color: (x, y, z, c) => { const g = y > -L * 0.24 ? 0.62 + 0.38 * Math.sign(Math.sin(Math.atan2(z, x) * 7)) : 0.8 + 0.2 * sm(-L * 0.2, -L, y); c.setRGB(g, g, g); } });
    });

    // gathered silk above the elbow: here the sleeve is tied, and falls from it
    satin.add(loft([[-0.66, 0.083], [-0.68, 0.096], [-0.7, 0.088], [-0.72, 0.089], [-0.78, 0.13], [-0.85, 0.146], [-0.92, 0.133], [-0.95, 0.116], [-0.955, 0.09]], {
      seg: 72, rows: 12,
      mod: (th, v, p) => { const g = (Math.sin(th * 14) * 0.6 + Math.sin(th * 23 + 1) * 0.4) * 0.07 * Math.sin(Math.min(1, v * 1.02) * Math.PI) ** 0.7; p.x *= 1 + g; p.z *= 1 + g; },
    }), 'upperArm' + k, { color: (x, y, z, c) => { const g = 0.62 + 0.5 * sm(0.115, 0.152, Math.hypot(x, z)), band = y > -0.725 ? 0.72 : 1; c.setRGB(0.42 * g * band, 0.335 * g * band, 0.345 * g * band); } });
    silver.add(new THREE.TorusGeometry(0.0915, 0.0075, 5, 26), 'upperArm' + k, { at: [0, -0.713, 0], rot: [Math.PI / 2, 0, 0] });

    // legs, en pointe
    skin.add(ball(0.15, 16), 'thigh' + k, { color: JOINT });
    skin.add(loft([[-0.06, 0.03], [-0.07, 0.135], [-0.25, 0.145], [-0.65, 0.115], [-1.05, 0.085], [-1.2, 0.09], [-1.24, 0.03]], { rows: 22 }), 'thigh' + k, { color: blush(-0.06, -1.22) });
    skin.add(ball(0.088, 14), 'shin' + k, { color: JOINT });
    skin.add(loft([[-0.05, 0.03], [-0.06, 0.08], [-0.3, 0.095, 0.1, 0, -0.02], [-0.65, 0.07, 0.072, 0, -0.012], [-1.05, 0.045], [-1.2, 0.047], [-1.22, 0.01]], { rows: 22 }), 'shin' + k, { color: blush(-0.05, -1.2) });
    skin.add(ball(0.046, 10), 'foot' + k, { color: JOINT });
    satin.add(loft([[0.02, 0.05, 0.05], [-0.06, 0.06, 0.075, 0, 0.03], [-0.17, 0.056, 0.06, 0, 0.05], [-0.28, 0.04, 0.036, 0, 0.055], [-0.33, 0.032, 0.03, 0, 0.055], [-0.335, 0]], { rows: 14 }), 'foot' + k, { color: 0xffffff });
    silver.add(loft([[-0.29, 0.04, 0.038], [-0.34, 0.034, 0.032], [-0.47, 0.008], [-0.5, 0]], { seg: 10, rows: 10 }), 'foot' + k, { at: [0, 0, 0.055] });
  }

  // torso, root space, bends along the spine
  const Y = { hips: D.hipsY, spine: D.hipsY + D.spine, chest: D.hipsY + D.spine + D.chest };
  Y.neck = Y.chest + D.neck; Y.head = Y.neck + D.head;
  const spineBlend = (y) => {
    const a = sm(Y.hips + 0.05, Y.spine + 0.12, y), b = sm(Y.spine + 0.1, Y.chest + 0.1, y);
    return ['hips', 1 - a, 'spine', a * (1 - b), 'chest', a * b];
  };
  const armBlend = (y, x) => {
    const k = sm(0.3, 0.62, Math.abs(x)) * 0.35;
    return ['chest', 1 - k, x > 0 ? 'clavL' : 'clavR', k];
  };
  const waist = [[2.52, 0.33, 0.27], [2.68, 0.345, 0.28], [2.88, 0.275, 0.225], [3.1, 0.198, 0.168], [3.22, 0.192, 0.163], [3.42, 0.235, 0.19], [3.62, 0.282, 0.226, 0, 0.012],
    [3.8, 0.302, 0.25, 0, 0.035], [3.92, 0.3, 0.235, 0, 0.03], [3.955, 0.285, 0.21, 0, 0.02]];
  // cups and a heart-shaped edge
  const shape = (p) => {
    if (p.z <= 0) return;
    const x = Math.abs(p.x), f = Math.min(p.z / 0.15, 1);
    p.z += 0.034 * f * Math.exp(-(((x - 0.125) / 0.085) ** 2) - ((p.y - 3.76) / 0.12) ** 2) - 0.012 * f * Math.exp(-((x / 0.035) ** 2) - ((p.y - 3.8) / 0.12) ** 2);
    p.y += f * sm(3.78, 3.955, p.y) * (0.05 * Math.exp(-(((x - 0.14) / 0.075) ** 2)) - 0.055 * Math.exp(-((x / 0.055) ** 2)));
  };
  // the skin of the corset at height y, x to the side, or at angle th; out: how far in front of it
  const ring = (y) => {
    let i = 0; while (i < waist.length - 2 && waist[i + 1][0] < y) i++;
    let a = i / (waist.length - 1), b = (i + 1) / (waist.length - 1);
    const keys = waist.map((k) => [k[0], k[1], k[2], k[4] ?? 0]), o = [];
    for (let n = 0; n < 18; n++) { const m = (a + b) / 2; sampleKeys(keys, m, o); if (o[0] < y) a = m; else b = m; }
    return o;
  };
  const front = (x, y, out = 0) => { const [, rx, rz, cz] = ring(y), p = V(x, y, cz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2))); shape(p); p.z += out; return p; };
  const open = (y) => 0.034 + 0.05 * sm(3.15, 3.95, y) + 0.03 * sm(3.1, 2.7, y); // half the width of the laced gap
  satin.add(loft(waist, {
    seg: 128, rows: 36,
    mod: (th, v, p) => { // two corded bones to a seam, silk stretched between them
      const s = Math.abs(((th * 8) / Math.PI + 0.5) % 1 - 0.5) / 0.5, r = 1 + 0.02 * Math.exp(-(((s - 0.16) / 0.09) ** 2)) - 0.012 * Math.exp(-((s / 0.06) ** 2));
      p.x *= r; p.z *= r; shape(p);
    },
  }), null, {
    blend: spineBlend,
    color: (x, y, z, c) => {
      const th = Math.atan2(z, x), s = Math.abs((((th + Math.PI * 2) * 8) / Math.PI + 0.5) % 1 - 0.5) / 0.5, bone = Math.exp(-(((s - 0.16) / 0.1) ** 2)), seam = Math.exp(-((s / 0.07) ** 2));
      const w = open(y), gap = z > 0 ? 1 - sm(w - 0.006, w + 0.006, Math.abs(x)) : 0, side = 0.72 + 0.28 * Math.abs(Math.sin(th));
      const k = side * (1 + 0.55 * bone - 0.55 * seam) * (0.85 + 0.35 * sm(2.9, 3.8, y));
      c.setRGB(0.135 * k, 0.052 * k, 0.07 * k);
      if (gap > 0) { const g = 0.8 - 0.3 * Math.abs(x) / w; c.lerp(new THREE.Color(0.4 * g, 0.31 * g, 0.31 * g), gap); } // pale silk under the laces
    },
  });
  const BASE = new THREE.Color(0.17, 0.066, 0.088), PEARL = new THREE.Color(0.55, 0.49, 0.47);
  // corded edges of the gap, eyelets, and a silk ribbon crossed through them
  const rungs = 10, y0 = 2.96, dy = 0.092;
  for (const s of [-1, 1]) {
    satin.add(pipe(Array.from({ length: 22 }, (_, i) => { const y = 2.72 + i * 0.0565; return front(s * (open(y) + 0.008), y, 0.004); }), 0.0095, { seg: 5, rows: 36 }), null, { blend: spineBlend, color: BASE });
    for (let i = 0; i < rungs; i++) {
      const y = y0 + i * dy, x = s * (open(y) + 0.026), at = front(x, y, 0.005);
      silver.add(new THREE.TorusGeometry(0.0092, 0.0034, 4, 9), null, { at: [at.x, at.y, at.z], rot: [0, x * 2.6, 0], blend: spineBlend });
      if (i === rungs - 1) continue;
      const to = -s * (open(y + dy) + 0.026), lift = s > 0 ? 0.017 : 0.012;
      satin.add(ribbon(Array.from({ length: 9 }, (_, j) => { const t = j / 8; return front(x + (to - x) * t, y + dy * t, 0.004 + lift * Math.sin(t * Math.PI) ** 0.6); }), 0.0165), null, { blend: spineBlend, color: PEARL });
    }
  }
  // the bow at the foot of the lacing: two loops, two long tails
  for (const s of [-1, 1]) {
    const z = front(0, 2.95).z + 0.012;
    satin.add(ribbon([V(0, 2.95, z + 0.012), V(s * 0.045, 2.985, z + 0.03), V(s * 0.1, 2.99, z + 0.022), V(s * 0.112, 2.95, z + 0.014), V(s * 0.07, 2.925, z + 0.02), V(0, 2.95, z + 0.014)], 0.03, 28), null, { blend: spineBlend, color: PEARL });
    satin.add(ribbon([V(0, 2.95, z + 0.014), V(s * 0.035, 2.88, z + 0.03), V(s * 0.04, 2.78, z + 0.055), V(s * 0.075, 2.66, z + 0.085), V(s * 0.07, 2.54, z + 0.12)], 0.026, 22), null, { blend: spineBlend, color: PEARL });
  }
  satin.add(ball(0.019, 12), null, { at: [0, 2.95, front(0, 2.95).z + 0.026], blend: spineBlend, color: PEARL });
  // a frill of lace along the top edge
  satin.add(gridGeometry(200, 3, (u, v, p) => {
    const th = u * Math.PI * 2, [, rx, rz, cz] = ring(3.945), wave = Math.sin(th * 34) * 0.55 + Math.sin(th * 21 + 1) * 0.45, out = 1.0 + 0.035 * v + 0.05 * v * wave;
    p.set(Math.cos(th) * rx * out, 3.945, cz + Math.sin(th) * rz * out); shape(p); p.y += v * (0.048 + 0.01 * Math.cos(th * 68));
  }, { wrapU: true, uvScale: [0.1, 0.1] }), null, { blend: spineBlend, color: (x, y, z, c) => { const g = 0.75 + 0.35 * sm(0, 0.03, Math.hypot(x / 0.3, z / 0.23) * 0.03); c.setRGB(0.56 * g, 0.5 * g, 0.48 * g); } });

  // waist chains: small beads, swagged in front, three milk teeth hang from the lowest
  const chain = (y, rx, rz, sag, r, beads) => pipe(Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2, f = Math.max(0, Math.sin(a));
    return V(Math.cos(a) * rx, y - sag * f ** 2, Math.sin(a) * rz);
  }), (t) => r * (0.45 + 0.75 * Math.abs(Math.sin(t * Math.PI * beads)) ** 0.7), { seg: 4, rows: beads * 3, closed: true });
  silver.add(chain(3.1, 0.218, 0.186, 0.02, 0.0095, 74), null, { blend: spineBlend });
  silver.add(chain(3.065, 0.232, 0.198, 0.06, 0.0075, 90), null, { blend: spineBlend });
  silver.add(chain(3.04, 0.246, 0.214, 0.13, 0.0075, 96), null, { blend: spineBlend });

  // shoulders and throat
  skin.add(loft([[4.76, 0.02], [4.75, 0.064, 0.066, 0, 0.006], [4.66, 0.066, 0.068, 0, 0.012], [4.5, 0.07, 0.07, 0, 0.012], [4.36, 0.092, 0.084, 0, 0.004], [4.27, 0.2, 0.125], [4.18, 0.4, 0.17], [4.08, 0.45, 0.2],
    [3.96, 0.4, 0.215, 0, 0.01], [3.84, 0.3, 0.22, 0, 0.03], [3.74, 0.24, 0.18, 0, 0.02], [3.72, 0.05]], { seg: 36, rows: 40 }), null, {
    blend: (y, x) => {
      const h = sm(Y.neck + 0.05, Y.head + 0.05, y), n = sm(Y.neck - 0.12, Y.neck + 0.1, y);
      const k = sm(0.26, 0.5, Math.abs(x)) * 0.4;
      return ['chest', (1 - n) * (1 - k), 'neck', n * (1 - h), 'head', n * h, x > 0 ? 'clavL' : 'clavR', (1 - n) * k];
    },
    color: (x, y, z, c) => { const k = sm(4.62, 4.8, y); c.setRGB(1 - 0.35 * k, 1 - 0.45 * k, 1 - 0.42 * k); },
  });
  for (const [y, r] of [[4.44, 0.086], [4.475, 0.08], [4.51, 0.077]]) silver.add(new THREE.TorusGeometry(r, 0.011, 8, 30), null, {
    at: [0, y, 0.012], rot: [Math.PI / 2, 0, 0], blend: () => ['neck', 1],
  });

  buildWeapon(silver);

  const body = skin.build(mats.porcelain), metal = silver.build(mats.silver), corset = satin.build(mats.satin);
  const mantle = buildMantle(rig, mats, armBlend);
  return { body, metal, corset, mantle };
}

// The scaler: +Y is the hook, -Y the mouth mirror. Marks in the vertex colour: blue above 1 = the part that lights up as a
// warning, red above 1 = the glass of the mirror, green 1.1 = engraved, green 1.3 = a real tooth set in the silver.
function buildWeapon(silver) {
  const top = DIM.weaponUp, low = -DIM.weaponDown;
  const plain = (v) => (x, y, z, c) => c.setRGB(v, v, v);
  const cut = (v = 0.9) => (x, y, z, c) => c.setRGB(v, 1.1, v), ivory = (x, y, z, c) => c.setRGB(0.9, 1.3, 0.9);
  const dark = (x, y, z, c) => c.setRGB(0.3, 0.31, 0.37);
  const lathe = (keys, seg = 20) => loft(keys, { seg, rows: keys.length * 2 });
  // barley-sugar staff in blackened silver: five flutes that wind upwards
  const twisted = (keys, rows, turn) => loft(keys, {
    seg: 30, rows, mod: (th, v, p) => { const k = 0.86 + 0.2 * Math.abs(Math.cos(th * 2.5 + p.y * turn)) ** 0.7; p.x *= k; p.z *= k; },
  });
  silver.add(twisted([[2.1, 0.066], [1.9, 0.064], [1.6, 0.068], [1.34, 0.066], [1.2, 0.062]], 40, 9), 'weapon', { color: dark });
  silver.add(twisted([[-0.78, 0.062], [-0.98, 0.06], [-1.22, 0.05]], 20, -9), 'weapon', { color: dark });
  silver.add(lathe([[1.16, 0.066], [1.12, 0.07], [0.98, 0.066], [0.84, 0.07], [0.76, 0.066]], 24), 'weapon', { color: cut() });
  silver.add(lathe([[-1.26, 0.05], [-1.34, 0.036], [-1.4, 0.046], [-1.44, 0.03], [-1.58, 0.02]], 14), 'weapon', { color: plain(0.9) });
  // knurled grip
  silver.add(loft([[0.72, 0.056], [0.6, 0.066], [0, 0.06], [-0.6, 0.066], [-0.72, 0.056]], {
    seg: 24, rows: 56,
    mod: (th, v, p) => { const k = 1 + 0.07 * Math.sign(Math.sin(th * 6 + v * 44) * Math.sin(th * 6 - v * 44)); p.x *= k; p.z *= k; },
  }), 'weapon', { color: plain(0.34) });
  // turned collars, each a fat bead between two fine ones
  for (const [y, r] of [[1.2, 0.088], [0.74, 0.092], [-0.74, 0.092], [-1.24, 0.07]]) {
    silver.add(lathe([[y + 0.052, r * 0.7], [y + 0.044, r * 0.92], [y + 0.03, r * 0.8], [y + 0.02, r * 1.02], [y, r * 1.12], [y - 0.02, r * 1.02], [y - 0.03, r * 0.8], [y - 0.044, r * 0.92], [y - 0.052, r * 0.7]], 24), 'weapon', { color: plain(1) });
  }
  // the hook grows out of a great molar, whose roots hold on to the staff
  silver.add(toothGeometry('molar', { seg: 28, rows: 20, root: 0.5 }), 'weapon', { at: [0, 2.14, -0.012], scale: [0.4, 0.42, 0.4], color: plain(0.95) });
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI / 2 + 0.6, long = i % 2 ? 0.62 : 0.8;
    silver.add(pipe(Array.from({ length: 7 }, (_, j) => { const t = j / 6, a = a0 + t * 2.3 + Math.sin(t * 9 + i) * 0.12, r = 0.05 + 0.032 * sm(0, 0.2, t) - 0.012 * t; return V(Math.cos(a) * r, 2.15 - t * long, Math.sin(a) * r); }),
      (t) => 0.034 * (1 - t) ** 0.7 + 0.004, { seg: 8, rows: 22 }), 'weapon', { color: plain(0.92) });
  }
  // six milk teeth in the collar beneath it
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26, x = Math.cos(a), z = Math.sin(a);
    silver.add(toothGeometry(i % 2 ? 'canine' : 'incisor', { seg: 9, rows: 9, root: 0.4 }), 'weapon', { at: [x * 0.098, 1.25, z * 0.098], rot: [0, Math.PI / 2 - a, 0], scale: 0.115, color: ivory });
  }

  // the hook: shank bows back, blade sweeps forward to a needle
  const path = new THREE.CatmullRomCurve3([V(0, 2.12, 0), V(0, 2.36, -0.13), V(0, 2.66, -0.14), V(0, 2.92, 0.08), V(0, top, 0.42), V(0, 2.93, 0.8), V(0, 2.74, 1.12), V(0, 2.45, 1.36)]);
  const t = V(0, 0, 0), n = V(0, 0, 0), c = V(0, 0, 0), len = path.getLength(), tint = [], flat = [];
  // from the knife edge (s 0) over bevel, engraved hollow and rib to the spine (s 1): how deep, how thick
  const cross = [[0, 1, 0], [0.3, 0.6, 0.5], [0.35, 0.54, 0.62], [0.4, 0.46, 0.6], [0.45, 0.4, 0.34], [0.6, 0, 0.36], [0.65, -0.08, 0.72], [0.8, -0.28, 1], [0.9, -0.42, 0.74], [1, -0.5, 0]];
  const blade = gridGeometry(40, 96, (u, v, p) => {
    path.getPointAt(v, c); path.getTangentAt(v, t);
    n.set(0, -t.z, t.y); // towards the inside of the hook
    const s = 1 - Math.abs(1 - 2 * u), side = u < 0.5 ? 1 : -1, k = sm(0.26, 0.4, v), th = u * Math.PI * 2;
    let i = 1; while (i < cross.length - 1 && cross[i][0] < s - 1e-6) i++;
    const A = cross[i - 1], B = cross[i], f = (s - A[0]) / (B[0] - A[0]);
    const tip = Math.pow(Math.max(1 - v, 0), 0.62), deep = THREE.MathUtils.lerp(0.04, 0.215 * tip + 0.004, k), wide = THREE.MathUtils.lerp(0.04, 0.04 * tip + 0.002, k);
    let d = A[1] + (B[1] - A[1]) * f;
    if (d < -0.2) d *= 1 + 0.42 * Math.abs(Math.sin(v * Math.PI * 17)) ** 0.6 * sm(0.36, 0.42, v) * sm(0.82, 0.66, v); // filed into beads along the back
    d = THREE.MathUtils.lerp(Math.cos(th), d, k) * deep;
    p.copy(c).addScaledVector(n, d);
    p.x += THREE.MathUtils.lerp(Math.sin(th), side * (A[2] + (B[2] - A[2]) * f), k) * wide;
    const hot = Math.max(k * sm(0.36, 0.22, s), sm(0.88, 0.97, v));
    tint.push(0.95, 0.95 + 0.15 * k * sm(0.4, 0.45, s) * sm(0.65, 0.6, s) * sm(0.96, 0.9, v), 1 + hot * 0.5);
    flat.push(Math.max(0, deep - d), v * len);
  }, { wrapU: true, flip: true });
  blade.attributes.uv.array.set(flat); // metres: from the edge, and along it
  let at = 0;
  silver.add(blade, 'weapon', { color: (x, y, z, col) => { col.setRGB(tint[at], tint[at + 1], tint[at + 2]); at += 3; } });
  // a spur on the back of it, and the wire that binds the shank
  silver.add(pipe([V(0, 2.52, -0.13), V(0, 2.7, -0.2), V(0, 2.86, -0.31), V(0, 2.97, -0.47)], (f) => 0.036 * (1 - f) ** 0.8 + 0.001, { seg: 10, rows: 18 }), 'weapon', { color: plain(0.95) });
  silver.add(pipe(Array.from({ length: 34 }, (_, i) => { const a = i * 1.25; path.getPointAt(0.105 + i * 0.0032, c); return V(c.x + Math.cos(a) * 0.045, c.y, c.z + Math.sin(a) * 0.045); }), 0.009, { seg: 4, rows: 100 }), 'weapon', { color: plain(0.8) });

  // mouth mirror
  const tilt = [0.42, 0, 0], rim = [0, low, 0.03];
  silver.add(pipe([V(0, -1.5, 0), V(0, -1.56, -0.02), V(0, -1.62, -0.035)], 0.024, { seg: 9, rows: 8 }), 'weapon');
  silver.add(new THREE.TorusGeometry(0.235, 0.024, 12, 56), 'weapon', { at: rim, rot: tilt, color: (x, y, z, col) => col.setRGB(0.9, 0.9, 1.22) });
  const e = new THREE.Euler(...tilt), bead = new THREE.SphereGeometry(0.017, 6, 4);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; c.set(Math.cos(a) * 0.268, Math.sin(a) * 0.268, 0).applyEuler(e); silver.add(bead, 'weapon', { at: [c.x, c.y + low, c.z + 0.03], color: plain(1) }); }
  silver.add(new THREE.CylinderGeometry(0.232, 0.232, 0.02, 40), 'weapon', { at: rim, rot: [tilt[0] + Math.PI / 2, 0, 0], color: (x, y, z, col) => col.setRGB(1.2, 1, 1) });
  silver.add(new THREE.SphereGeometry(0.235, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), 'weapon', { at: [0, low, 0.02], rot: [tilt[0] - Math.PI / 2, 0, 0], scale: [1, 0.3, 1], color: cut(0.75) });
}

// A moth's mane round the shoulders: seven rows of plumes over a dark lining, long on the shoulders, short at the throat.
function buildMantle(rig, mats, blend) {
  const seg = 44, rows = 14, rnd = mulberry(5);
  const base = loft([[4.4, 0.1, 0.1, 0, 0.01], [4.36, 0.17, 0.16, 0, 0.01], [4.27, 0.33, 0.235], [4.14, 0.5, 0.29], [3.99, 0.56, 0.31], [3.86, 0.5, 0.3, 0, 0.005], [3.78, 0.4, 0.27, 0, 0.01]], {
    seg, rows,
    mod: (th, v, p) => { // open at the front: a collar over bare porcelain
      const front = Math.max(0, Math.sin(th)) ** 2.2;
      p.y += (4.42 - 0.17 * v - p.y) * front * 0.95; p.z += (0.1 + 0.1 * v - p.z) * front * 0.75; p.y -= Math.max(0, -Math.sin(th)) * 0.12 * v;
      p.x *= 1.02; p.z += 0.012 * Math.sign(p.z);
    },
  });
  const P = base.attributes.position, N = base.attributes.normal, w0 = V(0, 0, 0);
  const read = (attr, u, v, out) => {
    const fi = (((u % 1) + 1) % 1) * seg, fj = Math.min(Math.max(v, 0), 1) * rows, i = Math.min(Math.floor(fi), seg - 1), j = Math.min(Math.floor(fj), rows - 1);
    out.set(0, 0, 0);
    for (const [a, b, k] of [[0, 0, (1 - fi + i) * (1 - fj + j)], [1, 0, (fi - i) * (1 - fj + j)], [0, 1, (1 - fi + i) * (fj - j)], [1, 1, (fi - i) * (fj - j)]]) out.addScaledVector(w0.fromBufferAttribute(attr, (j + b) * (seg + 1) + i + a), k);
    return out;
  };
  const b = new SkinBuilder(rig);
  for (let i = 0; i < P.count; i++) base.attributes.uv.setXY(i, 0.5, 0.86); // the lining shows the dark root of the plume
  b.add(base, null, { blend, color: 0x9a94a0 });
  const pos = [], nor = [], uv = [], idx = [], tone = [];
  const p = V(0, 0, 0), q = V(0, 0, 0), n = V(0, 0, 0), down = V(0, 0, 0), d0 = V(0, 0, 0), d1 = V(0, 0, 0), side = V(0, 0, 0), c = V(0, 0, 0), f = V(0, 0, 0), R = 6;
  [[0.0, 34], [0.11, 42], [0.23, 50], [0.36, 56], [0.5, 62], [0.64, 66], [0.79, 66], [0.95, 62]].forEach(([v, count], row) => {
    for (let i = 0; i < count; i++) {
      const u = (i + (row % 2) * 0.5 + (rnd() - 0.5) * 0.5) / count, vv = v + (rnd() - 0.5) * 0.05;
      read(P, u, vv, p); read(N, u, vv, n).normalize();
      down.copy(read(P, u, vv + 0.06, q)).sub(read(P, u, vv - 0.06, c)).normalize();
      const front = Math.max(0, Math.sin(u * Math.PI * 2)) ** 1.5, out = Math.min(Math.abs(p.x) / 0.55, 1);
      const len = (0.15 + 0.13 * out + 0.035 * row * (1 - 0.6 * front)) * (1 - 0.5 * front) * (0.8 + rnd() * 0.5), wide = (0.1 + 0.05 * out) * (1 - 0.3 * front) * (0.8 + rnd() * 0.45);
      side.crossVectors(down, n).normalize();
      const stray = (rnd() - 0.5) * 0.5;
      d0.copy(down).multiplyScalar(0.85).addScaledVector(n, 0.5 + rnd() * 0.3).addScaledVector(side, stray);
      d1.copy(down).multiplyScalar(0.95).addScaledVector(n, 0.02).addScaledVector(side, stray * 1.8); d1.y -= 0.45;
      const at = pos.length / 3, t0 = 0.82 + rnd() * 0.26;
      for (let k = 0; k < R; k++) {
        const t = k / (R - 1);
        c.copy(p).addScaledVector(n, -0.012).addScaledVector(d0, t * len).addScaledVector(q.subVectors(d1, d0), t * t * 0.5 * len);
        f.crossVectors(side, q.copy(d0).lerp(d1, t)).normalize(); if (f.dot(n) < 0) f.negate();
        const w = wide * 0.5 * (0.62 + 0.55 * Math.sin(Math.min(1, t * 1.25) * Math.PI));
        for (let e = -1; e <= 1; e++) {
          pos.push(c.x + side.x * e * w + f.x * (e ? 0 : w * 0.35), c.y + side.y * e * w + f.y * (e ? 0 : w * 0.35), c.z + side.z * e * w + f.z * (e ? 0 : w * 0.35));
          q.copy(f).multiplyScalar(0.55).addScaledVector(n, 0.6).addScaledVector(side, e * 0.7).normalize();
          nor.push(q.x, q.y, q.z); uv.push(0.5 + e * 0.5, 1 - t); tone.push(t0);
          if (k < R - 1 && e < 1) { const m = at + k * 3 + e + 1; idx.push(m, m + 3, m + 1, m + 1, m + 3, m + 4); }
        }
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  let k = 0;
  b.add(g, null, { blend, color: (x, y, z, col) => { const v = tone[k++]; col.setRGB(v, v * 0.98, v * 0.97); } });
  return b.build(mats.plume, { shadow: false });
}

// Five sockets on a chain across her breast; each stolen tooth lights one.
export function buildNecklace(rig, mats) {
  const chest = rig.joints.chest, group = new THREE.Group();
  const spots = [[-0.23, -0.12, 0.26], [-0.13, -0.25, 0.262], [0, -0.32, 0.258], [0.13, -0.25, 0.262], [0.23, -0.12, 0.26]];
  const chain = new THREE.Mesh(pipe([V(-0.3, 0.06, 0.24), ...spots.map((p) => V(p[0], p[1] + 0.055, p[2])), V(0.3, 0.06, 0.24)], (t) => 0.0085 * (0.35 + 0.75 * Math.abs(Math.sin(t * Math.PI * 44)) ** 0.7), { seg: 6, rows: 220 }), mats.plainSilver);
  group.add(chain);
  // a claw setting under every bead waits for its tooth
  for (const [i, p] of spots.entries()) {
    const cup = new THREE.Mesh(loft([[0.05, 0.004], [0.044, 0.011], [0.036, 0.007], [0.026, 0.019], [0.012, 0.027], [0.002, 0.029], [0.004, 0.022], [0.014, 0.004]], { seg: 20, rows: 20,
      mod: (th, v, q) => { if (v > 0.55) q.y -= 0.014 * Math.max(0, Math.cos(th * 5)) ** 2; } }), mats.plainSilver);
    cup.position.set(p[0], p[1], p[2] + 0.008); cup.rotation.z = (i - 2) * -0.12; group.add(cup);
  }
  const kinds = ['incisor', 'canine', 'molar', 'canine', 'incisor'];
  const teeth = spots.map((p, i) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.3, emissive: 0xbfe8ff, emissiveIntensity: 1.6, envMap: mats.env });
    const rot = addRot(m, { base: -0.1, height: 0.6 });
    const t = new THREE.Mesh(toothGeometry(kinds[i], { seg: 10, rows: 12 }), m);
    t.userData = { rot, bad: 0 };
    t.position.set(p[0], p[1], p[2] + 0.02);
    t.rotation.set(Math.PI + 0.1, 0, (i - 2) * -0.12);
    t.scale.setScalar(0.001);
    group.add(t);
    return t;
  });
  chest.add(group);
  // his shilling, worn at her throat the night after he has paid her with it
  const coin = new THREE.Mesh(coinGeometry(28), mats.shilling);
  coin.position.set(0, 0.03, 0.145); coin.rotation.set(Math.PI / 2 - 0.25, 0, 0); coin.scale.setScalar(0.001);
  coin.frustumCulled = false;
  rig.joints.neck.add(coin);
  return { group, teeth, coin };
}
