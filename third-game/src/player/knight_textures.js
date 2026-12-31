// Surfaces of the knight, painted pixel by pixel at load.
import * as THREE from 'three';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// tileable value noise, 0..1
function noise(S, freq, oct, seed, gain = .5) {
  const out = new Float32Array(S * S), ix = new Int32Array(S), fx = new Float32Array(S); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++, freq *= 2, amp *= gain) {
    const R = rng(seed + o * 101), n = freq, g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = R();
    for (let x = 0; x < S; x++) { const f = x / S * n, i = Math.floor(f), t = f - i; ix[x] = i; fx[x] = t * t * (3 - 2 * t); }
    for (let y = 0, k = 0; y < S; y++) {
      const a = ix[y] * n, b = ((ix[y] + 1) % n) * n, t = fx[y];
      for (let x = 0; x < S; x++, k++) { const i = ix[x], j = (i + 1) % n, s = fx[x], p = g[a + i] + (g[a + j] - g[a + i]) * s, q = g[b + i] + (g[b + j] - g[b + i]) * s; out[k] += (p + (q - p) * t) * amp; }
    }
    sum += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
function finish(t, { srgb = false, wrap = true, aniso = 8 } = {}) {
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = aniso; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
const tex = (d, w, h, o) => finish(new THREE.DataTexture(d, w, h, THREE.RGBAFormat), o);
function normalMap(h, w, H, k, o) {
  const d = new Uint8Array(w * H * 4);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < w; x++, i += 4) {
    const nx = (h[y * w + (x + w - 1) % w] - h[y * w + (x + 1) % w]) * k, ny = (h[((y + H - 1) % H) * w + x] - h[((y + 1) % H) * w + x]) * k, l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    d[i] = (nx * l * .5 + .5) * 255; d[i + 1] = (ny * l * .5 + .5) * 255; d[i + 2] = (l * .5 + .5) * 255; d[i + 3] = 255;
  }
  return tex(d, w, H, o);
}
const grey = (f, S) => { const d = new Uint8Array(S * S * 4); for (let i = 0, j = 0; i < S * S; i++, j += 4) { const c = f(i); d[j] = c[0] * 255; d[j + 1] = c[1] * 255; d[j + 2] = c[2] * 255; d[j + 3] = 255; } return d; };

let plate;
export function plateTextures() {
  if (plate) return plate;
  const S = 512, big = noise(S, 4, 5, 11), fine = noise(S, 80, 2, 12), spots = noise(S, 7, 5, 13, .6), h = new Float32Array(S * S), R = rng(5);
  for (let k = 0; k < 130; k++) {                                                          // hammer marks
    const cx = R() * S, cy = R() * S, r = 16 + R() * 26, a = .5 + R() * .7;
    for (let y = Math.ceil(cy - r); y < cy + r; y++) for (let x = Math.ceil(cx - r); x < cx + r; x++) { const q = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r); if (q > 0) h[((y + S) % S) * S + ((x + S) % S)] -= a * q * q; }
  }
  const sc = new Float32Array(S * S);
  for (let k = 0; k < 330; k++) {                                                          // scratches
    let x = R() * S, y = R() * S; const a = R() < .6 ? R() * .5 - .25 + (R() < .5 ? 0 : 1.2) : R() * TAU, n = 12 + R() * R() * 150, s = .25 + R() * .75, b = (R() - .5) * .006; let q = a;
    for (let i = 0; i < n; i++, q += b) { x += Math.cos(q); y += Math.sin(q); const j = ((y + S * 9) % S | 0) * S + ((x + S * 9) % S | 0); sc[j] = Math.max(sc[j], s * Math.sin(Math.PI * i / n)); }
  }
  const grime = new Float32Array(S * S); for (let i = 0; i < S * S; i++) grime[i] = sstep(.47, .78, spots[i]);
  for (let i = 0; i < S * S; i++) h[i] = h[i] * 1.0 + big[i] * 1.6 + fine[i] * .10 * (1 + 2 * grime[i]) - sc[i] * .35;
  plate = {
    normal: normalMap(h, S, S, 1.5),
    rough: tex(grey((i) => { const r = clamp(.27 + .30 * big[i] + .34 * grime[i] + .10 * (fine[i] - .5) + .12 * sc[i], .16, .95); return [r, r, 1]; }, S), S, S),
    color: tex(grey((i) => { const g = grime[i], k = clamp(1.0 - .27 * g - .22 * (big[i] - .5) + .08 * sc[i], .25, 1); return [k, k * (1 - .07 * g), k * (1 - .15 * g)]; }, S), S, S, { srgb: true }),
  };
  return plate;
}

export function dimpleNormal() {
  const S = 128, h = new Float32Array(S * S), pit = (x, y) => { const d = Math.hypot(x, y) / .29; return d < 1 ? -(Math.sqrt(1 - d * d * .92)) : .22 * Math.exp(-(((d - 1) / .16) ** 2)); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + .5) / S, v = (y + .5) / S; let q = pit(u - .5, v - .5); for (const a of [0, 1]) for (const b of [0, 1]) q += pit(u - a, v - b); h[y * S + x] = q * 9;
  }
  return normalMap(h, S, S, 1.0);
}

// the pits are dark and dull, the ridges between them rubbed bright by every finger that wore it
export function dimpleMaps() {
  const S = 128, pit = (x, y) => clamp(1 - Math.hypot(x, y) / .30, 0, 1), q = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x + .5) / S, v = (y + .5) / S; let k = pit(u - .5, v - .5); for (const a of [0, 1]) for (const b of [0, 1]) k = Math.max(k, pit(u - a, v - b)); q[y * S + x] = sstep(0, .55, k); }
  return {
    map: tex(grey((i) => { const k = mix(1, .34, q[i]); return [k, k * .985, k * .97]; }, S), S, S, { srgb: true }),
    roughnessMap: tex(grey((i) => { const r = mix(.24, .46, q[i]); return [r, r, 1]; }, S), S, S),
  };
}

export function clothNormal() {
  const S = 256, big = noise(S, 5, 4, 31), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = x / S * 32, b = y / S * 32, w = (Math.floor(a) + Math.floor(b)) & 1; h[y * S + x] = (w ? Math.sin((a % 1) * Math.PI) : Math.sin((b % 1) * Math.PI)) * 1.1 + big[y * S + x] * 7; }
  return normalMap(h, S, S, .55);
}

export function mailTextures() {
  const S = 128, h = new Float32Array(S * S), c = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + .5) / S, v = (y + .5) / S; let q = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [.5, .5]]) { const e = Math.abs(Math.hypot(u - a, v - b) - .33) / .115; if (e < 1) q = Math.max(q, Math.sqrt(1 - e * e) * (.75 + .25 * Math.sin((Math.atan2(v - b, u - a)) * 2 + (a === .5 ? 0 : Math.PI)))); }
    h[y * S + x] = q * 7; c[y * S + x] = q;
  }
  return { normalMap: normalMap(h, S, S, .8), map: tex(grey((i) => { const k = .10 + .85 * sstep(.05, .6, c[i]); return [k, k, k]; }, S), S, S, { srgb: true }) };
}

export function flameTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), im = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const v = 1 - y / 127, u = (x - 31.5) / 32, w = .52 * Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), .55)) * (1 - v * .35) + .001, e = Math.exp(-((u / w) ** 2) * 2.2) * sstep(0, .06, v) * sstep(1, .7, v), i = (y * 64 + x) * 4;
    im.data[i] = 255 * clamp(e * 1.4, 0, 1); im.data[i + 1] = 255 * clamp(e * 1.15 - .05, 0, 1); im.data[i + 2] = 255 * clamp(e * 1.0 - .22 + .3 * sstep(.22, .05, v), 0, 1) * (e > .02 ? 1 : 0); im.data[i + 3] = 255 * e;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---- the quilt: patches of old clothes, a milk tooth sewn on as coat of arms, seams, darned moth holes, frayed hem
export function quiltTextures() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), R = rng(77);
  const reds = ['#7c1c20', '#8d2622', '#651522', '#741d2b'], rest = ['#a06d26', '#26335f', '#8a5a2c', '#54628a', '#51263f', '#ab9870', '#3c4a3a', '#1f2848'];
  const xs = [0], ys = [0]; while (xs[xs.length - 1] < S - 190) xs.push(xs[xs.length - 1] + 135 + R() * 65); xs.push(S); while (ys[ys.length - 1] < S - 170) ys.push(ys[ys.length - 1] + 115 + R() * 75); ys.push(S);
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => clamp(Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)), 0, 255); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  const star = (x, y, r, n = 5) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i & 1 ? r * .45 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.fill(); };
  const c1 = document.createElement('canvas'); c1.width = c1.height = S; const hg = c1.getContext('2d', { willReadFrequently: true });   // red: the stuffed tooth, green: thread, blue: shine
  let last = '';
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const x = xs[i], y = ys[j], w = xs[i + 1] - x, h = ys[j + 1] - y; let col; do col = R() < .55 ? reds[R() * reds.length | 0] : rest[R() * rest.length | 0]; while (col === last); last = col;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = shade(col, R() * .16 - .1); g.fillRect(x, y, w, h);
    const p = R() * 8 | 0, lt = shade(col, .22), dk = shade(col, -.32), dot = (a, b, r) => { g.beginPath(); g.arc(a, b, r, 0, TAU); g.fill(); };
    if (p === 1) { g.fillStyle = R() < .5 ? lt : dk; for (let k = 0; k < w; k += 20) { g.fillRect(x + k, y, 7, h); g.fillRect(x + k + 11, y, 2, h); } }
    if (p === 2) { g.fillStyle = lt; for (let a = 0, r = 0; a < h; a += 22, r++) for (let b = (r & 1) * 11; b < w; b += 22) dot(x + b, y + a, 4); }
    if (p === 3) { g.globalAlpha = .45; g.fillStyle = dk; for (let k = 0; k < w; k += 32) g.fillRect(x + k, y, 16, h); for (let k = 0; k < h; k += 32) g.fillRect(x, y + k, w, 16); }
    if (p === 4) { g.fillStyle = lt; for (let a = 16, r = 0; a < h + 20; a += 36, r++) for (let b = 14 + (r & 1) * 20; b < w + 20; b += 40) star(x + b, y + a, 9); }
    if (p === 5) { g.strokeStyle = dk; g.lineWidth = 4; for (let k = -h; k < w; k += 24) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k + h, y + h); g.stroke(); } }
    if (p === 6) for (const [c, a, o, q] of [[dk, .5, 0, 22], ['#d8b064', .5, 31, 3], [lt, .4, 40, 9]]) { g.globalAlpha = a; g.fillStyle = c; for (let k = o; k < w; k += 58) g.fillRect(x + k, y, q, h); for (let k = o; k < h; k += 58) g.fillRect(x, y + k, w, q); }
    if (p === 7) for (let a = 22, r = 0; a < h + 20; a += 40, r++) for (let b = 18 + (r & 1) * 24; b < w + 20; b += 48) { g.fillStyle = lt; for (let k = 0; k < 5; k++) dot(x + b + 7 * Math.cos(k * 1.257 + r), y + a + 7 * Math.sin(k * 1.257 + r), 4.6); g.fillStyle = '#c89a4a'; dot(x + b, y + a, 3.4); }
    g.restore();
    hg.fillStyle = `rgb(0,0,${p === 0 || R() < .22 ? 120 + R() * 50 | 0 : 20})`; hg.fillRect(x, y, w, h);      // some of the old clothes were silk
  }
  // seams and stitches: every stitch is a thread that lies on the cloth, with its own shadow
  const line = (x0, y0, x1, y1, col, w) => { g.lineCap = hg.lineCap = 'round'; g.strokeStyle = 'rgba(10,3,8,.6)'; g.lineWidth = w + 2; g.beginPath(); g.moveTo(x0 + 1, y0 + 2.5); g.lineTo(x1 + 1, y1 + 2.5); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); hg.strokeStyle = 'rgb(0,230,70)'; hg.lineWidth = w; hg.beginPath(); hg.moveTo(x0, y0); hg.lineTo(x1, y1); hg.stroke(); };
  const stitch = (x0, y0, x1, y1, off) => { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; for (let d = 4; d < L - 6; d += 21) { const j = (R() - .5) * 3; line(x0 + ux * d - uy * (off + j), y0 + uy * d + ux * (off + j), x0 + ux * (d + 12) - uy * (off - j), y0 + uy * (d + 12) + ux * (off - j), '#cdbb95', 3.6); } };
  const seam = (x0, y0, x1, y1) => { g.lineCap = 'butt'; g.strokeStyle = 'rgba(10,3,7,.8)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); stitch(x0, y0, x1, y1, 12); if (R() < .45) stitch(x0, y0, x1, y1, -12); };
  for (let i = 1; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) seam(xs[i], ys[j], xs[i], ys[j + 1]);
  for (let j = 1; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) seam(xs[i], ys[j], xs[i + 1], ys[j]);
  for (let i = 1; i < xs.length - 1; i++) for (let j = 1; j < ys.length - 1; j++) for (let k = 0; k < 5; k++) { const a = k * 1.257 + R(); line(xs[i], ys[j], xs[i] + 13 * Math.cos(a), ys[j] + 13 * Math.sin(a) + 3, '#a81c1e', 3.4); }  // tied off with red thread where four patches meet
  // darned hole
  for (let q = -30; q <= 30; q += 10) { line(S * .22 + q, S * .74 - 34 + R() * 8, S * .22 + q, S * .74 + 34 - R() * 8, '#b5a27c', 3); line(S * .22 - 34 + R() * 8, S * .74 + q, S * .22 + 34 - R() * 8, S * .74 + q, '#c4b189', 3); }
  // the coat of arms: a milk tooth of white felt, stuffed, sewn on with red thread
  const tooth = (s, g) => { g.save(); g.translate(S * .5, S * .455); g.scale(s * .86, s * .86); g.beginPath(); g.moveTo(-92, -70); g.bezierCurveTo(-96, -132, -34, -132, 0, -104); g.bezierCurveTo(34, -132, 96, -132, 92, -70); g.bezierCurveTo(90, -14, 70, 0, 66, 46); g.bezierCurveTo(62, 104, 36, 136, 24, 96); g.bezierCurveTo(16, 60, 14, 26, 0, 26); g.bezierCurveTo(-14, 26, -16, 60, -24, 96); g.bezierCurveTo(-36, 136, -62, 104, -66, 46); g.bezierCurveTo(-70, 0, -90, -14, -92, -70); g.closePath(); g.restore(); };
  g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 22; g.shadowOffsetY = 7; g.fillStyle = '#d6c9a9'; tooth(1.28, g); g.fill(); g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
  hg.fillStyle = 'rgb(255,0,40)'; tooth(1.28, hg); hg.fill(); hg.save(); hg.clip(); for (let w = 64; w > 1; w -= 3) { hg.strokeStyle = `rgb(${70 + 185 * Math.sqrt(1 - (1 - w / 66) ** 2) | 0},0,40)`; hg.lineWidth = w; hg.stroke(); } hg.restore();
  hg.strokeStyle = 'rgba(80,0,40,.55)'; hg.lineWidth = 13; tooth(1.14, hg); hg.stroke();
  for (const [q, w, c, h] of [[2.5, 8, 'rgba(50,20,16,.5)', 0], [0, 6.5, '#9c1c1e', 1]]) { g.lineCap = hg.lineCap = 'round'; g.save(); g.translate(0, q); g.strokeStyle = c; g.lineWidth = w; g.setLineDash([13, 13]); tooth(1.14, g); g.stroke(); g.restore(); if (h) { hg.strokeStyle = 'rgb(200,230,70)'; hg.lineWidth = w; hg.setLineDash([13, 13]); tooth(1.14, hg); hg.stroke(); hg.setLineDash([]); } }
  g.setLineDash([]); g.lineCap = hg.lineCap = 'butt';
  // bound edge and gold cord
  g.strokeStyle = '#4a0f18'; g.lineWidth = 52; g.strokeRect(0, 0, S, S); hg.strokeStyle = 'rgb(0,0,110)'; hg.lineWidth = 52; hg.strokeRect(0, 0, S, S);
  g.strokeStyle = '#5e431a'; g.lineWidth = 9; g.strokeRect(29, 29, S - 58, S - 58); g.strokeStyle = '#d9b066'; g.lineWidth = 6; g.setLineDash([9, 4]); g.strokeRect(29, 29, S - 58, S - 58); g.setLineDash([]);
  hg.strokeStyle = 'rgb(0,240,190)'; hg.lineWidth = 7; hg.setLineDash([9, 4]); hg.strokeRect(29, 29, S - 58, S - 58); hg.setLineDash([]);
  // Height and age in one go. Every patch is a stuffed cushion, drawn in at each stitch; the hollows are darker, dirt gathers toward the hem.
  const im = g.getImageData(0, 0, S, S), d = im.data, hd = hg.getImageData(0, 0, S, S).data, age = noise(S, 6, 6, 79, .55), ht = new Float32Array(S * S), sl = new Float32Array(S), rip = new Float32Array(S * 4);
  const near = (a) => { const e = new Float32Array(S), f = new Float32Array(S), n = new Uint8Array(S); for (let i = 0; i < S; i++) { let q = 0; while (a[q + 1] <= i) q++; n[i] = q; e[i] = Math.min(i - a[q], a[q + 1] - i); f[i] = Math.exp(-e[i] / 26); } return [e, f, n]; };
  const [ex, fx, nx] = near(xs), [ey, fy, ny] = near(ys);
  for (let i = 0; i < S; i++) sl[i] = (R() - .5) * .16; for (let i = 0; i < S * 4; i++) rip[i] = Math.sin(i * .299 + 1.4 * Math.sin(i * .037)) * (.65 + .35 * Math.sin(i * .071));
  for (let y = 0, i = 0, n = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4, n++) {
    const a = age[n], arms = hd[i], thr = hd[i + 1] / 255, rim = Math.min(x, y, S - 1 - x, S - 1 - y);
    let puff = Math.sqrt(sstep(-3, 58, Math.min(ex[x], ey[y]))), pk = rip[y + nx[x] * 90] * fx[x] + rip[x + ny[y] * 90] * fy[y], lit = (.5 + .56 * puff) * (1 + .15 * pk), hh = 17 * puff + 2.6 * pk;
    if (arms > 40) { puff = arms / 255; hh = 12 + 20 * puff; lit = .66 + .38 * puff; }
    if (rim < 26) { puff = Math.sin(Math.PI * (rim + 3) / 30); hh = 12 * puff + 1.2 * rip[x + y]; lit = .55 + .55 * puff; }
    const wv = ((x >> 1) ^ (y >> 1)) & 1, th = 1 + sl[(x + ny[y] * 131) & 1023] + sl[(y + nx[x] * 77) & 1023] + (wv ? .035 : -.045);
    ht[n] = hh + a * 13 + wv * .35 + thr * 3.2;
    const dirt = sstep(.62, 1.05, y / S + (a - .5) * .5) * .55, l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11, sat = .05 + .2 * sstep(.45, .75, a), k = (.78 + .5 * a) * mix(lit * th, 1, thr * .85);
    for (let q = 0; q < 3; q++) d[i + q] = clamp(mix(mix(d[i + q], l, sat) * k, [30, 24, 26][q], dirt), 0, 255);
  }
  const fray = (x) => 26 + 20 * Math.sin(x * .021 + 1) * Math.sin(x * .0083) + 46 * Math.max(0, Math.sin(x * .0127 + 2.2)) ** 9 + 60 * Math.max(0, Math.sin(x * .0311 + .4)) ** 22 + 6 * Math.sin(x * .33) + 5 * Math.sin(x * .71);
  for (let x = 0; x < S; x++) {
    const cut = S - Math.max(4, fray(x));
    for (let y = cut - 20 | 0; y < cut; y++) { const i = (y * S + x) * 4, q = sstep(cut - 5 - 15 * age[(x * 9 & 1023) * S + y], cut, y) * .8, v = .7 + .5 * (((x * 73) ^ (y * 151)) & 31) / 31; d[i] = mix(d[i], 128 * v, q); d[i + 1] = mix(d[i + 1], 114 * v, q); d[i + 2] = mix(d[i + 2], 96 * v, q); }   // wadding
    for (let y = cut | 0; y < S; y++) d[(y * S + x) * 4 + 3] = (x % 23 < 2 && y < cut + 24 * ((x * 7) % 5) / 4) ? 255 : 0;
  }
  for (const [hx, hy, r] of [[.80, .845, 13], [.775, .87, 7], [.13, .60, 7]]) for (let y = -r - 5; y <= r + 5; y++) for (let x = -r - 5; x <= r + 5; x++) { const q = Math.hypot(x, y * .8) + 3 * Math.sin(Math.atan2(y, x) * 5 + hx * 40), i = ((hy * S + y | 0) * S + (hx * S + x | 0)) * 4; if (q < r) d[i + 3] = 0; else if (q < r + 4) { d[i] *= .4; d[i + 1] *= .35; d[i + 2] *= .35; } }
  g.putImageData(im, 0, 0);
  const map = finish(new THREE.CanvasTexture(c), { srgb: true, wrap: false }), normal = normalMap(ht, S, S, .62, { wrap: false }), nd = normal.image.data;
  for (let i = 0; i < nd.length; i += 4) nd[i + 3] = hd[i + 2];                              // alpha: how much it shines (silk, thread, gold)
  const puff = (u, v) => { const x = clamp(u * S | 0, 0, S - 1), y = clamp(v * S | 0, 0, S - 1); return hd[(y * S + x) * 4] > 40 ? 1 : Math.sqrt(sstep(0, 58, Math.min(ex[x], ey[y]))); };
  // where the coat of arms is (120 x 165 pixels to each side of its middle), so that it can go bad with his own teeth
  const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g2 = c2.getContext('2d'), kx = 64 / 120, ky = 64 / 165;
  g2.fillRect(0, 0, 128, 128); g2.setTransform(kx, 0, 0, ky, 64 - S * .5 * kx, 64 - S * .455 * ky); g2.fillStyle = '#fff'; tooth(1.25, g2); g2.fill();
  return { map, normal, puff, arms: finish(new THREE.CanvasTexture(c2), { wrap: false }) };
}
