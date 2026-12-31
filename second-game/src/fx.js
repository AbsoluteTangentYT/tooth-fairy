// Everything that flies, glows, cracks or bursts.
// Particles are stateless: a spawn writes 24 floats once, the vertex shader does the rest.
import * as THREE from 'three';
import { meshSDF, sdEllipsoid, sdCapsule, smin, smax, fbm3 } from './sdf.js';

const MAX_P = 5000, STRIDE = 24;
const MAX_DECALS = 72;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const srnd = (a = 1) => (Math.random() * 2 - 1) * a;
const lin = (hex) => new THREE.Color(hex);          // hex is sRGB, three converts to linear

export const FX_COLORS = {
  milk: lin(0xe9f0ff), enamel: lin(0xf4ead6), mint: lin(0x8ff5e0), rose: lin(0xff2f63), gold: lin(0xffc46b),
  silver: lin(0xdfe8f5), indigo: lin(0x5a4fd0), dust: lin(0x6f7396), hot: lin(0xfff1cf), moon: lin(0x9fc0ff),
};
const C = FX_COLORS;

// ---------------------------------------------------------------- sprite sheet, 4 x 4 cells
const T = { glow: 0, star: 1, smoke: 2, smoke2: 3, feather: 4, scale: 5, streak: 6, shard: 7, moth: 8, ring: 9, tooth: 10, drop: 11, burst: 12, wisp: 13 };
function atlas() {
  const S = 128, N = 4, W = S * N, data = new Uint8ClampedArray(W * W * 4);
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cell = (i, f) => {
    const ox = (i % N) * S, oy = ((i / N) | 0) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1;
      const edge = 1 - sm(0.90, 0.985, Math.max(Math.abs(u), Math.abs(v)));
      const [l, a] = f(u, v, Math.hypot(u, v));
      const o = ((oy + y) * W + ox + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = l * 255; data[o + 3] = Math.min(1, Math.max(0, a)) * edge * 255;
    }
  };
  cell(T.glow, (u, v, r) => [1, Math.exp(-r * r * 6) * (1 - sm(0.7, 1, r)) + 0.35 * Math.exp(-r * r * 60)]);
  cell(T.star, (u, v, r) => {
    const x = Math.abs(u), y = Math.abs(v);
    const a = Math.exp(-y * 46 * (0.35 + x)) * Math.exp(-x * 3.6) + Math.exp(-x * 46 * (0.35 + y)) * Math.exp(-y * 3.6);
    return [1, a * (1 - sm(0.75, 1, r)) + Math.exp(-r * r * 26) * 0.55];
  });
  const smoke = (sx) => (u, v, r) => {
    const n = fbm3(u * 2.1 + sx, v * 2.1 - sx, sx * 1.7, 5) + 0.5, m = fbm3(u * 4 + sx, v * 4, 9.1 + sx, 3);
    const a = sm(0.16, 0.75, n + 0.30 - r * 0.72) * (1 - sm(0.55, 0.98, r));
    return [0.62 + 0.38 * sm(-0.4, 0.5, m - v * 0.5), a * 0.9];
  };
  cell(T.smoke, smoke(3.1)); cell(T.smoke2, smoke(11.7));
  cell(T.feather, (u, v) => {
    const bend = 0.18 * v * v - 0.06, x = u - bend, w = 0.30 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v + 0.02) / 0.88, 2.2))) * (0.78 + 0.3 * -v);
    const barb = 0.80 + 0.20 * Math.sin((v * 1.0 - Math.abs(x) * 1.5) * 46);
    const quill = 1 - sm(0.012, 0.035, Math.abs(x)) * 1;
    const a = Math.max((1 - sm(w - 0.05, w + 0.015, Math.abs(x))) * (Math.abs(v) < 0.88 ? 1 : 0), Math.abs(v) < 0.94 ? quill : 0);
    return [Math.max(0.55, barb * (0.75 + 0.25 * (1 - Math.abs(x) / 0.35))), a];
  });
  cell(T.scale, (u, v) => { const w = 0.42 * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.1) / 0.8, 2))) * (0.55 + 0.45 * sm(-0.9, 0.5, v)); return [0.6 + 0.4 * sm(0.7, -0.6, v), 1 - sm(w - 0.09, w, Math.abs(u))]; });
  cell(T.streak, (u, v) => [1, Math.exp(-u * u * 34) * Math.pow(Math.max(0, 1 - v * v), 1.6)]);
  cell(T.shard, (u, v) => {
    const d = Math.max(-0.62 - v + u * 0.25, v * 0.52 + u * 0.95 - 0.42, v * 0.34 - u * 0.98 - 0.36);
    return [u * 0.8 - v * 0.5 > 0.02 ? 1 : 0.58, 1 - sm(-0.02, 0.03, d)];
  });
  cell(T.moth, (u, v) => {
    const x = Math.abs(u);
    const fx = x - 0.43, fy = v - 0.25, up = Math.hypot((fx * 0.853 + fy * 0.523) / 0.52, (-fx * 0.523 + fy * 0.853) / (0.23 + 0.10 * x));
    const hx = x - 0.27, hy = v + 0.27, lo = Math.hypot((hx * 0.94 + hy * 0.34) / 0.22, (-hx * 0.34 + hy * 0.94) / 0.48);
    const body = Math.hypot(x / 0.07, (v - 0.04) / 0.32), eye = Math.hypot(x - 0.46, v - 0.30) / 0.075;
    const a = Math.max(1 - sm(0.90, 1.0, up), 1 - sm(0.88, 1.0, lo), 1 - sm(0.85, 1, body));
    const wing = 1 - 0.52 * sm(0.2, 1, Math.min(up, lo)) - 0.10 * sm(0.0, -0.6, v) - 0.10 * Math.abs(Math.sin(Math.atan2(v, x + 0.02) * 13));
    return [body < 1 ? 1 : eye < 1 ? 0.45 : wing, a];
  });
  cell(T.ring, (u, v, r) => [1, Math.exp(-Math.pow((r - 0.74) * 15, 2)) + 0.18 * Math.exp(-Math.pow((r - 0.62) * 6, 2))]);
  cell(T.tooth, (u, v) => {
    const x = Math.abs(u), crown = Math.hypot(u / 0.52, (v + 0.24) / 0.46), root = Math.max(x - (0.40 - 0.30 * sm(0, 0.8, v)), Math.abs(v - 0.25) - 0.5);
    const a = Math.max(1 - sm(0.92, 1, crown), 1 - sm(-0.03, 0.03, root));
    return [Math.min(1, 0.98 - 0.35 * sm(0.0, 0.7, v) - 0.2 * sm(0.1, 0.6, u)), a];
  });
  cell(T.drop, (u, v, r) => [0.7 + 0.5 * Math.exp(-((u + 0.25) ** 2 + (v + 0.3) ** 2) * 14), 1 - sm(0.55, 0.62, r)]);
  cell(T.burst, (u, v, r) => {
    const a = Math.atan2(v, u), k = Math.pow(Math.abs(Math.sin(a * 5.5 + 0.7) * Math.sin(a * 3.0 + 2.1)), 3.2) + 0.12;
    return [1, Math.min(1, k * Math.exp(-r * 2.9) * 2.6 + Math.exp(-r * r * 40)) * (1 - sm(0.75, 1, r))];
  });
  cell(T.wisp, (u, v, r) => { const n = fbm3(u * 1.3, v * 5, 4.2, 4) + 0.5; return [1, sm(0.35, 0.9, n) * (1 - sm(0.3, 0.95, r))]; });
  const tex = new THREE.DataTexture(data, W, W, THREE.RGBAFormat);
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2; tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- particle recipes
// life, size in [min,max]; grow = size at death / size at birth; add 1 = pure light, 0 = opaque matter
const P = {
  spark: { tex: T.streak, life: [0.25, 0.7], size: [0.035, 0.07], grow: 0.3, grav: 13, drag: 1.6, stretch: 0.055, add: 1, floor: 1 },
  sparkSlow: { tex: T.glow, life: [0.6, 1.5], size: [0.04, 0.1], grow: 0.1, grav: 3, drag: 2.2, add: 1, floor: 1, turb: 0.2 },
  glitter: { tex: T.star, life: [0.5, 1.6], size: [0.08, 0.24], grow: 0.2, grav: 1.4, drag: 2.6, add: 1, spin: 2.4, turb: 0.5, floor: 1 },
  mote: { tex: T.glow, life: [0.9, 2.4], size: [0.05, 0.12], grow: 0.2, grav: -0.25, drag: 1.6, add: 1, turb: 0.6, fadeIn: 0.2 },
  dust: { tex: T.smoke, life: [0.7, 1.7], size: [0.6, 1.3], grow: 2.6, grav: -0.15, drag: 2.8, add: 0, spin: 0.5, fadeIn: 0.06 },
  puff: { tex: T.smoke2, life: [0.4, 0.8], size: [0.25, 0.5], grow: 2.4, grav: -0.2, drag: 3.2, add: 0, spin: 0.8, fadeIn: 0.05 },
  glowSmoke: { tex: T.smoke, life: [0.5, 1.2], size: [0.6, 1.4], grow: 2.2, grav: -0.6, drag: 2.4, add: 0.85, spin: 0.7, fadeIn: 0.08 },
  shard: { tex: T.shard, life: [0.8, 1.8], size: [0.05, 0.16], grow: 0.9, grav: 14, drag: 0.7, add: 0, spin: 14, floor: 1, solid: 1 },
  chunk: { tex: T.shard, life: [1.2, 2.4], size: [0.14, 0.36], grow: 1, grav: 15, drag: 0.4, add: 0, spin: 9, floor: 1, solid: 1 },
  feather: { tex: T.feather, life: [2.6, 5], size: [0.16, 0.34], grow: 1, grav: 1.1, drag: 2.4, add: 0, spin: 1.6, turb: 1.3, floor: 1, solid: 1 },
  scale: { tex: T.scale, life: [1.0, 2.6], size: [0.05, 0.12], grow: 0.5, grav: 0.7, drag: 2.0, add: 0.6, spin: 5, turb: 0.8, floor: 1 },
  moth: { tex: T.moth, life: [2.4, 5], size: [0.13, 0.32], grow: 0.8, grav: -0.7, drag: 0.8, add: 0.3, spin: 0.4, turb: 2.6, fadeIn: 0.1, solid: 1 },
  toothlet: { tex: T.tooth, life: [1.6, 3.2], size: [0.10, 0.17], grow: 1, grav: 13, drag: 0.35, add: 0, spin: 10, floor: 1, solid: 1 },
  milk: { tex: T.drop, life: [0.5, 1.1], size: [0.04, 0.11], grow: 0.6, grav: 11, drag: 0.8, add: 0.1, floor: 1, stretch: 0.02, solid: 1 },
  // flashes: floor -1 = they run on real time, a hitstop never holds them in front of the fight
  flare: { tex: T.star, life: [0.16, 0.16], size: [1, 1], grow: 0.2, grav: 0, drag: 0.1, add: 1, spin: 1.2, floor: -1 },
  bloomFlash: { tex: T.glow, life: [0.13, 0.13], size: [1, 1], grow: 1.4, grav: 0, drag: 0.1, add: 1, floor: -1 },
  impact: { tex: T.burst, life: [0.14, 0.14], size: [1, 1], grow: 1.6, grav: 0, drag: 0.1, add: 1, floor: -1 },
  cut: { tex: T.streak, life: [0.16, 0.16], size: [0.11, 0.11], grow: 0.15, grav: 0, drag: 15, stretch: 0.055, add: 1, floor: -1 },
  ringFlash: { tex: T.ring, life: [0.2, 0.2], size: [1, 1], grow: 2.2, grav: 0, drag: 0.1, add: 1, floor: -1 },
  wind: { tex: T.wisp, life: [0.25, 0.6], size: [0.5, 1.1], grow: 1.6, grav: 0, drag: 1.2, add: 0.8, stretch: 0.10, fadeIn: 0.2 },
};

const PVERT = /* glsl */`
attribute vec4 a0, a1, a2, a3, a4, a5;
uniform float uTime, uReal;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  float t = (a5.z < -0.5 ? uReal : uTime) - a0.w, life = a1.w;
  if (t < 0.0 || t >= life) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float f = t/life, k = max(a4.y, 0.05), ek = exp(-k*t);
  vec3 g = vec3(0.0, -a4.x/k, 0.0), vel = g + (a1.xyz - g)*ek;
  vec3 p = a0.xyz + g*t + (a1.xyz - g)*(1.0-ek)/k;
  float s = a3.w*6.2831;
  if (a5.y > 0.0) p += a5.y*min(t, 1.0)*vec3(sin(t*2.1+s*3.0)-sin(s*3.0), 0.5*(sin(t*2.9+s*5.0)-sin(s*5.0)), cos(t*1.7+s*4.0)-cos(s*4.0));
  bool landed = a5.z > 0.5 && p.y < 0.035;
  if (landed) p.y = 0.035;
  float size = a3.x*mix(1.0, a3.y, f*(2.0-f));
  vec4 mv = viewMatrix*vec4(p, 1.0);
  vec2 c = position.xy;
  vec2 cell = vec2(mod(a3.z, 4.0), floor(a3.z/4.0));
  vUv = (cell + vec2(position.x+0.5, position.y+0.5))/4.0;
  if (a4.z > 0.0) {
    vec2 d = (viewMatrix*vec4(vel, 0.0)).xy; float sp = length(d);
    d = sp > 1e-3 ? d/sp : vec2(0.0, 1.0);
    c = vec2(d.y, -d.x)*c.x*size + d*c.y*(size + sp*a4.z);
  } else {
    float an = s + a5.x*(landed ? 0.0 : t);
    if (a3.z > 7.5 && a3.z < 8.5) { c.x *= 0.25+0.75*abs(sin(t*19.0+s*7.0)); an = sin(s+t*0.9)*0.8; }
    float cs = cos(an), sn = sin(an);
    c = mat2(cs, sn, -sn, cs)*c*size;
    if (landed && a5.z > 0.5) c.y *= 0.45;
  }
  mv.xy += c;
  float fade = a5.w > 0.0 ? smoothstep(0.0, a5.w, f) : 1.0;
  fade *= 1.0 - smoothstep(0.55, 1.0, f);
  fade *= smoothstep(0.35, 1.5, -mv.z);
  vCol = vec4(a2.rgb, a2.w*fade); vAdd = a4.w;
  gl_Position = projectionMatrix*mv;
}`;
const PFRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  vec4 t = texture2D(uMap, vUv);
  float a = t.a*vCol.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol.rgb*t.rgb*a, a*(1.0-vAdd));
}`;

// ---------------------------------------------------------------- marks on the floor
const K = { circle: 0, line: 1, ring: 2, crack: 3, scar: 4, dark: 5, pool: 6 };
const DVERT = /* glsl */`
attribute vec4 a0, a1, a2, a3;
uniform float uTime;
varying vec2 vP; varying vec3 vCol; varying float vKind, vF, vT, vSeed; varying vec2 vSize;
void main(){
  float t = uTime - a1.z;
  if (t < 0.0 || t >= a1.w) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vP = position.xy*2.0; vCol = a2.rgb; vKind = a2.w; vF = t/a1.w; vT = t; vSeed = a3.x; vSize = a1.xy;
  vec2 q = vP*a1.xy; float c = cos(a0.w), s = sin(a0.w);
  // local +y of the mark looks along yaw
  vec3 w = vec3(a0.x + q.x*c + q.y*s, a0.y, a0.z - q.x*s + q.y*c);
  gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
}`;
const DFRAG = /* glsl */`
uniform float uTime;
varying vec2 vP; varying vec3 vCol; varying float vKind, vF, vT, vSeed; varying vec2 vSize;
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float band(float x, float c, float w){ return 1.0-smoothstep(0.0, w, abs(x-c)); }
void main(){
  float r = length(vP), a = 0.0, add = 1.0; vec3 col = vCol;
  float px = 1.0/max(vSize.x, 0.2);           // one metre in mark units
  if (vKind < 0.5) {                          // circle: a dental chart that closes
    if (r > 1.0) discard;
    float an = atan(vP.y, vP.x), f = vF;
    float rim = band(r, 0.965, 0.05*px+0.012) + 0.55*band(r, 0.86, 0.02*px+0.006);
    float tick = step(0.5, fract(an/6.2831853*20.0 + vT*0.12))*step(0.88, r)*step(r, 0.945)*0.5;
    float close = smoothstep(f*1.02, f*1.02-0.10, r)*0.34 + band(r, f, 0.05*px+0.015)*1.2;
    float pulse = 0.75+0.25*sin(vT*(10.0+f*26.0));
    a = (rim*0.9 + tick + close)*pulse*smoothstep(0.0, 0.08, f)*(1.0-smoothstep(0.95, 1.0, f));
    a += (1.0-smoothstep(0.0, 1.0, r))*0.10;
    col *= 1.0+1.6*f*f;
  } else if (vKind < 1.5) {                   // line: thread drawn along the floor
    float x = abs(vP.x), y = vP.y*0.5+0.5, f = vF;
    float side = band(x, 0.92, 0.10), fill = smoothstep(f+0.02, f-0.06, y)*0.30, head = band(y, f, 0.02)*0.9;
    float run = 0.5+0.5*sin(y*vSize.y*3.0 - vT*18.0);
    a = (side*0.8 + fill*(0.6+0.4*run) + head)*(1.0-smoothstep(0.93, 1.0, x))*smoothstep(0.0, 0.1, f)*(1.0-smoothstep(0.94, 1.0, f));
    a *= smoothstep(0.0, 0.03, y)*smoothstep(1.0, 0.97, y);
    col *= 1.0+1.5*f*f;
  } else if (vKind < 2.5) {                   // running ring
    if (r > 1.0) discard;
    float an = atan(vP.y, vP.x), f = sqrt(max(vF, 0.0))*0.45+vF*0.55, n = n2(vec2(an*7.0+vSeed, r*9.0-vT*5.0));
    float d = (f-r)*vSize.x;                  // metres behind the front
    a = smoothstep(-0.12, 0.03, d)*exp(-max(d, 0.0)*1.5)*(0.35+0.9*n) + exp(-abs(d)*8.0)*0.8;
    a *= (1.0-vF)*(1.0-smoothstep(0.93, 1.0, r));
  } else if (vKind < 3.5) {                   // cracked enamel, light cooling in the gaps
    if (r > 1.0) discard;
    float an = atan(vP.y, vP.x)/6.2831853+0.5, best = 0.0, kn = floor(r*5.0), kf = r*5.0-kn;
    for (int i=0;i<3;i++){                    // straight pieces with a kink at every knot, the way enamel breaks
      float N = 6.0+float(i)*5.0, x = an*N, id = floor(x), s = id+vSeed*31.0+float(i)*7.0;
      float off = mix(h1(s+kn*1.7), h1(s+(kn+1.0)*1.7), kf)-0.5, len = 0.4+0.6*h1(id*3.1+vSeed*13.0+float(i));
      float m = abs(fract(x)-0.5+off*0.7)/N*6.2831853*r*vSize.x, w = 0.055*max(1.0-r/len, 0.0);
      best = max(best, (1.0-smoothstep(w*0.4, w+0.008, m))*step(r, len)*step(0.2*float(i), r));
    }
    float xs = an*6.0, ids = floor(xs), cs = r*cos((fract(xs)-0.5)*1.0472);
    for (int j=0;j<2;j++){
      float R = 0.32+0.27*float(j)+0.14*(h1(ids*5.3+vSeed*19.0+float(j))-0.5);
      best = max(best, (1.0-smoothstep(0.010, 0.032, abs(cs-R)*vSize.x))*step(0.45, h1(ids*2.7+vSeed*11.0+float(j)*3.0)));
    }
    float hot = exp(-vT*1.9)*(1.25-r), fade = 1.0-smoothstep(0.7, 1.0, vF);
    a = best*fade; add = clamp(hot*1.6, 0.0, 1.0);
    col = mix(vec3(0.012, 0.010, 0.035), vCol*(1.0+3.0*hot), add);
    a = max(a*0.9, (1.0-smoothstep(0.05, 0.9, r))*0.30*fade*(1.0-add));
  } else if (vKind < 4.5) {                   // a cut in the floor
    float y = vP.y, w = (1.0-y*y)*(0.7+0.5*n2(vec2(y*14.0, vSeed*9.0)));
    float x = abs(vP.x+0.25*(n2(vec2(y*6.0, vSeed*5.0))-0.5))/max(w, 1e-3);
    float hot = exp(-vT*2.4), fade = 1.0-smoothstep(0.6, 1.0, vF);
    a = (1.0-smoothstep(0.10, 0.34, x))*fade; add = hot;
    col = mix(vec3(0.015, 0.012, 0.04), vCol*(1.0+4.0*hot), hot);
    a = max(a, exp(-x*2.2)*hot*0.5*step(w, 9.0)*(1.0-smoothstep(0.7, 1.0, abs(y))));
  } else if (vKind < 5.5) {                   // soft bruise
    a = exp(-r*r*3.5)*0.55*(1.0-vF)*(1.0-smoothstep(0.8, 1.0, r)); add = 0.0;
  } else {                                    // pool of moonlight
    if (r > 1.0) discard;
    float n = n2(vP*4.0+vT*0.6)*n2(vP*7.0-vT*0.8)*2.2;
    a = (1.0-smoothstep(0.2, 1.0, r))*(0.25+n)*sin(min(vF, 1.0)*3.14159)*0.8 + band(r, 0.9*sqrt(max(vF, 0.0)), 0.05)*(1.0-vF);
  }
  if (a < 0.003) discard;
  a = min(a, 1.0+add*3.0);
  gl_FragColor = vec4(col*a, min(a, 1.0)*(1.0-add));
}`;

// ---------------------------------------------------------------- blade ribbons
const TVERT = /* glsl */`
attribute vec2 aUv; attribute float aFade;
varying vec2 vU; varying float vFade;
void main(){ vU = aUv; vFade = aFade; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.0); }`;
const TFRAG = /* glsl */`
uniform vec3 uA, uB; uniform float uGain, uTime;
varying vec2 vU; varying float vFade;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
void main(){
  float age = clamp(vU.x, 0.0, 1.0), v = clamp(vU.y, 0.0, 1.0);  // age 0 fresh .. 1 gone, v 0 hilt .. 1 tip
  float streak = n2(vec2(v*26.0, age*2.0+uTime*0.7))*0.6+n2(vec2(v*70.0, age*3.0))*0.4;
  float body = smoothstep(0.0, 0.35, v)*pow(v, 1.4);
  float e = (v-0.965)*26.0, edge = exp(-e*e);
  float life = (1.0-age)*(1.0-age)*vFade;
  float eat = smoothstep(age*1.15-0.25, age*1.15+0.15, streak*0.75+v*0.35);
  float a = (body*(0.25+0.75*streak)*0.75+edge*1.7)*life*eat*smoothstep(1.0, 0.985, v);
  vec3 c = mix(uB, uA, clamp(edge+(1.0-age)*0.55*v, 0.0, 1.0));
  if (a < 0.003) discard;
  gl_FragColor = vec4(c*a*uGain, a*0.12);
}`;

// ---------------------------------------------------------------- standing wall of a running ring
const WVERT = /* glsl */`
varying vec2 vUv; varying vec3 vN, vV;
void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*vec3(position.x,0.0,position.z)); vV = normalize(cameraPosition-w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`;
const WFRAG = /* glsl */`
uniform vec3 uCol; uniform float uT, uA, uRad;
varying vec2 vUv; varying vec3 vN, vV;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
void main(){
  float x = vUv.x*max(floor(uRad*7.0), 6.0), y = clamp(vUv.y, 0.0, 1.0);
  float n = n2(vec2(x, y*2.5-uT*5.0))*0.65+n2(vec2(x*2.7, y*5.0-uT*8.0))*0.35;
  float a = smoothstep(y*1.15-0.15, y*1.15+0.25, n)*(1.0-y)*(0.55+0.45*max(0.0, 1.0-abs(dot(vN,vV))));
  a += exp(-y*22.0)*1.3;
  a *= uA;
  gl_FragColor = vec4(uCol*a, a*0.10);
}`;

// pillar of light
const BFRAG = /* glsl */`
uniform vec3 uCol; uniform float uT, uA, uRad;
varying vec2 vUv; varying vec3 vN, vV;
void main(){
  float f = pow(abs(dot(vN, normalize(vec3(vV.x,0.0,vV.z)))), 2.2);
  float n = 0.75+0.25*sin(vUv.x*62.0+uT*2.0)*sin(vUv.x*37.0-uT*3.0);
  float a = f*n*pow(clamp(1.0-vUv.y, 0.0, 1.0), 1.6)*uA;
  gl_FragColor = vec4(uCol*a, 0.0);
}`;

// ---------------------------------------------------------------- taut silver threads
const LVERT = /* glsl */`
attribute vec3 aA, aB; attribute vec4 aS; // width, brightness, seed, cut
varying vec2 vUv; varying vec4 vS; varying float vLen;
void main(){
  vec3 d = aB-aA; vLen = length(d);
  float y = position.y+0.5;
  vec3 p = mix(aA, aB, y); vec3 dir = d/max(vLen, 1e-3);
  vec3 side = normalize(cross(dir, cameraPosition-p));
  float px = length(cameraPosition-p)*0.0016;             // never thinner than a pixel or so
  p += side*position.x*2.0*max(aS.x, px);
  vUv = vec2(position.x*2.0, y); vS = aS;
  gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.0);
}`;
const LFRAG = /* glsl */`
uniform float uTime; uniform vec3 uCol, uHot;
varying vec2 vUv; varying vec4 vS; varying float vLen;
void main(){
  float x = abs(vUv.x), run = pow(max(0.0, 0.5+0.5*sin(vUv.y*vLen*1.1-uTime*9.0+vS.z*20.0)), 12.0);
  float core = 1.0-smoothstep(0.15, 0.5, x), halo = exp(-x*x*4.0)*0.35;
  float a = (core*(0.5+run*1.6)+halo)*vS.y*(1.0-smoothstep(0.93, 1.0, x));
  gl_FragColor = vec4(mix(uCol, uHot, vS.w)*a, 0.0);
}`;

export function createFx(G) {
  const root = new THREE.Group(); root.name = 'fx';
  G.scene.add(root);
  let time = 1, real = 1;
  const uTime = { value: 0 }, uReal = { value: 0 };
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

  // ------------------------------------------------------------ particles
  const quad = new THREE.PlaneGeometry(1, 1);
  const pGeo = new THREE.InstancedBufferGeometry();
  pGeo.index = quad.index; pGeo.setAttribute('position', quad.getAttribute('position'));
  const pData = new Float32Array(MAX_P * STRIDE).fill(0);
  for (let i = 0; i < MAX_P; i++) pData[i * STRIDE + 3] = -1e4;
  const pBuf = new THREE.InstancedInterleavedBuffer(pData, STRIDE, 1); pBuf.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 6; i++) pGeo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(pBuf, 4, i * 4));
  pGeo.instanceCount = MAX_P;
  const pMat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: { uTime, uReal, uMap: { value: atlas() } }, ...premul });
  const pMesh = new THREE.Mesh(pGeo, pMat); pMesh.frustumCulled = false; pMesh.renderOrder = 20; root.add(pMesh);
  let pHead = 0, pFrom = -1, pCount = 0;

  function spawn(p, x, y, z, vx, vy, vz, col, hdr = 1, size = 1, life = 1, alpha = 1) {
    const o = pHead * STRIDE, d = pData;
    const solid = p.solid ? 0.55 : 1;             // matter is lit by the moon, light is not
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = p.floor < 0 ? real : time;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = (p.life[0] + Math.random() * (p.life[1] - p.life[0])) * life;
    d[o + 8] = col.r * hdr * solid; d[o + 9] = col.g * hdr * solid; d[o + 10] = col.b * hdr * solid; d[o + 11] = alpha;
    d[o + 12] = (p.size[0] + Math.random() * (p.size[1] - p.size[0])) * size; d[o + 13] = p.grow; d[o + 14] = p.tex; d[o + 15] = Math.random();
    d[o + 16] = p.grav; d[o + 17] = p.drag; d[o + 18] = p.stretch || 0; d[o + 19] = p.add;
    d[o + 20] = (p.spin || 0) * (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random()); d[o + 21] = p.turb || 0; d[o + 22] = p.floor || 0; d[o + 23] = p.fadeIn || 0;
    if (pFrom < 0) pFrom = pHead;
    pCount++;
    pHead = (pHead + 1) % MAX_P;
  }
  function flushParticles() {
    if (pFrom < 0) return;
    if (pCount >= MAX_P) pBuf.addUpdateRange(0, MAX_P * STRIDE);
    else if (pFrom + pCount <= MAX_P) pBuf.addUpdateRange(pFrom * STRIDE, pCount * STRIDE);
    else { pBuf.addUpdateRange(pFrom * STRIDE, (MAX_P - pFrom) * STRIDE); pBuf.addUpdateRange(0, (pFrom + pCount - MAX_P) * STRIDE); }
    pBuf.needsUpdate = true; pFrom = -1; pCount = 0;
  }
  // burst in a cone around dir (dir may be null: all around)
  function cone(p, pos, dir, n, speed, spread, col, hdr, size, life, alpha) {
    for (let i = 0; i < n; i++) {
      let x = srnd(), y = srnd(), z = srnd(); const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      if (dir) { x = dir.x + x * spread; y = dir.y + y * spread; z = dir.z + z * spread; }
      const s = speed * (0.25 + 0.9 * Math.random());
      spawn(p, pos.x, pos.y, pos.z, x * s, y * s, z * s, col, hdr, size, life, alpha);
    }
  }
  function disc(p, pos, n, speed, r, up, col, hdr, size, life, alpha) {
    const o = Math.random() * 7;
    for (let i = 0; i < n; i++) {
      const a = o + i / n * Math.PI * 2 + srnd(0.2), s = speed * (0.7 + Math.random() * 0.5), cx = Math.sin(a), cz = Math.cos(a);
      spawn(p, pos.x + cx * r, Math.max(0.05, pos.y + rnd(0.15)), pos.z + cz * r, cx * s, up * Math.random(), cz * s, col, hdr, size, life, alpha);
    }
  }

  // ------------------------------------------------------------ floor marks
  const dGeo = new THREE.InstancedBufferGeometry();
  dGeo.index = quad.index; dGeo.setAttribute('position', quad.getAttribute('position'));
  const dData = new Float32Array(MAX_DECALS * 16);
  for (let i = 0; i < MAX_DECALS; i++) dData[i * 16 + 6] = -1e4;
  const dBuf = new THREE.InstancedInterleavedBuffer(dData, 16, 1); dBuf.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 4; i++) dGeo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(dBuf, 4, i * 4));
  dGeo.instanceCount = MAX_DECALS;
  const dMat = new THREE.ShaderMaterial({ vertexShader: DVERT, fragmentShader: DFRAG, uniforms: { uTime }, ...premul, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  const dMesh = new THREE.Mesh(dGeo, dMat); dMesh.frustumCulled = false; dMesh.renderOrder = 5; root.add(dMesh);
  let dHead = 0;
  // hx, hz: half sizes in metres; yaw: where local +z of the mark looks
  function mark(kind, x, z, hx, hz, yaw, life, col, hdr = 1) {
    const i = dHead, o = i * 16, d = dData; dHead = (dHead + 1) % MAX_DECALS;
    d[o] = x; d[o + 1] = 0.02 + (i % 12) * 0.0012; d[o + 2] = z; d[o + 3] = yaw;
    d[o + 4] = hx; d[o + 5] = hz; d[o + 6] = time; d[o + 7] = life;
    d[o + 8] = col.r * hdr; d[o + 9] = col.g * hdr; d[o + 10] = col.b * hdr; d[o + 11] = kind;
    d[o + 12] = Math.random(); dBuf.needsUpdate = true;
    const born = d[o + 6];          // as the buffer rounds it, or it would never match again
    const h = { o, born, kind, follow: null, done: false, move(nx, nz) { if (d[o + 6] === born) { d[o] = nx; d[o + 2] = nz; dBuf.needsUpdate = true; } }, cancel() { h.done = true; if (d[o + 6] === born) { d[o + 6] = -1e4; dBuf.needsUpdate = true; } } };
    if (kind === K.circle || kind === K.line) told.push(h);
    return h;
  }
  const told = [];
  function followTold() {
    for (let i = told.length - 1; i >= 0; i--) {
      const h = told[i], o = h.o;
      if (h.done || dData[o + 6] !== h.born || time - h.born > dData[o + 7]) { told.splice(i, 1); continue; }
      if (h.follow) { dData[o] = h.follow.x; dData[o + 2] = h.follow.z; dBuf.needsUpdate = true; }
    }
  }

  // ------------------------------------------------------------ ribbons
  const trails = [];
  function trail(getPoints, { color = C.silver, color2 = C.indigo, gain = 1.6, life = 0.24, sub = 5 } = {}) {
    const RAW = 26, MAXV = RAW * sub + 1;
    const pos = new Float32Array(MAXV * 6), uv = new Float32Array(MAXV * 4), fd = new Float32Array(MAXV * 2), idx = [];
    for (let i = 0; i < MAXV - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFade', new THREE.BufferAttribute(fd, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ vertexShader: TVERT, fragmentShader: TFRAG, uniforms: { uA: { value: color.clone() }, uB: { value: color2.clone() }, uGain: { value: gain }, uTime }, ...premul, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 18; mesh.visible = false; root.add(mesh);
    const raw = [];       // newest last: {b,t,time,on}
    const pool = [];
    const b = new THREE.Vector3(), t = new THREE.Vector3();
    let on = false, cut = true;
    const cr = (p0, p1, p2, p3, f) => { const f2 = f * f, f3 = f2 * f; return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (3 * p1 - p0 - 3 * p2 + p3) * f3); };
    const h = {
      mesh, life, tip: new THREE.Vector3(), base: new THREE.Vector3(), speed: 0,
      start(c, c2, gn) { if (c) m.uniforms.uA.value.copy(c); if (c2) m.uniforms.uB.value.copy(c2); if (gn) m.uniforms.uGain.value = gn; if (!on) cut = true; on = true; },
      stop() { on = false; },
      get on() { return on; },
      clear() { while (raw.length) pool.push(raw.pop()); on = false; mesh.visible = false; g.setDrawRange(0, 0); },
      update(dt) {
        const ok = getPoints(b, t) !== false;
        if (ok) { h.speed = dt > 1e-5 ? t.distanceTo(h.tip) / dt : h.speed; h.tip.copy(t); h.base.copy(b); }
        if (on && ok) {
          const lastR = raw[raw.length - 1];
          if (!lastR || cut || t.distanceToSquared(lastR.t) > 0.0009) {
            const s = pool.pop() || { b: new THREE.Vector3(), t: new THREE.Vector3(), time: 0, on: true };
            s.b.copy(b); s.t.copy(t); s.time = time; s.on = !cut; cut = false; raw.push(s);
            if (raw.length > RAW) pool.push(raw.shift());
          }
        }
        while (raw.length && time - raw[0].time > h.life) pool.push(raw.shift());
        const n = raw.length;
        if (n < 2) { mesh.visible = false; return; }
        let k = 0;
        const put = (bx, by, bz, tx, ty, tz, age, f) => {
          pos[k * 6] = bx; pos[k * 6 + 1] = by; pos[k * 6 + 2] = bz; pos[k * 6 + 3] = tx; pos[k * 6 + 4] = ty; pos[k * 6 + 5] = tz;
          uv[k * 4] = age; uv[k * 4 + 1] = 0; uv[k * 4 + 2] = age; uv[k * 4 + 3] = 1; fd[k * 2] = fd[k * 2 + 1] = f; k++;
        };
        for (let i = 0; i < n - 1; i++) {
          const p0 = raw[Math.max(0, i - 1)], p1 = raw[i], p2 = raw[i + 1], p3 = raw[Math.min(n - 1, i + 2)], f = p2.on ? 1 : 0;
          for (let s = 0; s < sub; s++) {
            const q = s / sub;
            put(cr(p0.b.x, p1.b.x, p2.b.x, p3.b.x, q), cr(p0.b.y, p1.b.y, p2.b.y, p3.b.y, q), cr(p0.b.z, p1.b.z, p2.b.z, p3.b.z, q),
              cr(p0.t.x, p1.t.x, p2.t.x, p3.t.x, q), cr(p0.t.y, p1.t.y, p2.t.y, p3.t.y, q), cr(p0.t.z, p1.t.z, p2.t.z, p3.t.z, q),
              Math.min(1, (time - (p1.time + (p2.time - p1.time) * q)) / h.life), f);
          }
        }
        const L = raw[n - 1]; put(L.b.x, L.b.y, L.b.z, L.t.x, L.t.y, L.t.z, Math.min(1, (time - L.time) / h.life), 1);
        g.attributes.position.needsUpdate = g.attributes.aUv.needsUpdate = g.attributes.aFade.needsUpdate = true;
        g.setDrawRange(0, (k - 1) * 6); mesh.visible = true;
      },
    };
    trails.push(h);
    return h;
  }

  // ------------------------------------------------------------ rings that run over the floor, pillars of light
  const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true); wallGeo.translate(0, 0.5, 0);
  const pool = (n, frag) => Array.from({ length: n }, () => {
    const m = new THREE.ShaderMaterial({ vertexShader: WVERT, fragmentShader: frag, uniforms: { uCol: { value: new THREE.Color() }, uT: { value: 0 }, uA: { value: 0 }, uRad: { value: 1 } }, ...premul, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(wallGeo, m); mesh.visible = false; mesh.renderOrder = 15; mesh.frustumCulled = false; root.add(mesh);
    return { mesh, u: m.uniforms, t: 0, on: false };
  });
  const walls = pool(5, WFRAG), beams = pool(4, BFRAG);
  const grab = (list) => list.find((w) => !w.on) || list.reduce((a, b) => (a.t > b.t ? a : b));

  // the ring a dive sends out: the wall is exactly where it hurts. r metres at speed m/s
  function shockRing(pos, { r = 11, speed = 11, height = 1.1, color = C.mint, r0 = 0.6, gain = 2.2 } = {}) {
    const w = grab(walls);
    Object.assign(w, { on: true, t: 0, r0, r, speed, height, gain, x: pos.x, z: pos.z });
    w.u.uCol.value.copy(color); w.mesh.visible = true;
    return { cancel() { w.on = false; w.mesh.visible = false; } };
  }
  function beam(pos, { r = 1.2, height = 26, color = C.moon, life = 1.4, gain = 1 } = {}) {
    const w = grab(beams);
    Object.assign(w, { on: true, t: 0, r, height, life, gain });
    w.mesh.position.set(pos.x, 0, pos.z); w.u.uCol.value.copy(color); w.mesh.visible = true;
  }

  // ------------------------------------------------------------ two real lights, for the moments that deserve them
  const lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.8); l.castShadow = false; root.add(l); return { l, t: 1, life: 0, i: 0 }; });
  const lamp = new THREE.Vector3();
  function light(pos, color, intensity = 40, life = 0.25) {
    const e = lights[0].i * (1 - lights[0].t / (lights[0].life || 1)) < lights[1].i * (1 - lights[1].t / (lights[1].life || 1)) ? lights[0] : lights[1];
    // held out towards the camera: a lamp inside her chest would burn her white
    const d = lamp.subVectors(G.camera.position, pos).length(); e.l.position.copy(pos).addScaledVector(lamp, Math.min(1.5, d * 0.3) / Math.max(d, 0.01));
    e.l.color.copy(color); e.i = intensity; e.life = life; e.t = 0;
  }

  // ------------------------------------------------------------ silver threads (floss)
  const MAXL = 18;
  const lGeo = new THREE.InstancedBufferGeometry(); lGeo.index = quad.index; lGeo.setAttribute('position', quad.getAttribute('position'));
  const lA = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 3), 3), lB = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 3), 3), lS = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 4), 4);
  lGeo.setAttribute('aA', lA); lGeo.setAttribute('aB', lB); lGeo.setAttribute('aS', lS); lGeo.instanceCount = 0;
  const lMesh = new THREE.Mesh(lGeo, new THREE.ShaderMaterial({ vertexShader: LVERT, fragmentShader: LFRAG, uniforms: { uTime, uCol: { value: C.silver.clone().multiplyScalar(1.1) }, uHot: { value: C.rose.clone().multiplyScalar(3) } }, ...premul, side: THREE.DoubleSide }));
  lMesh.frustumCulled = false; lMesh.renderOrder = 16; root.add(lMesh);
  function drawLines() {
    const list = G.boss?.lines; let n = 0;
    if (list) for (let i = 0; i < list.length && n < MAXL; i++) {
      const L = list[i]; if (!L || L.dead || L.alive === false) continue;
      const cut = L.cutAt ?? 1.1, t = L.t ?? 0, f = Math.min(1, t / cut), snap = t >= cut, after = snap ? Math.max(0, 1 - (t - cut) / 0.28) : 0;
      if (snap && after <= 0) continue;
      const y = 0;
      lA.setXYZ(n, L.a.x, L.a.y + y, L.a.z); lB.setXYZ(n, L.b.x, L.b.y + y, L.b.z);
      lS.setXYZW(n, snap ? 0.16 * after + 0.02 : 0.014 + 0.012 * f, snap ? 3.5 * after : 0.35 + f * 0.9 + (f > 0.75 ? 0.6 * Math.sin(time * 60) + 0.6 : 0), i * 0.37, snap ? 1 : Math.max(0, f - 0.55) * 1.6);
      if (!L._fx) { L._fx = 1; lineMark(L.a, L.b, 0.42, Math.max(0.1, cut - t)); }
      if (snap && L._fx === 1) {
        L._fx = 2;
        for (let k = 0; k < 16; k++) { v1.lerpVectors(L.a, L.b, Math.random()); v1.y += y; spawn(P.spark, v1.x, v1.y, v1.z, srnd(4), rnd(1, 5), srnd(4), C.silver, 3.5); }
        v1.lerpVectors(L.a, L.b, 0.5); mark(K.scar, v1.x, v1.z, 0.22, L.a.distanceTo(L.b) / 2, Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z), 2.6, C.moon, 1.4);
      }
      n++;
    }
    if (n) { lA.needsUpdate = lB.needsUpdate = lS.needsUpdate = true; }
    lGeo.instanceCount = n; lMesh.visible = n > 0;
  }
  function lineMark(a, b, w, t) {
    return mark(K.line, (a.x + b.x) / 2, (a.z + b.z) / 2, w, Math.hypot(b.x - a.x, b.z - a.z) / 2, Math.atan2(b.x - a.x, b.z - a.z), t, C.rose, 0.55);
  }

  // ------------------------------------------------------------ coins she throws, molars that fall
  const coinGeo = G.coinGeo || new THREE.LatheGeometry(
    [[0, -0.55], [0.30, -0.55], [0.34, -0.80], [0.38, -0.45], [0.43, -0.45], [0.455, -1], [0.49, -1], [0.5, -0.7], [0.5, 0.7], [0.49, 1], [0.455, 1], [0.43, 0.45], [0.38, 0.45], [0.34, 0.80], [0.30, 0.55], [0, 0.55]]
      .map(([x, y]) => new THREE.Vector2(x, y * 0.062)), 28);
  G.coinGeo = coinGeo;
  const silverMat = G.silverMat || new THREE.MeshStandardMaterial({ color: 0xf2f6ff, metalness: 0.8, roughness: 0.3, emissive: 0x9db6f0, emissiveIntensity: 0.55 });
  G.silverMat = silverMat;
  if (G.coinArt) {                 // the same face as the giant coins on the horizon, laid flat over both sides
    const cp = coinGeo.attributes.position, uv = coinGeo.attributes.uv;
    for (let i = 0; i < cp.count; i++) uv.setXY(i, cp.getX(i) + 0.5, cp.getZ(i) + 0.5);
    silverMat.map = silverMat.emissiveMap = G.coinArt.map; silverMat.normalMap = G.coinArt.normal; silverMat.normalScale.set(1.4, 1.4);
    silverMat.color.setRGB(1.25, 1.3, 1.4); silverMat.emissiveIntensity = 0.85;
  }
  const molarGeo = meshSDF((x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0.18, 0, 0.44, 0.32, 0.40);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      d = smin(d, sdEllipsoid(x, y, z, a * 0.21, 0.40, b * 0.19, 0.20, 0.17, 0.19), 0.12);
      d = smin(d, sdCapsule(x, y, z, a * 0.20, 0.0, b * 0.17, a * 0.27, -0.52, b * 0.22, 0.16, 0.055), 0.16);
    }
    return smax(d, -sdEllipsoid(x, y, z, 0, 0.60, 0, 0.17, 0.13, 0.15), 0.12);
  }, [-0.62, -0.68, -0.6], [0.62, 0.72, 0.6], 0.07, { color: (x, y) => { const k = Math.min(1, Math.max(0, (y + 0.35) * 1.6)); return [0.60 + 0.32 * k, 0.47 + 0.42 * k, 0.33 + 0.50 * k]; }, ao: 0.16 });
  G.molarGeo = molarGeo;
  const enamelMat = G.enamelMat || new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0, emissive: 0x2a2f4a, emissiveIntensity: 0.5 });
  G.enamelMat = enamelMat;
  const MAXS = 40;
  const shotCoin = new THREE.InstancedMesh(coinGeo, silverMat, MAXS), shotMolar = new THREE.InstancedMesh(molarGeo, enamelMat, 24);
  for (const m of [shotCoin, shotMolar]) { m.count = 0; m.frustumCulled = false; m.castShadow = m === shotMolar; root.add(m); }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  function drawShots(dt) {
    const list = G.boss?.shots; let nc = 0, nm = 0;
    if (list) for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (!s || s.alive === false) continue;
      if (s._r === undefined) { s._r = Math.random() * 6; s._e = 0; }
      if (s.kind === 'molar') {
        if (nm >= 24) continue;
        E.set(s._r + time * 1.3, s._r * 2, time * 1.7 + s._r); Q.setFromEuler(E);
        const k = (s.r ?? s.size ?? 0.8) * 1.25;
        shotMolar.setMatrixAt(nm++, M4.compose(s.pos, Q, v3.set(k, k, k)));
        s._e += dt * 26; while (s._e > 1) { s._e--; spawn(P.glowSmoke, s.pos.x + srnd(0.2), s.pos.y + 0.5, s.pos.z + srnd(0.2), srnd(0.3), 1, srnd(0.3), C.moon, 0.22, 0.6, 0.7); }
      } else {
        if (nc >= MAXS) continue;
        E.set(Math.PI / 2, 0, time * 17 + s._r); E.order = 'YXZ'; E.y = Math.atan2(s.vel?.x ?? 0, s.vel?.z ?? 1); Q.setFromEuler(E);
        const k = (s.r ?? 0.3) * 2.0;
        shotCoin.setMatrixAt(nc++, M4.compose(s.pos, Q, v3.set(k, k, k)));
        s._e += dt * 55; while (s._e > 1) { s._e--; spawn(P.sparkSlow, s.pos.x + srnd(0.08), s.pos.y + srnd(0.08), s.pos.z + srnd(0.08), srnd(0.4), srnd(0.4), srnd(0.4), C.silver, 1.7, 0.9, 0.35); }
      }
    }
    shotCoin.count = nc; shotMolar.count = nm;
    if (nc) shotCoin.instanceMatrix.needsUpdate = true;
    if (nm) shotMolar.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ timed things
  const later = [];
  const after = (sec, fn) => { later.push({ t: sec, fn }); };
  const soon = (sec, fn) => { later.push({ t: sec, fn, real: true }); };     // real time, runs through a hitstop

  // ============================================================ the vocabulary
  const F = {
    root, C, P, T,
    sparks(pos, dir, n = 18, color = C.gold, speed = 9) { cone(P.spark, pos, dir, n, speed, 0.55, color, 5); cone(P.sparkSlow, pos, dir, n >> 2, speed * 0.4, 0.8, color, 2.5); },
    glitter(pos, n = 14, color = C.mint, speed = 3) { cone(P.glitter, pos, null, n, speed, 1, color, 2.2); },
    dust(pos, n = 8, speed = 2.4, size = 1) { disc(P.dust, pos, n, speed, 0.25, 0.7, C.dust, 0.42, size, 1, 0.42); },
    puff(pos, n = 5, size = 1) { disc(P.puff, pos, n, 1.5, 0.12, 0.6, C.dust, 0.5, size, 1, 0.35); },
    shards(pos, dir, n = 10, color = C.enamel, speed = 6) { cone(P.shard, pos, dir, n, speed, 0.7, color, 1); },
    feathers(pos, n = 8, speed = 4) { cone(P.feather, pos, null, n, speed, 1, C.milk, 0.9); },
    moths(pos, n = 10, speed = 3) { cone(P.moth, pos, null, n, speed, 1, C.milk, 1.5); },
    scales(pos, n = 6, color = C.mint, speed = 1.2) { cone(P.scale, pos, null, n, speed, 1, color, 1.5); },
    milk(pos, dir, n = 14, speed = 5) { cone(P.milk, pos, dir, n, speed, 0.6, C.milk, 1.6); },
    toothBurst(pos, n = 6, dir = null, speed = 6) { cone(P.toothlet, pos, dir, n, speed, 0.7, C.enamel, 1.5); },
    // glow: how much soft light sits behind the star. Keep it low, the next blow has to stay visible
    flare(pos, color = C.hot, size = 2, life = 1, hdr = 5, glow = 0.09) {
      spawn(P.flare, pos.x, pos.y, pos.z, 0, 0, 0, color, hdr, size, life); spawn(P.bloomFlash, pos.x, pos.y, pos.z, 0, 0, 0, color, hdr * glow, size * 0.8, life);
    },
    flash(pos, color = C.hot, size = 2) { F.flare(pos, color, size); light(pos, color, 30 * size, 0.18); },
    impact(pos, color = C.hot, size = 1.2, hdr = 4, glow = 0.1) { spawn(P.impact, pos.x, pos.y, pos.z, 0, 0, 0, color, hdr, size); spawn(P.bloomFlash, pos.x, pos.y, pos.z, 0, 0, 0, color, hdr * glow, size * 0.9); },
    // d: which way the blade went through
    cut(pos, d, color = C.hot, len = 1, hdr = 5) { const l = d.length() || 1, k = 38 * len / l; spawn(P.cut, pos.x - d.x / l * 0.25, pos.y - d.y / l * 0.25, pos.z - d.z / l * 0.25, d.x * k, d.y * k, d.z * k, color, hdr, len); },
    ring(pos, radius = 3, color = C.moon, t = 0.6, hdr = 1.6) { return mark(K.ring, pos.x, pos.z, radius, radius, 0, t, color.isColor ? color : lin(color), hdr); },
    crack(pos, r = 3, color = C.mint, life = 9) { mark(K.dark, pos.x, pos.z, r * 1.1, r * 1.1, 0, 1.2, C.indigo, 0.1); return mark(K.crack, pos.x, pos.z, r, r, rnd(6.28), life, color, 1.2); },
    scar(pos, len = 3, yaw = 0, color = C.mint) { return mark(K.scar, pos.x, pos.z, 0.24, len / 2, yaw, 4, color, 1.4); },
    pool(pos, r = 1.6, color = C.gold, t = 1.4, hdr = 0.9) { return mark(K.pool, pos.x, pos.z, r, r, rnd(6.28), t, color, hdr); },
    telegraphCircle(pos, r = 3, t = 1, { follow = null, color = C.rose } = {}) { const h = mark(K.circle, pos.x, pos.z, r, r, 0, t, color, 1.25); h.follow = follow; return h; },
    clearTelegraphs() { for (const h of told.slice()) h.cancel(); told.length = 0; },
    telegraphLine(a, b, w = 1, t = 1) { return lineMark(a, b, w * 0.5, t); },
    telegraph({ shape = 'circle', pos, r = 3, len = 6, width = 1.4, yaw = 0, time: t = 1, color = C.rose }) {
      const col = color.isColor ? color : new THREE.Color(color);
      if (shape === 'line') return mark(K.line, pos.x + Math.sin(yaw) * len / 2, pos.z + Math.cos(yaw) * len / 2, width / 2, len / 2, yaw, t, col, 0.9);
      return mark(K.circle, pos.x, pos.z, r, r, 0, t, col, 1.1);
    },
    glint(pos, color = C.hot, size = 1.6) { F.flare(pos, color, size, 1.8, 7, 0.06); spawn(P.ringFlash, pos.x, pos.y, pos.z, 0, 0, 0, color, 1.5, size * 0.24); cone(P.sparkSlow, pos, null, 6, 2, 1, color, 3); },
    shockRing, beam, light, trail, after,
    burst(type, pos, opts = {}) { const f = F[type]; if (typeof f === 'function') return f(pos, ...(opts.args || [])); },
    clear() {
      for (let i = 0; i < MAX_P; i++) pData[i * STRIDE + 3] = -1e4;
      for (let i = 0; i < MAX_DECALS; i++) dData[i * 16 + 6] = -1e4;
      pBuf.clearUpdateRanges(); pFrom = 0; pCount = MAX_P; dBuf.needsUpdate = true;
      for (const t of trails) t.clear();
      for (const w of [...walls, ...beams]) { w.on = false; w.mesh.visible = false; }
      for (const e of lights) { e.i = 0; e.l.intensity = 0; }
      later.length = 0;
    },
  };

  // slam: floor breaks, dust runs out, light sits in the cracks
  F.slam = (pos, r = 3, heavy = false, color = C.mint) => {
    v1.set(pos.x, 0.1, pos.z);
    if (!heavy) F.crack(v1, r, color, 8);      // under a heavy blow the arena itself breaks
    mark(K.ring, pos.x, pos.z, r * 2.4, r * 2.4, 0, 0.55, C.milk, 0.8);
    disc(P.dust, v1, heavy ? 26 : 16, heavy ? 9 : 6.5, 0.6, 1.6, C.dust, 0.45, heavy ? 1.5 : 1.1, 1.1, 0.42);
    cone(P.chunk, v1, UPV, heavy ? 18 : 10, heavy ? 8 : 6, 0.75, C.enamel, 0.8);
    cone(P.shard, v1, UPV, heavy ? 30 : 18, heavy ? 10 : 8, 0.8, C.enamel, 0.9);
    cone(P.spark, v1, UPV, heavy ? 40 : 24, heavy ? 13 : 10, 0.9, color, 4);
    v2.set(pos.x, 0.5, pos.z); F.impact(v2, color, r * (heavy ? 1.6 : 1.2), 3.5); light(v2, color, heavy ? 160 : 90, heavy ? 0.5 : 0.35);
  };

  // ============================================================ the two blades
  const heroTrail = trail((b, t) => { const h = G.hero; if (!h?.getBlade) return false; h.getBlade(b, t); }, { color: C.hot, color2: C.gold, gain: 1.5, life: 0.20 });
  const bossTrail = trail((b, t) => {
    const p = G.bossModel?.points || G.bossModel?.sockets; if (!p?.bladeTip) return false;
    p.bladeTip.getWorldPosition(t); (p.bladeMid || p.bladeBase).getWorldPosition(b);
  }, { color: C.milk, color2: C.mint, gain: 1.35, life: 0.30, sub: 6 });
  F.heroTrail = heroTrail; F.bossTrail = bossTrail;
  let bossSwing = 0, bossHeavy = false, heroSwing = 0, silverT = 0; const wasTip = new THREE.Vector3(), wasHero = new THREE.Vector3(), swingV = new THREE.Vector3();

  const chest = (out) => { const p = G.bossModel?.points?.chest; if (p) p.getWorldPosition(out); else if (G.boss?.pos) out.copy(G.boss.pos).setY(2.4); return out; };
  const headPos = (out) => { const p = G.bossModel?.points?.head; if (p) p.getWorldPosition(out); else if (G.boss?.pos) out.copy(G.boss.pos).setY(4); return out; };
  const at = (e, out, y = 1.1) => { if (e?.pos) out.copy(e.pos); else if (G.player?.pos) out.copy(G.player.pos).setY(y); return out; };
  const heroAt = (out, y = 1.1) => out.copy(G.player?.pos ?? ZERO).setY((G.player?.pos?.y ?? 0) + y);

  // ------------------------------------------------------------ her
  G.on('boss:glint', (e) => {
    const rose = e.kind === 'red', col = rose ? C.rose : C.hot;
    if (e.pos) v1.copy(e.pos); else chest(v1);
    F.glint(v1, col, rose ? 2.0 : 1.5);
    if (rose) { headPos(v2); F.flare(v2, C.rose, 1.3, 1.6, 4); light(v2, C.rose, 55, 0.45); }
  });
  G.on('boss:swing', (e) => {
    const t = e.t ?? 0.25; bossSwing = t + 0.06; bossHeavy = !!e.heavy;
    const m = e.attack === 'snatch';
    bossTrail.start(m ? C.rose : C.milk, e.heavy ? C.rose : C.mint, e.heavy ? 1.9 : 1.4);
  });
  G.on('boss:slam', (e) => { if (e.pos) F.slam(e.pos, Math.min(e.r ?? 2.4, 5), e.heavy, e.color ?? C.mint); });
  G.on('boss:projectileHit', (e) => { if (!e.pos) return; if (e.kind === 'molar') F.slam(e.pos, 1.7, false, C.moon); else { F.sparks(e.pos, null, 10, C.silver, 6); F.impact(e.pos, C.silver, 0.9, 4); } });
  G.on('boss:hit', (e) => {
    const p = at(e, v1), d = e.dir ? v2.copy(e.dir) : v2.set(0, 0.4, 0); d.y += 0.35;
    const big = e.crit || e.kind === 'heavy' || e.kind === 'silver' || e.kind === 'riposte' || e.kind === 'crit';
    // the biggest blows get a two-tone print of the frame first (post.js): keep it clean, so that the two of them read as silhouettes
    const print = e.crit || e.kind === 'silver' || e.kind === 'riposte';
    if (!print) F.impact(p, C.hot, big ? 1.25 : 0.7, big ? 3.6 : 2.8);
    if (swingV.lengthSq() > 1e-6) F.cut(p, swingV, C.hot, big ? 1.7 : 1, big ? 7 : 5);
    F.shards(p, d, big ? 18 : 7, C.enamel, big ? 9 : 6); F.sparks(p, d, big ? 34 : 13, C.hot, big ? 13 : 9);
    cone(P.scale, p, d, big ? 26 : 10, big ? 6 : 3.6, 0.7, C.mint, 1.6); cone(P.glitter, p, d, big ? 16 : 5, big ? 5 : 3, 0.8, C.mint, 1.8);
    if (big) F.feathers(p, 5, 4.5);
    light(p, C.hot, big ? 45 : 18, big ? 0.3 : 0.14);
    if (print) {
      const x = p.x, y = p.y, z = p.z; F.toothBurst(p, 8, d, 8);
      soon(0.1, () => { v1.set(x, y, z); F.impact(v1, C.hot, 0.9, 2.4, 0.04); F.sparks(v1, null, 24, C.silver, 12); });
    }
  });
  G.on('boss:stagger', () => {
    chest(v1); F.impact(v1, C.gold, 0.8, 2.2, 0.04); spawn(P.ringFlash, v1.x, v1.y, v1.z, 0, 0, 0, C.gold, 1.3, 0.7); F.glitter(v1, 40, C.gold, 7); F.shards(v1, null, 24, C.enamel, 7); F.scales(v1, 30, C.mint, 5); light(v1, C.gold, 45, 0.6);
    if (G.boss?.pos) { mark(K.ring, G.boss.pos.x, G.boss.pos.z, 7, 7, 0, 0.8, C.gold, 1.4); F.dust(G.boss.pos, 14, 4, 1.3); }
  });
  G.on('boss:riposte', (e) => { at(e, v1); F.toothBurst(v1, 14, null, 9); F.feathers(v1, 10, 6); });
  G.on('boss:phaseStart', (e) => {
    const wait = e.phase >= 3 ? 1.9 : 2.5, col = e.phase >= 3 ? C.rose : C.mint;
    for (let i = 0; i < 26; i++) after(i / 26 * wait, () => {     // light is drawn in first
      chest(v1);
      for (let j = 0; j < 4; j++) {
        const a = rnd(6.28), r = rnd(3, 8), x = v1.x + Math.sin(a) * r, y = rnd(0.2, 5.5), z = v1.z + Math.cos(a) * r, k = 2.2;
        spawn(P.mote, x, y, z, (v1.x - x) * k, (v1.y - y) * k, (v1.z - z) * k, col, 3.4, 1.5, 0.5);
      }
      light(v1, col, 1.5 + i * 0.35, 0.2);
    });
  });
  G.on('boss:phase', (e) => {
    if ((e?.phase ?? 1) < 2) return;
    chest(v1); const col = e.phase >= 3 ? C.rose : C.mint, bp = G.boss?.pos ?? v1;
    F.flare(v1, col, 7, 3, 4, 0.08); light(v1, col, 55, 0.9); beam(bp, { r: 1.7, color: col, life: 1.8, gain: 0.5 });
    mark(K.ring, bp.x, bp.z, 24, 24, 0, 1.2, col, 1.8); mark(K.ring, bp.x, bp.z, 14, 14, 0, 0.8, C.milk, 1.4);
    F.crack(bp, 6, col, 60); disc(P.dust, bp, 36, 13, 1, 2, C.dust, 0.5, 1.8, 1.3, 0.5);
    F.feathers(v1, 46, 11); F.moths(v1, 26, 7); F.glitter(v1, 90, col, 12); F.shards(v1, null, e.phase >= 3 ? 60 : 30, C.enamel, 12);
  });
  G.on('boss:scream', (e) => { at(e, v1, 3); if (G.boss?.pos) mark(K.ring, G.boss.pos.x, G.boss.pos.z, 16, 16, 0, 0.9, C.mint, 1.1); cone(P.wind, v1, null, 24, 14, 1, C.milk, 0.6); });
  G.on('boss:land', (e) => { if (e.pos) { F.dust(e.pos, 14, 5, 1.2); F.ring(e.pos, 5, C.milk, 0.5, 0.7); } });
  G.on('boss:fly', () => { if (G.boss?.pos) { F.dust(G.boss.pos, 16, 6, 1.3); chest(v1); F.feathers(v1, 8, 5); } });
  G.on('boss:teleport', (e) => { for (const p of [e.from, e.to]) if (p) { v1.copy(p).setY(2); F.moths(v1, 14, 5); F.glitter(v1, 24, C.mint, 5); } });
  G.on('boss:gust', (e) => gustWind(e.pos ?? G.boss?.pos, e.yaw));
  G.on('boss:flossCut', () => { if (G.boss?.pos) mark(K.ring, G.boss.pos.x, G.boss.pos.z, 9, 9, 0, 0.5, C.silver, 1.1); });
  G.on('boss:coinReturned', (e) => { if (e.pos) { F.flare(e.pos, C.gold, 2.2, 1.6, 6); F.sparks(e.pos, null, 24, C.gold, 11); light(e.pos, C.gold, 80, 0.3); } });
  G.on('boss:grab', (e) => { at(e, v1, 1.6); F.flare(v1, C.rose, 2, 1.6, 5); F.sparks(v1, null, 16, C.rose, 7); });
  G.on('boss:yank', (e) => { at(e, v1, 2.6); F.impact(v1, C.rose, 1.8, 4); F.milk(v1, UPV, 30, 5); F.toothBurst(v1, 5, UPV, 5); light(v1, C.rose, 90, 0.4); });
  G.on('boss:interrupted', (e) => { at(e, v1, 2.6); F.shards(v1, null, 34, C.silver, 9); F.glitter(v1, 26, C.moon, 6); light(v1, C.moon, 40, 0.3); bossSwing = 0; bossTrail.stop(); });
  G.on('player:pushed', (e) => { const p = heroAt(v1, 0.1), d = e.dir ? v2.copy(e.dir) : v2.set(0, 0, 0); for (let i = 0; i < 12; i++) spawn(P.puff, p.x + srnd(0.3), 0.15, p.z + srnd(0.3), -d.x * rnd(1, 3) + srnd(1), rnd(1), -d.z * rnd(1, 3) + srnd(1), C.dust, 0.5, 1.1, 1, 0.35); });
  G.on('boss:greedHurt', () => { headPos(v1); F.shards(v1, null, 16, C.enamel, 7); F.glitter(v1, 20, C.gold, 5); });
  function gustWind(pos, yaw = G.boss?.yaw ?? 0) {
    if (!pos) return;
    for (let i = 0; i < 46; i++) {
      const a = yaw + srnd(0.75), s = rnd(12, 24), d = rnd(0.6, 2);
      spawn(P.wind, pos.x + Math.sin(a) * d, rnd(0.3, 3.2), pos.z + Math.cos(a) * d, Math.sin(a) * s, srnd(0.8), Math.cos(a) * s, C.milk, 0.55);
      if (i % 3 === 0) spawn(P.dust, pos.x + Math.sin(a) * d, 0.3, pos.z + Math.cos(a) * d, Math.sin(a) * s * 0.7, rnd(1.2), Math.cos(a) * s * 0.7, C.dust, 0.45, 1.2, 1, 0.4);
      if (i % 5 === 0) spawn(P.feather, pos.x + Math.sin(a) * d, rnd(0.5, 3), pos.z + Math.cos(a) * d, Math.sin(a) * s * 0.8, rnd(2), Math.cos(a) * s * 0.8, C.milk, 0.9);
    }
  }
  F.gust = gustWind;
  G.on('boss:death', () => {
    // she comes apart into moths and little teeth, over the length of her clip
    for (let i = 0; i < 60; i++) after(1.6 + i * 0.09, () => {
      const pts = G.bossModel?.points; const k = i / 60;
      const o = k < 0.55 ? (Math.random() < 0.5 ? pts?.wingTipL : pts?.wingTipR) : null;
      if (o) o.getWorldPosition(v1).lerp(chest(v2), Math.random() * 0.6 + k * 0.4); else { chest(v1); v1.x += srnd(0.8); v1.z += srnd(0.8); v1.y = rnd(0.3, Math.max(0.6, v1.y + 0.8)); }
      F.moths(v1, 2 + (k * 4 | 0), 1.6 + k * 2); F.scales(v1, 5, C.mint, 1.4); if (k > 0.45) F.toothBurst(v1, 3 + (k * 5 | 0), UPV, 4 + k * 3); if (i % 4 === 0) F.glitter(v1, 6, C.gold, 2);
    });
    after(5.4, () => { chest(v1); F.flare(v1, C.gold, 6, 5, 3, 0.06); light(v1, C.gold, 24, 1.8); beam(v1, { r: 1.2, color: C.gold, life: 3.6, gain: 0.4 }); F.moths(v1, 46, 6); F.toothBurst(v1, 60, UPV, 9); F.feathers(v1, 24, 6); mark(K.ring, v1.x, v1.z, 18, 18, 0, 1.8, C.gold, 1.3); });
  });
  G.on('tooth:collected', (e) => { if (e.pos) { F.glitter(e.pos, 14, C.mint, 2.5); F.flare(e.pos, C.mint, 1.2, 1.3, 4); } });

  // ------------------------------------------------------------ him
  G.on('player:step', (e) => { if (e.pos) F.puff(e.pos, e.run || e.sprint ? 3 : 1, 0.6); });
  G.on('player:roll', (e) => { const p = at(e, v1, 0.1); p.y = 0.1; F.puff(p, 9, 1.1); cone(P.feather, p, UPV, 2, 2.4, 0.9, C.milk, 0.8, 0.8); });
  G.on('player:hit', (e) => {
    const p = heroAt(v1), d = e.dir ? v2.copy(e.dir) : v2.set(0, 0, 0); d.y += 0.55;
    F.impact(p, C.rose, 1.3, 3.2); if (e.dir) F.cut(p, v3.copy(e.dir).setY(0.15), C.rose, 1, 3.5); F.shards(p, d, 14, C.enamel, 8); F.milk(p, d, 18, 6); F.sparks(p, d, 16, C.rose, 9); light(p, C.rose, 45, 0.3);
  });
  G.on('player:parry', (e) => {
    const h = G.hero?.getBlade ? (G.hero.getBlade(v2, v3), v1.lerpVectors(v2, v3, 0.62)) : at(e, v1, 1.4);
    F.flare(h, C.hot, 1.6, 1.6, 4.5, 0.06); F.impact(h, C.gold, 0.85, 3); spawn(P.ringFlash, h.x, h.y, h.z, 0, 0, 0, C.gold, 1.8, 0.6);
    F.sparks(h, null, 60, C.gold, 15); F.sparks(h, UPV, 26, C.hot, 12); light(h, C.gold, 40, 0.35); heroAt(v2, 0); mark(K.ring, v2.x, v2.z, 4.5, 4.5, 0, 0.5, C.gold, 1.6);
  });
  G.on('player:block', (e) => { const p = heroAt(v1, 1.3); F.impact(p, C.silver, 1.1, 4); F.sparks(p, null, 16, C.gold, 8); });
  G.on('player:perfectDodge', (e) => { const p = heroAt(v1, 1); F.glitter(p, 26, C.moon, 5); F.feathers(p, 7, 4); heroAt(v2, 0); mark(K.ring, v2.x, v2.z, 3.4, 3.4, 0, 0.55, C.moon, 1.7); });
  G.on('player:heal', (e) => {
    const p = heroAt(v1, 0); mark(K.pool, p.x, p.z, 1.9, 1.9, rnd(6), 1.5, C.gold, 1.0); light(heroAt(v2, 1.3), C.gold, 40, 0.9);
    for (let i = 0; i < 34; i++) { const a = i * 0.55, r = 0.45 + rnd(0.35); after(i * 0.014, () => { const q = heroAt(v3, 0); spawn(P.mote, q.x + Math.sin(a) * r, q.y + rnd(0.1, 0.6), q.z + Math.cos(a) * r, Math.cos(a) * 1.2, rnd(1.5, 3.4), -Math.sin(a) * 1.2, i % 3 ? C.gold : C.milk, 2.6); }); }
  });
  G.on('player:charge', (e) => { if (!G.hero?.getBlade) return; G.hero.getBlade(v2, v3); F.flare(v3, (e.level ?? 0) >= 2 ? C.hot : C.gold, 1.1 + (e.level ?? 0) * 0.6, 1.4, 6); });
  G.on('player:silver', (e) => {
    silverT = 1.3; const p = heroAt(v1, 1.2); F.flare(p, C.silver, 3, 2.2, 5); F.glitter(p, 40, C.silver, 6); light(p, C.moon, 45, 0.8);
    heroAt(v2, 0); mark(K.ring, v2.x, v2.z, 5, 5, 0, 0.6, C.moon, 1.8); beam(v2, { r: 0.7, color: C.moon, life: 0.9, gain: 0.32 }); F.crack(v2, 1.8, C.moon, 4);
  });
  G.on('player:death', () => { const p = heroAt(v1); F.flare(p, C.gold, 3, 3, 4); F.toothBurst(p, 26, UPV, 6); F.shards(p, null, 22, C.enamel, 6); F.milk(p, UPV, 24, 6); F.feathers(p, 10, 3); });
  G.on('tooth:recovered', (e) => { const p = heroAt(v1); F.flare(p, C.gold, 1.2, 1.3, 3.5); cone(P.mote, p, UPV, 7, 2, 0.7, C.gold, 2.4); });
  G.on('coin:gain', (e) => { const p = heroAt(v1, 1.2); F.flare(p, C.silver, 1.3, 1.3, 4); cone(P.glitter, p, UPV, 6, 2.4, 0.7, C.silver, 2.4); });

  const ZERO = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  let wingAcc = 0, stagAcc = 0, silAcc = 0;

  function update(dt) {
    const raw = Math.min(G.rawDt ?? dt, 0.05); real += raw; uReal.value = real;
    time += dt; if (time > 3000 && later.length === 0) { /* a very long evening: keep float precision */ const shift = 2990; time -= shift; for (let i = 0; i < MAX_P; i++) pData[i * STRIDE + 3] -= shift; for (let i = 0; i < MAX_DECALS; i++) dData[i * 16 + 6] -= shift; pFrom = 0; pCount = MAX_P; dBuf.needsUpdate = true; for (const t of trails) t.clear(); }
    uTime.value = time;
    for (let i = later.length - 1; i >= 0; i--) { const e = later[i]; if ((e.t -= e.real ? raw : dt) <= 0) { later.splice(i, 1); try { e.fn(); } catch (err) { G.report?.('fx later', err); } } }

    // her blade
    if (bossSwing > 0) { bossSwing -= dt; if (bossSwing <= 0) bossTrail.stop(); }
    wasTip.copy(bossTrail.tip); bossTrail.update(dt);
    if (bossTrail.on && dt > 0) {
      const t = bossTrail.tip, d = Math.min(3, t.distanceTo(wasTip) / 0.35);
      for (let i = 0; i < d; i++) { const f = Math.random(), x = wasTip.x + (t.x - wasTip.x) * f, y = wasTip.y + (t.y - wasTip.y) * f, z = wasTip.z + (t.z - wasTip.z) * f;
        spawn(P.scale, x, y, z, srnd(1), srnd(1), srnd(1), bossHeavy ? C.rose : C.mint, 1.8);
        if (y < 0.7) { spawn(P.spark, x, 0.1, z, srnd(3), rnd(2, 6), srnd(3), C.hot, 4); if (Math.random() < 0.4) spawn(P.puff, x, 0.2, z, srnd(1), rnd(1), srnd(1), C.dust, 0.5, 1.2, 1, 0.35); } }
    }
    // his blade
    const p = G.player;
    let act = !!p?.weaponActive;
    if (heroSwing > 0) { heroSwing -= dt; act = act || p?.weaponActive === undefined; }
    if (silverT > 0) silverT -= dt;
    if (act) { if (silverT > 0) heroTrail.start(C.silver, C.moon, 3.4); else heroTrail.start(C.hot, C.gold, p?.state === 'heavy' ? 2.3 : 1.4); } else heroTrail.stop();
    wasHero.copy(heroTrail.tip); heroTrail.update(dt); if (act && dt > 0) swingV.subVectors(heroTrail.tip, wasHero);
    if (silverT > 0 && (silAcc += dt * 90) > 1) { const n = silAcc | 0; silAcc -= n; for (let i = 0; i < n; i++) { v1.lerpVectors(heroTrail.base, heroTrail.tip, Math.random()); spawn(P.glitter, v1.x, v1.y, v1.z, srnd(1), rnd(1), srnd(1), C.silver, 2.4, 0.8); } }

    for (const w of walls) if (w.on) {
      w.t += dt; const R = w.r0 + w.t * w.speed, f = R / w.r;
      if (f >= 1) { w.on = false; w.mesh.visible = false; continue; }
      w.mesh.position.set(w.x, 0, w.z); w.mesh.scale.set(R, w.height * (0.75 + 0.25 * Math.sin(f * Math.PI)), R);
      w.u.uT.value = w.t; w.u.uRad.value = R; w.u.uA.value = w.gain * Math.min(1, w.t * 12) * (1 - Math.max(0, f - 0.8) / 0.2);
      const n = Math.min(6, R * dt * 26); for (let i = 0; i < n; i++) { const a = rnd(6.283); spawn(P.sparkSlow, w.x + Math.sin(a) * R, rnd(0.1, 0.5), w.z + Math.cos(a) * R, Math.sin(a) * 3, rnd(1, 4), Math.cos(a) * 3, w.u.uCol.value, 2); }
    }
    for (const w of beams) if (w.on) {
      w.t += dt; const f = w.t / w.life; if (f >= 1) { w.on = false; w.mesh.visible = false; continue; }
      const r = w.r * (0.35 + 0.65 * Math.min(1, w.t * 9)) * (1 - f * 0.35); w.mesh.scale.set(r, w.height, r);
      w.u.uT.value = w.t; w.u.uA.value = w.gain * (1 - f) * (1 - f);
    }
    for (const e of lights) { if (e.t < e.life) { e.t += raw; const f = Math.max(0, 1 - e.t / e.life); e.l.intensity = e.i * f * f; } else e.l.intensity = 0; }

    // moth dust always falls from her wings, more when she moves
    const b = G.boss, pts = G.bossModel?.points;
    if (b?.pos && pts?.wingTipL && dt > 0 && G.bossModel?.root?.visible !== false && G.state !== 'victory') {
      wingAcc += dt * ((b.phase ?? 1) >= 2 ? 26 : 13);
      while (wingAcc > 1) { wingAcc--; (Math.random() < 0.5 ? pts.wingTipL : pts.wingTipR).getWorldPosition(v1); chest(v2); v1.lerp(v2, rnd(0.75)); spawn(P.scale, v1.x + srnd(0.3), v1.y + srnd(0.3), v1.z + srnd(0.3), srnd(0.4), rnd(-0.6, 0.2), srnd(0.4), (b.phase ?? 1) >= 3 ? C.rose : C.mint, 1.5); }
    }
    // on her knees: gold light says 'now'
    if (b?.staggered && dt > 0) { stagAcc += dt * 34; headPos(v1); while (stagAcc > 1) { stagAcc--; const a = rnd(6.28); spawn(P.mote, v1.x + Math.sin(a) * 0.9, v1.y + srnd(0.7), v1.z + Math.cos(a) * 0.9, -Math.sin(a) * 1.4, rnd(0.6), -Math.cos(a) * 1.4, C.gold, 2.6, 1, 0.5); } }
    followTold(); drawLines(); drawShots(dt);
    flushParticles();
  }
  pBuf.onUploadCallback = () => {};
  const clearRanges = () => pBuf.clearUpdateRanges();
  pMesh.onAfterRender = clearRanges;

  return Object.assign(F, { update, reset() { F.clear(); bossSwing = heroSwing = silverT = 0; } });
}
