// Sculpting: signed distance shapes turned into smooth meshes, with shading baked into the vertices.
import * as THREE from 'three';

export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const sph = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
export const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
};
export const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2 = r1) => {
  const pax = x - ax, pay = y - ay, paz = z - az, bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - (r1 + (r2 - r1) * h);
};
export const box = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
export const torus = (x, y, z, cx, cy, cz, R, r) => { const q = Math.hypot(x - cx, z - cz) - R; return Math.hypot(q, y - cy) - r; };

// cheap 3D value noise for the sculpts
const H = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
export const noise3 = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(H(ix, iy, iz), H(ix + 1, iy, iz), fx), l(H(ix, iy + 1, iz), H(ix + 1, iy + 1, iz), fx), fy),
    l(l(H(ix, iy, iz + 1), H(ix + 1, iy, iz + 1), fx), l(H(ix, iy + 1, iz + 1), H(ix + 1, iy + 1, iz + 1), fx), fy), fz);
};

// Surface nets: f(x,y,z) -> distance. color(x,y,z,nx,ny,nz,ao) -> [r,g,b]
export function sculpt(f, min, max, cell, color, aoScale = 1) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const g = new Float32Array(nx * ny * nz), idx = new Int32Array(nx * ny * nz).fill(-1);
  let p = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[p++] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const pos = [], sx = 1, sy = nx, sz = nx * ny;
  const C = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * sy + k * sz; let m = 0;
    for (let c = 0; c < 8; c++) if (g[o + C[c]] < 0) m |= 1 << c;
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) {
      if (((m >> a) & 1) === ((m >> b) & 1)) continue;
      const ga = g[o + C[a]], gb = g[o + C[b]], t = ga / (ga - gb);
      x += (a & 1) + (((b & 1) - (a & 1)) * t); y += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); z += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t); n++;
    }
    idx[o] = pos.length / 3;
    pos.push(min[0] + (i + x / n) * cell, min[1] + (j + y / n) * cell, min[2] + (k + z / n) * cell);
  }
  const ind = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ind.push(a, c, b, a, d, c); else ind.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + j * sy + k * sz, s = g[o] < 0;
    if (s !== (g[o + sx] < 0)) quad(idx[o - sy - sz], idx[o - sz], idx[o], idx[o - sy], !s);
    if (s !== (g[o + sy] < 0)) quad(idx[o - sx - sz], idx[o - sx], idx[o], idx[o - sz], !s);
    if (s !== (g[o + sz] < 0)) quad(idx[o - sx - sy], idx[o - sy], idx[o], idx[o - sx], !s);
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 3), e = cell * 0.5;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
    let X = a - b - c + d, Y = -a - b + c + d, Z = -a + b - c + d; const L = Math.hypot(X, Y, Z) || 1; X /= L; Y /= L; Z /= L;
    nor[v * 3] = X; nor[v * 3 + 1] = Y; nor[v * 3 + 2] = Z;
    let ao = 0, w = 0.55; for (let s = 1; s <= 4; s++) { const h = s * s * cell * 0.9 * aoScale; ao += w * Math.max(0, h - f(x + X * h, y + Y * h, z + Z * h)) / h; w *= 0.72; }
    ao = Math.max(0.12, 1 - ao * 0.85);
    const cc = color ? color(x, y, z, X, Y, Z, ao) : [1, 1, 1];
    col[v * 3] = cc[0] * ao; col[v * 3 + 1] = cc[1] * ao; col[v * 3 + 2] = cc[2] * ao;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(ind);
  return geo;
}

// Every solid surface shares this: grain in the surface, worn edges, a soft rim so shapes read against the dark.
export const shared = { uTime: { value: 0 }, uPhase: { value: 0 }, uRim: { value: new THREE.Color(0.35, 0.5, 0.9) }, uDawn: { value: 0 } };
export const NOISE = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
export function surface({ color = 0xffffff, rough = 0.5, metal = 0, scale = 6, bump = 0.02, grime = 0.35, rim = 0.5, emissive = 0x000000, ei = 0, sss = 0, vc = true, side = THREE.FrontSide, extra = '', extraHead = '', uniforms = {}, env = 1, streak = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: vc, side, emissive, emissiveIntensity: ei, envMapIntensity: env });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wpp=instanceMatrix*wpp;
        #endif
        vWP=(modelMatrix*wpp).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOP;varying vec3 vWP;uniform float uTime,uPhase,uDawn;uniform vec3 uRim;${NOISE}${extraHead}
      float gN;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { vec3 q=vOP*${scale.toFixed(3)}; gN=vn(q)*.6+vn(q*vec3(2.7,${streak ? '.5' : '2.7'},2.7)+7.)*.4;
        roughnessFactor=clamp(roughnessFactor+(gN-.5)*.35,.06,1.);
        diffuseColor.rgb*=mix(1.,smoothstep(.15,.75,gN),${grime.toFixed(3)}); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec2 dH=vec2(dFdx(gN),dFdy(gN))*${bump.toFixed(4)};
        vec3 R1=cross(sy,normal),R2=cross(normal,sx);float det=dot(sx,R1);vec3 gr=sign(det)*(dH.x*R1+dH.y*R2);
        normal=normalize(abs(det)*normal-gr); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 vd=normalize(vViewPosition);float fr=pow(1.-clamp(dot(normal,vd),0.,1.),3.);
        totalEmissiveRadiance+=uRim*fr*${rim.toFixed(3)}*(.35+.65*clamp(normal.y*.5+.5,0.,1.))*diffuseColor.rgb;
        ${sss ? `totalEmissiveRadiance+=diffuseColor.rgb*vec3(.55,.42,.40)*${sss.toFixed(3)}*(.4+.6*fr);` : ''}
        ${extra} }`);
  };
  m.customProgramCacheKey = () => [scale, bump, grime, rim, sss, streak, extra, extraHead].join('|');
  return m;
}

export const mergeGeos = (list) => { // list of [geometry, matrix, colour?]
  const P = [], N = [], C = [], I = []; let base = 0; const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [g, m, c] of list) {
    const p = g.attributes.position, n = g.attributes.normal, cc = g.attributes.color; nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      if (cc) C.push(cc.getX(i) * (c ? c[0] : 1), cc.getY(i) * (c ? c[1] : 1), cc.getZ(i) * (c ? c[2] : 1)); else C.push(...(c || [1, 1, 1]));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + base); else for (let i = 0; i < p.count; i++) I.push(i + base);
    base += p.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setIndex(I);
  return geo;
};
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// A tooth. kind: 0 incisor, 1 canine, 2 molar. Crown up, root down, about 1 unit tall.
export function toothSDF(kind) {
  if (kind === 0) return (x, y, z) => { // incisor: flat blade
    const w = 0.24 + 0.10 * Math.min(1, Math.max(0, y)), d = 0.17 - 0.115 * Math.min(1, Math.max(0, y / 0.95));
    const c = box(x, y, z, 0, 0.42, 0.02 * y, w, 0.52, d, Math.min(0.09, d * 0.9)) + 0.012 * Math.cos(x * 26) * Math.max(0, y);
    return smin(c, cap(x, y, z, 0, 0.0, 0, 0, -0.75, -0.06, 0.19, 0.06), 0.18);
  };
  if (kind === 1) return (x, y, z) => { // canine: a fang
    const c = cap(x, y, z, 0, 0.12, 0, 0.0, 0.93, -0.08, 0.27, 0.035);
    return smin(smin(c, ell(x, y, z, 0, 0.22, 0.05, 0.25, 0.42, 0.22), 0.12), cap(x, y, z, 0, 0, 0, 0, -0.85, -0.1, 0.2, 0.05), 0.2);
  };
  return (x, y, z) => { // molar: four cusps, split root
    let c = box(x, y, z, 0, 0.30, 0, 0.36 - 0.05 * y, 0.36, 0.33 - 0.05 * y, 0.17);
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) c = smin(c, ell(x, y, z, a * 0.19, 0.58, b * 0.17, 0.17, 0.17, 0.16), 0.09);
    c = smax(c, -cap(x, y, z, -0.3, 0.76, 0, 0.3, 0.76, 0, 0.06), 0.1); c = smax(c, -cap(x, y, z, 0, 0.78, -0.3, 0, 0.78, 0.3, 0.06), 0.1);
    let r = cap(x, y, z, 0.16, 0.05, 0.08, 0.24, -0.72, 0.1, 0.17, 0.05); r = Math.min(r, cap(x, y, z, -0.16, 0.05, 0.08, -0.24, -0.72, 0.1, 0.17, 0.05)); r = smin(r, cap(x, y, z, 0, 0.05, -0.12, 0, -0.66, -0.2, 0.17, 0.05), 0.05);
    return smin(c, r, 0.14);
  };
}
export const ivory = (x, y, z) => { const r = Math.min(1, Math.max(0, 0.35 - y * 1.1)), t = Math.min(1, Math.max(0, y)); return [0.93 - r * 0.22 + t * 0.03, 0.88 - r * 0.32 + t * 0.06, 0.78 - r * 0.42 + t * 0.14]; };
export const toothGeo = (kind, cell = 0.05) => sculpt(toothSDF(kind), [-0.55, -1.0, -0.5], [0.55, 1.12, 0.5], cell, ivory);
