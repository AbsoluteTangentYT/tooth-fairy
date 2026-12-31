// Every surface pattern the Tooth Fairy wears, painted at load time.
import * as THREE from 'three';
import { mulberry } from '../../core/math.js';
import { EYE, faceZ } from './head.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function finish(tex, { srgb = true, wrapS = THREE.RepeatWrapping, wrapT = THREE.RepeatWrapping, aniso = 4 } = {}) {
  tex.wrapS = wrapS; tex.wrapT = wrapT;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Tileable utility map. R: distance to big crack lines, G: fine craquelure, B: soft noise, A: random value per big cell.
export function crackMap(size = 512, seed = 7) {
  const rnd = mulberry(seed);
  const cells = (n) => Array.from({ length: n * n }, () => [rnd() * 0.9 + 0.05, rnd() * 0.9 + 0.05, rnd()]);
  const big = 7, fine = 26, A = cells(big), B = cells(fine);
  const g = 16, lat = [g, g * 2, g * 4].map((n) => ({ n, v: Float32Array.from({ length: n * n }, () => rnd()) }));
  const noise = (x, y) => {
    let s = 0, amp = 0.55;
    for (const { n, v } of lat) {
      const fx = x * n, fy = y * n, x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const at = (i, j) => v[((j % n + n) % n) * n + ((i % n + n) % n)];
      s += amp * ((at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty);
      amp *= 0.5;
    }
    return s / 0.9625;
  };
  const edge = (pts, n, x, y) => {
    const fx = x * n, fy = y * n, cx = Math.floor(fx), cy = Math.floor(fy);
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = pts[(((cy + j) % n + n) % n) * n + (((cx + i) % n + n) % n)];
      const d = Math.hypot(cx + i + p[0] - fx, cy + j + p[1] - fy);
      if (d < d1) { d2 = d1; d1 = d; id = p[2]; } else if (d < d2) d2 = d;
    }
    return [d2 - d1, id];
  };
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, n = noise(u, v);
    const wx = u + (noise(u + 0.37, v + 0.11) - 0.5) * 0.1, wy = v + (n - 0.5) * 0.1;
    const [e, id] = edge(A, big, wx, wy), [f] = edge(B, fine, u + (n - 0.5) * 0.03, v);
    const k = (y * size + x) * 4;
    px[k] = Math.min(255, e * 3.2 * 255); px[k + 1] = Math.min(255, f * 3 * 255); px[k + 2] = n * 255; px[k + 3] = id * 255;
  }
  return finish(new THREE.DataTexture(px, size, size, THREE.RGBAFormat), { srgb: false });
}

function molarPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x - 0.42 * s, y - 0.35 * s);
  g.bezierCurveTo(x - 0.4 * s, y - 0.62 * s, x - 0.12 * s, y - 0.56 * s, x, y - 0.42 * s);
  g.bezierCurveTo(x + 0.12 * s, y - 0.56 * s, x + 0.4 * s, y - 0.62 * s, x + 0.42 * s, y - 0.35 * s);
  g.bezierCurveTo(x + 0.48 * s, y - 0.02 * s, x + 0.32 * s, y + 0.1 * s, x + 0.3 * s, y + 0.52 * s);
  g.bezierCurveTo(x + 0.24 * s, y + 0.72 * s, x + 0.12 * s, y + 0.5 * s, x + 0.08 * s, y + 0.2 * s);
  g.bezierCurveTo(x + 0.04 * s, y + 0.08 * s, x - 0.04 * s, y + 0.08 * s, x - 0.08 * s, y + 0.2 * s);
  g.bezierCurveTo(x - 0.12 * s, y + 0.5 * s, x - 0.24 * s, y + 0.72 * s, x - 0.3 * s, y + 0.52 * s);
  g.bezierCurveTo(x - 0.32 * s, y + 0.1 * s, x - 0.48 * s, y - 0.02 * s, x - 0.42 * s, y - 0.35 * s);
  g.closePath();
}

// What the silversmith cut into her blade and rings: vines and little teeth. White = the face of the metal, dark = cut away.
export function engraveMap(size = 512) {
  const [c, g] = canvas(size, size), S = size / 512;
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#161616';
  const every = (fn) => { for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { g.save(); g.scale(S, S); g.translate(dx, dy); fn(); g.restore(); } };
  for (const x of [128, 384]) every(() => {
    const at = (y) => x + Math.sin((y / 256) * Math.PI * 2 + x) * 46;
    g.lineWidth = 13; g.beginPath(); for (let y = 0; y <= 512; y += 8) g.lineTo(at(y), y); g.stroke();
    for (let i = 0; i < 8; i++) { // tendrils that roll up, a leaf in the crook of each
      const y = i * 64 + 32, d = i % 2 ? 1 : -1, x0 = at(y);
      g.lineWidth = 8; g.beginPath();
      for (let t = 0; t <= 1; t += 0.04) { const a = t * 7.6, r = 34 * (1 - t * 0.8); g.lineTo(x0 + d * (36 - Math.cos(a) * r), y - Math.sin(a) * r); }
      g.stroke();
      g.beginPath(); g.ellipse(x0 - d * 26, y + 8, 24, 9, d * 0.6, 0, 7); g.fill();
    }
  });
  for (const [x, y] of [[0, 64], [256, 192], [0, 320], [256, 448]]) every(() => { molarPath(g, x, y, 34); g.fill(); });
  return finish(new THREE.CanvasTexture(c), { srgb: false, aniso: 8 });
}

function flower(g, x, y, r, petals, rot = 0) {
  for (let i = 0; i < petals; i++) {
    const a = rot + (i / petals) * Math.PI * 2;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.24, a, 0, Math.PI * 2);
    g.stroke();
  }
  g.beginPath(); g.arc(x, y, r * 0.16, 0, Math.PI * 2); g.fill();
}

function vine(g, x0, y0, x1, y1, amp, turns, leaf) {
  const n = 60, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n, o = Math.sin(t * Math.PI * 2 * turns) * amp;
    g.lineTo(x0 + dx * t + nx * o, y0 + dy * t + ny * o);
  }
  g.stroke();
  for (let i = 0; i < turns * 4; i++) {
    const t = (i + 0.5) / (turns * 4), o = Math.sin(t * Math.PI * 2 * turns) * amp, s = i % 2 ? 1 : -1;
    const x = x0 + dx * t + nx * (o + s * leaf), y = y0 + dy * t + ny * (o + s * leaf);
    g.beginPath(); g.ellipse(x, y, leaf * 0.9, leaf * 0.36, Math.atan2(dy, dx) + s * 0.9, 0, Math.PI * 2); g.fill();
  }
}

// Lace and embroidery for the gown: v = 0 at the hem, 1 at the waist, repeats around. R: thread (how proud it lies),
// G: ground (net or cloth), B: cloth (scalloped hem). Painted in three colours that add up, so nothing is read back.
export function gownLace(W = 1024, H = 2048) {
  const [c, g] = canvas(W, H), rnd = mulberry(33);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  const n = 4, w = W / n, hem = H * 0.985, dip = w * 0.34; // scallops hang this deep
  const wrap = (x, r, fn) => { fn(x); if (x < r) fn(x + W); if (x > W - r) fn(x - W); };
  // silhouette
  g.fillStyle = '#00f'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, hem - dip);
  for (let i = 0; i < n; i++) g.quadraticCurveTo((i + 0.5) * w, hem + dip * 0.95, (i + 1) * w, hem - dip);
  g.lineTo(W, 0); g.fill();
  // ground: closed cloth above, hexagon net in the lace border, closing upwards
  const border = hem - w * 1.75, q = 16;
  g.fillStyle = '#0f0'; g.fillRect(0, 0, W, border);
  g.strokeStyle = '#0c0'; g.lineWidth = 2.4; g.beginPath();
  for (let y = border, row = 0; y < H; y += q * 0.866, row++) for (let x = (row % 2) * q / 2; x < W + q; x += q) { g.moveTo(x, y); g.lineTo(x - q / 2, y + q * 0.3); g.moveTo(x, y); g.lineTo(x + q / 2, y + q * 0.3); g.moveTo(x, y); g.lineTo(x, y - q * 0.56); }
  g.stroke();
  // thread, drawn on a canvas of its own so that crossings do not burn out
  const [tc, t] = canvas(W, H);
  t.lineCap = t.lineJoin = 'round';
  const red = (k) => `rgb(${Math.round(k * 255)},0,0)`;
  const leaf = (x, y, a, l, fat = 0.36) => { // satin stitch: two halves catch the light differently
    t.save(); t.translate(x, y); t.rotate(a);
    for (const s of [1, -1]) {
      t.fillStyle = red(s > 0 ? 0.95 : 0.62); t.beginPath(); t.moveTo(0, 0);
      t.quadraticCurveTo(l * 0.45, s * l * fat, l, 0); t.closePath(); t.fill();
    }
    t.strokeStyle = red(0.2); t.lineWidth = 1.4; t.beginPath(); t.moveTo(l * 0.1, 0); t.lineTo(l * 0.9, 0); t.stroke();
    t.restore();
  };
  const bloom = (x, y, r, petals, rot) => {
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < petals; i++) leaf(x, y, rot + ((i + ring * 0.5) / petals) * Math.PI * 2, r * (1 - ring * 0.4), 0.34);
    t.fillStyle = red(0.25); t.beginPath(); t.arc(x, y, r * 0.2, 0, 7); t.fill();
    t.fillStyle = red(1); for (let i = 0; i < 6; i++) { t.beginPath(); t.arc(x + Math.cos(i * 1.047) * r * 0.12, y + Math.sin(i * 1.047) * r * 0.12, r * 0.05, 0, 7); t.fill(); }
  };
  const curl = (x, y, a, l, bend, thick, depth = 0) => { // a stem that rolls up, with leaves on its outer side
    let px = x, py = y, dir = a;
    const N = 34;
    for (let i = 0; i < N; i++) {
      const k = i / N, s = (l / N) * (1 - k * 0.45);
      dir += bend * (0.02 + 0.2 * k * k);
      const nx = px + Math.cos(dir) * s, ny = py + Math.sin(dir) * s;
      t.strokeStyle = red(0.9); t.lineWidth = Math.max(2, thick * (1 - k * 0.65));
      t.beginPath(); t.moveTo(px, py); t.lineTo(nx, ny); t.stroke();
      px = nx; py = ny;
      if (i % 5 === 2 && k < 0.75) leaf(px, py, dir - Math.sign(bend) * 0.85, l * 0.17 * (1 - k * 0.5));
      if (depth < 1 && i === 13) curl(px, py, dir - Math.sign(bend) * 0.5, l * 0.52, -bend, thick * 0.7, depth + 1);
    }
    t.fillStyle = red(1); t.beginPath(); t.arc(px, py, thick * 1.1, 0, 7); t.fill();
  };
  // hem: corded scallops with picots, a tooth in a fan of petals in each
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * w, y = hem - w * 0.62;
    for (const [o, l, k] of [[7, 9, 1], [26, 4, 0.8], [38, 3, 0.6]]) {
      t.strokeStyle = red(k); t.lineWidth = l; t.beginPath(); t.moveTo(x - w / 2, hem - dip - o); t.quadraticCurveTo(x, hem + dip * 0.95 - o * 1.15, x + w / 2, hem - dip - o); t.stroke();
    }
    for (let k = 1; k < 12; k++) { // beads between the cords
      const u = k / 12; t.fillStyle = red(1); t.beginPath(); t.arc(x - w / 2 + w * u, hem - dip - 17 + 2 * u * (1 - u) * (dip * 1.95) - 2, 4.6, 0, 7); t.fill();
    }
    for (let k = -4; k <= 4; k++) leaf(x + Math.sin(k * 0.36) * w * 0.27, y + w * 0.02 + Math.cos(k * 0.36) * w * 0.27, Math.PI / 2 - k * 0.36, w * 0.17, 0.3);
    t.fillStyle = red(0.95); molarPath(t, x, y - w * 0.02, w * 0.36); t.fill();
    t.strokeStyle = red(0.35); t.lineWidth = 3; molarPath(t, x, y - w * 0.02, w * 0.27); t.stroke();
    wrap((i + 1) * w % W, w * 0.3, (xx) => bloom(xx, hem - w * 0.86, w * 0.19, 7, i));
  }
  for (const [y, l] of [[border - 8, 7], [border + 10, 3], [hem - w * 1.13, 5]]) { t.strokeStyle = red(0.95); t.lineWidth = l; t.beginPath(); t.moveTo(0, y); t.lineTo(W, y); t.stroke(); }
  for (let i = 0; i < 32; i++) { t.fillStyle = red(1); t.beginPath(); t.arc((i + 0.5) * W / 32, border + 24, 5, 0, 7); t.fill(); }
  for (let i = 0; i < 16; i++) { const x = (i + 0.5) * W / 16; leaf(x, hem - w * 1.18, -Math.PI / 2 - 0.5, w * 0.2); leaf(x, hem - w * 1.18, -Math.PI / 2 + 0.5, w * 0.2); leaf(x, hem - w * 1.18, -Math.PI / 2, w * 0.26); }
  // two great sprays climb from the border, one higher than the other, and loose sprigs fade out above them
  for (const [x, top, s] of [[W * 0.25, H * 0.3, 1], [W * 0.75, H * 0.44, -1]]) {
    const y0 = border - 12, len = y0 - top;
    t.strokeStyle = red(0.95); t.lineWidth = 7; t.beginPath(); t.moveTo(x, y0); t.bezierCurveTo(x + 50 * s, y0 - len * 0.35, x - 50 * s, y0 - len * 0.65, x, top); t.stroke();
    for (let k = 0; k < 4; k++) for (const d of [1, -1]) {
      const u = 0.04 + k * 0.23 + (d > 0 ? 0.08 : 0), l = W * 0.27 * (1 - u * 0.55), sx = x + Math.sin(u * 6.28) * 26 * s;
      curl(sx, y0 - len * u, -Math.PI / 2 + d * 0.75, l, d, 6 - k);
    }
    bloom(x, top, 46, 8, 0.3); bloom(x + 14 * s, y0 - len * 0.45, 40, 7, 1); bloom(x - 8 * s, y0 - len * 0.12, 54, 8, 0);
  }
  for (let i = 0; i < 26; i++) {
    const y = H * (0.06 + 0.36 * rnd()), x = 30 + rnd() * (W - 60), a = rnd() * 6.28, s = 12 + 16 * (y / (H * 0.42));
    for (let k = -1; k <= 1; k++) leaf(x, y, a + k * 0.7, s * (k ? 0.8 : 1.15));
  }
  g.drawImage(tc, 0, 0);
  return finish(new THREE.CanvasTexture(c), { srgb: false, wrapT: THREE.ClampToEdgeWrapping, aniso: 8 });
}

// A lock of hair: u across, v along. Solid in the middle, frayed at the sides and the tip.
export function hairMap(w = 256, h = 1024, seed = 21) {
  const [c, g] = canvas(w, h), rnd = mulberry(seed);
  g.clearRect(0, 0, w, h);
  g.lineCap = 'round';
  // hairs run together in wisps towards the ends, with gaps between them
  const wisps = Array.from({ length: 11 }, (_, i) => [w * (0.1 + 0.8 * (i + rnd()) / 11), h * (0.72 + rnd() * 0.28)]);
  for (let i = 0; i < 620; i++) {
    const x = w * (0.5 + (rnd() + rnd() - 1) * 0.48), l = 118 + (rnd() * 0.6 + rnd() * 0.4) * 132 | 0;
    const [wx, end] = wisps.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)), stop = end * (0.72 + rnd() * 0.28);
    g.strokeStyle = `rgb(${l},${l},${Math.min(255, l + 3)})`;
    const drift = (rnd() - 0.5) * w * 0.12, wide = 0.9 + rnd() ** 2 * 3.2;
    // thinner towards its end
    for (const [from, to, k] of [[-0.01, 0.62, 1], [0.6, 0.86, 0.75], [0.84, 1, 0.45]]) {
      g.lineWidth = wide * k; g.beginPath();
      for (let j = 0; j <= 10; j++) {
        const f = from + (to - from) * j / 10, m = Math.max(0, f - 0.25) / 0.75;
        g.lineTo(x + (wx - x) * 0.8 * m * m * (3 - 2 * m) + Math.sin(f * 6 + x * 0.05) * drift * f, stop * f);
      }
      g.stroke();
    }
  }
  return finish(new THREE.CanvasTexture(c), { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

// Woven figure of the corset: a moth over a tooth in a pointed frame. R: raised silver thread, G: weave and wear. One panel wide, repeats along.
export function brocadeMap(w = 256, h = 512, seed = 31) {
  const [c, g] = canvas(w, h), rnd = mulberry(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(0,${70 + rnd() * 90 | 0},0,1)`; g.fillRect(0, y, w, 2); }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,${rnd() * 60 | 0},0,1)`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 30 + rnd() * 160); }
  g.strokeStyle = g.fillStyle = '#f00'; g.lineCap = g.lineJoin = 'round';
  for (const o of [-h, 0, h]) for (const m of [-1, 1]) {
    g.save(); g.translate(w / 2, o); g.scale(m, 1);
    // ogee frame with a beaded inner line
    g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(20, 90, 112, 120, 112, 256); g.bezierCurveTo(112, 392, 20, 422, 0, 512); g.stroke();
    for (let k = 1; k < 16; k++) { const a = k / 16 * Math.PI; g.beginPath(); g.arc(Math.sin(a) ** 1.4 * 92, 256 - Math.cos(a) * 205, 4, 0, 7); g.fill(); }
    // moth
    g.lineWidth = 5; g.beginPath(); g.moveTo(4, 196); g.bezierCurveTo(30, 140, 72, 150, 70, 178); g.bezierCurveTo(68, 210, 30, 214, 4, 214); g.stroke();
    g.beginPath(); g.moveTo(4, 216); g.bezierCurveTo(44, 214, 56, 236, 40, 256); g.bezierCurveTo(26, 268, 10, 246, 4, 228); g.stroke();
    g.beginPath(); g.arc(44, 180, 9, 0, 7); g.fill(); g.lineWidth = 3; g.beginPath(); g.moveTo(3, 172); g.quadraticCurveTo(10, 146, 30, 136); g.stroke();
    // tooth
    g.lineWidth = 6; g.beginPath(); g.moveTo(0, 306); g.bezierCurveTo(16, 292, 38, 300, 34, 328); g.bezierCurveTo(32, 350, 30, 384, 20, 384); g.bezierCurveTo(12, 384, 14, 352, 0, 352); g.stroke();
    // leaves in the corners
    for (const [x, y, r] of [[96, 60, -0.7], [70, 26, -0.4], [118, 96, -1], [96, 452, 0.7], [70, 486, 0.4], [118, 416, 1]]) { g.beginPath(); g.ellipse(x, y, 7, 19, r, 0, 7); g.fill(); }
    g.beginPath(); g.ellipse(0, 184 + 26, 6, 32, 0, 0, 7); g.fill();
    g.restore();
  }
  return finish(new THREE.CanvasTexture(c), { srgb: false, aniso: 8 });
}

// One plume of her fur: a solid soft core that frays into hairs. v = 0 at the tip. Grey, the shader colours it.
export function plumeMap(w = 256, h = 256, seed = 9) {
  const [c, g] = canvas(w, h), rnd = mulberry(seed);
  g.clearRect(0, 0, w, h); g.lineCap = 'round';
  for (let i = 0; i < 250; i++) {
    const a = rnd() * 2 - 1, k = i / 250, l = 128 + 127 * (0.35 * k + 0.65 * rnd()) | 0, root = w * (0.5 + a * 0.2), end = h * (0.98 - 0.16 * Math.abs(a) - 0.5 * rnd());
    g.strokeStyle = `rgb(${l},${l},${l})`;
    const tip = w * (0.5 + a * 0.4 + (rnd() - 0.5) * 0.08), bend = w * (0.5 + a * 0.46);
    // each hair in three strokes, thinner every time
    for (const [t0, t1, q] of [[0, 0.5, 3.4], [0.45, 0.8, 2.3], [0.75, 1, 1.4]]) {
      g.lineWidth = q; g.beginPath();
      for (let j = 0; j <= 6; j++) { const u = t0 + (t1 - t0) * j / 6; g.lineTo((1 - u) ** 2 * root + 2 * u * (1 - u) * bend + u * u * tip, -4 + (end + 4) * u); }
      g.stroke();
    }
  }
  return finish(new THREE.CanvasTexture(c), { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, aniso: 8 });
}

// Her sleeves: gossamer above, a deep lace border below. v = 0 at the hem. R: thread, G: how dense the cloth is, B: cloth or air.
export function sleeveLace(size = 1024) {
  const [c, g] = canvas(size, size), S = size, n = 5, w = S / n, hem = S * 0.965;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#00f'; g.fillRect(0, 0, S, hem - w * 0.3);
  for (let i = 0; i < n; i++) for (const [o, r, y] of [[0.5, 0.36, 0.33], [0.1, 0.17, 0.25], [0.9, 0.17, 0.25]]) { g.beginPath(); g.arc((i + o) * w, hem - w * y, w * r, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'lighter';
  const haze = g.createLinearGradient(0, S * 0.5, 0, S); haze.addColorStop(0, '#000'); haze.addColorStop(0.5, 'rgb(0,60,0)'); haze.addColorStop(1, 'rgb(0,130,0)');
  g.fillStyle = haze; g.fillRect(0, 0, S, S);
  g.strokeStyle = g.fillStyle = '#f00'; g.lineCap = 'round';
  for (let i = -1; i <= n; i++) {
    const x = (i + 0.5) * w;
    g.lineWidth = 9; g.beginPath(); g.arc(x, hem - w * 0.33, w * 0.335, 0.1, Math.PI - 0.1); g.stroke();
    for (const s of [-1, 1]) { g.lineWidth = 6; g.beginPath(); g.arc(x + s * w * 0.4, hem - w * 0.25, w * 0.15, 0.3, Math.PI - 0.3); g.stroke(); }
    for (let k = 0; k < 11; k++) { const a = 0.2 + (k / 10) * (Math.PI - 0.4); g.beginPath(); g.arc(x + Math.cos(a) * w * 0.27, hem - w * 0.33 + Math.sin(a) * w * 0.27, 4.5, 0, 7); g.fill(); }
    g.lineWidth = 6; molarPath(g, x, hem - w * 0.42, w * 0.34); g.stroke();
    g.lineWidth = 5; flower(g, x + w * 0.5, hem - w * 0.72, w * 0.2, 8, 0.2);
    g.lineWidth = 4; flower(g, x, hem - w * 1.12, w * 0.15, 6, i);
    g.lineWidth = 3.5; vine(g, x + w * 0.5, hem - w * 1.0, x + w * 0.5, hem - w * 2.5, w * 0.08, 2, w * 0.07);
  }
  for (const y of [0.9, 0.95]) { g.lineWidth = 5; g.beginPath(); g.moveTo(0, hem - w * y); g.lineTo(S, hem - w * y); g.stroke(); }
  return finish(new THREE.CanvasTexture(c), { srgb: false, wrapT: THREE.ClampToEdgeWrapping, aniso: 8 });
}

// Wing outlines in metres, root at 0,0, for her left side. lead runs root -> tip along the front edge, trail along the back.
export const WINGS = {
  upper: {
    box: [-0.1, -0.5, 4.2, 2.8], eye: [2.35, 1.05, 0.44],
    lead: [[0, 0.14], [0.55, 0.78], [1.3, 1.5], [2.2, 2.12], [3.1, 2.5], [3.75, 2.58], [4.02, 2.4]],
    trail: [[0, -0.12], [0.8, -0.22], [1.7, -0.36], [2.6, -0.3], [3.12, 0.05], [3.38, 0.62], [3.52, 1.2], [3.86, 1.85], [4.02, 2.4]],
  },
  lower: {
    box: [-0.1, -3.7, 2.8, 0.45], eye: [1.42, -0.95, 0.33],
    lead: [[0, 0.12], [0.8, 0.22], [1.7, 0.16], [2.35, -0.2], [2.6, -0.85], [2.36, -1.5], [2.02, -2.05], [1.95, -2.6], [2.08, -3.15], [1.95, -3.55]],
    trail: [[0, -0.12], [0.2, -0.5], [0.45, -1.0], [0.78, -1.5], [1.12, -1.95], [1.35, -2.4], [1.42, -2.85], [1.5, -3.25], [1.62, -3.5], [1.95, -3.55]],
  },
};
export const WING_ATLAS = { w: 2048, h: 1024, upper: [6, 6, 1320, 1012], lower: [1340, 6, 700, 1012] };

const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)));

export function wingAtlasUV(kind, x, y) {
  const [x0, y0, x1, y1] = WINGS[kind].box, [ax, ay, aw, ah] = WING_ATLAS[kind];
  return [(ax + ((x - x0) / (x1 - x0)) * aw) / WING_ATLAS.w, 1 - (ay + (1 - (y - y0) / (y1 - y0)) * ah) / WING_ATLAS.h];
}

// The veins, as moths have them: two stems from the root, a loop round the eye, branches from the loop to the edge.
// Shared by the paint and by the raised veins in wings.js. Each: points (metres), radius at the start and at the end.
const VEINS = {
  upper: { loop: [[1.35, 1.12], [2.05, 1.62], [2.72, 1.52], [2.92, 1.05], [2.6, 0.55], [1.9, 0.36], [1.1, 0.2]], ends: [['lead', 0.74], ['lead', 0.87], ['lead', 0.97], ['trail', 0.93], ['trail', 0.85], ['trail', 0.765], ['trail', 0.68], ['trail', 0.59], ['trail', 0.5], ['trail', 0.39], ['trail', 0.26]] },
  lower: { loop: [[0.8, 0.0], [1.45, -0.42], [1.86, -0.72], [1.86, -1.2], [1.46, -1.42], [1.0, -1.15], [0.45, -0.5]], ends: [['lead', 0.24], ['lead', 0.35], ['lead', 0.45], ['lead', 0.55], ['lead', 0.65], ['lead', 0.76], ['lead', 0.88], ['trail', 0.93], ['trail', 0.78], ['trail', 0.62], ['trail', 0.45]] },
};
export function wingVeins(kind) {
  const W = WINGS[kind], edge = { lead: curve(W.lead), trail: curve(W.trail) }, loop = curve(VEINS[kind].loop), P = (x, y) => new THREE.Vector3(x, y, 0);
  const a = loop.getPoint(0), b = loop.getPoint(1), ends = VEINS[kind].ends, out = [];
  out.push({ pts: [P(0, 0.04), P(a.x * 0.5, a.y * 0.5 + 0.03), a], r0: 0.026, r1: 0.017 }, { pts: [P(0, -0.04), P(b.x * 0.5, b.y * 0.5 - 0.03), b], r0: 0.024, r1: 0.015 });
  out.push({ pts: Array.from({ length: 13 }, (_, i) => loop.getPoint(i / 12)), r0: 0.016, r1: 0.014 });
  ends.forEach(([side, t], i) => {
    const s = loop.getPoint(0.04 + 0.92 * i / (ends.length - 1)), e = edge[side].getPoint(t), bow = s.clone().multiplyScalar(0.07);
    out.push({ pts: [s, s.clone().lerp(e, 0.36).add(bow), s.clone().lerp(e, 0.72).addScaledVector(bow, 0.6), e], r0: 0.012, r1: 0.005, branch: true });
  });
  return out;
}

// Moth wings, laid scale by scale: thousands of short strokes that follow the veins, in the colours of a night moth.
// The same call fills .userData.detail: R veins, G scales, B what is left of the worn, scalloped outline.
export function wingMap(seed = 11) {
  const [c, g] = canvas(WING_ATLAS.w, WING_ATLAS.h), rnd = mulberry(seed);
  const [dc, dg] = canvas(WING_ATLAS.w / 2, WING_ATLAS.h / 2);
  g.fillStyle = '#6b5146'; g.fillRect(0, 0, c.width, c.height);
  dg.fillStyle = '#000'; dg.fillRect(0, 0, dc.width, dc.height); dg.scale(0.5, 0.5);
  const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const CREAM = hex(0xeee4d4), FAWN = hex(0xc4a48c), ROSE = hex(0xa27484), UMBER = hex(0x4a2a3a), PLUM = hex(0x2c1728), IVORY = hex(0xf6ecd8), ASH = hex(0x8d7a7c), GOLD = hex(0xb98a55);
  const mix = (a, b, k) => { k = k < 0 ? 0 : k > 1 ? 1 : k; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const wave = (x, y) => Math.sin(x * 5.1 + Math.sin(y * 4.3) * 1.3) * 0.5 + Math.sin(y * 7.7 + x * 2.9) * 0.3 + Math.sin(x * 13.1 - y * 11.3) * 0.2;
  for (const kind of ['upper', 'lower']) {
    const up = kind === 'upper', W = WINGS[kind], [ax, ay, aw, ah] = WING_ATLAS[kind], [x0, y0, x1, y1] = W.box, ppm = aw / (x1 - x0);
    const px = (x) => ax + ((x - x0) / (x1 - x0)) * aw, py = (y) => ay + (1 - (y - y0) / (y1 - y0)) * ah;
    const lead = curve(W.lead), trail = curve(W.trail), veins = wingVeins(kind), tips = veins.filter((q) => q.branch).map((q) => q.pts[3]);
    // the whole edge, out along the front and home along the back. free: 0 near the body and in front, 1 where the wing is loose
    const outline = [], n = 90;
    for (let i = 0; i <= n; i++) outline.push(lead.getPoint(i / n));
    for (let i = n - 1; i >= 0; i--) outline.push(trail.getPoint(i / n));
    const free = outline.map((p, i) => {
      const t = i / (outline.length - 1);
      return up ? sm(0.4, 0.52, t) * sm(0.97, 0.78, t) : sm(0.06, 0.2, t) * sm(0.94, 0.7, t);
    });
    const scal = outline.map((p) => { let d = 9; for (const q of tips) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)); return Math.min(1, d / 0.2); });
    const field = (x, y) => { // distance to the free edge, how far from the next vein there, distance to the front edge
      let d = 9, s = 0, f = 9;
      for (let i = 0; i < outline.length; i += 2) {
        const p = outline[i], h = Math.hypot(p.x - x, p.y - y), k = h + (1 - free[i]) * 0.75;
        if (k < d) { d = k; s = scal[i]; }
        if (i <= n && h < f) f = h;
      }
      return [d, s, f];
    };
    const [ex, ey, er] = W.eye;
    const paint = (x, y) => {
      const [d0, s, f] = field(x, y), r = Math.hypot(x, y), w = wave(x, y), d = d0 - s * 0.06 + w * 0.022 + (rnd() - 0.5) * 0.035, reach = up ? 1 : 0.8;
      let col = mix(FAWN, CREAM, sm(0.35, 1.5, r) * 0.9);
      col = mix(col, ROSE, sm(0.95, 0.42, d / reach) * 0.75);
      col = mix(col, UMBER, sm(0.55, 0.37, d / reach) * 0.85);
      if (d < 0.36 * reach) col = mix(IVORY, col, sm(0.3 * reach, 0.35 * reach, d));   // the pale line of a night moth
      if (d < 0.275 * reach) col = mix(PLUM, UMBER, sm(0.09, 0.2, d) * 0.6);
      if (d < 0.2) col = mix(col, ASH, sm(0.15, 0.11, Math.abs(d - 0.12) * 3) * (0.35 + 0.3 * s));
      if (d < 0.055) col = mix(FAWN, PLUM, 1 - s * 1.1);
      const inner = Math.abs(r - (up ? 1.12 : 0.74) - w * 0.07 - Math.sin(Math.atan2(y, x) * 16) * 0.035);          // a second, wavy band near the body
      col = mix(col, UMBER, sm(0.075, 0.03, inner) * 0.72); col = mix(col, IVORY, sm(0.05, 0.02, Math.abs(inner - 0.1)) * 0.4);
      if (up) { col = mix(col, ASH, sm(0.2, 0.03, f) * 0.75); col = mix(col, ROSE, sm(0.62, 0.2, Math.hypot(x - 3.62, y - 2.2)) * 0.55); }
      const e = Math.hypot(x - ex, (y - ey) / 0.94) / er;
      col = mix(col, UMBER, sm(1.95, 1.2, e) * 0.62);
      col = mix(col, ASH, sm(0.5, 0.12, r) * 0.5);
      const l = 0.88 + rnd() * 0.22 + w * 0.04;
      return `rgb(${col[0] * l | 0},${col[1] * l | 0},${col[2] * l | 0})`;
    };
    const clip = (q) => { q.save(); q.beginPath(); q.rect(ax - 5, ay - 5, aw + 10, ah + 10); q.clip(); };
    clip(g); clip(dg);
    // worn outline: drawn in between the veins, with bites out of it
    dg.globalCompositeOperation = 'lighter'; dg.fillStyle = '#00f'; dg.filter = 'blur(3px)';
    dg.beginPath();
    outline.forEach((p, i) => {
      const a = outline[Math.max(0, i - 1)], b = outline[Math.min(outline.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, inn = 0.018 + free[i] * (0.02 + scal[i] ** 1.5 * 0.06 + (rnd() < 0.1 ? 0.05 + rnd() * 0.07 : 0));
      dg.lineTo(px(p.x + ((b.y - a.y) / l) * inn), py(p.y - ((b.x - a.x) / l) * inn));
    });
    dg.closePath(); dg.fill(); dg.filter = 'none';
    // scales, coarse to fine, each layer lies over the last one
    const area = up ? 1 : 0.62;
    for (const [count, wide, long] of [[4200, 13, 46], [11000, 4.5, 24], [15000, 1.9, 17]]) {
      g.lineWidth = wide; dg.lineWidth = Math.max(2, wide * 0.7);
      for (let i = 0; i < count * area; i++) {
        const t = rnd(), k = rnd(), a = lead.getPoint(t), b = trail.getPoint(t), x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, r = Math.hypot(x, y) + 1e-3;
        const l = long * (0.6 + rnd() * 0.8) * 0.5, j = (rnd() - 0.5) * 0.3, dx = (x / r - (y / r) * j) * l, dy = -(y / r + (x / r) * j) * l, X = px(x), Y = py(y);
        g.strokeStyle = paint(x, y);
        g.beginPath(); g.moveTo(X - dx, Y - dy); g.lineTo(X + dx, Y + dy); g.stroke();
        if (wide < 13 && i % 2) { dg.strokeStyle = `rgba(0,255,0,${0.12 + rnd() * 0.3})`; dg.beginPath(); dg.moveTo(X - dx, Y - dy); dg.lineTo(X + dx, Y + dy); dg.stroke(); }
      }
    }
    // veins: a dark seam with a pale ridge, finer ones between them
    const line = (q, pts, off = 0) => { q.beginPath(); for (let i = 0; i <= 16; i++) { const p = pts.getPoint(i / 16); q.lineTo(px(p.x), py(p.y) + off); } q.stroke(); };
    for (const { pts, r0, r1, branch } of veins) {
      const q = new THREE.CatmullRomCurve3(pts), wide = (r0 + r1) * ppm;
      g.strokeStyle = 'rgba(62,38,40,.5)'; g.lineWidth = wide * 1.5; line(g, q);
      g.strokeStyle = 'rgba(214,190,160,.55)'; g.lineWidth = wide * 0.45; line(g, q, -1);
      dg.strokeStyle = 'rgba(255,0,0,.45)'; dg.lineWidth = wide * 2.6; line(dg, q); dg.strokeStyle = 'rgba(255,0,0,.9)'; dg.lineWidth = wide * 1.1; line(dg, q);
      if (!branch) continue;
      for (let k = 0; k < 7; k++) { // hair-fine side veins
        const t = 0.2 + k * 0.11, a = q.getPoint(t), b = q.getPoint(Math.min(1, t + 0.16)), s = k % 2 ? 1 : -1, l = 0.1 + rnd() * 0.08, ox = -(b.y - a.y), oy = b.x - a.x, m = Math.hypot(ox, oy) || 1;
        for (const [z, col, lw] of [[g, 'rgba(70,44,44,.38)', 1.6], [dg, 'rgba(255,0,0,.42)', 3]]) {
          z.strokeStyle = col; z.lineWidth = lw; z.beginPath(); z.moveTo(px(a.x), py(a.y));
          z.quadraticCurveTo(px(a.x + (b.x - a.x) * 0.5 + ox / m * s * l * 0.3), py(a.y + (b.y - a.y) * 0.5 + oy / m * s * l * 0.3), px(b.x + (ox / m) * s * l), py(b.y + (oy / m) * s * l)); z.stroke();
        }
      }
    }
    // the eye, out of scales as well: they stand round it like lashes. In the middle a real tooth.
    const X = px(ex), Y = py(ey), R = er * ppm;
    const lashes = (r, spread, len, count, wide, cols) => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * 6.2832, q = R * (r + (rnd() - 0.5) * spread), l = R * len * (0.6 + rnd() * 0.8), co = Math.cos(a), si = Math.sin(a) * 0.94, col = cols(a, rnd());
        g.strokeStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`; g.lineWidth = wide * (0.7 + rnd() * 0.6);
        g.beginPath(); g.moveTo(X + co * q, Y + si * q); g.lineTo(X + co * (q + l), Y + si * (q + l)); g.stroke();
      }
    };
    lashes(1.16, 0.1, 0.2, 900, 3, (a, k) => mix(PLUM, UMBER, k));
    lashes(1.0, 0.06, 0.17, 900, 3, (a, k) => mix(IVORY, CREAM, k));
    g.fillStyle = '#160c14'; g.beginPath(); g.ellipse(X, Y, R * 1.02, R * 0.96, 0, 0, 7); g.fill();
    lashes(0.84, 0.05, 0.13, 700, 2.4, (a, k) => mix(PLUM, GOLD, 0.35 + 0.5 * Math.max(0, Math.sin(-a + 0.5)) + k * 0.2));
    lashes(0.52, 0.12, 0.26, 700, 2.2, (a, k) => mix([20, 26, 32], [96, 140, 138], (0.25 + 0.75 * Math.max(0, Math.sin(-a - 0.4))) * k));
    const core = g.createRadialGradient(X, Y, R * 0.2, X, Y, R * 0.66); core.addColorStop(0, 'rgba(10,5,10,1)'); core.addColorStop(0.7, 'rgba(10,5,10,.85)'); core.addColorStop(1, 'rgba(10,5,10,0)');
    g.fillStyle = core; g.beginPath(); g.arc(X, Y, R * 0.66, 0, 7); g.fill();
    const ivory = g.createLinearGradient(X - R * 0.3, Y - R * 0.45, X + R * 0.25, Y + R * 0.5);
    ivory.addColorStop(0, '#fffaf0'); ivory.addColorStop(0.45, '#efe2c8'); ivory.addColorStop(1, '#a88a68');
    molarPath(g, X, Y - R * 0.03, R * 0.82); g.fillStyle = ivory; g.fill();
    g.save(); g.clip(); g.filter = 'blur(3px)'; g.strokeStyle = 'rgba(96,62,44,.75)'; g.lineWidth = R * 0.09; molarPath(g, X + R * 0.015, Y - R * 0.05, R * 0.85); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(X - R * 0.17, Y - R * 0.26, R * 0.05, R * 0.12, 0.3, 0, 7); g.fill(); g.restore();
    // fur where it meets the body
    for (let i = 0; i < 1500; i++) {
      const t = rnd() ** 1.5, a = (up ? 0.55 : -0.85) + (rnd() - 0.5) * 2, r = t * 0.62, x = Math.cos(a) * r, y = Math.sin(a) * r, l = 150 + rnd() * 80, L = (0.05 + rnd() * 0.12) * ppm;
      g.strokeStyle = `rgba(${l | 0},${l * 0.92 | 0},${l * 0.85 | 0},${0.75 - t * 0.5})`; g.lineWidth = 1.2 + rnd();
      g.beginPath(); g.moveTo(px(x), py(y)); g.quadraticCurveTo(px(x) + Math.cos(a) * L * 0.6, py(y) - Math.sin(a) * L * 0.6, px(x) + Math.cos(a) * L, py(y) - Math.sin(a) * L + 6); g.stroke();
    }
    g.restore(); dg.restore();
  }
  const clamped = { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, aniso: 8 }, tex = finish(new THREE.CanvasTexture(c), clamped);
  tex.userData.detail = finish(new THREE.CanvasTexture(dc), { ...clamped, srgb: false });
  return tex;
}

// Paint on the mask: u, v = front view of the face, 0..1. Alpha 0 = the open eyes.
// relief: R height of the glaze, G silver inlay, B wet lacquer (lips, liner).
export function maskPaint(size = 2048) {
  const [c, g] = canvas(size, size), [rc, r] = canvas(size / 2, size / 2), S = size, rnd = mulberry(5);
  r.scale(0.5, 0.5);
  const X = (x) => (0.5 + x * 0.5) * S, Y = (y) => (0.5 - y * 0.5) * S;
  g.fillStyle = '#f3efeb'; g.fillRect(0, 0, S, S);
  // hollows are shaded in the glaze itself: the face reads from across the arena in any light
  const n = 160, [ac, ag] = canvas(n, n), img = ag.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2, l = Math.hypot(x, y), k = l > 0.86 ? 0.86 / l : 1, fx = x * k, fy = y * k, h = faceZ(fx, fy);
    let hollow = 0;
    for (const d of [0.035, 0.09]) hollow += ((faceZ(fx + d, fy) + faceZ(fx - d, fy) + faceZ(fx, fy + d) + faceZ(fx, fy - d)) / 4 - h) / d;
    const m = Math.max(0, Math.min(1, hollow * 3.4 - 0.12)) + Math.max(0, l - 0.74) * 0.8;
    img.data.set([255 * (1 - m * 0.42), 255 * (1 - m * 0.54), 255 * (1 - m * 0.44), 255], (j * n + i) * 4);
  }
  ag.putImageData(img, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.imageSmoothingQuality = 'high'; g.drawImage(ac, 0, 0, S, S); g.globalCompositeOperation = 'source-over';
  r.fillStyle = 'rgb(110,0,0)'; r.fillRect(0, 0, S, S);
  const blush = (x, y, w, h, tilt, rgb, k) => {
    g.save(); g.translate(X(x), Y(y)); g.rotate(tilt); g.scale(w * S * 0.5, h * S * 0.5);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [t, a] of [[0, 1], [0.45, 0.55], [1, 0]]) q.addColorStop(t, `rgba(${rgb},${k * a})`);
    g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  };
  // a line in the paint and in the relief at once; ink = colour, up = how it stands out, metal = silver
  const line = (pts, w, ink, { up = 0, metal = 0, wet = 0, fill = false } = {}) => {
    for (const q of [g, r]) {
      q.beginPath(); q.moveTo(X(pts[0]), Y(pts[1]));
      for (let i = 2; i < pts.length; i += 4) q.quadraticCurveTo(X(pts[i]), Y(pts[i + 1]), X(pts[i + 2]), Y(pts[i + 3]));
    }
    g.strokeStyle = g.fillStyle = ink; g.lineWidth = r.lineWidth = w * S; g.lineCap = r.lineCap = 'round';
    if (fill) g.fill(); else g.stroke();
    if (!up && !metal && !wet) return;
    r.globalCompositeOperation = up < 0 ? 'multiply' : 'lighter';
    r.strokeStyle = r.fillStyle = up < 0 ? `rgb(${255 * (1 + up)},255,255)` : `rgb(${up * 140},${metal * 255},${wet * 255})`;
    if (fill) r.fill(); else r.stroke();
  };
  const SILVER = 'rgb(150,164,190)', inlay = { up: 0.55, metal: 1 };
  const lid = (s, grow, tail = 0) => [s * (EYE.inner[0] - grow * 0.7), EYE.inner[1] - grow * 0.2, s * EYE.up[0], EYE.up[1] + grow * 1.9, s * (EYE.outer[0] + grow * 0.8 + tail), EYE.outer[1] + grow * 0.4 + tail * 0.62,
    s * EYE.low[0], EYE.low[1] - grow * 2.4, s * (EYE.inner[0] - grow * 0.7), EYE.inner[1] - grow * 0.2];
  for (const s of [-1, 1]) {
    blush(s * 0.5, -0.14, 0.3, 0.18, s * -0.5, '196,96,110', 0.26);
    // smoke round the eyes, darkest at the outer corner
    blush(s * 0.4, 0.19, 0.42, 0.32, s * -0.3, '84,50,86', 0.55);
    blush(s * 0.55, 0.27, 0.28, 0.17, s * -0.55, '50,22,46', 0.72);
    blush(s * 0.32, 0.02, 0.24, 0.09, s * 0.05, '110,48,66', 0.45);
    // crease of the lid
    line([s * 0.12, 0.17, s * 0.27, 0.47, s * 0.7, 0.34], 0.006, 'rgba(58,26,44,.6)', { up: -0.6 });
    // liner, drawn out to a wing
    line(lid(s, 0.03, 0.09), 0, '#120a10', { up: 0.25, wet: 1, fill: true });
    line([s * 0.12, 0.035, s * 0.085, 0.02, s * 0.07, -0.01], 0.007, '#1a0d14', { wet: 0.8 });
    // brows like her antennae: a stem and many fine barbs
    line([s * 0.115, 0.41, s * 0.3, 0.6, s * 0.68, 0.445], 0.0065, 'rgba(58,32,42,.95)', { up: 0.2 });
    for (let i = 0; i < 44; i++) {
      const t = i / 44, x = s * (0.115 * (1 - t) ** 2 + 0.6 * t * (1 - t) + 0.68 * t * t), y = 0.41 * (1 - t) ** 2 + 1.2 * t * (1 - t) + 0.445 * t * t;
      const l = 0.06 * (1 - t * 0.75) * (0.75 + rnd() * 0.5), d = i % 2 ? 1 : -0.55;
      line([x, y, x + s * l * 0.5, y + d * l * 0.32, x + s * l * 1.15, y + d * l * 0.42], 0.003, 'rgba(58,32,42,.8)');
    }
    // the tear: silver let into the glaze, and it ends in a tooth
    line([s * 0.37, -0.03, s * 0.405, -0.18, s * 0.335, -0.33], 0.0075, SILVER, inlay);
    for (const [x, y, w] of [[0.422, -0.07, 0.007], [0.425, -0.13, 0.005], [0.325, -0.09, 0.005]]) line([s * x, y, s * x, y - 0.002, s * x, y - 0.004], w * 1.6, SILVER, inlay);
    for (const q of [g, r]) molarPath(q, X(s * 0.325), Y(-0.385), S * 0.058);
    g.fillStyle = '#e4e6ea'; g.fill(); g.lineWidth = S * 0.0035; g.strokeStyle = 'rgba(74,58,76,.9)'; g.stroke();
    r.globalCompositeOperation = 'lighter'; r.fillStyle = 'rgb(90,150,0)'; r.fill();
    // where the mask will open one day: a hair in the glaze from the corner of the mouth
    line([s * 0.19, -0.455, s * 0.38, -0.46, s * 0.57, -0.2], 0.0028, 'rgba(122,40,52,.55)', { up: -0.5 });
    // silver vines from the brow up to the hairline
    line([s * 0.05, 0.64, s * 0.18, 0.76, s * 0.36, 0.7, s * 0.48, 0.66, s * 0.52, 0.57], 0.0055, SILVER, inlay);
    for (const [x, y, a] of [[0.12, 0.7, 1], [0.27, 0.73, 0.4], [0.4, 0.69, -0.3], [0.49, 0.62, -0.9]]) line([s * x, y, s * (x + 0.045), y + 0.05 * a + 0.015, s * (x + 0.075), y + 0.055 * a, s * (x + 0.035), y + 0.05 * a - 0.02, s * x, y], 0, SILVER, { ...inlay, fill: true });
  }
  // forehead: the crescent, a drop, three stars
  line([-0.08, 0.655, 0, 0.51, 0.08, 0.655, 0, 0.58, -0.08, 0.655], 0.002, SILVER, { ...inlay, fill: true });
  line([0, 0.555, 0.03, 0.47, 0, 0.45, -0.03, 0.47, 0, 0.555], 0, SILVER, { ...inlay, fill: true });
  for (const [x, y] of [[0, 0.7], [-0.06, 0.74], [0.06, 0.74]]) line([x, y, x, y, x, y + 0.001], 0.012, SILVER, inlay);
  // lips: small, full, dark; nearly black where they meet
  const lips = [-0.2, -0.455, -0.1, -0.392, -0.05, -0.374, -0.015, -0.369, 0, -0.39, 0.015, -0.369, 0.05, -0.374, 0.1, -0.392, 0.2, -0.455, 0.11, -0.592, 0, -0.592, -0.11, -0.592, -0.2, -0.455];
  const red = g.createLinearGradient(0, Y(-0.37), 0, Y(-0.59));
  for (const [t, col] of [[0, '#8a1f2c'], [0.3, '#6a121f'], [0.45, '#35060e'], [0.52, '#7a1624'], [0.72, '#a82a36'], [1, '#6f1722']]) red.addColorStop(t, col);
  line(lips, 0, red, { up: 0.3, wet: 1, fill: true });
  for (let i = 0; i < 34; i++) { // fine creases
    const x = -0.15 + (i / 33) * 0.3, top = i % 2, l = 0.03 + rnd() * 0.025, y0 = -0.472 + (top ? 0.012 : -0.012), y1 = y0 + (top ? l : -l * 1.3) * (1 - (x / 0.19) ** 2);
    line([x, y0, x * 1.04, (y0 + y1) / 2, x * 1.1, y1], 0.0022, 'rgba(40,4,12,.35)', { up: -0.35 });
  }
  line([-0.205, -0.45, -0.07, -0.482, 0, -0.468, 0.07, -0.482, 0.205, -0.45], 0.0065, '#1c0308', { up: -0.9 });
  // her edge is bound in silver, beaded
  for (const q of [g, r]) { q.beginPath(); q.arc(S / 2, S / 2, S * 0.4835, 0, 7); q.lineWidth = S * 0.026; }
  g.strokeStyle = SILVER; g.stroke(); r.globalCompositeOperation = 'lighter'; r.strokeStyle = 'rgb(40,255,0)'; r.stroke();
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; r.beginPath(); r.arc(S / 2 + Math.cos(a) * S * 0.483, S / 2 + Math.sin(a) * S * 0.483, S * 0.008, 0, 7); r.fillStyle = 'rgb(90,0,0)'; r.fill(); }
  // the eyes are holes: something else looks out
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (const s of [-1, 1]) {
    const p = lid(s, 0);
    g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); g.quadraticCurveTo(X(p[2]), Y(p[3]), X(p[4]), Y(p[5])); g.quadraticCurveTo(X(p[6]), Y(p[7]), X(p[8]), Y(p[9])); g.fill();
  }
  const edge = { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, aniso: 8 };
  return { paint: finish(new THREE.CanvasTexture(c), edge), relief: finish(new THREE.CanvasTexture(rc), { ...edge, srgb: false }) };
}
