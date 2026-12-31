// Pictures for the arena, drawn in GLSL at load time, and the night outside the window.

export const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec2 qfade(vec2 f){ return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
float vn(vec2 p){ vec2 i = floor(p), f = qfade(fract(p)); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y); }
float vnp(vec2 p, vec2 per){ vec2 i = floor(p), f = qfade(fract(p)), a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }
float fbmp(vec2 p, float per){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * vnp(p + float(i) * 17.0, vec2(per)); p *= 2.0; per *= 2.0; a *= 0.5; } return s; }
vec2 worp(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); float d = length(g + h22(mod(i + g, per) + 3.3) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return vec2(a, b); }
float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 pa = p - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * t) - mix(ra, rb, t); }
float sminf(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
// a milk tooth, crown up, about 1.2 tall and 0.9 wide
float sdTooth(vec2 p){
  float c = sdRB(p - vec2(0.0, 0.24 - 0.05 * cos(p.x * 9.0)), vec2(0.44, 0.28), 0.2);
  return sminf(c, sdCap(vec2(abs(p.x), p.y), vec2(0.22, 0.05), vec2(0.3, -0.62), 0.19, 0.05), 0.16);
}
`;

// r: cloudy noise, g: distance to cracks, ba: slope of the noise. tiles.
export const TILE = /* glsl */`
varying vec2 vUv;
float H(vec2 u){ return fbmp(u * 6.0, 6.0); }
void main(){
  float e = 1.0 / 512.0, h = H(vUv), hx = H(vUv + vec2(e, 0.0)) - h, hy = H(vUv + vec2(0.0, e)) - h;
  vec2 w = vUv * 5.0 + (vec2(vnp(vUv * 10.0, vec2(10.0)), vnp(vUv * 10.0 + 5.0, vec2(10.0))) - 0.5) * 0.55 + (vec2(vnp(vUv * 40.0, vec2(40.0)), vnp(vUv * 40.0 + 9.0, vec2(40.0))) - 0.5) * 0.12;
  vec2 c = worp(w, 5.0);
  gl_FragColor = vec4((h - 0.5) * 1.5 + 0.5, c.y - c.x, 0.5 - hx * 18.0, 0.5 - hy * 18.0);
}`;

// a drift of coins seen from above. xy: slope, z: how bright each coin is, w: the dark between them. tiles
export const HEAP = /* glsl */`
varying vec2 vUv;
void main(){
  vec2 p = vUv * 9.0, i = floor(p), f = fract(p); float best = -1.0; vec4 o = vec4(0.5, 0.5, 0.1, 0.25);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = vec2(x, y), c = mod(i + g, 9.0), q = f - g - h22(c + 1.7), tilt = (h22(c + 9.3) - 0.5) * 0.9; float pr = h21(c + 5.1), l = length(q * (1.0 + 0.25 * abs(tilt))), R = 0.86;
    if (l < R && pr > best) {
      best = pr; float rim = smoothstep(R - 0.16, R - 0.1, l);
      vec2 n = tilt + q / max(l, 1e-3) * (smoothstep(R - 0.07, R, l) * 0.9 - smoothstep(R - 0.18, R - 0.13, l) * smoothstep(R - 0.08, R - 0.13, l) * 0.7);
      o = vec4(clamp(n * 0.5 + 0.5, 0.0, 1.0), 0.35 + 0.65 * fract(pr * 7.0) * (0.8 + 0.2 * rim), smoothstep(R, R - 0.05, l) * (0.45 + 0.55 * pr));
    }
  }
  gl_FragColor = o;
}`;

// broken slabs. x: distance to the edge, yz: how each piece lies, w: one number per piece. tiles
export const SHARD = /* glsl */`
varying vec2 vUv;
void main(){
  vec2 p = vUv * 8.0, i = floor(p), f = fract(p), mg = vec2(0.0), mr = vec2(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), q = g + h22(mod(i + g, 8.0) + 3.3) - f; if (dot(q, q) < dot(mr, mr)) { mr = q; mg = g; } }
  float e = 8.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = mg + vec2(x, y), q = g + h22(mod(i + g, 8.0) + 3.3) - f; if (dot(mr - q, mr - q) > 1e-5) e = min(e, dot(0.5 * (mr + q), normalize(q - mr))); }
  vec2 id = mod(i + mg, 8.0); gl_FragColor = vec4(min(e * 2.0, 1.0), h22(id + 9.1), h21(id + 5.7));
}`;

// linen: xy slope, z height. 16 threads each way
export const WEAVE = /* glsl */`
varying vec2 vUv;
float H(vec2 u){
  vec2 g = u * 16.0, c = floor(g), f = fract(g) - 0.5; float o = mod(c.x + c.y, 2.0);
  float a = pow(cos(f.x * 3.1416), 0.7) * (0.45 + 0.55 * cos(f.y * 3.1416)) * (0.8 + 0.4 * vnp(u * vec2(16.0, 48.0), vec2(16.0, 48.0)));
  float b = pow(cos(f.y * 3.1416), 0.7) * (0.45 + 0.55 * cos(f.x * 3.1416)) * (0.8 + 0.4 * vnp(u * vec2(48.0, 16.0) + 7.0, vec2(48.0, 16.0)));
  return mix(a, b, o) * (0.85 + 0.3 * h21(mod(o > 0.5 ? c.yy : c.xx, 16.0) + o * 9.0));
}
void main(){ float e = 1.0 / 512.0, h = H(vUv); gl_FragColor = vec4(0.5 - (H(vUv + vec2(e, 0.0)) - h) * 3.2, 0.5 - (H(vUv + vec2(0.0, e)) - h) * 3.2, h, 1.0); }`;

// the big silver pieces
export const COIN = /* glsl */`
varying vec2 vUv;
uniform sampler2D tT; layout(location = 0) out vec4 outColour; layout(location = 1) out vec4 outShape;
#define T(q, l) (textureLod(tT, q, l).r * 0.667 + 0.167)
float H(vec2 u){
  vec2 p = (u - 0.5) * 2.0; float r = length(p), a = atan(p.x, p.y);
  float h = smoothstep(0.9, 0.925, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float an = a / 6.28318 * 90.0; h += smoothstep(0.022, 0.008, length(vec2((fract(an) - 0.5) * r * 6.28318 / 90.0, r - 0.875))) * 0.7;
  float t = sdTooth((p - vec2(0.0, -0.02)) * 1.65) / 1.65; h += smoothstep(0.012, -0.05, t) * 0.9 - 0.25 * smoothstep(0.02, 0.0, abs(t + 0.07));
  float moonS = max(length(p) - 0.62, 0.575 - length(p - vec2(0.045, 0.03))); h += smoothstep(0.01, -0.01, moonS) * 0.7;
  float g = a / 6.28318 * 34.0, id = floor(g); vec2 q = vec2(fract(g) - 0.5, (r - 0.75) * 9.0); float k = h21(vec2(id, 4.0)), gl = 9.0;
  if (mod(id, 11.0) > 1.0) { gl = sdCap(q, vec2(-0.2, -0.4), vec2(-0.2, 0.4), 0.06, 0.06); gl = min(gl, k > 0.4 ? sdCap(q, vec2(-0.2, 0.4 * sign(k - 0.7)), vec2(0.22, 0.0), 0.06, 0.06) : abs(length(q - vec2(0.05, 0.12)) - 0.2) - 0.05); if (h21(vec2(id, 9.0)) > 0.5) gl = min(gl, sdCap(q, vec2(0.22, -0.4), vec2(0.22, 0.3), 0.06, 0.06)); }
  h += smoothstep(0.05, -0.02, gl) * 0.55;
  return h * 0.022 + T(u * 4.3, 2.0) * 0.004 + T(u * 0.8, 0.0) * 0.006;
}
void main(){
  float h = H(vUv), grime = smoothstep(0.002, 0.018, h) * (0.55 + 0.7 * T(vUv * 1.2, 0.0));
  outColour = vec4(mix(vec3(0.10, 0.11, 0.15), vec3(0.72, 0.77, 0.86), clamp(grime, 0.0, 1.0)), 1.0); outShape = vec4(h, 1.0, 1.0, 1.0);
}`;

// flagstones in rings, a dental chart of twenty milk teeth, and the sigil in the middle
export const FLOOR = /* glsl */`
varying vec2 vUv;
uniform sampler2D tT; layout(location = 0) out vec4 outColour; layout(location = 1) out vec4 outShape;
#define T(q, l) (textureLod(tT, q, l).r * 0.667 + 0.167)
struct Sur { float h; vec3 c; float rough; float metal; float ao; };
const vec3 IVORY = vec3(0.50, 0.455, 0.37), SILVER = vec3(0.62, 0.68, 0.80);
void inlay(inout Sur s, float d, vec3 c, float rough, float metal, float lift){ float k = smoothstep(0.012, -0.012, d); s.c = mix(s.c, c, k); s.rough = mix(s.rough, rough, k); s.metal = mix(s.metal, metal, k); s.h += lift * k - 0.03 * smoothstep(0.03, 0.0, abs(d)); s.ao *= 1.0 - 0.45 * smoothstep(0.035, 0.0, abs(d)); }
Sur at(vec2 p){
  float r = length(p), a = atan(p.x, p.y);
  float rr[10] = float[10](4.6, 6.7, 8.5, 11.3, 13.4, 15.5, 17.6, 19.8, 21.8, 23.4);
  float r0 = 0.0, r1 = 4.6, idx = 0.0;
  for (int i = 0; i < 10; i++) if (r >= rr[i]) { r0 = rr[i]; r1 = i < 9 ? rr[i + 1] : 26.6; idx = float(i) + 1.0; }
  float n1 = T(p * 0.131, 0.0), n2 = T(p * 0.63 + 0.3, 2.0), n3 = T(p * 3.4, 4.5);
  float n = idx == 3.0 ? 20.0 : max(1.0, floor(6.28318 * (r0 + r1) * 0.5 / 2.35 + 0.5));
  float an = (a / 6.28318 + 0.5) * n + (idx == 3.0 ? 0.0 : h21(vec2(idx, 3.0))), id = mod(floor(an), n), f = fract(an) - 0.5;
  float x = f * 6.28318 * r / n, y = r - (r0 + r1) * 0.5, d = min(3.14159 * r / n - abs(x), (r1 - r0) * 0.5 - abs(y));
  if (idx == 0.0) d = 4.6 - r;
  vec2 th = h22(vec2(id + 0.5, idx * 7.0 + 1.0)); float t = h21(vec2(id, idx * 5.0 + 2.0));
  d += (n2 - 0.5) * 0.07 - 0.05 * smoothstep(0.62, 0.8, n2);
  float g = smoothstep(0.0, 0.065, d);
  Sur s;
  s.h = g * 0.05 + (x * (th.x - 0.5) + y * (th.y - 0.5)) * 0.03 * step(0.5, idx) + (n1 - 0.5) * 0.05 + (n2 - 0.5) * 0.035 + (n3 - 0.5) * 0.004;
  s.c = mix(vec3(0.045, 0.055, 0.105), vec3(0.115, 0.13, 0.20), t) * (0.55 + 0.9 * n1);
  s.c = mix(s.c, IVORY * 0.62 * (0.6 + 0.7 * n2), step(0.9, t) * step(3.5, idx) * 0.85);
  s.c *= 0.8 + 0.4 * n2;
  s.rough = 0.62 + 0.25 * (n2 - 0.5) + 0.12 * (t - 0.5); s.metal = 0.0; s.ao = mix(0.3, 1.0, g);
  s.c *= mix(0.25, 1.0, g);
  if (idx == 3.0) {
    float td = sdTooth(vec2(x, y - 0.03 + 0.1) * 0.62 * (0.92 + 0.12 * th.x)) / 0.62;
    inlay(s, td - 0.075, SILVER * (0.55 + 0.5 * n2), 0.34, 1.0, 0.0);
    inlay(s, td, IVORY * (0.55 + 0.75 * n1) * mix(0.75, 1.1, t), 0.36, 0.0, 0.012);
  }
  if (idx == 0.0) {
    vec2 q = vec2(p.x, -p.y);
    float ra = (fract(a / 6.28318 * 20.0) - 0.5) * 6.28318 * r / 20.0, k = clamp((r - 2.25) / 1.85, 0.0, 1.0);
    inlay(s, max(abs(ra) - 0.21 * sin(k * 3.1416), max(2.25 - r, r - 4.1)), IVORY * (0.5 + 0.7 * n1), 0.4, 0.0, 0.008);
    inlay(s, max(length(q) - 1.72, 1.52 - length(q - vec2(0.42, 0.3))), SILVER * (0.6 + 0.5 * n2), 0.3, 1.0, 0.006);
    inlay(s, sdTooth((q - vec2(0.24, 0.12)) * 0.98) / 0.98, IVORY * (0.65 + 0.7 * n1), 0.32, 0.0, 0.014);
  }
  if (idx == 9.0) { // lace
    float u = a / 6.28318 * 88.0, lx = (fract(u) - 0.5) * 6.28318 * r / 88.0, ly = r - 22.35;
    inlay(s, abs(length(vec2(lx, ly)) - 0.62) - 0.035, SILVER * (0.5 + 0.5 * n2), 0.36, 1.0, 0.0);
    inlay(s, length(vec2(lx, ly - 0.1)) - 0.13, IVORY * (0.5 + 0.7 * n1), 0.4, 0.0, 0.006);
  }
  float ring = min(min(abs(r - 4.6), abs(r - 8.5)), min(abs(r - 11.3), min(abs(r - 21.8), abs(r - 23.4))));
  inlay(s, min(ring - 0.06, abs(r - 2.08) - 0.045), SILVER * (0.55 + 0.5 * n2), 0.33, 1.0, 0.004);
  // three hundred years of fairies: cracks and polish
  vec2 w = p * 0.33 + (vec2(n1, T(p * 0.131 + 0.5, 0.0)) - 0.5) * 0.7 + (vec2(n2, n3) - 0.5) * 0.05;
  vec2 c = worp(w, 1000.0); float ck = smoothstep(0.015, 0.002, c.y - c.x) * smoothstep(0.5, 0.62, T(p * 0.035 + 0.6, 0.0) + 0.12 * n2);
  s.h -= ck * 0.03; s.c *= 1.0 - 0.8 * ck; s.ao *= 1.0 - 0.6 * ck; s.metal *= 1.0 - ck; s.rough = mix(s.rough, 0.9, ck);
  s.c = mix(s.c, vec3(0.03, 0.03, 0.045), smoothstep(0.55, 0.85, T(p * 0.075 + 0.2, 0.0)) * 0.5);
  return s;
}
void main(){
  Sur s = at((vUv - 0.5) * 52.0);
  outColour = vec4(s.c, clamp(s.rough, 0.05, 1.0)); outShape = vec4(s.h, s.ao, s.metal, 1.0);
}`;
// uMetres > 0: slope over the ground plus the two spare channels. uMetres = 0: an ordinary tangent space normal map
export const SLOPE = /* glsl */`
varying vec2 vUv; uniform sampler2D tH; uniform float uMetres;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(tH, 0) - 1; vec4 s = texelFetch(tH, p, 0); float e = (uMetres > 0.0 ? uMetres : 1.0) / float(m.x + 1);
  vec2 k = vec2(s.r - texelFetch(tH, min(p + ivec2(1, 0), m), 0).r, s.r - texelFetch(tH, min(p + ivec2(0, 1), m), 0).r) / e;
  gl_FragColor = uMetres > 0.0 ? vec4(clamp(k / 2.4 + 0.5, 0.0, 1.0), s.gb) : vec4(normalize(vec3(k * 0.8, 1.0)) * 0.5 + 0.5, 1.0);
}`;

export const SKY_VERT = /* glsl */`
varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`;

export const SKY_FRAG = /* glsl */`
varying vec3 vD; uniform float uTime, uDawn, uRage; uniform vec3 uMoonCol; uniform sampler2D tN;
const vec2 MOON = vec2(-0.13, 0.19);
float archD(vec2 p, float w, float h, float k){ p.x = abs(p.x); float R = w * k; return p.y < h ? p.x - w : length(p - vec2(w - R, h)) - R; }
vec3 outside(vec2 p){
  vec3 c = mix(mix(vec3(0.05, 0.10, 0.25), vec3(1.9, 0.85, 0.45), uDawn), mix(vec3(0.010, 0.022, 0.085), vec3(0.22, 0.30, 0.62), uDawn), smoothstep(-0.05, 0.85, p.y));
  c = mix(c, c * vec3(1.9, 0.55, 1.2), uRage * 0.75);
  vec2 m = p - MOON; float r = length(m), mr = 0.1;
  vec2 sp = p * 70.0, id = floor(sp); float s = h21(id); vec2 o = fract(sp) - 0.5 - (h22(id) - 0.5) * 0.7;
  c += step(0.9, s) * smoothstep(0.10, 0.0, length(o)) * (s - 0.9) * 22.0 * (1.0 - uDawn) * (0.7 + 0.3 * sin(uTime * 3.0 + s * 900.0));
  vec3 mcol = mix(uMoonCol, vec3(1.0, 0.50, 0.56), uRage * 0.65);
  c += mcol * (exp(-r * 6.5) * 0.42 + exp(-r * 20.0) * 0.55) * (1.0 - 0.6 * uDawn);
  vec2 q = m / mr; float z = sqrt(max(1.0 - dot(q, q), 0.0));
  float mare = smoothstep(0.42, 0.66, texture2D(tN, q * 0.11 + vec2(0.13, 0.41)).r), fine = texture2D(tN, q * 0.42 + 0.2).r;
  vec3 mc = mcol * (0.66 + 0.5 * fine) * (1.0 - 0.42 * mare) * (0.45 + 0.55 * z) * 3.6;
  c = mix(c, mix(mc, c + 0.5, uDawn * 0.8), smoothstep(mr, mr - 0.0022, r));
  float cl = texture2D(tN, p * vec2(0.30, 0.75) + vec2(uTime * 0.0032, 0.1)).r * 0.62 + texture2D(tN, p * vec2(0.8, 1.9) + vec2(uTime * 0.0058, 0.3)).r * 0.38;
  float cover = smoothstep(0.50, 0.70, cl);
  vec3 cc = mix(mix(vec3(0.035, 0.055, 0.13), vec3(1.2, 0.55, 0.42), uDawn), mcol * 1.25, exp(-r * 6.0) * 0.85) * (0.6 + 0.9 * smoothstep(0.75, 0.5, cl));
  return mix(c, cc, cover * mix(0.86, 0.7, exp(-r * 12.0)));
}
vec3 room(vec3 d, vec2 p, bool front){
  float el = d.y, az = atan(d.x, -d.z);
  vec3 c = mix(vec3(0.020, 0.028, 0.075), vec3(0.006, 0.008, 0.026), smoothstep(0.0, 0.8, el));
  c = mix(c, c * vec3(1.9, 0.7, 1.2), uRage * 0.6); c = mix(c, vec3(0.34, 0.20, 0.17) * (1.0 - 0.6 * max(el, 0.0)), uDawn);
  // glow-in-the-dark stars, stuck to the ceiling by somebody who had to stand on this bed
  vec2 sp = d.xz / (0.35 + max(d.y, 0.0)) * 3.2, id = floor(sp), o = fract(sp) - 0.5 - (h22(id + 4.0) - 0.5) * 0.45; float k = h21(id + 11.0);
  float a = mod(atan(o.x, o.y) + k * 6.0, 1.25664) - 0.62832, sr = 0.13 + 0.08 * k; vec2 sq = length(o) * vec2(cos(a), abs(sin(a))), v0 = vec2(sr, 0.0), ve = vec2(0.809, 0.588) * sr * 0.46 - v0;
  float star = dot(sq - v0, vec2(ve.y, -ve.x) / length(ve));
  float on = step(0.62, k) * smoothstep(0.16, 0.36, el); c += vec3(0.16, 0.42, 0.24) * (smoothstep(0.02, -0.02, star) * 0.55 + exp(-max(star, 0.0) * 9.0) * 0.09) * on * (1.0 - uDawn);
  // the door, left ajar
  float dx = az - 1.95, dh = smoothstep(0.52, 0.50, el); c += vec3(1.6, 0.74, 0.24) * (smoothstep(0.008, 0.003, abs(dx)) * 1.4 + exp(-abs(dx) * 13.0) * 0.10 + exp(-abs(dx) * 3.0) * 0.022) * dh;
  if (front) {
    // curtains
    float u = abs(p.x) - 0.60; float bil = sin(uTime * 0.7 + p.y * 3.0) * (0.012 + 0.03 * uRage);
    if (u > -0.12) {
      float edge = u + 0.055 + bil + 0.05 * sin(p.y * 2.6 + 1.0) - 0.05 * smoothstep(0.4, 1.1, p.y);
      float fold = sin(p.x * 74.0 + 2.2 * sin(p.y * 2.1) + sin(p.x * 23.0) * 1.7), in1 = smoothstep(0.0, 0.006, edge) * smoothstep(0.62, 0.55, u);
      vec3 cu = mix(vec3(0.030, 0.022, 0.075), vec3(0.17, 0.19, 0.40), pow(fold * 0.5 + 0.5, 2.2) * exp(-max(edge, 0.0) * 5.0) + 0.05);
      cu += uMoonCol * 0.32 * exp(-max(edge, 0.0) * 42.0); cu = mix(cu, vec3(0.8, 0.36, 0.24) * (0.45 + 0.5 * fold), uDawn * 0.7); c = mix(c, cu, in1);
    }
    c += uMoonCol * 0.055 * exp(-max(abs(p.x) - 0.5, 0.0) * 3.5) * exp(-max(p.y - 0.9, 0.0) * 3.0);
  }
  return c;
}
void main(){
  vec3 d = normalize(vD); vec2 p = d.xy / max(-d.z, 1e-3); bool front = d.z < -0.05;
  vec3 c = room(d, p, front);
  if (front) {
    float outer = archD(p, 0.52, 0.44, 1.25);
    if (outer < 0.05) {
      vec2 l = vec2(abs(p.x) - 0.255, p.y);
      float pane = min(archD(l, 0.232, 0.42, 1.35), 9.0), oc = length(p - vec2(0.0, 0.815)) - 0.128;
      float a = atan(p.x, p.y - 0.815); oc += 0.018 * (0.5 - 0.5 * cos(a * 5.0));
      float side = max(outer + 0.03, -(archD(l, 0.255, 0.43, 1.35))); side = max(side, 0.022 - (length(p - vec2(0.0, 0.815)) - 0.128)); side = max(side, 0.5 - p.y);
      float glass = max(min(min(pane, oc), side + 0.004), outer + 0.02);
      float bar = max(abs(p.y - 0.03) - 0.006, pane); bar = min(bar, max(abs(p.y - 0.36) - 0.006, pane)); bar = min(bar, max(abs(l.x) - 0.0045, max(pane, 0.36 - p.y)));
      float aa = fwidth(p.y) + 0.0008, open = smoothstep(aa, -aa, glass) * smoothstep(-aa, aa, bar);
      float bevel = smoothstep(0.022, 0.0, glass) * step(0.0, glass);
      vec3 frame = mix(vec3(0.016, 0.02, 0.05), uMoonCol * 0.16, bevel * 0.8); frame = mix(frame, vec3(0.45, 0.24, 0.16) * (0.4 + bevel), uDawn);
      vec3 w = mix(frame, outside(p), open);
      c = mix(w, c, smoothstep(0.0, 0.012, outer) * 0.0 + smoothstep(0.03, 0.034, outer));
      float u = abs(p.x) - 0.60, edge = u + 0.055 + sin(uTime * 0.7 + p.y * 3.0) * (0.012 + 0.03 * uRage) + 0.05 * sin(p.y * 2.6 + 1.0) - 0.05 * smoothstep(0.4, 1.1, p.y);
      if (u > -0.12) c = mix(c, room(d, p, true), smoothstep(0.0, 0.006, edge));
    }
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
