// small deterministic noise kit (JS side) + the same idea in GLSL for baked textures
export function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const P = new Uint8Array(512), G = new Float32Array(512);
{
  const r = mulberry(71993);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) { P[i] = p[i & 255]; G[i] = P[i] / 127.5 - 1; }
}
export function noise(x, y) {              // value noise, -1..1, C1
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const X = xi & 255, Y = yi & 255;
  const a = G[P[X] + Y], b = G[P[X + 1] + Y], c = G[P[X] + Y + 1], d = G[P[X + 1] + Y + 1];
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}
export const fbm = (x, y) => noise(x, y) * .57 + noise(x * 2.03 + 7.1, y * 2.03 - 3.3) * .29 + noise(x * 4.1 - 2.7, y * 4.1 + 9.2) * .14;
export const smooth = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;

export const NOISE_GLSL = /* glsl */`
float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h22( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float vn( vec2 p, float per ) { vec2 i = floor( p ), f = fract( p ); f = f*f*f*( f*( f*6. - 15. ) + 10. );
  return mix( mix( h21( mod( i, per ) ), h21( mod( i + vec2( 1, 0 ), per ) ), f.x ), mix( h21( mod( i + vec2( 0, 1 ), per ) ), h21( mod( i + 1., per ) ), f.x ), f.y ); }
float fbmT( vec2 p, float per ) { float a = .5, s = 0.; for ( int i = 0; i < 5; i++ ) { s += a * vn( p, per ); p = p * 2. + 17.; per *= 2.; a *= .5; } return s; }
`;
