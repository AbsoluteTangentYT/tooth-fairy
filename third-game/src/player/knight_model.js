// Looks of the knight. A tin knight dressed in what falls under a bed: thimble helm, coat-button pauldron,
// a scrap of quilt for a cape, a darning needle for a sword, a birthday candle for a lamp.
// Everything is generated here: lofted plates skinned to the rig, painted textures, simulated cloth and thread.
import * as THREE from 'three';
import { plateTextures, dimpleNormal, dimpleMaps, quiltTextures, clothNormal, mailTextures, flameTexture } from './knight_textures.js';
import { Cape, Thread } from './knight_cloth.js';
import { addRot, rotAttribute, ROT_GLSL } from '../core/rot.js';

const { sin, cos, PI, abs, min, max, hypot, exp, sqrt } = Math;
const TAU = PI * 2, D = PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

const LAMP = 1.15;
const STEEL = [.60, .62, .68], STEEL2 = [.46, .48, .54], DARKSTEEL = [.20, .205, .235], BRASS = [.84, .55, .21], LEATHER = [.085, .045, .028], GAMB = [.055, .05, .075],
  CLOTH = [.16, .022, .028], PEARL = [.8, .76, .70];

// ------------------------------------------------------------------------------------------------ geometry
class Builder {
  constructor(boneList, bindPos) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.si = []; this.sw = []; this.tr = []; this.idx = []; this.bones = boneList; this.bind = bindPos; }
  // a sheet of points P(u,v) with smooth normals. o: {nu,nv,closed,color,shade(u,v),skin,at,uv:[su,sv],flip,us,vs,skip(i,j)}
  grid(fn, o) {
    const nu = o.nu, nv = o.nv, start = this.pos.length / 3, P = [], at = o.at ? this.bind[o.at] : [0, 0, 0], p = [0, 0, 0];
    const us = o.us || Array.from({ length: nu + 1 }, (_, i) => i / nu), vs = o.vs || Array.from({ length: nv + 1 }, (_, j) => j / nv);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { fn(us[i], vs[j], p); P.push(p[0], p[1], p[2]); }
    const W = nu + 1, get = (i, j, k) => P[(j * W + i) * 3 + k];
    // plates know where they end: metres along, metres up, height (below zero: fluted) and width (0: goes all the way round)
    let ls = null, lt = null, lu = 0, lv = 0;
    if (o.trim) {
      const run = (n, at) => { const l = [0]; for (let k = 1; k <= n; k++) { const a = at(k - 1), b = at(k); l.push(l[k - 1] + hypot(get(...b, 0) - get(...a, 0), get(...b, 1) - get(...a, 1), get(...b, 2) - get(...a, 2))); } return l; };
      ls = run(nu, (k) => [k, nv >> 1]); lt = run(nv, (k) => [0, k]); lu = ls[nu]; lv = lt[nv];
      const fit = max(1, Math.round(lu / .096)) * .096 / (lu || 1); lu *= fit; for (let i = 0; i <= nu; i++) ls[i] *= fit;
    }
    const sgn = o.flip ? -1 : 1, [su, sv] = o.uv || [1, 1];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let i0 = i - 1, i1 = i + 1; const j0 = max(0, j - 1), j1 = min(nv, j + 1);
      if (o.closed) { if (i0 < 0) i0 = nu - 1; if (i1 > nu) i1 = 1; } else { i0 = max(0, i0); i1 = min(nu, i1); }
      let ax = get(i1, j, 0) - get(i0, j, 0), ay = get(i1, j, 1) - get(i0, j, 1), az = get(i1, j, 2) - get(i0, j, 2);
      const bx = get(i, j1, 0) - get(i, j0, 0), by = get(i, j1, 1) - get(i, j0, 1), bz = get(i, j1, 2) - get(i, j0, 2);
      if (hypot(ax, ay, az) < 1e-5) { const jj = j === 0 ? 1 : nv - 1; ax = get(i1, jj, 0) - get(i0, jj, 0); ay = get(i1, jj, 1) - get(i0, jj, 1); az = get(i1, jj, 2) - get(i0, jj, 2); }
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = (hypot(nx, ny, nz) || 1) * sgn; nx /= l; ny /= l; nz /= l;
      const x = get(i, j, 0) + at[0], y = get(i, j, 1) + at[1], z = get(i, j, 2) + at[2];
      this.vert(x, y, z, nx, ny, nz, us[i] * su, vs[j] * sv, o, us[i], vs[j]);
      if (ls) this.tr.push(ls[i], lt[j], o.flute ? -lv : lv, o.closed ? 0 : lu); else this.tr.push(0, 0, 0, 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (o.skip && o.skip(i, j)) continue;
      const a = start + j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (o.flip) this.idx.push(a, c, b, b, c, d); else this.idx.push(a, b, c, b, d, c);
    }
    return P;
  }
  vert(x, y, z, nx, ny, nz, u, v, o, pu, pv) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v);
    const s = o.shade ? o.shade(pu, pv) : 1, c = typeof o.color === 'function' ? o.color(pu, pv, x, y, z) : o.color; this.col.push(c[0] * s, c[1] * s, c[2] * s);
    const w = typeof o.skin === 'function' ? o.skin(x, y, z) : [[o.skin || o.at, 1]];
    w.sort((a, b) => b[1] - a[1]); const t = w.reduce((q, e) => q + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) { this.si.push(w[k] ? this.bones.indexOf(w[k][0]) : 0); this.sw.push(w[k] ? w[k][1] / t : 0); }
  }
  // round bar along a list of points
  tube(pts, r, o) {
    const n = pts.length, seg = o.seg || 6, closed = !!o.loop, T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3(1, .3, .2).normalize();
    const fr = [];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : max(0, i - 1)], b = pts[closed ? (i + 1) % n : min(n - 1, i + 1)];
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      A.copy(q).addScaledVector(T, -q.dot(T)).normalize(); if (i) q.copy(A); B.crossVectors(T, A); fr.push([A.clone(), B.clone()]);
    }
    if (closed) fr.push(fr[0]);
    const N = closed ? n : n - 1;
    this.grid((u, v, p) => {
      const k = Math.round(v * N), a = pts[k % n], [e, f] = fr[k], t = -u * TAU, R = typeof r === 'function' ? r(k / N) : r;
      for (let c = 0; c < 3; c++) p[c] = a[c] + R * (cos(t) * e.getComponent(c) + sin(t) * f.getComponent(c));
    }, { ...o, nu: seg, nv: N, closed: true, uv: o.uv || [1, n * .5], flip: !o.flip });
  }
  // plate with thickness and rolled rims. fn(u,v,p) outer face; rims: any of 'u0','u1','v0','v1'
  plate(fn, o) {
    const th = o.thick ?? .006, P = this.grid(fn, { trim: true, ...o }), W = o.nu + 1, at = o.at;
    const inner = new Float32Array(P.length), base = this.nor.length - P.length;
    for (let i = 0; i < P.length; i++) inner[i] = P[i] - this.nor[base + i] * th;
    if (!o.noInner) this.grid((u, v, p) => { const i = Math.round((o.us ? o.us.indexOf(u) : u * o.nu)), j = Math.round((o.vs ? o.vs.indexOf(v) : v * o.nv)), k = (j * W + i) * 3; p[0] = inner[k]; p[1] = inner[k + 1]; p[2] = inner[k + 2]; },
      { ...o, trim: false, flip: !o.flip, color: DARKSTEEL, shade: () => .45 });
    const edge = (side) => {
      const list = []; const nU = o.nu, nV = o.nv;
      if (side === 'v0' || side === 'v1') for (let i = 0; i < (o.closed ? nU : nU + 1); i++) { const k = ((side === 'v0' ? 0 : nV) * W + i) * 3; list.push([(P[k] + inner[k]) / 2, (P[k + 1] + inner[k + 1]) / 2, (P[k + 2] + inner[k + 2]) / 2]); }
      else for (let j = 0; j <= nV; j++) { const k = (j * W + (side === 'u0' ? 0 : nU)) * 3; list.push([(P[k] + inner[k]) / 2, (P[k + 1] + inner[k + 1]) / 2, (P[k + 2] + inner[k + 2]) / 2]); }
      return list;
    };
    const rr = o.rimR ?? th * .85, rc = o.rimColor || BRASS;
    for (const s of o.rims || []) this.tube(edge(s), rr, { at, skin: o.skin, color: rc, loop: o.closed && s[0] === 'v', seg: 6 });
    for (const s of o.edges || []) this.tube(edge(s), th * .5, { at, skin: o.skin, color: o.color, loop: o.closed && s[0] === 'v', seg: 5 });
  }
  ball(c, r, o) {
    const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r];
    this.grid((u, v, p) => { const t = u * TAU, a = (v - .5) * PI * (o.half || 1) + (o.half ? PI / 4 * (1) : 0); p[0] = c[0] + rx * sin(t) * cos(a); p[1] = c[1] + ry * sin(a); p[2] = c[2] + rz * cos(t) * cos(a); }, { nu: 12, nv: 8, closed: true, ...o });
  }
  rivet(c, r, o) { this.ball(c, r, { nu: 6, nv: 4, color: BRASS, ...o }); }
  build(material, skeleton) {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4)); g.setIndex(this.idx);
    if (this.tr.some((v) => v)) g.setAttribute('aTrim', f(this.tr, 4));
    const m = new THREE.SkinnedMesh(g, material); m.bind(skeleton, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    return m;
  }
}

// rings: [y, rx, rz, cx=0, cz=0, squareness=2]; angle 0 = front, 90 = left. bump(angle, v) adds metres outward
function lofter(rings, { a0 = 0, a1 = 360, bump, sq } = {}) {
  const R = rings.map((r) => [r[0], r[1], r[2], r[3] || 0, r[4] || 0, r[5] || sq || 2]), n = R.length - 1, up = R[n][0] > R[0][0], q = [0, 0, 0, 0, 0, 0];
  const fn = (u, v, p) => {
    const f = clamp(v, 0, 1) * n, i = min(n - 1, Math.floor(f)), t = f - i, A = R[max(0, i - 1)], B = R[i], C = R[i + 1], E = R[min(n, i + 2)];
    for (let k = 0; k < 6; k++) { const m0 = (C[k] - A[k]) * .5, m1 = (E[k] - B[k]) * .5, t2 = t * t, t3 = t2 * t; q[k] = (2 * t3 - 3 * t2 + 1) * B[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * C[k] + (t3 - t2) * m1; }
    const a = mix(a0, a1, u) * D, s = sin(a), c = cos(a), e = 2 / q[5], b = bump ? bump(a, v) : 0;
    p[0] = q[3] + (q[1] + b) * Math.sign(s) * abs(s) ** e; p[1] = q[0]; p[2] = q[4] + (q[2] + b) * Math.sign(c) * abs(c) ** e;
  };
  fn.up = up; return fn;
}
const ring = (y, rx, rz, cx, cz, n = 32, a0 = 0, a1 = 360) => Array.from({ length: a1 - a0 === 360 ? n : n + 1 }, (_, i) => { const a = mix(a0, a1, i / n) * D; return [cx + rx * sin(a), y, cz + rz * cos(a)]; });

// where his armour gets hit: a place on the steel of the figure at rest, and how far the gouge runs
const SCAR_AT = [[-.075, 1.63, -.10, .105], [.24, 1.45, -.05, .10], [-.05, 1.60, .12, .10], [-.25, 1.43, -.05, .10], [.06, 1.36, .14, .14], [-.23, 1.02, -.04, .10], [.10, 1.70, -.05, .09], [.11, .74, .11, .12], [-.10, 1.24, .14, .14], [.23, 1.02, -.04, .10], [-.10, .36, -.04, .13], [.10, .36, .06, .13]], SCARS = SCAR_AT.length;

// ------------------------------------------------------------------------------------------------ the whole figure
export function buildKnightModel({ root, body, bones, sword, game = {}, quality }) {
  const low = quality === 'low';
  // extra bones for things that dangle
  const extra = (name, parent, x, y, z) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); bones[parent].add(b); bones[name] = b; return b; };
  extra('plume1', 'head', -.02, .285, -.045); extra('plume2', 'plume1', 0, .10, -.05); extra('plume3', 'plume2', 0, .05, -.11); extra('lamp', 'hips', .175, -.02, -.02);
  root.updateMatrixWorld(true);
  const names = Object.keys(bones).filter((n) => n !== 'body'), list = names.map((n) => bones[n]), bind = {};
  const v = new THREE.Vector3(); for (const n of names) { bones[n].getWorldPosition(v); bind[n] = [v.x, v.y, v.z]; }
  const skeleton = new THREE.Skeleton(list);

  // ---- materials
  const pt = plateTextures(), flashU = { value: new THREE.Color(0, 0, 0) };
  // The night can be read off his armour: every blow that cost him a tooth is a gouge in the steel (they stay),
  // uFilth what came out of her over him (brown and black, the morning takes it off)
  const uFilth = { value: 0 }, vecs = () => ({ value: Array.from({ length: SCARS }, () => new THREE.Vector4()) }), scars = vecs(), scarN = vecs();
  const std = ({ fuzz, trim, ...o }) => {
    const steel = o.metalness > .5, used = !low;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFlash = flashU;
      if (used) {
        s.uniforms.uScar = scars; s.uniforms.uScarN = scarN; s.uniforms.uFilth = uFilth;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; uniform float uFilth; uniform vec4 uScar[${SCARS}], uScarN[${SCARS}]; `  + ROT_GLSL)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float filth = 0., bare = 0.;
            if (uFilth > .01) { float n = rotN(vRest * 9.), m = rotN(vRest * 37.);
              vec2 q = rotSpots(vRest * vec3(12., 8., 12.) + n * .5, uFilth * .8 - .10 * smoothstep(.9, 1.7, vRest.y), (n - .5) * .4 + (m - .5) * .12);
              float tar = smoothstep(-.03, .05, q.y); filth = max(smoothstep(-.10, .08, q.x) * .8, tar);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.15, .075, .028) * (.6 + .8 * m), vec3(.014, .010, .008), tar), filth); }
            float groove = 0.;
            ${steel ? `for (int i = 0; i < ${SCARS}; i++) { vec4 S = uScar[i]; if (S.w == 0.) break;
              vec3 d = vRest - S.xyz; float r = dot(d, d) / (S.w * S.w); if (r > 1.) continue;
              float e = dot(d, uScarN[i].xyz) + (rotN(vRest * 60.) - .5) * .004, k = uScarN[i].w; e -= .026 * clamp(floor(e / .026 + .5), -k, k);
              float w = .0085 * (1. - r) * (1. - .25 * k); groove = max(groove, 1. - smoothstep(w * .35, w, abs(e))); bare = max(bare, 1. - smoothstep(w, w * 1.7 + .0012, abs(e))); }
              groove *= 1. - filth; bare *= 1. - filth; diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.88, .89, .94), bare), vec3(.10, .09, .10), groove * .8);` : ''}`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            metalnessFactor *= 1. - filth * .85; roughnessFactor = mix(mix(roughnessFactor, .85, filth), .30, bare);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            ${steel ? 'if (bare > .01) normal = rotDent(normal, -vViewPosition, vRest, -groove, .007);' : ''}`);
      }
      // the smith's work: polished edges, a blackened band with a gilded vine along them, flutes between
      if (used && trim) {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTrim; varying vec4 vTrim;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrim = aTrim;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTrim;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            float tWear = 0., tGild = 0., tDark = 0., tSlope = 0.;
            if (abs(vTrim.z) > .001) {
              float V = abs(vTrim.z), small = step(V, .1), dv = min(vTrim.y, V - vTrim.y + small), du = vTrim.w > 0. ? min(vTrim.x, vTrim.w - vTrim.x) + small : 1.;     // small ones only along the lower edge
              float d = min(dv, du) / clamp(V / .13, .5, 1.), px = max(fwidth(d), 1e-5), n = rotN(vRest * 60.);
              float x = (dv < du ? vTrim.x : vTrim.y) / .024, y = (d - .0175) / .0075, aa = max(fwidth(y), 1e-4);
              float band = smoothstep(.0095 - px, .0095 + px, d) * (1. - smoothstep(.0255 - px, .0255 + px, d));
              float line = 1. - smoothstep(.0009, .0009 + px * 1.3, min(abs(d - .0095), abs(d - .0255)));
              float fx = fract(x) - .5, sg = mod(floor(x), 2.) < .5 ? 1. : -1.;
              float vine = 1. - smoothstep(.13, .13 + aa, abs(y - .52 * sin(x * 3.14159)));
              float leaf = 1. - smoothstep(.30, .30 + aa, length(vec2(fx * 3.2 - .25 * (y + .4 * sg) * sg, (y + .42 * sg) * 1.25)));
              tGild = max(line, band * mix(max(vine, leaf), .45, smoothstep(.7, 1.8, aa)));
              tDark = band * (1. - tGild);
              tWear = (1. - smoothstep(.003, .009 + .008 * n, d)) * smoothstep(.2, .5, n + .15);
              if (vTrim.z < 0.) {
                float q = vTrim.x / .032, far = 1. - smoothstep(.25, .6, fwidth(q)), in01 = smoothstep(.026, .031, d) * far, c = abs(sin(q * 3.14159));
                tSlope = -cos(q * 3.14159) * sign(sin(q * 3.14159)) * smoothstep(0., .22, c) * in01 * .62; float crest = (1. - smoothstep(.05, .30, c)) * in01;
                diffuseColor.rgb *= 1. - .34 * smoothstep(.35, 1., c) * in01; tWear = max(tWear, crest * smoothstep(.15, .5, n + .1));
              }
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .82, .88), tWear * .7);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.055, .05, .075), tDark * .85);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .64, .25) * (.75 + .4 * n), tGild);
            }`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            roughnessFactor = mix(mix(roughnessFactor, .24, max(tWear * .8, tGild)), .5, tDark);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            if (tSlope != 0.) {
              vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx), g = (dFdx(vTrim.x) * r1 + dFdy(vTrim.x) * r2) * sign(dot(sx, r1));
              normal = normalize(normal - tSlope * g / max(length(g), 1e-9)); }`);
      }
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uFlash;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float fr = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.2); totalEmissiveRadiance += uFlash * (.10 + 1.3 * fr) ${fuzz ? '+ diffuseColor.rgb * fr * ' + fuzz.toFixed(2) : ''}; }`);
    };
    m.customProgramCacheKey = () => 'knight' + (fuzz || 0) + steel + used + !!trim;
    return m;
  };
  const M = {
    plate: std({ trim: true, metalness: 1, roughness: .88, roughnessMap: pt.rough, normalMap: pt.normal, normalScale: new THREE.Vector2(.55, .55), map: pt.color, envMapIntensity: 1.4 }),
    thimble: std({ metalness: 1, roughness: 1, ...dimpleMaps(), normalMap: dimpleNormal(), normalScale: new THREE.Vector2(1.35, 1.35), envMapIntensity: 1.5 }),
    cloth: std({ metalness: 0, roughness: .92, normalMap: clothNormal(), normalScale: new THREE.Vector2(.9, .9), fuzz: .5, side: THREE.DoubleSide }),
    mail: std({ metalness: .9, roughness: .5, ...mailTextures(), normalScale: new THREE.Vector2(1.4, 1.4), side: THREE.DoubleSide }),
  };
  const B = {}; for (const k of Object.keys(M)) B[k] = new Builder(names, bind);
  const P = B.plate, C = B.cloth, H = B.thimble, L = B.mail;
  const PUV = (w, h) => [max(1, Math.round(w / .3)), h / .3];

  // ---- trunk
  const trunkSkin = (x, y) => { const h = 1 - sstep(.97, 1.08, y), c = sstep(1.08, 1.22, y); return [['hips', h], ['spine', max(0, 1 - h - c)], ['chest', c]]; };
  C.grid(lofter([[.84, .12, .10], [.92, .142, .112], [1.0, .136, .104], [1.06, .125, .097], [1.14, .135, .104], [1.26, .15, .11], [1.38, .15, .10], [1.46, .07, .07]]), { nu: 28, nv: 16, closed: true, color: GAMB, skin: trunkSkin, uv: [8, 4] });
  const ridge = (w, h) => (a) => { let d = a; if (d > PI) d -= TAU; return h * exp(-((d / w) ** 2)); };
  const cuirass = lofter([[1.125, .134, .110], [1.16, .146, .121], [1.23, .168, .137, 0, .003], [1.31, .185, .145, 0, .003], [1.375, .18, .131], [1.42, .150, .108], [1.455, .108, .088]], { bump: (a, t) => ridge(.16, .016 * (1 - t * .6))(a) + .004 * cos(a * 2) - .0035 * max(0, sin(a * 9 + 1.57)) ** 6 * (1 - t) * (abs(a - PI) > 1.2 ? 1 : 0) });
  P.plate(cuirass, { flute: true, nu: 56, nv: 18, closed: true, color: STEEL, skin: 'chest', uv: PUV(1.05, .33), rims: ['v0', 'v1'], thick: .008, rimR: .0065, shade: (u, t) => mix(.62, 1.05, sstep(0, .5, t)), noInner: false });
  // gorget
  P.plate(lofter([[1.425, .128, .108], [1.455, .108, .094], [1.49, .088, .082], [1.525, .084, .080]]), { nu: 32, nv: 7, closed: true, color: STEEL2, skin: (x, y) => [['chest', 1 - sstep(1.47, 1.53, y) * .5], ['neck', sstep(1.47, 1.53, y) * .5]], uv: PUV(.6, .12), rims: ['v0', 'v1'], rimR: .005 });
  // three waist hoops, each sliding over the next
  [[1.145, 1.065, .140, .150, .115, .125, 'spine'], [1.085, 1.0, .147, .160, .121, .134, null], [1.02, .93, .156, .176, .129, .149, 'hips']].forEach(([y1, y0, r1, r0, z1, z0, sk], k) => {
    P.plate(lofter([[y0, r0, z0], [mix(y0, y1, .5), mix(r0, r1, .42), mix(z0, z1, .42)], [y1, r1, z1]], { bump: ridge(.14, .010) }), { nu: 44, nv: 5, closed: true, color: k % 2 ? STEEL2 : STEEL, skin: sk || (() => [['hips', .5], ['spine', .5]]), uv: PUV(.95, .09), rims: ['v0'], rimR: .0045, shade: (u, t) => mix(1.05, .45, sstep(.5, 1, t)) });
  });
  // tassets, front of each thigh
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', sk = (x, y) => { const w = .25 + .6 * sstep(.97, .78, y); return [['hips', 1 - w], ['thigh' + S, w]]; };
    [[.965, .845, .112, .120], [.865, .735, .117, .115]].forEach(([y1, y0, r1, r0], k) => P.plate(lofter([[y0, r0, r0 * 1.02, s * .098, .025], [mix(y0, y1, .5), r1 * 1.03, r1 * 1.05, s * .098, .024], [y1, r1, r1 * 1.02, s * .096, .02]], { a0: s > 0 ? -38 : 38, a1: s > 0 ? 100 : -100, bump: (a) => .009 * exp(-(((a - s * .55) / .1) ** 2)) }),
      { flute: true, nu: 18, nv: 6, color: k ? STEEL2 : STEEL, skin: sk, uv: PUV(.3, .13), rims: ['v0', 'u0', 'u1'], rimR: .0045, flip: s < 0, shade: (u, t) => mix(1.05, .5, sstep(.6, 1, t)) }));
  }
  // mail skirt under it all; follows the legs
  const skirtSkin = (x, y, z) => { const d = sstep(.96, .70, y) * .72, l = sstep(-.07, .07, x); return [['hips', 1 - d], ['thighL', d * l], ['thighR', d * (1 - l)]]; };
  L.grid(lofter([[.70, .205, .172], [.80, .192, .160], [.90, .172, .143], [.98, .150, .120]], { bump: (a, t) => .008 * sin(a * 9) * (1 - t) }), { nu: 48, nv: 9, closed: true, color: [.42, .42, .46], skin: skirtSkin, uv: [34, 9], shade: (u, t) => mix(1, .5, t) });
  // cloth hem below the mail
  C.grid(lofter([[.60, .222, .188], [.66, .213, .180], [.74, .19, .160]], { bump: (a, t) => (.014 * sin(a * 7 + 1) + .008 * sin(a * 12)) * (1 - t) }), { nu: 56, nv: 5, closed: true, color: (u, t) => (t < .12 ? [.20, .12, .04] : CLOTH), skin: skirtSkin, uv: [12, 1.6] });
  // belt with a safety pin across it
  C.grid(lofter([[.955, .180, .153], [.975, .181, .154], [.995, .172, .146], [1.004, .150, .126]]), { nu: 40, nv: 4, closed: true, color: LEATHER, skin: 'hips', uv: [10, .6] });
  P.tube(ring(.955, .181, .154, 0, 0, 40), .003, { color: BRASS, skin: 'hips', loop: true, seg: 5 });
  P.tube([[-.06, .985, .158], [-.05, .994, .162], [.06, .994, .162], [.072, .985, .157], [.06, .976, .162], [-.05, .976, .164]].map((q) => [q[0], q[1] + (q[0] > .065 ? 0 : 0), q[2]]), .0045, { color: BRASS, skin: 'hips', loop: true, seg: 6 });
  P.ball([-.062, .985, .160], [.014, .016, .008], { color: BRASS, skin: 'hips', nu: 10, nv: 6 });

  // ---- limbs
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', ua = 'upperArm' + S, fa = 'foreArm' + S, ha = 'hand' + S, th = 'thigh' + S, sh = 'shin' + S, ft = 'foot' + S, to = 'toe' + S;
    const X = s * .21, elbow = 1.14, wristY = .885;
    const armSkin = (x, y) => { const e = sstep(elbow + .045, elbow - .045, y), c = sstep(1.40, 1.47, y) * .5; return [[ua, (1 - e) * (1 - c)], ['clav' + S, (1 - e) * c], [fa, e]]; };
    C.grid(lofter([[.89, .034, .034, X], [1.0, .043, .043, X], [1.10, .045, .046, X, -.003], [1.14, .047, .049, X, -.005], [1.19, .049, .049, X], [1.30, .056, .056, X], [1.40, .062, .062, X], [1.47, .035, .045, X - s * .02]]), { nu: 16, nv: 22, closed: true, color: GAMB, skin: armSkin, uv: [5, 7] });
    // rerebrace
    P.plate(lofter([[1.195, .060, .058, X], [1.24, .062, .062, X], [1.31, .067, .066, X]], { a0: s > 0 ? -25 : 25, a1: s > 0 ? 205 : -205 }), { nu: 20, nv: 5, color: STEEL2, skin: ua, uv: PUV(.3, .12), rims: ['v0', 'v1'], rimR: .004, flip: s < 0 });
    // elbow cop with a fan on the outside
    P.plate(lofter([[1.085, .050, .050, X, -.006], [1.115, .060, .064, X, -.010], [1.14, .062, .072, X, -.013], [1.165, .060, .064, X, -.010], [1.195, .050, .050, X, -.006]], { a0: 62, a1: 298, bump: (a, t) => .012 * exp(-(((a - PI) / .5) ** 2)) * (1 - (2 * t - 1) ** 2) }), { nu: 20, nv: 10, color: STEEL, skin: () => [[ua, .5], [fa, .5]], uv: PUV(.3, .11), rims: ['v0', 'v1', 'u0', 'u1'], rimR: .0035 });
    P.grid((u, t, p) => { const a = u * TAU, r = t * .048 * (1 + .10 * cos(a * 6)); p[0] = X + s * (.064 + .010 * (1 - t * t)); p[1] = 1.14 + r * cos(a); p[2] = -.012 + r * sin(a); }, { nu: 24, nv: 4, closed: true, color: (u, t) => (t > .85 ? BRASS : STEEL), skin: () => [[ua, .5], [fa, .5]], uv: [1, .2], flip: s > 0 });
    P.rivet([X + s * .076, 1.14, -.012], .009, { skin: () => [[ua, .5], [fa, .5]] });
    // vambrace, flared at the elbow, and cuff
    P.plate(lofter([[.905, .041, .041, X], [.94, .042, .043, X], [1.0, .049, .050, X], [1.06, .055, .056, X], [1.10, .057, .058, X]], { bump: (a) => .006 * exp(-(((abs(a - PI * (s > 0 ? .5 : 1.5))) / .14) ** 2)) }), { flute: true, nu: 22, nv: 8, closed: true, color: STEEL, skin: fa, uv: PUV(.3, .2), rims: ['v0', 'v1'], rimR: .004, shade: (u, t) => mix(.85, 1, t) });
    P.plate(lofter([[.872, .039, .043, X], [.90, .046, .050, X], [.935, .060, .063, X], [.955, .066, .069, X]]), { nu: 22, nv: 6, closed: true, color: STEEL2, skin: (x, y) => { const k = sstep(.945, .89, y) * .7; return [[fa, 1 - k], [ha, k]]; }, uv: PUV(.35, .1), rims: ['v1'], rimR: .0045 });
    // hand: back plate, curled fingers round the grip, thumb
    const hy = wristY;
    P.grid(lofter([[hy - .098, .017, .041, X + s * .008, .006, 3], [hy - .07, .021, .046, X + s * .006, .006, 3], [hy - .03, .022, .042, X + s * .004, .003, 3], [hy + .01, .026, .033, X, 0, 2.4]]), { nu: 16, nv: 6, closed: true, color: STEEL2, skin: ha, uv: [1, .4] });
    P.plate(lofter([[hy - .092, .020, .047, X + s * .012, .006], [hy - .055, .026, .052, X + s * .008, .005], [hy - .018, .026, .046, X + s * .006, .003]], { a0: s > 0 ? 8 : -8, a1: s > 0 ? 172 : -172 }), { nu: 12, nv: 5, color: STEEL, skin: ha, uv: [1, .3], rims: ['v0', 'v1'], rimR: .003, flip: s < 0 });
    for (let f = 0; f < 4; f++) {
      const z = -.028 + f * .0225, r = .0125 - abs(f - 1.4) * .0008, l = f === 0 ? .86 : f === 3 ? .92 : 1, pts = [[X + s * .012, hy - .088, z], [X + s * .010, hy - .112 * l, z], [X - s * .008, hy - .128 * l, z], [X - s * .029, hy - .122 * l, z], [X - s * .038, hy - .104, z], [X - s * .032, hy - .086, z]];
      P.tube(pts, (k) => r * (1 + .16 * max(0, cos(k * 14)) - .25 * sstep(.8, 1, k)), { color: f % 2 ? STEEL : STEEL2, skin: 'fingers' + S, seg: 7 });
    }
    P.tube([[X + s * .004, hy - .03, .038], [X - s * .012, hy - .052, .052], [X - s * .032, hy - .074, .050], [X - s * .040, hy - .088, .036]], (k) => .0145 * (1 - .22 * k), { color: STEEL, skin: ha, seg: 7 });

    // pauldrons: right = four sliding lames, left = a big coat button sewn on over two
    const pa = (y) => [[ua, .62 * sstep(1.52, 1.36, y) + .22], ['clav' + S, 1 - .62 * sstep(1.52, 1.36, y) - .22]], ps = (x, y) => pa(y);
    const lames = s > 0 ? [[1.445, 1.36, .078, .098], [1.385, 1.30, .090, .092]] : [[1.47, 1.40, .072, .100], [1.42, 1.355, .094, .102], [1.375, 1.31, .098, .096], [1.33, 1.265, .092, .084]];
    lames.forEach(([y1, y0, r1, r0], k) => P.plate(lofter([[y0, r0, r0 * 1.04, X], [mix(y0, y1, .5), mix(r0, r1, .3), mix(r0, r1, .3) * 1.05, X - s * .002], [y1, r1, r1 * 1.02, X - s * .008]], { a0: s > 0 ? -52 : 52, a1: s > 0 ? 232 : -232, bump: (a) => .007 * exp(-(((a - s * 1.57) / .16) ** 2)) }),
      { flute: true, nu: 26, nv: 5, color: k % 2 ? STEEL2 : STEEL, skin: ps, uv: PUV(.4, .09), rims: ['v0', 'u0', 'u1'], rimR: .0048, flip: s < 0, shade: (u, t) => mix(1.08, .5, sstep(.55, 1, t)) }));
    P.grid((u, t, p) => { const a = u * TAU, r = sin(t * PI / 2) * (1 + .05 * abs(sin(a * 6)) * sin(t * PI)); p[0] = X - s * .008 + .078 * r * sin(a); p[1] = (s > 0 ? 1.442 : 1.467) + .047 * cos(t * PI / 2) * 1; p[2] = .080 * r * cos(a); }, { nu: 60, nv: 9, closed: true, color: (u, t) => (t > .92 || t < .12 ? BRASS : STEEL), skin: ps, uv: [2, .5], flip: true, shade: (u, t) => mix(1, .45 + .65 * abs(sin(u * TAU * 6)) ** .5, sin(t * PI)) });
    if (s > 0) button(P, X, ps);

    // ---- leg
    const knee = .49, Xl = s * .098;
    const legSkin = (x, y) => { const k = sstep(knee + .06, knee - .06, y), h = sstep(.86, .97, y) * .5; return [[th, (1 - k) * (1 - h)], ['hips', (1 - k) * h], [sh, k]]; };
    C.grid(lofter([[.10, .040, .046, Xl, -.004], [.22, .046, .052, Xl, -.010], [.34, .056, .062, Xl, -.012], [.44, .053, .056, Xl, -.003], [.49, .056, .058, Xl], [.56, .062, .064, Xl], [.72, .078, .082, Xl], [.86, .088, .098, Xl], [.95, .07, .09, Xl * .9]]), { nu: 18, nv: 24, closed: true, color: GAMB, skin: legSkin, uv: [6, 12] });
    P.plate(lofter([[.555, .070, .073, Xl, .003], [.62, .074, .079, Xl, .004], [.72, .086, .092, Xl, .004], [.82, .094, .102, Xl, .004]], { a0: s > 0 ? -95 : 95, a1: s > 0 ? 165 : -165, bump: (a) => .009 * exp(-((a / .13) ** 2)) }), { flute: true, nu: 26, nv: 9, color: STEEL, skin: th, uv: PUV(.45, .28), rims: ['v0', 'v1', 'u0', 'u1'], rimR: .0042, flip: s < 0, shade: (u, t) => mix(1, .6, t) });
    const kn = () => [[th, .5], [sh, .5]];
    P.plate(lofter([[.415, .056, .056, Xl, .006], [.45, .066, .072, Xl, .010], [.49, .070, .083, Xl, .013], [.53, .068, .074, Xl, .010], [.565, .060, .062, Xl, .006]], { a0: -112, a1: 112, bump: (a, t) => .012 * exp(-((a / .22) ** 2)) * (1 - (2 * t - 1) ** 2) }), { nu: 26, nv: 11, color: STEEL, skin: kn, uv: PUV(.35, .15), rims: ['v0', 'v1', 'u0', 'u1'], rimR: .004 });
    P.grid((u, t, p) => { const a = u * TAU, r = t * .058 * (1 + .09 * cos(a * 5)); p[0] = Xl + s * (.074 + .012 * (1 - t * t)); p[1] = .49 + r * cos(a); p[2] = -.004 + r * .9 * sin(a); }, { nu: 25, nv: 4, closed: true, color: (u, t) => (t > .85 ? BRASS : STEEL2), skin: kn, uv: [1, .2], flip: s > 0 });
    // greave with a calf, ankle flare
    P.plate(lofter([[.085, .055, .066, Xl, .004], [.12, .047, .056, Xl, .0], [.20, .052, .060, Xl, -.007], [.30, .062, .072, Xl, -.013], [.38, .063, .070, Xl, -.010], [.435, .059, .062, Xl, -.003]], { bump: (a) => { let d = a > PI ? a - TAU : a; return .010 * exp(-((d / .12) ** 2)); } }), { flute: true, nu: 28, nv: 12, closed: true, color: STEEL, skin: sh, uv: PUV(.4, .35), rims: ['v0', 'v1'], rimR: .0045, shade: (u, t) => mix(.8, 1, sstep(0, .4, t)) });
    // sabaton: overlapping scales over the foot, toe cap on the toe joint
    const foot = (z0, z1, w0, w1, h0, h1, sk, col, k) => P.grid((u, t, p) => { const a = mix(-90, 90, u) * D, w = mix(w0, w1, t), h = mix(h0, h1, t); p[0] = Xl + s * .004 * t + w * Math.sign(sin(a)) * abs(sin(a)) ** .8; p[1] = .004 + h * cos(a) ** .75; p[2] = mix(z0, z1, t); }, { nu: 12, nv: 4, color: (u, t) => (t > .9 ? BRASS : col), skin: sk, uv: [1, .2], flip: true, shade: (u, t) => mix(.55, 1, t) });
    foot(-.075, .02, .046, .052, .075, .098, ft, STEEL2); foot(-.005, .065, .054, .053, .096, .077, ft, STEEL); foot(.045, .108, .056, .053, .078, .062, ft, STEEL2); foot(.092, .150, .056, .050, .064, .050, to, STEEL); foot(.138, .188, .052, .042, .052, .036, to, STEEL2);
    P.grid((u, t, p) => { const a = mix(-90, 90, u) * D, r = cos(t * PI / 2); p[0] = Xl + s * .004 + .043 * r * sin(a); p[1] = .004 + .038 * r * cos(a) ** .8; p[2] = .184 + .042 * sin(t * PI / 2); }, { nu: 12, nv: 5, color: STEEL, skin: to, uv: [1, .2], flip: true });
    P.grid((u, t, p) => { const a = mix(90, 270, u) * D; p[0] = Xl + .046 * sin(a) * mix(1, .9, t); p[1] = mix(.004, .040 + .045 * abs(cos(a)), t); p[2] = -.072 + .030 * cos(a) * mix(1, .8, t); }, { nu: 10, nv: 3, color: STEEL2, skin: ft, uv: [1, .2] });
    C.grid((u, t, p) => { p[0] = Xl + s * .003 + mix(-.047, .047, u) * (t < .15 ? .75 + t * 1.7 : t > .8 ? sqrt(max(.02, 1 - ((t - .8) / .2) ** 2)) : 1); p[1] = .003; p[2] = mix(-.10, .222, t); }, { nu: 4, nv: 12, color: LEATHER, skin: (x, y, z) => { const k = sstep(.10, .15, z); return [[ft, 1 - k], [to, k]]; } });
  }

  helm(P, H, C, PUV);

  // ---- cowl: a roll of quilt round the neck, the cape grows out of it
  C.grid((u, t, p) => {
    const a = u * TAU, b = t * TAU, back = .5 - .5 * cos(a), r = .034 + .013 * back + .005 * sin(a * 5 + 2 * sin(a * 2)) + .003 * sin(a * 13 + b);
    const R = .128 + .012 * back, cy = 1.452 + .012 * back - .030 * exp(-((a > PI ? a - TAU : a) ** 2) / .5), rr = R + r * cos(b) * 1.15;
    p[0] = rr * sin(a) * 1.12; p[1] = cy + r * sin(b) * 1.1; p[2] = rr * cos(a) * .92 - .012;
  }, { nu: 144, nv: 20, closed: true, color: (u, t) => {
    const i = Math.round(u * 144) % 144, j = Math.round(t * 20), c = [[.25, .03, .036], [.17, .022, .04], [.30, .045, .035], [.20, .03, .05]][[0, 1, 2, 0, 3, 1, 0, 2, 3, 0, 1, 2][i / 12 | 0]], q = i % 12;
    return q === 0 ? [.05, .01, .015] : (q === 2 || q === 10) && j % 3 ? [.52, .44, .36] : c;
  }, skin: 'chest', uv: [16, 3], shade: (u, t) => .72 + .36 * sin(t * TAU) });

  // ---- lamp on the hip: birthday candle stub in a little cage
  const lp = bind.lamp;
  P.tube([[lp[0], lp[1], lp[2]], [lp[0] + .012, lp[1] - .03, lp[2]], [lp[0] + .012, lp[1] - .055, lp[2]]], .0035, { color: BRASS, skin: 'lamp', seg: 5 });
  const lx = lp[0] + .012, ly = lp[1] - .16, lz = lp[2];
  for (const [y, r] of [[ly - .005, .036], [ly + .085, .034]]) P.tube(ring(y, r, r, lx, lz, 14), .0045, { color: BRASS, skin: 'lamp', loop: true, seg: 5 });
  P.grid((u, t, p) => { const a = u * TAU, r = mix(.036, .004, t); p[0] = lx + r * sin(a); p[1] = ly + .085 + .03 * t ** 1.6; p[2] = lz + r * cos(a); }, { nu: 14, nv: 5, closed: true, color: BRASS, skin: 'lamp', uv: [1, .2] });
  P.grid((u, t, p) => { const a = u * TAU, r = .036 * t; p[0] = lx + r * sin(a); p[1] = ly - .008; p[2] = lz + r * cos(a); }, { nu: 14, nv: 2, closed: true, color: BRASS, skin: 'lamp', uv: [1, .2] });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; P.tube([[lx + .036 * sin(a), ly, lz + .036 * cos(a)], [lx + .041 * sin(a), ly + .04, lz + .041 * cos(a)], [lx + .034 * sin(a), ly + .085, lz + .034 * cos(a)]], .0026, { color: BRASS, skin: 'lamp', seg: 4 }); }
  C.grid((u, t, p) => { const a = u * TAU; p[0] = lx + .011 * sin(a); p[1] = ly + mix(-.005, .040, t); p[2] = lz + .011 * cos(a); }, { nu: 10, nv: 3, closed: true, color: (u, t) => ((u * 2 + t * 3) % 1 > .5 ? [.75, .55, .45] : [.55, .08, .10]), skin: 'lamp' });

  // ---- plume: a pillow feather, dyed
  feather(C, bind);

  const group = new THREE.Group(); group.name = 'knightMeshes'; root.add(group);
  for (const k of Object.keys(M)) group.add(B[k].build(M[k], skeleton));

  // ---- eyes and flame
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.9, .75), toneMapped: true, fog: false });
  const eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(.0085, 8, 6), glowMat, 2);
  const em = new THREE.Matrix4(); [-1, 1].forEach((s, i) => eyes.setMatrixAt(i, em.makeScale(1.5, .72, .6).setPosition(s * .038, .020, .110))); bones.head.add(eyes); eyes.frustumCulled = false;
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture(), color: new THREE.Color(5, 2.6, .9), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  flame.scale.set(.05, .085, 1); flame.position.set(.012, -.098, 0); bones.lamp.add(flame);
  const lamp = new THREE.PointLight(0xffa24d, low ? 0 : LAMP, 5.5, 1.15); lamp.position.set(.20, -.07, -.05); if (!low) bones.lamp.add(lamp);

  // ---- sword: a darning needle, ground to an edge
  const blade = buildSword(sword, std, pt);

  // ---- teeth: his health, strung across his back
  const teeth = buildTeeth(root, bones, game), coins = buildCoins(bones, pt), palm = buildPalm(bones), trophy = buildTrophy(bones);

  // ---- cloth
  const cape = new Cape({ root, body, bones, textures: quiltTextures(), flash: flashU, low });
  const thread = new Thread({ root, anchor: blade.eye, bones });
  root.add(cape.mesh, thread.mesh);

  // ---- per frame
  const flash = new THREE.Color(), pl = { x: 0, z: 0, vx: 0, vz: 0 }, lm = { x: 0, z: 0, vx: 0, vz: 0 }, hv = new THREE.Vector3(), hp0 = new THREE.Vector3(), hpv = new THREE.Vector3(), qi = new THREE.Quaternion(), dv = new THREE.Vector3(), down = new THREE.Vector3();
  let flashAmt = 0, seenAt = 0, rimS = .6, foul = 0, filth = 0, scarred = 0, charge = 0, coin = 0, chargeS = 0, coinS = 0, started = false;
  const api = {
    meshes: group, cape, lamp, palmL: null, wind: cape.wind,
    hold: palm.hold,
    setTeeth: teeth.set, setCoins: coins.set,
    setCharge(c) { charge = c; }, setCoinGlow(c) { coin = c; },
    flash(color, amount) { flash.set(color); flashAmt = max(flashAmt, amount); },
    reset() { flashAmt = 0; charge = coin = chargeS = coinS = 0; teeth.set(10); coins.set(0); started = false; cape.reset(); cape.whole(); thread.reset(); uFilth.value = filth = 0; scars.value.forEach((v) => v.set(0, 0, 0, 0)); scarred = 0; trophy.set(game.practice ? null : game.memory?.ending); },
    // a gouge where the blow went in: one line from a blade, three from her claws. Helm and shoulders first, they are what one sees of him
    scar(kind, n) {
      const k = scarred++ % SCARS, [x, y, z, r] = SCAR_AT[k], tilt = (kind === 'down' ? 1.25 : .35) * (k % 2 ? 1 : -1) + (Math.random() - .5) * .5;
      scars.value[k].set(x, y, z, r * min(1.25, .75 + .17 * n));
      const a = Math.atan2(x - (abs(x) > .15 ? Math.sign(x) * .19 : 0), z), c = cos(tilt), t = sin(tilt); scarN.value[k].set(cos(a) * t, c, -sin(a) * t, kind === 'claws' ? 1 : 0);
    },
    splash() { filth = min(1, filth + .012 + .03 * (game.rot?.her || 0)); },
    resetCloth() { started = false; cape.reset(); thread.reset(); },
    update(dt, time, info) {
      // the flash dies quickly, and by the real clock: at every blow the fight stands still for a moment
      const real = game.now === undefined ? dt : clamp(game.now - seenAt, 0, .05); seenAt = game.now;
      flashAmt *= exp(-17 * real); if (flashAmt < .004) flashAmt = 0;
      flashU.value.copy(flash).multiplyScalar(flashAmt * .9);
      // dark red on dark red would swallow him in the second half: there the moon draws his outline
      rimS += ((game.boss?.phase === 2 && !game.rot?.wash ? 1 : .6) - rimS) * (1 - exp(-1.5 * dt));
      flashU.value.r += .17 * rimS; flashU.value.g += .26 * rimS; flashU.value.b += .40 * rimS;
      chargeS += (charge - chargeS) * (1 - exp(-18 * dt)); coinS += (coin - coinS) * (1 - exp(-12 * dt));
      blade.update(time, chargeS, coinS, game.rot?.her || 0);
      // things that dangle: driven by how the head / hip really moved
      bones.head.getWorldPosition(hv);
      if (!started) { hp0.copy(hv); hpv.set(0, 0, 0); }
      if (dt > 0) {
        dv.copy(hv).sub(hp0).multiplyScalar(1 / dt); hp0.copy(hv);
        const ax = clamp(dv.x - hpv.x, -4, 4), ay = clamp(dv.y - hpv.y, -4, 4), az = clamp(dv.z - hpv.z, -4, 4); hpv.copy(dv);
        // plume in head space
        bones.head.getWorldQuaternion(qi).invert(); dv.set(ax * 9 + hpv.x * .55, ay * 6, az * 9 + hpv.z * .55).applyQuaternion(qi);
        spring(pl, clamp(dv.z * .11, -.8, .8) + sin(time * 2.1) * .03, clamp(-dv.x * .11, -.7, .7) + sin(time * 1.6 + 1) * .025, 90, 7, dt);
        bones.plume1.rotation.set(-pl.x * .35, 0, pl.z * .35); bones.plume2.rotation.set(-pl.x * .55, 0, pl.z * .5); bones.plume3.rotation.set(-pl.x * .7 + sin(time * 3.1) * .03, 0, pl.z * .6);
        // lamp hangs straight down in the world and swings
        bones.hips.getWorldQuaternion(qi).invert(); down.set(-ax * 1.6 - hpv.x * .02, -9.8 - ay, -az * 1.6 - hpv.z * .02).applyQuaternion(qi).normalize();
        spring(lm, clamp(Math.atan2(-down.z, -down.y), -1.1, 1.1), clamp(Math.atan2(down.x, -down.y), -.25, 1.1), 130, 6, dt);
        bones.lamp.rotation.set(lm.x, 0, lm.z);
      }
      const fl = .86 + .09 * sin(time * 11) + .07 * sin(time * 23.7 + 1.3);
      flame.scale.set(.05 * fl, .085 * (.8 + .3 * fl), 1); lamp.intensity = low ? 0 : LAMP * fl;
      teeth.update(dt, time, hpv); coins.update(dt, time); palm.update(dt);
      root.updateMatrixWorld(true);
      // the tooth on the cape goes bad with the rotten ones he has put back in
      let bad = 0; if (game.teeth?.row) for (const k of game.teeth.row) if (k === 'rot') bad++;
      trophy.rot.value = .9 * (game.rot?.her || 0) * (1 - (game.rot?.wash || 0));
      foul += ((bad ? min(1, .48 + .18 * bad) : 0) * (1 - (game.rot?.wash || 0)) - foul) * (1 - exp(-4 * dt)); cape.foul.value = foul;
      uFilth.value += (filth * (1 - (game.rot?.wash || 0)) - uFilth.value) * (1 - exp(-6 * dt));
      cape.floorAt = thread.floorAt = info.ground || null; cape.update(dt, time, !started); thread.update(dt, time, !started);
      started = true;
    },
  };
  return api;

  function spring(s, tx, tz, k, c, dt) {
    s.vx += (tx - s.x) * k * dt; s.vz += (tz - s.z) * k * dt; const e = exp(-c * dt); s.vx *= e; s.vz *= e; s.x += s.vx * dt; s.z += s.vz * dt;
  }
}

// a brass coat button, sewn on with red thread
function button(P, X, skin) {
  const cx = X + .074, cy = 1.452, cz = -.018, tilt = .72, turn = .42, R = .098;
  const place = (x, y, z) => { // disc in local xy-plane facing +z -> facing out and up
    const y1 = y * cos(tilt) + z * sin(tilt), z1 = -y * sin(tilt) + z * cos(tilt), a = PI / 2 + turn; return [cx + x * cos(a) + z1 * sin(a), cy + y1, cz - x * sin(a) + z1 * cos(a)];
  };
  const prof = [[0, .020], [.30, .019], [.42, .016], [.52, .016], [.62, .024], [.74, .036], [.86, .040], [.95, .034], [1, .020], [.97, .004], [.8, -.004]];
  const f = (t) => { const x = t * (prof.length - 1), i = min(prof.length - 2, Math.floor(x)), k = x - i; return [mix(prof[i][0], prof[i + 1][0], k) * R, mix(prof[i][1], prof[i + 1][1], k)]; };
  P.grid((u, t, p) => { const a = u * TAU, [r, h] = f(t), q = place(r * sin(a), r * cos(a), h); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; }, { nu: 40, nv: 24, closed: true, color: (u, t) => (t < .45 ? [.50, .31, .11] : BRASS), skin, uv: [2, .6], shade: (u, t) => (t > .38 && t < .5 ? .5 : 1) });
  const hole = .026;
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.grid((u, t, p) => { const a = u * TAU, q = place(x * hole * .72 + .0095 * t * sin(a), y * hole * .72 + .0095 * t * cos(a), .0215); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; }, { nu: 10, nv: 1, closed: true, color: [.01, .008, .008], skin });
  for (const k of [1, -1]) { const e = hole * .72; P.tube([place(-e, -e * k, .018), place(-e * .7, -e * k * .7, .028), place(0, 0, .031 + (k > 0 ? .004 : 0)), place(e * .7, e * k * .7, .028), place(e, e * k, .018)], .0058, { color: [.55, .03, .03], skin, seg: 6 }); }
}

function helm(P, H, C, PUV) {
  // thimble: smooth lower half with the sight, dimpled crown, rolled brim
  const zs = 1.10;
  const wall = [[1.482, .132], [1.492, .125], [1.52, .1205], [1.56, .1185], [1.60, .1165], [1.64, .1145], [1.672, .113]];
  const vs = [0, .10, .22, .34, .455, .52, .585, .65, .715, .80, .90, 1], nu = 56, half = 9;
  const slit = (i, j) => { const k = i < nu / 2 ? i : nu - 1 - i; return j >= 5 && j < 7 && k < half && k >= 1; };
  const fn = lofter(wall.map(([y, r]) => [y, r, r * zs]), { bump: (a, t) => { const d = a > PI ? a - TAU : a; return .013 * exp(-((d / .10) ** 2)) * (1 - t * .3) + .003 * exp(-(((t - .55) / .1) ** 2)) * (abs(d) < 1.2 ? 1 : 0); } });
  P.plate(fn, { nu, nv: vs.length - 1, vs, closed: true, color: STEEL, skin: 'head', uv: PUV(.75, .2), rims: ['v0'], rimR: .0085, thick: .007, skip: slit, shade: (u, t) => mix(.72, 1.05, t) });
  // breath holes: little crosses of dark on both cheeks
  for (const s of [1, -1]) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const a = s * (.30 + c * .15), q = [0, 0, 0]; fn(((a + TAU) % TAU) / TAU, .30 - r * .085 + (c % 2) * .02, q); P.ball([q[0] * 1.005, q[1], q[2] * 1.005], [.0052, .0052, .0052], { color: [.004, .004, .005], skin: 'head', nu: 7, nv: 4 }); }
  // brow band and studs
  for (const y of [1.668, 1.686]) P.tube(ring(y, .1145, .1145 * zs, 0, 0, 48), .0042, { color: BRASS, skin: 'head', loop: true, seg: 6 });
  for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * TAU; P.rivet([.1165 * sin(a), 1.677, .1165 * zs * cos(a)], .0055, { skin: 'head' }); }
  // crown
  const crown = lofter([[1.672, .1135, .1135 * zs], [1.72, .1105, .1105 * zs], [1.765, .1055, .1055 * zs], [1.80, .0985, .0985 * zs], [1.825, .086, .086 * zs], [1.842, .066, .066 * zs], [1.852, .040, .040 * zs], [1.856, .0, .0]]);
  H.grid(crown, { nu: 48, nv: 22, closed: true, color: STEEL, skin: 'head', uv: [18, 6.5], shade: (u, t) => .92 + .2 * t });
  // the dark inside
  C.grid(lofter([[1.48, .108, .112], [1.56, .106, .100], [1.68, .100, .095]]), { nu: 24, nv: 3, closed: true, color: [.003, .003, .004], skin: 'head' });
  // rim round the sight
  for (const s of [1, -1]) { const pts = [], q = [0, 0, 0], u0 = 1 / nu, u1 = half / nu, pushP = (u, t) => { fn(s > 0 ? u : 1 - u, t, q); pts.push([q[0] * 1.012, q[1], q[2] * 1.012]); };
    for (let i = 0; i <= 8; i++) pushP(mix(u0, u1, i / 8), vs[7]); for (let i = 0; i <= 8; i++) pushP(mix(u1, u0, i / 8), vs[5]); P.tube(pts, .0032, { color: BRASS, skin: 'head', loop: true, seg: 5 }); }
  // socket for the feather
  P.tube([[-.02, 1.815, -.060], [-.02, 1.845, -.052], [-.021, 1.862, -.052]], (k) => .013 - .003 * k, { color: BRASS, skin: 'head', seg: 8 });
}

function feather(C, bind) {
  // spine curves up and back; barbs are a folded strip with notches
  const p0 = bind.plume1, path = [[0, 0, 0], [0, .06, -.012], [0, .115, -.05], [0, .145, -.115], [0, .140, -.19], [0, .11, -.265], [0, .055, -.325], [0, -.005, -.355]];
  const at = (t, k) => { const x = t * (path.length - 1), i = min(path.length - 2, Math.floor(x)), f = x - i, a = path[max(0, i - 1)], b = path[i], c = path[i + 1], d = path[min(path.length - 1, i + 2)]; const m0 = (c[k] - a[k]) / 2, m1 = (d[k] - b[k]) / 2, f2 = f * f, f3 = f2 * f; return (2 * f3 - 3 * f2 + 1) * b[k] + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * c[k] + (f3 - f2) * m1; };
  const skin = (x, y, z) => { const t = clamp((p0[2] - z) / .33, 0, 1), a = 1 - sstep(.08, .30, t), c = sstep(.35, .70, t); return [['plume1', a], ['plume2', max(0, 1 - a - c)], ['plume3', c]]; };
  C.tube(Array.from({ length: 16 }, (_, i) => { const t = i / 15; return [p0[0] + at(t, 0), p0[1] + at(t, 1), p0[2] + at(t, 2)]; }), (k) => .0042 * (1 - k * .8), { color: [.7, .62, .55], skin, seg: 5 });
  // two shorter ones lie against the big one
  for (const [side, k0, dark] of [[1, .80, .62], [-1, .66, .48]]) for (const s of [1, -1]) C.grid((u, t, p) => {
    const w = (.046 * sin(PI * t ** .6) ** .8 + .003) * (1 - .30 * max(0, sin(t * 58 + s + side)) ** 6 * u), k = clamp(t * .94 + .05 - u * .05 + .03, 0, 1);
    p[0] = p0[0] + side * (.004 + .040 * t) + s * u * w * .85; p[1] = p0[1] + at(k, 1) * (k0 + .06) - .010 * t - u * w * .30 + .004 * sin(t * 70) * u; p[2] = p0[2] + at(k, 2) * k0 + .012 * t;
  }, { nu: 4, nv: 40, color: (u, t) => { const k = (.5 + .7 * t) * dark; return t < .1 ? [.3, .2, .18] : [.42 * k, .04 * k, .05 * k]; }, skin, uv: [2, 14], flip: s < 0, shade: (u, t) => .7 + .45 * u });
  for (const s of [1, -1]) C.grid((u, t, p) => {
    const w = (.060 * sin(PI * t ** .62) ** .8 + .004) * (1 - .26 * max(0, sin(t * 61 + s)) ** 6 * u), k = clamp(t * .94 + .05 - u * .045 + .03, 0, 1);
    const e = .01, tx = at(min(1, k + e), 1) - at(max(0, k - e), 1), tz = at(min(1, k + e), 2) - at(max(0, k - e), 2), l = hypot(tx, tz) || 1;
    p[0] = p0[0] + s * u * w * .80; p[1] = p0[1] + at(k, 1) + (-tz / l) * -u * w * .55 + .004 * sin(t * 60) * u; p[2] = p0[2] + at(k, 2) + (tx / l) * -u * w * .55;
  }, { nu: 5, nv: 64, color: (u, t) => { const k = .6 + .85 * t; return t < .1 ? [.5, .4, .36] : [.46 * k, .035 * k, .042 * k]; }, skin, uv: [2, 14], flip: s < 0, shade: (u, t) => .7 + .4 * u });
}

function buildSword(sword, std, pt) {
  const mkB = () => { const b = new Builder(['x'], { x: [0, 0, 0] }); return b; };
  const len0 = .125, len1 = 1.385, b = mkB(), o = { skin: 'x' };
  // blade: flattened diamond section, long taper; the needle's eye is a slot above the guard
  const half = (t) => { const w = mix(.036, .027, t) * (1 + .22 * exp(-(((t - .13) / .07) ** 2))); return w * (t < .88 ? 1 : sqrt(max(0, 1 - ((t - .88) / .12) ** 1.6))); };
  const thick = (t) => .0085 * (1 - .45 * t);
  const vs = []; for (let i = 0; i <= 40; i++) vs.push(i < 30 ? i / 30 * .86 : mix(.86, 1, (i - 30) / 10));
  const EY0 = .075, EY1 = .195, eyeW = (t) => (t > EY0 && t < EY1 ? .0095 * sqrt(1 - ((2 * (t - EY0) / (EY1 - EY0) - 1) ** 2)) : 0);
  for (const s of [1, -1]) for (const e of [1, -1]) {
    // each face: from the eye/centre line out to the edge, with a hollow
    b.grid((u, t, p) => { const w = half(t), i = eyeW(t), z = mix(i, w, u), f = u; p[2] = z * e; p[1] = mix(len0, len1, t); p[0] = s * thick(t) * (1 - f) ** .75 * (1 - .28 * sin(PI * min(1, f * 1.6)) * (t < .7 ? 1 : 0)); }, { nu: 6, nv: 40, vs, color: (u, t) => (u > .7 ? [.95, .97, 1] : [.58, .60, .68]), ...o, uv: [.25, 4], flip: s * e < 0 });
  }
  for (const s of [1, -1]) b.grid((u, t, p) => { const k = mix(EY0, EY1, t), w = eyeW(k); p[0] = mix(-1, 1, u) * thick(k) * .98; p[1] = mix(len0, len1, k); p[2] = s * w; }, { nu: 1, nv: 14, color: [.25, .22, .22], ...o, flip: s < 0 });
  // guard: a crescent moon of brass, horns toward the point
  const g = mkB(), moon = []; for (let i = 0; i <= 22; i++) { const a = mix(-1, 1, i / 22), z = a * .128; moon.push([0, .098 + .052 * a * a * a * a + .020 * a * a, z]); }
  g.tube(moon, (k) => .0165 * (1 - .82 * abs(2 * k - 1) ** 2.2) + .0035, { color: BRASS, ...o, seg: 9 });
  g.ball([0, .104, 0], [.017, .026, .027], { color: BRASS, ...o, nu: 14, nv: 8 });
  g.ball([0, .150, .128], .008, { color: BRASS, ...o }); g.ball([0, .150, -.128], .008, { color: BRASS, ...o });
  // grip bound in red thread, pearl pin-head for a pommel
  g.grid((u, t, p) => { const a = u * TAU, r = .0155 + .002 * sin(PI * t) + .0016 * sin(t * 150 + a * 2); p[0] = r * sin(a) * .86; p[1] = mix(-.185, .092, t); p[2] = r * cos(a) * 1.12; }, { nu: 12, nv: 96, closed: true, color: (u, t) => (sin(t * 150 + u * TAU * 2) > -.3 ? [.34, .025, .03] : [.12, .01, .012]), ...o, uv: [1, 1] });
  g.tube(ring(-.186, .017, .019, 0, 0, 14), .005, { color: BRASS, ...o, loop: true });
  const geoOf = (q) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(q.nor, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(q.col, 3)); G.setIndex(q.idx); return G; };
  const u = { uCharge: { value: 0 }, uCoin: { value: 0 }, uTime: { value: 0 }, uFoul: { value: 0 } };
  const bm = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: .5, roughnessMap: pt.rough, normalMap: pt.normal, normalScale: new THREE.Vector2(.14, .14), envMapIntensity: 2 });
  bm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBl = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBl; uniform float uCharge, uCoin, uTime, uFoul; ' + ROT_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float seam = 0.; { float y = vBl.y, z = abs(vBl.z), a = fwidth(z) + 2e-4, c = fract(y * 21.), b = fwidth(y * 21.);      // a running stitch of gold down the middle of the needle
          seam = (1. - smoothstep(.0026, .0026 + a, z)) * smoothstep(.12, .12 + b, c) * (1. - smoothstep(.72, .72 + b, c)) * step(.32, y) * step(y, 1.12);
          float g = (1. - smoothstep(.0050, .0050 + a, z)) * step(.30, y) * step(y, 1.14); diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .6 * g), vec3(.95, .62, .22), seam); }
        float foul = 0.;                                                      // what is inside her sticks to the steel, worst at the point
        if (uFoul > .02) { float y = (vBl.y - .12) / 1.26, n = rotN(vBl * vec3(60., 34., 60.));
          vec2 q = rotSpots(vBl * vec3(26., 13., 26.) + n * .3, uFoul * (.55 + .5 * y), (n - .5) * .34);
          float tar = smoothstep(-.03, .05, q.y); foul = max(smoothstep(-.12, .08, q.x) * .85, tar);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.15, .075, .028) * (.6 + .8 * n), vec3(.014, .010, .008), tar), foul); }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor *= 1. - foul * .85; roughnessFactor = mix(roughnessFactor, .85, foul);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float y = (vBl.y - .12) / 1.26, e = smoothstep(.35, 1., abs(vBl.z) / .034);
          float run = smoothstep(uCharge * 1.25 - .12, uCharge * 1.25 - .30, y) * step(.001, uCharge);
          float flick = .75 + .25 * sin(y * 38. - uTime * 17.) * sin(y * 11. + uTime * 9.);
          totalEmissiveRadiance += vec3(.55, .75, 1.35) * (run * (.35 + 1.6 * e) * flick * (.6 + uCharge));
          totalEmissiveRadiance += vec3(1.25, 1.3, 1.5) * uCoin * (.7 + 2.6 * e) * flick;
          totalEmissiveRadiance += (vec3(.03, .038, .055) * (1. + 4.5 * e * e) + vec3(.10, .06, .015) * seam) * (1. - .8 * foul); }`);
  };
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; sword.add(m); return m; };
  add(geoOf(b), bm);
  add(geoOf(g), std({ metalness: 1, roughness: .8, roughnessMap: pt.rough, normalMap: pt.normal, normalScale: new THREE.Vector2(.3, .3) }));
  const pearl = add(new THREE.SphereGeometry(.0245, 18, 12), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...PEARL), roughness: .22, metalness: .05, clearcoat: .6, clearcoatRoughness: .15 })); pearl.position.y = -.208;
  const eye = new THREE.Object3D(); eye.position.set(0, mix(len0, len1, .12), 0); sword.add(eye);
  return { eye, update(time, c, k, foul) { u.uTime.value = time; u.uCharge.value = c; u.uCoin.value = k; u.uFoul.value = foul; } };
}

// little milk tooth with two roots
export function toothGeometry(size = .06) {
  const g = new THREE.BufferGeometry(), nu = 20, nv = 12, pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const t = j / nv, a = i / nu * TAU;
    let r = t < .5 ? .5 * sqrt(max(0, 1 - ((.5 - t) / .5) ** 2.6)) : mix(.5, .30, sstep(.5, .75, t));
    let x = r * sin(a) * 1.0, z = r * cos(a) * .82, y = .55 - t * 1.0; const root = sstep(.66, 1, t);
    if (t < .18) y -= .10 * (1 - (r / .5)) - .05 * abs(sin(a * 2)) * r;                    // cusps
    x = mix(x, (x >= 0 ? 1 : -1) * (.20 + .06 * root) + x * .42 * (1 - root * .8), root); z *= 1 - root * .72; y += root * (.42 * max(0, 1 - abs(sin(a)) / .6) - .16);
    pos.push(x * size, y * size, z * size);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function buildTeeth(root, bones, game) {
  const N = 10, mat = new THREE.MeshPhysicalMaterial({ color: 0xf1e6d2, roughness: .28, clearcoat: .5, clearcoatRoughness: .2, emissive: 0x9fb4d8, emissiveIntensity: .22 });
  addRot(mat, { size: .062, base: -.007, height: .037, instanced: true });
  const mesh = new THREE.InstancedMesh(toothGeometry(.062), mat, N), aRot = rotAttribute(mesh, (i) => (i * .37 + .13) % 1); mesh.castShadow = false; mesh.frustumCulled = false; bones.chest.add(mesh);
  const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = mix(-1, 1, t); const q = -a * 66 * D; pts.push(new THREE.Vector3(.224 * sin(q), .098 + .125 * a * a, -.236 * cos(q) - .012)); }
  const cv = new THREE.CatmullRomCurve3(pts); const line = new THREE.Mesh(new THREE.TubeGeometry(cv, 40, .0036, 5), new THREE.MeshStandardMaterial({ color: 0x8a0f12, roughness: .8 })); bones.chest.add(line);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), on = new Float32Array(N).fill(1), want = new Float32Array(N).fill(1), sw = new Float32Array(N), sv = new Float32Array(N);
  const bad = new Float32Array(N), gold = new Float32Array(N), WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color(1.15, .72, .26), tint = new THREE.Color(); for (let i = 0; i < N; i++) mesh.setColorAt(i, WHITE);
  let count = N;
  return {
    set(n) { count = Math.ceil(n - .001); for (let i = 0; i < N; i++) { const a = clamp(n - i, 0, 1); if (want[i] !== a) sv[i] += 6; want[i] = a; } },
    update(dt, time, vel) {
      const push = clamp(vel.y * .1, -.5, .5), row = game.teeth?.row, clean = 1 - (game.rot?.wash || 0);
      for (let i = 0; i < N; i++) {                                          // left to right like the row on the screen: the last ones are those he put back in
        const what = row && i < count ? row[i - count + row.length] : null, e = 1 - exp(-5 * dt);
        const b = bad[i], g = gold[i]; bad[i] += ((what === 'rot' ? clean : 0) - b) * e; gold[i] += ((what === 'gold' ? 1 : 0) - g) * e;
        if (abs(bad[i] - b) > .0005) { aRot.setX(i, bad[i]); aRot.needsUpdate = true; }
        if (abs(gold[i] - g) > .0005) { mesh.setColorAt(i, tint.lerpColors(WHITE, GOLD, gold[i])); mesh.instanceColor.needsUpdate = true; }
      }
      for (let i = 0; i < N; i++) {
        on[i] += (want[i] - on[i]) * (1 - exp(-14 * dt)); sv[i] += (-120 * sw[i] + push * 30 + sin(time * 2 + i) * .8) * dt; sv[i] *= exp(-6 * dt); sw[i] += sv[i] * dt;
        const at = .07 + .86 * (i + .5) / N; cv.getPointAt(at, p); const a = 1 - 2 * at, k = on[i];
        p.y -= .024; p.z -= .006; p.x *= 1.03; e.set(.12 + sw[i], a * -.95, a * .42 + bad[i] * (i % 2 ? .62 : -.62)); q.setFromEuler(e); s.setScalar(k < .02 ? .0001 : k > .3 && k < .7 ? .8 : mix(.4, 1, k)); mesh.setMatrixAt(i, m.compose(p, q, s));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// what he has between the fingers of the free hand: a tooth, a gold one, a rotten one, a coin
function buildPalm(bones) {
  const S = .12, mat = new THREE.MeshPhysicalMaterial({ color: 0xf1e6d2, roughness: .28, clearcoat: .5, clearcoatRoughness: .2, emissive: 0x9fb4d8, emissiveIntensity: .3 });
  const rot = addRot(mat, { size: S, base: -.014, height: S * .6, seed: .3 });
  const tooth = new THREE.Mesh(toothGeometry(S), mat), coin = new THREE.Mesh(new THREE.CylinderGeometry(.062, .062, .012, 26), new THREE.MeshStandardMaterial({ color: 0xdfe6f2, metalness: 1, roughness: .4, emissive: 0x8fb2ff, emissiveIntensity: .5 }));
  const at = new THREE.Group(); at.position.set(-.030, -.205, .030); at.rotation.set(.3, .3, .2); coin.rotation.x = 1.2; at.add(tooth, coin); bones.handL.add(at);
  let what = null, size = 0; tooth.scale.setScalar(.0001); coin.scale.setScalar(.0001); tooth.frustumCulled = coin.frustumCulled = false;
  return {
    hold(kind) {
      if (kind && kind !== what) { rot.value = kind === 'rot' ? .95 : 0; mat.color.set(kind === 'gold' ? 0xf0a83c : 0xf1e6d2); size = 0; }
      what = kind;
    },
    update(dt) {
      size = what ? min(1, size + dt * 22) : 0;
      tooth.scale.setScalar(what && what !== 'coin' ? max(.0001, size) : .0001); coin.scale.setScalar(what === 'coin' ? max(.0001, size) : .0001);
    },
  };
}

// what the last night gave him, sewn on his right shoulder: a piece of her mask if he broke her, her shilling if he paid
function buildTrophy(bones) {
  const at = new THREE.Group(), out = new THREE.Vector3(-.50, .42, -.76).normalize();
  at.position.set(-.16, -.01, 0).addScaledVector(out, .148); at.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(out, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))); bones.clavR.add(at);
  const red = new THREE.MeshStandardMaterial({ color: 0x8a0f12, roughness: .8 });
  const stitch = (g, x, y, z, a) => { const c = cos(a), s = sin(a), p = [[-.020, -.012], [-.012, .008], [.012, .008], [.020, -.012]].map(([l, h]) => new THREE.Vector3(x + l * c, y + l * s, z + h)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 8, .0038, 5), red)); };

  // the shard: rings from the rim of the eye out to the break
  const struck = new THREE.Group(), S = .118, ex = .2, ey = .15, nu = 96;
  const edge = [[.95, .55], [.62, 1], [.1, 1.18], [-.35, .95], [-.3, .55], [-.62, .2], [-.42, -.25], [-.6, -.7], [-.1, -1.15], [.25, -.95], [.55, -.5], [.98, -.2]].map(([x, y]) => ({ x, y, a: (Math.atan2(y - ey, x - ex) + TAU) % TAU }));
  const rim = (a) => { let i = edge.findIndex((e) => e.a > a); if (i < 0) i = 0; const q = edge[i], p = edge[(i + edge.length - 1) % edge.length], k = ((a - p.a + TAU) % TAU) / ((q.a - p.a + TAU) % TAU); return [mix(p.x, q.x, k), mix(p.y, q.y, k)]; };
  const rows = [[0, -.010], [0, 0], [.10, .004], [.22, .003], [.40, 0], [.62, 0], [.82, 0], [1, 0], [1, -.010]], pos = [], col = [], idx = [];
  rows.forEach(([t, h], r) => { for (let i = 0; i <= nu; i++) {
    const a = i / nu * TAU, [ox, oy] = rim(a % TAU), x = mix(ex + .34 * cos(a), ox, t) * S, y = mix(ey + .17 * sin(a) + .05 * cos(a), oy, t) * S;
    pos.push(x, y, h - 3 * (x * x + y * y));
    const soot = 1 - sstep(.05, .5, t), tear = abs(x / S - ex - .1) < .07 && y < ey * S && t > .05 ? .75 : 0, k = max(soot * .92, tear), raw = r > 6 ? .8 : 1;
    col.push(mix(.80, .07, k) * raw, mix(.75, .035, k) * raw, mix(.68, .06, k) * raw);
    if (r && i) { const c = r * (nu + 1) + i, b = c - nu - 1; idx.push(b - 1, c - 1, b, b, c - 1, c); }
  } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const china = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .3, clearcoat: .5, clearcoatRoughness: .2 }), rot = addRot(china, { size: S, base: -S, height: S * 2, seed: .6 });   // it is still hers: it goes bad with her
  struck.add(new THREE.Mesh(g, china));
  const dark = new THREE.Mesh(new THREE.CircleGeometry(.37 * S, 20), new THREE.MeshStandardMaterial({ color: 0x07060a, roughness: .9 })); dark.position.set(ex * S, ey * S, -.012); struck.add(dark);   // no looking through him
  stitch(struck, .8 * S, .72 * S, -.040, .8); stitch(struck, -.02 * S, -1.08 * S, -.038, -1.4); stitch(struck, -.36 * S, .72 * S, -.022, 2.9);

  // the shilling, with her moon on it
  const paid = new THREE.Group(), silver = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, metalness: 1, roughness: .38, emissive: 0x8fb2ff, emissiveIntensity: .12 });
  const disc = new THREE.LatheGeometry([[0, -.005], [.090, -.005], [.093, .003], [.090, .010], [.080, .010], [.074, .003], [0, .003]].map(([r, h]) => new THREE.Vector2(r, h)), 40).rotateX(PI / 2);
  const moon = new THREE.Shape(); moon.absarc(0, 0, .050, .9, TAU - .9, false); moon.absarc(.030, 0, .040, TAU - 1.65, 1.65, true);
  paid.add(new THREE.Mesh(disc, silver), new THREE.Mesh(new THREE.ExtrudeGeometry(moon, { depth: .006, bevelEnabled: false, curveSegments: 20 }), new THREE.MeshStandardMaterial({ color: 0x1d2136, metalness: .6, roughness: .5 })));
  stitch(paid, .060, .060, .010, PI / 4); stitch(paid, -.060, .060, .010, PI * .75); stitch(paid, 0, -.085, .010, PI / 2);

  struck.position.z = -.016; paid.position.z = -.036;
  for (const o of [struck, paid]) { o.visible = false; at.add(o); o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); }
  return { rot, set(ending) { struck.visible = ending === 'struck'; paid.visible = ending === 'paid'; } };
}

function buildCoins(bones, pt) {
  // up to three silver coins tucked behind the belt
  const g = new THREE.CylinderGeometry(.040, .040, .008, 26), mat = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, metalness: 1, roughness: .55, roughnessMap: pt.rough, emissive: 0x8fb2ff, emissiveIntensity: .35 });
  const mesh = new THREE.InstancedMesh(g, mat, 3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), on = [0, 0, 0], want = [0, 0, 0], qy = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  mesh.frustumCulled = false; bones.hips.add(mesh);
  return {
    set(n) { for (let i = 0; i < 3; i++) want[i] = i < n ? 1 : 0; },
    update(dt) {
      for (let i = 0; i < 3; i++) { on[i] += (want[i] - on[i]) * (1 - exp(-12 * dt)); const a = PI + .75 + i * .42; p.set(.178 * sin(a), .045 - i * .004, .152 * cos(a)); e.set(PI / 2 - .12, 0, 0); q.setFromEuler(e); q.premultiply(qy.setFromAxisAngle(UP, a)); s.setScalar(max(.0001, on[i] * (1 + .5 * sin(PI * on[i])))); mesh.setMatrixAt(i, m.compose(p, q, s)); }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
