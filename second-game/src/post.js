// Post processing: HDR scene -> bloom + moon shafts -> film grade -> screen.
// One full-screen triangle per pass, everything half-res or smaller except the last.
import * as THREE from 'three';

const MIPS = 5;
const MAX_SHOCKS = 4;

const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst, uThreshold, uKnee;
// one broken pixel must never spread: NaN fails the comparison and turns black
vec3 s(vec2 o){ vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb; return (c.r+c.g+c.b < 1e5) ? clamp(c, 0.0, 9.0) : vec3(0.0); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 karis(vec3 c){ return c / (1.0 + luma(c)); }
void main(){
  vec3 a=s(vec2(-2,2)), b=s(vec2(0,2)), c=s(vec2(2,2));
  vec3 d=s(vec2(-2,0)), e=s(vec2(0)),   f=s(vec2(2,0));
  vec3 g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
  vec3 j=s(vec2(-1,1)), k=s(vec2(1,1)), l=s(vec2(-1,-1)), m=s(vec2(1,-1));
  vec3 col;
  if (uFirst > 0.5) {
    // karis average keeps single hot pixels from flickering
    vec3 g0=(j+k+l+m)*0.25, g1=(a+b+d+e)*0.25, g2=(b+c+e+f)*0.25, g3=(d+e+g+h)*0.25, g4=(e+f+h+i)*0.25;
    float w0=0.5/(1.0+luma(g0)), w1=0.125/(1.0+luma(g1)), w2=0.125/(1.0+luma(g2)), w3=0.125/(1.0+luma(g3)), w4=0.125/(1.0+luma(g4));
    col = (g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);
    float br = max(col.r, max(col.g, col.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0*uKnee);
    soft = soft*soft/(4.0*uKnee + 1e-4);
    col *= max(soft, br - uThreshold)/max(br, 1e-4);
  } else {
    col = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const UP = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc, tBase; uniform vec2 uTexel; uniform float uSpread;
vec3 s(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main(){
  vec3 c = s(vec2(0))*4.0;
  c += (s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,1))+s(vec2(0,-1)))*2.0;
  c += s(vec2(-1,1))+s(vec2(1,1))+s(vec2(-1,-1))+s(vec2(1,-1));
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + c/16.0*uSpread, 1.0);
}`;

const SHAFTS = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uCenter; uniform float uStrength;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 d = (uCenter - vUv) * (0.85/20.0);
  vec2 p = vUv + d*hash(gl_FragCoord.xy);
  vec3 c = vec3(0.0); float w = 1.0, t = 0.0;
  for (int i=0;i<20;i++){ c += min(texture2D(tSrc, p).rgb, vec3(3.0))*w; t += w; w *= 0.94; p += d; }
  gl_FragColor = vec4(c/t*uStrength, 1.0);
}`;

const FINAL = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tBloom, tShafts;
uniform float uTime, uAspect, uBloom, uShafts, uCA, uRadial, uVig, uSat, uContrast, uExposure, uGrain, uHurt, uLow, uImpact, uFade, uCold, uDesatEdge;
uniform vec2 uRadialC;
uniform vec3 uFadeCol, uLift, uGain, uHurtCol;
uniform vec4 uFlash;
uniform vec4 uShock[${MAX_SHOCKS}];
uniform float uShockAmp[${MAX_SHOCKS}];
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 aces(vec3 v){
  const mat3 A = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  const mat3 B = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  v = A*v;
  vec3 a = v*(v+0.0245786)-0.000090537;
  vec3 b = v*(0.983729*v+0.4329510)+0.238081;
  return clamp(B*(a/b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, vec3(1e-5)), vec3(1.0/2.4))-0.055, step(vec3(0.0031308), c)); }
void main(){
  vec2 uv = vUv;
  vec2 fromC = (uv-0.5)*vec2(uAspect,1.0);
  float edge = dot(fromC, fromC);
  // glassy rings running over the picture
  for (int i=0;i<${MAX_SHOCKS};i++){
    if (uShockAmp[i] < 0.0005) continue;
    vec2 d = (uv-uShock[i].xy)*vec2(uAspect,1.0);
    float r = length(d), w = uShock[i].w;
    float x = (r-uShock[i].z)/w;
    float k = exp(-x*x*3.0)*sin(clamp(x,-1.5,1.5)*2.6)*uShockAmp[i];
    uv -= d/max(r,1e-3)*k/vec2(uAspect,1.0);
  }
  vec3 col;
  vec2 ca = (uv-0.5)*(uCA*(0.35+edge*2.0));
  if (uRadial > 0.002) {
    vec2 dir = (uRadialC-uv)*uRadial;
    float j = hash(gl_FragCoord.xy+fract(uTime)*61.0);
    col = vec3(0.0);
    for (int i=0;i<7;i++){
      float f = (float(i)+j)/7.0;
      vec2 p = uv+dir*f*0.22;
      col += vec3(texture2D(tScene,p+ca).r, texture2D(tScene,p).g, texture2D(tScene,p-ca).b);
    }
    col /= 7.0;
  } else if (uCA > 0.0004) {
    col = vec3(texture2D(tScene,uv+ca).r, texture2D(tScene,uv).g, texture2D(tScene,uv-ca).b);
  } else col = texture2D(tScene, uv).rgb;
  if (!(col.r+col.g+col.b < 1e5)) col = vec3(1.0);
  col += texture2D(tBloom, uv).rgb*uBloom;
  col += texture2D(tShafts, uv).rgb*uShafts;
  col += uFlash.rgb*uFlash.a;
  col *= uExposure;
  float vig = 1.0-smoothstep(0.18, 1.05, edge)*uVig;
  col *= vig;
  col = aces(col);
  float l = luma(col);
  // moonlit split tone: indigo shadows, milk highlights
  col = col*uGain + uLift*(1.0-l)*(1.0-l);
  float sat = uSat*(1.0-uDesatEdge*smoothstep(0.05,0.7,edge));
  col = mix(vec3(l), col, sat);
  col = mix(col, l*vec3(0.62,0.82,1.22), uCold);
  col = (col-0.5)*uContrast+0.5;
  // blood-rose rim: being hit, being nearly out of teeth
  float rim = smoothstep(0.16, 1.05, edge);
  col = mix(col, uHurtCol*(0.25+l), clamp(rim*uHurt, 0.0, 0.92));
  col = mix(col, uHurtCol*(0.12+l*0.7), rim*uLow);
  if (uImpact > 0.001) {
    // two-tone print of the frame for the biggest blows
    float t = smoothstep(0.30, 0.42, l);
    col = mix(col, mix(vec3(0.93,0.96,1.0), vec3(0.03,0.02,0.09), t), uImpact);
  }
  col = max(col, 0.0);
  col = mix(col, uFadeCol, uFade);
  col = toSRGB(col);
  float n = hash(gl_FragCoord.xy+vec2(fract(uTime*7.13)*311.0, fract(uTime*3.71)*173.0))-0.5;
  col += n*(uGrain*(1.0-l*0.6)+0.004);
  gl_FragColor = vec4(col, 1.0);
}`;

const FXAA = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uSharp;
float L(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
void main(){
  vec3 m = texture2D(tSrc, vUv).rgb;
  vec3 n = texture2D(tSrc, vUv+vec2(0,uTexel.y)).rgb, s = texture2D(tSrc, vUv-vec2(0,uTexel.y)).rgb;
  vec3 e = texture2D(tSrc, vUv+vec2(uTexel.x,0)).rgb, w = texture2D(tSrc, vUv-vec2(uTexel.x,0)).rgb;
  float lm=L(m), nw=L(texture2D(tSrc,vUv+vec2(-uTexel.x,uTexel.y)).rgb), ne=L(texture2D(tSrc,vUv+uTexel).rgb);
  float sw=L(texture2D(tSrc,vUv-uTexel).rgb), se=L(texture2D(tSrc,vUv+vec2(uTexel.x,-uTexel.y)).rgb);
  float mn=min(lm,min(min(nw,ne),min(sw,se))), mx=max(lm,max(max(nw,ne),max(sw,se)));
  if (mx-mn < max(0.035, mx*0.11)) {
    vec3 sh = m + (m*4.0-n-s-e-w)*uSharp;     // a little crispness where nothing is jagged
    gl_FragColor = vec4(clamp(sh, 0.0, 1.0), 1.0); return;
  }
  vec2 dir = vec2(-((nw+ne)-(sw+se)), ((nw+sw)-(ne+se)));
  float red = max((nw+ne+sw+se)*0.03125, 0.0078125);
  dir = clamp(dir/(min(abs(dir.x),abs(dir.y))+red), -8.0, 8.0)*uTexel;
  vec3 a = 0.5*(texture2D(tSrc,vUv+dir*(1.0/3.0-0.5)).rgb+texture2D(tSrc,vUv+dir*(2.0/3.0-0.5)).rgb);
  vec3 b = a*0.5+0.25*(texture2D(tSrc,vUv-dir*0.5).rgb+texture2D(tSrc,vUv+dir*0.5).rgb);
  float lb = L(b);
  gl_FragColor = vec4((lb<mn||lb>mx)?a:b, 1.0);
}`;

// scale of the 3D picture, multisampling, moon shafts
const LEVELS = [
  { scale: 1.00, msaa: 4, shafts: 1 },
  { scale: 1.00, msaa: 0, shafts: 1 },
  { scale: 0.85, msaa: 0, shafts: 1 },
  { scale: 0.72, msaa: 0, shafts: 0 },
  { scale: 0.58, msaa: 0, shafts: 0 },
];
const NAMED = { high: 0, ultra: 0, medium: 1, low: 3 };

// where 'auto' begins: the graphics inside a processor gets a lighter picture from the first frame on
function firstLevel(renderer) {
  try {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
    if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return 4;
    if (/intel(?!.*arc)|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|mali|adreno|powervr/i.test(name)) return 2;
    if (/apple m\d/i.test(name)) return 1;
  } catch { /* no name, no guess */ }
  return 0;
}

export function createPost(G) {
  const renderer = G.renderer;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const quad = new THREE.Mesh(tri);
  quad.frustumCulled = false;
  const qScene = new THREE.Scene();
  qScene.add(quad);
  const qCam = new THREE.Camera();
  const mat = (frag, uniforms) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });

  const down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uThreshold: { value: 0.95 }, uKnee: { value: 0.45 } });
  const up = mat(UP, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 0.9 } });
  const shafts = mat(SHAFTS, { tSrc: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 1) }, uStrength: { value: 1 } });
  const shockV = [], shockA = [];
  for (let i = 0; i < MAX_SHOCKS; i++) { shockV.push(new THREE.Vector4(0, 0, 0, 0.05)); shockA.push(0); }
  const final = mat(FINAL, {
    tScene: { value: null }, tBloom: { value: null }, tShafts: { value: null },
    uTime: { value: 0 }, uAspect: { value: 1.78 }, uBloom: { value: 0.55 }, uShafts: { value: 0 },
    uCA: { value: 0 }, uRadial: { value: 0 }, uRadialC: { value: new THREE.Vector2(0.5, 0.5) },
    uVig: { value: 0.55 }, uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uExposure: { value: 1.0 }, uGrain: { value: 0.032 },
    uHurt: { value: 0 }, uLow: { value: 0 }, uImpact: { value: 0 }, uFade: { value: 0 }, uFadeCol: { value: new THREE.Color(0, 0, 0) },
    uCold: { value: 0 }, uDesatEdge: { value: 0.12 },
    uLift: { value: new THREE.Vector3(0.010, 0.006, 0.032) }, uGain: { value: new THREE.Vector3(1.02, 1.0, 1.0) },
    uHurtCol: { value: new THREE.Vector3(0.62, 0.05, 0.16) },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uShock: { value: shockV }, uShockAmp: { value: shockA },
  });
  const fxaa = mat(FXAA, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uSharp: { value: 0.06 } });
  const F = final.uniforms;

  let W = 0, H = 0, level = 0, auto = true, rtScene = null, rtFinal = null, rtShaft = null;
  const rtMip = [], rtUp = [];

  function target(w, h, opts = {}) {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...opts,
    });
    return rt;
  }
  function dispose() {
    for (const r of [rtScene, rtFinal, rtShaft, ...rtMip, ...rtUp]) r?.dispose();
    rtMip.length = rtUp.length = 0;
  }
  function build() {
    if (!W) return;
    dispose();
    const L = LEVELS[level];
    const w = Math.round(W * L.scale), h = Math.round(H * L.scale);
    rtScene = target(w, h, { depthBuffer: true, samples: L.msaa });
    rtFinal = target(w, h, { type: THREE.UnsignedByteType });
    let mw = w >> 1, mh = h >> 1;
    for (let i = 0; i < MIPS; i++) {
      rtMip.push(target(mw, mh));
      if (i < MIPS - 1) rtUp.push(target(mw, mh));
      mw >>= 1; mh >>= 1;
    }
    rtShaft = target(w >> 2, h >> 2);
    F.uAspect.value = W / H;
    G.emit?.('post:level', { level, scale: L.scale });
  }
  function setSize(w, h) {
    const pr = Math.min(renderer.getPixelRatio(), 1.5);
    const nw = Math.round(w * pr), nh = Math.round(h * pr);
    if (nw === W && nh === H) return;
    W = nw; H = nh;
    build();
  }
  function setLevel(n) {
    n = Math.max(0, Math.min(LEVELS.length - 1, n));
    if (n === level && rtScene) return;
    level = n; build();
  }
  // 'auto' | 'high' | 'medium' | 'low'
  function setQuality(q) {
    if (q in NAMED) { auto = false; setLevel(NAMED[q]); } else auto = true;
  }

  function pass(m, rt) {
    quad.material = m;
    renderer.setRenderTarget(rt);
    renderer.render(qScene, qCam);
  }

  // --- feelings -------------------------------------------------------------
  const st = { hurt: 0, ca: 0, radial: 0, impact: 0, flash: 0, bloom: 0, cold: 0, exposure: 0 };
  const flashCol = new THREE.Color(1, 1, 1);
  const mood = { sat: 1.08, vig: 0.55, exposure: 1, bloom: 0.55, cold: 0, contrast: 1.06, low: 0, shafts: 0.5 };
  const target0 = { ...mood };
  const shocks = [];
  const v = new THREE.Vector3();

  function toScreen(pos, out) {
    v.copy(pos).project(G.camera);
    out.x = v.x * 0.5 + 0.5; out.y = v.y * 0.5 + 0.5;
    return v.z < 1 && v.z > -1;
  }
  // a ring that bends the picture, from a point in the world
  function shock(pos, { amp = 0.035, speed = 1.1, width = 0.09, life = 0.6 } = {}) {
    const s = { x: 0.5, y: 0.5, amp, speed, width, life, t: 0 };
    if (!toScreen(pos, s)) return;
    if (shocks.length >= MAX_SHOCKS) shocks.shift();
    shocks.push(s);
  }
  function flash(color = 0xffffff, amount = 0.5) {
    flashCol.set(color); st.flash = Math.max(st.flash, amount);
  }
  function pulse(kind, amount = 1) {
    switch (kind) {
      case 'hit': st.hurt = Math.max(st.hurt, 0.55 * amount + 0.2); st.ca = Math.max(st.ca, 0.022 * amount); break;
      case 'block': st.ca = Math.max(st.ca, 0.008 * amount); break;
      case 'parry': st.ca = Math.max(st.ca, 0.016 * amount); st.radial = Math.max(st.radial, 0.36 * amount); st.bloom = Math.max(st.bloom, 0.12 * amount); break;
      case 'dodge': st.cold = Math.max(st.cold, 0.75 * amount); st.ca = Math.max(st.ca, 0.010 * amount); break;
      case 'crit': st.impact = Math.max(st.impact, amount); st.radial = Math.max(st.radial, 0.55 * amount); st.ca = Math.max(st.ca, 0.016 * amount); break;
      case 'slam': st.ca = Math.max(st.ca, 0.012 * amount); break;
      case 'phase': st.bloom = Math.max(st.bloom, 0.6 * amount); st.radial = Math.max(st.radial, 1.0 * amount); st.ca = Math.max(st.ca, 0.03 * amount); break;
    }
  }
  function setMood(m) { Object.assign(target0, m); }

  let fade = 0, fadeTo = 0, fadeRate = 0;
  function fadeOut(sec = 1, color = 0x000000) { F.uFadeCol.value.set(color); fadeTo = 1; fadeRate = sec > 0 ? 1 / sec : 1e9; }
  function fadeIn(sec = 1) { fadeTo = 0; fadeRate = sec > 0 ? 1 / sec : 1e9; }

  G.on?.('player:hit', (e) => { pulse('hit', Math.min(1, 0.45 + 0.12 * (e?.dmg ?? e?.teeth ?? 2))); });
  G.on?.('player:parry', (e) => { pulse('parry'); if (e?.pos) shock(e.pos, { amp: 0.045, speed: 1.6, width: 0.07, life: 0.45 }); });
  G.on?.('player:perfectDodge', () => pulse('dodge'));
  G.on?.('player:dodge', (e) => { if (e?.perfect) pulse('dodge'); });
  G.on?.('boss:slam', (e) => { pulse('slam', e?.heavy ? 1.4 : 0.8); if (e?.pos) shock(e.pos, { amp: e.heavy ? 0.05 : 0.026, speed: 1.0, width: 0.12, life: 0.7 }); });
  G.on?.('boss:hit', (e) => { if (e?.crit || e?.kind === 'silver' || e?.kind === 'riposte') { pulse('crit', 1); if (e.pos) shock(e.pos, { amp: 0.06, speed: 1.8, width: 0.1, life: 0.6 }); } });
  G.on?.('boss:phase', (e) => { if ((e?.phase ?? 2) > 1) { pulse('phase'); if (G.boss?.pos) shock(v.copy(G.boss.pos).setY(2.5).clone(), { amp: 0.09, speed: 0.9, width: 0.2, life: 1.1 }); } });
  G.on?.('boss:scream', (e) => { if (e?.pos) { shock(e.pos, { amp: 0.05, speed: 1.0, width: 0.16, life: 0.9 }); st.radial = Math.max(st.radial, 0.5); } });

  // --- keep it smooth on slow machines ----------------------------------------
  let acc = 0, n = 0, last = 0, good = 0, cap = 0, wait = 3, retries = 2;
  G.on?.('state', () => { wait = Math.max(wait, 2.5); acc = 0; n = 0; });
  function watch(now) {
    const ms = now - last; last = now;
    if (!auto || ms <= 0 || ms > 250 || document.hidden) return;
    if (wait > 0) { wait -= ms / 1000; return; }
    acc += ms; n++;
    if (n < 40) return;
    const avg = acc / n; acc = 0; n = 0;
    if (avg > 20.5 && level < LEVELS.length - 1) { cap = Math.max(cap, level + 1); setLevel(level + (avg > 34 ? 2 : 1)); wait = 1; good = 0; }
    else if (avg < 17.6 && level > 0) {
      // one hiccup should not cost the good picture for ever: after half a calm minute it gets another chance
      if (++good > (level > cap ? 12 : 45) && (level > cap || retries-- > 0)) { cap = Math.min(cap, level - 1); setLevel(level - 1); wait = 1; good = 0; }
    } else good = 0;
  }

  const decay = (x, dt, rate) => (x < 0.0005 ? 0 : x * Math.exp(-dt * rate));

  function render(dt = 0.016) {
    const now = performance.now();
    watch(now);
    const sz = renderer.getSize(size2);
    setSize(sz.x, sz.y);
    const raw = Math.min(G.rawDt ?? dt, 0.05);

    st.hurt = decay(st.hurt, raw, 4.2); st.ca = decay(st.ca, raw, 6.5); st.radial = decay(st.radial, raw, 7);
    st.flash = decay(st.flash, raw, 9); st.bloom = decay(st.bloom, raw, 4); st.cold = decay(st.cold, raw, 2.6);
    st.impact = st.impact > 0 ? Math.max(0, st.impact - raw * 9) : 0;
    const k = 1 - Math.exp(-raw * 2.5);
    for (const key in mood) mood[key] += (target0[key] - mood[key]) * k;

    // nearly toothless: the edges of the world close in with the heartbeat
    const p = G.player;
    let low = 0;
    if (p && G.state === 'fight' && p.alive !== false) {
      const f = (p.teeth ?? 20) / (p.maxTeeth ?? 20);
      if (f <= 0.3) low = (1 - f / 0.3) * 0.5 + 0.35;
    }
    mood.low += (low - mood.low) * k;

    F.uTime.value = (now * 0.001) % 1000;
    F.uHurt.value = st.hurt;
    F.uLow.value = mood.low * (0.72 + 0.28 * Math.sin(now * 0.0072));
    F.uCA.value = st.ca + mood.low * 0.0022 + 0.0009;
    F.uRadial.value = st.radial;
    F.uImpact.value = st.impact > 0.35 ? 1 : st.impact / 0.35;
    F.uFlash.value.set(flashCol.r, flashCol.g, flashCol.b, st.flash);
    F.uBloom.value = mood.bloom + st.bloom;
    F.uSat.value = mood.sat * (1 - mood.low * 0.25);
    F.uCold.value = Math.max(mood.cold, st.cold);
    F.uVig.value = mood.vig + mood.low * 0.25;
    F.uExposure.value = mood.exposure;
    F.uContrast.value = mood.contrast;
    if (fade !== fadeTo) fade = fade < fadeTo ? Math.min(fadeTo, fade + raw * fadeRate) : Math.max(fadeTo, fade - raw * fadeRate);
    F.uFade.value = fade;

    for (let i = shocks.length - 1; i >= 0; i--) { shocks[i].t += raw; if (shocks[i].t > shocks[i].life) shocks.splice(i, 1); }
    for (let i = 0; i < MAX_SHOCKS; i++) {
      const s = shocks[i];
      if (!s) { shockA[i] = 0; continue; }
      const f = s.t / s.life;
      shockV[i].set(s.x, s.y, s.t * s.speed * (1.35 - 0.35 * f), s.width * (0.6 + f));
      shockA[i] = s.amp * (1 - f) * (1 - f);
    }

    renderer.info.reset();
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(G.scene, G.camera);

    // bloom
    const ac = renderer.autoClear; renderer.autoClear = false;
    let src = rtScene;
    for (let i = 0; i < MIPS; i++) {
      down.uniforms.tSrc.value = src.texture;
      down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      pass(down, rtMip[i]);
      src = rtMip[i];
    }
    for (let i = MIPS - 2; i >= 0; i--) {
      up.uniforms.tSrc.value = src.texture;
      up.uniforms.tBase.value = rtMip[i].texture;
      up.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      pass(up, rtUp[i]);
      src = rtUp[i];
    }

    // moon shafts
    let sh = 0;
    if (LEVELS[level].shafts && mood.shafts > 0.01) {
      const dir = G.moonDir ?? G.arena?.moonDir ?? MOON;
      v.copy(dir).multiplyScalar(200).add(G.camera.position).project(G.camera);
      const inFront = v.z < 1;
      const off = Math.max(Math.abs(v.x), Math.abs(v.y));
      sh = inFront ? mood.shafts * (1 - THREE.MathUtils.smoothstep(off, 0.9, 2.2)) : 0;
      if (sh > 0.01) {
        shafts.uniforms.tSrc.value = rtMip[1].texture;
        shafts.uniforms.uCenter.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
        pass(shafts, rtShaft);
      }
    }
    F.uShafts.value = sh > 0.01 ? sh : 0;
    F.tScene.value = rtScene.texture; F.tBloom.value = src.texture; F.tShafts.value = rtShaft.texture;

    if (LEVELS[level].msaa) pass(final, null);
    else {
      pass(final, rtFinal);
      fxaa.uniforms.tSrc.value = rtFinal.texture;
      fxaa.uniforms.uTexel.value.set(1 / rtFinal.width, 1 / rtFinal.height);
      pass(fxaa, null);
    }
    renderer.autoClear = ac;
  }
  // called while loading: the driver can build the passes while the arena is still being sculpted
  function compile(like) {
    const was = renderer.getRenderTarget();
    // 'final' twice: straight to the canvas with MSAA, into a target for FXAA on the lower levels
    for (const [m, rt] of [[down, like], [up, like], [shafts, like], [final, null], [final, like], [fxaa, null]]) {
      quad.material = m;
      renderer.setRenderTarget(rt);
      renderer.compile(qScene, qCam);
    }
    renderer.setRenderTarget(was);
  }
  const size2 = new THREE.Vector2();
  const MOON = new THREE.Vector3(-0.35, 0.62, -0.70).normalize();

  function reset() {
    for (const k in st) st[k] = 0;
    shocks.length = 0;
    Object.assign(target0, { sat: 1.08, vig: 0.55, exposure: 1, bloom: 0.55, cold: 0, contrast: 1.06, shafts: 0.5 });
  }

  const forced = new URLSearchParams(location.search).get('q');
  if (forced) setQuality(forced);
  else if (G.settings?.quality) setQuality(G.settings.quality);
  if (auto) level = firstLevel(renderer);

  return {
    render, update() {}, reset, pulse, shock, flash, setMood, fadeOut, fadeIn, setQuality, setLevel, setSize, compile,
    get level() { return level; }, get auto() { return auto; }, uniforms: F,
  };
}
