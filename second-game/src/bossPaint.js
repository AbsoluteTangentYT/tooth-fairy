// Everything on Odontia that is painted rather than modelled: wings, gown, veil, cracks, knurling. All drawn on canvases.
import * as THREE from 'three';

const make = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
function rand(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const TAU = Math.PI * 2;

let noise = null;                          // one small tile of noise does for everything
function grain(x, w, h, amt) {
  if (!noise) { const [c, y] = make(256), im = y.createImageData(256, 256), r = rand(5); for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = r() * 255; im.data[i + 3] = 255; } y.putImageData(im, 0, 0); noise = c; }
  x.save(); x.globalCompositeOperation = 'overlay'; x.globalAlpha = amt / 130; x.fillStyle = x.createPattern(noise, 'repeat'); x.fillRect(0, 0, w, h); x.restore();
}

// Luna moth. u runs from the body (0) to the tip (1), v from the trailing (0, bottom) to the leading edge (1, top).
export function paintWing(kind) {
  const S = 1024, [c, x] = make(S), r = rand(kind === 'fore' ? 11 : 29), fore = kind === 'fore';
  const g = x.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0, '#fbf4f0'); g.addColorStop(0.16, '#e4f3e4'); g.addColorStop(0.5, '#b9e6cf'); g.addColorStop(0.8, '#8cc3bf'); g.addColorStop(1, '#4c5590');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const blob = (px, py, R, col, a) => { const q = x.createRadialGradient(px, py, 0, px, py, R); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); x.fillStyle = q; x.fillRect(px - R, py - R, R * 2, R * 2); };
  for (let i = 0; i < 170; i++) { const u = r(); blob(u * S, r() * S, 40 + r() * 130, r() < 0.34 ? '44,60,104' : r() < 0.75 ? '246,255,240' : '170,90,130', 0.05 + r() * 0.12 * (0.4 + u)); }
  // bands of powder: thousands of short scales laid along the wing, cusped like roof tiles
  // (sixteen strokes of the pen with many scales in each: a stroke per scale took ten times as long)
  const powder = (u0, w, col, n, k, amp, a0 = 0.5) => { for (let b = 0; b < 16; b++) { x.strokeStyle = `rgba(${col},${a0 * (0.4 + (b + 0.5) / 16 * 0.6)})`; x.lineWidth = 1 + r() * 2.2; x.beginPath(); for (let i = 0; i < n / 16; i++) { const v = r(), uu = u0 + (v - 0.5) ** 2 * 0.22 - Math.abs(Math.sin(v * Math.PI * k)) * amp + (r() + r() - 1) * w, l = 7 + r() * 20, px = uu * S, py = v * S; x.moveTo(px, py); x.lineTo(px + l, py + (r() - 0.5) * 5); } x.stroke(); } };
  powder(0.3, 0.03, '70,40,86', 1500, 4, 0.035); powder(0.335, 0.012, '250,240,226', 700, 4, 0.035, 0.6);
  powder(0.74, 0.045, '36,24,74', 2600, 9, 0.05, 0.6); powder(0.8, 0.014, '252,232,220', 1100, 9, 0.05, 0.75); powder(0.84, 0.02, '176,64,98', 1100, 9, 0.05, 0.55);
  powder(0.96, 0.05, '14,12,40', 2200, 9, 0.05, 0.6);
  for (let b = 0; b < 32; b++) { x.strokeStyle = `rgba(${b % 2 ? '255,255,250' : '20,30,70'},${0.03 + (b + 0.5) / 32 * 0.1})`; x.lineWidth = 0.8 + r() * 1.3; x.beginPath(); for (let i = 0; i < 162; i++) { const px = r() * S, py = r() * S, l = 6 + r() * 20; x.moveTo(px, py); x.lineTo(px + l, py + (py / S - 0.5) * l * 0.5); } x.stroke(); }
  // veins: dark vessel with a pale nerve in it
  const vein = (a, b, w) => { for (const [k, col] of [[w * 2.1, 'rgba(38,30,78,.5)'], [w * 0.8, 'rgba(246,238,232,.85)']]) { x.strokeStyle = col; x.lineWidth = k; x.beginPath(); x.moveTo(0, a * S); x.bezierCurveTo(S * 0.3, a * S, S * 0.5, (a * 0.4 + b * 0.6) * S, S, b * S); x.stroke(); } };
  for (let i = 0; i < 8; i++) { const a = 0.22 + i * 0.075, b = 0.02 + i * 0.14; vein(a, b, 4.6 - i % 2 * 1.6); for (let k = 0; k < 2; k++) { const u = 0.42 + r() * 0.28; x.strokeStyle = 'rgba(40,30,80,.45)'; x.lineWidth = 3; x.beginPath(); x.moveTo(u * S, (a * 0.35 + b * 0.65) * S); x.quadraticCurveTo((u + 0.16) * S, (b + 0.03) * S, S, (b + (k ? 0.07 : -0.07)) * S); x.stroke(); } }
  // the eye on the wing. It is an eye until you come close: then the pupil is a molar
  const ex = (fore ? 0.52 : 0.4) * S, ey = (fore ? 0.4 : 0.45) * S, R = fore ? 92 : 104; blob(ex, ey, R * 2.3, '20,14,50', 0.75);
  const oval = (k, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(ex, ey, R * k * 0.72, R * k, 0.1, 0, TAU); x.fill(); };
  oval(1.24, '#1d1238'); oval(1.12, '#e9dcc4'); oval(1.0, '#7c2446'); oval(0.86, '#c9a56a');
  for (let i = 0; i < 150; i++) { const a = r() * TAU, k0 = 0.42, k1 = 0.8 + r() * 0.08; x.strokeStyle = `rgba(${r() < 0.5 ? '70,20,50' : '255,236,190'},${0.25 + r() * 0.4})`; x.lineWidth = 1.4; x.beginPath(); x.moveTo(ex + Math.cos(a) * R * k0 * 0.72, ey + Math.sin(a) * R * k0); x.lineTo(ex + Math.cos(a) * R * k1 * 0.72, ey + Math.sin(a) * R * k1); x.stroke(); }
  oval(0.56, '#0c0820');
  x.fillStyle = '#f7efdc'; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(ex + Math.cos(i * TAU / 4 + 0.78) * R * 0.19, ey + Math.sin(i * TAU / 4 + 0.78) * R * 0.25, R * 0.17, R * 0.21, 0, 0, TAU); x.fill(); }
  x.fillStyle = '#8ff5e0'; x.beginPath(); x.arc(ex, ey, R * 0.09, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(255,250,240,.9)'; x.lineWidth = 6; x.beginPath(); x.ellipse(ex, ey, R * 0.7, R * 0.96, 0.1, 3.6, 4.7); x.stroke();
  // the wine-red leading edge every luna moth has, and a dusty hem
  if (fore) { const h = x.createLinearGradient(0, 0, 0, S * 0.12); h.addColorStop(0, '#4e1230'); h.addColorStop(0.5, '#93304f'); h.addColorStop(1, 'rgba(147,48,79,0)'); x.fillStyle = h; x.fillRect(0, 0, S, S * 0.12); }
  const hem = x.createLinearGradient(0, S, 0, S * 0.8); hem.addColorStop(0, 'rgba(40,34,86,.7)'); hem.addColorStop(1, 'rgba(24,18,58,0)'); x.fillStyle = hem; x.fillRect(0, S * 0.8, S, S * 0.2);
  grain(x, S, S, 18, 5);
  // what glows: the veins, the eye, the pale middle
  const [e, y] = make(512); y.drawImage(c, 0, 0, 512, 512); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#8fd0b8'; y.fillRect(0, 0, 512, 512);
  // tattered edge: bites out of the rim, small holes
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) { const v = r(), dd = 8 + r() ** 2 * 60; x.beginPath(); if (r() < 0.5) { x.moveTo(S + 2, v * S - dd * 0.3); x.lineTo(S - dd, v * S + (r() - 0.5) * 10); x.lineTo(S + 2, v * S + dd * 0.3); } else { const q = (0.2 + r() * 0.8) * S; x.moveTo(q - dd * 0.35, S + 2); x.lineTo(q + (r() - 0.5) * 16, S - dd); x.lineTo(q + dd * 0.35, S + 2); } x.fill(); }
  for (let i = 0; i < 8; i++) { x.beginPath(); x.ellipse((0.5 + r() * 0.45) * S, (0.4 + r() * 0.55) * S, 5 + r() * 16, 4 + r() * 8, r() * 3, 0, TAU); x.fill(); }
  // threadbare spots: only go when she is badly hurt (alphaTest rises)
  for (let i = 0; i < 26; i++) { const px = (0.3 + r() * 0.7) * S, py = r() * S, R2 = 14 + r() * 46, q = x.createRadialGradient(px, py, 0, px, py, R2); q.addColorStop(0, 'rgba(0,0,0,.52)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(px - R2, py - R2, R2 * 2, R2 * 2); }
  x.globalCompositeOperation = 'source-over';
  return { map: tex(c), emissiveMap: tex(e) };
}

// Bodice: midnight velvet with silver thread, so the ribs of teeth on it stand out
export function paintBodice() {
  const W = 512, H = 512, [c, x] = make(W, H), r = rand(23);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3a3670'); g.addColorStop(0.5, '#262352'); g.addColorStop(1, '#1a1740'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(190,200,240,.42)'; x.lineWidth = 2;
  for (let i = 0; i < 16; i++) { x.beginPath(); for (let k = 0; k <= 30; k++) { const v = k / 30, px = (i + 0.5) * W / 16 + Math.sin(v * 11 + i) * 6; k ? x.lineTo(px, v * H) : x.moveTo(px, 0); } x.stroke(); }
  for (let i = 0; i < 60; i++) { const px = r() * W, py = r() * H; x.strokeStyle = 'rgba(200,210,250,.35)'; x.beginPath(); x.arc(px, py, 5 + r() * 9, r() * 6, r() * 6 + 3); x.stroke(); }
  grain(x, W, H, 16, 13); return { map: tex(c) };
}

// Underskirt: dark, whole, a little shorter than the gown
export function paintUnder() {
  const W = 512, H = 512, [c, x] = make(W, H), r = rand(31);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#4c4a86'); g.addColorStop(0.5, '#2d2a5c'); g.addColorStop(1, '#141130'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const px = r() * W, w = 3 + r() * 14, h = x.createLinearGradient(px - w, 0, px + w, 0), k = r() < 0.6 ? '6,4,26' : '150,160,220'; h.addColorStop(0, `rgba(${k},0)`); h.addColorStop(0.5, `rgba(${k},${r() * 0.3})`); h.addColorStop(1, `rgba(${k},0)`); x.fillStyle = h; x.fillRect(px - w, 0, w * 2, H); }
  grain(x, W, H, 12, 19); x.globalCompositeOperation = 'destination-out'; x.fillRect(0, H * 0.93, W, H);
  for (let i = 0; i < 60; i++) { const px = r() * W, h = 40 + r() * 46, w = 5 + r() * 9; x.beginPath(); x.moveTo(px - w, H); x.lineTo(px, H - h); x.lineTo(px + w, H); x.fill(); }
  x.globalCompositeOperation = 'source-over'; return { map: tex(c) };
}

// Gown: night at the hem, moon at the waist; embroidered with roots and nerves in silver thread, hem torn.
export function paintGown() {
  const W = 1024, H = 1024, [c, x] = make(W, H), r = rand(7);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#e6e2f2'); g.addColorStop(0.25, '#b9bce0'); g.addColorStop(0.6, '#5f62a0'); g.addColorStop(0.88, '#2b2857'); g.addColorStop(1, '#191538');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) { const px = r() * W, w = 4 + r() * 22, h = x.createLinearGradient(px - w, 0, px + w, 0), a = r() * 0.16, k = r() < 0.5 ? '10,8,40' : '235,240,255'; h.addColorStop(0, `rgba(${k},0)`); h.addColorStop(0.5, `rgba(${k},${a})`); h.addColorStop(1, `rgba(${k},0)`); x.fillStyle = h; x.fillRect(px - w, 0, w * 2, H); }
  const root = (px, py, a, l, w, d) => {        // branching like the root of a tooth
    if (d === 0 || l < 6) return; const nx = px + Math.cos(a) * l, ny = py + Math.sin(a) * l;
    x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + 0.3) * l * 0.5, py + Math.sin(a + 0.3) * l * 0.5, nx, ny); x.stroke();
    root(nx, ny, a - 0.25 - r() * 0.4, l * (0.68 + r() * 0.2), w * 0.72, d - 1); root(nx, ny, a + 0.25 + r() * 0.4, l * (0.68 + r() * 0.2), w * 0.72, d - 1);
  };
  x.strokeStyle = 'rgba(226,232,255,.85)'; x.shadowColor = 'rgba(160,200,255,.8)'; x.shadowBlur = 5;
  for (let i = 0; i < 14; i++) root((i + 0.5) * W / 14, H * 0.97, -Math.PI / 2, 92 + (i % 2) * 34, 5.5, 6);
  // teeth sewn along the hem
  x.shadowBlur = 3; x.fillStyle = '#efe4cc';
  for (let i = 0; i < 44; i++) { const px = (i + 0.5) * W / 44, py = H * 0.9 + (i % 2) * 14, w = 7; x.beginPath(); x.moveTo(px - w, py - 8); x.quadraticCurveTo(px, py - 14, px + w, py - 8); x.lineTo(px + w * 0.8, py + 6); x.lineTo(px + 3, py + 17); x.lineTo(px, py + 8); x.lineTo(px - 3, py + 17); x.lineTo(px - w * 0.8, py + 6); x.fill(); }
  x.shadowBlur = 0; x.strokeStyle = 'rgba(214,190,140,.8)'; x.lineWidth = 3; for (const yy of [0.012, 0.03, 0.86]) { x.beginPath(); x.moveTo(0, yy * H); x.lineTo(W, yy * H); x.stroke(); }
  grain(x, W, H, 14, 3);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) { const px = r() * W, h = 14 + r() ** 3 * 150, w = 5 + r() * 16; x.beginPath(); x.moveTo(px - w, H + 2); x.lineTo(px + (r() - 0.5) * w, H - h); x.lineTo(px + w, H + 2); x.fill(); if (px < w || px > W - w) { x.beginPath(); x.moveTo(px - W - w, H + 2); x.lineTo(px - W, H - h); x.lineTo(px - W + w, H + 2); x.fill(); } }
    // slit in the front (u = 0): a thigh of porcelain shows when she moves
  for (const px of [0, W]) { x.beginPath(); x.moveTo(px - 40, H + 2); x.quadraticCurveTo(px - 12, H * 0.72, px, H * 0.42); x.quadraticCurveTo(px + 12, H * 0.72, px + 40, H + 2); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  return { map: tex(c) };
}

export function paintVeil(sleeve) {
  const W = 512, H = 512, [c, x] = make(W, H), r = rand(sleeve ? 41 : 17);
  const g = x.createLinearGradient(0, 0, 0, H);
  if (sleeve) { g.addColorStop(0, '#dcdcf0'); g.addColorStop(0.5, '#8a8cc4'); g.addColorStop(1, '#2f2c5e'); } else { g.addColorStop(0, 'rgba(240,240,255,.95)'); g.addColorStop(0.6, 'rgba(190,205,245,.62)'); g.addColorStop(1, 'rgba(140,170,230,.12)'); }
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = sleeve ? 'rgba(230,236,255,.5)' : 'rgba(255,255,255,.35)'; x.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) { x.beginPath(); for (let k = 0; k <= 20; k++) { const v = k / 20, px = (i / 25) * W + Math.sin(v * 7 + i * 1.7) * 9; k ? x.lineTo(px, v * H) : x.moveTo(px, 0); } x.stroke(); }
  for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(255,255,255,.55)'; const px = r() * W, py = r() * H; x.beginPath(); x.arc(px, py, 1.5 + r() * 2, 0, TAU); x.fill(); }
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 40; i++) { const px = r() * W, h = 20 + r() ** 2 * 170, w = 5 + r() * 14; x.beginPath(); x.moveTo(px - w, H + 2); x.lineTo(px + (r() - 0.5) * w * 2, H - h); x.lineTo(px + w, H + 2); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  return { map: tex(c) };
}

// Cracks. The brighter a crack the earlier it opens, so one number (damage) makes them spread.
export function paintCracks() {
  const S = 1024, [c, x] = make(S), r = rand(3); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.lineCap = 'round';
  const crack = (px, py, a, l, w, v) => {
    if (l < 30 || v < 0.06) return; let cx = px, cy = py;
    for (let i = 0; i < 5; i++) { a += (r() - 0.5) * 1.1; const nx = cx + Math.cos(a) * l / 5, ny = cy + Math.sin(a) * l / 5, k = Math.round(255 * v * (1 - i * 0.03)); x.strokeStyle = `rgb(${k},${k},${k})`; x.lineWidth = w * (1 - i * 0.08); x.beginPath(); x.moveTo(cx, cy); x.lineTo(nx, ny); x.stroke(); if (nx < 0 || nx > S) { x.beginPath(); x.moveTo(cx - Math.sign(nx) * S, cy); x.lineTo(nx - Math.sign(nx) * S, ny); x.stroke(); } if (r() < 0.42) crack(nx, ny, a + (r() < 0.5 ? 0.9 : -0.9), l * 0.62, w * 0.7, v * 0.86); cx = nx; cy = ny; }
    crack(cx, cy, a, l * 0.7, w * 0.8, v * 0.88);
  };
  for (let i = 0; i < 15; i++) crack(r() * S, r() * S, r() * TAU, 170 + r() * 160, 4.4, 1 - (i / 15) * 0.72);
  const t = tex(c, false); t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

export function paintKnurl() {
  const [c, x] = make(256); x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256); x.lineWidth = 5;
  for (const [s, col] of [[1, '#d8d8d8'], [-1, '#202020']]) { x.strokeStyle = col; for (let i = -256; i < 512; i += 21.33) { x.beginPath(); x.moveTo(i, s > 0 ? 0 : 256); x.lineTo(i + 256, s > 0 ? 256 : 0); x.stroke(); } }
  const t = tex(c, false); t.repeat.set(2, 2); return t;
}

// The mask's paint: planar from the front, (0..1, 0..1) = face from chin to brow
export function paintFace() {
  const S = 1024, [c, x] = make(S), r = rand(77);
  const X = v => (v / 0.46 + 0.5) * S, Y = v => (0.5 - (v + 0.02) / 0.62) * S;      // face metres -> pixels
  x.fillStyle = '#f1ebf4'; x.fillRect(0, 0, S, S);
  const soft = (px, py, rx, ry, col) => { x.save(); x.translate(X(px), Y(py)); x.scale(rx / 0.46 * S, ry / 0.62 * S); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
  for (const s of [-1, 1]) { soft(s * 0.1, -0.055, 0.075, 0.055, 'rgba(194,86,107,.34)'); soft(s * 0.078, 0.022, 0.085, 0.062, 'rgba(70,50,110,.75)'); soft(s * 0.082, -0.02, 0.05, 0.05, 'rgba(70,50,110,.35)'); soft(s * 0.17, 0.02, 0.06, 0.2, 'rgba(90,80,130,.4)'); }
  soft(0, -0.2, 0.1, 0.05, 'rgba(90,80,130,.25)');
  // eyes: hollow, with a fine line of lashes under them
  for (const s of [-1, 1]) {
    x.fillStyle = '#07060f'; x.beginPath(); x.moveTo(X(s * 0.032), Y(0.008)); x.quadraticCurveTo(X(s * 0.07), Y(0.056), X(s * 0.126), Y(0.034)); x.quadraticCurveTo(X(s * 0.09), Y(-0.012), X(s * 0.032), Y(0.008)); x.fill();
    x.strokeStyle = '#2b1a33'; x.lineWidth = 5; x.beginPath(); x.moveTo(X(s * 0.026), Y(0.004)); x.quadraticCurveTo(X(s * 0.07), Y(0.066), X(s * 0.145), Y(0.048)); x.stroke();
    x.lineWidth = 3; for (let i = 0; i < 6; i++) { const u = 0.05 + i * 0.016; x.beginPath(); x.moveTo(X(s * u), Y(-0.008 + i * 0.004)); x.lineTo(X(s * (u + 0.004)), Y(-0.03 + i * 0.003)); x.stroke(); }
    x.strokeStyle = 'rgba(60,40,70,.85)'; x.lineWidth = 6; x.beginPath(); x.moveTo(X(s * 0.03), Y(0.088)); x.quadraticCurveTo(X(s * 0.08), Y(0.125), X(s * 0.15), Y(0.092)); x.stroke();
    // golden tears
    x.strokeStyle = '#c9a05a'; x.lineWidth = 6; x.beginPath(); x.moveTo(X(s * 0.078), Y(-0.01)); x.bezierCurveTo(X(s * 0.085), Y(-0.07), X(s * 0.07), Y(-0.11), X(s * 0.082), Y(-0.2)); x.stroke(); x.fillStyle = '#c9a05a'; x.beginPath(); x.ellipse(X(s * 0.082), Y(-0.205), 8, 13, 0, 0, TAU); x.fill();
  }
  // lips, small and closed and painted like a doll's
  x.fillStyle = '#8d2c48'; x.beginPath(); x.moveTo(X(-0.04), Y(-0.124)); x.quadraticCurveTo(X(-0.016), Y(-0.1), X(0), Y(-0.11)); x.quadraticCurveTo(X(0.016), Y(-0.1), X(0.04), Y(-0.124)); x.quadraticCurveTo(X(0), Y(-0.158), X(-0.04), Y(-0.124)); x.fill();
  x.strokeStyle = '#2c0a1a'; x.lineWidth = 4; x.beginPath(); x.moveTo(X(-0.042), Y(-0.123)); x.quadraticCurveTo(X(0), Y(-0.131), X(0.042), Y(-0.123)); x.stroke();
  // a silver coin's mark on the brow, hairline glaze
  x.strokeStyle = '#c9a05a'; x.lineWidth = 4; x.beginPath(); x.ellipse(X(0), Y(0.16), 26, 30, 0, 0, TAU); x.stroke(); x.beginPath(); x.moveTo(X(0), Y(0.2)); x.lineTo(X(0), Y(0.255)); x.stroke();
  x.strokeStyle = 'rgba(90,80,110,.22)'; x.lineWidth = 1; for (let i = 0; i < 160; i++) { let px = r() * S, py = r() * S, a = r() * TAU; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 1.6; px += Math.cos(a) * 26; py += Math.sin(a) * 26; x.lineTo(px, py); } x.stroke(); }
  grain(x, S, S, 6, 9);
  return tex(c);
}
