// The title: old book letters that were pulled out with their roots on.
const W = 1500, H = 450, X = 60, BASE = 232, SIZE = 200;

// Where the feet of M I L K  T E E T H stand, measured in the font at 200px: [x, width, length, bend]
const ROOTS = [
  [32, 50, 104, -10], [168, 56, 88, 14], [234, 52, 128, 4], [306, 44, 82, -14], [372, 40, 66, 16], [458, 48, 116, -8], [540, 38, 70, 20],
  [677, 60, 150, -6], [788, 44, 92, -14], [852, 40, 74, 14], [930, 44, 82, -10], [994, 40, 98, 16], [1115, 60, 140, 8], [1228, 50, 112, -12], [1316, 48, 84, 16],
];

function root(g, x, w, len, bend) {
  const y = BASE - 7, h = w / 2, tx = x + bend, ty = BASE + len;
  g.beginPath();
  g.moveTo(x - h, y);
  g.bezierCurveTo(x - h * .72, y + len * .22, x - h * .62 + bend * .1, y + len * .55, tx - 3.2, ty - 5);
  g.quadraticCurveTo(tx, ty + 4, tx + 3.4, ty - 6);
  g.bezierCurveTo(x + h * .72 + bend * .35, y + len * .55, x + h * .74, y + len * .22, x + h, y);
  g.closePath();
  g.fill();
}

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function paintLogo(canvas, box) {
  const cssW = box.clientWidth || 1100, k = Math.min(2, cssW * (devicePixelRatio || 1) / W);
  const w = Math.round(W * k), h = Math.round(H * k);
  canvas.width = w; canvas.height = h;

  // the bare shape
  const mask = sheet(w, h), m = mask.getContext('2d');
  m.scale(k, k);
  m.fillStyle = '#fff';
  m.font = `${SIZE}px Fell, Georgia, serif`;
  m.fillText('MILK TEETH', X, BASE);
  for (const [x, rw, len, bend] of ROOTS) root(m, x + X, rw, len, bend);

  // everything that is not the shape: its shadow falls inwards and rounds the letters
  const out = sheet(w, h), o = out.getContext('2d');
  o.fillStyle = '#000'; o.fillRect(0, 0, w, h);
  o.globalCompositeOperation = 'destination-out'; o.drawImage(mask, 0, 0);

  const body = sheet(w, h), g = body.getContext('2d');
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  const v = g.createLinearGradient(0, (BASE - 150) * k, 0, (BASE + 145) * k);
  v.addColorStop(0, '#fffdf6'); v.addColorStop(.34, '#f4ecd9'); v.addColorStop(.5, '#e6d8b9'); v.addColorStop(.58, '#cdb389'); v.addColorStop(.78, '#a27e5c'); v.addColorStop(1, '#6d3f3c');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
  // gum line, where they were holding on
  const r = g.createLinearGradient(0, (BASE - 4) * k, 0, (BASE + 34) * k);
  r.addColorStop(0, 'rgba(140,30,52,0)'); r.addColorStop(.35, 'rgba(140,30,52,.42)'); r.addColorStop(1, 'rgba(140,30,52,0)');
  g.fillStyle = r; g.fillRect(0, (BASE - 4) * k, w, 40 * k);
  // wear
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 520; i++) {
    g.fillStyle = rnd() > .5 ? 'rgba(90,60,50,.10)' : 'rgba(255,255,255,.16)';
    const x = rnd() * W, y = (BASE - 160 + rnd() * 320), s = .6 + rnd() * 2.6;
    g.beginPath(); g.ellipse(x * k, y * k, s * k, s * k * (1 + rnd() * 3), 0, 0, 7); g.fill();
  }
  const inner = (dx, dy, blur, colour, times = 1) => {
    g.save(); g.shadowColor = colour; g.shadowBlur = blur * k; g.shadowOffsetX = dx * k; g.shadowOffsetY = dy * k;
    for (let i = 0; i < times; i++) g.drawImage(out, 0, 0);
    g.restore();
  };
  inner(-3.5, -3.5, 7, 'rgba(66,42,62,.75)', 1);
  inner(2.2, 2.6, 2.5, 'rgba(255,255,255,.95)', 1);

  const c = canvas.getContext('2d');
  c.clearRect(0, 0, w, h);
  c.shadowColor = 'rgba(3,4,12,.9)'; c.shadowBlur = 26 * k; c.shadowOffsetY = 5 * k;
  c.drawImage(body, 0, 0);
  c.shadowBlur = 0; c.shadowOffsetY = 0; c.shadowColor = 'transparent';
  c.drawImage(body, 0, 0);
}
