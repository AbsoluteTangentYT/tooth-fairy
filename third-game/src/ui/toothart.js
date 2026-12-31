// Teeth and coins for the interface, painted with canvas paths. Upper milk teeth seen from the front, crown down.

// Each outline is drawn in a box from (0,0) at the gum to (1,1) at the biting edge.
const SHAPES = {
  // central incisor: a little shovel
  incisor(p) {
    p.moveTo(.17, 0); p.bezierCurveTo(.10, .30, .03, .55, .03, .78);
    p.bezierCurveTo(.03, .93, .10, 1, .24, 1); p.lineTo(.80, .985);
    p.bezierCurveTo(.93, .98, .985, .90, .97, .76); p.bezierCurveTo(.95, .52, .90, .28, .83, 0);
    p.bezierCurveTo(.62, -.07, .38, -.07, .17, 0);
  },
  lateral(p) {
    p.moveTo(.18, 0); p.bezierCurveTo(.12, .28, .05, .52, .06, .74);
    p.bezierCurveTo(.07, .93, .22, 1, .42, 1); p.bezierCurveTo(.72, 1, .95, .93, .95, .70);
    p.bezierCurveTo(.95, .48, .88, .26, .82, 0); p.bezierCurveTo(.62, -.07, .38, -.07, .18, 0);
  },
  canine(p) {
    p.moveTo(.16, 0); p.bezierCurveTo(.06, .22, .00, .46, .08, .66);
    p.bezierCurveTo(.18, .80, .34, .90, .46, 1); p.bezierCurveTo(.52, 1.03, .58, 1.01, .62, .95);
    p.bezierCurveTo(.72, .82, .88, .74, .95, .60); p.bezierCurveTo(1.0, .42, .92, .20, .84, 0);
    p.bezierCurveTo(.62, -.08, .38, -.08, .16, 0);
  },
  molar1(p) {
    p.moveTo(.14, 0); p.bezierCurveTo(.02, .26, -.01, .50, .04, .74);
    p.bezierCurveTo(.08, .95, .22, 1.02, .34, .95); p.bezierCurveTo(.44, .89, .50, .87, .56, .91);
    p.bezierCurveTo(.68, 1.02, .88, .99, .94, .78); p.bezierCurveTo(1.0, .54, .97, .26, .87, 0);
    p.bezierCurveTo(.64, -.08, .36, -.08, .14, 0);
  },
  molar2(p) {
    p.moveTo(.12, 0); p.bezierCurveTo(.0, .26, -.02, .50, .03, .74);
    p.bezierCurveTo(.07, .97, .20, 1.02, .30, .93); p.bezierCurveTo(.38, .86, .43, .88, .49, .95);
    p.bezierCurveTo(.56, 1.02, .64, .99, .70, .92); p.bezierCurveTo(.78, 1.0, .92, .97, .96, .74);
    p.bezierCurveTo(1.01, .50, .98, .26, .89, 0); p.bezierCurveTo(.64, -.09, .36, -.09, .12, 0);
  },
};

export function toothPath(shape, x, y, w, h, flip = false) {
  const unit = new Path2D();
  SHAPES[shape](unit);
  const out = new Path2D();
  out.addPath(unit, new DOMMatrix([flip ? -w : w, 0, 0, h, flip ? x + w : x, y]));
  return out;
}

// One finished tooth on its own canvas. pad leaves room for glow and shake.
export function paintTooth(shape, w, h, flip, { cracked = false, mended = false, rot = 0, tint = 0 } = {}, scale = 1, pad = 6) {
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * scale); c.height = Math.ceil((h + pad * 2) * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale); g.translate(pad, pad);
  const p = toothPath(shape, 0, 0, w, h, flip);

  g.save();
  g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 5 * scale; g.shadowOffsetY = 2 * scale;
  g.fillStyle = '#d9cfb8'; g.fill(p);
  g.restore();

  g.save();
  g.clip(p);
  // enamel: warm at the gum, white in the belly, a cold translucent edge
  const v = g.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, '#c9b58f'); v.addColorStop(.16, '#e6dcc3'); v.addColorStop(.46, '#fbf8ee');
  v.addColorStop(.82, '#e9ecec'); v.addColorStop(1, '#b9c6d2');
  g.fillStyle = v; g.fillRect(-2, -8, w + 4, h + 16);
  // rounded sides
  const s = g.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, 'rgba(58,50,72,.55)'); s.addColorStop(.2, 'rgba(58,50,72,.08)'); s.addColorStop(.42, 'rgba(255,255,255,.18)');
  s.addColorStop(.75, 'rgba(58,50,72,.10)'); s.addColorStop(1, 'rgba(48,42,66,.68)');
  g.fillStyle = s; g.fillRect(-2, -8, w + 4, h + 16);
  // wet highlight
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath(); g.ellipse(w * .33, h * .36, w * .075, h * .17, .12, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath(); g.ellipse(w * .36, h * .66, w * .05, h * .05, .1, 0, 7); g.fill();
  if (/molar/.test(shape)) {               // the valley between the cusps
    g.strokeStyle = 'rgba(70,58,70,.35)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(w * .5, h * 1.0); g.quadraticCurveTo(w * .47, h * .78, w * .52, h * .62); g.stroke();
  }
  // where it meets the gum
  const r = g.createLinearGradient(0, -4, 0, h * .24);
  r.addColorStop(0, 'rgba(120,28,48,.95)'); r.addColorStop(.35, 'rgba(140,48,62,.45)'); r.addColorStop(1, 'rgba(140,48,62,0)');
  g.fillStyle = r; g.fillRect(-2, -8, w + 4, h * .4);
  if (rot) decay(g, w, h, flip, rot);
  if (cracked) {
    g.save();
    const f = flip ? -1 : 1; const X = (u) => (flip ? 1 - u : u) * w;
    // the lost corner
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    g.beginPath(); g.moveTo(X(.52), h * 1.1); g.lineTo(X(.60), h * .80); g.lineTo(X(.72), h * .74); g.lineTo(X(.80), h * .60); g.lineTo(X(1.1), h * .52); g.lineTo(X(1.1), h * 1.1); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(60,24,34,.9)'; g.lineWidth = 1.5; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(X(.60), h * .80); g.lineTo(X(.47), h * .62); g.lineTo(X(.55), h * .47); g.lineTo(X(.40), h * .30); g.lineTo(X(.44), h * .16); g.stroke();
    g.lineWidth = .8; g.beginPath(); g.moveTo(X(.47), h * .62); g.lineTo(X(.28), h * .70 + f * 0); g.stroke();
    g.restore();
  }
  if (mended) {                            // put back once: held together with gold
    const X = (u) => (flip ? 1 - u : u) * w;
    const v = new Path2D();
    v.moveTo(X(.30), -2); v.lineTo(X(.42), h * .20); v.lineTo(X(.31), h * .37); v.lineTo(X(.52), h * .54); v.lineTo(X(.44), h * .73); v.lineTo(X(.60), h * 1.05);
    v.moveTo(X(.52), h * .54); v.lineTo(X(.76), h * .47); v.lineTo(X(1.04), h * .60);
    v.moveTo(X(.31), h * .37); v.lineTo(X(-.04), h * .48);
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,186,64,.34)'; g.lineWidth = 7; g.stroke(v);
    g.strokeStyle = '#8a5510'; g.lineWidth = 3.4; g.stroke(v);
    g.strokeStyle = '#f7bd3e'; g.lineWidth = 2.3; g.stroke(v);
    g.strokeStyle = '#fff0b8'; g.lineWidth = .8; g.stroke(v);
  }
  if (tint) { g.fillStyle = `rgba(160,20,40,${tint})`; g.fillRect(-2, -8, w + 4, h + 16); }
  g.restore();

  if (!cracked) { g.strokeStyle = 'rgba(20,14,26,.55)'; g.lineWidth = 1; g.stroke(p); }
  return c;
}

// A tooth going bad: yellow first, then brown from the gum down, then holes.
const SPOTS = [[.30, .30, .30, .1], [.70, .52, .26, .3], [.24, .74, .20, .45], [.62, .16, .24, .2], [.50, .92, .22, .5]];
function decay(g, w, h, flip, rot) {
  const X = (u) => (flip ? 1 - u : u) * w, up = (a, b) => Math.max(0, Math.min(1, (rot - a) / (b - a)));
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = up(0, .35);
  const y = g.createLinearGradient(0, 0, 0, h);
  y.addColorStop(0, '#9c6a26'); y.addColorStop(.45, '#dcae4c'); y.addColorStop(1, '#c79a4a');
  g.fillStyle = y; g.fillRect(-2, -8, w + 4, h + 16);
  g.globalAlpha = up(.4, 1) * .8;
  g.fillStyle = '#a98a58'; g.fillRect(-2, -8, w + 4, h + 16);
  g.globalCompositeOperation = 'source-over';
  for (const [u, v, r, from] of SPOTS) {
    const a = up(from, from + .5);
    if (!a) continue;
    const cx = X(u), cy = v * h, R = r * w * (.6 + a * .75);
    const s = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    s.addColorStop(0, 'rgba(46,22,10,.96)'); s.addColorStop(.42, 'rgba(84,44,16,.82)'); s.addColorStop(1, 'rgba(120,70,24,0)');
    g.globalAlpha = a; g.fillStyle = s; g.fillRect(-2, -8, w + 4, h + 16);
  }
  const hole = up(.6, 1);
  if (hole) {
    g.globalAlpha = 1;
    for (const [u, v, r] of [[.36, .36, .17], [.68, .66, .13]]) {
      g.fillStyle = '#0c0508'; g.beginPath();
      for (let i = 0; i <= 14; i++) { const t = i / 14 * 6.283, q = r * w * hole * (1 + .22 * Math.sin(t * 3 + u * 9)); g.lineTo(X(u) + Math.cos(t) * q, v * h + Math.sin(t) * q * 1.15); }
      g.fill();
      g.strokeStyle = 'rgba(196,140,62,.55)'; g.lineWidth = 1; g.beginPath(); g.arc(X(u), v * h, r * w * hole * 1.05, .5, 2.4); g.stroke();
    }
    g.globalCompositeOperation = 'destination-out';            // the edge has begun to crumble
    g.beginPath(); g.moveTo(X(.66), h * 1.1); g.lineTo(X(.70), h * .95); g.lineTo(X(.80), h * .88); g.lineTo(X(.88), h * .80); g.lineTo(X(1.1), h * .74); g.lineTo(X(1.1), h * 1.1); g.fill();
  }
  g.restore();
}

// The hole it leaves.
export function paintSocket(shape, w, h, flip, scale = 1, pad = 6) {
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * scale); c.height = Math.ceil((h + pad * 2) * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale); g.translate(pad, pad);
  const p = toothPath(shape, w * .06, 0, w * .88, h * .94, flip);
  g.fillStyle = 'rgba(8,6,14,.62)'; g.fill(p);
  g.save(); g.clip(p);
  const r = g.createRadialGradient(w / 2, 0, 1, w / 2, 0, h * .52);
  r.addColorStop(0, 'rgba(150,34,56,.95)'); r.addColorStop(.5, 'rgba(96,20,40,.55)'); r.addColorStop(1, 'rgba(60,12,30,0)');
  g.fillStyle = r; g.fillRect(0, -8, w, h);
  g.fillStyle = 'rgba(20,4,12,.85)'; g.beginPath(); g.ellipse(w / 2, h * .05, w * .24, h * .09, 0, 0, 7); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(214,205,190,.24)'; g.lineWidth = 1; g.stroke(p);
  return c;
}

// The same outline as light: a tooth of yours is lying out there.
export function paintGhost(shape, w, h, flip, scale = 1, pad = 6, bad = false) {
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * scale); c.height = Math.ceil((h + pad * 2) * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale); g.translate(pad, pad);
  const p = toothPath(shape, w * .06, 0, w * .88, h * .94, flip);
  if (bad) { g.strokeStyle = '#a8773a'; g.lineWidth = 1.8; g.stroke(p); g.fillStyle = 'rgba(96,58,24,.5)'; g.fill(p); return c; }
  g.shadowColor = 'rgba(150,235,255,1)'; g.shadowBlur = 7 * scale;
  g.strokeStyle = 'rgba(206,246,255,.95)'; g.lineWidth = 1.6; g.stroke(p); g.stroke(p);
  g.shadowBlur = 0; g.fillStyle = 'rgba(150,225,255,.16)'; g.fill(p);
  return c;
}

// Her money: worn silver, a crescent over a tooth. face 0..1 = how squarely it looks at you.
export function paintCoin(size, scale = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(size * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  const r = size / 2, m = r;
  const rim = g.createLinearGradient(0, 0, size, size);
  rim.addColorStop(0, '#f6fafd'); rim.addColorStop(.35, '#a5b2c2'); rim.addColorStop(.6, '#e8eef4'); rim.addColorStop(1, '#5d697a');
  g.fillStyle = rim; g.beginPath(); g.arc(m, m, r * .97, 0, 7); g.fill();
  const face = g.createRadialGradient(m * .7, m * .6, r * .1, m, m, r * .9);
  face.addColorStop(0, '#dfe7ee'); face.addColorStop(.6, '#9aa7b7'); face.addColorStop(1, '#6d798a');
  g.fillStyle = face; g.beginPath(); g.arc(m, m, r * .82, 0, 7); g.fill();
  g.strokeStyle = 'rgba(40,48,62,.55)'; g.lineWidth = size * .02; g.beginPath(); g.arc(m, m, r * .82, 0, 7); g.stroke();
  // notches along the rim
  g.strokeStyle = 'rgba(40,48,62,.35)'; g.lineWidth = size * .012;
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; g.beginPath(); g.moveTo(m + Math.cos(a) * r * .86, m + Math.sin(a) * r * .86); g.lineTo(m + Math.cos(a) * r * .95, m + Math.sin(a) * r * .95); g.stroke(); }
  // relief: tooth with roots up, moon around it
  const relief = (dx, dy, col) => {
    g.save(); g.translate(m + dx, m + dy); g.fillStyle = col;
    const s = size * .24;
    g.beginPath();
    g.moveTo(-s * .8, -s * .1); g.bezierCurveTo(-s * .95, s * .5, -s * .6, s * 1.0, -s * .28, s * .72); g.bezierCurveTo(-s * .1, s * .58, s * .1, s * .58, s * .28, s * .72);
    g.bezierCurveTo(s * .6, s * 1.0, s * .95, s * .5, s * .8, -s * .1); g.bezierCurveTo(s * .72, -s * .5, s * .66, -s * .95, s * .42, -s * 1.05);
    g.bezierCurveTo(s * .2, -s * .95, s * .22, -s * .45, 0, -s * .42); g.bezierCurveTo(-s * .22, -s * .45, -s * .2, -s * .95, -s * .42, -s * 1.05);
    g.bezierCurveTo(-s * .66, -s * .95, -s * .72, -s * .5, -s * .8, -s * .1); g.fill();
    g.beginPath(); g.arc(0, 0, size * .37, 2.2, 5.6); g.arc(size * .06, size * .01, size * .335, 5.45, 2.35, true); g.fill();
    g.restore();
  };
  relief(size * .02, size * .028, 'rgba(24,30,44,.95)');
  relief(-size * .014, -size * .018, 'rgba(255,255,255,1)');
  relief(0, 0, '#4d5a70');
  return c;
}

// The empty part of her health bar: enamel that has gone, brown and holed, older towards the right.
export function paintDecay(c) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const base = g.createLinearGradient(0, 0, W, 0);
  base.addColorStop(0, '#5b3f1c'); base.addColorStop(.5, '#38230f'); base.addColorStop(1, '#1a0f08');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // long stains along the grain
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = rnd() * H, w = 40 + rnd() * 170, s = g.createLinearGradient(x, 0, x + w, 0), c = rnd() < .5 ? '96, 66, 26' : '14, 7, 4';
    s.addColorStop(0, `rgba(${c}, 0)`); s.addColorStop(.5, `rgba(${c}, .5)`); s.addColorStop(1, `rgba(${c}, 0)`);
    g.fillStyle = s; g.fillRect(x, y - 3 - rnd() * 6, w, 5 + rnd() * 10);
  }
  // holes with a yellow lip, more of them the longer it has been going on
  const hole = (x, y, r, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    for (let j = 0; j < 14; j++) { const q = j / 14 * 6.283, d = r * (.82 + .22 * Math.sin(q * 3 + x)); g.lineTo(x + Math.cos(q) * d * 1.35, y + Math.sin(q) * d); }
    g.fill();
  };
  for (let i = 0; i < 64; i++) {
    const x = Math.sqrt(rnd()) * W, y = rnd() * H, r = 2 + rnd() * rnd() * 13;
    hole(x, y, r + 2.6, 'rgba(150, 108, 44, .42)'); hole(x, y, r + 1, '#24130a'); hole(x, y + 1, r * .82, '#060303');
  }
}
