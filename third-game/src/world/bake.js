// Textures drawn once at load on the graphics card: linen creases, weave, moon, stitching, feathers.
import * as THREE from 'three';
import { NOISE_GLSL, mulberry } from './noise.js';

const quadGeo = new THREE.PlaneGeometry(2, 2);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

let early = null;      // while prepareBakes runs: the promises of the shaders under way

export function bake(renderer, w, h, body, { uniforms = {}, repeat = true, mips = true, aniso = 8, type = THREE.UnsignedByteType } = {}) {
  const wrap = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type, depthBuffer: false, generateMipmaps: mips,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: wrap, wrapT: wrap, anisotropy: Math.min(aniso, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uRes: { value: new THREE.Vector2(w, h) }, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform vec2 uRes;\n${NOISE_GLSL}\n${body}`,
  });
  const s = new THREE.Scene(), m = new THREE.Mesh(quadGeo, mat);
  m.frustumCulled = false; s.add(m);
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear;
  if (early) {
    renderer.setRenderTarget(rt); early.push(renderer.compileAsync(s, cam)); renderer.setRenderTarget(prev);
    return rt.texture;
  }
  renderer.autoClear = true;
  renderer.setRenderTarget(rt); renderer.render(s, cam); renderer.setRenderTarget(prev);
  renderer.autoClear = ac;
  mat.dispose();
  return rt.texture;
}

// RG = slope, B = height/occlusion, A = broad mottling. Tileable.
export const bakeCreases = (r, size) => bake(r, size, size, /* glsl */`
float crease( vec2 p, float per ) {
  vec2 i = floor( p ), f = fract( p ); float d1 = 9., d2 = 9.;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 g = vec2( x, y ), o = h22( mod( i + g, per ) ); vec2 q = g + o - f; float d = dot( q, q );
    if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d;
  }
  return sqrt( d2 ) - sqrt( d1 );
}
float fold( vec2 uv, vec2 k, float bend, float seed ) {
  float x = dot( uv, k ) + bend, l = 1. - abs( sin( x * 3.1416 ) );
  return l * l * smoothstep( .42, .66, vn( uv * 5. + seed * 17., 5. ) );
}
float H( vec2 uv ) {
  float P = 4.;
  vec2 p = uv * P;
  vec2 w = vec2( fbmT( p + 3.7, P ), fbmT( p + 11.3, P ) ) - .5;
  float h = 0.;
  float c1 = crease( p + w * 1.5, P );
  h += ( 1. - smoothstep( 0., .42, c1 ) ) * .55;
  float c2 = crease( p * 2. + w * 2.6 + 5., P * 2. );
  h += ( 1. - smoothstep( 0., .35, c2 ) ) * .26;
  h += fbmT( p * 2. + w * 2., P * 2. ) * .55;
  // linen does not ripple like water: long crisp creases that start and die out, flat cloth between them
  h *= .42;
  vec2 b = vec2( fbmT( p + 21.1, P ), fbmT( p + 33.9, P ) ) - .5;
  h += fold( uv, vec2( 2., 5. ), b.x * 1.6, .1 ) * .50 + fold( uv, vec2( 6., -1. ), b.y * 1.8, .4 ) * .46 + fold( uv, vec2( -4., 5. ), b.x * 2.2 + .3, .7 ) * .40;
  h += fold( uv, vec2( 9., 4. ), b.y * 2.6, .2 ) * .26 + fold( uv, vec2( 3., -11. ), b.x * 2.8, .9 ) * .24 + fold( uv, vec2( 13., -8. ), b.y * 3.4, .5 ) * .16;
  return h;
}
void main() {
  vec2 e = vec2( 1.5 ) / uRes;
  float h = H( vUv ), hx = H( vUv + vec2( e.x, 0. ) ) - H( vUv - vec2( e.x, 0. ) ), hy = H( vUv + vec2( 0., e.y ) ) - H( vUv - vec2( 0., e.y ) );
  vec2 s = vec2( hx, hy ) / ( e * 2. ) * .035;
  gl_FragColor = vec4( clamp( s * .5 + .5, 0., 1. ), clamp( h * .75, 0., 1. ), fbmT( vUv * 5. + 31., 5. ) );
}`, { aniso: 8 });

// linen weave: RG slope, B thread height, A slub/lustre
export const bakeWeave = (r, size) => bake(r, size, size, /* glsl */`
float H( vec2 uv, out float lus ) {
  float N = 48.; vec2 p = uv * N;
  p += ( vec2( vn( uv * vec2( 6., 48. ), 48. ), vn( uv * vec2( 48., 6. ) + 9., 48. ) ) - .5 ) * .55;
  vec2 id = floor( p ), f = fract( p ) - .5;
  float over = mod( id.x + id.y, 2. );
  float thickA = .82 + .5 * ( vn( vec2( id.y * 3.1, uv.x * 12. ), 48. ) - .5 ), thickB = .82 + .5 * ( vn( vec2( id.x * 5.3, uv.y * 12. ) + 7., 48. ) - .5 );
  float a = sqrt( max( 0., 1. - pow( abs( f.y ) / ( .5 * thickA ), 2. ) ) ) * ( .62 + .38 * cos( f.x * 3.1416 ) * ( over > .5 ? 1. : -1. ) );
  float b = sqrt( max( 0., 1. - pow( abs( f.x ) / ( .5 * thickB ), 2. ) ) ) * ( .62 + .38 * cos( f.y * 3.1416 ) * ( over > .5 ? -1. : 1. ) );
  lus = a > b ? h21( vec2( id.y, 1. ) ) : h21( vec2( id.x, 2. ) );
  return max( a, b );
}
void main() {
  vec2 e = vec2( 1. ) / uRes; float l, k;
  float h = H( vUv, l ), hx = H( fract( vUv + vec2( e.x, 0. ) ), k ) - H( fract( vUv - vec2( e.x, 0. ) ), k ), hy = H( fract( vUv + vec2( 0., e.y ) ), k ) - H( fract( vUv - vec2( 0., e.y ) ), k );
  gl_FragColor = vec4( clamp( vec2( hx, hy ) * .5 + .5, 0., 1. ), h, l );
}`, { aniso: 8 });

// the moon: a very old tooth. R albedo, G relief shade, B distance to the nearest crack, A mask
export const bakeMoon = (r, size) => bake(r, size, size, /* glsl */`
float vor( vec2 p ) { vec2 i = floor( p ), f = fract( p ); float d1 = 9., d2 = 9.;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) { vec2 g = vec2( x, y ), q = g + h22( i + g ) - f; float d = dot( q, q ); if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d; }
  return sqrt( d2 ) - sqrt( d1 ); }
float crater( vec2 p, float s, float seed ) { vec2 q = p * s + seed; vec2 i = floor( q ), f = fract( q ); float h = 0.;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) { vec2 g = vec2( x, y ), o = h22( i + g + seed ); float rr = .12 + .3 * h21( i + g + 3.1 ); float d = length( g + o - f ) / rr;
    h += ( smoothstep( 1.25, 1., d ) * smoothstep( .75, 1., d ) * .9 - smoothstep( 1., .5, d ) * .6 ) * rr; } return h; }
float H( vec2 p ) { return fbmT( p * 3. + 5., 64. ) * .5 + crater( p, 2.2, 1.7 ) * .8 + crater( p, 5., 8.3 ) * .4 + crater( p, 11., 4.1 ) * .22; }
void main() {
  vec2 p = vUv * 2. - 1.; float r2 = dot( p, p ), z = sqrt( max( 0., 1. - r2 ) );
  vec2 q = p / ( .55 + .6 * z );
  float e = .006; float h = H( q ), hx = H( q + vec2( e, 0. ) ) - h, hy = H( q + vec2( 0., e ) ) - h;
  float maria = smoothstep( .38, .66, fbmT( q * 1.7 + 21., 64. ) );
  float alb = mix( .98, .58, maria ) + h * .10;
  float sh = clamp( .86 + ( -hx * .9 + hy * .8 ) / e * .09, .2, 1.4 );
  vec2 w = vec2( fbmT( q * 2.5, 64. ), fbmT( q * 2.5 + 9., 64. ) ) - .5;
  float ck = min( vor( q * 1.15 + w * 1.1 + 2.3 ), vor( q * 2.6 + w * 1.4 + 7.7 ) * 1.7 + .10 );
  float mask = smoothstep( 1., .985, sqrt( r2 ) );
  gl_FragColor = vec4( clamp( alb, 0., 1. ), clamp( sh * .7, 0., 1. ), clamp( ck, 0., 1. ), mask );
}`, { repeat: false, aniso: 2 });

// drawn shapes -> stitched relief. R mask, G thread shade, BA slope
export const bakeStitch = (r, canvas, w, h, freq, pad = 2.2) => {
  const src = new THREE.CanvasTexture(canvas);
  src.generateMipmaps = false; src.minFilter = THREE.LinearFilter; src.colorSpace = THREE.NoColorSpace;
  const t = bake(r, w, h, /* glsl */`
uniform sampler2D uSrc; uniform float uF, uPad;
float M( vec2 uv ) { return texture2D( uSrc, uv ).r; }
float soft( vec2 uv ) { vec2 e = uPad / uRes; float s = M( uv ) * 2.; for ( int i = 0; i < 8; i++ ) { float a = float( i ) * .7854; s += M( uv + vec2( cos( a ), sin( a ) ) * e ) ; s += M( uv + vec2( cos( a + .39 ), sin( a + .39 ) ) * e * 2.2 ) * .6; } return s / 14.8; }
float H( vec2 uv ) {
  float m = soft( uv ); vec2 p = uv * uRes;
  float a = texture2D( uSrc, uv ).g * 3.1416; vec2 d = vec2( cos( a ), sin( a ) ), n = vec2( -d.y, d.x );
  float u = dot( p, n ) * uF, v = dot( p, d ) * uF * .16;
  float th = .5 + .5 * cos( ( u + ( vn( vec2( floor( u ), v ), 512. ) - .5 ) * .5 ) * 6.2832 );
  return m * ( .86 + .14 * th );                               // satin: a rounded pad with fine thread laid over it, not a row of bars
}
void main() {
  vec2 e = 1. / uRes; float h = H( vUv );
  float hx = H( vUv + vec2( e.x, 0. ) ) - H( vUv - vec2( e.x, 0. ) ), hy = H( vUv + vec2( 0., e.y ) ) - H( vUv - vec2( 0., e.y ) );
  gl_FragColor = vec4( smoothstep( .3, .62, soft( vUv ) ), h, clamp( vec2( hx, hy ) * 1.1 + .5, 0., 1. ) );
}`, { uniforms: { uSrc: { value: src }, uF: { value: freq }, uPad: { value: pad } }, repeat: false, aniso: 8 });
  src.dispose();
  return t;
};

export const bakeFeather = r => bake(r, 128, 256, /* glsl */`
void main() {
  vec2 p = vUv; float y = p.y, x = ( p.x - .5 ) * 2.;
  x += ( y - .5 ) * ( y - .5 ) * .35 - .06;
  float w = .78 * pow( max( sin( pow( clamp( ( y - .1 ) / .9, 0., 1. ), .72 ) * 3.1416 ), 0. ), .62 );
  float barb = y * 26. - abs( x ) * 9.;
  float split = smoothstep( .32, .5, vn( vec2( barb * .55, x > 0. ? 3. : 9. ), 64. ) );
  float edge = w * ( .84 + .16 * split );
  float a = smoothstep( edge, edge - .10, abs( x ) );
  a *= mix( 1., .55 + .45 * split, smoothstep( .35, 1., abs( x ) / max( w, .01 ) ) );
  float down = smoothstep( .34, .08, y ); a = mix( a, a * ( .4 + .6 * vn( vec2( barb, x * 14. + 20. ), 64. ) ), down );
  float q = smoothstep( .055, .02, abs( x ) ) * smoothstep( .98, .9, y );
  a = max( a, q );
  float sh = .74 + .13 * sin( barb * 6.2832 ) + q * .2 - abs( x ) * .12;
  gl_FragColor = vec4( vec3( sh ), a );
}`, { repeat: false, aniso: 2 });

// ---- embroidery drawings -------------------------------------------------------------
const FONT = "'Cormorant Garamond','Cinzel',Georgia,'Times New Roman',serif";
// red = where thread lies, green = which way it runs (0..1 = 0..180 degrees)
const thread = (dir) => `rgb(255,${Math.round((((dir % 1) + 1) % 1) * 255)},0)`;

export function drawMotto(w, h, rows, lines) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const rh = h / rows;
  lines.forEach((parts, i) => {
    g.save(); g.translate(0, i * rh);
    g.fillStyle = thread(.62);
    for (const y of [rh * .085, rh * .915]) for (let x = 0; x < w; x += 26) g.fillRect(x, y - 3, 17, 6);
    g.fillStyle = thread(.25);
    for (const y of [rh * .15, rh * .85]) for (let x = 0; x < w; x += 13) g.fillRect(x, y - 1.6, 9, 3.2);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const slot = w / parts.length;
    parts.forEach((p, k) => {
      const cx = slot * (k + .5);
      if (p === '*') drawTooth(g, cx, rh * .5, rh * .27);
      else if (p === '+') drawStar(g, cx, rh * .5, rh * .17);
      else {
        g.fillStyle = g.strokeStyle = thread(.08 + (k % 3) * .3); g.font = `700 ${rh * .64}px ${FONT}`;
        g.fillText(p, cx, rh * .71); g.lineWidth = 3; g.strokeText(p, cx, rh * .71);
      }
    });
    g.restore();
  });
  return c;
}

export function drawTooth(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.beginPath();
  g.moveTo(-.78, -.55);
  g.bezierCurveTo(-.72, -1.05, -.25, -1.02, 0, -.8); g.bezierCurveTo(.25, -1.02, .72, -1.05, .78, -.55);
  g.bezierCurveTo(.86, -.05, .55, .15, .52, .55); g.bezierCurveTo(.5, .95, .34, 1.18, .24, 1.0);
  g.bezierCurveTo(.14, .75, .16, .4, 0, .36); g.bezierCurveTo(-.16, .4, -.14, .75, -.24, 1.0);
  g.bezierCurveTo(-.34, 1.18, -.5, .95, -.52, .55); g.bezierCurveTo(-.55, .15, -.86, -.05, -.78, -.55);
  g.closePath(); g.fillStyle = thread(.5); g.fill();
  g.restore();
}

export function drawStar(g, x, y, s) {
  g.save(); g.translate(x, y); g.fillStyle = thread(.3); g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? s * .26 : s; g[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, -Math.cos(a) * r); }
  g.closePath(); g.fill(); g.restore();
}

export function drawCrest(S) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.scale(S / 2, S / 2);
  const rnd = mulberry(5), disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const ring = (r, n, len, wd, dir) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2; g.save(); g.rotate(a); g.translate(0, -r);
      g.fillStyle = thread(dir + a / Math.PI); g.fillRect(-len / 2, -wd / 2, len, wd); g.restore();
    }
  };
  ring(.965, 150, .028, .012, 0); ring(.90, 96, .046, .02, .5); ring(.835, 150, .024, .010, 0);
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2; g.save(); g.rotate(a); g.translate(0, -.90);
    if (i % 2 === 0) drawStar(g, 0, 0, .052); else disc(0, 0, .017, thread(a / Math.PI));
    g.restore();
  }
  for (const sx of [-1, 1]) {                                   // moth wings
    g.save(); g.scale(sx, 1);
    const wing = (pts, dir, veins) => {
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 3) g.bezierCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i + 2][0], pts[i + 2][1]);
      g.closePath(); g.lineWidth = .026; g.strokeStyle = thread(dir); g.stroke();
      g.save(); g.clip(); g.lineWidth = .0045; g.strokeStyle = thread(dir + .2);   // long and short stitches fanning out from the root
      const [ox, oy] = pts[0], mid = Math.atan2(pts[4][1] - oy, pts[4][0] - ox);
      for (let i = 0; i < 74; i++) {
        const a = mid + (i / 73 - .5) * 2.5, l = .022 + rnd() * .02;
        g.setLineDash([l, l * .7]); g.lineDashOffset = rnd(); g.beginPath(); g.moveTo(ox + Math.cos(a) * .16, oy + Math.sin(a) * .16); g.lineTo(ox + Math.cos(a) * 1.1, oy + Math.sin(a) * 1.1); g.stroke();
      }
      g.setLineDash([]); g.lineWidth = .013; g.strokeStyle = thread(dir + .5);
      for (const v of veins) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.quadraticCurveTo(v[0], v[1], v[2], v[3]); g.stroke(); }
      g.restore();
    };
    wing([[.13, -.06], [.25, -.55], [.66, -.62], [.75, -.40], [.77, -.20], [.55, -.02], [.13, .02]], .3, [[.3, -.45, .72, -.55], [.4, -.3, .8, -.36], [.4, -.14, .8, -.16]]);
    wing([[.13, .06], [.40, .02], [.68, .12], [.62, .32], [.56, .56], [.26, .50], [.12, .16]], .7, [[.3, .1, .7, .2], [.3, .2, .6, .48], [.2, .3, .36, .56]]);
    disc(.52, -.38, .075, thread(.1)); disc(.52, -.38, .042, '#000'); disc(.52, -.38, .02, thread(.6)); disc(.42, .27, .045, thread(.6));
    g.lineWidth = .014; g.strokeStyle = thread(.8); g.beginPath(); g.moveTo(.04, -.26); g.quadraticCurveTo(.08, -.52, .24, -.60); g.stroke();
    for (let i = 0; i < 9; i++) {
      const t = .35 + i * .07, u = 1 - t, x = .04 * u * u + .16 * t * u + .24 * t * t, y = -.26 * u * u - 1.04 * t * u - .60 * t * t;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + .035, y + .035); g.stroke();
    }
    g.restore();
  }
  drawTooth(g, 0, .03, .26);
  disc(0, -.70, .10, thread(.35)); disc(.045, -.725, .085, '#000');
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r = .68 + rnd() * .1; drawStar(g, Math.sin(a) * r, Math.cos(a) * r, .012 + rnd() * .016); }
  return c;
}

// Enamel of the giant jaws, one turn is half a tooth round, v runs from the root to the edge: RG slope, B stains and growth lines, A cracks.
export const bakeEnamel = (r, size) => bake(r, size, size, /* glsl */`
float cracks( vec2 uv ) {
  float r = 0.;
  for ( float k = 0.; k < 6.; k++ ) {
    float x = ( k + h21( vec2( k, 3. ) ) ) / 6. + ( vn( vec2( k * 7.3, uv.y * 2.5 ), 256. ) - .5 ) * .10 + ( vn( vec2( k * 3.1 + 40., uv.y * 31. ), 256. ) - .5 ) * .012 + ( vn( vec2( k * 5.7 + 80., uv.y * 90. ), 256. ) - .5 ) * .004;
    float d = abs( fract( uv.x - x + .5 ) - .5 ), here = smoothstep( .50, .72, vn( vec2( k * 11.7 + 9., uv.y * 3.4 ), 256. ) ), w = .0013 * ( .4 + here );
    r = max( r, here * max( 1. - smoothstep( w, w * 2.2, d ), .22 * exp( -d * 110. ) ) );
  }
  return r;
}
float H( vec2 uv ) {
  float bow = ( vn( vec2( uv.x * 5., uv.y * 3. ), 5. ) - .5 ) * .05; vec2 p = vec2( uv.x + bow, uv.y );
  float h = vn( p * vec2( 8., 3. ), 8. ) * 1.15 + vn( p * vec2( 31., 3. ) + 3., 31. ) * .26 + vn( p * vec2( 120., 5. ) + 5., 120. ) * .05;                  // drawn out from the root to the edge
  h += sin( uv.y * 260. + 14. * vn( uv * vec2( 4., 5. ), 4. ) ) * .010 * smoothstep( .7, .4, uv.y ) + fbmT( uv * 11. + bow * 9., 11. ) * .62;
  return h - cracks( uv ) * .30;
}
void main() {
  vec2 e = vec2( 1. ) / uRes, s = vec2( H( vUv + vec2( e.x, 0. ) ) - H( vUv - vec2( e.x, 0. ) ), H( vUv + vec2( 0., e.y ) ) - H( vUv - vec2( 0., e.y ) ) ) / ( e * 2. ) * .011;
  float b = vn( vUv * vec2( 6., 3.5 ) + 13., 6. ) * .40 + vn( vUv * vec2( 23., 3. ) + 7., 23. ) * .10 + vn( vUv * vec2( 90., 4. ) + 3., 90. ) * .05 + fbmT( vUv * 7. + 5., 7. ) * .48;
  gl_FragColor = vec4( clamp( s * .5 + .5, 0., 1. ), b, cracks( vUv ) );
}`, { aniso: 8 });

// The gums round them, six metres of it, tileable: RG slope, B blood under the skin, A veins.
export const bakeGum = (r, size) => bake(r, size, size, /* glsl */`
float vein( vec2 uv, float P, float w ) { vec2 q = uv * P + ( vec2( fbmT( uv * P + 3., P ), fbmT( uv * P + 9., P ) ) - .5 ) * 1.7; float d = abs( vn( q, P ) - .5 ); return ( 1. - smoothstep( 0., w, d ) ) * smoothstep( .35, .65, vn( uv * P + 31., P ) ); }
float H( vec2 uv ) {
  vec2 w = vec2( fbmT( uv * 8. + 3., 8. ), fbmT( uv * 8. + 17., 8. ) ) - .5;
  return vn( uv * 5. + w * 1.4, 5. ) * 1.1 + vn( uv * 13. + w * 2., 13. ) * .22 + vn( uv * 47. + w * 4., 47. ) * .034 + vn( uv * 90. + w * 5., 90. ) * .014 + vein( uv, 5., .05 ) * .06;
}
void main() {
  vec2 e = vec2( 1. ) / uRes, s = vec2( H( vUv + vec2( e.x, 0. ) ) - H( vUv - vec2( e.x, 0. ) ), H( vUv + vec2( 0., e.y ) ) - H( vUv - vec2( 0., e.y ) ) ) / ( e * 2. ) * .034;
  gl_FragColor = vec4( clamp( s * .5 + .5, 0., 1. ), fbmT( vUv * 5. + 41., 5. ), max( vein( vUv, 5., .035 ), vein( vUv + .37, 11., .05 ) * .6 ) );
}`, { aniso: 8 });

// The card needs a second or more for some of these shaders. Asked for all at once it works on them side by side,
// and the real bakes find them ready.
export function prepareBakes(renderer) {
  early = [];
  bakeCreases(renderer, 4); bakeWeave(renderer, 4); bakeMoon(renderer, 4); bakeFeather(renderer); bakeEnamel(renderer, 4); bakeGum(renderer, 4);
  bakeStitch(renderer, document.createElement('canvas'), 4, 4, .1);
  const all = Promise.all(early);
  early = null;
  return all;
}
